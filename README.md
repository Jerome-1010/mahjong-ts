# mahjong-ts

日本のリーチ麻雀のルールを TypeScript で再現するライブラリです。
牌の表記から手牌を作り、和了判定・向聴数・待ち・役・符・点数までを計算できます。

- 依存ライブラリなし（実行時）
- `strict` な TypeScript、ES Modules
- 既定のルールは雀魂の段位戦。天鳳の段位戦にも設定一つで切り替えられる
- Node 標準のテスト（node:test）による多数の例題テスト
- 開発用の依存も3つだけ（TypeScript・Biome・@types/node）。pnpm で締めた設定のもとで入れる

## はじめに（5分で試す）

```sh
git clone https://github.com/Jerome-1010/mahjong-ts.git
cd mahjong-ts
corepack enable          # package.json で決めた版の pnpm を使えるようにする（初回だけ）
pnpm install             # 依存を入れて dist/ にビルドする
node examples/01-score.mjs
```

開発には Node.js 22.18 以上が要ります（テストを TypeScript のまま Node で動かすため）。ライブラリを使うだけなら Node.js 20 以上で動きます。

[`examples/`](examples/) に、点数計算・向聴数・ボット対局・局の保存と再現・ルールの変更のサンプルがあります。

自分のプロジェクトで使う場合は、npm には公開していないので GitHub から入れます（インストール時にビルドされるので、このときは Node.js 22 以上が要ります）。

```sh
npm install github:Jerome-1010/mahjong-ts
```

```ts
import { calculateScore, EAST, parseHand, parseTile, SOUTH } from "mahjong-ts";

const r = calculateScore(parseHand("123m456p789s1122z"), {
  winTile: parseTile("2z"),
  tsumo: false,
  seatWind: SOUTH,
  roundWind: EAST,
});
console.log(r.ok ? r.summary : r.message); // => "40符1翻 1300"（自風の南）
```

## 使い方

```sh
pnpm install
pnpm test          # テスト
pnpm run check     # 型チェック + Lint + テスト
pnpm run build     # dist/ に出力
pnpm run coverage  # テストとカバレッジ（CI では網羅率が基準を下回ると失敗）
pnpm bench         # 向聴数・点数計算などの速さを測る
```

依存の乗っ取り（サプライチェーン攻撃）への守りとして、次のようにしています。

- 実行時の依存は0件。開発用も TypeScript・Biome・@types/node の3つだけ
- pnpm の設定（`pnpm-workspace.yaml`）で、依存のインストールスクリプトを動かさず、公開から3日たっていない版や、出どころの証明が以前より弱くなった版を入れない
- pnpm 自体も `packageManager` で版とハッシュを固定し、CI はロックファイルどおりにだけ入れる
- GitHub Actions はコミットのハッシュで固定し、権限は読み取りだけ
- npm に公開するときはトークンを持たず、GitHub の OIDC で公開する（[docs/PUBLISHING.md](docs/PUBLISHING.md)、まだ公開していない）

目安（手元の計測）: 向聴数は1回あたり約0.5マイクロ秒、14枚の手の全打牌候補は約0.17ミリ秒、点数計算は約15マイクロ秒。

### コマンドラインで試す

```sh
pnpm run build
node dist/bin.js score "34m567p22s340678s" 2m --tsumo --riichi --dora 1m
# 立直 1翻 / 門前清自摸和 1翻 / 断幺九 1翻 / 平和 1翻 / ドラ 1翻 / 赤ドラ 1翻
# 点数: 6翻 跳満 3000-6000

node dist/bin.js shanten "123m456p789s11225z"
# 向聴数: 聴牌 … 打牌候補: 白切り → 聴牌、受け入れ 4枚（1z 2z）
```

ボット4人の対局を観戦することもできます（シードが同じなら毎回同じ対局になります）。

```sh
node dist/bin.js play --seed 3
# 東1局 0本場: P2(南家) ツモ 立直・一発・門前清自摸和・平和・ドラ1 5翻 満貫 2000-4000
# …
# 最終結果:
#   1位 P2 34000点 (+24.0)
```

ボット3人を相手に、ターミナルで自分も打てます。

```sh
node dist/bin.js game --tonpuu
# 手牌: 209m237p1112779s5z  ツモ: 9s
#       1:2m 2:0m 3:9m 4:2p … 14:9s
# 打牌> 3          ← 番号か「9m」のような表記で打牌。Enter だけならツモ切り
#                    立直は「r 9m」、ツモ和了は「t」、槓は「k 1s」、終了は「q」
```

