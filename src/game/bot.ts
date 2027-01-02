/**
 * 簡単な打ち手（ボット）。エンジンの動作確認や、観戦用の対局に使う。
 *
 * 方針:
 * - 和了できるときは必ず和了する（ツモ・ロン・槍槓）
 * - 門前で聴牌したら立直する
 * - 鳴きは、役牌のポンと、向聴数が進んで役（役牌・断幺九）が見込める場合のポン・チー
 *   （level: "basic" では役牌のポンだけ）
 * - 打牌は向聴数が最も小さく、受け入れ枚数が最も多い牌を選ぶ
 *   （level: "strong" では見えている牌を除いた残り枚数で数え、一向聴では聴牌後の待ちまで先読みする）
 * - strong は押し引きもする（pushFold）。強さの計測結果は docs/QUESTIONS.md の44番
 * - 他家が立直していて自分が聴牌していなければ、現物・筋・字牌など安全な牌から切る（簡単なベタオリ）
 */

import { type Hand, type Meld, makeMeld } from "../hand.ts";
import { analyzeDiscards, type DiscardOption, getWaits, shanten } from "../shanten.ts";
import {
  doraFromIndicator,
  isDragon,
  isHonor,
  isYaochu,
  NORTH,
  numberOf,
  TILE_KIND_COUNT,
  type Tile,
  type TileKind,
  toCounts,
} from "../tile.ts";
import { kuikaeKinds } from "./calls.ts";
import type { Round } from "./round.ts";
import { type Seat, seatsOf, seatWindOf } from "./settlement.ts";

export interface BotOptions {
  /**
   * "basic" は役牌のポンだけ鳴く。"standard"（既定）は向聴数が進む鳴きもする。
   * "strong" は standard に加えて、見えている牌を除いた残り枚数で受け入れを数え、
   * 一向聴では聴牌したときの待ちの広さまで先読みして打牌を選ぶ（その分遅い）。
   */
  readonly level?: "basic" | "standard" | "strong";
  /**
   * strong の押し引き。既定: true。一向聴でも手が高く（ドラなど2翻以上が見込め）山が多く残っていれば、
   * 安全寄りの牌で押す。聴牌で手が高ければ、待ちが狭くても押す。副露3つ以上の相手も警戒する。
   * false なら standard と同じく、聴牌していなければ降りる。
   */
  readonly pushFold?: boolean;
}

/** 席ごとに方針を変えたい場合は関数で渡す。 */
export type BotConfig = BotOptions | ((seat: Seat) => BotOptions);

function optionsFor(config: BotConfig, seat: Seat): BotOptions {
  return typeof config === "function" ? config(seat) : config;
}

/** ボットの方針で1手進める。局が終わっていれば何もしない。 */
export function botStep(round: Round, config: BotConfig = {}): void {
  switch (round.phase) {
    case "draw":
      round.draw();
      return;
    case "discard":
      botDiscardPhase(round, optionsFor(config, round.currentSeat));
      return;
    case "afterDiscard":
    case "afterKakan":
      botCallPhase(round, config);
      return;
    case "ended":
      return;
  }
}

/** 局が終わるまでボットの方針で進める。 */
export function playRoundWithBots(
  round: Round,
  config: BotConfig | number = {},
  maxSteps = 5000,
): void {
  // 以前の呼び出し方 playRoundWithBots(round, maxSteps) にも対応する
  const options = typeof config === "number" ? {} : config;
  const limit = typeof config === "number" ? config : maxSteps;
  for (let i = 0; i < limit && round.phase !== "ended"; i++) botStep(round, options);
}

