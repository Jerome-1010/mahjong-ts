/**
 * 局の精算（点数の移動）と、局の進行（連荘・親流れ・本場）。
 */

import { MahjongError } from "../errors.ts";
import { gameDefaults, type RuleConfig, type RulePresetName } from "../rules.ts";
import { calculatePayment } from "../score.ts";
import { EAST, type Wind } from "../tile.ts";

/** 席の番号（0〜3）。起家が 0 で、反時計回り（下家方向）に 1, 2, 3。三人麻雀では 0〜2。 */
export type Seat = 0 | 1 | 2 | 3;

/** 人数。 */
export type PlayerCount = 3 | 4;

export const SEATS: readonly Seat[] = [0, 1, 2, 3];

const SEATS_3: readonly Seat[] = [0, 1, 2];

/** 人数に応じた席の一覧。 */
export function seatsOf(players: PlayerCount = 4): readonly Seat[] {
  return players === 3 ? SEATS_3 : SEATS;
}

/** 各席の点数の増減（人数分）。 */
export type Deltas = number[];

export function zeroDeltas(players: PlayerCount = 4): Deltas {
  return new Array<number>(players).fill(0);
}

/** 親の席から見た各席の自風。 */
export function seatWindOf(seat: Seat, dealer: Seat, players: PlayerCount = 4): Wind {
  return (EAST + ((seat - dealer + players) % players)) as Wind;
}

/** 下家（次の席）。 */
export function nextSeat(seat: Seat, players: PlayerCount = 4): Seat {
  return ((seat + 1) % players) as Seat;
}

export interface WinEntry {
  readonly winner: Seat;
  /** 役満・数え役満を含む基本点（`basePoints` の戻り値の base）。 */
  readonly base: number;
  /**
   * 包（責任払い）の対象者。大三元・大四喜を確定させる副露をさせた人。
   * ツモなら包の人が払い、ロンなら放銃者と包の人が半額ずつ払う。
   */
  readonly pao?: Seat;
  /**
   * 基本点のうち包の対象になる部分（例: 大三元＋字一色なら大三元の 8000）。
   * 省略すると基本点の全額を包の対象にする。残りは通常どおり支払う。
   */
  readonly paoBase?: number;
}

export interface WinSettlementInput {
  readonly wins: readonly WinEntry[];
  /** 放銃者。ツモなら undefined。 */
  readonly loser?: Seat;
  readonly dealer: Seat;
  readonly honba: number;
  readonly riichiSticks: number;
  readonly rules: RuleConfig;
}

interface PartInput {
  readonly winner: Seat;
  readonly base: number;
  readonly pao: Seat | undefined;
  readonly loser: Seat | undefined;
  readonly dealer: Seat;
  readonly honba: number;
  readonly sticks: number;
  readonly rules: RuleConfig;
}

/** 1人の和了（またはその一部）の支払いを deltas に加える。 */
function settlePart(deltas: Deltas, part: PartInput): void {
  const { winner, pao, loser, dealer, honba, rules } = part;
  const payment = calculatePayment(
    part.base,
    { dealer: winner === dealer, tsumo: loser === undefined, honba, riichiSticks: part.sticks },
    rules,
  );
  if (loser !== undefined) {
    const ron = payment.ron ?? 0;
    if (pao !== undefined && pao !== loser) {
      // 和了点を折半し、本場は paoRonHonba に従って包の人か放銃者が払う
      const honbaPart = honba * rules.honbaPoints;
      const half = Math.ceil((ron - honbaPart) / 2 / 100) * 100;
      const paoPays = rules.paoRonHonba === "pao" ? half + honbaPart : half;
      deltas[pao] -= paoPays;
      deltas[loser] -= ron - paoPays;
    } else {
      deltas[loser] -= ron;
    }
  } else {
    for (const s of seatsOf(rules.players)) {
      if (s === winner) continue;
      const pay = s === dealer ? (payment.tsumoFromDealer ?? 0) : (payment.tsumoFromNonDealer ?? 0);
      deltas[pao ?? s] -= pay;
    }
  }
  deltas[winner] += payment.total;
}

