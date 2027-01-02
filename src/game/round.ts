/**
 * 1局分の進行を管理するエンジン。
 *
 * 配牌 → ツモ → 打牌 → 鳴き/ロン/見送り → … → 和了または流局、という流れを
 * メソッド呼び出しで進める。どの行動が合法かの確認、フリテン・一発・海底などの
 * 状況の追跡、和了時の点数計算と精算までを行う。
 *
 * 誰が鳴くか・ロンするかの優先順位（ロン > ポン・カン > チー）の裁定は呼び出し側に任せる。
 * `availableCalls()` で候補を取得し、選んだ行動のメソッドを呼ぶ。
 */

import { calculateScore, type ScoreResult } from "../calculate.ts";
import type { WinContext } from "../context.ts";
import { MahjongError } from "../errors.ts";
import { checkFuriten } from "../furiten.ts";
import { type Hand, isKan, isMenzen, type Meld, makeMeld, meldKind } from "../hand.ts";
import {
  type AbortiveDrawKind,
  type RuleConfig,
  type RuleOverrides,
  resolveRules,
} from "../rules.ts";
import { basePoints } from "../score.ts";
import { getWaits, isTenpai } from "../shanten.ts";
import {
  EAST,
  isDragon,
  isWind,
  isYaochu,
  kindToString,
  NORTH,
  parseTile,
  sortTiles,
  type Tile,
  type TileKind,
  tileToString,
  type Wind,
  YAOCHU_KINDS,
} from "../tile.ts";
import { chiOptions, findTile, kuikaeKinds, removeOne, sameTile, uniqueTiles } from "./calls.ts";
import {
  type Deltas,
  nextRound,
  nextSeat,
  type PlayerCount,
  type RoundInfo,
  type RoundOutcome,
  type Seat,
  seatsOf,
  seatWindOf,
  settleExhaustiveDraw,
  settleNagashiMangan,
  settleWin,
  zeroDeltas,
} from "./settlement.ts";
import { createRandom, createTileSet, type Random, shuffle } from "./wall.ts";

export type Phase =
  /** 手番の人がツモる前。 */
  | "draw"
  /** 手番の人がツモった後（打牌・ツモ和了・暗槓・加槓・九種九牌を選ぶ）。 */
  | "discard"
  /** 打牌の後（他家がロン・ポン・チー・大明槓するか、見送る）。 */
  | "afterDiscard"
  /** 加槓の後（他家が槍槓するか、見送る）。国士無双への暗槓と、三人麻雀の北抜きの後もこのフェーズになる。 */
  | "afterKakan"
  /** 局が終わった。 */
  | "ended";

export interface DiscardInfo {
  readonly tile: Tile;
  /** 他家に鳴かれたか。 */
  called: boolean;
  /** 立直宣言牌か。 */
  readonly riichi: boolean;
  /** ツモ切りか。 */
  readonly tsumogiri: boolean;
}

export interface PlayerView {
  readonly seat: Seat;
  readonly wind: Wind;
  readonly concealed: readonly Tile[];
  readonly melds: readonly Meld[];
  readonly discards: readonly DiscardInfo[];
  readonly riichi: boolean;
  readonly doubleRiichi: boolean;
  readonly ippatsu: boolean;
  readonly score: number;
  /** 三人麻雀で抜いた北の枚数。 */
  readonly kita: number;
}

export type AbortiveReason =
  "kyuushuKyuuhai" | "suufonRenda" | "suukaikan" | "suuchaRiichi" | "sanchahou";

export interface RoundWin {
  readonly seat: Seat;
  readonly score: ScoreResult;
  /** 包の対象者。 */
  readonly pao?: Seat;
  /** 包の対象になる役満の倍数（大四喜をダブル役満とするなら2）。 */
  readonly paoYakuman?: number;
}

export type RoundResult =
  | {
      readonly type: "tsumo" | "ron";
      readonly wins: readonly RoundWin[];
      /** 放銃者（ツモなら undefined）。 */
      readonly loser?: Seat;
      readonly deltas: Deltas;
      readonly next: RoundInfo;
    }
  | {
      readonly type: "exhaustiveDraw";
      readonly tenpai: readonly boolean[];
      readonly nagashiMangan: readonly Seat[];
      readonly deltas: Deltas;
      readonly next: RoundInfo;
    }
  | {
      readonly type: "abortiveDraw";
      readonly reason: AbortiveReason;
      readonly deltas: Deltas;
      readonly next: RoundInfo;
    };

/** 局の中で起きた出来事（牌譜）。再生や表示に使う。 */
export type RoundEvent =
  | { readonly type: "deal"; readonly hands: readonly (readonly Tile[])[]; readonly dora: Tile }
  | { readonly type: "draw"; readonly seat: Seat; readonly tile: Tile; readonly rinshan: boolean }
  | {
      readonly type: "discard";
      readonly seat: Seat;
      readonly tile: Tile;
      readonly riichi: boolean;
      readonly tsumogiri: boolean;
    }
  /** 立直宣言牌が通り、立直棒が出された。 */
  | { readonly type: "riichiAccepted"; readonly seat: Seat }
  /** チー・ポン・大明槓。 */
  | { readonly type: "call"; readonly seat: Seat; readonly from: Seat; readonly meld: Meld }
  | { readonly type: "ankan" | "kakan"; readonly seat: Seat; readonly meld: Meld }
  /** 三人麻雀で北を抜いた。 */
  | { readonly type: "kita"; readonly seat: Seat; readonly tile: Tile }
  /** 新しいドラ表示牌がめくられた。 */
  | { readonly type: "dora"; readonly indicator: Tile }
  | { readonly type: "end"; readonly result: RoundResult };

/**
 * 局の中で行われた操作。JSON にそのまま保存でき、`Round.replay` で局を再現できる。
 * 牌は MPSZ 表記（赤5は "0m" など）で持つ。
 */
export type RoundAction =
  | { readonly type: "draw" }
  | { readonly type: "discard"; readonly tile: string; readonly riichi?: boolean }
  | { readonly type: "tsumo" }
  | { readonly type: "ankan" | "kakan"; readonly kind: string }
  | { readonly type: "kyuushuKyuuhai" }
  | { readonly type: "kita" }
  | { readonly type: "ron"; readonly seats: readonly Seat[] }
  | { readonly type: "pon" | "minkan"; readonly seat: Seat }
  | { readonly type: "chi"; readonly seat: Seat; readonly tiles: readonly [string, string] }
  | { readonly type: "pass" };

