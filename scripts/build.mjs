#!/usr/bin/env node
/**
 * Builds every locale's static page from template.html + i18n/*.json, and bakes
 * the BTC exposure dashboard into each one.
 *
 * Two reasons the dashboard is baked rather than fetched in the browser:
 *   1. chainquery.com sends no Access-Control-Allow-Origin, so a cross-origin
 *      fetch would be blocked by CORS.
 *   2. Static numbers mean crawlers and no-JS readers get real content.
 *
 *   node scripts/build.mjs            # write all pages
 *   node scripts/build.mjs --check    # exit 1 if any page is stale
 */

import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const I18N_DIR = join(ROOT, 'i18n');
const TEMPLATE = join(ROOT, 'template.html');

const SITE = 'https://btcqradar.github.io';
const SOURCE = 'https://chainquery.com/reports/data/quantum_exposure.json';

/** Circulating supply the exposure share is computed against. */
const SUPPLY = 20_121_270;

/** Fixed display order for the language switcher and hreflang block. */
const ORDER = ['en', 'zh-Hans', 'zh-Hant', 'ja', 'ko', 'ru', 'es'];

/** Row order and severity class for the static risk table. */
const TABLE_ROWS = [
  ['p2pk', 'always'],
  ['p2ms', 'always'],
  ['p2tr', 'always'],
  ['p2pkh', 'reuse'],
  ['p2wpkh', 'reuse'],
  ['p2sh', 'reuse'],
  ['p2wsh', 'reuse'],
  ['eoa', 'eoa'],
  ['contract', 'na'],
  ['sol_eoa', 'always'],
  ['sol_pda', 'na'],
];

/** Keys the browser needs at runtime (results rendering). */
const CLIENT_KEYS = ['status', 'result', 'column', 'types', 'labels', 'tool', 'age', 'errors'];

const num = (n, digits = 0) =>
  n.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });

const signed = (n) => `${n >= 0 ? '+' : '−'}${num(Math.abs(n))}`;

const esc = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function getJson(url) {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  return res.json();
}

/* ------------------------------------------------------------------ *
 * Dashboard
 * ------------------------------------------------------------------ */

async function loadSeries() {
  const data = await getJson(SOURCE);
  const labels = data.labels;
  const series = data.datasets.map((d) => ({
    label: d.label,
    color: d.borderColor || '#888',
    last: d.data[d.data.length - 1],
    prev: d.data[d.data.length - 2] ?? d.data[d.data.length - 1],
  }));

  const total = series.reduce((s, d) => s + d.last, 0);
  const prevTotal = series.reduce((s, d) => s + d.prev, 0);

  return {
    series,
    total,
    delta: total - prevTotal,
    share: (total / SUPPLY) * 100,
    unexposed: SUPPLY - total,
    asOf: labels[labels.length - 1],
  };
}

/** Friendly names for dataset labels, from the locale's type table. */
function datasetName(label, t) {
  if (label.startsWith('always · pubkey') && !label.includes('taproot')) return t.types.p2pk.name;
  if (label.includes('taproot')) return t.types.p2tr.name;
  if (label.includes('pubkeyhash')) return t.types.p2pkh.name;
  if (label.includes('witness_v0_keyhash')) return t.types.p2wpkh.name;
  if (label.includes('witness_v0_scripthash')) return t.types.p2wsh.name;
  if (label.includes('scripthash')) return t.types.p2sh.name;
  return label;
}

function shortName(label) {
  if (label.includes('taproot')) return 'P2TR';
  if (label.includes('witness_v0_keyhash')) return 'P2WPKH';
  if (label.includes('witness_v0_scripthash')) return 'P2WSH';
  if (label.includes('pubkeyhash')) return 'P2PKH';
  if (label.includes('scripthash')) return 'P2SH';
  return 'P2PK';
}