function botDiscardPhase(round: Round, botOptions: BotOptions): void {
  const level = botOptions.level ?? "standard";
  const pushFold = level === "strong" && botOptions.pushFold !== false;
  if (round.canTsumo()) {
    round.tsumo();
    return;
  }
  // 三人麻雀では北はすぐに抜く（抜きドラ）
  if (round.canKita()) {
    round.kita();
    return;
  }
  const seat = round.currentSeat;
  const view = round.playerView(seat);
  if (view.riichi) {
    const drawn = round.drawnTile;
    if (drawn && round.canAnkan(drawn.kind)) {
      round.ankan(drawn.kind);
      return;
    }
    const [only] = round.legalDiscards();
    if (only) round.discard(only);
    return;
  }
  const hand = round.handOf(seat);
  const legal = round.legalDiscards();
  let options = analyzeDiscards(hand).filter((o) => legal.some((t) => t.kind === o.discard));
  if (level === "strong") options = rankStrong(round, seat, hand, options);
  let best = options[0];
  // 他家の立直（strong の押し引きでは副露3つ以上の相手も）に対して、降りるなら安全な牌を切る
  const threats = seatsOf(round.playerCount).filter((s) => {
    if (s === seat) return false;
    const v = round.playerView(s);
    return v.riichi || (pushFold && v.melds.length >= 3);
  });
  if (threats.length > 0 && best) {
    const danger = dangerMap(round, seat, threats);
    const order = new Map(options.map((o, i) => [o.discard, i]));
    const safest = (list: readonly DiscardOption[]) =>
      [...list].sort(
        (a, b) =>
          (danger[a.discard] ?? 0) - (danger[b.discard] ?? 0) ||
          (order.get(a.discard) ?? 0) - (order.get(b.discard) ?? 0),
      )[0];
    const decision = pushFold
      ? pushOrFold(round, seat, hand, best, options, danger)
      : best.shanten >= 1 || weakTenpaiFold(round, seat, best, level)
        ? "fold"
        : "push";
    if (decision === "fold") best = safest(options);
    else if (decision === "pushSafely") {
      best = safest(options.filter((o) => o.shanten === best?.shanten)) ?? best;
    }
  }
  const tile =
    legal.find((t) => t.kind === best?.discard && !t.red) ??
    legal.find((t) => t.kind === best?.discard) ??
    legal[0];
  if (!tile) throw new Error("打牌できる牌がありません");
  const riichi = round.riichiDiscards().some((t) => t.kind === tile.kind);
  round.discard(tile, { riichi });
}

function botCallPhase(round: Round, config: BotConfig): void {
  resolveCalls(round, (seat) => botCallDecision(round, seat, optionsFor(config, seat)));
}

/** 打牌（または加槓・暗槓）に対して、ある席がする行動。null は見送り。 */
export type CallDecision =
  | { readonly type: "ron" }
  | { readonly type: "pon" }
  | { readonly type: "minkan" }
  | { readonly type: "chi"; readonly tiles: readonly [Tile, Tile] }
  | null;

/**
 * ボットの方針で、ある席が鳴くかどうかを決める（実行はしない）。
 * ロンできれば必ずロンし、ポン・チーは役牌か、向聴数が進んで役が見込めるときだけする。
 */
export function botCallDecision(round: Round, seat: Seat, options: BotOptions = {}): CallDecision {
  const call = round.availableCalls().find((c) => c.seat === seat);
  if (!call) return null;
  if (call.ron) return { type: "ron" };
  const discard = round.lastDiscarded;
  if (round.phase !== "afterDiscard" || !discard) return null;
  const level = options.level ?? "standard";
  if (call.pon) {
    const yakuhai = isYakuhai(round, seat, discard.tile.kind);
    if (yakuhai || (level !== "basic" && worthCalling(round, seat, "pon", discard.tile))) {
      return { type: "pon" };
    }
  }
  if (call.chi.length > 0 && level !== "basic") {
    const pair = call.chi.find((p) => worthCalling(round, seat, "chi", discard.tile, p));
    if (pair) return { type: "chi", tiles: pair };
  }
  return null;
}

/**
 * 各席の行動を優先順位（ロン > ポン・大明槓 > チー）に従って実行する。誰も行動しなければ見送る。
 * 人が打つ席とボットの席が混ざるときに使う（人の席は decide で人の選択を返す）。
 */
