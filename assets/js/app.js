/**
 * Page runtime — only two jobs:
 *   1. run address checks when the user submits the form
 *   2. render the results
 *
 * Everything else on the page (hero copy, dashboard, method, tables) is static
 * HTML produced by scripts/build.mjs, so crawlers and no-JS readers see it.
 */

import { detectChain } from './core/address.js';
import { RISK } from './core/explain.js';
import { formatAge } from './core/result.js';
import { renderNote } from './core/notes.js';
import { checkBtc } from './chains/btc.js';
import { checkEth } from './chains/eth.js';
import { checkSol } from './chains/sol.js';

const CHECKERS = { btc: checkBtc, eth: checkEth, sol: checkSol };
const CHAINS = { btc: 'Bitcoin', eth: 'Ethereum', sol: 'Solana' };

const LANG = document.documentElement.lang || 'en';

// One dictionary module per locale, so a page only downloads its own.
const { DICT: T } = await import(`./lang/${LANG}.js`).catch(() => import('./lang/en.js'));

const PRICE_URL =
  'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=usd';

const EXAMPLES = [
  'btc:1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
  'eth:0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
  'sol:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
];

const CONCURRENCY = 4;

/** Anything beyond this is slow enough to feel broken, so we refuse it up front. */
const MAX_ADDRESSES = 49;

const state = { results: [], prices: null, running: false, filter: new Set() };

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */

const $ = (sel) => document.querySelector(sel);

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const short = (a) => (a.length <= 22 ? a : `${a.slice(0, 12)}…${a.slice(-8)}`);

const statusOf = (r) => T.status[r.status] || T.status.error;

const exposedLike = (r) =>
  r.status === RISK.EXPOSED || r.status === RISK.ALWAYS || r.status === RISK.MEMPOOL;

const age = (seconds) => formatAge(seconds, T.age);

function fmtAmount(n, unit) {
  if (n == null || Number.isNaN(n)) return '—';
  if (n === 0) return `0 ${unit}`;
  const digits = unit === 'BTC' ? 8 : unit === 'ETH' ? 6 : 4;
  return `${n.toLocaleString('en-US', { maximumFractionDigits: digits })} ${unit}`;
}

function fmtUsd(n, unit) {
  const price = state.prices?.[unit];
  if (n == null || !price) return '';
  const usd = n * price;
  if (usd < 0.01) return '';
  const digits = usd >= 1000 ? 0 : 2;
  return `≈ $${usd.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits })}`;
}

const chainLabel = (r) => T.labels[r.chain] || CHAINS[r.chain] || T.labels.unknown;

const typeOf = (r) => T.types[r.type] || { name: r.type, full: '', headline: '', why: '', action: '' };

const noteText = (note) => renderNote(note, LANG);

/** Engine errors are codes; anything unknown falls back to the generic message. */
const errorText = (code) => T.errors?.[code] || T.errors?.network || code;

async function pool(items, limit, worker) {
  const out = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const i = cursor++;
      if (i >= items.length) return;
      out[i] = await worker(items[i], i);
    }
  });
  await Promise.all(runners);
  return out;
}

/* ------------------------------------------------------------------ *
 * Input
 * ------------------------------------------------------------------ */

/** Accepts newline- or comma-separated input, with an optional `chain:` prefix. */
function parseInput(text) {
  const entries = [];
  const seen = new Set();

  const push = (chainHint, address) => {
    const addr = address.trim();
    if (!addr) return;
    const chain = chainHint || detectChain(addr);
    const key = `${chain || ''}:${addr}`;
    if (seen.has(key)) return;
    seen.add(key);
    entries.push({ chain, address: addr });
  };

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split('#')[0].trim();
    if (!line) continue;

    const m = line.match(/^(btc|bitcoin|eth|ethereum|sol|solana)\s*[:,]\s*(\S+)$/i);
    if (m) {
      const k = m[1].toLowerCase();
      push(k.startsWith('b') ? 'btc' : k.startsWith('e') ? 'eth' : 'sol', m[2]);
      continue;
    }

    for (const part of line.split(',')) push(null, part);
  }

  return entries;
}

/* ------------------------------------------------------------------ *
 * Run
 * ------------------------------------------------------------------ */

