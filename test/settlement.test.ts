import {
  DEFAULT_RULES,
  EAST,
  finalScores,
  nextRound,
  resolveRules,
  roundName,
  SOUTH,
  seatWindOf,
  settleExhaustiveDraw,
  settleNagashiMangan,
  settleWin,
  WEST,
} from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";

const rules = DEFAULT_RULES;
const sum = (d: number[]) => d.reduce((a, b) => a + b, 0);

describe("和了の精算", () => {
  it("子のロン（30符1翻=基本点240）", () => {
    const d = settleWin({
      wins: [{ winner: 1, base: 240 }],
      loser: 2,
      dealer: 0,
      honba: 0,
      riichiSticks: 0,
      rules,
    });
    expect(d).toEqual([0, 1000, -1000, 0]);
  });

  it("本場と供託は和了者が受け取る", () => {
    const d = settleWin({
      wins: [{ winner: 1, base: 240 }],
      loser: 2,
      dealer: 0,
      honba: 2,
      riichiSticks: 2,
      rules,
    });
    expect(d).toEqual([0, 3600, -1600, 0]);
    expect(sum(d)).toBe(2000); // 供託2本分だけ増える
  });

  it("子の満貫ツモ", () => {
    const d = settleWin({
      wins: [{ winner: 2, base: 2000 }],
      dealer: 0,
      honba: 1,
      riichiSticks: 0,
      rules,
    });
    expect(d).toEqual([-4100, -2100, 8300, -2100]);
  });

  it("親の満貫ツモ", () => {
    const d = settleWin({
      wins: [{ winner: 0, base: 2000 }],
      dealer: 0,
      honba: 0,
      riichiSticks: 1,
      rules,
    });
    expect(d).toEqual([13000, -4000, -4000, -4000]);
  });

  it("ダブロンでは放銃者の下家側の和了者が本場と供託を受け取る", () => {
    const d = settleWin({
      wins: [
        { winner: 3, base: 2000 },
        { winner: 1, base: 240 },
      ],
      loser: 0,
      dealer: 2,
      honba: 1,
      riichiSticks: 1,
      rules,
    });
    // 席0の下家は席1
    expect(d).toEqual([-9300, 2300, 0, 8000]);
  });

  it("ダブロンで全員が本場を受け取るルール", () => {
    const d = settleWin({
      wins: [
        { winner: 3, base: 2000 },
        { winner: 1, base: 240 },
      ],
      loser: 0,
      dealer: 2,
      honba: 1,
      riichiSticks: 1,
      rules: resolveRules({ multipleRonHonba: "all" }),
    });
    // 本場300は2人とも、供託は上家取り
    expect(d).toEqual([-9600, 2300, 0, 8300]);
  });

  it("包（ツモ）は包の人が全額払う", () => {
    const d = settleWin({
      wins: [{ winner: 1, base: 8000, pao: 3 }],
      dealer: 0,
      honba: 0,
      riichiSticks: 0,
      rules,
    });
    expect(d).toEqual([0, 32000, 0, -32000]);
  });

  it("包（ロン）は放銃者と折半し、本場は包の人が払う（天鳳・雀魂と同じ）", () => {
    const d = settleWin({
      wins: [{ winner: 1, base: 8000, pao: 3 }],
      loser: 2,
      dealer: 0,
      honba: 1,
      riichiSticks: 0,
      rules,
    });
    expect(d).toEqual([0, 32300, -16000, -16300]);
  });

  it("paoRonHonba: loser なら包のロンの本場は放銃者が払う", () => {
    const d = settleWin({
      wins: [{ winner: 1, base: 8000, pao: 3 }],
      loser: 2,
      dealer: 0,
      honba: 1,
      riichiSticks: 0,
      rules: resolveRules({ paoRonHonba: "loser" }),
    });
    expect(d).toEqual([0, 32300, -16300, -16000]);
  });

  it("包は対象の役満の分だけ。大三元＋字一色のツモなら大三元の分を包の人が払う", () => {
    const d = settleWin({
      wins: [{ winner: 1, base: 16000, pao: 3, paoBase: 8000 }],
      dealer: 0,
      honba: 1,
      riichiSticks: 0,
      rules,
    });
    // 包の分 32000+本場300 は席3、残り 32000 は 親16000・子8000ずつ
    expect(d).toEqual([-16000, 64300, -8000, -40300]);
  });

  it("包の対象の部分と残りを分けたロン", () => {
    const d = settleWin({
      wins: [{ winner: 1, base: 16000, pao: 3, paoBase: 8000 }],
      loser: 2,
      dealer: 0,
      honba: 0,
      riichiSticks: 0,
      rules,
    });
    // 包の分 32000 を折半、残り 32000 は放銃者
    expect(d).toEqual([0, 64000, -48000, -16000]);
  });

  it("ツモで複数の和了者は不正", () => {
    expect(() =>
      settleWin({
        wins: [
          { winner: 1, base: 240 },
          { winner: 2, base: 240 },
        ],
        dealer: 0,
        honba: 0,
        riichiSticks: 0,
        rules,
      }),
    ).toThrow();
  });
});

