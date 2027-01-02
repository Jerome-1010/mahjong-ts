import {
  analyzeDiscards,
  calculateShanten,
  getWaits,
  isTenpai,
  kindToString,
  parseHand,
} from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";

const sh = (s: string) => calculateShanten(parseHand(s));
const waits = (s: string) => getWaits(parseHand(s)).map(kindToString).join(",");

describe("向聴数", () => {
  it.each([
    ["123m456p789s11122z", -1],
    ["123m456p789s1112z", 0],
    ["123m456p789s1123z", 1],
    ["1357m1357p1357s1z", 4],
    ["19m19p19s1234567z", 0],
    ["19m19p19s123456z5m", 1],
    ["1122m3344p5566s7z", 0],
    ["123m [456p] [789s] [111z] 2z", 0],
    ["147m258p369s1234z", 6],
  ] as const)("%s は %i 向聴", (hand, expected) => {
    expect(sh(hand).shanten).toBe(expected);
  });

  it("七対子の向聴数", () => {
    expect(sh("1122m3344p5566s7z").chiitoitsu).toBe(0);
    // 4枚使いは1対子としか数えない
    expect(sh("1111m3344p5566s7z").chiitoitsu).toBe(2);
  });

  it("国士無双の向聴数", () => {
    expect(sh("19m19p19s1234567z").kokushi).toBe(0);
    expect(sh("19m19p19s123456z5m").kokushi).toBe(1);
  });

  it("副露があると七対子・国士は Infinity", () => {
    expect(sh("123m [456p] [789s] [111z] 2z").chiitoitsu).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("待ち", () => {
  it.each([
    ["1112345678999m", "1m,2m,3m,4m,5m,6m,7m,8m,9m"],
    ["123m456p789s1112z", "2z"],
    ["123m456p789s1122z", "1z,2z"],
    ["23m456p789s11122z", "1m,4m"],
    ["13m456p789s11122z", "2m"],
    ["12m456p789s11122z", "3m"],
    ["19m19p19s1234567z", "1m,9m,1p,9p,1s,9s,1z,2z,3z,4z,5z,6z,7z"],
    ["19m19p19s1234566z", "7z"],
    ["1122m3344p5566s7z", "7z"],
    ["2345m", "2m,5m"],
    ["1m [123p] [456p] [789p] [111z]", "1m"],
  ] as const)("%s の待ちは %s", (hand, expected) => {
    expect(waits(hand)).toBe(expected);
  });

  it("手牌で4枚使っている牌は待ちにしない（純カラ）", () => {
    expect(waits("1111m234p567p789p")).toBe("");
    expect(waits("123m456p789s1111z")).toBe("");
  });

  it("ノーテン", () => {
    expect(isTenpai(parseHand("123m456p789s1123z"))).toBe(false);
  });
});

describe("打牌候補", () => {
  it("向聴数が小さく受け入れが広い打牌を先頭に並べる", () => {
    const options = analyzeDiscards(parseHand("123m456p789s11225z"));
    const best = options[0];
    expect(best?.shanten).toBe(0);
    expect(best && kindToString(best.discard)).toBe("5z");
    expect(best?.acceptance.map(kindToString)).toEqual(["1z", "2z"]);
    expect(best?.acceptanceCount).toBe(4);
    expect(options.at(-1)?.shanten).toBe(1);
  });
});

describe("純カラの打牌候補", () => {
  it("受け入れのない聴牌より、受け入れのある1向聴を先に並べる", () => {
    const options = analyzeDiscards(parseHand("123m456m789m1111p5s"));
    const first = options[0];
    expect(first && kindToString(first.discard)).not.toBe("5s");
    const dead = options.find((o) => kindToString(o.discard) === "5s");
    expect(dead?.shanten).toBe(0);
    expect(dead?.acceptanceCount).toBe(0);
  });
});
