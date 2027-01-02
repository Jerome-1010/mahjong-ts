/**
 * 和了形と和了牌から「どの面子で和了ったか（待ちの形）」の読み方を列挙する。
 * 同じ手牌でも待ちの読み方によって符や役（平和・三暗刻など）が変わるため、
 * 点数計算ではすべての読み方を試して最も高いものを採用する。
 */

import type { AgariForm, Mentsu, StandardForm } from "./agari.ts";
import { numberOf, type TileKind } from "./tile.ts";

/**
 * 待ちの形。
 * - ryanmen: 両面  - kanchan: 嵌張  - penchan: 辺張
 * - shanpon: 双碰  - tanki: 単騎
 * - kokushi: 国士無双の単騎（13面待ちでない）  - kokushi13: 国士無双十三面待ち
 */
export type WaitType =
  "ryanmen" | "kanchan" | "penchan" | "shanpon" | "tanki" | "kokushi" | "kokushi13";

export interface Interpretation {
  /** 和了形。ロンで完成した刻子は明刻（open: true）に置き換え済み。 */
  readonly form: AgariForm;
  readonly wait: WaitType;
}

function shuntsuWait(first: TileKind, win: TileKind): WaitType | null {
  if (win === first + 1) return "kanchan";
  if (win === first) return numberOf(first) === 7 ? "penchan" : "ryanmen";
  if (win === first + 2) return numberOf(first) === 1 ? "penchan" : "ryanmen";
  return null;
}

function contains(m: Mentsu, kind: TileKind): boolean {
  if (m.kind === "shuntsu") return kind >= m.first && kind <= m.first + 2;
  return m.first === kind;
}

/** 和了形と和了牌の種類から、待ちの読み方をすべて列挙する（重複は除く）。 */
export function interpretForm(
  form: AgariForm,
  winKind: TileKind,
  tsumo: boolean,
): Interpretation[] {
  if (form.form === "chiitoitsu") return [{ form, wait: "tanki" }];
  if (form.form === "kokushi") {
    return [{ form, wait: form.pair === winKind ? "kokushi13" : "kokushi" }];
  }
  return interpretStandard(form, winKind, tsumo);
}

function interpretStandard(
  form: StandardForm,
  winKind: TileKind,
  tsumo: boolean,
): Interpretation[] {
  const results: Interpretation[] = [];
  const seen = new Set<string>();
  const push = (interp: Interpretation, key: string) => {
    if (seen.has(key)) return;
    seen.add(key);
    results.push(interp);
  };

  if (form.pair === winKind) push({ form, wait: "tanki" }, "tanki");

  form.mentsu.forEach((m, index) => {
    if (m.fromMeld || !contains(m, winKind)) return;
    if (m.kind === "shuntsu") {
      const wait = shuntsuWait(m.first, winKind);
      if (wait) push({ form, wait }, `${wait}:s${m.first}`);
      return;
    }
    if (m.kind === "koutsu") {
      // ロンで完成した刻子は明刻扱いになる
      const mentsu = tsumo
        ? form.mentsu
        : form.mentsu.map((x, i) => (i === index ? { ...x, open: true } : x));
      push({ form: { ...form, mentsu }, wait: "shanpon" }, `shanpon:${m.first}`);
    }
  });
  return results;
}
