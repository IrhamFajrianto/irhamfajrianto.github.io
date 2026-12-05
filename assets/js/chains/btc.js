import { btcClassify } from '../core/address.js';
import { getJson } from '../util/http.js';
import { RISK } from '../core/explain.js';
import { makeResult, errorResult } from '../core/result.js';

const API = 'https://mempool.space/api';

/** How far back to walk transaction history looking for the first reveal. */
const MAX_PAGES = 5; // 50 tx/page
const PAGE_SIZE_GUESS = 50;

/**
 * Walk an address's history newest -> oldest, returning the oldest transaction
 * seen and the oldest transaction that spends from it.
 *
 * The API paginates backwards with `after_txid`, which is the only way to reach
 * the origin of an address. We cap the walk so a 60k-transaction address cannot
 * stall the page; `exhausted: false` tells the caller the answer is a lower bound.
 */
async function walkHistory(address) {
  let after = null;
  let oldest = null;
  let firstSpend = null;
  let pages = 0;
  let exhausted = false;

  while (pages < MAX_PAGES) {
    const url = `${API}/address/${address}/txs${after ? `?after_txid=${after}` : ''}`;
    const page = await getJson(url);
    if (!Array.isArray(page) || page.length === 0) {
      exhausted = true;
      break;
    }
    pages += 1;

    const next = page[page.length - 1].txid;
    if (next === after) {
      exhausted = true;
      break;
    }

    for (const tx of page) {
      const time = tx.status?.block_time ?? null;
      if (time == null) continue; // unconfirmed
      const entry = { txid: tx.txid, height: tx.status?.block_height ?? null, time };

      if (!oldest || time < oldest.time) oldest = entry;

      const spendsFromSelf = (tx.vin || []).some(
        (vin) => vin.prevout?.scriptpubkey_address === address,
      );
      if (spendsFromSelf && (!firstSpend || time < firstSpend.time)) firstSpend = entry;
    }

    after = next;
  }

  return { oldest, firstSpend, exhausted, pages };
}

/**
 * @param {string} input
 * @returns {Promise<import('../core/result.js').CheckResult>}
 */
export async function checkBtc(input) {
  const address = String(input).trim();
  const cls = btcClassify(address);

  if (!cls) return errorResult('btc', 'Bitcoin', address, 'invalid_address');

  if (cls.type === 'testnet') {
    return makeResult({
      chain: 'btc', chainLabel: 'Bitcoin', address, type: 'testnet', status: RISK.NA,
      valueUnit: 'BTC',
      notes: [{ code: 'testnet' }],
    });
  }

  if (cls.type === 'unknown_witness') {
    return makeResult({
      chain: 'btc', chainLabel: 'Bitcoin', address, type: 'unknown_witness', status: RISK.NA,
      valueUnit: 'BTC',
      notes: [{ code: 'unknown_witness' }],
    });
  }

  // P2PK / P2MS carry the key inside the locking script. There is no address to
  // look up and the public API exposes no script index, so we can state the
  // exposure fact but not the balance.
  if (cls.type === 'p2pk' || cls.type === 'p2ms') {
    return makeResult({
      chain: 'btc', chainLabel: 'Bitcoin', address, type: cls.type, status: RISK.ALWAYS,
      structural: true, onChain: true,
      notes: [{ code: 'p2pk_no_index' }],
    });
  }

  const stats = await getJson(`${API}/address/${address}`);
  const chain = stats.chain_stats || {};
  const mempool = stats.mempool_stats || {};

  const fundedCount = chain.funded_txo_count || 0;
  const spentCount = chain.spent_txo_count || 0;
  const balanceSats = (chain.funded_txo_sum || 0) - (chain.spent_txo_sum || 0);
  const inMempool = (mempool.spent_txo_count || 0) > 0;

  let type = cls.type;
  let status;
  let structural = cls.type === 'p2tr';
  let onChain = spentCount > 0 || structural;

  if (inMempool) {
    // Live window: the key is broadcast right now, attackable until confirmation.
    status = RISK.MEMPOOL;
    onChain = true;
  } else if (structural) {
    status = RISK.ALWAYS;
  } else if (spentCount > 0) {
    status = RISK.EXPOSED;
  } else if (fundedCount > 0) {
    status = RISK.SAFE;
  } else {
    status = RISK.EMPTY;
  }

  const result = makeResult({
    chain: 'btc',
    chainLabel: 'Bitcoin',
    address,
    type,
    status,
    valueAtRisk: balanceSats / 1e8,
    valueUnit: 'BTC',
    onChain,
    inMempool,
    structural,
  });

  // Reveal metadata is only meaningful when the key is (or has been) public.
  if (onChain && fundedCount > 0) {
    try {
      const history = await walkHistory(address);
      if (history.firstSpend) {
        result.revealHeight = history.firstSpend.height;
        result.revealTime = history.firstSpend.time;
      }
      if (history.oldest) {
        result.createdHeight = history.oldest.height;
        result.createdTime = history.oldest.time;
      }
      if (!history.exhausted) {
        result.notes.push({ code: 'history_capped' });
      }
    } catch {
      result.notes.push({ code: 'history_failed' });
    }
  }

  if (inMempool) {
    result.notes.unshift({ code: 'mempool' });
  }

  // We take the conservative reading: any spend may have revealed a key. Strict
  // redeem-script parsing (the ChainQuery lower bound) would clear the small set
  // of P2SH/P2WSH scripts whose spend reveals no public key at all.
  if ((type === 'p2sh' || type === 'p2wsh') && onChain) {
    result.notes.push({ code: 'p2sh_loose' });
  }

  return result;
}
