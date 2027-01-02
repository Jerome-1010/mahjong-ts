import { Round, type Seat } from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";
import { makeWall } from "./wall-helper.ts";

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

/** 全員がツモ切りを続ける。 */
function playTsumogiri(round: Round, maxSteps = 1000): void {
  for (let i = 0; i < maxSteps && round.phase !== "ended"; i++) {
    if (round.phase === "draw") {
      round.draw();
    } else if (round.phase === "discard") {
      const t = round.drawnTile ?? round.handOf(round.currentSeat).concealed[0];
      if (!t) throw new Error("打牌できる牌がありません");
      round.discard(t);
    } else {
      round.pass();
    }
  }
}

describe("局の進行（シャッフルした山）", () => {
  it("全員ツモ切りなら荒牌流局まで進み、点数の合計は変わらない", () => {
    const round = new Round({ seed: 42, rules: { nagashiMangan: false } });
    playTsumogiri(round);
    const r = round.result;
    expect(r?.type).toBe("exhaustiveDraw");
    expect(round.remainingTiles).toBe(0);
    expect(sum(round.currentScores)).toBe(100000);
    const discards = [0, 1, 2, 3].map((s) => round.playerView(s as Seat).discards.length);
    expect(sum(discards)).toBe(70);
  });

  it("同じシードなら同じ牌山になる", () => {
    const a = new Round({ seed: 7 });
    const b = new Round({ seed: 7 });
    expect(a.handOf(0)).toEqual(b.handOf(0));
    expect(a.doraIndicators).toEqual(b.doraIndicators);
  });

  it("手番以外の操作は例外になる", () => {
    const round = new Round({ seed: 1 });
    expect(() => round.discard("1m")).toThrow();
    expect(() => round.pass()).toThrow();
    expect(() => round.tsumo()).toThrow();
  });
});

describe("和了", () => {
  it("天和", () => {
    const wall = makeWall({
      hands: ["123m456p789s1122z", "147m258p369s3456z", "258m369p147s3457z", "369m147p258s3467z"],
      draws: "1z",
    });
    const round = new Round({ wall });
    round.draw();
    expect(round.canTsumo()).toBe(true);
    const r = round.tsumo();
    expect(r.type).toBe("tsumo");
    if (r.type !== "tsumo") return;
    expect(r.wins[0]?.score.yaku.map((y) => y.id)).toEqual(["tenhou"]);
    expect(r.deltas).toEqual([48000, -16000, -16000, -16000]);
    expect(r.next).toMatchObject({ dealer: 0, honba: 1 });
  });

  it("ロンと放銃者の支払い", () => {
    const wall = makeWall({
      // 親が 1m を切ると南家が平和でロン
      hands: ["125m369p147s1234z", "23m456678p234s55s", "147m258p369s2467z", "258m369p147s1234z"],
      draws: "9p",
    });
    const round = new Round({ wall });
    round.draw();
    round.discard("1m");
    const calls = round.availableCalls();
    expect(calls.find((c) => c.seat === 1)?.ron).toBe(true);
    const r = round.ron(1);
    if (r.type !== "ron") throw new Error("ロンになっていません");
    expect(r.loser).toBe(0);
    // 人和は既定で採用しないので平和のみ
    expect(r.wins[0]?.score.yaku.map((y) => y.id)).toEqual(["pinfu"]);
    expect(r.deltas).toEqual([-1000, 1000, 0, 0]);
    expect(r.next).toMatchObject({ dealer: 1, honba: 0 });
  });
});
