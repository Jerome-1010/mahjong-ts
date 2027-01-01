/** 主な計算の速さを測る（npm run bench）。 */
import { bench, describe } from "vitest";
import {
  analyzeDiscards,
  calculateScore,
  EAST,
  parseHand,
  parseTile,
  playRoundWithBots,
  Round,
  SOUTH,
  shanten,
} from "../src/index.js";

const handA = parseHand("123m456p789s1123z");
const chinitsu = parseHand("11223344556677m");
const discardHand = parseHand("1357m1357p1357s1z2z");
const scoreHand = parseHand("2233445566778p");

describe("向聴数", () => {
  bench("普通の手", () => {
    shanten(handA);
  });
  bench("清一色の手", () => {
    shanten(chinitsu);
  });
});

describe("打牌候補", () => {
  bench("14枚の手の全打牌候補", () => {
    analyzeDiscards(discardHand);
  });
});

describe("点数計算", () => {
  bench("読み方の多い清一色の手", () => {
    calculateScore(scoreHand, {
      winTile: parseTile("8p"),
      tsumo: true,
      riichi: true,
      seatWind: SOUTH,
      roundWind: EAST,
    });
  });
});

describe("局の進行", () => {
  let seed = 1;
  bench("ボット4人で1局", () => {
    const round = new Round({ seed: seed++ });
    playRoundWithBots(round);
  });
});