/** JSON に保存できる局の記録（開始時の状態と操作の列）。 */
export interface RoundRecord {
  readonly rules: RuleConfig;
  readonly roundWind: Wind;
  readonly dealer: Seat;
  readonly honba: number;
  readonly riichiSticks: number;
  readonly scores: readonly number[];
  /** 牌山（4人なら136枚、三人麻雀なら108枚。MPSZ 表記）。 */
  readonly wall: readonly string[];
  readonly actions: readonly RoundAction[];
}

export interface CallOptions {
  readonly seat: Seat;
  readonly ron: boolean;
  readonly pon: boolean;
  readonly minkan: boolean;
  /** チーに使える手牌2枚の組み合わせ。 */
  readonly chi: readonly (readonly [Tile, Tile])[];
}

export interface RoundOptions {
  readonly rules?: RuleOverrides;
  readonly roundWind?: Wind;
  readonly dealer?: Seat;
  readonly honba?: number;
  readonly riichiSticks?: number;
  /** 局開始時の持ち点。既定: 全員25000（三人麻雀は35000） */
  readonly scores?: readonly number[];
  /**
   * 牌山（4人なら136枚、三人麻雀なら108枚）。先頭から配牌・ツモに使い、末尾14枚を王牌とする。
   * 王牌は [嶺上牌4枚, ドラ表示牌, 裏ドラ表示牌, 槓ドラ表示牌, 槓裏表示牌, ...] の順に並ぶ。
   * 省略するとシャッフルした牌山を使う。
   */
  readonly wall?: readonly Tile[];
  /** 牌山をシャッフルするときの乱数。 */
  readonly random?: Random;
  /** 牌山をシャッフルするときのシード（random より優先度が低い）。 */
  readonly seed?: number;
}

interface PlayerState {
  concealed: Tile[];
  melds: Meld[];
  discards: DiscardInfo[];
  riichi: boolean;
  doubleRiichi: boolean;
  ippatsu: boolean;
  draws: number;
  /** 最後の打牌以降に見逃した牌。 */
  passed: TileKind[];
  /** 立直後に見逃した牌。 */
  passedAfterRiichi: TileKind[];
  /** 喰い替えで打牌できない牌の種類。 */
  forbidden: TileKind[];
  /** 包の対象者。 */
  pao?: Seat;
  /** 抜いた北の枚数（三人麻雀）。 */
  kita: number;
}

const DEAD_WALL_SIZE = 14;
/** 王牌の嶺上牌の枚数。これを超える補充は、山の最後から王牌へ移した牌を使う。 */
const RINSHAN_TILES = 4;
const MAX_KANS = 4;

/** 1局分の進行を管理する。 */
export class Round {
  readonly rules: RuleConfig;
  readonly roundWind: Wind;
  readonly dealer: Seat;
  readonly honba: number;
  /** 人数（4 か 3）。 */
  readonly playerCount: PlayerCount;
  private readonly seats: readonly Seat[];
  private readonly liveWallSize: number;
  private riichiSticks: number;
  private readonly startSticks: number;
  private readonly scores: number[];
  private readonly wall: readonly Tile[];
  private readonly players: PlayerState[];
  private drawIndex = 0;
  private kanCount = 0;
  /** 嶺上牌を引いた回数（槓と北抜き）。 */
  private replacementDraws = 0;
  private revealedDora = 1;
  private pendingDoraReveal = 0;
  private turn: Seat;
  private phaseValue: Phase = "draw";
  private lastDrawn: Tile | null = null;
  private rinshan = false;
  private noCalls = true;
  private discardCount = 0;
  private lastDiscard: { seat: Seat; tile: Tile } | null = null;
  private kakanTile: { seat: Seat; tile: Tile } | null = null;
  /** 槍槓の対象が加槓か暗槓（国士無双のみ）か。 */
  private chankanSource: "kakan" | "ankan" | "kita" = "kakan";
  private pendingRiichi: Seat | null = null;
  private kanOwners: Seat[] = [];
  private resultValue: RoundResult | null = null;
  private readonly log: RoundEvent[] = [];
  private readonly actionLog: RoundAction[] = [];
  private readonly initialScores: readonly number[];

  constructor(options: RoundOptions = {}) {
    this.rules = resolveRules(options.rules);
    const n = this.rules.players;
    this.playerCount = n;
    this.seats = seatsOf(n);
    const wallSize = n === 3 ? 108 : 136;
    this.liveWallSize = wallSize - DEAD_WALL_SIZE;
    this.roundWind = options.roundWind ?? EAST;
    this.dealer = options.dealer ?? 0;
    this.honba = options.honba ?? 0;
    this.riichiSticks = options.riichiSticks ?? 0;
    this.startSticks = this.riichiSticks;
    this.scores = [...(options.scores ?? new Array<number>(n).fill(n === 3 ? 35000 : 25000))];
    this.initialScores = [...this.scores];
    if (this.scores.length !== n) throw new MahjongError(`持ち点は${n}人分必要です`);
    if (this.dealer >= n) throw new MahjongError("親の席が人数を超えています");
    if (options.wall) {
      if (options.wall.length !== wallSize) throw new MahjongError(`牌山は${wallSize}枚必要です`);
      this.wall = [...options.wall];
    } else {
      const random = options.random ?? createRandom(options.seed ?? Date.now());
      this.wall = shuffle(createTileSet(this.rules), random);
    }
    this.players = this.seats.map(() => ({
      concealed: [],
      melds: [],
      discards: [],
      riichi: false,
      doubleRiichi: false,
      ippatsu: false,
      draws: 0,
      passed: [],
      passedAfterRiichi: [],
      forbidden: [],
      kita: 0,
    }));
    // 配牌: 親から順に13枚ずつ
    for (let i = 0; i < n; i++) {
      const seat = ((this.dealer + i) % n) as Seat;
      const p = this.player(seat);
      p.concealed = sortTiles(this.wall.slice(this.drawIndex, this.drawIndex + 13));
      this.drawIndex += 13;
    }
    this.turn = this.dealer;
    this.log.push({
      type: "deal",
      hands: this.seats.map((s) => [...this.player(s).concealed]),
      dora: this.doraIndicators[0] as Tile,
    });
  }

  /** これまでに行われた操作。 */
  get actions(): readonly RoundAction[] {
    return this.actionLog;
  }