async function run(entries) {
  if (state.running) return;
  state.running = true;
  state.filter.clear();
  setBusy(true);

  const results = await pool(entries, CONCURRENCY, async (entry) => {
    const checker = CHECKERS[entry.chain];
    if (!checker) {
      return {
        chain: entry.chain,
        address: entry.address,
        type: 'unknown',
        status: RISK.ERROR,
        valueAtRisk: null,
        valueUnit: '',
        error: 'invalid_address',
        notes: [],
      };
    }
    try {
      const r = await checker(entry.address);
      r.chain = entry.chain;
      return r;
    } catch {
      return {
        chain: entry.chain,
        address: entry.address,
        type: 'unknown',
        status: RISK.ERROR,
        valueAtRisk: null,
        valueUnit: '',
        error: 'network',
        notes: [],
      };
    }
  });

  state.results = results;
  state.running = false;
  setBusy(false);
  render();
}

/** Inline message under the form (capacity errors, etc.). */
function showError(message) {
  const el = $('#form-error');
  if (!el) return;
  if (!message) {
    el.hidden = true;
    el.textContent = '';
    return;
  }
  el.hidden = false;
  el.textContent = message;
}

function setBusy(busy) {
  const btn = $('#check-btn');
  if (btn) {
    btn.disabled = busy;
    btn.textContent = busy ? '…' : btn.dataset.label;
  }
  const p = $('#progress');
  if (p) p.hidden = !busy;
}

/* ------------------------------------------------------------------ *
 * Render
 * ------------------------------------------------------------------ */

function render() {
  const out = $('#results');
  if (!out) return;

  if (!state.results.length) {
    out.innerHTML = '';
    renderSummary([]);
    return;
  }

  const single = state.results.length === 1;
  const visible =
    single || state.filter.size === 0
      ? state.results
      : state.results.filter((r) => state.filter.has(r.status));

  out.className = single ? 'results single' : 'results batch';
  out.innerHTML = single ? cardHtml(state.results[0]) : tableHtml(visible);

  renderSummary(state.results);
}

function renderSummary(results) {
  const el = $('#summary');
  if (!el) return;

  if (results.length < 2) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }

  const counts = {};
  for (const r of results) counts[r.status] = (counts[r.status] || 0) + 1;

  const chips = Object.keys(T.status)
    .filter((k) => counts[k])
    .map((k) => {
      const on = state.filter.has(k);
      return `<button type="button" class="status-pill pill-${k} sum-chip${on ? ' is-on' : ''}" data-status="${k}" aria-pressed="${on}">${esc(T.status[k].label)} <b>${counts[k]}</b>${on ? '<span class="x" aria-hidden="true">&times;</span>' : ''}</button>`;
    })
    .join('');

  el.hidden = false;
  el.innerHTML = `<p class="eyebrow">${esc(T.result.shown)} ${results.length} ${esc(T.result.addresses)}</p><div class="sum-chips">${chips}</div>`;
}

function badges(r) {
  const list = [];
  if (r.structural) list.push(T.labels.structural);
  if (r.onChain && !r.structural) list.push(T.labels.onchain);
  if (r.inMempool) list.push(T.labels.mempool);
  if (!list.length) {
    if (r.status === RISK.NA) list.push(T.labels.no_key);
    else list.push(T.labels.not_onchain);
  }
  return list.map((b) => `<span class="tag">${esc(b)}</span>`).join('');
}

function timeline(r) {
  const now = Math.floor(Date.now() / 1000);
  const rows = [];

  if (r.createdTime) {
    rows.push(
      `<div class="tl-row"><span>${esc(T.result.created)}</span><b>#${r.createdHeight ?? '—'}</b><i>${new Date(r.createdTime * 1000).toISOString().slice(0, 10)}</i></div>`,
    );
  }
  if (r.revealTime) {
    rows.push(
      `<div class="tl-row"><span>${esc(T.result.revealed)}</span><b>#${r.revealHeight ?? '—'}</b><i>${new Date(r.revealTime * 1000).toISOString().slice(0, 10)} · ${age(now - r.revealTime)}</i></div>`,
    );
  } else if (r.structural) {
    const since = r.createdTime ? now - r.createdTime : null;
    rows.push(
      `<div class="tl-row"><span>${esc(T.result.revealed)}</span><b>${esc(T.result.since_creation)}</b><i>${since ? age(since) : ''}</i></div>`,
    );
  }

  return rows.length ? `<div class="timeline">${rows.join('')}</div>` : '';
}

