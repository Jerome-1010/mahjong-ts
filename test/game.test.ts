import {
  EAST,
  type GameOverInput,
  isGameOver,
  NORTH,
  type RoundInfo,
  type Seat,
  SOUTH,
  WEST,
  type Wind,
} from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";

const at = (roundWind: Wind, dealer: Seat, honba = 0): RoundInfo => ({
  roundWind,
  dealer,
  honba,
  riichiSticks: 0,
});

const base: GameOverInput = {
  scores: [25000, 25000, 25000, 25000],
  info: at(SOUTH, 3),
  next: at(WEST, 0),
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
        info: at(SOUTH, 2),
        next: at(SOUTH, 3),
      }),
    ).toBe(false);
  });

  it("オーラスの親の連荘は続く（アガリ止めなし）", () => {
    const repeat = { ...base, next: at(SOUTH, 3, 1) };
    expect(isGameOver({ ...repeat, scores: [20000, 20000, 20000, 40000] })).toBe(false);
  });

  it("アガリ止めありなら親が単独トップで終局", () => {
    const repeat = { ...base, next: at(SOUTH, 3, 1), agariYame: true };
    expect(isGameOver({ ...repeat, scores: [20000, 20000, 20000, 40000] })).toBe(true);
    expect(isGameOver({ ...repeat, scores: [40000, 20000, 20000, 20000] })).toBe(false);
    expect(isGameOver({ ...repeat, scores: [20000, 20000, 20000, 40000], abortive: true })).toBe(
      false,
    );
  });

  it("延長ありのアガリ止めは、親が返し点に達しているときだけ", () => {
    const repeat = { ...base, next: at(SOUTH, 3, 1), agariYame: true, extension: true };
    expect(isGameOver({ ...repeat, scores: [20000, 20000, 20000, 40000] })).toBe(true);
    expect(isGameOver({ ...repeat, scores: [24000, 24000, 24000, 28000] })).toBe(false);
  });

  it("トビで終局", () => {
    expect(
      isGameOver({
        ...base,
        scores: [-100, 40000, 30000, 30100],
        info: at(EAST, 0),
        next: at(EAST, 1),
      }),
    ).toBe(true);
  });

  it("東風戦は東4局で終わる", () => {
    const tonpuu = {
      ...base,
      length: "tonpuu" as const,
      info: at(EAST, 3),
      next: at(SOUTH, 0),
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
        info: at(WEST, 1),
        next: at(WEST, 2),
      };
      expect(isGameOver(west)).toBe(false);
      expect(isGameOver({ ...west, scores: [31000, 25000, 24000, 20000] })).toBe(true);
    });

    it("西4局が終われば必ず終局", () => {
      expect(
        isGameOver({
          ...ext,
          info: at(WEST, 3),
          next: at(NORTH, 0),
        }),
      ).toBe(true);
    });
  });
});
