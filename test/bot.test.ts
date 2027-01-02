import {
  dangerMap,
  formatRoundResult,
  parseTile,
  playRoundWithBots,
  Round,
  type Tile,
} from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";
import { makeWall } from "./wall-helper.ts";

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

describe("ボットの強さの設定", () => {
  it("席ごとに方針を変えて最後まで打てる。標準のボットは鳴くことがある", () => {
    let calls = 0;
    for (let seed = 300; seed < 340; seed++) {
      const round = new Round({ seed });
      playRoundWithBots(round, (s) => ({ level: s % 2 === 0 ? "standard" : "basic" }));
      expect(round.phase).toBe("ended");
      calls += round.events.filter((e) => e.type === "call" && e.meld.type === "chi").length;
      // basic の席はチーしない
      expect(
        round.events.some((e) => e.type === "call" && e.meld.type === "chi" && e.seat % 2 === 1),
      ).toBe(false);
    }
    expect(calls).toBeGreaterThan(0);
  });
});

describe("playRoundWithBots の引数", () => {
  it("2番目の引数に数を渡すと手数の上限として扱う", () => {
    const round = new Round({ seed: 3 });
    playRoundWithBots(round, 10);
    expect(round.actions).toHaveLength(10);
  });
});

describe("strong のボット", () => {
  it("最後まで打て、記録から同じ局を再現できる", () => {
    for (let seed = 400; seed < 420; seed++) {
      const round = new Round({ seed });
      playRoundWithBots(round, { level: "strong" });
      expect(round.phase).toBe("ended");
      const again = Round.replay(JSON.parse(JSON.stringify(round.toRecord())));
      expect(again.result?.deltas).toEqual(round.result?.deltas);
    }
  });

  it("残り枚数と先読みで、standard と違う牌を切る局がある", () => {
    let differs = 0;
    for (let seed = 400; seed < 420; seed++) {
      const a = new Round({ seed });
      const b = new Round({ seed });
      playRoundWithBots(a, { level: "strong" });
      playRoundWithBots(b, { level: "standard" });
      if (JSON.stringify(a.actions) !== JSON.stringify(b.actions)) differs++;
    }
    expect(differs).toBeGreaterThan(0);
  });
});

describe("見えている牌の数え方", () => {
  it("三人麻雀で抜かれた北も見えている牌として数える", async () => {
    const { visibleCounts, NORTH } = await import("../src/index.ts");
    for (let seed = 1; seed <= 20; seed++) {
      const round = new Round({ rules: { players: 3 }, seed });
      playRoundWithBots(round);
      const kita = [0, 1, 2].reduce((a, s) => a + round.playerView(s as 0 | 1 | 2).kita, 0);
      if (kita === 0) continue;
      const inHands = [0, 1, 2]
        .filter((s) => s !== 0)
        .reduce(
          (a, s) =>
            a + round.handOf(s as 0 | 1 | 2).concealed.filter((t) => t.kind === NORTH).length,
          0,
        );
      expect(visibleCounts(round, 0)[NORTH]).toBeGreaterThanOrEqual(kita);
      expect((visibleCounts(round, 0)[NORTH] ?? 0) + inHands).toBeLessThanOrEqual(4);
      return;
    }
    throw new Error("北を抜いた局が見つかりませんでした");
  });
});

describe("strong の押し引き", () => {
  it("押し引きあり・なしのどちらでも最後まで打て、打牌が変わる局がある", () => {
    let differs = 0;
    for (let seed = 500; seed < 530; seed++) {
      const a = new Round({ seed });
      const b = new Round({ seed });
      playRoundWithBots(a, { level: "strong" });
      playRoundWithBots(b, { level: "strong", pushFold: false });
      expect(a.phase).toBe("ended");
      expect(b.phase).toBe("ended");
      if (JSON.stringify(a.actions) !== JSON.stringify(b.actions)) differs++;
    }
    expect(differs).toBeGreaterThan(0);
  });
});
