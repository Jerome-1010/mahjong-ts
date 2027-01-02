# npm への公開の手順（まだ公開していない）

npm のトークンをどこにも保存せず、GitHub Actions から OIDC で公開する「信頼された公開（trusted publishing）」を使う前提で準備しています。公開するかどうかは迷ったことリストの H で決めてもらう予定です。

## しくみ

- `.github/workflows/publish.yaml` を手動で実行したときだけ公開する。入力した版の番号が `package.json` の `version` と違えば止まる
- ジョブには `id-token: write` だけを足す（OIDC のトークンを npm に渡すため）。ほかは読み取りだけ
- `pnpm publish` が信頼された公開に対応しており、公開リポジトリからの公開には出どころの証明（provenance）が自動で付く（[pnpm の説明](https://pnpm.io/cli/publish)）
- pnpm は main 以外のブランチや、変更が残っている状態では公開を止める
- 公開の直前に `prepublishOnly`（型検査・Lint・テスト）が走る

## 公開する前にすること

1. 迷ったことリストの H で、名前・版数・作者名を決める
2. npmjs.com で包みの設定を開き、信頼された公開の相手として、このリポジトリと `publish.yaml` を登録する
   - npm の説明では、設定は包みの設定画面から行うので、初回の公開だけはトークンが要るかもしれない（確かめていない）。その場合は、初回だけ手元から `pnpm publish` し、その後に登録してトークンを消す
   - 登録したら、2日以内に最初の公開をしないと設定が無効になる
3. GitHub の Actions で「Publish to npm」を手動で実行し、版の番号を入れる

## 参考

- npm の説明: <https://docs.npmjs.com/trusted-publishers>（npm CLI 11.5.1 以上・Node 22.14.0 以上が要る。GitHub が用意した実行環境だけで使える）
- pnpm の説明: <https://pnpm.io/cli/publish>
