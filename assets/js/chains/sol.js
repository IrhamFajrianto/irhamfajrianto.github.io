import { solDecode, solIsOnCurve, base58Decode } from '../core/address.js';
import { rpc } from '../util/http.js';
import { RISK } from '../core/explain.js';
import { makeResult, errorResult } from '../core/result.js';

const RPC = 'https://solana-rpc.publicnode.com';

const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

const isTokenProgram = (id) => id === TOKEN_PROGRAM || id === TOKEN_2022_PROGRAM;

/**
 * @param {string} input
 * @returns {Promise<import('../core/result.js').CheckResult>}
 */
export async function checkSol(input) {
  const address = String(input).trim();
  const bytes = solDecode(address);

  if (!bytes) {
    return errorResult('sol', 'Solana', address, '不是合法的 Solana 地址（应为 32 字节 base58 公钥）。');
  }

  const onCurve = solIsOnCurve(bytes);

  const [balanceRes, accountRes, ...tokenRes] = await Promise.all([
    rpc(RPC, 'getBalance', [address, { commitment: 'confirmed' }]),
    rpc(RPC, 'getAccountInfo', [address, { encoding: 'jsonParsed' }]).catch(() => null),
    rpc(RPC, 'getTokenAccountsByOwner', [
      address,
      { programId: TOKEN_PROGRAM },
      { encoding: 'jsonParsed' },
    ]).catch(() => null),
    rpc(RPC, 'getTokenAccountsByOwner', [
      address,
      { programId: TOKEN_2022_PROGRAM },
      { encoding: 'jsonParsed' },
    ]).catch(() => null),
  ]);

  const lamports = balanceRes?.value ?? 0;
  const account = accountRes?.value ?? null;
  const ownerProgram = account?.owner ?? null;
  const parsed = account?.data?.parsed ?? null;

  // A token account is almost always a PDA (off-curve), yet the tokens inside it
  // are still controlled by a normal on-curve wallet. Reporting "not applicable"
  // for an ATA would be actively misleading, so we follow the control link.
  const isTokenAccount = parsed?.type === 'account' && Boolean(parsed?.info?.mint);

  if (isTokenAccount) {
    const controller = parsed.info.owner;
    const amount = Number(parsed.info.tokenAmount?.uiAmount ?? 0);
    const controllerBytes = base58Decode(controller);
    const controllerOnCurve = controllerBytes ? solIsOnCurve(controllerBytes) : false;

    const result = makeResult({
      chain: 'sol',
      chainLabel: 'Solana',
      address,
      type: 'sol_token_account',
      status: controllerOnCurve ? RISK.ALWAYS : RISK.NA,
      valueAtRisk: amount,
      valueUnit: 'TOKEN',
      onChain: controllerOnCurve,
      structural: controllerOnCurve,
    });

    result.notes.push({ code: 'sol_token_of', vars: { mint: parsed.info.mint } });
    result.notes.push(
      controllerOnCurve
        ? { code: 'sol_token_controller', vars: { owner: controller } }
        : { code: 'sol_token_controller_pda', vars: { owner: controller } },
    );
    result.controller = controller;
    result.mint = parsed.info.mint;
    return result;
  }

  const result = makeResult({
    chain: 'sol',
    chainLabel: 'Solana',
    address,
    type: onCurve ? 'sol_eoa' : 'sol_pda',
    // An on-curve account's address *is* its public key: exposure is structural,
    // not something spending can introduce or remove.
    status: onCurve ? RISK.ALWAYS : RISK.NA,
    valueAtRisk: lamports / 1e9,
    valueUnit: 'SOL',
    onChain: onCurve,
    structural: onCurve,
  });

  result.notes.push(
    onCurve
      ? { code: 'sol_always' }
      : ownerProgram && !isTokenProgram(ownerProgram)
        ? { code: 'sol_pda_program', vars: { program: ownerProgram } }
        : { code: 'sol_pda' },
  );

  // SPL balances held by this wallet.
  const tokens = [];
  for (const res of tokenRes) {
    for (const acct of res?.value ?? []) {
      const info = acct?.account?.data?.parsed?.info;
      const amount = info?.tokenAmount;
      if (!amount) continue;
      const ui = Number(amount.uiAmount ?? 0);
      if (!ui) continue;
      tokens.push({ mint: info.mint, amount: ui, decimals: amount.decimals ?? 0 });
    }
  }
  tokens.sort((a, b) => b.amount - a.amount);

  if (tokens.length) {
    result.notes.push({ code: 'sol_spl', vars: { n: tokens.length } });
    result.tokenCount = tokens.length;
    result.tokens = tokens.slice(0, 10);
  }

  return result;
}
