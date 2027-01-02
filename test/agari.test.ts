import {
  decomposeConcealed,
  findAgariForms,
  isAgari,
  isChiitoitsu,
  isKokushi,
  parseHand,
  parseTiles,
  toCounts,
} from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";

const counts = (s: string) => toCounts(parseTiles(s));

describe("isAgari", () => {
  it.each([
    "123m456p789s11122z",
    "11123455678999m",
    "22334455667788p",
    "19m19p19s12345677z",
    "111222333m44455s",
    "11m",
    "123m11z",
  ])("%s は和了形", (s) => {
    expect(isAgari(counts(s))).toBe(true);
  });

  it.each(["123m456p789s1122z3z", "11223344556678p", "19m19p19s1234566z9m"])(
    "%s は和了形ではない",
    (s) => {
      expect(isAgari(counts(s))).toBe(false);
    },
  );

  it("13枚は和了形ではない", () => {
    expect(isAgari(counts("123m456p789s1112z"))).toBe(false);
  });
});

describe("七対子と国士無双", () => {
  it("4枚使いの七対子は認めない", () => {
    expect(isChiitoitsu(counts("11112233445566m"))).toBe(false);
  });
  it("国士無双", () => {
    expect(isKokushi(counts("19m19p19s11234567z"))).toBe(true);
    expect(isKokushi(counts("19m19p19s1234567z9s"))).toBe(true);
    expect(isKokushi(counts("19m19p19s1234566z"))).toBe(false);
  });
});

describe("decomposeConcealed", () => {
  it("111222333m は刻子3つと順子3つの2通りに分解できる", () => {
    const ds = decomposeConcealed(counts("111222333m55p"));
    expect(ds).toHaveLength(2);
  });
  it("分解できない並びは空配列を返す", () => {
    expect(decomposeConcealed(counts("11112345m"))).toHaveLength(0);
  });
  it("同じ分解は重複しない", () => {
    // 1111 は「刻子→順子」と「順子→刻子」の2経路で同じ分解になる
    const ds = decomposeConcealed(counts("111123m11p"));
    expect(ds).toHaveLength(1);
  });
  it("一盃口形は順子2つと対子の読みを含む", () => {
    const ds = decomposeConcealed(counts("112233m456p789s22z"));
    expect(ds.length).toBeGreaterThanOrEqual(1);
    expect(ds.some((d) => d.pair === parseTiles("2z")[0]?.kind)).toBe(true);
  });
  it("二盃口形は七対子とも読める", () => {
    const forms = findAgariForms(parseHand("112233m445566p22z"));
    expect(forms.some((f) => f.form === "standard")).toBe(true);
    expect(forms.some((f) => f.form === "chiitoitsu")).toBe(true);
  });
});

describe("findAgariForms", () => {
  it("副露を含めて4面子になる", () => {
    const forms = findAgariForms(parseHand("123m456p11z [789s] (1111z)"));
    const std = forms.find((f) => f.form === "standard");
    expect(std?.form).toBe("standard");
    if (std?.form === "standard") {
      expect(std.mentsu).toHaveLength(4);
      expect(std.mentsu.filter((m) => m.fromMeld)).toHaveLength(2);
    }
  });
});
