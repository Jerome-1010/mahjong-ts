import {
  calculateScore,
  EAST,
  parseHand,
  parseTile,
  parseTiles,
  type RuleOverrides,
  type ScoreResult,
  SOUTH,
  type WinContext,
} from "../src/index.js";

export type Options = Partial<
  Omit<WinContext, "winTile" | "doraIndicators" | "uraDoraIndicators">
> & {
  dora?: string;
  ura?: string;
};

/** 手牌表記・和了牌・状況から点数を計算する（既定は南家・東場・ロン）。 */
export function calc(hand: string, win: string, opts: Options = {}, rules?: RuleOverrides) {
  const { dora, ura, ...rest } = opts;
  return calculateScore(
    parseHand(hand),
    {
      winTile: parseTile(win),
      tsumo: false,
      seatWind: SOUTH,
      roundWind: EAST,
      ...(dora ? { doraIndicators: parseTiles(dora) } : {}),
      ...(ura ? { uraDoraIndicators: parseTiles(ura) } : {}),
      ...rest,
    },
    rules,
  );
}

/** 和了として成立していることを確かめて結果を返す。 */
export function win(
  hand: string,
  w: string,
  opts: Options = {},
  rules?: RuleOverrides,
): ScoreResult {
  const r = calc(hand, w, opts, rules);
  if (!r.ok) throw new Error(`${hand} + ${w}: ${r.message}`);
  return r;
}

export function yakuIds(r: ScoreResult): string[] {
  return r.yaku.map((y) => y.id).sort();
}
