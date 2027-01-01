// ブラウザの点数計算ページの処理。ライブラリ本体（api）を引数で受け取るので、
// ブラウザでは dist/index.js、テストでは src/index.ts を渡せる。

/**
 * @typedef {object} FormInput
 * @property {string} hand 手牌（例: "123m456p789s11z22z"）
 * @property {string} win 和了牌（例: "2z"）
 * @property {boolean} tsumo
 * @property {string} seat 自風（1z〜4z）
 * @property {string} round 場風（1z〜4z）
 * @property {boolean} riichi
 * @property {boolean} ippatsu
 * @property {string} dora ドラ表示牌
 * @property {string} ura 裏ドラ表示牌
 * @property {number} honba
 * @property {boolean} sanma 三人麻雀
 * @property {number} kita 抜いた北の枚数
 */

/**
 * 入力から点数を計算し、表示する文字列を返す。入力が不正ならエラーの説明を返す。
 * @param {typeof import("../src/index.js")} api
 * @param {FormInput} input
 * @returns {{ ok: boolean, text: string }}
 */
export function scoreFromForm(api, input) {
  try {
    const ctx = {
      winTile: api.parseTile(input.win.trim()),
      tsumo: input.tsumo,
      seatWind: api.parseTile(input.seat).kind,
      roundWind: api.parseTile(input.round).kind,
      riichi: input.riichi,
      ippatsu: input.ippatsu,
      doraIndicators: input.dora.trim() ? api.parseTiles(input.dora.trim()) : [],
      uraDoraIndicators: input.ura.trim() ? api.parseTiles(input.ura.trim()) : [],
      honba: input.honba,
      kita: input.sanma ? input.kita : 0,
    };
    const rules = input.sanma ? { players: 3 } : {};
    const outcome = api.calculateScore(api.parseHand(input.hand.trim()), ctx, rules);
    return { ok: outcome.ok, text: api.formatScore(outcome) };
  } catch (e) {
    return { ok: false, text: `エラー: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/**
 * 手牌の向聴数と打牌候補を表示する文字列を返す。
 * @param {typeof import("../src/index.js")} api
 * @param {string} hand
 */
export function shantenFromForm(api, hand) {
  try {
    return api.formatShanten(api.parseHand(hand.trim()));
  } catch (e) {
    return `エラー: ${e instanceof Error ? e.message : String(e)}`;
  }
}

/**
 * フォームの入力欄から FormInput を読み取る。
 * @param {{ elements: Record<string, { value: string, checked?: boolean }> }} form
 * @returns {FormInput}
 */
export function readForm(form) {
  const el = form.elements;
  const text = (name) => String(el[name]?.value ?? "");
  const checked = (name) => el[name]?.checked === true;
  const count = (name) => Number(text(name)) || 0;
  return {
    hand: text("hand"),
    win: text("win"),
    tsumo: checked("tsumo"),
    riichi: checked("riichi"),
    ippatsu: checked("ippatsu"),
    seat: text("seat"),
    round: text("round"),
    dora: text("dora"),
    ura: text("ura"),
    honba: count("honba"),
    sanma: checked("sanma"),
    kita: count("kita"),
  };
}

/**
 * ページの要素に処理を結び付ける。入力が変わるたびに結果を更新する。
 * @param {{ getElementById(id: string): any }} doc
 * @param {typeof import("../src/index.js")} api
 * @returns {() => void} 結果を更新する関数
 */
export function mount(doc, api) {
  const form = doc.getElementById("form");
  const result = doc.getElementById("result");
  const shanten = doc.getElementById("shanten");
  const update = () => {
    const input = readForm(form);
    const r = scoreFromForm(api, input);
    result.textContent = r.text;
    result.className = r.ok ? "" : "error";
    shanten.textContent = shantenFromForm(api, input.hand);
  };
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    update();
  });
  form.addEventListener("input", update);
  update();
  return update;
}
