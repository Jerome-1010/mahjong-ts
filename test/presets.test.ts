import { calculatePayment, gameDefaults, resolveRules } from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";

describe("ルールの組（プリセット）", () => {
  it("既定は雀魂の段位戦", () => {
    const r = resolveRules();
    expect(r.preset).toBe("majsoul");
    expect(r.doubleYakuman.kokushi13).toBe(true);
    expect(r.kokushiAnkanChankan).toBe(true);
    expect(r.sanchahouIsDraw).toBe(false);
    expect(r.paoScope).toBe("yakuman");
    expect(gameDefaults()).toEqual({
      startingPoints: 25000,
      returnPoints: 25000,
      targetPoints: 30000,
      uma: [15, 5, -5, -15],
    });
  });

  it("天鳳の段位戦に丸ごと切り替えられ、個々の項目はさらに上書きできる", () => {
    const r = resolveRules({ preset: "tenhou" });
    expect(r.preset).toBe("tenhou");
    expect(Object.values(r.doubleYakuman).every((v) => v === false)).toBe(true);
    expect(r.kokushiAnkanChankan).toBe(false);
    expect(r.sanchahouIsDraw).toBe(true);
    expect(r.paoScope).toBe("all");
    const custom = resolveRules({ preset: "tenhou", doubleYakuman: { daisuushii: true } });
    expect(custom.doubleYakuman.daisuushii).toBe(true);
    expect(custom.doubleYakuman.kokushi13).toBe(false);
    expect(gameDefaults("tenhou", 3)).toEqual({
      startingPoints: 35000,
      returnPoints: 40000,
      targetPoints: 40000,
      uma: [20, 0, -20],
    });
  });

  it("三人麻雀の本場は1本200点（ロン+200、ツモは2人が100点ずつ）", () => {
    const rules = resolveRules({ players: 3 });
    expect(rules.honbaPoints).toBe(200);
    expect(calculatePayment(2000, { dealer: false, tsumo: false, honba: 1 }, rules).total).toBe(
      8200,
    );
    const tsumo = calculatePayment(2000, { dealer: false, tsumo: true, honba: 1 }, rules);
    expect(tsumo.tsumoFromDealer).toBe(4100);
    expect(tsumo.tsumoFromNonDealer).toBe(2100);
    expect(() => resolveRules({ players: 3, honbaPoints: 301 })).toThrow(/2の倍数/);
  });

  it("存在しないルールの組は例外", () => {
    expect(() => resolveRules({ preset: "nope" as never })).toThrow(/ルールの組/);
  });
});
