/**
 * コマンドラインから点数計算・向聴数計算を行う。
 */

import { parseArgs } from "node:util";
import { calculateScore } from "./calculate.js";
import type { WinContext } from "./context.js";
import { MahjongError } from "./errors.js";
import { formatRoundResult, formatScore, formatShanten } from "./format.js";
import { playRoundWithBots } from "./game/bot.js";
import { Game } from "./game/game.js";
import { parseHand } from "./hand.js";
import type { RuleOverrides } from "./rules.js";
import { EAST, parseTile, parseTiles, SOUTH, WINDS, type Wind } from "./tile.js";

export const USAGE = `使い方:
  mahjong-ts score <手牌> <和了牌> [オプション]   点数を計算する
  mahjong-ts shanten <手牌>                      向聴数・待ち・打牌候補を表示する
  mahjong-ts play [--seed <数>] [--tonpuu] [--sanma]  ボットの対局を観戦する（--sanma で三人麻雀）
  mahjong-ts game [--seed <数>] [--tonpuu]       ボット3人と対局する（対話モード）

手牌の例: "123m456p789s11z [555z]"（[ ] は副露、( ) は暗槓、{ } は加槓）

score のオプション:
  --tsumo             ツモ和了（省略するとロン）
  --seat <風>         自風（東・南・西・北。既定: 南）
  --round <風>        場風（既定: 東）
  --riichi            立直
  --double-riichi     ダブル立直
  --ippatsu           一発
  --last              海底摸月・河底撈魚
  --rinshan           嶺上開花
  --chankan           槍槓
  --first-turn        第一巡（天和・地和の判定）
  --dora <牌>         ドラ表示牌（例: 1m5z）
  --ura <牌>          裏ドラ表示牌
  --honba <数>        本場
  --sticks <数>       供託の立直棒の本数
  --sanma             三人麻雀（score はツモ損で計算、play は3人で対局）
  --kita <数>         三人麻雀で抜いた北の枚数
  --kiriage           切り上げ満貫あり
  --no-kuitan         喰いタンなし`;

export interface CliResult {
  readonly code: number;
  readonly output: string;
}

function parseWind(value: string | undefined, fallback: Wind): Wind {
  if (value === undefined) return fallback;
  const table: Record<string, Wind> = {
    東: EAST,
    南: SOUTH,
    西: WINDS[2] as Wind,
    北: WINDS[3] as Wind,
  };
  const lower = value.toLowerCase();
  const letters: Record<string, Wind> = {
    e: EAST,
    s: SOUTH,
    w: WINDS[2] as Wind,
    n: WINDS[3] as Wind,
  };
  const wind = table[value] ?? letters[lower];
  if (wind !== undefined) return wind;
  const t = parseTile(value);
  if (t.kind >= EAST && t.kind <= (WINDS[3] as number)) return t.kind as Wind;
  throw new MahjongError(`風の指定が不正です: ${value}`);
}

function parseCount(value: string | undefined, name: string): number {
  if (value === undefined) return 0;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw new MahjongError(`${name} は0以上の整数です: ${value}`);
  return n;
}

/** 引数を受け取り、表示する文字列と終了コードを返す（テストしやすいよう入出力を持たない）。 */
export function runCli(args: readonly string[]): CliResult {
  try {
    const { values, positionals } = parseArgs({
      args: [...args],
      allowPositionals: true,
      options: {
        tsumo: { type: "boolean" },
        seat: { type: "string" },
        round: { type: "string" },
        riichi: { type: "boolean" },
        "double-riichi": { type: "boolean" },
        ippatsu: { type: "boolean" },
        last: { type: "boolean" },
        rinshan: { type: "boolean" },
        chankan: { type: "boolean" },
        "first-turn": { type: "boolean" },
        dora: { type: "string" },
        ura: { type: "string" },
        honba: { type: "string" },
        sticks: { type: "string" },
        kiriage: { type: "boolean" },
        sanma: { type: "boolean" },
        kita: { type: "string" },
        "no-kuitan": { type: "boolean" },
        help: { type: "boolean", short: "h" },
        seed: { type: "string" },
        tonpuu: { type: "boolean" },
      },
    });
    const [command, ...rest] = positionals;
    if (values.help || command === undefined || command === "help")
      return { code: 0, output: USAGE };
    if (command === "shanten") {
      if (rest.length !== 1) return { code: 1, output: USAGE };
      return { code: 0, output: formatShanten(parseHand(rest[0] as string)) };
    }
    if (command === "play") {
      const seed = values.seed === undefined ? Date.now() : parseCount(values.seed, "シード");
      const length = values.tonpuu ? "tonpuu" : "hanchan";
      return { code: 0, output: playBotGame(seed, length, values.sanma ? 3 : 4) };
    }
    if (command === "score") {
      if (rest.length !== 2) return { code: 1, output: USAGE };
      const ctx: WinContext = {
        winTile: parseTile(rest[1] as string),
        tsumo: values.tsumo === true,
        seatWind: parseWind(values.seat, SOUTH),
        roundWind: parseWind(values.round, EAST),
        riichi: values.riichi === true,
        doubleRiichi: values["double-riichi"] === true,
        ippatsu: values.ippatsu === true,
        lastTile: values.last === true,
        rinshan: values.rinshan === true,
        chankan: values.chankan === true,
        firstTurn: values["first-turn"] === true,
        doraIndicators: values.dora ? parseTiles(values.dora) : [],
        uraDoraIndicators: values.ura ? parseTiles(values.ura) : [],
        honba: parseCount(values.honba, "本場"),
        riichiSticks: parseCount(values.sticks, "供託"),
        kita: parseCount(values.kita, "抜き北"),
      };
      const rules: RuleOverrides = {
        ...(values.kiriage ? { kiriageMangan: true } : {}),
        ...(values["no-kuitan"] ? { kuitan: false } : {}),
        ...(values.sanma ? { players: 3 as const } : {}),
      };
      const outcome = calculateScore(parseHand(rest[0] as string), ctx, rules);
      return { code: outcome.ok ? 0 : 2, output: formatScore(outcome) };
    }
    return { code: 1, output: `不明なコマンドです: ${command}\n\n${USAGE}` };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return { code: 1, output: `エラー: ${message}` };
  }
}

/** ボット4人で1回対局し、局ごとの結果と最終順位を文字列にする。 */
export function playBotGame(
  seed: number,
  length: "tonpuu" | "hanchan",
  players: 3 | 4 = 4,
): string {
  const game = new Game({ seed, length, ...(players === 3 ? { rules: { players: 3 } } : {}) });
  const kind = `${players === 3 ? "三人麻雀 " : ""}${length === "tonpuu" ? "東風戦" : "半荘戦"}`;
  const lines = [`${kind}（シード ${seed}）`];
  for (;;) {
    const round = game.round;
    playRoundWithBots(round);
    const result = round.result;
    if (!result) throw new MahjongError("局が終わりませんでした");
    lines.push(formatRoundResult(round.info, result));
    if (!game.advance()) break;
  }
  lines.push("", "最終結果:");
  const final = [...game.finalResult()].sort((a, b) => a.rank - b.rank);
  for (const f of final) {
    const score = f.score > 0 ? `+${f.score.toFixed(1)}` : f.score.toFixed(1);
    lines.push(`  ${f.rank}位 P${f.seat + 1} ${f.points}点 (${score})`);
  }
  return lines.join("\n");
}