オプションの一覧は `node dist/bin.js help` で表示できます。

### ブラウザで試す

[`playground/game.html`](playground/game.html) ではボット3人と東風戦・半荘戦を打てます（切る牌をクリックし、ツモ・立直・カン・ロン・ポン・チーはボタンで選びます。キーボード操作、打牌のヒント、待ち牌とフリテンの表示、途中の対局の保存にも対応しています）。[`playground/index.html`](playground/index.html) は手牌を入力（牌のボタンをクリックしてもよい）して、役・符の内訳と点数、向聴数を確かめられるページです。ビルドしてからリポジトリの直下でファイルを配信し、ブラウザで開きます。

```sh
pnpm run build
python3 -m http.server 8000
# ブラウザで http://localhost:8000/playground/ （点数計算）か
# http://localhost:8000/playground/game.html （対局）を開く
```

GitHub Pages に置くファイル一式は `pnpm run site` で site/ に集まります。公開用のワークフロー（`.github/workflows/pages.yaml`）で、次の手順で公開できます（迷ったことリストの I）。

1. 作り直したブランチ（プルリクエスト #1）を main に取り込む
2. リポジトリの Settings → Pages で、Source を「GitHub Actions」にする
3. Actions タブで「Pages」のワークフローを選び、「Run workflow」で手動で実行する

公開先は https://jerome-1010.github.io/mahjong-ts/ になる見込みです。以後 main への push でも公開したいときは、リポジトリの変数 `DEPLOY_PAGES` を true にします。

### 点数計算

```ts
import { calculateScore, EAST, parseHand, parseTile, parseTiles, SOUTH } from "mahjong-ts";

const result = calculateScore(parseHand("34m567p22s340678s"), {
  winTile: parseTile("2m"), // 和了牌
  tsumo: true, // ツモ和了
  seatWind: SOUTH, // 自風（南家）
  roundWind: EAST, // 場風（東場）
  riichi: true,
  doraIndicators: parseTiles("1m"), // ドラ表示牌
});

if (result.ok) {
  result.yaku.map((y) => `${y.name} ${y.han}翻`);
  // => ["立直 1翻", "門前清自摸和 1翻", "断幺九 1翻", "平和 1翻"]
  result.yaku.map((y) => y.nameEn); // => ["Riichi", "Menzen Tsumo", "Tanyao", "Pinfu"]
  result.dora; // => { dora: 1, uraDora: 0, redFives: 1 }
  result.summary; // => "6翻 跳満 3000-6000"
  result.payment; // => { tsumoFromDealer: 6000, tsumoFromNonDealer: 3000, handPoints: 12000, ... }
} else {
  result.reason; // "not-agari"（和了形でない）または "no-yaku"（役がない）
}
```

手牌は和了牌を **含まない13枚** でも、**含む14枚** でも渡せます（槓子は3枚として数えます）。
同じ手牌に複数の読み方（面子の分け方・待ちの形）がある場合は、最も点数が高い読み方を採用します。

### 向聴数・待ち・打牌候補

```ts
import { analyzeDiscards, calculateShanten, getWaits, kindToString, parseHand } from "mahjong-ts";

calculateShanten(parseHand("123m456p789s1123z"));
// => { shanten: 1, standard: 1, chiitoitsu: 5, kokushi: 7 }

getWaits(parseHand("1112345678999m")).map(kindToString);
// => ["1m", "2m", "3m", "4m", "5m", "6m", "7m", "8m", "9m"]

const best = analyzeDiscards(parseHand("123m456p789s11225z"))[0];
kindToString(best.discard); // => "5z"（5zを切ると1z・2zのシャンポン待ち、受け入れ4枚）
```

### 1局の進行

`Round` は配牌から和了・流局までの1局を管理します。
どの行動が合法かの確認、フリテン・一発・海底などの追跡、和了時の点数計算と精算まで行います。
誰がロン・ポン・チーするかの優先順位の裁定（ロン > ポン・カン > チー）は呼び出し側で行います。