/**
 * 和了の精算をする。ロンは複数人（ダブロン・トリプルロン）に対応し、
 * 本場と供託は放銃者から見て下家側に近い和了者（上家取り）が受け取る。
 */
export function settleWin(input: WinSettlementInput): Deltas {
  const { wins, loser, dealer, rules } = input;
  if (wins.length === 0) throw new MahjongError("和了者がいません");
  if (loser === undefined && wins.length !== 1) throw new MahjongError("ツモ和了は1人だけです");
  const n = rules.players;
  const deltas = zeroDeltas(n);

  // 放銃者の下家から順に並べる（最初の和了者が本場・供託を受け取る）
  const ordered =
    loser === undefined
      ? [...wins]
      : [...wins].sort((a, b) => ((a.winner - loser + n) % n) - ((b.winner - loser + n) % n));

  ordered.forEach((w, index) => {
    const first = index === 0;
    const common = { winner: w.winner, loser, dealer, rules };
    const honba = first || rules.multipleRonHonba === "all" ? input.honba : 0;
    const sticks = first ? input.riichiSticks : 0;
    const paoBase = w.pao === undefined ? 0 : Math.min(w.paoBase ?? w.base, w.base);
    if (w.pao !== undefined && paoBase > 0 && paoBase < w.base) {
      // 包の対象の部分（本場・供託を含む）と、残りの部分に分けて精算する
      settlePart(deltas, { ...common, base: paoBase, pao: w.pao, honba, sticks });
      settlePart(deltas, {
        ...common,
        base: w.base - paoBase,
        pao: undefined,
        honba: 0,
        sticks: 0,
      });
    } else {
      settlePart(deltas, { ...common, base: w.base, pao: w.pao, honba, sticks });
    }
  });
  return deltas;
}

/**
 * 荒牌流局（山の牌がなくなった流局）のノーテン罰符を精算する。
 * 聴牌者が1〜3人のとき、ノーテン者が合計 `notenPenaltyTotal` を聴牌者に均等に払う。
 */
export function settleExhaustiveDraw(tenpai: readonly boolean[], rules: RuleConfig): Deltas {
  const n = rules.players;
  const deltas = zeroDeltas(n);
  const count = tenpai.slice(0, n).filter(Boolean).length;
  if (count === 0 || count === n) return deltas;
  const gain = rules.notenPenaltyTotal / count;
  const loss = rules.notenPenaltyTotal / (n - count);
  for (const s of seatsOf(n)) deltas[s] = tenpai[s] ? gain : -loss;
  return deltas;
}

/**
 * 流し満貫を精算する。満貫のツモと同じ支払い（本場はルールの nagashiManganHonba が true のときだけ加える）。
 * 複数人が同時に成立した場合はそれぞれ精算する。
 */
export function settleNagashiMangan(
  winners: readonly Seat[],
  dealer: Seat,
  rules: RuleConfig,
  honba = 0,
): Deltas {
  const deltas = zeroDeltas(rules.players);
  for (const w of winners) {
    const d = settleWin({
      wins: [{ winner: w, base: 2000 }],
      dealer,
      honba: rules.nagashiManganHonba ? honba : 0,
      riichiSticks: 0,
      rules,
    });
    for (const s of seatsOf(rules.players)) deltas[s] = (deltas[s] ?? 0) + (d[s] ?? 0);
  }
  return deltas;
}

/** 局の状態（何局目か・本場・供託）。 */
export interface RoundInfo {
  readonly roundWind: Wind;
  /** 親の席。 */
  readonly dealer: Seat;
  readonly honba: number;
  readonly riichiSticks: number;
}

