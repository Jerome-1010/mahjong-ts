import { describe, expect, it } from "vitest";
import { EAST, type GameOverInput, isGameOver, NORTH, SOUTH, WEST } from "../src/index.js";

const base: GameOverInput = {
  scores: [25000, 25000, 25000, 25000],
  info: { roundWind: SOUTH, dealer: 3, honba: 0, riichiSticks: 0 },
  next: { roundWind: WEST, dealer: 0, honba: 0, riichiSticks: 0 },
  abortive: false,
  length: "hanchan",
  returnPoints: 30000,
  bust: true,
  extension: false,
  agariYame: false,
};

describe("終局の判定", () => {
  it("南4局で親が流れたら終局", () => {
    expect(isGameOver(base)).toBe(true);
  });

  it("南3局までは続く", () => {
    expect(
      isGameOver({
        ...base,
        info: { ...base.info, dealer: 2 },
        next: { ...base.next, roundWind: SOUTH, dealer: 3 },
      }),
    ).toBe(false);
  });

  it("オーラスの親の連荘は続く（アガリ止めなし）", () => {
    const repeat = { ...base, next: { ...base.info, honba: 1 } };
    expect(isGameOver({ ...repeat, scores: [20000, 20000, 20000, 40000] })).toBe(false);
  });

  it("アガリ止めありなら親が単独トップで終局", () => {
    const repeat = { ...base, next: { ...base.info, honba: 1 }, agariYame: true };
    expect(isGameOver({ ...repeat, scores: [20000, 20000, 20000, 40000] })).toBe(true);
    expect(isGameOver({ ...repeat, scores: [40000, 20000, 20000, 20000] })).toBe(false);
    expect(isGameOver({ ...repeat, scores: [20000, 20000, 20000, 40000], abortive: true })).toBe(
      false,
    );
  });

  it("トビで終局", () => {
    expect(
      isGameOver({
        ...base,
        scores: [-100, 40000, 30000, 30100],
        info: { ...base.info, roundWind: EAST, dealer: 0 },
        next: { ...base.next, roundWind: EAST, dealer: 1 },
      }),
    ).toBe(true);
  });

  it("東風戦は東4局で終わる", () => {
    const tonpuu = {
      ...base,
      length: "tonpuu" as const,
      info: { ...base.info, roundWind: EAST },
      next: { ...base.next, roundWind: SOUTH },
    };
    expect(isGameOver(tonpuu)).toBe(true);
  });

  describe("西入", () => {
    const ext = { ...base, extension: true };

    it("誰も返し点に達していなければ西入する", () => {
      expect(isGameOver(ext)).toBe(false);
    });

    it("誰かが返し点に達していれば南4局で終わる", () => {
      expect(isGameOver({ ...ext, scores: [30000, 25000, 25000, 20000] })).toBe(true);
    });

    it("西場で誰かが返し点に達したら終局", () => {
      const west = {
        ...ext,
        info: { ...base.info, roundWind: WEST, dealer: 1 },
        next: { ...base.next, roundWind: WEST, dealer: 2 },
      };
      expect(isGameOver(west)).toBe(false);
      expect(isGameOver({ ...west, scores: [31000, 25000, 24000, 20000] })).toBe(true);
    });

    it("西4局が終われば必ず終局", () => {
      expect(
        isGameOver({
          ...ext,
          info: { ...base.info, roundWind: WEST },
          next: { ...base.next, roundWind: NORTH },
        }),
      ).toBe(true);
    });
  });
});
