/**
 * 計算結果を人が読める日本語の文字列にする。
 */

import type { ScoreOutcome } from "./calculate.js";
import { type Hand, handToString } from "./hand.js";
import type { WaitType } from "./interpret.js";
import { analyzeDiscards, calculateShanten, getWaits } from "./shanten.js";
import { kindToString, tileName } from "./tile.js";

const WAIT_NAMES: Record<WaitType, string> = {
  ryanmen: "両面",
  kanchan: "嵌張",
  penchan: "辺張",
  shanpon: "双碰",
  tanki: "単騎",
  kokushi: "国士無双単騎",
  kokushi13: "国士無双十三面",
};

/** 点数計算の結果を複数行の文字列にする。 */
export function formatScore(outcome: ScoreOutcome): string {
  if (!outcome.ok) return outcome.message;
  const lines: string[] = [];
  for (const y of outcome.yaku) {
    if (y.yakuman > 0) lines.push(`${y.name} ${y.yakuman >= 2 ? `${y.yakuman}倍役満` : "役満"}`);
    else lines.push(`${y.name} ${y.han}翻`);
  }
  const { dora, uraDora, redFives } = outcome.dora;
  if (dora > 0) lines.push(`ドラ ${dora}翻`);
  if (uraDora > 0) lines.push(`裏ドラ ${uraDora}翻`);
  if (redFives > 0) lines.push(`赤ドラ ${redFives}翻`);
  lines.push("");
  if (outcome.yakuman === 0) {
    lines.push(
      `符: ${outcome.fuItems.map((i) => `${i.label} ${i.fu}`).join(" + ")} → ${outcome.fu}符`,
    );
  }
  lines.push(`待ち: ${WAIT_NAMES[outcome.wait]}`);
  lines.push(`点数: ${outcome.summary}`);
  const p = outcome.payment;
  if (p.ron !== undefined) {
    lines.push(`支払い: 放銃者が ${p.ron} 点`);
  } else if (p.tsumoFromDealer !== undefined) {
    lines.push(`支払い: 親が ${p.tsumoFromDealer} 点、子が各 ${p.tsumoFromNonDealer} 点`);
  } else {
    lines.push(`支払い: 子が各 ${p.tsumoFromNonDealer} 点`);
  }
  lines.push(`収入: ${p.total} 点`);
  return lines.join("\n");
}

/** 向聴数・待ち・打牌候補を複数行の文字列にする。 */
export function formatShanten(hand: Hand): string {
  const lines = [`手牌: ${handToString(hand)}`];
  const s = calculateShanten(hand);
  const count = hand.concealed.length + hand.melds.length * 3;
  const label = (n: number) => (n === -1 ? "和了" : n === 0 ? "聴牌" : `${n}向聴`);
  lines.push(
    `向聴数: ${label(s.shanten)}（通常形 ${label(s.standard)}` +
      (Number.isFinite(s.chiitoitsu) ? ` / 七対子 ${label(s.chiitoitsu)}` : "") +
      (Number.isFinite(s.kokushi) ? ` / 国士無双 ${label(s.kokushi)}` : "") +
      "）",
  );
  if (count === 13 && s.shanten === 0) {
    lines.push(`待ち: ${getWaits(hand).map(tileName).join("・") || "なし（純カラ）"}`);
  }
  if (count === 14 && s.shanten >= 0) {
    lines.push("打牌候補:");
    for (const o of analyzeDiscards(hand).slice(0, 5)) {
      const accept = o.acceptance.map(kindToString).join(" ");
      lines.push(
        `  ${tileName(o.discard)}切り → ${label(o.shanten)}、受け入れ ${o.acceptanceCount}枚（${accept}）`,
      );
    }
  }
  return lines.join("\n");
}