function dashBlock(s, t) {
  const bar = s.series
    .map(
      (d) =>
        `<span style="width:${((d.last / s.total) * 100).toFixed(3)}%;background:${d.color}" title="${esc(datasetName(d.label, t))}"></span>`,
    )
    .join('');

  const legend = s.series
    .map(
      (d) => `<li><span class="swatch" style="background:${d.color}"></span><span class="legend-name">${esc(datasetName(d.label, t))}</span><span class="legend-value">${num(d.last, 0)} BTC</span></li>`,
    )
    .join('');

  const stats = s.series
    .slice()
    .sort((a, b) => b.last - a.last)
    .map(
      (d) => `<div class="stat"><p class="eyebrow">${shortName(d.label)}</p><p class="stat-value">${num(d.last, 0)}</p><p class="stat-sub">${((d.last / s.total) * 100).toFixed(1)}% ${esc(t.dash.of_exposure)}</p></div>`,
    )
    .join('');

  return `<div class="dash">
      <div class="dash-headline">
        <p class="eyebrow">${esc(t.dash.total_eyebrow)}</p>
        <div class="headline-row">
          <div class="headline-badge"><span>${num(s.total, 0)} BTC</span></div>
          <figure class="share-figure">
            <div class="donut" style="--pct:${s.share.toFixed(1)}" role="img" aria-label="${s.share.toFixed(1)}% ${esc(t.dash.pct)}">
              <span class="donut-label">${s.share.toFixed(1)}%</span>
            </div>
            <figcaption>${esc(t.dash.pct)}</figcaption>
          </figure>
        </div>
        <p class="headline-sub" data-asof="${s.asOf}" data-stale="${esc(t.dash.stale)}">
          <span class="headline-usd" data-btc="${s.total}"></span>${esc(t.dash.snapshot)} ${s.asOf}
          · ${esc(t.dash.weekly)} <b>${signed(s.delta)} BTC</b>
        </p>
      </div>

      <div class="composition">
        <p class="eyebrow">${esc(t.dash.composition)}</p>
        <div class="bar" role="img" aria-label="${esc(t.dash.composition)}">${bar}</div>
        <ul class="legend">${legend}
          <li><span class="swatch swatch-safe"></span><span class="legend-name">${esc(t.dash.unexposed)}</span><span class="legend-value">${num(s.unexposed, 0)} BTC</span></li>
        </ul>
      </div>

      <div class="stats">${stats}</div>
      <p class="fine">${esc(t.dash.source)}</p>
    </div>`;
}

/* ------------------------------------------------------------------ *
 * Page rendering
 * ------------------------------------------------------------------ */

function get(obj, path) {
  return path.split('.').reduce((acc, k) => (acc == null ? acc : acc[k]), obj);
}

function hreflangBlock(locales) {
  const lines = locales.map(
    (l) => `<link rel="alternate" hreflang="${l.htmlLang}" href="${SITE}/${l.path}">`,
  );
  const xDefault = locales.find((l) => l.lang === 'en') || locales[0];
  lines.push(`<link rel="alternate" hreflang="x-default" href="${SITE}/${xDefault.path}">`);
  return lines.join('\n');
}

const CHECK_ICON =
  '<svg class="check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

function langMenu(locales, current) {
  return locales
    .map((l) => {
      const active = l.lang === current.lang;
      const attrs = active ? ' class="is-current" aria-current="page"' : '';
      return `        <a href="/${l.path}" hreflang="${l.htmlLang}"${attrs}><span>${esc(l.name)}</span>${active ? CHECK_ICON : ''}</a>`;
    })
    .join('\n');
}

function typeTable(t) {
  return TABLE_ROWS.map(([key, cls]) => {
    const type = t.types[key];
    const row = t.method.rows[key];
    return `          <tr class="r-${cls}"><th scope="row"><span class="t-name">${esc(type.name)}</span><span class="t-full">${esc(type.full)}</span></th><td>${esc(row.when)}</td><td>${esc(row.how)}</td></tr>`;
  }).join('\n');
}

function renderPage(tpl, t, locales, series) {
  const root = t.path ? '../'.repeat(t.path.split('/').filter(Boolean).length) : '';

  const vars = {
    htmlLang: t.htmlLang,
    path: t.path,
    root,
    'site.base': SITE + '/',
    hreflang: hreflangBlock(locales),
    langmenu: langMenu(locales, t),
    typetable: typeTable(t),
    bullets: t.method.bullets.map((b) => `      <li>${b}</li>`).join('\n'),
    todo: t.method.todo.map((b) => `      <li>${b}</li>`).join('\n'),
    DASH: dashBlock(series, t),
  };

  return tpl.replace(/\{\{([\w.-]+)\}\}/g, (match, key) => {
    if (key in vars) return vars[key];
    const value = get(t, key);
    return value == null ? match : String(value);
  });
}

/* ------------------------------------------------------------------ *
 * Sitemap
 * ------------------------------------------------------------------ */

