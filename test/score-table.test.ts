import { basePoints, calculatePayment, DEFAULT_RULES, resolveRules } from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";

function pay(han: number, fu: number, dealer: boolean, tsumo: boolean, rules = DEFAULT_RULES) {
  const bp = basePoints(han, fu, 0, rules);
  return calculatePayment(bp.base, { dealer, tsumo }, rules);
}

describe("子のロン", () => {
  it.each([
    [1, 30, 1000],
    [1, 40, 1300],
    [1, 50, 1600],
    [1, 60, 2000],
    [1, 70, 2300],
    [1, 80, 2600],
    [1, 90, 2900],
    [1, 100, 3200],
    [1, 110, 3600],
    [2, 25, 1600],
    [2, 30, 2000],
    [2, 40, 2600],
    [2, 50, 3200],
    [2, 60, 3900],
    [2, 70, 4500],
    [3, 25, 3200],
    [3, 30, 3900],
    [3, 40, 5200],
    [3, 50, 6400],
    [3, 60, 7700],
    [3, 70, 8000],
    [4, 25, 6400],
    [4, 30, 7700],
    [4, 40, 8000],
    [5, 30, 8000],
    [6, 30, 12000],
    [8, 30, 16000],
    [11, 30, 24000],
    [13, 30, 32000],
  ])("%i翻%i符 は %i 点", (han, fu, expected) => {
    expect(pay(han, fu, false, false).ron).toBe(expected);
  });
});

describe("親のロン", () => {
  it.each([
    [1, 30, 1500],
    [1, 40, 2000],
    [2, 30, 2900],
    [2, 25, 2400],
    [3, 30, 5800],
    [3, 60, 11600],
    [4, 30, 11600],
    [5, 30, 12000],
    [6, 30, 18000],
    [8, 30, 24000],
    [11, 30, 36000],
    [13, 30, 48000],
  ])("%i翻%i符 は %i 点", (han, fu, expected) => {
    expect(pay(han, fu, true, false).ron).toBe(expected);
  });
});

describe("子のツモ", () => {
  it.each([
    [1, 30, "300-500"],
    [1, 40, "400-700"],
    [2, 20, "400-700"],
    [2, 25, "400-800"],
    [2, 30, "500-1000"],
    [3, 20, "700-1300"],
    [3, 30, "1000-2000"],
    [4, 20, "1300-2600"],
    [4, 30, "2000-3900"],
    [5, 30, "2000-4000"],
    [6, 30, "3000-6000"],
  ])("%i翻%i符 は %s", (han, fu, expected) => {
    expect(pay(han, fu, false, true).label).toBe(expected);
  });
});

describe("親のツモ", () => {
  it.each([
    [1, 30, "500オール"],
    [2, 20, "700オール"],
    [3, 30, "2000オール"],
    [4, 30, "3900オール"],
    [5, 30, "4000オール"],
  ])("%i翻%i符 は %s", (han, fu, expected) => {
    expect(pay(han, fu, true, true).label).toBe(expected);
  });
});

describe("切り上げ満貫", () => {
  const rules = resolveRules({ kiriageMangan: true });
  it("4翻30符と3翻60符を満貫にする", () => {
    expect(pay(4, 30, false, false, rules).ron).toBe(8000);
    expect(pay(3, 60, false, false, rules).ron).toBe(8000);
    expect(pay(4, 30, true, true, rules).label).toBe("4000オール");
  });
  it("それ以外は変わらない", () => {
    expect(pay(3, 50, false, false, rules).ron).toBe(6400);
    expect(pay(4, 25, false, false, rules).ron).toBe(6400);
  });
});

describe("役満の倍数", () => {
  it("ダブル役満は子のロンで64000点", () => {
    const bp = basePoints(0, 0, 2, DEFAULT_RULES);
    expect(calculatePayment(bp.base, { dealer: false, tsumo: false }, DEFAULT_RULES).ron).toBe(
      64000,
    );
  });
});

describe("ルール設定の検証", () => {
  it("端数が出る本場・罰符の設定は例外", () => {
    expect(() => resolveRules({ honbaPoints: 100 })).toThrow();
    expect(() => resolveRules({ notenPenaltyTotal: 1000 })).toThrow();
    expect(() => resolveRules({ redFives: { p: 5 } })).toThrow();
    expect(resolveRules({ honbaPoints: 1500, notenPenaltyTotal: 6000 }).honbaPoints).toBe(1500);
  });

  it("赤ドラ2枚（筒子）のルール", () => {
    expect(resolveRules({ redFives: { p: 2 } }).redFives).toEqual({ m: 1, p: 2, s: 1 });
  });
});