export type RoundOutcome =
  /** 和了。winners に親が含まれれば連荘。供託は和了者が受け取る。 */
  | { readonly type: "win"; readonly winners: readonly Seat[] }
  /** 荒牌流局。親が聴牌なら連荘（テンパイ連荘）。 */
  | { readonly type: "exhaustiveDraw"; readonly dealerTenpai: boolean }
  /** 途中流局（九種九牌など）。親は変わらず1本場増える。 */
  | { readonly type: "abortiveDraw" };

/**
 * 次の局の状態を求める。
 * @param riichiSticksAfter 精算後に残っている供託（流局で新たに出た立直棒を含む）
 */
export function nextRound(
  info: RoundInfo,
  outcome: RoundOutcome,
  riichiSticksAfter: number,
  players: PlayerCount = 4,
): RoundInfo & { readonly dealerRepeats: boolean } {
  let repeat: boolean;
  let honba: number;
  switch (outcome.type) {
    case "win":
      repeat = outcome.winners.includes(info.dealer);
      honba = repeat ? info.honba + 1 : 0;
      break;
    case "exhaustiveDraw":
      repeat = outcome.dealerTenpai;
      honba = info.honba + 1;
      break;
    case "abortiveDraw":
      repeat = true;
      honba = info.honba + 1;
      break;
  }
  if (repeat) {
    return { ...info, honba, riichiSticks: riichiSticksAfter, dealerRepeats: true };
  }
  const dealer = nextSeat(info.dealer, players);
  const roundWind =
    dealer === 0 ? ((EAST + ((info.roundWind - EAST + 1) % 4)) as Wind) : info.roundWind;
  return { roundWind, dealer, honba, riichiSticks: riichiSticksAfter, dealerRepeats: false };
}

/** 局の名前（例: 東1局、南3局）。 */
export function roundName(info: Pick<RoundInfo, "roundWind" | "dealer">): string {
  const wind = ["東", "南", "西", "北"][info.roundWind - EAST] as string;
  return `${wind}${info.dealer + 1}局`;
}

export interface FinalScoreOptions {
  /** ルールの組。省いた項目の既定値をここから取る。既定: "majsoul" */
  readonly preset?: RulePresetName;
  /** 返し点。既定: 雀魂は配給原点と同じ（オカなし）、天鳳は 30000（3人は40000） */
  readonly returnPoints?: number;
  /** 配給原点。既定: 25000（3人は35000） */
  readonly startingPoints?: number;
  /** 順位ウマ（1位から順に、千点単位）。既定: 雀魂は [15, 5, -5, -15]（3人は [15, 0, -15]） */
  readonly uma?: readonly number[];
}

export interface FinalScore {
  readonly seat: Seat;
  readonly points: number;
  /** 順位（1〜人数）。 */
  readonly rank: number;
  /** ウマ・オカ込みの最終スコア（千点単位、小数第1位まで）。 */
  readonly score: number;
}

/**
 * 終局時の順位とウマ・オカ込みのスコアを求める。人数は points の長さ（3か4）で決まる。
 * 同点の場合は起家に近い席を上位とする。
 */
export function finalScores(
  points: readonly number[],
  options: FinalScoreOptions = {},
): FinalScore[] {
  const n: PlayerCount = points.length === 3 ? 3 : 4;
  const defaults = gameDefaults(options.preset ?? "majsoul", n);
  const returnPoints = options.returnPoints ?? defaults.returnPoints;
  const startingPoints = options.startingPoints ?? defaults.startingPoints;
  const uma = options.uma ?? defaults.uma;
  const oka = ((returnPoints - startingPoints) * n) / 1000;
  const order = seatsOf(n)
    .slice()
    .sort((a, b) => (points[b] ?? 0) - (points[a] ?? 0) || a - b);
  const results = order.map((seat, i) => {
    const p = points[seat] ?? 0;
    const base = (p - returnPoints) / 1000;
    const score = base + (uma[i] ?? 0) + (i === 0 ? oka : 0);
    return { seat, points: p, rank: i + 1, score: Math.round(score * 10) / 10 };
  });
  return results.sort((a, b) => a.seat - b.seat);
}
