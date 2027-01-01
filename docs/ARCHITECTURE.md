# 構成と処理の流れ

このライブラリは3つの層に分かれています。下の層は上の層を知りません。

```
┌──────────────────────────────────────────────────────────┐
│ 道具      cli.ts / bin.ts / interactive.ts / format.ts     │  表示・コマンドライン・対話モード
├──────────────────────────────────────────────────────────┤
│ 進行      game/round.ts  game/game.ts  game/bot.ts         │  1局・半荘の進行、ボット
│           game/settlement.ts  game/wall.ts  game/calls.ts  │  精算、牌山、鳴きの補助
├──────────────────────────────────────────────────────────┤
│ 計算      tile → hand → agari / shanten → interpret        │  牌と手牌、和了形、向聴数
│           → yaku / fu → score / dora → calculate           │  役・符・点数をまとめて計算
│           rules.ts（ルール設定）  furiten.ts（フリテン）     │
└──────────────────────────────────────────────────────────┘
```

## 計算の層

状態を持たない関数だけでできています。同じ入力には必ず同じ結果を返します。

| ファイル       | 役割                                                                                                                               |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `tile.ts`      | 牌を 0〜33 の整数（種類）と赤5のフラグで表す。MPSZ 表記の読み書き、ドラ表示牌の次の牌                                              |
| `hand.ts`      | 手牌（手の内の牌と副露）。`123m[456p]` のような表記の読み書き                                                                      |
| `agari.ts`     | 和了形の判定と、通常形の面子分解。色ごとに結果をキャッシュする                                                                     |
| `shanten.ts`   | 向聴数・待ち・打牌ごとの受け入れ。色ごとの（面子数, 搭子数）の組み合わせをキャッシュし、打牌候補では手牌と関わらない牌の計算を省く |
| `interpret.ts` | 1つの面子分解に対して、和了牌がどの面子を完成させたか（待ちの形）をすべて挙げる                                                    |
| `yaku.ts`      | 読み方1つについて役を判定する。役満があれば役満だけを返す                                                                          |
| `fu.ts`        | 読み方1つについて符を計算する                                                                                                      |
| `score.ts`     | 翻・符から基本点、基本点から支払い（ロン・ツモ、三人麻雀のツモ損・折半）                                                           |
| `dora.ts`      | 表ドラ・裏ドラ・赤ドラの枚数                                                                                                       |
| `calculate.ts` | 上をまとめる `calculateScore`。入力を検証し、全部の読み方から最も高い点を選ぶ                                                      |
| `rules.ts`     | `RuleConfig` と既定値。一部だけ指定された設定を既定値と合わせて検証する                                                            |
| `furiten.ts`   | 捨て牌・同巡内・立直後のフリテン                                                                                                   |

### 点数計算の流れ

```
calculateScore(hand, ctx, rules)
  ├─ resolveRules      設定を既定値と合わせて検証
  ├─ completeHand      13枚なら和了牌を足して14枚にする
  ├─ validateHand / validateContext   牌の枚数・赤5・状況の矛盾を調べる
  ├─ findAgariForms    通常形・七対子・国士無双の分け方をすべて挙げる
  ├─ countDora         ドラの枚数（役満なら使わない）
  └─ 分け方 × 待ちの形ごとに
       ├─ detectYaku   役（役がなければこの読み方は捨てる）
       ├─ calculateFu  符
       ├─ basePoints   基本点（満貫などの上限もここ）
       └─ calculatePayment   支払い
     → 点数 → 翻 → 符の順に高い読み方を返す
```

## 進行の層

`Round` が1局の状態をすべて持ちます。外から呼べるのは、その場面で許される操作だけです。

- **場面（phase）**: `draw`（ツモ待ち）→ `discard`（打牌待ち）→ `afterDiscard`（鳴き・ロン待ち）→ … → `ended`。加槓・暗槓の後は `afterKakan`（槍槓待ち）を挟む。
- **操作**: `draw` / `discard` / `tsumo` / `ankan` / `kakan` / `kita`（三人麻雀）/ `kyuushuKyuuhai` / `ron` / `pon` / `chi` / `minkan` / `pass`。公開メソッドは中身の `*Impl` を呼び、成功したときだけ操作を記録する。
- **記録**: `events` は牌譜（起きたこと）、`actions` は操作の列。`toRecord()` は開始時の状態と操作の列を JSON にし、`Round.replay()` は同じ局を作り直す。
- **誰が鳴くかの裁定**は呼び出し側の仕事。`availableCalls()` が各席のできることを返すので、ボットや画面がロン > ポン・カン > チーの順に選ぶ。
- **精算**は `settlement.ts` の純粋関数（`settleWin`・`settleExhaustiveDraw`・`settleNagashiMangan`）に任せ、次の局の場風・親・本場は `nextRound` で求める。
- **人数**: `rules.players` が 3 なら、席は 0〜2、牌山は108枚、チーなし、北抜きあり。席の一覧は `seatsOf(players)`、点数の増減 `Deltas` は人数分の配列。

`Game` は `Round` を順に作り、終局を `isGameOver`（純粋関数）で判定し、最後に `finalScores` で順位とウマ・オカを出します。

`bot.ts` のボットは `Round` の公開メソッドだけを使います。`botStep` が1手、`playRoundWithBots` が局の終わりまで進めます。

## 道具の層

- `format.ts`: 点数・向聴数・局の結果を日本語の文字列にする。
- `cli.ts`: 引数を受け取り、出力する文字列と終了コードを返す（入出力を持たないのでテストしやすい）。`bin.ts` が実際に標準出力へ書く。
- `interactive.ts`: ボット3人と打つ対話モード。入出力は `GameIO` として外から渡す。

## ブラウザのページ（playground/）

ビルド済みの `dist/index.js` をそのまま ES Modules として読み込みます（バンドラーは使っていません）。

- `logic.js`（点数計算のページ）と `game.js`（対局のページ）は、ライブラリを引数 `api` で受け取ります。ブラウザでは `dist/index.js`、テストでは `src/index.ts` を渡せます。
- `game.js` の `BrowserGame` は画面を持たない対局の進行役で、人の番（打牌・鳴き）か局の終わりまでボットで進めて止まります。途中の対局はシードと各局の操作の列だけで保存し、再開するときは同じシードで局を作り直して操作をやり直します。
- `mount` / `mountGame` が画面の要素と結び付けます。テストでは jsdom（本物の DOM）と、最小限の偽の要素の両方で動かしています。

## テスト

| 種類                     | ファイルの例                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| 例題・点数表             | `score.test.ts`・`score-table.test.ts`・`yaku-edge.test.ts`                                                   |
| 乱数による性質の確認     | `property.test.ts`（向聴数を全探索と比べる）・`fuzz-score.test.ts`                                            |
| 局の場面                 | `round-scenarios.test.ts`（牌山を組んで特定の場面を作る）                                                     |
| ボット同士の対局         | `simulation.test.ts`・`bot.test.ts`・`sanma-round.test.ts`                                                    |
| 記録と再現               | `replay.test.ts`・`events.test.ts`                                                                            |
| 公開している名前の一覧   | `api.test.ts`                                                                                                 |
| README・サンプル・ページ | `readme.test.ts`・`examples.test.ts`・`playground.test.ts`・`game-page.test.ts`・`dom-pages.test.ts`（jsdom） |

牌山を組むテストは `test/wall-helper.ts` の `makeWall` を使います。配牌・ツモ順・王牌を表記で指定できます。
