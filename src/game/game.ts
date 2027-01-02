/**
 * 半荘・東風戦の進行。局を順に作り、終局の判定と最終スコアの計算をする。
 */

import { MahjongError } from "../errors.ts";
import { type GameDefaults, gameDefaults, type RuleOverrides } from "../rules.ts";
import { EAST } from "../tile.ts";
import { Round, type RoundRecord, type RoundResult } from "./round.ts";
import {
  type FinalScore,
  finalScores,
  type PlayerCount,
  type RoundInfo,
  type Seat,
  seatsOf,
} from "./settlement.ts";
import { createRandom, type Random } from "./wall.ts";

export interface GameOptions {
  readonly rules?: RuleOverrides;
  /** 東風戦か半荘戦か。既定: "hanchan" */
  readonly length?: "tonpuu" | "hanchan";
  /** 配給原点。既定: 25000（三人麻雀は35000）。雀魂・天鳳とも同じ */
  readonly startingPoints?: number;
  /**
   * 返し点（オカの計算に使う）。既定: 配給原点と同じでオカなし（雀魂）。
   * 天鳳のルール（`rules.preset: "tenhou"`）では 30000（三人麻雀は40000）
   */
  readonly returnPoints?: number;
  /**
   * 延長戦（西入・南入）を終える点数で、延長ありのアガリ止めにも使う。
   * 既定: 30000（三人麻雀は40000）。雀魂・天鳳とも同じ
   */
  readonly targetPoints?: number;
  /**
   * 順位ウマ（千点単位、1位から順に）。既定: [15, 5, -5, -15]（三人麻雀は [15, 0, -15]。雀魂）。
   * 天鳳のルールでは [20, 10, -10, -20]（三人麻雀は [20, 0, -20]）
   */
  readonly uma?: readonly number[];
  /** 誰かの持ち点が0点未満になったら終局する（トビ）。既定: true */
  readonly bust?: boolean;
  /**
   * 最終局の終了時に誰も返し点に達していなければ延長する（半荘なら西入、東風戦なら南入。サドンデス）。
   * 既定: true（天鳳・雀魂と同じ）
   * 延長後は誰かが返し点に達した時点で終局し、延長の最終局（西4局または南4局）で必ず終わる。
   */
  readonly extension?: boolean;
  /** 最終局（オーラス）で親が和了・聴牌してトップなら終局にする（アガリ止め・聴牌止め）。既定: true（天鳳・雀魂と同じ） */
  readonly agariYame?: boolean;
  /** 牌山のシャッフルに使う乱数。 */
  readonly random?: Random;
  /** 牌山のシャッフルに使うシード。 */
  readonly seed?: number;
}

export interface GameRecord {
  readonly info: RoundInfo;
  readonly result: RoundResult;
  /** その局の記録（`Round.replay` で再現できる）。 */
  readonly round: RoundRecord;
  /** 局が終わった後の持ち点。 */
  readonly scores: readonly number[];
}

/** 1回の対局（東風戦・半荘戦）を管理する。 */
export class Game {
  readonly length: "tonpuu" | "hanchan";
  private readonly options: GameOptions;
  private readonly random: Random;
  private readonly scores: number[];
  /** 人数（ルールの players）。 */
  readonly playerCount: PlayerCount;
  private readonly records: GameRecord[] = [];
  private current: Round;
  private finished = false;
  private leftoverSticks = 0;

  constructor(options: GameOptions = {}) {
    this.options = options;
    this.length = options.length ?? "hanchan";
    this.random = options.random ?? createRandom(options.seed ?? Date.now());
    this.playerCount = options.rules?.players === 3 ? 3 : 4;
    const start = this.startingPoints;
    this.scores = new Array<number>(this.playerCount).fill(start);
    this.current = this.createRound({ roundWind: EAST, dealer: 0, honba: 0, riichiSticks: 0 });
  }

  /** 現在の局。 */
  get round(): Round {
    return this.current;
  }

  /** 終局しているか。 */
  get isFinished(): boolean {
    return this.finished;
  }

  /** 終わった局の記録。 */
  get history(): readonly GameRecord[] {
    return this.records;
  }

  /** 現在の持ち点（進行中の局の供託は含まない）。 */
  get currentScores(): readonly number[] {
    return this.finished || this.current.phase === "ended"
      ? [...this.scores]
      : [...this.current.currentScores];
  }

  /**
   * 現在の局が終わった後に呼び、次の局を始める。終局したら null を返す。
   */
  advance(): Round | null {
    if (this.finished) return null;
    const result = this.current.result;
    if (!result) throw new MahjongError("局がまだ終わっていません");
    const info = this.current.info;
    const scores = this.current.currentScores;
    for (const s of seatsOf(this.playerCount)) this.scores[s] = scores[s] as number;
    this.records.push({ info, result, round: this.current.toRecord(), scores: [...this.scores] });

    const next = result.next;
    if (this.shouldEnd(info, result, next)) {
      this.finished = true;
      this.leftoverSticks = next.riichiSticks;
      // 残った供託はトップが受け取る
      if (this.leftoverSticks > 0) {
        const top = this.ranking()[0] as Seat;
        this.scores[top] = (this.scores[top] as number) + this.leftoverSticks * 1000;
      }
      return null;
    }
    this.current = this.createRound(next);
    return this.current;
  }