describe("流局の精算", () => {
  it.each([
    [
      [true, false, false, false],
      [3000, -1000, -1000, -1000],
    ],
    [
      [true, true, false, false],
      [1500, 1500, -1500, -1500],
    ],
    [
      [true, true, true, false],
      [1000, 1000, 1000, -3000],
    ],
    [
      [true, true, true, true],
      [0, 0, 0, 0],
    ],
    [
      [false, false, false, false],
      [0, 0, 0, 0],
    ],
  ])("聴牌 %j の罰符は %j", (tenpai, expected) => {
    expect(settleExhaustiveDraw(tenpai, rules)).toEqual(expected);
  });

  it("流し満貫は満貫ツモと同じ支払い", () => {
    expect(settleNagashiMangan([1], 0, rules)).toEqual([-4000, 8000, -2000, -2000]);
    expect(settleNagashiMangan([0], 0, rules)).toEqual([12000, -4000, -4000, -4000]);
    // 本場を加えるルール
    const withHonba = resolveRules({ nagashiManganHonba: true });
    expect(settleNagashiMangan([0], 0, withHonba, 2)).toEqual([12600, -4200, -4200, -4200]);
    expect(settleNagashiMangan([0], 0, rules, 2)).toEqual([12000, -4000, -4000, -4000]);
  });
});

describe("局の進行", () => {
  const east1 = { roundWind: EAST, dealer: 0, honba: 0, riichiSticks: 0 } as const;

  it("親の和了は連荘して1本場", () => {
    const next = nextRound(east1, { type: "win", winners: [0] }, 0);
    expect(next).toMatchObject({ dealer: 0, honba: 1, dealerRepeats: true });
  });

  it("子の和了は親が流れて本場が0になる", () => {
    const next = nextRound({ ...east1, honba: 3 }, { type: "win", winners: [2] }, 0);
    expect(next).toMatchObject({ dealer: 1, honba: 0, roundWind: EAST });
  });

  it("流局は本場が増え、親が聴牌なら連荘", () => {
    expect(nextRound(east1, { type: "exhaustiveDraw", dealerTenpai: true }, 1)).toMatchObject({
      dealer: 0,
      honba: 1,
      riichiSticks: 1,
    });
    expect(nextRound(east1, { type: "exhaustiveDraw", dealerTenpai: false }, 1)).toMatchObject({
      dealer: 1,
      honba: 1,
    });
  });

  it("途中流局は親が変わらない", () => {
    expect(nextRound(east1, { type: "abortiveDraw" }, 0)).toMatchObject({ dealer: 0, honba: 1 });
  });

  it("東4局で親が流れると南1局になる", () => {
    const next = nextRound({ ...east1, dealer: 3 }, { type: "win", winners: [1] }, 0);
    expect(next).toMatchObject({ roundWind: SOUTH, dealer: 0 });
    expect(roundName(next)).toBe("南1局");
  });

  it("自風", () => {
    expect(seatWindOf(0, 0)).toBe(EAST);
    expect(seatWindOf(3, 1)).toBe(WEST);
  });
});

describe("終局のスコア", () => {
  it("既定（雀魂）はオカなし、ウマ 5-15", () => {
    const r = finalScores([45000, 25000, 20000, 10000]);
    expect(r.map((x) => x.rank)).toEqual([1, 2, 3, 4]);
    expect(r.map((x) => x.score)).toEqual([35, 5, -10, -30]);
    expect(r.reduce((a, b) => a + b.score, 0)).toBe(0);
  });

  it("天鳳のルールは30000点返しのオカとウマ 10-20", () => {
    const r = finalScores([45000, 25000, 20000, 10000], { preset: "tenhou" });
    expect(r.map((x) => x.score)).toEqual([55, 5, -20, -40]);
    expect(finalScores([45000, 35000, 25000], { preset: "tenhou" }).map((x) => x.score)).toEqual([
      40, -5, -35,
    ]);
    expect(finalScores([45000, 35000, 25000]).map((x) => x.score)).toEqual([25, 0, -25]);
  });

  it("同点は起家に近い方が上位", () => {
    const r = finalScores([25000, 25000, 25000, 25000]);
    expect(r.map((x) => x.rank)).toEqual([1, 2, 3, 4]);
  });
});
