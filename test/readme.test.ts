/** README に載せている使用例が、書いてあるとおりに動くことを確かめる。 */

import { runCli } from "../src/cli.ts";
import {
  analyzeDiscards,
  calculateScore,
  calculateShanten,
  EAST,
  Game,
  getWaits,
  kindToString,
  parseHand,
  parseTile,
  parseTiles,
  playRoundWithBots,
  Round,
  SOUTH,
  type Tile,
} from "../src/index.ts";
import { describe, expect, it } from "./harness.ts";

describe("README の例", () => {
  it("はじめにの例", () => {
    const r = calculateScore(parseHand("123m456p789s1122z"), {
      winTile: parseTile("2z"),
      tsumo: false,
      seatWind: SOUTH,
      roundWind: EAST,
    });
    expect(r.ok ? r.summary : r.message).toBe("40符1翻 1300");
  });

  it("点数計算", () => {
    const result = calculateScore(parseHand("34m567p22s340678s"), {
      winTile: parseTile("2m"),
      tsumo: true,
      seatWind: SOUTH,
      roundWind: EAST,
      riichi: true,
      doraIndicators: parseTiles("1m"),
    });
    if (!result.ok) throw new Error(result.message);
    expect(result.yaku.map((y) => `${y.name} ${y.han}翻`)).toEqual([
      "立直 1翻",
      "門前清自摸和 1翻",
      "断幺九 1翻",
      "平和 1翻",
    ]);
    expect(result.yaku.map((y) => y.nameEn)).toEqual(["Riichi", "Menzen Tsumo", "Tanyao", "Pinfu"]);
    expect(result.dora).toEqual({ dora: 1, uraDora: 0, redFives: 1 });
    expect(result.summary).toBe("6翻 跳満 3000-6000");
    expect(result.payment).toMatchObject({
      tsumoFromDealer: 6000,
      tsumoFromNonDealer: 3000,
      handPoints: 12000,
    });
  });

  it("向聴数・待ち・打牌候補", () => {
    expect(calculateShanten(parseHand("123m456p789s1123z"))).toEqual({
      shanten: 1,
      standard: 1,
      chiitoitsu: 5,
      kokushi: 7,
    });
    expect(getWaits(parseHand("1112345678999m")).map(kindToString)).toEqual([
      "1m",
      "2m",
      "3m",
      "4m",
      "5m",
      "6m",
      "7m",
      "8m",
      "9m",
    ]);
    const best = analyzeDiscards(parseHand("123m456p789s11225z"))[0];
    expect(best && kindToString(best.discard)).toBe("5z");
  });

  it("1局の進行と半荘", () => {
    const round = new Round({ seed: 42 });
    round.draw();
    if (round.canTsumo()) round.tsumo();
    else round.discard(round.legalDiscards()[0] as Tile);
    expect(["afterDiscard", "ended"]).toContain(round.phase);

    const game = new Game({ length: "hanchan", seed: 1 });
    while (true) {
      playRoundWithBots(game.round);
      if (!game.advance()) break;
    }
    expect(game.finalResult()).toHaveLength(4);
  });

  it("コマンドラインの例", () => {
    const score = runCli([
      "score",
      "34m567p22s340678s",
      "2m",
      "--tsumo",
      "--riichi",
      "--dora",
      "1m",
    ]);
    expect(score.output).toContain("点数: 6翻 跳満 3000-6000");
    expect(runCli(["shanten", "123m456p789s11225z"]).output).toContain(
      "白切り → 聴牌、受け入れ 4枚（1z 2z）",
    );
    const play = runCli(["play", "--seed", "3"]).output;
    expect(play).toContain(
      "東1局 0本場: P2(南家) ツモ 立直・一発・門前清自摸和・平和・ドラ1 5翻 満貫 2000-4000",
    );
    expect(play).toContain("1位 P2 34000点 (+44.0)");
  });
});