  /** 開始時の状態と操作の列を、JSON に保存できる形で返す。 */
  toRecord(): RoundRecord {
    return {
      rules: this.rules,
      roundWind: this.roundWind,
      dealer: this.dealer,
      honba: this.honba,
      riichiSticks: this.startSticks,
      scores: this.initialScores,
      wall: this.wall.map(tileToString),
      actions: [...this.actionLog],
    };
  }

  /** 記録から局を再現する。操作の列の最後まで進めた状態の Round を返す。 */
  static replay(record: RoundRecord): Round {
    const round = new Round({
      rules: record.rules,
      roundWind: record.roundWind,
      dealer: record.dealer,
      honba: record.honba,
      riichiSticks: record.riichiSticks,
      scores: record.scores,
      wall: record.wall.map((t) => parseTile(t)),
    });
    for (const a of record.actions) round.apply(a);
    return round;
  }

  /** 操作を1つ適用する。 */
  apply(action: RoundAction): void {
    switch (action.type) {
      case "draw":
        this.draw();
        return;
      case "discard":
        this.discard(action.tile, { riichi: action.riichi === true });
        return;
      case "tsumo":
        this.tsumo();
        return;
      case "ankan":
        this.ankan(action.kind);
        return;
      case "kakan":
        this.kakan(action.kind);
        return;
      case "kyuushuKyuuhai":
        this.kyuushuKyuuhai();
        return;
      case "kita":
        this.kita();
        return;
      case "ron":
        this.ron(action.seats);
        return;
      case "pon":
        this.pon(action.seat);
        return;
      case "minkan":
        this.minkan(action.seat);
        return;
      case "chi":
        this.chi(action.seat, action.tiles);
        return;
      case "pass":
        this.pass();
        return;
    }
  }

  private act<T>(action: RoundAction, run: () => T): T {
    const result = run();
    this.actionLog.push(action);
    return result;
  }

  /** これまでに起きた出来事（牌譜）。 */
  get events(): readonly RoundEvent[] {
    return this.log;
  }

  // ---------------------------------------------------------------- 状態の参照

  get phase(): Phase {
    return this.phaseValue;
  }

  /** 現在の手番。 */
  get currentSeat(): Seat {
    return this.turn;
  }

  /** 局の結果（終わっていなければ null）。 */
  get result(): RoundResult | null {
    return this.resultValue;
  }

  /** 山に残っているツモ可能な枚数。 */
  get remainingTiles(): number {
    return this.liveWallSize - this.replacementDraws - this.drawIndex;
  }

  /** 供託の立直棒の本数。 */
  get sticks(): number {
    return this.riichiSticks;
  }

  /** 現在の持ち点。 */
  get currentScores(): readonly number[] {
    return [...this.scores];
  }

  /** めくられているドラ表示牌。 */
  get doraIndicators(): readonly Tile[] {
    return this.indicators(4, this.revealedDora);
  }

  /** 最後にツモった牌（手番の人がツモった後のみ）。 */
  get drawnTile(): Tile | null {
    return this.phaseValue === "discard" ? this.lastDrawn : null;
  }

  /** 直前の打牌。 */
  get lastDiscarded(): { readonly seat: Seat; readonly tile: Tile } | null {
    return this.lastDiscard;
  }

  /** 各プレイヤーの状態。 */
  playerView(seat: Seat): PlayerView {
    const p = this.player(seat);
    return {
      seat,
      wind: seatWindOf(seat, this.dealer, this.playerCount),
      concealed: [...p.concealed],
      melds: [...p.melds],
      discards: p.discards.map((d) => ({ ...d })),
      riichi: p.riichi,
      doubleRiichi: p.doubleRiichi,
      ippatsu: p.ippatsu,
      score: this.scores[seat] as number,
      kita: p.kita,
    };
  }

  handOf(seat: Seat): Hand {
    const p = this.player(seat);
    return { concealed: [...p.concealed], melds: [...p.melds] };
  }

  /** 局の情報（場風・親・本場・供託）。 */
  get info(): RoundInfo {
    return {
      roundWind: this.roundWind,
      dealer: this.dealer,
      honba: this.honba,
      riichiSticks: this.riichiSticks,
    };
  }

  // ---------------------------------------------------------------- 手番の行動

  /** 手番の人がツモる。山がなければ流局にして null を返す。 */
  draw(): Tile | null {
    return this.act({ type: "draw" }, () => this.drawImpl());
  }

  private drawImpl(): Tile | null {
    this.expectPhase("draw");
    if (this.remainingTiles <= 0) {
      this.finishExhaustiveDraw();
      return null;
    }
    const t = this.wall[this.drawIndex] as Tile;
    this.drawIndex++;
    this.receiveDraw(t, false);
    return t;
  }

  /**
   * 打牌する。
   * @param t 捨てる牌（`"5m"` のような表記でもよい）
   * @param options.riichi 立直を宣言するか
   */
  discard(t: Tile | string, options: { riichi?: boolean } = {}): void {
    const chosen = this.discardImpl(t, options);
    this.actionLog.push({
      type: "discard",
      tile: tileToString(chosen),
      ...(options.riichi ? { riichi: true } : {}),
    });
  }

  private discardImpl(t: Tile | string, options: { riichi?: boolean }): Tile {
    this.expectPhase("discard");
    const p = this.player(this.turn);
    const target = typeof t === "string" ? parseTile(t) : t;
    const index = findTile(p.concealed, target);
    if (index < 0) throw new MahjongError(`手牌に ${tileToString(target)} がありません`);
    const chosen = p.concealed[index] as Tile;
    if (p.riichi && !sameTile(chosen, this.lastDrawn)) {
      throw new MahjongError("立直後はツモ切りしかできません");
    }
    if (p.forbidden.includes(chosen.kind) && this.hasNonForbiddenDiscard(p)) {
      throw new MahjongError(`喰い替えになるため ${tileToString(chosen)} は切れません`);
    }
    if (options.riichi) this.assertCanRiichi(this.turn, index);

    p.concealed.splice(index, 1);
    p.concealed = sortTiles(p.concealed);
    p.forbidden = [];
    p.passed = [];
    // 自分の打牌で一発は消える（立直宣言牌を除く）
    if (p.ippatsu && !options.riichi) p.ippatsu = false;
    const tsumogiri = sameTile(chosen, this.lastDrawn);
    p.discards.push({ tile: chosen, called: false, riichi: options.riichi === true, tsumogiri });
    this.log.push({
      type: "discard",
      seat: this.turn,
      tile: chosen,
      riichi: options.riichi === true,
      tsumogiri,
    });
    if (options.riichi) {
      this.pendingRiichi = this.turn;
      p.riichi = true;
      p.doubleRiichi = this.noCalls && p.draws === 1;
      p.ippatsu = this.rules.ippatsu;
    }
    this.discardCount++;
    this.rinshan = false;
    this.lastDiscard = { seat: this.turn, tile: chosen };
    if (this.pendingDoraReveal > 0) {
      for (let i = 0; i < this.pendingDoraReveal; i++) this.revealDora();
      this.pendingDoraReveal = 0;
    }
    this.phaseValue = "afterDiscard";
    return chosen;
  }