```ts
import { Round } from "mahjong-ts";

const round = new Round({ seed: 42 }); // 牌山をシャッフルして配牌

round.draw(); // 親がツモ
if (round.canTsumo()) {
  round.tsumo(); // ツモ和了
} else {
  round.discard(round.legalDiscards()[0]); // 打牌（第2引数に { riichi: true } で立直）
}

for (const call of round.availableCalls()) {
  // call.ron / call.pon / call.minkan / call.chi（チーに使える2枚の候補）
}
round.pass(); // 誰も鳴かなければ次の人の手番へ

// 終わったら round.result に結果（和了・荒牌流局・途中流局）と点数の増減、次の局の情報が入る
// round.events には配牌・ツモ・打牌・鳴き・ドラ・結果が順に記録される（牌譜）

// 開始時の状態と操作の列を JSON に保存し、あとで同じ局を再現できる
const saved = JSON.stringify(round.toRecord());
const again = Round.replay(JSON.parse(saved));
```

### 半荘・東風戦

```ts
import { Game } from "mahjong-ts";

const game = new Game({ length: "hanchan", seed: 1 });
// game.round を進めて局が終わったら advance() で次の局へ。終局すると null を返す
while (true) {
  const round = game.round;
  /* ... round を最後まで進める ... */
  if (!game.advance()) break;
}
game.finalResult(); // 順位と、ウマ・オカ込みのスコア
```

### ルールの変更

第3引数で一部だけ指定すると、残りは既定値になります。

```ts
calculateScore(hand, ctx, { kiriageMangan: true, kuitan: false });
```

三人麻雀は `{ players: 3 }` で使えます（ツモ損が既定、`sanmaTsumo: "split"` で折半）。点数計算では抜いた北の枚数を `WinContext.kita` で渡します。`Round`・`Game` も3人で進行でき、北は `round.kita()` で抜きます。観戦は `node dist/bin.js play --sanma` です。

既定値は雀魂（じゃんたま）の段位戦に揃えています。天鳳の段位戦のルールには `preset: "tenhou"` で丸ごと切り替えられ、個々の項目はさらに上書きできます。

```ts
calculateScore(hand, ctx, { preset: "tenhou" }); // ダブル役満なし、国士無双の暗槓への槍槓なし など
new Game({ rules: { preset: "tenhou" } }); // ウマ 10-20・30000点返しも天鳳に
```

雀魂と天鳳で違う項目と、雀魂の扱いを資料で確かめられなかった項目は [docs/QUESTIONS.md](docs/QUESTIONS.md) の冒頭にまとめています。設定できる項目と既定値は [`src/rules.ts`](src/rules.ts) の `RuleConfig` を参照してください。

## 主な関数とクラス

| 名前                                                  | 内容                                                  |
| ----------------------------------------------------- | ----------------------------------------------------- |
| `parseHand` / `parseTiles` / `parseTile`              | 表記から手牌・牌を作る                                |
| `calculateScore`                                      | 和了した手牌の役・符・翻・点数・支払い                |
| `calculateShanten` / `getWaits` / `analyzeDiscards`   | 向聴数・待ち・打牌候補                                |
| `checkFuriten`                                        | フリテンの判定                                        |
| `basePoints` / `calculatePayment`                     | 翻・符から点数を求める                                |
| `Round`                                               | 1局の進行（合法手の一覧、鳴き、槓、立直、精算、牌譜） |
| `Game` / `isGameOver`                                 | 半荘・東風戦の進行と終局判定                          |
| `settleWin` / `settleExhaustiveDraw` / `finalScores`  | 精算と最終スコア                                      |
| `botStep` / `playRoundWithBots`                       | ボット（`level`: basic / standard / strong）          |
| `dangerMap` / `visibleCounts`                         | ボットが使う危険度と、見えている牌の枚数              |
| `seatsOf` / `seatWindOf` / `nextRound`                | 人数（3人・4人）に応じた席・自風・次の局              |
| `formatScore` / `formatShanten` / `formatRoundResult` | 結果を日本語の文字列にする                            |
| `resolveRules` / `DEFAULT_RULES`                      | ルール設定                                            |
| `RULE_PRESETS` / `GAME_PRESETS` / `gameDefaults`      | 雀魂・天鳳のルールの組と、持ち点・ウマの既定値        |

## 牌の表記

| 表記           | 意味                                                  |
| -------------- | ----------------------------------------------------- |
| `123m`         | 萬子の1・2・3                                         |
| `456p`         | 筒子の4・5・6                                         |
| `789s`         | 索子の7・8・9                                         |
| `1234567z`     | 東・南・西・北・白・發・中                            |
| `0m` `0p` `0s` | 赤5                                                   |
| `[789s]`       | 副露。連続3枚ならチー、同じ3枚ならポン、4枚なら大明槓 |
| `{5555m}`      | 加槓                                                  |
| `(1111z)`      | 暗槓                                                  |