export function resolveCalls(round: Round, decide: (seat: Seat) => CallDecision): void {
  const calls = round.availableCalls();
  const decisions = new Map(calls.map((c) => [c.seat, decide(c.seat)]));
  const ron = calls
    .filter((c) => c.ron && decisions.get(c.seat)?.type === "ron")
    .map((c) => c.seat);
  if (ron.length > 0) {
    round.ron(ron);
    return;
  }
  for (const c of calls) {
    const d = decisions.get(c.seat);
    if (d?.type === "minkan" && c.minkan) {
      round.minkan(c.seat);
      return;
    }
    if (d?.type === "pon" && c.pon) {
      round.pon(c.seat);
      return;
    }
  }
  for (const c of calls) {
    const d = decisions.get(c.seat);
    if (d?.type === "chi" && c.chi.length > 0) {
      round.chi(c.seat, d.tiles);
      return;
    }
  }
  round.pass();
}

function isYakuhai(round: Round, seat: Seat, kind: TileKind): boolean {
  return (
    isDragon(kind) ||
    kind === seatWindOf(seat, round.dealer, round.playerCount) ||
    kind === round.roundWind
  );
}

/**
 * 鳴くと向聴数が進み、役（役牌の刻子・断幺九）が見込めるか。
 * 他家が立直している間は、聴牌になる鳴きだけをする。
 */
function worthCalling(
  round: Round,
  seat: Seat,
  type: "pon" | "chi",
  called: Tile,
  pair?: readonly [Tile, Tile],
): boolean {
  const hand = round.handOf(seat);
  const before = shanten(hand);
  const used: Tile[] = [];
  const concealed = [...hand.concealed];
  const take = (kind: TileKind, red?: boolean) => {
    let i = concealed.findIndex((t) => t.kind === kind && (red === undefined || t.red === red));
    if (i < 0) i = concealed.findIndex((t) => t.kind === kind);
    if (i < 0) return false;
    used.push(concealed.splice(i, 1)[0] as Tile);
    return true;
  };
  if (type === "pon") {
    if (!take(called.kind) || !take(called.kind)) return false;
  } else if (pair) {
    if (!take(pair[0].kind, pair[0].red) || !take(pair[1].kind, pair[1].red)) return false;
  }
  const meld: Meld = makeMeld(type, [...used, called]);
  const melds = [...hand.melds, meld];
  // 喰い替えで切れない牌は、鳴いた直後の打牌の候補から外す
  const forbidden = !round.rules.kuikaeForbidden
    ? []
    : type === "pon"
      ? [called.kind]
      : kuikaeKinds(called.kind, pair as readonly [Tile, Tile]);
  let after = Number.POSITIVE_INFINITY;
  for (let i = 0; i < concealed.length; i++) {
    if (forbidden.includes((concealed[i] as Tile).kind)) continue;
    const rest = concealed.filter((_, j) => j !== i);
    after = Math.min(after, shanten({ concealed: rest, melds }));
  }
  if (after >= before) return false;
  const threatened = seatsOf(round.playerCount).some(
    (s) => s !== seat && round.playerView(s).riichi,
  );
  if (threatened && after > 0) return false;
  return hasYakuPath(round, seat, { concealed, melds });
}

/** 副露した手に役の見込みがあるか（役牌の刻子、または断幺九）。 */
function hasYakuPath(round: Round, seat: Seat, hand: Hand): boolean {
  const counts = toCounts(hand.concealed);
  const yakuhaiMeld = hand.melds.some(
    (m) => m.type !== "chi" && isYakuhai(round, seat, (m.tiles[0] as Tile).kind),
  );
  const yakuhaiInHand = counts.some((c, k) => c >= 3 && isYakuhai(round, seat, k));
  if (yakuhaiMeld || yakuhaiInHand) return true;
  if (!round.rules.kuitan) return false;
  const meldsSimple = hand.melds.every((m) => m.tiles.every((t) => !isYaochu(t.kind)));
  const yaochuLeft = hand.concealed.filter((t) => isYaochu(t.kind)).length;
  return meldsSimple && yaochuLeft <= 1;
}

/**
 * 立直している他家に対する各牌の危険度（0 が最も安全）。
 * 現物（その人の捨て牌と、立直後に誰かが切って通った牌）を 0 とし、
 * 見えている枚数の多い字牌、筋の数牌、それ以外の順に危険とみなす。複数人いれば最大値を使う。
 */
