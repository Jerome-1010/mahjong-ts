import { describe, expect, it } from "vitest";
import { formatRoundResult, playRoundWithBots, Round } from "../src/index.js";

describe("ボット", () => {
  it("多くの局を例外なく最後まで進め、点数の合計を保つ", () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const round = new Round({ seed });
      const info = round.info;
      playRoundWithBots(round);
      const r = round.result;
      expect(r).not.toBeNull();
      if (!r) continue;
      kinds.add(r.type);
      const total = round.currentScores.reduce((a, b) => a + b, 0) + round.sticks * 1000;
      expect(total).toBe(100000);
      expect(formatRoundResult(info, r)).toContain("東1局");
    }
    expect(kinds.has("ron") || kinds.has("tsumo")).toBe(true);
    expect(kinds.has("exhaustiveDraw")).toBe(true);
  });
});
