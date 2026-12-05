# BTC Quantum Radar

Check whether a Bitcoin, Ethereum or Solana address has already revealed its public key on-chain — and is therefore exposed to a quantum attacker running Shor's algorithm.

Static site, no backend, no framework. Seven languages. Every page is real HTML, generated at build time.

**Live:** https://btcqradar.github.io

---

## The model

An address is quantum-vulnerable for exactly one reason: **its public key has become public**. Amount, age and address novelty do not matter. So every check answers one question — where is the public key right now.

The three chains do not share a shape, which is why one boolean is not enough:

| Chain | Protection | Exposure trigger | Verdict |
|---|---|---|---|
| Bitcoin | `HASH160(key)` | the script is first spent as a prevout | `spent_txo_count > 0` |
| Ethereum | `keccak256(key)[12:]` | the account first sends a transaction | `nonce > 0` |
| Solana | **none — the address is the key** | account creation | always true, unless it is a PDA |

### Seven states

| State | Meaning |
|---|---|
| `SAFE` | key is still behind the hash layer |
| `MEMPOOL` | a spend is in the mempool right now; roughly one block of exposure |
| `EXPOSED` | key is permanently committed on-chain |
| `ALWAYS` | exposed by construction (P2TR, P2PK, bare multisig, Solana EOA) |
| `NA` | no private key to recover (contract account, program-derived address) |
| `EMPTY` | never received funds |
| `ERROR` | the lookup failed |

### Two deliberate decisions

- **P2SH / P2WSH use the conservative reading.** Any spend counts as a possible key reveal. Strict redeem-script parsing (which ChainQuery uses for its lower bound) would clear the small set of timelock-only and hashlock-only scripts. This tool would rather over-report than miss.
- **A Solana token account inherits its owner's exposure.** ATAs are off-curve PDAs with no key of their own, but the tokens are controlled by an on-curve wallet. Reporting "not applicable" for an ATA would be actively misleading, so the check follows the `owner` link.

---

## Languages

English (default), 简体中文, 繁體中文, 日本語, 한국어, Русский, Español.

Each locale is a directory with its own static page, cross-linked with `hreflang`:

```
/index.html            en     (x-default)
/zh/index.html         zh-Hans
/zh-hant/index.html    zh-Hant
/ja/index.html         ja
/ko/index.html         ko
/ru/index.html         ru
/es/index.html         es
```

Strings live in `i18n/*.json`. The build fails if any locale is missing a key or has an extra one, so translations cannot silently drift.

Runtime-only strings (the notes produced by the check engine) live in `assets/js/core/notes.js` and are keyed by a `code` the engine returns — the engine never emits prose.

The build also emits `assets/js/lang/<locale>.js`, one client dictionary per locale, and `app.js` imports only its own. That keeps the payload at 9–16 KB per page instead of shipping all seven.

`age` and `errors` live in the same JSON, so a verdict reads "3.7y" in English and "3.7 年" in Chinese, and engine failures surface as localized messages rather than raw error strings.

---

## The dashboard

Numbers come from `https://chainquery.com/reports/data/quantum_exposure.json` and are **baked into the HTML** by `scripts/build.mjs`.

They are not fetched in the browser because chainquery.com sends no `Access-Control-Allow-Origin` header, so a cross-origin `fetch` would be blocked. Baking also means crawlers and no-JS readers see real values instead of an empty `<div>`.

A scheduled GitHub Action runs the build daily and commits if the numbers moved. The source itself updates weekly.

**If the commit step cannot push**, the organisation has capped `GITHUB_TOKEN` at read-only (Settings → Actions → General → Workflow permissions will be greyed out). The run then finishes with a warning instead of failing. Two ways forward:

- add a `DASHBOARD_TOKEN` secret — a fine-grained PAT with `contents: write`; the workflow prefers it when present
- refresh by hand: `npm run build && git push`

Either way the page stays honest: the dashboard prints its snapshot date and marks itself stale once it is more than three weeks old.

To force a refresh:

```bash
npm run build
```

---

## Development

```bash
npm run build      # regenerate all 7 pages + the dashboard
npm run check      # fail if any page is stale (used in CI)
npm test           # 40 tests, fully offline
npm run serve      # http://localhost:8080
```

The CLI runs the same engine without a browser:

```bash
node bin/check.mjs 1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa
node bin/check.mjs --json btc:bc1p... eth:0x... sol:...
```

---

## Data sources

| Chain | Endpoint | Used for |
|---|---|---|
| Bitcoin | `mempool.space/api` (Esplora) | balance, spend counts, history |
| Ethereum | `ethereum-rpc.publicnode.com` | `eth_getCode` / `getTransactionCount` / `getBalance` |
| Solana | `solana-rpc.publicnode.com` | `getBalance` / `getAccountInfo` / `getTokenAccountsByOwner` |

All three send `Access-Control-Allow-Origin: *`, so the browser can call them directly. To use your own nodes, change the `RPC` constant at the top of each adapter.

Note: `api.mainnet-beta.solana.com` restricts CORS to `backend_traffic` and will not work from a browser.

---

## Known limits

This verdict is a **lower bound**, not a guarantee. It cannot see:

- **Off-chain signature leaks** — a published `personal_sign`, EIP-712 signature, shared PSBT or message signature exposes the key exactly as a spend would.
- **Cross-chain key reuse** — the same private key exposed on another chain can compromise a Bitcoin address that never spent.
- **Mempool timing** — depends on the node's real-time view.
- **History depth** — walks are capped at 250 transactions; older addresses report their first reveal as a lower bound.
- **Already broken, not yet spent** — undetectable.

---

## Structure

```
template.html                 page skeleton, one {{placeholder}} per string
i18n/*.json                   seven locales
scripts/build.mjs             template + locales -> static pages + dashboard
.github/workflows/            daily dashboard refresh
sitemap.xml                   generated, with hreflang alternates
robots.txt                    generated
index.html, ja/, zh/, ...     generated — do not edit by hand

assets/style.css              design system
assets/og.png                 1200x630 social card
assets/js/
  app.js                      form handling + result rendering
  lang/<locale>.js            generated client dictionary, one per locale
  core/address.js             bech32, bech32m, base58check, Ed25519 on-curve
  core/explain.js             risk-state vocabulary
  core/notes.js               runtime note strings, seven languages
  core/result.js              shared result shape + localized age formatting
  chains/btc.js               Bitcoin verdict
  chains/eth.js               Ethereum verdict
  chains/sol.js               Solana verdict
  util/sha256.js              pure-JS SHA-256 (synchronous, for base58check)
  util/http.js                fetch + JSON-RPC with timeouts

bin/check.mjs                 CLI
test/decode.test.mjs          decoder tests against real Ed25519 keys
test/engine.test.mjs          engine tests with a stubbed fetch
```

### SEO

- Every page is static HTML; only check results are rendered at runtime.
- Reciprocal `hreflang` on all seven pages plus `x-default`, mirrored in `sitemap.xml`.
- `WebApplication` JSON-LD, Open Graph and Twitter card, with a generated `assets/og.png`.
- The dashboard figures are baked, so crawlers index real numbers.

### Adding a chain

Implement `check(addr) -> CheckResult` (see `core/result.js`), register it in `app.js` and `bin/check.mjs`, and add a detection rule to `detectChain` in `core/address.js`. Add the type's prose to every `i18n/*.json` — the build will tell you if you missed one.

---

## License

MIT