  /** 手番の人がツモ和了する。和了できなければ例外を投げる。 */
  tsumo(): RoundResult {
    return this.act({ type: "tsumo" }, () => this.tsumoImpl());
  }

  private tsumoImpl(): RoundResult {
    this.expectPhase("discard");
    if (this.lastDrawn === null) throw new MahjongError("鳴いた直後はツモ和了できません");
    const seat = this.turn;
    const score = this.evaluate(seat, this.lastDrawn, true);
    if (!score.ok) throw new MahjongError(`ツモ和了できません: ${score.message}`);
    return this.finishWin([{ seat, score, ...this.paoOf(seat, score) }], undefined);
  }

  /** 手番の人がツモ和了できるか。 */
  canTsumo(): boolean {
    if (this.phaseValue !== "discard" || this.lastDrawn === null) return false;
    return this.evaluate(this.turn, this.lastDrawn, true).ok;
  }

  /** 暗槓する。 */
  ankan(kind: TileKind | string): void {
    const k = typeof kind === "string" ? parseTile(kind).kind : kind;
    this.act({ type: "ankan", kind: kindToString(k) }, () => this.ankanImpl(k));
  }

  private ankanImpl(kind: TileKind | string): void {
    this.expectPhase("discard");
    const k = typeof kind === "string" ? parseTile(kind).kind : kind;
    if (!this.canAnkan(k)) throw new MahjongError("暗槓できません");
    const seat = this.turn;
    const p = this.player(seat);
    const tiles = p.concealed.filter((t) => t.kind === k);
    p.concealed = p.concealed.filter((t) => t.kind !== k);
    const meld = makeMeld("ankan", tiles);
    p.melds.push(meld);
    this.log.push({ type: "ankan", seat, meld });
    const shown = tiles[0] as Tile;
    if (this.rules.kokushiAnkanChankan) {
      this.kakanTile = { seat, tile: shown };
      this.chankanSource = "ankan";
      this.phaseValue = "afterKakan";
      if (this.seats.some((s) => s !== seat && this.canChankan(s))) return;
      this.kakanTile = null;
      this.phaseValue = "discard";
    }
    this.completeAnkan();
  }

  /** 槍槓されなかった暗槓を成立させる。 */
  private completeAnkan(): void {
    this.breakFirstTurnAndIppatsu();
    this.kanOwners.push(this.turn);
    // 暗槓は即座に槓ドラをめくる
    if (this.rules.kanDora) this.revealDora();
    this.drawRinshan();
  }

  /** 暗槓できるか（立直中は待ちが変わらない場合のみ）。 */
  canAnkan(kind: TileKind): boolean {
    // 鳴いた直後（ツモ牌がない）は槓できない
    if (this.phaseValue !== "discard" || this.lastDrawn === null) return false;
    if (this.kanCount >= MAX_KANS || this.remainingTiles <= 0) return false;
    const p = this.player(this.turn);
    if (p.concealed.filter((t) => t.kind === kind).length !== 4) return false;
    if (!p.riichi) return true;
    // 立直中: ツモ牌での暗槓で、待ちが変わらないこと
    if (this.lastDrawn?.kind !== kind) return false;
    const before = getWaits({
      concealed: removeOne(p.concealed, this.lastDrawn),
      melds: p.melds,
    });
    const tiles = p.concealed.filter((t) => t.kind === kind);
    const after = getWaits({
      concealed: p.concealed.filter((t) => t.kind !== kind),
      melds: [...p.melds, makeMeld("ankan", tiles)],
    });
    return before.length > 0 && before.join(",") === after.join(",");
  }

  /** 加槓できるか。 */
  canKakan(kind: TileKind): boolean {
    // 鳴いた直後（ツモ牌がない）は槓できない
    if (this.phaseValue !== "discard" || this.lastDrawn === null) return false;
    if (this.kanCount >= MAX_KANS || this.remainingTiles <= 0) return false;
    const p = this.player(this.turn);
    if (p.riichi) return false;
    return (
      p.melds.some((m) => m.type === "pon" && meldKind(m) === kind) &&
      p.concealed.some((t) => t.kind === kind)
    );
  }

  /** 手番の人が今切れる牌（立直中はツモ牌だけ、喰い替えになる牌は除く）。 */
  legalDiscards(): Tile[] {
    if (this.phaseValue !== "discard") return [];
    const p = this.player(this.turn);
    if (p.riichi) return this.lastDrawn ? [this.lastDrawn] : [];
    const unique = uniqueTiles(p.concealed);
    if (!this.hasNonForbiddenDiscard(p)) return unique;
    return unique.filter((t) => !p.forbidden.includes(t.kind));
  }

  /** 立直を宣言して切れる牌（立直できなければ空配列）。 */
  riichiDiscards(): Tile[] {
    if (this.phaseValue !== "discard") return [];
    const seat = this.turn;
    const p = this.player(seat);
    return uniqueTiles(p.concealed).filter((t) => {
      try {
        this.assertCanRiichi(seat, findTile(p.concealed, t));
        return true;
      } catch {
        return false;
      }
    });
  }

  /** 加槓する。他家は槍槓できる（`afterKakan` フェーズになる）。 */
  kakan(kind: TileKind | string): void {
    const k = typeof kind === "string" ? parseTile(kind).kind : kind;
    this.act({ type: "kakan", kind: kindToString(k) }, () => this.kakanImpl(k));
  }

