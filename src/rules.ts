/**
 * ルールの設定。
 *
 * リーチ麻雀には地域や団体ごとに細かな違いがある。既定値は現在オンライン対局で
 * 一般的な「赤あり・喰いタンあり・後付けあり」のルールに合わせている。
 * 各既定値を選んだ理由と迷った点は docs/QUESTIONS.md を参照。
 */

import { MahjongError } from "./errors.ts";

/** 途中流局の種類。三家和は `sanchahouIsDraw` が true のときだけ途中流局になる。 */
export type AbortiveDrawKind =
  "kyuushuKyuuhai" | "suufonRenda" | "suukaikan" | "suuchaRiichi" | "sanchahou";

export interface RuleConfig {
  /**
   * 人数。既定: 4。3 にすると三人麻雀になる（萬子の2〜8を使わない108枚、チーなし、
   * 1萬のドラ表示で9萬がドラ、北抜きドラ、四風連打・四家立直・三家和なし）。
   */
  readonly players: 3 | 4;
  /**
   * 三人麻雀のツモの払い方。既定: "tsumoLoss"（ツモ損。北家の分はだれも払わない）
   * - "split": 北家が払うはずだった分を残りの2人で半分ずつ払う（折半）
   */
  readonly sanmaTsumo: "tsumoLoss" | "split";
  /** 喰いタン（副露した断幺九）を認めるか。既定: true */
  readonly kuitan: boolean;
  /** 赤ドラの枚数（各種類の5）。既定: 萬子1・筒子1・索子1 */
  readonly redFives: { readonly m: number; readonly p: number; readonly s: number };
  /** 切り上げ満貫（4翻30符・3翻60符を満貫にする）。既定: false */
  readonly kiriageMangan: boolean;
  /** 数え役満（13翻以上を役満にする）。false なら三倍満止まり。既定: true */
  readonly kazoeYakuman: boolean;
  /** 複数の役満の複合（ダブル役満など）を認めるか。既定: true */
  readonly multipleYakuman: boolean;
  /** ダブル役満として扱う役満。false ならその役は通常の役満（1倍）。 */
  readonly doubleYakuman: {
    /** 国士無双十三面待ち。既定: true */
    readonly kokushi13: boolean;
    /** 四暗刻単騎待ち。既定: true */
    readonly suuankouTanki: boolean;
    /** 純正九蓮宝燈。既定: true */
    readonly junseiChuuren: boolean;
    /** 大四喜。既定: true */
    readonly daisuushii: boolean;
  };
  /** 連風牌（場風と自風が同じ風）の雀頭の符。既定: 4（2符とするルールもある） */
  readonly doubleWindPairFu: 2 | 4;
  /** ツモ平和を認めるか（認める場合は20符）。既定: true */
  readonly pinfuTsumo: boolean;
  /**
   * 人和の扱い。既定: "none"（採用しない）
   * - "mangan": 5翻の役として他の役と複合する
   * - "manganFixed": 満貫として扱い、他の役と複合しない（通常の点数の方が高ければそちら）
   * - "yakuman": 役満
   */
  readonly renhou: "none" | "mangan" | "manganFixed" | "yakuman";
  /**
   * 大車輪（2〜8の筒子の七対子）を役満にするか。既定: "none"（採用しない。二盃口・清一色などで数える）
   * - "pinzu": 筒子の大車輪だけ
   * - "allSuits": 萬子の大数隣・索子の大竹林も役満
   */
  readonly daisharin: "none" | "pinzu" | "allSuits";
  /** 緑一色に發が必要か。既定: false（發なしでも成立） */
  readonly ryuuiisouRequiresHatsu: boolean;
  /** 1本場あたりの加算点（ロンの場合の合計）。既定: 300 */
  readonly honbaPoints: number;
  /** 槓ドラ・槓裏を採用するか。既定: true */
  readonly kanDora: boolean;
  /** 裏ドラを採用するか。既定: true */
  readonly uraDora: boolean;
  /** 一発を採用するか。既定: true */
  readonly ippatsu: boolean;
  /** 流し満貫を採用するか。既定: true */
  readonly nagashiMangan: boolean;
  /** 流局時のノーテン罰符の合計点。既定: 3000（三人麻雀では2000） */
  readonly notenPenaltyTotal: number;
  /** 途中流局（九種九牌・四風連打・四槓散了・四家立直）を採用するか。既定: true */
  readonly abortiveDraws: boolean;
  /** 採用しない途中流局（abortiveDraws が true のときに一部だけ外す）。既定: なし */
  readonly disabledAbortiveDraws: readonly AbortiveDrawKind[];
  /**
   * トリプルロン（三家和）を流局にするか。既定: true（天鳳と同じ。雀魂は確かめられていない）。false なら3人とも和了。
   * 途中流局を採用しない設定（abortiveDraws: false など）や、頭ハネのルールでは流局にしない。
   */
  readonly sanchahouIsDraw: boolean;
  /** ダブロン（頭ハネではなく2人とも和了）を認めるか。既定: true */
  readonly allowMultipleRon: boolean;
  /** 喰い替え（鳴いた牌と同じ牌・筋の牌をすぐ切ること）を禁止するか。既定: true */
  readonly kuikaeForbidden: boolean;
  /** 立直に必要な持ち点。既定: 1000 */
  readonly riichiMinPoints: number;
  /** 立直に必要な山の残り枚数。既定: 4（三人麻雀は3。自分のツモがもう1回ある状態。天鳳・雀魂と同じ） */
  readonly riichiMinRemainingTiles: number;
  /** 大三元・大四喜の包（責任払い）を採用するか。既定: true */
  readonly pao: boolean;
  /** 四槓子の包（4つ目の槓を大明槓させた人が責任払い）を採用するか。既定: false */
  readonly paoSuukantsu: boolean;
  /**
   * 包のある和了をロンしたときの本場を誰が払うか。"pao" は包の人、"loser" は放銃者。
   * 既定: "pao"（天鳳・雀魂と同じ）
   */
  readonly paoRonHonba: "pao" | "loser";
  /** 国士無双に限り、暗槓に対する槍槓を認めるか。既定: true（雀魂と同じ。天鳳は認めない） */
  readonly kokushiAnkanChankan: boolean;
  /** ダブロンの本場: "first" は放銃者の下家に近い1人だけ（上家取り）、"all" は全員が受け取る。既定: "first" */
  readonly multipleRonHonba: "first" | "all";
  /** 流し満貫に本場を加えるか。既定: false */
  readonly nagashiManganHonba: boolean;
  /** 流し満貫が出た局でもノーテン罰符を精算するか。既定: false */
  readonly nagashiManganWithNotenPenalty: boolean;
  /**
   * 三人麻雀で、抜いた北にロンできるか（槍槓の役はつかない）。既定: true（天鳳・雀魂と同じ）
   */
  readonly kitaRon: boolean;
}

