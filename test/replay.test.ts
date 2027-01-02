import {
  MahjongError,
  playRoundWithBots,
  Round,
  type RoundRecord,
  type Seat,
  type Tile,
} from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";
import { makeWall } from "./wall-helper.ts";

describe("局の記録と再現", () => {
  it("JSON に保存した記録から同じ局を再現できる", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const round = new Round({ seed, honba: seed % 3, riichiSticks: seed % 2 });
      playRoundWithBots(round);
      const json = JSON.stringify(round.toRecord());
      const replayed = Round.replay(JSON.parse(json) as RoundRecord);
      expect(replayed.phase).toBe("ended");
      expect(replayed.result).toEqual(round.result);
      expect(replayed.currentScores).toEqual(round.currentScores);
      expect(replayed.events).toEqual(round.events);
      for (const s of [0, 1, 2, 3] as Seat[]) expect(replayed.handOf(s)).toEqual(round.handOf(s));
    }
  });

  it("途中までの記録からも再現でき、続きを打てる", () => {
    const round = new Round({ seed: 5 });
    for (let i = 0; i < 20; i++) {
      if (round.phase === "draw") round.draw();
      else if (round.phase === "discard") round.discard(round.drawnTile as Tile);
      else round.pass();
    }
    const replayed = Round.replay(round.toRecord());
    expect(replayed.phase).toBe(round.phase);
    expect(replayed.remainingTiles).toBe(round.remainingTiles);
    playRoundWithBots(replayed);
    expect(replayed.phase).toBe("ended");
  });

  it("失敗した操作は記録しない", () => {
    const round = new Round({ seed: 9 });
    expect(() => round.discard("1m")).toThrow(MahjongError);
    round.draw();
    expect(() => round.tsumo()).toThrow();
    expect(round.actions).toEqual([{ type: "draw" }]);
  });

  it("不正なチーの指定では局の状態が変わらない", () => {
    const round = new Round({
      wall: makeWall({
        hands: ["147m258p369s1234z", "456m147p258s1234z", "258m369p147s5671z", "369m147p258s2345z"],
        draws: "3m",
      }),
    });
    round.draw();
    round.discard("3m");
    expect(() => round.chi(1, ["4m", "6m"])).toThrow(MahjongError);
    expect(round.phase).toBe("afterDiscard");
    expect(round.playerView(0).discards[0]?.called).toBe(false);
    round.chi(1, ["4m", "5m"]);
    expect(round.actions.at(-1)).toEqual({ type: "chi", seat: 1, tiles: ["4m", "5m"] });
  });
});

describe("対局全体の記録", () => {
  it("各局の記録から、同じ結果の局を再現できる", async () => {
    const { Game } = await import("../src/index.ts");
    const game = new Game({ seed: 77, length: "tonpuu" });
    while (true) {
      playRoundWithBots(game.round);
      if (!game.advance()) break;
    }
    const records = game.roundRecords();
    expect(records).toHaveLength(game.history.length);
    records.forEach((rec, i) => {
      const replayed = Round.replay(JSON.parse(JSON.stringify(rec)) as RoundRecord);
      expect(replayed.result).toEqual(game.history[i]?.result);
    });
  });
});