  private kakanImpl(kind: TileKind | string): void {
    this.expectPhase("discard");
    const k = typeof kind === "string" ? parseTile(kind).kind : kind;
    const seat = this.turn;
    const p = this.player(seat);
    if (!this.canKakan(k)) throw new MahjongError("加槓できません");
    const meldIndex = p.melds.findIndex((m) => m.type === "pon" && meldKind(m) === k);
    const tileIndex = p.concealed.findIndex((t) => t.kind === k);
    const added = p.concealed[tileIndex] as Tile;
    p.concealed.splice(tileIndex, 1);
    const pon = p.melds[meldIndex] as Meld;
    const meld = makeMeld("kakan", [...pon.tiles, added]);
    p.melds[meldIndex] = meld;
    this.log.push({ type: "kakan", seat, meld });
    // 一発・第一巡の扱いは槍槓されずに槓が成立してから変える（槍槓に一発がつくため）
    this.kakanTile = { seat, tile: added };
    this.chankanSource = "kakan";
    this.phaseValue = "afterKakan";
  }

  /** 九種九牌で流局にする（第一ツモで幺九牌が9種以上）。 */
  kyuushuKyuuhai(): RoundResult {
    return this.act({ type: "kyuushuKyuuhai" }, () => this.kyuushuKyuuhaiImpl());
  }

  private kyuushuKyuuhaiImpl(): RoundResult {
    this.expectPhase("discard");
    if (!this.canKyuushuKyuuhai()) throw new MahjongError("九種九牌の条件を満たしていません");
    return this.finishAbortiveDraw("kyuushuKyuuhai");
  }

  canKyuushuKyuuhai(): boolean {
    if (!this.abortiveEnabled("kyuushuKyuuhai") || this.phaseValue !== "discard") return false;
    const p = this.player(this.turn);
    if (!this.noCalls || p.draws !== 1) return false;
    const kinds = new Set(p.concealed.filter((t) => isYaochu(t.kind)).map((t) => t.kind));
    return kinds.size >= 9;
  }

  /**
   * 三人麻雀で北を抜く（抜きドラ）。北を手牌から外して脇に置き、嶺上牌を引く。
   * 槓と同じく第一巡と一発を消す。立直中はツモった北だけを抜ける。
   */
  kita(): void {
    this.act({ type: "kita" }, () => this.kitaImpl());
  }

  private kitaImpl(): void {
    this.expectPhase("discard");
    if (!this.canKita()) throw new MahjongError("北を抜けません");
    const seat = this.turn;
    const p = this.player(seat);
    const index = p.riichi
      ? findTile(p.concealed, this.lastDrawn as Tile)
      : p.concealed.findIndex((t) => t.kind === NORTH);
    const t = p.concealed[index] as Tile;
    p.concealed.splice(index, 1);
    p.kita++;
    this.log.push({ type: "kita", seat, tile: t });
    // 抜いた北にロンできる人がいれば、槍槓と同じように他家の判断を待つ（槍槓の役はつかない）
    if (this.rules.kitaRon) {
      this.kakanTile = { seat, tile: t };
      this.chankanSource = "kita";
      this.phaseValue = "afterKakan";
      if (this.seats.some((s) => s !== seat && this.canChankan(s))) return;
      this.kakanTile = null;
      this.phaseValue = "discard";
    }
    this.completeKita();
  }

  /** ロンされなかった北抜きを成立させる（槓と同じく第一巡と一発を消し、嶺上牌を引く）。 */
  private completeKita(): void {
    this.breakFirstTurnAndIppatsu();
    this.drawRinshan(false);
  }

  /** 北を抜けるか（三人麻雀で、ツモ後に北を持っていて、山が残っているとき）。 */
  canKita(): boolean {
    if (this.playerCount !== 3 || this.phaseValue !== "discard" || this.lastDrawn === null) {
      return false;
    }
    if (this.remainingTiles <= 0) return false;
    const p = this.player(this.turn);
    if (p.riichi) return this.lastDrawn.kind === NORTH;
    return p.concealed.some((t) => t.kind === NORTH);
  }

  // ---------------------------------------------------------------- 他家の行動

  /** 打牌（または加槓）に対して各プレイヤーができる行動。 */
  availableCalls(): CallOptions[] {
    if (this.phaseValue === "afterKakan" && this.kakanTile) {
      const { seat: from } = this.kakanTile;
      return this.seats
        .filter((s) => s !== from)
        .map((s) => ({
          seat: s,
          ron: this.canChankan(s),
          pon: false,
          minkan: false,
          chi: [],
        }));
    }
    if (this.phaseValue !== "afterDiscard" || !this.lastDiscard) return [];
    const { seat: from, tile: t } = this.lastDiscard;
    const last = this.remainingTiles <= 0;
    return this.seats
      .filter((s) => s !== from)
      .map((s) => {
        const p = this.player(s);
        const same = p.concealed.filter((x) => x.kind === t.kind).length;
        const canMeld = !last && !p.riichi;
        return {
          seat: s,
          ron: this.canRon(s, t, false),
          pon: canMeld && same >= 2,
          minkan: canMeld && same >= 3 && this.kanCount < MAX_KANS,
          // 三人麻雀ではチーできない
          chi:
            canMeld && this.playerCount === 4 && s === nextSeat(from)
              ? chiOptions(p.concealed, t)
              : [],
        };
      });
  }

  /** ロンする（複数人を同時に指定できる）。 */
  ron(seats: Seat | readonly Seat[]): RoundResult {
    const list = (Array.isArray(seats) ? [...seats] : [seats]) as Seat[];
    return this.act({ type: "ron", seats: list }, () => this.ronImpl(list));
  }

