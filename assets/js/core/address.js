/**
 * Address decoding and classification for Bitcoin, Ethereum and Solana.
 *
 * Everything here is synchronous and dependency-free so it can be unit tested
 * under Node and so the UI can classify an address without a network round trip.
 *
 * The classification decides *which* exposure model applies, so it is the most
 * safety-critical code in the project. Getting P2TR wrong (treating it as a
 * hashed type) would silently report "safe" for an address that is exposed by
 * construction.
 */

import { sha256d } from '../util/sha256.js';

export const hexToBytes = (hex) => {
  const h = hex.startsWith('0x') ? hex.slice(2) : hex;
  if (h.length % 2 !== 0 || /[^0-9a-fA-F]/.test(h)) return null;
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
};

export const bytesToHex = (bytes) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/* ------------------------------------------------------------------ *
 * base58 / base58check
 * ------------------------------------------------------------------ */

const B58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const B58_MAP = new Map([...B58_ALPHABET].map((c, i) => [c, BigInt(i)]));

/**
 * Decode a base58 string to bytes.
 * Returns null on any character outside the alphabet.
 * @param {string} str
 * @returns {Uint8Array | null}
 */
export function base58Decode(str) {
  if (typeof str !== 'string' || str.length === 0) return null;

  let num = 0n;
  for (const ch of str) {
    const v = B58_MAP.get(ch);
    if (v === undefined) return null;
    num = num * 58n + v;
  }

  const body = [];
  while (num > 0n) {
    body.push(Number(num & 0xffn));
    num >>= 8n;
  }
  body.reverse();

  // Leading '1' characters encode leading zero bytes.
  let zeros = 0;
  while (zeros < str.length && str[zeros] === '1') zeros++;

  const out = new Uint8Array(zeros + body.length);
  out.set(body, zeros);
  return out;
}

/**
 * Decode a Bitcoin base58check string, verifying the 4-byte double-SHA256
 * checksum. Returns the payload (version byte + body) or null.
 * @param {string} str
 * @returns {Uint8Array | null}
 */
export function base58CheckDecode(str) {
  if (typeof str !== 'string' || str.length < 26 || str.length > 35) return null;
  const raw = base58Decode(str);
  if (!raw || raw.length < 5) return null;

  const payload = raw.subarray(0, raw.length - 4);
  const checksum = raw.subarray(raw.length - 4);
  const expected = sha256d(payload);

  for (let i = 0; i < 4; i++) if (expected[i] !== checksum[i]) return null;
  return payload;
}

/* ------------------------------------------------------------------ *
 * bech32 / bech32m (BIP-173, BIP-350)
 * ------------------------------------------------------------------ */

const BECH32_CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const BECH32_GENERATORS = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
const BECH32M_CONST = 0x2bc830a3;

function bech32Polymod(values) {
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= BECH32_GENERATORS[i];
  }
  return chk >>> 0;
}

function convertBits(data, fromBits, toBits, pad) {
  let acc = 0;
  let bits = 0;
  const out = [];
  const maxv = (1 << toBits) - 1;

  for (const value of data) {
    if (value < 0 || value >> fromBits !== 0) return null;
    acc = (acc << fromBits) | value;
    bits += fromBits;
    while (bits >= toBits) {
      bits -= toBits;
      out.push((acc >> bits) & maxv);
    }
  }

  if (pad) {
    if (bits > 0) out.push((acc << (toBits - bits)) & maxv);
  } else if (bits >= fromBits || ((acc << (toBits - bits)) & maxv) !== 0) {
    return null;
  }
  return out;
}

/**
 * Decode a segwit address.
 * @param {string} str
 * @returns {{hrp: string, version: number, program: Uint8Array, encoding: 'bech32'|'bech32m'} | null}
 */
