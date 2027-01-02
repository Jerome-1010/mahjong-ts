import { runCli } from "../src/cli.ts";
import { formatScore, formatShanten, parseHand, parseTile, tileToUnicode } from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";
import { calc } from "./helpers.ts";

describe("コマンドライン", () => {
  it("点数を計算する", () => {
    const r = runCli(["score", "34m567p22s340678s", "2m", "--tsumo", "--riichi", "--dora", "1m"]);
    expect(r.code).toBe(0);
    expect(r.output).toContain("6翻 跳満 3000-6000");
    expect(r.output).toContain("赤ドラ 1翻");
  });

  it("風の指定を受け付ける", () => {
    const opts = ["--seat", "東", "--round", "e"];
    const r = runCli(["score", "[111z] 23m456p789s55m", "1m", ...opts]);
    expect(r.output).toContain("場風牌 1翻");
    expect(r.output).toContain("自風牌 1翻");
    expect(runCli(["score", "[111z] 23m456p789s55m", "1m", "--seat", "1z"]).code).toBe(0);
    expect(runCli(["score", "[111z] 23m456p789s55m", "1m", "--seat", "中"]).code).toBe(1);
  });

  it("役がなければ終了コード2", () => {
    const r = runCli(["score", "[123m] 456p789s23m55p", "1m"]);
    expect(r.code).toBe(2);
    expect(r.output).toContain("役がありません");
  });

  it("切り上げ満貫と喰いタンなし", () => {
    const k = runCli([
      "score",
      "34m567p22s345678s",
      "2m",
      "--riichi",
      "--ippatsu",
      "--seat",
      "東",
      "--kiriage",
    ]);
    expect(k.output).toContain("12000");
    expect(runCli(["score", "[234m] 567p22s34678s", "5s", "--no-kuitan"]).code).toBe(2);
  });

  it("向聴数と打牌候補", () => {
    const r = runCli(["shanten", "123m456p789s11225z"]);
    expect(r.code).toBe(0);
    expect(r.output).toContain("白切り → 聴牌");
    expect(runCli(["shanten", "123m456p789s1122z"]).output).toContain("待ち: 東・南");
  });

  it("使い方と不正な入力", () => {
    expect(runCli([]).output).toContain("使い方");
    expect(runCli(["help"]).code).toBe(0);
    expect(runCli(["unknown"]).code).toBe(1);
    expect(runCli(["score", "123m"]).code).toBe(1);
    expect(runCli(["score", "123m", "1m"]).output).toContain("エラー");
    expect(runCli(["score", "23m456678p234s55s", "1m", "--honba", "-1"]).code).toBe(1);
  });
});

describe("文字列への整形", () => {
  it("役満はN倍役満と表示する", () => {
    const r = calc("19m19p19s1234567z", "1m");
    expect(formatScore(r)).toContain("国士無双十三面待ち 2倍役満");
    expect(formatScore(r)).not.toContain("符:");
  });

  it("親のツモは子が各自払う", () => {
    const r = calc("23m456678p234s55s", "1m", { tsumo: true, seatWind: 27 });
    expect(formatScore(r)).toContain("子が各 700 点");
  });

  it("聴牌していない手には待ちを表示しない", () => {
    expect(formatShanten(parseHand("123m456p789s1123z"))).not.toContain("待ち");
  });
});

describe("ボット対局の観戦", () => {
  it("同じシードなら同じ結果になり、最終結果を表示する", () => {
    const a = runCli(["play", "--seed", "3"]);
    const b = runCli(["play", "--seed", "3"]);
    expect(a.code).toBe(0);
    expect(a.output).toBe(b.output);
    expect(a.output).toContain("最終結果");
    expect(a.output).toContain("東1局 0本場");
  });

  it("東風戦", () => {
    const r = runCli(["play", "--seed", "8", "--tonpuu"]);
    expect(r.output).toContain("東風戦");
    expect(r.output).not.toContain("南2局");
  });
});

describe("Unicode の牌", () => {
  it("萬子・筒子・索子・字牌", () => {
    expect(tileToUnicode(parseTile("1m"))).toBe("🀇");
    expect(tileToUnicode(parseTile("9p"))).toBe("🀡");
    expect(tileToUnicode(parseTile("5s"))).toBe("🀔");
    expect(tileToUnicode(parseTile("1z"))).toBe("🀀");
    expect(tileToUnicode(parseTile("5z"))).toBe("🀆");
    expect(tileToUnicode(parseTile("7z"))).toBe("🀄");
  });
});

describe("コマンドラインの三人麻雀", () => {
  it("--sanma と --kita", () => {
    const r = runCli(["score", "123p456p789s99m33z", "3z", "--sanma", "--kita", "1", "--riichi"]);
    expect(r.code).toBe(0);
    expect(r.output).toContain("抜きドラ 1翻");
  });
});

describe("三人麻雀の観戦", () => {
  it("play --sanma で3人の東風戦を最後まで打つ", () => {
    const r = runCli(["play", "--seed", "2", "--tonpuu", "--sanma"]);
    expect(r.code).toBe(0);
    expect(r.output).toContain("三人麻雀 東風戦");
    expect(r.output).toContain("3位");
    expect(r.output).not.toContain("4位");
    expect(r.output).not.toContain("北家");
  });
});