export function dangerMap(round: Round, self: Seat, threats: readonly Seat[]): number[] {
  const visible = visibleCounts(round, self);
  const result = new Array<number>(TILE_KIND_COUNT).fill(0);
  for (const threat of threats) {
    const safe = safeKinds(round, threat);
    for (let k = 0; k < TILE_KIND_COUNT; k++) {
      result[k] = Math.max(result[k] ?? 0, tileDanger(k, safe, visible[k] ?? 0));
    }
  }
  return result;
}

/** 自分から見えている牌の枚数（自分の手牌・全員の捨て牌と副露・抜いた北・ドラ表示牌）。 */
export function visibleCounts(round: Round, self: Seat): number[] {
  return toCounts([
    ...round.handOf(self).concealed,
    ...seatsOf(round.playerCount).flatMap((s) => {
      const v = round.playerView(s);
      // 鳴かれた捨て牌は副露の側で数える
      const river = v.discards.filter((d) => !d.called).map((d) => d.tile);
      // 三人麻雀で抜かれた北も見えている
      const kita = Array.from({ length: v.kita }, () => ({ kind: NORTH, red: false }));
      return [...river, ...v.melds.flatMap((m) => m.tiles), ...kita];
    }),
    ...round.doraIndicators,
  ]);
}

/**
 * strong の打牌の順位付け。向聴数が最小の候補を、見えていない残り枚数で数えた受け入れの多い順に並べる。
 * 一向聴になる候補は、受け入れの牌を引いて聴牌したときの待ちの残り枚数まで掛け合わせて比べる。
 * 同点なら、ドラ・赤ドラでない牌を先に切る。
 */
function rankStrong(
  round: Round,
  seat: Seat,
  hand: Hand,
  options: readonly DiscardOption[],
): DiscardOption[] {
  if (options.length === 0) return [];
  const visible = visibleCounts(round, seat);
  const remaining = (k: TileKind) => Math.max(0, 4 - (visible[k] ?? 0));
  const min = Math.min(...options.map((o) => o.shanten));
  const doraKinds = new Set(round.doraIndicators.map((t) => doraFromIndicator(t.kind)));
  const value = (k: TileKind) =>
    (doraKinds.has(k) ? 1 : 0) + (hand.concealed.some((t) => t.kind === k && t.red) ? 1 : 0);
  const scored = options
    .filter((o) => o.shanten === min)
    .map((o) => ({ o, score: o.acceptance.reduce((sum, k) => sum + remaining(k), 0) }));
  if (min === 1) {
    // 上位3つだけ先読みする（時間がかかるため）
    scored.sort((a, b) => b.score - a.score);
    for (const s of scored.slice(0, 3)) {
      s.score = lookahead(hand, s.o.discard, s.o.acceptance, remaining) + s.score / 100;
    }
  }
  scored.sort((a, b) => b.score - a.score || value(a.o.discard) - value(b.o.discard));
  const rest = options.filter((o) => o.shanten !== min);
  return [...scored.map((s) => s.o), ...rest];
}

/**
 * strong は、聴牌していても待ちの残りが2枚以下で、押す牌が筋でもない危険な牌なら降りる。
 */
function weakTenpaiFold(
  round: Round,
  seat: Seat,
  best: DiscardOption,
  level: NonNullable<BotOptions["level"]>,
): boolean {
  if (level !== "strong" || best.shanten !== 0) return false;
  const visible = visibleCounts(round, seat);
  const waits = best.acceptance.reduce((sum, k) => sum + Math.max(0, 4 - (visible[k] ?? 0)), 0);
  if (waits > 2) return false;
  const threats = seatsOf(round.playerCount).filter(
    (s) => s !== seat && round.playerView(s).riichi,
  );
  return (dangerMap(round, seat, threats)[best.discard] ?? 0) >= 6;
}

