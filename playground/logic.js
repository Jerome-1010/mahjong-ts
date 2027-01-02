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
    const text = api.formatScore(outcome);
    if (!outcome.ok) return { ok: false, text };
    const english = outcome.yaku.map((y) => y.nameEn).join(", ");
    return { ok: true, text: `${text}\n\nYaku (English): ${english}` };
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

/** 牌の一覧（クリックで入力する用）。赤5は 0m・0p・0s。 */
export const PALETTE = [
  ..."1234506789".split("").map((n) => `${n}m`),
  ..."1234506789".split("").map((n) => `${n}p`),
  ..."1234506789".split("").map((n) => `${n}s`),
  ..."1234567".split("").map((n) => `${n}z`),
];

/**
 * クリックした牌を、選んだ欄（手牌・和了牌・ドラ表示牌）に入れた後の文字列を返す。
 * 手牌とドラ表示牌は足して並べ直し、和了牌は置き換える。表記が読めない欄はそのまま後ろに足す。
 * @param {typeof import("../src/index.js")} api
 * @param {string} current その欄の今の文字列
 * @param {"hand" | "win" | "dora"} target
 * @param {string} notation 牌の表記（例: "5m"）
 */
export function addTile(api, current, target, notation) {
  if (target === "win") return notation;
  const text = current.trim();
  try {
    if (target === "dora") return api.tilesToString(api.parseTiles(`${text}${notation}`));
    const hand = api.parseHand(text);
    const tiles = [...hand.concealed, api.parseTile(notation)];
    return api.handToString({ concealed: tiles, melds: hand.melds });
  } catch {
    return `${text}${notation}`;
  }
}

/**
 * 手牌の最後の1枚（並べ直した後の手の内の最後の牌）を取り除いた文字列を返す。
 * @param {typeof import("../src/index.js")} api
 * @param {string} current
 */
export function removeLastTile(api, current) {
  try {
    const hand = api.parseHand(current.trim());
    return api.handToString({ concealed: hand.concealed.slice(0, -1), melds: hand.melds });
  } catch {
    return current.trim().slice(0, -2);
  }
}

/**
 * 手牌を牌の絵文字（Unicode の麻雀牌）で表した文字列。読めなければ空文字列。
 * @param {typeof import("../src/index.js")} api
 * @param {string} handText
 */
export function previewHand(api, handText) {
  try {
    const hand = api.parseHand(handText.trim());
    const concealed = hand.concealed.map((t) => api.tileToUnicode(t)).join("");
    const melds = hand.melds.map((m) => m.tiles.map((t) => api.tileToUnicode(t)).join(""));
    return [concealed, ...melds].filter((x) => x.length > 0).join(" ");
  } catch {
    return "";
  }
}

/**
 * ページの要素に処理を結び付ける。入力が変わるたびに結果を更新する。
 * @param {{ getElementById(id: string): any, createElement(tag: string): any }} doc
 * @param {typeof import("../src/index.js")} api
 * @returns {() => void} 結果を更新する関数
 */
export function mount(doc, api) {
  const form = doc.getElementById("form");
  const result = doc.getElementById("result");
  const shanten = doc.getElementById("shanten");
  const preview = doc.getElementById("preview");
  const palette = doc.getElementById("palette");
  const update = () => {
    const input = readForm(form);
    const r = scoreFromForm(api, input);
    result.textContent = r.text;
    result.className = r.ok ? "" : "error";
    shanten.textContent = shantenFromForm(api, input.hand);
    if (preview) preview.textContent = previewHand(api, input.hand);
  };
  if (palette) {
    const targetOf = () => {
      const t = form.elements.target?.value;
      return t === "win" || t === "dora" ? t : "hand";
    };
    for (const notation of PALETTE) {
      const button = doc.createElement("button");
      button.type = "button";
      button.className = notation.startsWith("0") ? "tile red" : "tile";
      button.textContent = api.tileToUnicode(api.parseTile(notation));
      button.title = notation;
      button.addEventListener("click", () => {
        const target = targetOf();
        const field = form.elements[target];
        field.value = addTile(api, String(field.value ?? ""), target, notation);
        update();
      });
      palette.appendChild(button);
    }
    const back = doc.getElementById("backspace");
    back?.addEventListener("click", () => {
      form.elements.hand.value = removeLastTile(api, String(form.elements.hand.value ?? ""));
      update();
    });
    const clear = doc.getElementById("clear");
    clear?.addEventListener("click", () => {
      form.elements.hand.value = "";
      update();
    });
  }
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    update();
  });
  form.addEventListener("input", update);
  update();
  return update;
}