  private ronImpl(seats: Seat | readonly Seat[]): RoundResult {
    const list = (Array.isArray(seats) ? seats : [seats]) as Seat[];
    const robbing = this.phaseValue === "afterKakan";
    if (!robbing) this.expectPhase("afterDiscard");
    // 抜いた北へのロンには槍槓の役がつかない
    const chankan = robbing && this.chankanSource !== "kita";
    const source = robbing ? this.kakanTile : this.lastDiscard;
    if (!source || list.length === 0) throw new MahjongError("ロンできる牌がありません");
    if (new Set(list).size !== list.length || list.includes(source.seat)) {
      throw new MahjongError("ロンする人の指定が不正です");
    }
    const canWin = (seat: Seat) =>
      robbing ? this.canChankan(seat) : this.canRon(seat, source.tile, false);
    const invalid = list.find((seat) => !canWin(seat));
    if (invalid !== undefined) throw new MahjongError(`席${invalid}はロンできません`);
    const sanchahouDraw =
      this.rules.sanchahouIsDraw &&
      this.rules.allowMultipleRon &&
      this.abortiveEnabled("sanchahou");
    if (list.length === 3 && sanchahouDraw) {
      return this.finishAbortiveDraw("sanchahou");
    }

    // 頭ハネ: 放銃者の下家に近い順に並べ、ダブロンなしなら先頭だけ
    const ordered = [...list].sort(
      (a, b) =>
        ((a - source.seat + this.playerCount) % this.playerCount) -
        ((b - source.seat + this.playerCount) % this.playerCount),
    );
    const winners = this.rules.allowMultipleRon ? ordered : ordered.slice(0, 1);
    const wins: RoundWin[] = winners.map((seat) => {
      const score = this.evaluate(seat, source.tile, false, chankan);
      if (!score.ok) throw new MahjongError(score.message);
      return { seat, score, ...this.paoOf(seat, score) };
    });
    // 立直宣言牌でのロンは立直不成立（供託しない）
    this.pendingRiichi = null;
    return this.finishWin(wins, source.seat);
  }

  /** ポンする。 */
  pon(seat: Seat): void {
    this.act({ type: "pon", seat }, () => this.ponImpl(seat));
  }

  private ponImpl(seat: Seat): void {
    const { from, tile: t } = this.takeDiscardFor(seat, "pon");
    const p = this.player(seat);
    const used = takeTiles(p, t.kind, 2);
    this.pushCall(seat, from, makeMeld("pon", [...used, t]));
    this.afterMeldCall(seat, from, t);
    p.forbidden = this.rules.kuikaeForbidden ? [t.kind] : [];
    this.phaseValue = "discard";
    this.lastDrawn = null;
  }

  /** チーする。`tiles` は手牌から出す2枚（省略時は最初の候補）。 */
  chi(seat: Seat, tiles?: readonly [Tile | string, Tile | string]): void {
    const pair = this.chiImpl(seat, tiles);
    this.actionLog.push({
      type: "chi",
      seat,
      tiles: [tileToString(pair[0]), tileToString(pair[1])],
    });
  }

  private chiImpl(
    seat: Seat,
    tiles?: readonly [Tile | string, Tile | string],
  ): readonly [Tile, Tile] {
    this.expectPhase("afterDiscard");
    const p = this.player(seat);
    const discarded = (this.lastDiscard as { tile: Tile }).tile;
    // 組み合わせを先に確かめてから状態を変える（不正な指定で局の状態を壊さないため）
    const options = chiOptions(p.concealed, discarded);
    let pair: readonly [Tile, Tile] | undefined;
    if (tiles) {
      const want = tiles.map((x) => (typeof x === "string" ? parseTile(x) : x));
      pair = options.find(
        (o) =>
          (sameTile(o[0], want[0] ?? null) && sameTile(o[1], want[1] ?? null)) ||
          (sameTile(o[0], want[1] ?? null) && sameTile(o[1], want[0] ?? null)),
      );
    } else {
      pair = options[0];
    }
    if (!pair) throw new MahjongError("その組み合わせではチーできません");
    const { from, tile: t } = this.takeDiscardFor(seat, "chi");
    for (const x of pair) p.concealed.splice(findTile(p.concealed, x), 1);
    this.pushCall(seat, from, makeMeld("chi", [pair[0], pair[1], t]));
    this.afterMeldCall(seat, from, t);
    p.forbidden = this.rules.kuikaeForbidden ? kuikaeKinds(t.kind, pair) : [];
    this.phaseValue = "discard";
    this.lastDrawn = null;
    return pair;
  }

  /** 大明槓する。 */
  minkan(seat: Seat): void {
    this.act({ type: "minkan", seat }, () => this.minkanImpl(seat));
  }

  private minkanImpl(seat: Seat): void {
    if (this.kanCount >= MAX_KANS) throw new MahjongError("これ以上槓できません");
    const { from, tile: t } = this.takeDiscardFor(seat, "minkan");
    const p = this.player(seat);
    const used = takeTiles(p, t.kind, 3);
    this.pushCall(seat, from, makeMeld("minkan", [...used, t]));
    this.afterMeldCall(seat, from, t);
    this.kanOwners.push(seat);
    this.turn = seat;
    // 大明槓は打牌後に槓ドラをめくる
    if (this.rules.kanDora) this.pendingDoraReveal++;
    this.drawRinshan();
  }

  /** 誰も鳴かず・ロンせず、次へ進む。 */
  pass(): void {
    this.act({ type: "pass" }, () => this.passImpl());
  }

  private passImpl(): void {
    if (this.phaseValue === "afterKakan" && this.kakanTile) {
      // 槍槓の見逃しもフリテンになる
      this.recordPassed(this.kakanTile.seat, this.kakanTile.tile);
      this.kakanTile = null;
      this.phaseValue = "discard";
      if (this.chankanSource === "ankan") {
        this.completeAnkan();
        return;
      }
      if (this.chankanSource === "kita") {
        this.completeKita();
        return;
      }
      this.breakFirstTurnAndIppatsu();
      this.kanOwners.push(this.turn);
      // 加槓は打牌後に槓ドラをめくる
      if (this.rules.kanDora) this.pendingDoraReveal++;
      this.drawRinshan();
      return;
    }
    this.expectPhase("afterDiscard");
    const { seat: from, tile: t } = this.lastDiscard as { seat: Seat; tile: Tile };
    this.recordPassed(from, t);
    this.confirmRiichi();
    if (this.checkAbortiveAfterDiscard()) return;
    if (this.remainingTiles <= 0) {
      this.finishExhaustiveDraw();
      return;
    }
    this.turn = nextSeat(from, this.playerCount);
    this.phaseValue = "draw";
  }

  // ---------------------------------------------------------------- 内部処理

  private player(seat: Seat): PlayerState {
    return this.players[seat] as PlayerState;
  }

  private indicators(offset: number, count: number): Tile[] {
    const dead = this.wall.slice(this.liveWallSize);
    const result: Tile[] = [];
    for (let i = 0; i < count; i++) result.push(dead[offset + i * 2] as Tile);
    return result;
  }

  private expectPhase(phase: Phase): void {
    if (this.phaseValue !== phase) {
      throw new MahjongError(`今は ${phase} の場面ではありません（現在: ${this.phaseValue}）`);
    }
  }

