/**
 * Deterministic engine tests. No network: fetch is stubbed per test.
 *
 * These cover the branch that matters most — deciding whether a public key has
 * been revealed — including the mempool window and the Solana control link from
 * a token account to its owning wallet.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { checkBtc } from '../assets/js/chains/btc.js';
import { checkEth } from '../assets/js/chains/eth.js';
import { checkSol } from '../assets/js/chains/sol.js';
import { RISK } from '../assets/js/core/explain.js';

/** Known-good curve samples, verified against live chain data. */
const ON_CURVE = 'MfDuWeqSHEqTFVYZ7LoexgAK9dxk7cy4DFJWjWMGVWa';
const OFF_CURVE = '2eK992V29b5txfnf3UWwQrfYeEe6Jo7rmnG7Ayt6SQ8T';

const P2PKH = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa';
const P2TR = 'bc1pn7dxdhk8sts6kva90usdy3lhlsukarlt7hk4qqnqpmvzmj3ykt7qgfqxc6';
const ETH = '0x1111111111111111111111111111111111111111';

function mockFetch(handler) {
  globalThis.fetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    const result = handler(String(url), body);
    if (result === undefined) {
      throw new Error(`unexpected request: ${url} ${body?.method ?? ''}`);
    }
    return {
      ok: true,
      status: 200,
      json: async () => result,
      text: async () => JSON.stringify(result),
    };
  };
}

const rpcOk = (result) => ({ jsonrpc: '2.0', id: 1, result });

const btcStats = ({ funded = 1, spent = 0, fundedSum = 0, spentSum = 0, mempoolSpent = 0 }) => ({
  chain_stats: {
    funded_txo_count: funded,
    funded_txo_sum: fundedSum,
    spent_txo_count: spent,
    spent_txo_sum: spentSum,
    tx_count: funded + spent,
  },
  mempool_stats: { funded_txo_count: 0, funded_txo_sum: 0, spent_txo_count: mempoolSpent, spent_txo_sum: 0, tx_count: mempoolSpent },
});

/* ------------------------------------------------------------------ *
 * Bitcoin
 * ------------------------------------------------------------------ */

test('btc: never spent hashed address is SAFE', async () => {
  mockFetch((url) => {
    if (url.endsWith(`/address/${P2PKH}`)) {
      return btcStats({ funded: 83655, fundedSum: 5773910941, spent: 0 });
    }
    return undefined;
  });

  const r = await checkBtc(P2PKH);
  assert.equal(r.status, RISK.SAFE);
  assert.equal(r.type, 'p2pkh');
  assert.equal(r.valueAtRisk, 57.73910941);
  assert.equal(r.onChain, false);
});

test('btc: spent hashed address is EXPOSED and reports first reveal', async () => {
  const revealTime = 1_700_000_000;
  mockFetch((url) => {
    if (url.endsWith(`/address/${P2PKH}`)) {
      return btcStats({ funded: 20, spent: 3, fundedSum: 5e8, spentSum: 2e8 });
    }
    if (url.includes(`/address/${P2PKH}/txs`)) {
      return [
        {
          txid: 'aa'.repeat(32),
          status: { confirmed: true, block_height: 800000, block_time: revealTime },
          vin: [{ prevout: { scriptpubkey_address: P2PKH } }],
        },
      ];
    }
    return undefined;
  });

  const r = await checkBtc(P2PKH);
  assert.equal(r.status, RISK.EXPOSED);
  assert.equal(r.onChain, true);
  assert.equal(r.valueAtRisk, 3);
  assert.equal(r.revealTime, revealTime);
  assert.equal(r.revealHeight, 800000);
});

test('btc: a spend sitting in the mempool is its own state', async () => {
  mockFetch((url) => {
    if (url.endsWith(`/address/${P2PKH}`)) {
      return btcStats({ funded: 10, spent: 0, fundedSum: 1e8, mempoolSpent: 1 });
    }
    if (url.includes('/txs')) return [];
    return undefined;
  });

  const r = await checkBtc(P2PKH);
  assert.equal(r.status, RISK.MEMPOOL);
  assert.equal(r.inMempool, true);
  assert.equal(r.onChain, true);
});

test('btc: every taproot output is exposed by construction', async () => {
  mockFetch((url) => {
    if (url.endsWith(`/address/${P2TR}`)) return btcStats({ funded: 1, fundedSum: 39648 });
    if (url.includes('/txs')) return [];
    return undefined;
  });

  const r = await checkBtc(P2TR);
  assert.equal(r.type, 'p2tr');
  assert.equal(r.status, RISK.ALWAYS);
  assert.equal(r.structural, true);
  assert.equal(r.onChain, true);
});

test('btc: empty address is EMPTY, not SAFE', async () => {
  mockFetch((url) => {
    if (url.endsWith(`/address/${P2PKH}`)) return btcStats({ funded: 0 });
    return undefined;
  });
  const r = await checkBtc(P2PKH);
  assert.equal(r.status, RISK.EMPTY);
});

test('btc: raw P2PK key is exposed without any lookup', async () => {
  mockFetch(() => {
    throw new Error('P2PK must not hit the network');
  });
  const r = await checkBtc('0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798');
  assert.equal(r.type, 'p2pk');
  assert.equal(r.status, RISK.ALWAYS);
});

