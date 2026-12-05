import { isEthAddress } from '../core/address.js';
import { rpc } from '../util/http.js';
import { RISK } from '../core/explain.js';
import { makeResult, errorResult } from '../core/result.js';

const RPC = 'https://ethereum-rpc.publicnode.com';

/** EIP-7702 delegation designator: 0xef0100 || 20-byte delegate address. */
function classifyCode(code) {
  if (!code || code === '0x') return 'eoa';
  if (code.startsWith('0xef0100') && code.length === 2 + 6 + 40) return 'eoa_7702';
  return 'contract';
}

function weiToEth(hex) {
  const wei = BigInt(hex);
  const whole = wei / 10n ** 18n;
  const frac = wei % 10n ** 18n;
  if (frac === 0n) return Number(whole);
  return Number(whole) + Number(frac) / 1e18;
}

/**
 * @param {string} input
 * @returns {Promise<import('../core/result.js').CheckResult>}
 */
export async function checkEth(input) {
  const address = String(input).trim().toLowerCase();

  if (!isEthAddress(address)) {
    return errorResult('eth', 'Ethereum', address, 'invalid_address');
  }

  const [code, noncePendingHex, nonceLatestHex, balanceHex] = await Promise.all([
    rpc(RPC, 'eth_getCode', [address, 'latest']),
    rpc(RPC, 'eth_getTransactionCount', [address, 'pending']),
    rpc(RPC, 'eth_getTransactionCount', [address, 'latest']),
    rpc(RPC, 'eth_getBalance', [address, 'latest']),
  ]);

  const type = classifyCode(code);
  const noncePending = parseInt(noncePendingHex, 16);
  const nonceLatest = parseInt(nonceLatestHex, 16);

  let status;
  let inMempool = false;
  let onChain = false;

  if (type === 'contract') {
    status = RISK.NA;
  } else if (noncePending > 0 && nonceLatest === 0) {
    // A transaction is sitting in the mempool: the key is broadcast already.
    status = RISK.MEMPOOL;
    inMempool = true;
    onChain = true;
  } else if (nonceLatest > 0) {
    status = RISK.EXPOSED;
    onChain = true;
  } else {
    status = RISK.SAFE;
  }

  const result = makeResult({
    chain: 'eth',
    chainLabel: 'Ethereum',
    address,
    type,
    status,
    valueAtRisk: weiToEth(balanceHex),
    valueUnit: 'ETH',
    onChain,
    inMempool,
    structural: false,
  });

  if (type === 'eoa' || type === 'eoa_7702') {
    result.notes.push({ code: 'eth_nonce', vars: { n: noncePending } });
  }

  if (type === 'eoa_7702') {
    result.notes.push({ code: 'eth_7702' });
  }
  if (type === 'contract') {
    result.notes.push({ code: 'eth_contract' });
    result.notes.push({ code: 'eth_contract_nonce' });
  }
  if (inMempool) {
    result.notes.unshift({ code: 'mempool' });
  }

  return result;
}
