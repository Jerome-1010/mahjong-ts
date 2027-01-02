/**
 * 和了時の状況（場風・自風・ツモかロンか・リーチの有無など）。
 */

import type { Tile, Wind } from "./tile.ts";

export interface WinContext {
  /** 和了牌。 */
  readonly winTile: Tile;
  /** ツモ和了なら true、ロン和了なら false。 */
  readonly tsumo: boolean;
  /** 自風（親なら東）。 */
  readonly seatWind: Wind;
  /** 場風。 */
  readonly roundWind: Wind;
  /** 立直しているか。 */
  readonly riichi?: boolean;
  /** ダブル立直か（true なら riichi も true とみなす）。 */
  readonly doubleRiichi?: boolean;
  /** 一発か。 */
  readonly ippatsu?: boolean;
  /** 最後の牌での和了か（ツモなら海底摸月、ロンなら河底撈魚）。 */
  readonly lastTile?: boolean;
  /** 嶺上開花（槓の後の嶺上牌でツモ）。 */
  readonly rinshan?: boolean;
  /** 槍槓（加槓された牌でロン）。 */
  readonly chankan?: boolean;
  /**
   * 誰も鳴いていない第一巡の和了か。天和・地和・人和の判定に使う。
   * 親のツモなら天和、子のツモなら地和、子のロンなら人和（ルールで採用時）。
   */
  readonly firstTurn?: boolean;
  /** ドラ表示牌（槓ドラを含む）。 */
  readonly doraIndicators?: readonly Tile[];
  /** 裏ドラ表示牌（立直時のみ有効）。 */
  readonly uraDoraIndicators?: readonly Tile[];
  /**
   * 三人麻雀で抜いた北の枚数（抜きドラ）。1枚につき1翻のドラになる。
   * 北がドラ（表示牌が西）なら、抜いた北もその分ドラとして数える。
   */
  readonly kita?: number;
  /** 本場数。 */
  readonly honba?: number;
  /** 供託されている立直棒の本数。 */
  readonly riichiSticks?: number;
}