function notes(r) {
  const items = (r.notes || []).map(noteText);
  if (r.error) items.unshift(errorText(r.error));
  if (!items.length) return '';
  return `<ul class="res-notes">${items.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`;
}

function cardHtml(r) {
  const st = statusOf(r);
  const type = typeOf(r);
  const usd = fmtUsd(r.valueAtRisk, r.valueUnit);
  const showAction = exposedLike(r) || r.status === RISK.NA;
  const actionLabel = r.status === RISK.SAFE ? T.result.keep : T.result.act;

  return `<article class="result-card">
    <div class="result-head">
      <span class="status-pill pill-${r.status}">${esc(st.label)}</span><span class="status-tone">${esc(st.tone)}</span>
      <div class="result-addr">
        <code>${esc(r.address)}</code>
        <button class="copy-btn" type="button" data-copy="${esc(r.address)}" title="${esc(T.tool.copy)}" aria-label="${esc(T.tool.copy)}">⧉</button>
      </div>
      <div class="result-meta">${esc(chainLabel(r))} · ${esc(type.name)}${type.full ? ` — ${esc(type.full)}` : ''}</div>
    </div>

    <div class="result-body">
      <div>
        <p class="value-label">${esc(T.result.value_label)}</p>
        <p class="value-big">${fmtAmount(r.valueAtRisk, r.valueUnit)}</p>
        <p class="value-usd">${usd || '&nbsp;'}</p>
        <div class="tags">${badges(r)}</div>
      </div>

      <div class="why">
        <h3>${esc(type.headline)}</h3>
        <p>${esc(type.why)}</p>
        ${timeline(r)}
        ${r.status === RISK.SAFE || showAction ? `<p class="action"><b>${esc(actionLabel)}</b>${esc(type.action)}</p>` : ''}
      </div>
    </div>

    ${notes(r)}
  </article>`;
}

