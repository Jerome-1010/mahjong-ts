/**
 * 主な計算の速さを測る（pnpm bench）。外部の依存を使わず、一定時間くり返して1回あたりの時間を出す。
 */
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
} from "../src/index.ts";

/** fn を少なくとも ms ミリ秒くり返し、1回あたりの時間（マイクロ秒）を返す。 */
function measure(fn: () => void, ms = 500): { perOp: number; runs: number } {
  for (let i = 0; i < 50; i++) fn(); // 最適化が落ち着くまで先に回す
  let runs = 0;
  const start = performance.now();
  let elapsed = 0;
  while (elapsed < ms) {
    for (let i = 0; i < 10; i++) fn();
    runs += 10;
    elapsed = performance.now() - start;
  }
  return { perOp: (elapsed * 1000) / runs, runs };
}

function report(group: string, cases: Record<string, () => void>) {
  console.log(`\n${group}`);
  for (const [name, fn] of Object.entries(cases)) {
    const { perOp, runs } = measure(fn);
    const text = perOp >= 1000 ? `${(perOp / 1000).toFixed(3)} ms` : `${perOp.toFixed(3)} µs`;
    console.log(`  ${name.padEnd(28, "　")} ${text.padStart(12)}  (${runs} 回)`);
  }
}

const handA = parseHand("123m456p789s1123z");
const chinitsu = parseHand("11223344556677m");
const discardHand = parseHand("1357m1357p1357s1z2z");
const scoreHand = parseHand("2233445566778p");

// 配牌直後（親の第一ツモ後）の手を100個用意する
const dealtHands = Array.from({ length: 100 }, (_, i) => {
  const round = new Round({ seed: i + 1 });
  round.draw();
  return round.handOf(round.currentSeat);
});

report("向聴数", {
  普通の手: () => shanten(handA),
  清一色の手: () => shanten(chinitsu),
});

report("打牌候補", {
  "14枚の手の全打牌候補": () => analyzeDiscards(discardHand),
  配牌直後の手100個の全打牌候補: () => {
    for (const h of dealtHands) analyzeDiscards(h);
  },
});

report("点数計算", {
  読み方の多い清一色の手: () => {
    calculateScore(scoreHand, {
      winTile: parseTile("8p"),
      tsumo: true,
      riichi: true,
      seatWind: SOUTH,
      roundWind: EAST,
    });
  },
});

let seed = 1;
report("局の進行", {
  ボット4人で1局: () => {
    playRoundWithBots(new Round({ seed: seed++ }));
  },
});