test('btc: invalid input is an error, never a silent SAFE', async () => {
  mockFetch(() => undefined);
  const r = await checkBtc('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb');
  assert.equal(r.status, RISK.ERROR);
});

/* ------------------------------------------------------------------ *
 * Ethereum
 * ------------------------------------------------------------------ */

function ethHandler({ code = '0x', pending = 0, latest = 0, balance = '0x0' }) {
  return (url, body) => {
    const method = body?.method;
    if (method === 'eth_getCode') return rpcOk(code);
    if (method === 'eth_getTransactionCount') {
      return rpcOk(`0x${(body.params[1] === 'pending' ? pending : latest).toString(16)}`);
    }
    if (method === 'eth_getBalance') return rpcOk(balance);
    return undefined;
  };
}

test('eth: account that never sent is SAFE', async () => {
  mockFetch(ethHandler({ pending: 0, latest: 0, balance: '0xde0b6b3a7640000' }));
  const r = await checkEth(ETH);
  assert.equal(r.status, RISK.SAFE);
  assert.equal(r.type, 'eoa');
  assert.equal(r.valueAtRisk, 1);
});

test('eth: any past outgoing transaction is EXPOSED', async () => {
  mockFetch(ethHandler({ pending: 5975, latest: 5975 }));
  const r = await checkEth(ETH);
  assert.equal(r.status, RISK.EXPOSED);
  assert.equal(r.onChain, true);
});

test('eth: pending-only nonce means the key is in the mempool right now', async () => {
  mockFetch(ethHandler({ pending: 1, latest: 0 }));
  const r = await checkEth(ETH);
  assert.equal(r.status, RISK.MEMPOOL);
  assert.equal(r.inMempool, true);
});

test('eth: EIP-7702 delegation is still an EOA', async () => {
  mockFetch(ethHandler({ code: `0xef0100${'ab'.repeat(20)}`, pending: 3, latest: 3 }));
  const r = await checkEth(ETH);
  assert.equal(r.type, 'eoa_7702');
  assert.equal(r.status, RISK.EXPOSED);
});

test('eth: a real contract has no key to steal', async () => {
  mockFetch(ethHandler({ code: '0x6080604052', pending: 1, latest: 1 }));
  const r = await checkEth(ETH);
  assert.equal(r.type, 'contract');
  assert.equal(r.status, RISK.NA);
});

/* ------------------------------------------------------------------ *
 * Solana
 * ------------------------------------------------------------------ */

function solHandler({ balance = 0, account = null, tokens = [] }) {
  return (url, body) => {
    const method = body?.method;
    if (method === 'getBalance') return rpcOk({ context: {}, value: balance });
    if (method === 'getAccountInfo') return rpcOk({ context: {}, value: account });
    if (method === 'getTokenAccountsByOwner') {
      // A token account belongs to exactly one token program; only answer for
      // the legacy one so the two parallel calls cannot double count.
      const programId = body.params?.[1]?.programId;
      return rpcOk({
        context: {},
        value: programId === 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' ? tokens : [],
      });
    }
    return undefined;
  };
}

test('sol: an on-curve address is exposed from birth', async () => {
  mockFetch(solHandler({ balance: 1_500_000_000 }));
  const r = await checkSol(ON_CURVE);
  assert.equal(r.type, 'sol_eoa');
  assert.equal(r.status, RISK.ALWAYS);
  assert.equal(r.valueAtRisk, 1.5);
});

test('sol: an off-curve PDA has no private key', async () => {
  mockFetch(
    solHandler({
      balance: 40_000_000,
      account: { owner: 'whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc', data: ['', 'base64'], lamports: 40_000_000 },
    }),
  );
  const r = await checkSol(OFF_CURVE);
  assert.equal(r.type, 'sol_pda');
  assert.equal(r.status, RISK.NA);
});

test('sol: a token account inherits exposure from its owning wallet', async () => {
  const mint = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  mockFetch(
    solHandler({
      account: {
        owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
        data: {
          parsed: {
            type: 'account',
            info: { mint, owner: ON_CURVE, tokenAmount: { uiAmount: 3216951.25, decimals: 6 } },
          },
          program: 'spl-token',
        },
      },
    }),
  );

  const r = await checkSol(OFF_CURVE);
  assert.equal(r.type, 'sol_token_account');
  // The address is off-curve, but the money is controlled by an on-curve key.
  assert.equal(r.status, RISK.ALWAYS);
  assert.equal(r.controller, ON_CURVE);
});

test('sol: SPL holdings are listed for a wallet', async () => {
  mockFetch(
    solHandler({
      tokens: [
        {
          account: {
            data: {
              parsed: {
                info: { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', tokenAmount: { uiAmount: 42, decimals: 6 } },
              },
            },
          },
        },
      ],
    }),
  );
  const r = await checkSol(ON_CURVE);
  assert.equal(r.tokenCount, 1);
  assert.equal(r.tokens[0].amount, 42);
});

test('sol: invalid base58 is an error', async () => {
  mockFetch(() => undefined);
  const r = await checkSol('not-a-solana-address');
  assert.equal(r.status, RISK.ERROR);
});
