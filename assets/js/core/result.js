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

const EN_AGE = {
  now: 'just now',
  minutes: '{n}m',
  hours: '{n}h',
  days: '{n}d',
  months: '{n}mo',
  years: '{n}y',
};

/**
 * Seconds -> a compact age, using the caller's unit templates.
 * Templates come from the locale (`age` key) so the same function reads
 * "3.7y" in English and "3.7 年" in Chinese.
 */
export function formatAge(seconds, age = EN_AGE) {
  if (seconds == null || Number.isNaN(seconds) || seconds < 0) return '\u2014';
  const fill = (tpl, n) => tpl.replace('{n}', String(n));

  if (seconds < 3600) {
    const m = Math.max(1, Math.round(seconds / 60));
    return m <= 1 ? age.now : fill(age.minutes, m);
  }
  const day = 86400;
  if (seconds < day) return fill(age.hours, Math.round(seconds / 3600));
  if (seconds < day * 60) return fill(age.days, Math.round(seconds / day));
  if (seconds < day * 365) return fill(age.months, (seconds / (day * 30.44)).toFixed(1));

  const y = seconds / (day * 365.25);
  return fill(age.years, y > 10 ? Math.round(y) : y.toFixed(1));
}
