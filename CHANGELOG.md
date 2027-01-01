# 変更履歴

## 0.1.0（未公開）

Deno の雛形から、Node + TypeScript で一から作り直した最初の版。

### 点数計算

- 牌・手牌の表記（MPSZ、赤5、副露）と和了判定（通常形・七対子・国士無双）
- 向聴数・待ち・打牌ごとの受け入れ枚数（色ごとのキャッシュで高速化）
- 全役・役満（ダブル役満は設定）、符、満貫〜数え役満、本場・供託。役には英語名（`nameEn`、`YAKU_NAMES_EN`）もつく
- 表ドラ・裏ドラ・赤ドラ・槓ドラ、フリテン判定
- ルール設定（`RuleConfig`）: 喰いタン、切り上げ満貫、数え役満、連風牌の符、人和（なし・5翻・満貫・役満）、大車輪（筒子のみ・全色）、緑一色の發など
- 三人麻雀（`players: 3`）: 点数計算（ツモ損・折半、北抜きドラ、1萬の表示牌で9萬がドラ）と、108枚の牌山・北抜き・チーなしの局と対局の進行

### 局と半荘の進行

- `Deltas` は人数分の配列（`number[]`）になった。`seatsOf`・`seatWindOf`・`nextSeat`・`nextRound` は人数を引数に取れる

- `Round`: 配牌、ツモ、打牌、チー・ポン・槓、立直、一発、ロン（ダブロン・頭ハネ・三家和）、槍槓、海底・河底、途中流局、流し満貫、包
- `Game`: 半荘・東風戦、連荘・親流れ、トビ、西入、アガリ止め、ウマ・オカ
- 牌譜（`Round.events`）と、操作の記録から局を再現する `Round.toRecord` / `Round.replay`

### ボットと道具

- ボット（`basic` / `standard` / `strong`）: 向聴数と受け入れで打牌、立直への守備、役が見込める鳴き。strong は残り枚数と先読みで打牌し、手の高さと危険度で押し引きする（`visibleCounts` で見えている牌を数える）
- コマンドライン: `score`・`shanten`・`play`（観戦）・`game`（ボット3人と対局）
- そのまま動かせるサンプル（`examples/`）と、ブラウザで試せるページ（`playground/`）
- 日本語の表示（`formatScore` / `formatShanten` / `formatRoundResult`）

### 開発

- Vitest のテスト（乱数手牌による検算、ボット対局のストレステストを含む）、カバレッジの基準、ベンチマーク
- GitHub Actions で型検査・lint・テスト・ビルドと、`npm pack` した包みを入れて動かす確認
- npm 公開に向けて package.json を整理（`exports`・`files`・`repository` など。まだ公開していない）
- 迷ったことリスト（[docs/QUESTIONS.md](docs/QUESTIONS.md)）
