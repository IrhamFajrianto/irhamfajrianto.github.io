/**
 * Explanatory notes produced by the check engine.
 *
 * The engine never returns prose — it returns `{ code, vars }` and the UI looks
 * the sentence up here. That keeps a single source of truth per language and
 * stops the chain adapters from accumulating half-translated strings.
 *
 * Placeholders use {name} and are substituted verbatim.
 */

export const NOTES = {
  en: {
    mempool: 'A spend from this address is in the mempool right now — the public key is already broadcast and attackable until it confirms.',
    history_capped: 'Transaction history was capped at 250 entries; the first reveal may be earlier.',
    history_failed: 'Transaction history could not be read, so exposure duration is not shown.',
    p2sh_loose: 'P2SH and P2WSH use the conservative reading: any spend counts as a possible key reveal. Strict redeem-script parsing would clear the small set of timelock-only or hashlock-only scripts.',
    p2pk_no_index: 'The public key is in the locking script, so it is already public. This API cannot look up a script balance — verify it in a block explorer.',
    eth_nonce: 'Outgoing transactions (nonce): {n}',
    eth_7702: 'This account uses an EIP-7702 delegation, but a single EOA key still controls it.',
    eth_contract: 'A contract has no private key, but the owner or signers that control it are usually EOAs.',
    eth_contract_nonce: 'The nonce only counts contracts it created; it says nothing about signature exposure.',
    sol_always: 'The address is the Ed25519 public key itself, public from the moment the account exists. Solana has no hash layer and no "not exposed" state.',
    sol_pda_program: 'This address is off the Ed25519 curve (a PDA), controlled by program {program}. No signing key exists for it.',
    sol_pda: 'This address is off the Ed25519 curve (a PDA), so no private key exists for it.',
    sol_token_of: 'This is a token account for mint {mint}, not a wallet.',
    sol_token_controller: 'Its owner is {owner} — an ordinary wallet on the Ed25519 curve. If that key is recovered, the balance moves with it.',
    sol_token_controller_pda: 'Its owner is {owner}, which is also off-curve, so it is marked not applicable.',
    sol_spl: 'Also holds {n} SPL token position(s).',
    testnet: 'This is a testnet address; mainnet funds are unaffected.',
    unknown_witness: 'Unknown witness version — the exposure model cannot be determined.',
  },

  'zh-Hans': {
    mempool: '内存池中此刻有一笔从该地址发出的花费——公钥已经广播，在打包确认前都处于可被攻击的窗口内。',
    history_capped: '交易历史最多回溯 250 条，首次暴露时间可能更早。',
    history_failed: '无法读取交易历史，因此未计算暴露时长。',
    p2sh_loose: 'P2SH 与 P2WSH 采用保守口径：只要脚本被花费过即视为公钥可能已揭示。严格解析 redeem script 后，纯时间锁或纯哈希锁的脚本会被排除。',
    p2pk_no_index: '公钥就写在锁定脚本里，本身已经公开。该接口无法查询脚本余额，请在区块浏览器核对。',
    eth_nonce: '已发出交易数（nonce）：{n}',
    eth_7702: '该账户使用 EIP-7702 委托，但仍然由一把 EOA 私钥控制。',
    eth_contract: '合约账户没有私钥，但控制它的 owner 或签名人通常是 EOA。',
    eth_contract_nonce: 'nonce 只反映它创建过多少合约，与签名暴露无关。',
    sol_always: '地址即 Ed25519 公钥本身，账户创建的那一刻就公开。Solana 没有哈希层，也不存在"未暴露"状态。',
    sol_pda_program: '该地址落在 Ed25519 曲线之外（PDA），由程序 {program} 控制，不存在能签名的私钥。',
    sol_pda: '该地址落在 Ed25519 曲线之外（PDA），不存在对应的私钥。',
    sol_token_of: '这是 {mint} 的 token 账户，不是钱包本身。',
    sol_token_controller: '它的 owner 是 {owner}，这是一个在 Ed25519 曲线上的普通钱包——私钥一旦被反推，余额会被转走。',
    sol_token_controller_pda: '它的 owner 是 {owner}，同样落在曲线之外，因此标为不适用。',
    sol_spl: '另有 {n} 个 SPL token 持仓。',
    testnet: '这是测试网地址，主网资金不受影响。',
    unknown_witness: '未知的见证版本，无法判定公钥暴露模型。',
  },

  'zh-Hant': {
    mempool: '記憶池中此刻有一筆從該地址發出的花費——公鑰已經廣播，在打包確認前都處於可被攻擊的視窗內。',
    history_capped: '交易歷史最多回溯 250 筆，首次暴露時間可能更早。',
    history_failed: '無法讀取交易歷史，因此未計算暴露時長。',
    p2sh_loose: 'P2SH 與 P2WSH 採用保守口徑：只要腳本被花費過即視為公鑰可能已揭露。嚴格解析 redeem script 後，純時間鎖或純雜湊鎖的腳本會被排除。',
    p2pk_no_index: '公鑰就寫在鎖定腳本裡，本身已經公開。此介面無法查詢腳本餘額，請在區塊瀏覽器核對。',
    eth_nonce: '已發出交易數（nonce）：{n}',
    eth_7702: '此帳戶使用 EIP-7702 委託，但仍然由一把 EOA 私鑰控制。',
    eth_contract: '合約帳戶沒有私鑰，但控制它的 owner 或簽署人通常是 EOA。',
    eth_contract_nonce: 'nonce 只反映它建立過多少合約，與簽章暴露無關。',
    sol_always: '地址即 Ed25519 公鑰本身，帳戶建立的那一刻就公開。Solana 沒有雜湊層，也不存在「未暴露」狀態。',
    sol_pda_program: '此地址落在 Ed25519 曲線之外（PDA），由程式 {program} 控制，不存在能簽章的私鑰。',
    sol_pda: '此地址落在 Ed25519 曲線之外（PDA），不存在對應的私鑰。',
    sol_token_of: '這是 {mint} 的 token 帳戶，不是錢包本身。',
    sol_token_controller: '它的 owner 是 {owner}，這是一個在 Ed25519 曲線上的普通錢包——私鑰一旦被反推，餘額會被轉走。',
    sol_token_controller_pda: '它的 owner 是 {owner}，同樣落在曲線之外，因此標為不適用。',
    sol_spl: '另有 {n} 個 SPL token 持倉。',
    testnet: '這是測試網地址，主網資金不受影響。',
    unknown_witness: '未知的見證版本，無法判定公鑰暴露模型。',
  },

  ja: {
    mempool: 'このアドレスからの支出が現在 mempool にあり、公開鍵はすでにブロードキャストされています。承認されるまでの間が攻撃可能な時間帯です。',
    history_capped: 'トランザクション履歴は 250 件までしか遡っていないため、初回の露出はさらに前かもしれません。',
    history_failed: 'トランザクション履歴を取得できなかったため、露出期間は表示していません。',
    p2sh_loose: 'P2SH と P2WSH は保守的な判定です。一度でも支出されていれば公開鍵が明らかになった可能性があるとみなします。redeem script を厳密に解析すれば、タイムロックのみ・ハッシュロックのみのスクリプトは除外されます。',
    p2pk_no_index: '公開鍵はロッキングスクリプトに書かれているため、すでに公開されています。この API ではスクリプトの残高を照会できないため、ブロックエクスプローラで確認してください。',
    eth_nonce: '送信済みトランザクション数（nonce）：{n}',
    eth_7702: 'このアカウントは EIP-7702 で委任していますが、依然として 1 本の EOA 秘密鍵が制御しています。',
    eth_contract: 'コントラクトアカウントに秘密鍵はありませんが、それを制御する owner や署名者は通常 EOA です。',
    eth_contract_nonce: 'nonce は作成したコントラクトの数にすぎず、署名の露出とは関係ありません。',
    sol_always: 'アドレスは Ed25519 公開鍵そのもので、アカウントが存在した瞬間から公開されています。Solana にハッシュ層はなく、「未露出」という状態もありません。',
    sol_pda_program: 'このアドレスは Ed25519 曲線上の点ではありません（PDA）。プログラム {program} が制御しており、署名に使える秘密鍵は存在しません。',
    sol_pda: 'このアドレスは Ed25519 曲線上の点ではないため（PDA）、対応する秘密鍵は存在しません。',
    sol_token_of: 'これは {mint} のトークンアカウントであり、ウォレットそのものではありません。',
    sol_token_controller: 'owner は {owner} で、Ed25519 曲線上の通常のウォレットです。この鍵が復元されれば残高も移されます。',
    sol_token_controller_pda: 'owner は {owner} で、こちらも曲線上にないため「該当なし」としています。',
    sol_spl: 'さらに {n} 件の SPL トークンを保有しています。',
    testnet: 'テストネットのアドレスです。メインネットの資金には影響しません。',
    unknown_witness: '未知の witness バージョンのため、公開鍵の露出モデルを判定できません。',
  },

  ko: {
    mempool: '이 주소에서 나가는 지출이 지금 mempool에 있습니다. 공개키는 이미 브로드캐스트되었고, 확정되기 전까지 공격 가능한 구간입니다.',
    history_capped: '거래 내역은 최대 250건까지만 조회했습니다. 최초 노출 시점은 더 이를 수 있습니다.',
    history_failed: '거래 내역을 읽지 못해 노출 기간을 계산하지 않았습니다.',
    p2sh_loose: 'P2SH와 P2WSH는 보수적으로 판정합니다. 한 번이라도 지출되었다면 공개키가 드러났을 수 있다고 봅니다. redeem script를 엄격히 해석하면 타임락 전용 또는 해시락 전용 스크립트는 제외됩니다.',
    p2pk_no_index: '공개키가 잠금 스크립트에 그대로 적혀 있어 이미 공개된 상태입니다. 이 API로는 스크립트 잔액을 조회할 수 없으니 블록 탐색기에서 확인하세요.',
    eth_nonce: '보낸 거래 수(nonce): {n}',
    eth_7702: '이 계정은 EIP-7702 위임을 사용하지만, 여전히 EOA 개인키 하나가 제어합니다.',
    eth_contract: '컨트랙트 계정에는 개인키가 없습니다. 다만 이를 제어하는 owner나 서명자는 보통 EOA입니다.',
    eth_contract_nonce: 'nonce는 생성한 컨트랙트 수를 셀 뿐이며 서명 노출과는 무관합니다.',
    sol_always: '주소가 곧 Ed25519 공개키이며, 계정이 존재하는 순간부터 공개됩니다. Solana에는 해시 계층이 없고 "노출되지 않은" 상태도 없습니다.',
    sol_pda_program: '이 주소는 Ed25519 곡선 위의 점이 아닙니다(PDA). 프로그램 {program}이 제어하며, 서명에 쓸 개인키가 존재하지 않습니다.',
    sol_pda: '이 주소는 Ed25519 곡선 위의 점이 아니므로(PDA), 대응하는 개인키가 존재하지 않습니다.',
    sol_token_of: '{mint}의 토큰 계정이며, 지갑 자체가 아닙니다.',
    sol_token_controller: 'owner는 {owner}이며 Ed25519 곡선 위의 일반 지갑입니다. 이 키가 복원되면 잔액도 함께 넘어갑니다.',
    sol_token_controller_pda: 'owner는 {owner}이며 이 역시 곡선 위에 없으므로 해당 없음으로 표시합니다.',
    sol_spl: 'SPL 토큰 {n}건을 함께 보유하고 있습니다.',
    testnet: '테스트넷 주소입니다. 메인넷 자금에는 영향이 없습니다.',
    unknown_witness: '알 수 없는 witness 버전이라 공개키 노출 모델을 판정할 수 없습니다.',
  },

  ru: {
    mempool: 'Прямо сейчас в mempool находится расход с этого адреса — открытый ключ уже разослан и остаётся уязвимым до подтверждения.',
    history_capped: 'История транзакций просмотрена не глубже 250 записей; первое раскрытие может быть раньше.',
    history_failed: 'Не удалось прочитать историю транзакций, поэтому длительность экспозиции не показана.',
    p2sh_loose: 'Для P2SH и P2WSH используется консервативный критерий: любой расход считается возможным раскрытием ключа. Строгий разбор redeem script исключил бы небольшой набор скриптов только с таймлоком или только с хешлоком.',
    p2pk_no_index: 'Открытый ключ записан в самом locking script, то есть уже публичен. Этот API не умеет искать баланс скрипта — проверьте его в обозревателе блоков.',
    eth_nonce: 'Исходящих транзакций (nonce): {n}',
    eth_7702: 'Аккаунт использует делегирование EIP-7702, но им по-прежнему управляет один ключ EOA.',
    eth_contract: 'У контракта нет приватного ключа, но владелец или подписанты, управляющие им, обычно являются EOA.',
    eth_contract_nonce: 'Nonce считает только созданные контракты и ничего не говорит о раскрытии подписи.',
    sol_always: 'Адрес — это и есть открытый ключ Ed25519, публичный с момента создания аккаунта. В Solana нет хеш-слоя и нет состояния «не раскрыт».',
    sol_pda_program: 'Адрес не лежит на кривой Ed25519 (PDA) и управляется программой {program}. Ключа для подписи не существует.',
    sol_pda: 'Адрес не лежит на кривой Ed25519 (PDA), поэтому приватного ключа для него не существует.',
    sol_token_of: 'Это токен-аккаунт для mint {mint}, а не кошелёк.',
    sol_token_controller: 'Его owner — {owner}, обычный кошелёк на кривой Ed25519. Если этот ключ восстановят, баланс уйдёт вместе с ним.',
    sol_token_controller_pda: 'Его owner — {owner}, тоже вне кривой, поэтому отмечено как неприменимое.',
    sol_spl: 'Дополнительно хранит позиций SPL-токенов: {n}.',
    testnet: 'Это адрес тестовой сети; средства в основной сети не затронуты.',
    unknown_witness: 'Неизвестная версия witness — модель раскрытия ключа определить нельзя.',
  },

  es: {
    mempool: 'Ahora mismo hay un gasto de esta dirección en el mempool: la clave pública ya está difundida y es atacable hasta que se confirme.',
    history_capped: 'El historial se limitó a 250 entradas; la primera revelación podría ser anterior.',
    history_failed: 'No se pudo leer el historial de transacciones, así que no se muestra la duración de la exposición.',
    p2sh_loose: 'Para P2SH y P2WSH se aplica el criterio conservador: cualquier gasto cuenta como posible revelación de la clave. Un análisis estricto del redeem script descartaría el pequeño conjunto de scripts solo con timelock o solo con hashlock.',
    p2pk_no_index: 'La clave pública está en el propio locking script, así que ya es pública. Esta API no puede consultar el saldo de un script; verifíquelo en un explorador de bloques.',
    eth_nonce: 'Transacciones enviadas (nonce): {n}',
    eth_7702: 'Esta cuenta usa una delegación EIP-7702, pero sigue controlada por una sola clave EOA.',
    eth_contract: 'Un contrato no tiene clave privada, pero el owner o los firmantes que lo controlan suelen ser EOA.',
    eth_contract_nonce: 'El nonce solo cuenta los contratos creados; no dice nada sobre la exposición de firmas.',
    sol_always: 'La dirección es la propia clave pública Ed25519, pública desde que existe la cuenta. Solana no tiene capa de hash ni estado «no expuesto».',
    sol_pda_program: 'Esta dirección está fuera de la curva Ed25519 (una PDA) y la controla el programa {program}. No existe clave de firma.',
    sol_pda: 'Esta dirección está fuera de la curva Ed25519 (una PDA), así que no existe clave privada para ella.',
    sol_token_of: 'Esta es una cuenta de tokens del mint {mint}, no una cartera.',
    sol_token_controller: 'Su owner es {owner}, una cartera normal sobre la curva Ed25519. Si esa clave se recupera, el saldo se mueve con ella.',
    sol_token_controller_pda: 'Su owner es {owner}, que también está fuera de la curva, por eso se marca como no aplicable.',
    sol_spl: 'También tiene {n} posición(es) de tokens SPL.',
    testnet: 'Es una dirección de testnet; los fondos de la red principal no se ven afectados.',
    unknown_witness: 'Versión de witness desconocida: no se puede determinar el modelo de exposición.',
  },
};

/**
 * Render one engine note in the given language.
 * Unknown codes fall back to English, then to the raw code.
 */
export function renderNote(note, lang) {
  const dict = NOTES[lang] || NOTES.en;
  const template = dict[note.code] ?? NOTES.en[note.code];
  if (!template) return note.code;
  return template.replace(/\{(\w+)\}/g, (m, key) => {
    const v = note.vars?.[key];
    return v == null ? m : String(v);
  });
}
