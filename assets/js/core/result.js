import { RISK } from './explain.js';

/**
 * One shape for every chain's answer.
 *
 * Fields that don't apply are simply absent rather than faked, so the UI can
 * render generically and future chains only need to fill this in.
 *
 * @typedef {Object} CheckResult
 * @property {'btc'|'eth'|'sol'} chain
 * @property {string} chainLabel
 * @property {string} address
 * @property {string} type            key into TYPE_INFO
 * @property {string} status          one of RISK.*
 * @property {number|null} valueAtRisk
 * @property {string} valueUnit
 * @property {boolean} onChain        public key already committed on chain
 * @property {boolean} inMempool      public key currently broadcast in mempool
 * @property {boolean} structural     exposed by construction, spend history irrelevant
 * @property {number|null} revealHeight
 * @property {number|null} revealTime   unix seconds
 * @property {number|null} createdHeight
 * @property {number|null} createdTime
 * @property {string[]} notes
 * @property {string|null} error
 */

export function makeResult(partial) {
  return {
    chain: null,
    chainLabel: '',
    address: '',
    type: 'unknown',
    status: RISK.ERROR,
    valueAtRisk: null,
    valueUnit: '',
    onChain: false,
    inMempool: false,
    structural: false,
    revealHeight: null,
    revealTime: null,
    createdHeight: null,
    createdTime: null,
    notes: [],
    error: null,
    ...partial,
  };
}

export function errorResult(chain, chainLabel, address, message, type = 'unknown') {
  return makeResult({ chain, chainLabel, address, type, status: RISK.ERROR, error: message });
}

/** Seconds -> "3.2 年" / "17 天" / "刚刚". */
export function formatAge(seconds) {
  if (seconds == null || Number.isNaN(seconds)) return '—';
  if (seconds < 0) return '—';
  const day = 86400;
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))} 分钟`;
  if (seconds < day) return `${Math.round(seconds / 3600)} 小时`;
  if (seconds < day * 60) return `${Math.round(seconds / day)} 天`;
  if (seconds < day * 365) return `${(seconds / (day * 30.44)).toFixed(1)} 个月`;
  return `${(seconds / (day * 365.25)).toFixed(seconds / (day * 365.25) > 10 ? 0 : 1)} 年`;
}