  private pushCall(seat: Seat, from: Seat, meld: Meld): void {
    this.player(seat).melds.push(meld);
    this.log.push({ type: "call", seat, from, meld });
  }

  private revealDora(): void {
    this.revealedDora++;
    const indicator = this.doraIndicators[this.revealedDora - 1];
    if (indicator) this.log.push({ type: "dora", indicator });
  }

  private receiveDraw(t: Tile, rinshan: boolean): void {
    this.log.push({ type: "draw", seat: this.turn, tile: t, rinshan });
    const p = this.player(this.turn);
    p.concealed = sortTiles([...p.concealed, t]);
    p.draws++;
    this.lastDrawn = t;
    this.rinshan = rinshan;
    this.phaseValue = "discard";
  }

  private drawRinshan(kan = true): void {
    const r = this.replacementDraws;
    // 嶺上牌4枚を使い切ったら、王牌へ移した山の最後の牌から補充する
    const t = (
      r < RINSHAN_TILES
        ? this.wall[this.liveWallSize + r]
        : this.wall[this.liveWallSize - 1 - (r - RINSHAN_TILES)]
    ) as Tile;
    this.replacementDraws++;
    if (kan) this.kanCount++;
    this.receiveDraw(t, true);
  }

  private breakFirstTurnAndIppatsu(): void {
    this.noCalls = false;
    for (const p of this.players) p.ippatsu = false;
  }

  private confirmRiichi(): void {
    if (this.pendingRiichi === null) return;
    const seat = this.pendingRiichi;
    this.scores[seat] = (this.scores[seat] as number) - 1000;
    this.riichiSticks++;
    this.pendingRiichi = null;
    this.log.push({ type: "riichiAccepted", seat });
  }

  private takeDiscardFor(seat: Seat, action: "pon" | "chi" | "minkan"): { from: Seat; tile: Tile } {
    this.expectPhase("afterDiscard");
    const call = this.availableCalls().find((c) => c.seat === seat);
    const ok =
      call &&
      (action === "pon" ? call.pon : action === "minkan" ? call.minkan : call.chi.length > 0);
    if (!ok) throw new MahjongError(`席${seat}は${action}できません`);
    const { seat: from, tile } = this.lastDiscard as { seat: Seat; tile: Tile };
    // 鳴かれた打牌の扱い: 立直宣言牌が鳴かれても立直は成立する
    this.recordPassed(from, tile, seat);
    this.confirmRiichi();
    const discards = this.player(from).discards;
    const last = discards[discards.length - 1];
    if (last) last.called = true;
    return { from, tile };
  }

  private afterMeldCall(seat: Seat, from: Seat, t: Tile): void {
    this.breakFirstTurnAndIppatsu();
    this.turn = seat;
    if (this.rules.pao) this.updatePao(seat, from, t);
  }

  private updatePao(seat: Seat, from: Seat, t: Tile): void {
    const p = this.player(seat);
    const exposed = p.melds.filter((m) => m.type !== "chi").map(meldKind);
    if (isDragon(t.kind) && exposed.filter(isDragon).length === 3) p.pao = from;
    if (isWind(t.kind) && exposed.filter(isWind).length === 4) p.pao = from;
    if (this.rules.paoSuukantsu && p.melds.filter(isKan).length === 4) p.pao = from;
  }

  private paoOf(seat: Seat, score: ScoreResult): { pao?: Seat; paoYakuman?: number } {
    const pao = this.player(seat).pao;
    if (pao === undefined) return {};
    const paoYakuman = score.yaku
      .filter(
        (y) =>
          y.id === "daisangen" ||
          y.id === "daisuushii" ||
          (y.id === "suukantsu" && this.rules.paoSuukantsu),
      )
      .reduce((sum, y) => sum + y.yakuman, 0);
    return paoYakuman > 0 ? { pao, paoYakuman } : {};
  }

  /** 見逃した和了牌を記録する（同巡内フリテン・立直後フリテン）。 */
  private recordPassed(from: Seat, t: Tile, caller?: Seat): void {
    for (const s of this.seats) {
      if (s === from || s === caller) continue;
      const p = this.player(s);
      const waits = getWaits({ concealed: p.concealed, melds: p.melds });
      if (!waits.includes(t.kind)) continue;
      p.passed.push(t.kind);
      if (p.riichi) p.passedAfterRiichi.push(t.kind);
    }
  }

  /** 加槓（国士無双に限り暗槓、三人麻雀では抜いた北）に対してロンできるか。 */
  private canChankan(seat: Seat): boolean {
    if (!this.kakanTile) return false;
    const t = this.kakanTile.tile;
    if (this.chankanSource === "kita") return this.canRon(seat, t, false);
    if (!this.canRon(seat, t, true)) return false;
    if (this.chankanSource === "kakan") return true;
    const score = this.evaluate(seat, t, false, true);
    return score.ok && score.form.form === "kokushi";
  }

  private canRon(seat: Seat, t: Tile, chankan: boolean): boolean {
    const p = this.player(seat);
    const hand = { concealed: p.concealed, melds: p.melds };
    const furiten = checkFuriten({
      hand,
      discards: p.discards.map((d) => d.tile),
      passedSinceLastDiscard: p.passed,
      passedAfterRiichi: p.passedAfterRiichi,
    });
    if (furiten.furiten || !furiten.waits.includes(t.kind)) return false;
    return this.evaluate(seat, t, false, chankan).ok;
  }

  private evaluate(seat: Seat, winTile: Tile, tsumo: boolean, chankan = false) {
    const p = this.player(seat);
    const hand: Hand = tsumo
      ? { concealed: p.concealed, melds: p.melds }
      : { concealed: [...p.concealed, winTile], melds: p.melds };
    const ctx: WinContext = {
      winTile,
      tsumo,
      seatWind: seatWindOf(seat, this.dealer, this.playerCount),
      roundWind: this.roundWind,
      riichi: p.riichi && !p.doubleRiichi,
      doubleRiichi: p.doubleRiichi,
      ippatsu: p.ippatsu,
      lastTile: this.remainingTiles <= 0 && !this.rinshan && !chankan,
      rinshan: tsumo && this.rinshan,
      chankan,
      // 槓が宣言された時点で第一巡ではなくなる（槍槓は第一巡の和了にならない）
      firstTurn: this.noCalls && !chankan && (tsumo ? p.draws === 1 : p.draws === 0),
      doraIndicators: this.doraIndicators,
      uraDoraIndicators: this.indicators(5, this.revealedDora),
      honba: this.honba,
      riichiSticks: this.riichiSticks,
      ...(p.kita > 0 ? { kita: p.kita } : {}),
    };
    return calculateScore(hand, ctx, this.rules);
  }

