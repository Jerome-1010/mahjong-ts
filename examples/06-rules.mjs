// 同じ手をルールを変えて計算し、違いを比べる（切り上げ満貫・三人麻雀）。
// 実行: pnpm run build && node examples/06-rules.mjs
import { calculateScore, EAST, parseHand, parseTile, SOUTH } from "mahjong-ts";

function score(hand, win, ctx, rules) {
  const r = calculateScore(
    parseHand(hand),
    { winTile: parseTile(win), tsumo: false, seatWind: SOUTH, roundWind: EAST, ...ctx },
    rules,
  );
  return r.ok ? r.summary : r.message;
}

// 立直・平和・三色同順の4翻30符
const hand = "234m234p234s99p67s";
console.log("既定:        ", score(hand, "8s", { riichi: true }));
console.log("切り上げ満貫:", score(hand, "8s", { riichi: true }, { kiriageMangan: true }));

// 三人麻雀のツモ（ツモ損と折半）
const sanma = "123p456p789s99m33z";
console.log(
  "三麻ツモ損:  ",
  score(sanma, "3z", { riichi: true, tsumo: true, kita: 1 }, { players: 3 }),
);
console.log(
  "三麻折半:    ",
  score(sanma, "3z", { riichi: true, tsumo: true, kita: 1 }, { players: 3, sanmaTsumo: "split" }),
);