export function bech32Decode(str) {
  if (typeof str !== 'string' || str.length < 8 || str.length > 90) return null;
  if (str.toLowerCase() !== str && str.toUpperCase() !== str) return null; // mixed case is invalid

  const s = str.toLowerCase();
  const sep = s.lastIndexOf('1');
  if (sep < 1 || sep + 7 > s.length) return null;

  const hrp = s.slice(0, sep);
  const words = [];
  for (const ch of s.slice(sep + 1)) {
    const v = BECH32_CHARSET.indexOf(ch);
    if (v === -1) return null;
    words.push(v);
  }

  const expanded = [];
  for (let i = 0; i < hrp.length; i++) expanded.push(hrp.charCodeAt(i) >>> 5);
  expanded.push(0);
  for (let i = 0; i < hrp.length; i++) expanded.push(hrp.charCodeAt(i) & 31);

  const checksum = bech32Polymod(expanded.concat(words));
  const encoding = checksum === 1 ? 'bech32' : checksum === BECH32M_CONST ? 'bech32m' : null;
  if (!encoding) return null;

  const payload = words.slice(0, -6); // strip 6 checksum words
  if (payload.length < 1) return null;

  const version = payload[0];
  if (version > 16) return null;

  const program = convertBits(payload.slice(1), 5, 8, false);
  if (!program || program.length < 2 || program.length > 40) return null;

  // BIP-350: witness v0 must be bech32, v1+ must be bech32m.
  if (version === 0 && encoding !== 'bech32') return null;
  if (version !== 0 && encoding !== 'bech32m') return null;
  // BIP-173: v0 programs are 20 or 32 bytes.
  if (version === 0 && program.length !== 20 && program.length !== 32) return null;

  return { hrp, version, program: new Uint8Array(program), encoding };
}

/* ------------------------------------------------------------------ *
 * Bitcoin classification
 * ------------------------------------------------------------------ */

const BTC_NETWORKS = {
  bc: 'mainnet',
  tb: 'testnet',
  bcrt: 'regtest',
};

/**
 * Classify a Bitcoin address into its script type.
 *
 * @param {string} address
 * @returns {{
 *   type: 'p2pkh'|'p2sh'|'p2wpkh'|'p2wsh'|'p2tr'|'p2pk'|'p2ms'|'unknown_witness'|'testnet',
 *   network: string,
 *   version: number|null,
 *   program: Uint8Array|null
 * } | null}
 */
export function btcClassify(address) {
  if (typeof address !== 'string') return null;
  const addr = address.trim();
  if (!addr) return null;

  const lower = addr.toLowerCase();

  // --- segwit (bech32 / bech32m) ---
  if (lower.startsWith('bc1') || lower.startsWith('tb1') || lower.startsWith('bcrt1')) {
    const d = bech32Decode(addr);
    if (!d) return null;

    const network = BTC_NETWORKS[d.hrp] || d.hrp;
    if (network !== 'mainnet') return { type: 'testnet', network, version: d.version, program: d.program };

    if (d.version === 0 && d.program.length === 20) {
      return { type: 'p2wpkh', network, version: 0, program: d.program };
    }
    if (d.version === 0 && d.program.length === 32) {
      return { type: 'p2wsh', network, version: 0, program: d.program };
    }
    // Taproot: the address *is* the tweaked x-only public key. No hash layer.
    if (d.version === 1 && d.program.length === 32) {
      return { type: 'p2tr', network, version: 1, program: d.program };
    }
    return { type: 'unknown_witness', network, version: d.version, program: d.program };
  }

  // --- raw public key (P2PK has no address format) ---
  // 33-byte compressed: 02/03 prefix. 65-byte uncompressed: 04 prefix.
  if (/^(02|03)[0-9a-fA-F]{64}$/.test(addr)) return { type: 'p2pk', network: 'mainnet', version: null, program: null, compressed: true };
  if (/^04[0-9a-fA-F]{128}$/.test(addr)) return { type: 'p2pk', network: 'mainnet', version: null, program: null, compressed: false };

  // --- legacy base58check ---
  const payload = base58CheckDecode(addr);
  if (!payload || payload.length !== 21) return null;

  const version = payload[0];
  if (version === 0x00) return { type: 'p2pkh', network: 'mainnet', version, program: payload.subarray(1) };
  if (version === 0x05) return { type: 'p2sh', network: 'mainnet', version, program: payload.subarray(1) };
  if (version === 0x6f) return { type: 'testnet', network: 'testnet', version, program: payload.subarray(1) };
  if (version === 0xc4) return { type: 'testnet', network: 'testnet', version, program: payload.subarray(1) };
  return null;
}

