import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes } from 'node:crypto';

import {
  base58Decode,
  base58CheckDecode,
  bech32Decode,
  btcClassify,
  solDecode,
  solIsOnCurve,
  detectChain,
  isEthAddress,
  bytesToHex,
} from '../assets/js/core/address.js';
import { sha256 } from '../assets/js/util/sha256.js';

/* ---------------------------------------------------------------- *
 * SHA-256
 * ---------------------------------------------------------------- */

test('sha256 matches known digests', () => {
  const enc = new TextEncoder();
  assert.equal(
    bytesToHex(sha256(enc.encode(''))),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  );
  assert.equal(
    bytesToHex(sha256(enc.encode('abc'))),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
  assert.equal(
    bytesToHex(sha256(enc.encode('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'))),
    '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
  );
});

test('sha256 handles lengths around the padding boundary', () => {
  for (const len of [55, 56, 57, 63, 64, 65, 119, 120, 128]) {
    const data = new Uint8Array(len).fill(0x61);
    assert.equal(sha256(data).length, 32);
  }
});

/* ---------------------------------------------------------------- *
 * base58
 * ---------------------------------------------------------------- */

test('base58Decode handles leading zeros', () => {
  // '1' is the zero character.
  assert.deepEqual(Array.from(base58Decode('1')), [0]);
  assert.deepEqual(Array.from(base58Decode('11')), [0, 0]);
  assert.deepEqual(Array.from(base58Decode('2')), [1]);
  assert.equal(base58Decode('0OIl'), null);
});

test('base58CheckDecode rejects a corrupted checksum', () => {
  assert.ok(base58CheckDecode('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'));
  assert.equal(base58CheckDecode('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb'), null);
  assert.equal(base58CheckDecode('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa0'), null);
});

/* ---------------------------------------------------------------- *
 * Bitcoin classification
 * ---------------------------------------------------------------- */

const BTC_VECTORS = [
  ['1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', 'p2pkh'],
  ['1AnTweDeSrSWCit2MuciULWaZ5bwZ1LNZC', 'p2pkh'],
  ['3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy', 'p2sh'],
  ['3QUGT2g2oAvNzr6sFrJhNUsGtbqBzgnuoY', 'p2sh'],
  ['bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq', 'p2wpkh'],
  ['bc1qxq93grfrnee46kheedpp8xkckutksx0wxw03ql', 'p2wpkh'],
  ['bc1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3qccfmv3', 'p2wsh'],
  ['bc1qpk9552llma58qqkrfnwenyll30a8n809s6frjcvcsz7jh08q5dxqsgds08', 'p2wsh'],
  // Taproot: the address IS the tweaked x-only public key.
  ['bc1pn7dxdhk8sts6kva90usdy3lhlsukarlt7hk4qqnqpmvzmj3ykt7qgfqxc6', 'p2tr'],
  // P2PK has no address format; a bare public key is still classifiable.
  ['0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798', 'p2pk'],
];

for (const [addr, expected] of BTC_VECTORS) {
  test(`btcClassify ${expected}: ${addr.slice(0, 12)}...`, () => {
    const r = btcClassify(addr);
    assert.ok(r, `expected ${addr} to classify`);
    assert.equal(r.type, expected);
    assert.equal(r.network, 'mainnet');
  });
}

test('btcClassify rejects bad input', () => {
  assert.equal(btcClassify('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb'), null); // bad checksum
  assert.equal(btcClassify('not-an-address'), null);
  assert.equal(btcClassify(''), null);
  assert.equal(btcClassify(null), null);
  // Mixed case bech32 is invalid by spec.
  assert.equal(btcClassify('bc1Qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'), null);
});

test('bech32Decode separates witness versions', () => {
  const v0 = bech32Decode('bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq');
  assert.equal(v0.version, 0);
  assert.equal(v0.encoding, 'bech32');
  assert.equal(v0.program.length, 20);

  const v1 = bech32Decode('bc1pn7dxdhk8sts6kva90usdy3lhlsukarlt7hk4qqnqpmvzmj3ykt7qgfqxc6');
  assert.equal(v1.version, 1);
  assert.equal(v1.encoding, 'bech32m');
  assert.equal(v1.program.length, 32);
});

test('testnet addresses are not treated as mainnet', () => {
  const r = btcClassify('tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx');
  assert.equal(r.type, 'testnet');
  assert.equal(detectChain('tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx'), null);
});

/* ---------------------------------------------------------------- *
 * Ethereum
 * ---------------------------------------------------------------- */

test('isEthAddress', () => {
  assert.ok(isEthAddress('0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'));
  assert.ok(isEthAddress('0x0000000000000000000000000000000000000000'));
  assert.ok(!isEthAddress('0xd8dA6BF26964aF9D7eEd9e03E53415D37aA9604')); // 39 nibbles
  assert.ok(!isEthAddress('d8dA6BF26964aF9D7eEd9e03E53415D37aA96045')); // no 0x
  assert.ok(!isEthAddress('0xZZ'));
});

/* ---------------------------------------------------------------- *
 * Solana
 * ---------------------------------------------------------------- */

test('solDecode accepts 32-byte base58 keys only', () => {
  assert.ok(solDecode('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'));
  assert.equal(solDecode('11111111111111111111111111111111').length, 32);
  assert.equal(solDecode('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'), null); // 25 bytes
});

test('solIsOnCurve accepts real Ed25519 public keys', () => {
  // Keys produced by an actual Ed25519 implementation must decompress.
  for (let i = 0; i < 25; i++) {
    const { publicKey } = generateKeyPairSync('ed25519');
    const der = publicKey.export({ format: 'der', type: 'spki' });
    const raw = new Uint8Array(der.subarray(der.length - 32));
    assert.equal(solIsOnCurve(raw), true, `failed for ${bytesToHex(raw)}`);
  }
});

test('solIsOnCurve rejects roughly half of random 32-byte strings', () => {
  // A random 32-byte string is a valid compressed point about half the time.
  let onCurve = 0;
  const N = 400;
  for (let i = 0; i < N; i++) {
    if (solIsOnCurve(new Uint8Array(randomBytes(32)))) onCurve++;
  }
  const ratio = onCurve / N;
  assert.ok(ratio > 0.4 && ratio < 0.6, `unexpected on-curve ratio ${ratio}`);
});

test('solIsOnCurve rejects y >= p', () => {
  const bytes = new Uint8Array(32).fill(0xff);
  bytes[31] = 0x7f; // clear the sign bit
  assert.equal(solIsOnCurve(bytes), false);
});

/* ---------------------------------------------------------------- *
 * Chain detection
 * ---------------------------------------------------------------- */

test('detectChain routes each family', () => {
  assert.equal(detectChain('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'), 'btc');
  assert.equal(detectChain('bc1pn7dxdhk8sts6kva90usdy3lhlsukarlt7hk4qqnqpmvzmj3ykt7qgfqxc6'), 'btc');
  assert.equal(detectChain('0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'), 'eth');
  assert.equal(detectChain('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'), 'sol');
  assert.equal(detectChain('  1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa  '), 'btc'); // trimmed
  assert.equal(detectChain('garbage'), null);
  assert.equal(detectChain(''), null);
});
