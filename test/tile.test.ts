import {
  CHUN,
  doraFromIndicator,
  EAST,
  HAKU,
  isTerminal,
  isYaochu,
  NORTH,
  parseTile,
  parseTiles,
  tileName,
  tilesToString,
  toCounts,
} from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";

describe("parseTiles", () => {
  it("MPSZ 表記を牌に変換する", () => {
    const tiles = parseTiles("123m456p789s1234567z");
    expect(tiles).toHaveLength(16);
    expect(tiles[0]).toEqual({ kind: 0, red: false });
    expect(tiles[15]).toEqual({ kind: CHUN, red: false });
  });

  it("0 は赤5として扱う", () => {
    expect(parseTiles("0m0p0s")).toEqual([
      { kind: 4, red: true },
      { kind: 13, red: true },
      { kind: 22, red: true },
    ]);
  });

  it("不正な表記はエラーにする", () => {
    expect(() => parseTiles("8z")).toThrow();
    expect(() => parseTiles("0z")).toThrow();
    expect(() => parseTiles("123")).toThrow();
    expect(() => parseTiles("m")).toThrow();
    expect(() => parseTiles("12x")).toThrow();
  });

  it("空白を無視する", () => {
    expect(parseTiles("1 2 3m")).toHaveLength(3);
  });
});

describe("tilesToString", () => {
  it("並べ替えて表記にまとめる", () => {
    expect(tilesToString(parseTiles("1z9s0m5m1m"))).toBe("150m9s1z");
  });
  it("往復で元に戻る", () => {
    const s = "123m406p789s1122z";
    expect(tilesToString(parseTiles(s))).toBe("123m406p789s1122z");
  });
});

describe("牌の分類", () => {
  it("老頭牌と幺九牌", () => {
    expect(isTerminal(parseTile("1m").kind)).toBe(true);
    expect(isTerminal(parseTile("9p").kind)).toBe(true);
    expect(isTerminal(parseTile("5s").kind)).toBe(false);
    expect(isTerminal(EAST)).toBe(false);
    expect(isYaochu(EAST)).toBe(true);
    expect(isYaochu(parseTile("2m").kind)).toBe(false);
  });

  it("日本語の牌名", () => {
    expect(tileName(parseTile("1m"))).toBe("一萬");
    expect(tileName(parseTile("0p"))).toBe("赤五筒");
    expect(tileName(parseTile("9s"))).toBe("九索");
    expect(tileName(parseTile("6z"))).toBe("發");
  });

  it("枚数配列", () => {
    const counts = toCounts(parseTiles("1123m"));
    expect(counts[0]).toBe(2);
    expect(counts[1]).toBe(1);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(4);
  });
});

describe("doraFromIndicator", () => {
  it("数牌は次の数字、9の次は1", () => {
    expect(doraFromIndicator(parseTile("1m").kind)).toBe(parseTile("2m").kind);
    expect(doraFromIndicator(parseTile("9m").kind)).toBe(parseTile("1m").kind);
    expect(doraFromIndicator(parseTile("9p").kind)).toBe(parseTile("1p").kind);
    expect(doraFromIndicator(parseTile("9s").kind)).toBe(parseTile("1s").kind);
  });
  it("風牌は東南西北の順に循環する", () => {
    expect(doraFromIndicator(EAST)).toBe(EAST + 1);
    expect(doraFromIndicator(NORTH)).toBe(EAST);
  });
  it("三元牌は白發中の順に循環する", () => {
    expect(doraFromIndicator(HAKU)).toBe(HAKU + 1);
    expect(doraFromIndicator(CHUN)).toBe(HAKU);
  });
});
