import {
  formatRoundResult,
  Game,
  playRoundWithBots,
  Round,
  resolveRules,
  settleExhaustiveDraw,
} from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";
import { makeWall } from "./wall-helper.ts";

const sanma = { players: 3 } as const;

describe("三人麻雀の局", () => {
  it("108枚の牌山で3人に配り、持ち点は35000点", () => {
    const round = new Round({ rules: sanma, seed: 1 });
    expect(round.playerCount).toBe(3);
    expect(round.currentScores).toEqual([35000, 35000, 35000]);
    expect(round.remainingTiles).toBe(108 - 14 - 39);
    const deal = round.events[0];
    expect(deal?.type === "deal" && deal.hands.length).toBe(3);
    const wall = round.toRecord().wall;
    expect(wall).toHaveLength(108);
    expect(wall.some((t) => /^[2-8]m$/.test(t))).toBe(false);
  });

  it("北を抜いて嶺上牌でツモ和了すると、嶺上開花と抜きドラがつきツモ損で精算する", () => {
    const wall = makeWall({
      hands: ["123p456p789s99m14z", "1122334455667p", "1122334455667s"],
      draws: "1z",
      dead: "9m9p9p9p2s",
    });
    const round = new Round({ rules: sanma, wall });
    round.draw();
    expect(round.canKita()).toBe(true);
    round.kita();
    expect(round.playerView(0).kita).toBe(1);
    expect(round.events.some((e) => e.type === "kita")).toBe(true);
    expect(round.canTsumo()).toBe(true);
    const r = round.tsumo();
    if (r.type !== "tsumo") throw new Error("ツモのはず");
    const ids = r.wins[0]?.score.yaku.map((y) => y.id);
    expect(ids).toContain("rinshan");
    expect(r.wins[0]?.score.dora.kita).toBe(1);
    expect(r.wins[0]?.score.summary).toBe("40符3翻 2600オール");
    expect(r.deltas).toEqual([5200, -2600, -2600]);
    expect(formatRoundResult(round.info, r)).toContain("P1(東家)");
  });

  it("抜いた北にロンでき、槍槓の役はつかない（天鳳・雀魂と同じ）", () => {
    const wall = makeWall({
      hands: ["2233445566778s", "123p456p789p111s4z", "1199m112233567z"],
      draws: "4z",
    });
    const round = new Round({ rules: sanma, wall });
    round.draw();
    round.kita();
    expect(round.phase).toBe("afterKakan");
    expect(round.availableCalls().find((c) => c.seat === 1)?.ron).toBe(true);
    const r = round.ron(1);
    if (r.type !== "ron") throw new Error("ロンのはず");
    const ids = r.wins[0]?.score.yaku.map((y) => y.id) ?? [];
    expect(ids).toContain("ittsu");
    expect(ids).not.toContain("chankan");
    expect(r.loser).toBe(0);
  });

  it("北へのロンを見送れば嶺上牌を引いて続き、kitaRon: false ならロンの機会はない", () => {
    const spec = {
      hands: ["2233445566778s", "123p456p789p111s4z", "1199m112233567z"],
      draws: "4z",
    } as const;
    const round = new Round({ rules: sanma, wall: makeWall({ ...spec, hands: [...spec.hands] }) });
    round.draw();
    round.kita();
    round.pass();
    expect(round.phase).toBe("discard");
    expect(round.playerView(0).kita).toBe(1);

    const off = new Round({
      rules: { ...sanma, kitaRon: false },
      wall: makeWall({ ...spec, hands: [...spec.hands] }),
    });
    off.draw();
    off.kita();
    expect(off.phase).toBe("discard");
  });

  it("立直に必要な山の残りは3枚（自分のツモがもう1回ある）", () => {
    expect(resolveRules(sanma).riichiMinRemainingTiles).toBe(3);
    expect(resolveRules().riichiMinRemainingTiles).toBe(4);
  });

  it("チーはできない", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const round = new Round({ rules: sanma, seed });
      playRoundWithBots(round);
      expect(round.events.some((e) => e.type === "call" && e.meld.type === "chi")).toBe(false);
    }
  });

  it("ボット3人で多くの局を最後まで進め、点数の合計を保ち、記録から再現できる", () => {
    let kita = 0;
    const types = new Set<string>();
    for (let seed = 1; seed <= 80; seed++) {
      const round = new Round({ rules: sanma, seed });
      playRoundWithBots(round);
      expect(round.phase).toBe("ended");
      const total = round.currentScores.reduce((a, b) => a + b, 0) + round.sticks * 1000;
      expect(total).toBe(105000);
      kita += round.events.filter((e) => e.type === "kita").length;
      types.add(round.result?.type ?? "");
      const again = Round.replay(JSON.parse(JSON.stringify(round.toRecord())));
      expect(again.result?.deltas).toEqual(round.result?.deltas);
    }
    expect(kita).toBeGreaterThan(0);
    expect(types.has("tsumo") || types.has("ron")).toBe(true);
  });

  it("流局のノーテン罰符は合計2000点", () => {
    const rules = resolveRules(sanma);
    expect(settleExhaustiveDraw([true, false, false], rules)).toEqual([2000, -1000, -1000]);
    expect(settleExhaustiveDraw([true, true, false], rules)).toEqual([1000, 1000, -2000]);
    expect(settleExhaustiveDraw([true, true, true], rules)).toEqual([0, 0, 0]);
  });

  it("持ち点や牌山の数が人数と合わなければ例外", () => {
    expect(() => new Round({ rules: sanma, scores: [25000, 25000, 25000, 25000] })).toThrow(
      /3人分/,
    );
    expect(() => new Round({ rules: sanma, dealer: 3 })).toThrow(/親の席/);
  });
});

describe("三人麻雀の対局", () => {
  it("東風戦を最後まで打ち、3人の順位とウマ・オカ込みのスコアを出す", () => {
    for (let seed = 1; seed <= 5; seed++) {
      const game = new Game({ rules: sanma, length: "tonpuu", seed });
      let rounds = 0;
      do {
        playRoundWithBots(game.round);
        rounds++;
        expect(game.round.info.dealer).toBeLessThan(3);
      } while (game.advance() && rounds < 200);
      const result = game.finalResult();
      expect(result).toHaveLength(3);
      expect(result.map((r) => r.rank).sort()).toEqual([1, 2, 3]);
      // ウマ [20, 0, -20] とオカ（(40000-35000)×3）で合計は0
      const sum = result.reduce((a, r) => a + r.score, 0);
      expect(Math.abs(sum)).toBeLessThan(0.2);
      expect(game.currentScores.reduce((a, b) => a + b, 0)).toBe(105000);
    }
  });
});