/* ------------------------------------------------------------------ *
 * Ethereum
 * ------------------------------------------------------------------ */

export const ETH_ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

export const isEthAddress = (s) => typeof s === 'string' && ETH_ADDRESS_RE.test(s.trim());

/* ------------------------------------------------------------------ *
 * Solana
 * ------------------------------------------------------------------ */

/**
 * Decode a Solana address. Unlike Bitcoin, there is no checksum: the address
 * is simply a base58-encoded 32-byte Ed25519 public key.
 * @returns {Uint8Array | null}
 */
export function solDecode(address) {
  if (typeof address !== 'string') return null;
  const addr = address.trim();
  if (addr.length < 32 || addr.length > 44) return null;
  const raw = base58Decode(addr);
  if (!raw || raw.length !== 32) return null;
  return raw;
}

// Edwards25519 curve constants, as used by Solana's Pubkey::is_on_curve.
const ED_P = (1n << 255n) - 19n;
const ED_D = 37095705934669439343138083508754565189542113879843219016388785533085940283555n;

const mod = (a, m) => {
  const r = a % m;
  return r < 0n ? r + m : r;
};

function powMod(base, exp, m) {
  let result = 1n;
  let b = mod(base, m);
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return result;
}

/**
 * Is this 32-byte value a valid point on the Ed25519 curve?
 *
 * Solana derives program addresses (PDAs) off-curve precisely so that no
 * private key can exist for them. Therefore:
 *   on curve      -> someone holds the private key -> stealable by Shor
 *   off curve     -> no private key exists        -> not a key-theft target
 *
 * This is the only branch that makes a Solana address "safe" in this model.
 *
 * @param {Uint8Array} bytes 32 bytes
 * @returns {boolean}
 */
export function solIsOnCurve(bytes) {
  if (!bytes || bytes.length !== 32) return false;

  // Compressed Edwards point: little-endian y, top bit carries the sign of x.
  let y = 0n;
  for (let i = 31; i >= 0; i--) y = (y << 8n) | BigInt(bytes[i]);
  y &= (1n << 255n) - 1n;

  if (y >= ED_P) return false;

  const y2 = mod(y * y, ED_P);
  const u = mod(y2 - 1n, ED_P);
  const v = mod(ED_D * y2 + 1n, ED_P);
  if (v === 0n) return false;

  // A point exists iff u/v is a quadratic residue mod p (Euler's criterion).
  const w = mod(u * powMod(v, ED_P - 2n, ED_P), ED_P);
  if (w === 0n) return true;
  return powMod(w, (ED_P - 1n) / 2n, ED_P) === 1n;
}

/* ------------------------------------------------------------------ *
 * Chain detection
 * ------------------------------------------------------------------ */

/**
 * Guess which chain an input belongs to, or null if unrecognised.
 * @param {string} input
 * @returns {'btc'|'eth'|'sol'|null}
 */
export function detectChain(input) {
  const s = String(input || '').trim();
  if (!s) return null;

  if (isEthAddress(s)) return 'eth';

  const btc = btcClassify(s);
  if (btc && btc.type !== 'testnet') return 'btc';
  // A valid-but-testnet base58check string must not fall through to Solana.
  if (btc && btc.type === 'testnet') return null;

  if (solDecode(s)) return 'sol';

  return null;
}
