import { describe, expect, it } from "vitest";
import {
  dangerMap,
  formatRoundResult,
  parseTile,
  playRoundWithBots,
  Round,
  type Tile,
} from "../src/index.js";
import { makeWall } from "./wall-helper.js";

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

describe("ボットの守備", () => {
  it("立直者の現物は危険度0、無筋の中張牌は高い", () => {
    const wall = makeWall({
      hands: ["147m258p369s1234z", "23m456678p234s55s", "258m369p147s5671z", "369m147p258s2345z"],
      draws: "9m9p1m",
    });
    const round = new Round({ wall });
    round.draw();
    round.discard(round.drawnTile as Tile);
    round.pass();
    round.draw();
    round.discard("9p", { riichi: true });
    round.pass();
    round.draw();
    const danger = dangerMap(round, 2, [1]);
    expect(danger[parseTile("9p").kind]).toBe(0);
    expect(danger[parseTile("5p").kind]).toBe(8);
    // 北家が切った牌ではないが、字牌は数牌の無筋より安全とみなす
    expect(danger[parseTile("7z").kind]).toBeLessThan(danger[parseTile("5p").kind] as number);
  });

  it("守備をしても局は最後まで進む", () => {
    for (let seed = 100; seed < 130; seed++) {
      const round = new Round({ seed });
      playRoundWithBots(round);
      expect(round.phase).toBe("ended");
    }
  });
});
