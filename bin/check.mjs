#!/usr/bin/env node
/**
 * CLI checker — same engine the page uses.
 *
 *   node bin/check.mjs 1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa
 *   node bin/check.mjs --json btc:bc1p... eth:0x...
 *
 * Useful for verifying the detection logic without a browser, and for the
 * unit tests that assert real verdicts against live chain state.
 */

import { detectChain } from '../assets/js/core/address.js';
import { renderNote } from '../assets/js/core/notes.js';
import { formatAge } from '../assets/js/core/result.js';
import { checkBtc } from '../assets/js/chains/btc.js';
import { checkEth } from '../assets/js/chains/eth.js';
import { checkSol } from '../assets/js/chains/sol.js';

const CHECKERS = { btc: checkBtc, eth: checkEth, sol: checkSol };

const LABELS = {
  safe: '暂未暴露',
  mempool: '内存池窗口',
  exposed: '已暴露',
  always: '结构上暴露',
  na: '不适用',
  empty: '空地址',
  error: '查询失败',
};

function parseArg(raw) {
  const m = raw.match(/^(btc|eth|sol)\s*[:,]\s*(\S+)$/i);
  if (m) return { chain: m[1].toLowerCase(), address: m[2] };
  return { chain: detectChain(raw), address: raw.trim() };
}

async function run(raw) {
  const { chain, address } = parseArg(raw);
  if (!chain || !CHECKERS[chain]) {
    return { chain: null, address, status: 'error', error: '无法识别地址格式' };
  }
  try {
    return await CHECKERS[chain](address);
  } catch (err) {
    return { chain, address, status: 'error', error: err?.message || String(err) };
  }
}

function line(r) {
  const st = LABELS[r.status] || r.status;
  const value = r.valueAtRisk == null ? '—' : `${r.valueAtRisk} ${r.valueUnit}`;
  const reveal = r.revealTime
    ? `首次公开 ${new Date(r.revealTime * 1000).toISOString().slice(0, 10)}（已 ${formatAge(Math.floor(Date.now() / 1000 - r.revealTime))}）`
    : r.structural
      ? '自创建起公开'
      : '—';

  const out = [
    `${r.chainLabel || r.chain || '?'}  ${r.type}`,
    `  地址   ${r.address}`,
    `  状态   ${st}${r.error ? `  (${r.error})` : ''}`,
    `  金额   ${value}`,
    `  时间   ${reveal}`,
  ];
  if (r.notes?.length) for (const n of r.notes) out.push(`  · ${renderNote(n, 'en')}`);
  return out.join('\n');
}

async function main() {
  const argv = process.argv.slice(2);
  const json = argv.includes('--json');
  const inputs = argv.filter((a) => a !== '--json');

  if (!inputs.length) {
    console.error('usage: node bin/check.mjs [--json] <address|chain:address> ...');
    process.exit(1);
  }

  const results = await Promise.all(inputs.map(run));

  if (json) {
    console.log(JSON.stringify(results, null, 2));
    return;
  }

  for (const r of results) {
    console.log(line(r));
    console.log('');
  }
}

main();
