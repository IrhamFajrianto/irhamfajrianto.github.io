/**
 * Risk states.
 *
 * The prose for each state now lives in i18n/*.json (`status.*`) so the page is
 * translated at build time. This module only defines the vocabulary the engine
 * and the UI agree on.
 */

export const RISK = {
  /** Public key is still behind the hash layer. */
  SAFE: 'safe',
  /** A spend is in the mempool right now — the key is public for about a block. */
  MEMPOOL: 'mempool',
  /** The key has been committed to the chain permanently. */
  EXPOSED: 'exposed',
  /** Exposed by construction: P2TR, P2PK, bare multisig, Solana EOA. */
  ALWAYS: 'always',
  /** No private key to recover: contract account or program-derived address. */
  NA: 'na',
  /** The address has never received funds. */
  EMPTY: 'empty',
  /** The lookup itself failed. */
  ERROR: 'error',
};

export const RISK_KEYS = Object.values(RISK);