/** 手の高さの目安（ドラ・赤ドラ・役牌の刻子と対子、親）。翻数のおおよその見込み。 */
function handValue(round: Round, seat: Seat, hand: Hand): number {
  const tiles = [...hand.concealed, ...hand.melds.flatMap((m) => m.tiles)];
  const doraKinds = round.doraIndicators.map((t) => doraFromIndicator(t.kind, round.playerCount));
  let value = 0;
  for (const t of tiles) {
    value += doraKinds.filter((d) => d === t.kind).length;
    if (t.red) value++;
  }
  value += round.playerView(seat).kita;
  const counts = toCounts(tiles);
  for (let k = 0; k < TILE_KIND_COUNT; k++) {
    if ((counts[k] ?? 0) >= 2 && isYakuhai(round, seat, k)) value++;
  }
  if (seat === round.dealer) value++;
  return value;
}

/**
 * strong の押し引き。
 * - 聴牌: 手が高ければ押す。安くて待ちが狭く、押す牌が危険なら降りる
 * - 一向聴: 手が高く、山が多く残り、安全寄りの牌で向聴数を保てるなら押す（安全寄りの牌を選ぶ）
 * - それ以外: 降りる
 */
function pushOrFold(
  round: Round,
  seat: Seat,
  hand: Hand,
  best: DiscardOption,
  options: readonly DiscardOption[],
  danger: readonly number[],
): "push" | "pushSafely" | "fold" {
  const value = handValue(round, seat, hand);
  if (best.shanten === 0) {
    if (value >= 3) return "push";
    return weakTenpaiFold(round, seat, best, "strong") ? "fold" : "push";
  }
  if (best.shanten === 1 && value >= 2 && round.remainingTiles >= 24) {
    const keep = options.filter((o) => o.shanten === 1);
    const minDanger = Math.min(...keep.map((o) => danger[o.discard] ?? 0));
    if (minDanger <= 3) return "pushSafely";
  }
  return "fold";
}

/** 一向聴の手で、受け入れの牌を引いて最善の打牌をしたときの待ちの残り枚数の期待値（の和）。 */
function lookahead(
  hand: Hand,
  discard: TileKind,
  acceptance: readonly TileKind[],
  remaining: (k: TileKind) => number,
): number {
  const base = [...hand.concealed];
  base.splice(
    base.findIndex((t) => t.kind === discard),
    1,
  );
  let total = 0;
  for (const draw of acceptance) {
    const n = remaining(draw);
    if (n === 0) continue;
    const concealed = [...base, { kind: draw, red: false }];
    let best = 0;
    const tried = new Set<TileKind>();
    for (let i = 0; i < concealed.length; i++) {
      const k = (concealed[i] as Tile).kind;
      if (tried.has(k)) continue;
      tried.add(k);
      const rest = concealed.filter((_, j) => j !== i);
      const waits = getWaits({ concealed: rest, melds: hand.melds });
      best = Math.max(
        best,
        waits.reduce((sum, w) => sum + remaining(w), 0),
      );
    }
    total += n * best;
  }
  return total;
}

/** 立直者に対する現物の種類（本人の捨て牌と、立直宣言後に他の人が切った牌）。 */
function safeKinds(round: Round, threat: Seat): Set<TileKind> {
  const safe = new Set<TileKind>(round.playerView(threat).discards.map((d) => d.tile.kind));
  let afterRiichi = false;
  for (const e of round.events) {
    if (e.type !== "discard") continue;
    if (e.seat === threat && e.riichi) afterRiichi = true;
    else if (afterRiichi) safe.add(e.tile.kind);
  }
  return safe;
}

function tileDanger(kind: TileKind, safe: Set<TileKind>, visible: number): number {
  if (safe.has(kind)) return 0;
  if (isHonor(kind)) return visible >= 3 ? 1 : visible === 2 ? 2 : 4;
  const n = numberOf(kind);
  const below = n >= 4 ? safe.has(kind - 3) : true;
  const above = n <= 6 ? safe.has(kind + 3) : true;
  const edge = n === 1 || n === 9 ? 0 : n === 2 || n === 8 ? 1 : 2;
  return (below && above ? 3 : 6) + edge;
}