  /** これまでの全局の記録（進行中の局を含む）。JSON に保存して `Round.replay` で再現できる。 */
  roundRecords(): RoundRecord[] {
    const done = this.records.map((r) => r.round);
    return this.finished ? done : [...done, this.current.toRecord()];
  }

  /** 終局時の順位とスコア。終局前は例外を投げる。 */
  finalResult(): FinalScore[] {
    if (!this.finished) throw new MahjongError("まだ終局していません");
    return finalScores(this.scores, {
      returnPoints: this.returnPoints,
      startingPoints: this.startingPoints,
      uma: this.options.uma ?? this.defaults.uma,
    });
  }

  private createRound(info: RoundInfo): Round {
    return new Round({
      ...(this.options.rules ? { rules: this.options.rules } : {}),
      roundWind: info.roundWind,
      dealer: info.dealer,
      honba: info.honba,
      riichiSticks: info.riichiSticks,
      scores: this.scores,
      random: this.random,
    });
  }

  /** ルールの組と人数で決まる持ち点と順位の既定値。 */
  private get defaults(): GameDefaults {
    return gameDefaults(this.options.rules?.preset ?? "majsoul", this.playerCount);
  }

  private get startingPoints(): number {
    return this.options.startingPoints ?? this.defaults.startingPoints;
  }

  private get returnPoints(): number {
    return this.options.returnPoints ?? this.defaults.returnPoints;
  }

  private get targetPoints(): number {
    return this.options.targetPoints ?? this.defaults.targetPoints;
  }

  /** 持ち点の高い順（同点は起家に近い順）。 */
  private ranking(): Seat[] {
    return seatsOf(this.playerCount)
      .slice()
      .sort((a, b) => (this.scores[b] as number) - (this.scores[a] as number) || a - b);
  }

  private shouldEnd(info: RoundInfo, result: RoundResult, next: RoundInfo): boolean {
    return isGameOver({
      scores: this.scores,
      info,
      next,
      abortive: result.type === "abortiveDraw",
      length: this.length,
      returnPoints: this.returnPoints,
      targetPoints: this.targetPoints,
      players: this.playerCount,
      bust: this.options.bust ?? true,
      extension: this.options.extension ?? true,
      agariYame: this.options.agariYame ?? true,
    });
  }
}

export interface GameOverInput {
  /** 局が終わった後の持ち点。 */
  readonly scores: readonly number[];
  /** 終わった局。 */
  readonly info: RoundInfo;
  /** 次の局（`nextRound` の結果）。 */
  readonly next: RoundInfo;
  /** 終わった局が途中流局か。 */
  readonly abortive: boolean;
  readonly length: "tonpuu" | "hanchan";
  /** 返し点。`targetPoints` を省いたときは延長戦を終える点数にも使う。 */
  readonly returnPoints: number;
  /** 延長戦を終える点数（延長ありのアガリ止めにも使う）。既定: `returnPoints` */
  readonly targetPoints?: number;
  readonly bust: boolean;
  readonly extension: boolean;
  readonly agariYame: boolean;
  /** 人数。既定: 4 */
  readonly players?: PlayerCount;
}

/** 局が終わった時点で終局するかどうかを判定する。 */
export function isGameOver(input: GameOverInput): boolean {
  const { scores, info, next } = input;
  if (input.bust && scores.some((s) => s < 0)) return true;
  const target = input.targetPoints ?? input.returnPoints;
  const someoneReached = scores.some((s) => s >= target);
  const lastIndex = input.length === "tonpuu" ? 0 : 1;
  const current = info.roundWind - EAST;
  // 北場の次は東に戻るため、4として扱う
  const upcoming = next.roundWind === EAST && info.roundWind !== EAST ? 4 : next.roundWind - EAST;
  const inExtension = current > lastIndex;

  // 延長戦では誰かが返し点に達したら終局
  if (inExtension && someoneReached) return true;

  // アガリ止め: 最終局で親が連荘し、単独トップなら終局。
  // 延長ありのときは、親が返し点に達していなければ終局の条件を満たさないので続ける
  const lastSeat = (input.players ?? 4) - 1;
  if (
    input.agariYame &&
    current === lastIndex &&
    info.dealer === lastSeat &&
    next.dealer === lastSeat
  ) {
    const dealerScore = scores[lastSeat] ?? 0;
    const top = scores.every((s, i) => i === lastSeat || s < dealerScore);
    const enough = !input.extension || dealerScore >= target;
    if (!input.abortive && top && enough) return true;
  }

  if (upcoming <= lastIndex) return false;
  if (!input.extension || someoneReached) return true;
  return upcoming > lastIndex + 1;
}