例: `"123m456p11z [789s] (1111z)"`

## 対応しているルール

- **和了形**: 通常形（4面子1雀頭）、七対子、国士無双
- **向聴数**: 通常形・七対子・国士無双、待ち（自分で4枚使っている牌は除外）、打牌ごとの受け入れ
- **役**（カッコ内は食い下がり後）
  - 1翻: 立直、一発、門前清自摸和、平和、断幺九、一盃口、役牌（白・發・中・自風・場風）、嶺上開花、槍槓、海底摸月、河底撈魚
  - 2翻: ダブル立直、三色同順(1)、一気通貫(1)、混全帯幺九(1)、七対子、対々和、三暗刻、三色同刻、三槓子、小三元、混老頭
  - 3翻: 二盃口、純全帯幺九(2)、混一色(2)
  - 6翻: 清一色(5)
  - 役満: 天和、地和、人和（設定）、国士無双、国士無双十三面待ち、四暗刻、四暗刻単騎、大三元、字一色、緑一色、清老頭、小四喜、大四喜、四槓子、九蓮宝燈、純正九蓮宝燈、大車輪（設定、萬子・索子版も選べる）
- **符**: 副底・門前ロン・ツモ・面子・雀頭（連風牌は設定）・待ち、平和ツモ20符、七対子25符、喰い平和形30符
- **点数**: 満貫〜三倍満、数え役満（設定）、役満の複合とダブル役満（設定）、切り上げ満貫（設定）、本場、供託
- **ドラ**: 表ドラ・裏ドラ（立直時）・赤ドラ・槓ドラ（設定）
- **三人麻雀**: 108枚の牌山、チーなし、北抜き（嶺上牌・抜きドラ・抜いた北へのロン）、ツモ損・折半、1萬→9萬のドラ、35000点持ちの対局
- **フリテン**: 捨て牌フリテン、同巡内フリテン、立直後フリテン
- **1局の進行**: 配牌、ツモ、打牌、チー・ポン・大明槓・暗槓・加槓、嶺上牌、槓ドラ、立直（持ち点・残り枚数の条件、立直後の暗槓は待ちが変わらない場合のみ）、一発、ダブル立直、喰い替え禁止、ロン（ダブロン・頭ハネ・三家和）、槍槓、海底・河底、天和・地和
- **流局**: 荒牌流局（ノーテン罰符）、流し満貫、九種九牌、四風連打、四槓散了、四家立直
- **精算と進行**: 本場・供託、包（大三元・大四喜。ロンは折半で本場は包の人）、連荘・親流れ、半荘・東風戦、トビ、西入とサドンデス（設定）、アガリ止め・聴牌止め（設定）、ウマ・オカ

構成と処理の流れは [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) に、まだ対応していないもの、既定値を決めるときに迷ったことは [docs/QUESTIONS.md](docs/QUESTIONS.md)（迷ったことリスト）にまとめています。

## ディレクトリ構成

```
src/
  tile.ts       牌の種類・表記・分類・ドラ表示牌
  hand.ts       手牌と副露
  agari.ts      和了形の判定と面子分解
  shanten.ts    向聴数・待ち・受け入れ
  interpret.ts  待ちの形の読み分け
  yaku.ts       役の判定
  fu.ts         符の計算
  score.ts      翻・符から点数へ
  dora.ts       ドラの枚数
  calculate.ts  まとめて計算する calculateScore
  furiten.ts    フリテンの判定
  format.ts     結果を日本語の文字列にする
  cli.ts        コマンドライン（bin.ts から呼ぶ）
  interactive.ts ボット3人と打つ対話モード
  rules.ts      ルール設定と既定値
  game/
    wall.ts       牌山の生成とシャッフル（シード付き乱数）
    round.ts      1局の進行エンジン
    settlement.ts 精算・局の進行・終局スコア
    game.ts       半荘・東風戦の進行
    bot.ts        ボット（basic / standard / strong。役が見込める鳴き、立直には現物・筋で降りる。strong は残り枚数と先読みで打牌）
test/           node:test のテスト（例題、点数表、乱数手牌の整合性、ボット同士の対局）
bench/          速さの計測（pnpm bench）
examples/       そのまま動かせるサンプル
playground/     ブラウザで試せる点数計算ページと、ボットと打つ対局ページ
docs/           迷ったことリスト（QUESTIONS.md）・構成の説明・公開の手順
```

## 変更履歴

[CHANGELOG.md](CHANGELOG.md) を参照してください。

## ライセンス

MIT