export const DEFAULT_RULES: RuleConfig = {
  players: 4,
  sanmaTsumo: "tsumoLoss",
  kuitan: true,
  redFives: { m: 1, p: 1, s: 1 },
  kiriageMangan: false,
  kazoeYakuman: true,
  multipleYakuman: true,
  doubleYakuman: {
    kokushi13: true,
    suuankouTanki: true,
    junseiChuuren: true,
    daisuushii: true,
  },
  doubleWindPairFu: 4,
  pinfuTsumo: true,
  renhou: "none",
  daisharin: "none",
  ryuuiisouRequiresHatsu: false,
  honbaPoints: 300,
  kanDora: true,
  uraDora: true,
  ippatsu: true,
  nagashiMangan: true,
  notenPenaltyTotal: 3000,
  abortiveDraws: true,
  disabledAbortiveDraws: [],
  sanchahouIsDraw: true,
  allowMultipleRon: true,
  kuikaeForbidden: true,
  riichiMinPoints: 1000,
  riichiMinRemainingTiles: 4,
  pao: true,
  paoSuukantsu: false,
  paoRonHonba: "pao",
  kokushiAnkanChankan: true,
  multipleRonHonba: "first",
  nagashiManganHonba: false,
  nagashiManganWithNotenPenalty: false,
  kitaRon: true,
};

export type RuleOverrides = Partial<Omit<RuleConfig, "redFives" | "doubleYakuman">> & {
  readonly redFives?: Partial<RuleConfig["redFives"]>;
  readonly doubleYakuman?: Partial<RuleConfig["doubleYakuman"]>;
};

/**
 * 一部だけ指定した設定を既定値と合わせる。
 * 支払いが端数にならないよう、本場の点は3の倍数、ノーテン罰符は6の倍数でなければ例外を投げる。
 */
export function resolveRules(overrides: RuleOverrides = {}): RuleConfig {
  // 三人麻雀では5萬を使わないので赤5萬の既定は0枚、ノーテン罰符の既定は合計2000点、
  // 立直は山の残り3枚から（自分のツモがもう1回あればよい）
  const sanma = overrides.players === 3;
  const sanmaRed = sanma ? { m: 0 } : {};
  const rules: RuleConfig = {
    ...DEFAULT_RULES,
    ...(sanma ? { notenPenaltyTotal: 2000, riichiMinRemainingTiles: 3 } : {}),
    ...overrides,
    redFives: { ...DEFAULT_RULES.redFives, ...sanmaRed, ...overrides.redFives },
    doubleYakuman: { ...DEFAULT_RULES.doubleYakuman, ...overrides.doubleYakuman },
  };
  if (!Number.isInteger(rules.honbaPoints / 3) || rules.honbaPoints < 0) {
    throw new MahjongError("honbaPoints は0以上の3の倍数にしてください（ツモで3人が等分するため）");
  }
  const penaltyUnit = rules.players === 3 ? 2 : 6;
  if (!Number.isInteger(rules.notenPenaltyTotal / penaltyUnit) || rules.notenPenaltyTotal < 0) {
    throw new MahjongError(
      rules.players === 3
        ? "notenPenaltyTotal は0以上の2の倍数にしてください（1〜2人で等分するため）"
        : "notenPenaltyTotal は0以上の6の倍数にしてください（1〜3人で等分するため）",
    );
  }
  for (const s of ["m", "p", "s"] as const) {
    const n = rules.redFives[s];
    if (!Number.isInteger(n) || n < 0 || n > 4) {
      throw new MahjongError("redFives は各色0〜4枚で指定してください");
    }
  }
  if (rules.players !== 3 && rules.players !== 4) {
    throw new MahjongError("players は 3 か 4 で指定してください");
  }
  if (rules.players === 3 && rules.redFives.m > 0) {
    throw new MahjongError("三人麻雀では5萬を使わないため、赤5萬は0枚にしてください");
  }
  return rules;
}
