import { describe, expect, it } from "vitest";
import {
  calculatePayment,
  doraFromIndicator,
  EAST,
  NORTH,
  parseTile,
  Round,
  resolveRules,
} from "../src/index.js";
import { calc, win } from "./helpers.js";

const sanma = { players: 3 } as const;
const split = { players: 3, sanmaTsumo: "split" } as const;

describe("三人麻雀のドラ", () => {
  it("1萬の表示で9萬、9萬の表示で1萬がドラ", () => {
    expect(doraFromIndicator(parseTile("1m").kind, 3)).toBe(parseTile("9m").kind);
    expect(doraFromIndicator(parseTile("9m").kind, 3)).toBe(parseTile("1m").kind);
    expect(doraFromIndicator(parseTile("1m").kind)).toBe(parseTile("2m").kind);
  });

  it("1萬の表示で9萬の対子が2翻になる", () => {
    const four = win("123p456p789s99m33z", "3z", { riichi: true, dora: "1m" });
    expect(four.payment.total).toBe(1300);
    const three = win("123p456p789s99m33z", "3z", { riichi: true, dora: "1m" }, sanma);
    expect(three.dora.dora).toBe(2);
    expect(three.payment.total).toBe(5200);
  });

  it("抜いた北は1枚1翻のドラ", () => {
    const r = win("123p456p789s99m33z", "3z", { riichi: true, kita: 2 }, sanma);
    expect(r.dora.kita).toBe(2);
    expect(r.han).toBe(3);
  });

  it("北がドラなら抜いた北もドラとして数える", () => {
    const r = win("123p456p789s99m33z", "3z", { riichi: true, kita: 1, dora: "3z" }, sanma);
    expect(r.dora).toEqual({ dora: 1, uraDora: 0, redFives: 0, kita: 1 });
    expect(r.han).toBe(3);
  });
});

describe("三人麻雀のツモの払い", () => {
  it("ツモ損: 子のツモは親と子の2人だけが払う", () => {
    const r = win("123p456p789s99m33z", "3z", { riichi: true, tsumo: true }, sanma);
    expect(r.payment.label).toBe("500-1000");
    expect(r.payment.total).toBe(1500);
  });

  it("折半: 北家の分を2人で半分ずつ払う", () => {
    const r = win("123p456p789s99m33z", "3z", { riichi: true, tsumo: true }, split);
    expect(r.payment.label).toBe("800-1200");
    expect(r.payment.total).toBe(2000);
  });

  it("満貫の払い", () => {
    const rules3 = resolveRules(sanma);
    const rulesSplit = resolveRules(split);
    expect(calculatePayment(2000, { dealer: false, tsumo: true }, rules3).total).toBe(6000);
    expect(calculatePayment(2000, { dealer: true, tsumo: true }, rules3).total).toBe(8000);
    expect(calculatePayment(2000, { dealer: false, tsumo: true }, rulesSplit).total).toBe(8000);
    expect(calculatePayment(2000, { dealer: true, tsumo: true }, rulesSplit).total).toBe(12000);
    expect(calculatePayment(2000, { dealer: false, tsumo: false }, rules3).total).toBe(8000);
  });

  it("本場はツモで1人100点ずつ（2人分）", () => {
    const rules3 = resolveRules(sanma);
    const p = calculatePayment(2000, { dealer: true, tsumo: true, honba: 2 }, rules3);
    expect(p.tsumoFromNonDealer).toBe(4200);
    expect(p.total).toBe(8400);
  });
});

describe("三人麻雀の入力チェック", () => {
  it("2萬〜8萬は使えない", () => {
    expect(() => calc("234m456p789s99m33z", "3z", {}, sanma)).toThrow(/2萬〜8萬/);
  });

  it("チーできない", () => {
    expect(() => calc("[123p] 456p789s99m33z", "3z", {}, sanma)).toThrow(/チー/);
  });

  it("赤5萬の既定は0枚で、指定すると例外", () => {
    expect(resolveRules(sanma).redFives).toEqual({ m: 0, p: 1, s: 1 });
    expect(() => resolveRules({ players: 3, redFives: { m: 1 } })).toThrow(/赤5萬/);
  });

  it("北抜きは三人麻雀だけで、北は合わせて4枚まで", () => {
    expect(() => calc("123p456p789s99m33z", "3z", { kita: 1 })).toThrow(/三人麻雀/);
    expect(() => calc("123p456p789s44z33z", "3z", { kita: 3 }, sanma)).toThrow(/北の枚数/);
  });

  it("北家・北場はない", () => {
    expect(() => calc("123p456p789s99m33z", "3z", { seatWind: NORTH }, sanma)).toThrow(/北家/);
    expect(() =>
      calc("123p456p789s99m33z", "3z", { seatWind: EAST, roundWind: NORTH }, sanma),
    ).toThrow(/北場/);
  });

  it("players は 3 か 4", () => {
    expect(() => resolveRules({ players: 5 as 4 })).toThrow(/players/);
  });

  it("局の進行は4人だけ", () => {
    expect(() => new Round({ rules: sanma, seed: 1 })).toThrow(/4人麻雀/);
  });
});