function sitemapXml(locales, asOf) {
  const en = locales.find((l) => l.lang === 'en') || locales[0];

  const alternates = (current) =>
    locales
      .map(
        (o) =>
          `    <xhtml:link rel="alternate" hreflang="${o.htmlLang}" href="${SITE}/${o.path}"/>`,
      )
      .concat(`    <xhtml:link rel="alternate" hreflang="x-default" href="${SITE}/${en.path}"/>`)
      .join('\n');

  const urls = locales
    .map(
      (l) => `  <url>
    <loc>${SITE}/${l.path}</loc>
${alternates(l)}
    <lastmod>${asOf}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>${l.lang === en.lang ? '1.0' : '0.8'}</priority>
  </url>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls}
</urlset>
`;
}

const robotsTxt = () => `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`;

/* ------------------------------------------------------------------ *
 * Main
 * ------------------------------------------------------------------ */

async function main() {
  const check = process.argv.includes('--check');

  const files = (await readdir(I18N_DIR)).filter((f) => f.endsWith('.json'));
  const locales = [];
  for (const f of files) {
    locales.push(JSON.parse(await readFile(join(I18N_DIR, f), 'utf8')));
  }
  locales.sort((a, b) => ORDER.indexOf(a.lang) - ORDER.indexOf(b.lang));

  if (locales.length !== ORDER.length) {
    throw new Error(`expected ${ORDER.length} locales, found ${locales.length}: ${locales.map((l) => l.lang).join(', ')}`);
  }
  for (const lang of ORDER) {
    if (!locales.some((l) => l.lang === lang)) throw new Error(`missing locale: ${lang}`);
  }

  // Structural check: every locale must carry the same key set as English.
  const flatten = (o, prefix = '') =>
    Object.entries(o).flatMap(([k, v]) =>
      v && typeof v === 'object' && !Array.isArray(v)
        ? flatten(v, prefix + k + '.')
        : [prefix + k],
    );
  const enKeys = flatten(locales.find((l) => l.lang === 'en')).sort();
  for (const l of locales) {
    const keys = flatten(l).sort();
    const missing = enKeys.filter((k) => !keys.includes(k));
    const extra = keys.filter((k) => !enKeys.includes(k));
    if (missing.length || extra.length) {
      throw new Error(
        `${l.lang}: key mismatch\n  missing: ${missing.join(', ') || 'none'}\n  extra: ${extra.join(', ') || 'none'}`,
      );
    }
  }

  const tpl = await readFile(TEMPLATE, 'utf8');
  const series = await loadSeries();

  const expected = locales.map((t) => ({
    file: join(ROOT, t.path, 'index.html'),
    label: `${t.path || './'}index.html`,
    html: renderPage(tpl, t, locales, series),
  }));
  expected.push({ file: join(ROOT, 'sitemap.xml'), label: 'sitemap.xml', html: sitemapXml(locales, series.asOf) });
  expected.push({ file: join(ROOT, 'robots.txt'), label: 'robots.txt', html: robotsTxt() });

  let stale = 0;
  for (const item of expected) {
    if (check) {
      let current = '';
      try {
        current = await readFile(item.file, 'utf8');
      } catch {
        current = '';
      }
      if (current !== item.html) {
        console.error(`stale: ${item.label}`);
        stale += 1;
      }
      continue;
    }
    await mkdir(dirname(item.file), { recursive: true });
    await writeFile(item.file, item.html);
  }

  if (check) {
    if (stale) process.exit(1);
    console.log('all pages up to date');
    return;
  }

  // Client dictionary: one module per locale, so a page only downloads its own.
  const langDir = join(ROOT, 'assets/js/lang');
  await mkdir(langDir, { recursive: true });
  for (const t of locales) {
    const pick = {};
    for (const key of CLIENT_KEYS) pick[key] = t[key];
    await writeFile(
      join(langDir, `${t.lang}.js`),
      `// Generated by scripts/build.mjs — do not edit.\nexport const DICT = ${JSON.stringify(pick, null, 2)};\n`,
    );
  }

  await writeFile(join(ROOT, 'sitemap.xml'), sitemapXml(locales, series.asOf));
  await writeFile(join(ROOT, 'robots.txt'), robotsTxt());

  console.log(
    `built ${locales.length} pages · ${num(series.total, 0)} BTC (${series.share.toFixed(1)}%) as of ${series.asOf}`,
  );
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