function tableHtml(results) {
  const now = Math.floor(Date.now() / 1000);

  const rows = results
    .map((r) => {
      const st = statusOf(r);
      const type = typeOf(r);
      const ageText = r.revealTime ? age(now - r.revealTime) : '—';
      const usd = fmtUsd(r.valueAtRisk, r.valueUnit);
      const value = r.error
        ? `<span class="dim">${esc(errorText(r.error))}</span>`
        : `${fmtAmount(r.valueAtRisk, r.valueUnit)}${usd ? ` <span class="dim">${esc(usd)}</span>` : ''}`;

      return `<tr>
        <td><span class="status-pill pill-${r.status}">${esc(st.label)}</span></td>
        <td class="cell-addr"><code title="${esc(r.address)}">${esc(short(r.address))}</code><button class="copy-btn" type="button" data-copy="${esc(r.address)}" title="${esc(T.tool.copy)}" aria-label="${esc(T.tool.copy)}">⧉</button></td>
        <td>${esc(chainLabel(r))}<span class="dim"> · ${esc(type.name)}</span></td>
        <td class="cell-num">${value}</td>
        <td class="dim">${esc(ageText)}</td>
      </tr>`;
    })
    .join('');

  return `<table class="table-grid">
    <thead><tr>
      <th>${esc(T.column.status)}</th>
      <th>${esc(T.column.address)}</th>
      <th>${esc(T.column.chain)}</th>
      <th>${esc(T.column.value)}</th>
      <th>${esc(T.column.age)}</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

/* ------------------------------------------------------------------ *
 * Share
 * ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ *
 * CSV export
 * ------------------------------------------------------------------ */

function exportCsv() {
  if (!state.results.length) return;
  const head = ['chain', 'address', 'type', 'status', 'value_at_risk', 'unit', 'reveal_height', 'reveal_time'];
  const lines = [head.join(',')];
  for (const r of state.results) {
    lines.push(
      [
        r.chain || '',
        r.address,
        r.type,
        r.status,
        r.valueAtRisk ?? '',
        r.valueUnit,
        r.revealHeight ?? '',
        r.revealTime ? new Date(r.revealTime * 1000).toISOString() : '',
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(','),
    );
  }
  const blob = new Blob([`﻿${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `btc-quantum-radar-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function copy(text, btn, done = '✓') {
  try {
    await navigator.clipboard.writeText(text);
    const old = btn.textContent;
    btn.textContent = done;
    setTimeout(() => (btn.textContent = old), 1200);
  } catch {
    /* clipboard unavailable */
  }
}

/* ------------------------------------------------------------------ *
 * Init
 * ------------------------------------------------------------------ */

/** The dashboard is baked without a USD figure so the build stays deterministic. */
function fillHeadlineUsd() {
  const el = document.querySelector('.headline-usd');
  if (!el || !state.prices?.BTC) return;
  const btc = Number(el.dataset.btc);
  if (!btc) return;
  el.textContent = `≈ $${((btc * state.prices.BTC) / 1e9).toFixed(1)}B · `;
}

async function loadPrices() {
  try {
    const res = await fetch(PRICE_URL);
    if (!res.ok) return;
    const p = await res.json();
    state.prices = { BTC: p.bitcoin?.usd, ETH: p.ethereum?.usd, SOL: p.solana?.usd };
    fillHeadlineUsd();
    if (state.results.length) render();
  } catch {
    state.prices = null;
  }
}

/**
 * The dashboard is baked, so it can only be as fresh as the last build.
 * Say so once the snapshot is more than three weeks old rather than letting a
 * stale figure look current.
 */
function markStaleDashboard() {
  const el = document.querySelector('.headline-sub[data-asof]');
  if (!el) return;
  const asOf = Date.parse(el.dataset.asof);
  if (Number.isNaN(asOf)) return;
  if ((Date.now() - asOf) / 86400000 < 21) return;

  const note = document.createElement('span');
  note.className = 'stale-note';
  note.textContent = ` · ${el.dataset.stale}`;
  el.appendChild(note);
}

function initChrome() {
  const root = document.documentElement;

  markStaleDashboard();

  $('#theme-toggle')?.addEventListener('click', () => {
    const dark = root.classList.toggle('dark');
    try {
      localStorage.setItem('theme', dark ? 'dark' : 'light');
    } catch {
      /* private mode */
    }
  });

  const switcher = $('.lang-switch');
  if (switcher) {
    document.addEventListener('click', (e) => {
      if (!switcher.contains(e.target)) switcher.open = false;
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') switcher.open = false;
    });
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.copy-btn');
    if (btn) copy(btn.dataset.copy, btn);
  });

  // Status chips double as filters; clicking an active chip clears it.
  $('#summary')?.addEventListener('click', (e) => {
    const chip = e.target.closest('.sum-chip');
    if (!chip) return;
    const key = chip.dataset.status;
    if (state.filter.has(key)) state.filter.delete(key);
    else state.filter.add(key);
    render();
  });
}

function init() {
  initChrome();

  const form = $('#form');
  const input = $('#input');
  if (!form || !input) return;

  const submit = $('#check-btn');
  if (submit) submit.dataset.label = submit.textContent;

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const entries = parseInput(input.value);
    if (!entries.length) {
      showError(null);
      input.focus();
      return;
    }
    if (entries.length > MAX_ADDRESSES) {
      showError(T.tool.too_many.replace('{n}', String(MAX_ADDRESSES)));
      return;
    }
    showError(null);
    run(entries);
  });

  input.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') form.requestSubmit();
  });

  $('#example')?.addEventListener('click', () => {
    input.value = EXAMPLES.join('\n');
    input.focus();
  });

  $('#clear')?.addEventListener('click', () => {
    input.value = '';
    state.results = [];
    state.filter.clear();
    showError(null);
    render();
    input.focus();
  });

  $('#export')?.addEventListener('click', exportCsv);

  $('#file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const rows = text
      .split(/\r?\n/)
      .slice(1)
      .map((l) => l.split(',')[0]?.replace(/^"|"$/g, '').trim())
      .filter(Boolean);
    input.value = rows.join('\n');
  });

  loadPrices();
}

init();