  private assertCanRiichi(seat: Seat, discardIndex: number): void {
    const p = this.player(seat);
    if (p.riichi) throw new MahjongError("すでに立直しています");
    if (!isMenzen({ concealed: p.concealed, melds: p.melds })) {
      throw new MahjongError("副露していると立直できません");
    }
    if ((this.scores[seat] as number) < this.rules.riichiMinPoints) {
      throw new MahjongError("持ち点が足りないため立直できません");
    }
    if (this.remainingTiles < this.rules.riichiMinRemainingTiles) {
      throw new MahjongError("山の残りが少ないため立直できません");
    }
    const rest = p.concealed.filter((_, i) => i !== discardIndex);
    if (!isTenpai({ concealed: rest, melds: p.melds })) {
      throw new MahjongError("聴牌していないため立直できません");
    }
  }

  private hasNonForbiddenDiscard(p: PlayerState): boolean {
    return p.concealed.some((t) => !p.forbidden.includes(t.kind));
  }

  private checkAbortiveAfterDiscard(): boolean {
    // 四風連打: 第一巡の4枚がすべて同じ風牌（4人麻雀だけ）
    const four = this.playerCount === 4;
    if (four && this.abortiveEnabled("suufonRenda") && this.noCalls && this.discardCount === 4) {
      const firsts = this.seats.map((s) => this.player(s).discards[0]?.tile.kind);
      const k = firsts[0];
      if (k !== undefined && isWind(k) && firsts.every((x) => x === k)) {
        this.finishAbortiveDraw("suufonRenda");
        return true;
      }
    }
    // 四家立直（4人麻雀だけ）
    if (four && this.abortiveEnabled("suuchaRiichi") && this.players.every((p) => p.riichi)) {
      this.finishAbortiveDraw("suuchaRiichi");
      return true;
    }
    // 四槓散了: 4つ目の槓が2人以上によるもの
    if (
      this.abortiveEnabled("suukaikan") &&
      this.kanCount === MAX_KANS &&
      new Set(this.kanOwners).size > 1
    ) {
      this.finishAbortiveDraw("suukaikan");
      return true;
    }
    return false;
  }

  private abortiveEnabled(kind: AbortiveDrawKind): boolean {
    return this.rules.abortiveDraws && !this.rules.disabledAbortiveDraws.includes(kind);
  }

  private applyDeltas(deltas: Deltas): void {
    for (const s of this.seats) this.scores[s] = (this.scores[s] as number) + (deltas[s] ?? 0);
  }

  private finish(result: RoundResult): RoundResult {
    this.resultValue = result;
    this.log.push({ type: "end", result });
    this.phaseValue = "ended";
    return result;
  }

  private finishWin(wins: RoundWin[], loser: Seat | undefined): RoundResult {
    const deltas = settleWin({
      wins: wins.map((w) => ({
        winner: w.seat,
        base: basePoints(w.score.han, w.score.fu, w.score.yakuman, this.rules).base,
        ...(w.pao !== undefined
          ? this.rules.paoScope === "all"
            ? { pao: w.pao }
            : { pao: w.pao, paoBase: 8000 * (w.paoYakuman ?? 1) }
          : {}),
      })),
      ...(loser !== undefined ? { loser } : {}),
      dealer: this.dealer,
      honba: this.honba,
      riichiSticks: this.riichiSticks,
      rules: this.rules,
    });
    this.applyDeltas(deltas);
    this.riichiSticks = 0;
    const outcome: RoundOutcome = { type: "win", winners: wins.map((w) => w.seat) };
    return this.finish({
      type: loser === undefined ? "tsumo" : "ron",
      wins,
      ...(loser !== undefined ? { loser } : {}),
      deltas,
      next: stripRepeat(nextRound(this.info, outcome, 0, this.playerCount)),
    });
  }

  private finishExhaustiveDraw(): void {
    const tenpai = this.seats.map((s) => isTenpai(this.handOf(s)));
    const nagashi = this.rules.nagashiMangan
      ? this.seats.filter((s) => {
          const ds = this.player(s).discards;
          return ds.length > 0 && ds.every((d) => !d.called && YAOCHU_KINDS.includes(d.tile.kind));
        })
      : [];
    const deltas = zeroDeltas(this.playerCount);
    const add = (d: Deltas) => {
      for (const s of this.seats) deltas[s] = (deltas[s] ?? 0) + (d[s] ?? 0);
    };
    if (nagashi.length > 0) add(settleNagashiMangan(nagashi, this.dealer, this.rules, this.honba));
    if (nagashi.length === 0 || this.rules.nagashiManganWithNotenPenalty) {
      add(settleExhaustiveDraw(tenpai, this.rules));
    }
    this.applyDeltas(deltas);
    const outcome: RoundOutcome = {
      type: "exhaustiveDraw",
      dealerTenpai: tenpai[this.dealer] === true,
    };
    this.finish({
      type: "exhaustiveDraw",
      tenpai,
      nagashiMangan: nagashi,
      deltas,
      next: stripRepeat(nextRound(this.info, outcome, this.riichiSticks, this.playerCount)),
    });
  }

  private finishAbortiveDraw(reason: AbortiveReason): RoundResult {
    const deltas = zeroDeltas(this.playerCount);
    return this.finish({
      type: "abortiveDraw",
      reason,
      deltas,
      next: stripRepeat(
        nextRound(this.info, { type: "abortiveDraw" }, this.riichiSticks, this.playerCount),
      ),
    });
  }
}

function stripRepeat(info: RoundInfo & { dealerRepeats: boolean }): RoundInfo {
  const { dealerRepeats: _, ...rest } = info;
  return rest;
}

/** 手牌から指定の種類を n 枚取り出す（赤5を優先して副露に使う）。 */
function takeTiles(p: PlayerState, kind: TileKind, n: number): Tile[] {
  const candidates = p.concealed
    .filter((t) => t.kind === kind)
    .sort((a, b) => Number(b.red) - Number(a.red))
    .slice(0, n);
  for (const t of candidates) p.concealed.splice(findTile(p.concealed, t), 1);
  return candidates;
}
