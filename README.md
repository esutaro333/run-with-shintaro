# Run With Shintaro

走って、見て、残す。第三者がランナーの目線で日本の日常風景を**追体験**できる、ランニング日記 PWA。

- 計画・技術構成・画面構成: [`docs/PLAN.md`](docs/PLAN.md)
- すべて無料の技術（APIキー不要）。ビルド不要の静的ファイルだけで動きます。

## できること

| 機能 | 場所 |
|---|---|
| GPS記録（開始・一時停止・再開・終了、距離、ペース、画面スリープ防止、途中保存） | 記録タブ |
| GPX取込・書き出し（時計やStravaの記録も使える） | ホーム / ラン詳細 |
| 地図タップでコース作成・保存、コースを表示しながら走る | コースタブ |
| 過去ランの比較（ペース・距離の推移、2本の差、自己ベスト、コースで絞込） | 比較タブ |
| 写真の複数追加。EXIFの位置→撮影時刻の順で経路に自動配置。なければ地図で手動配置 | ラン詳細 |
| **追体験**：経路アニメーション、撮影地点で写真をフェード＋ゆっくりズーム、経過時間・距離・コメント | 共有ページ |
| プライバシーゾーン（自宅周辺の経路と写真を非公開）、公開前確認、EXIF削除 | 設定 / 公開前の確認 |
| 共有URL（GitHubに1コミットで公開、またはZIP） | 公開前の確認 |
| 動画書き出し（実験的。Chrome は MP4、他は WebM。横16:9 / 縦9:16） | 公開前の確認 |
| 日本語 / English | 右上 |
| オフライン動作、ホーム画面に追加 | PWA |

## 動かす

```bash
cd run
python3 -m http.server 8765     # http://localhost:8765/
```

位置情報・Service Worker は **HTTPS か localhost** でしか動きません。スマホで使うには HTTPS で配信してください。

## 公開先

**https://esutaro333.github.io/run-with-shintaro/** （公開リポジトリ `esutaro333/run-with-shintaro` の `main` を GitHub Pages で配信）

## 公開（ホスティング）

アプリも共有ページも静的ファイルです。`run/` フォルダをそのまま置けば動きます。

| 方法 | 費用 | メモ |
|---|---|---|
| GitHub Pages（**公開**リポジトリ） | 無料 | 最も簡単。このリポジトリは非公開なので、Pagesを使うには公開リポジトリに置くか有料プランが必要 |
| Cloudflare Pages | 無料 | 非公開リポジトリのままでも可。push するたびに自動デプロイ |
| Netlify / Vercel | 無料枠 | 同上 |

### 共有ページの公開の流れ

1. 設定 → 公開先（GitHub）に、オーナー・リポジトリ・ブランチ・保存フォルダ（`shares`。初期値で入力済み）・トークン・公開サイトのURLを入力
   - トークンは **Fine-grained personal access token**、対象リポジトリだけ、権限は *Contents: Read and write*
   - トークンはこの端末の localStorage にだけ保存されます（バックアップにも含めません）
2. ラン詳細 → 公開・共有 → 内容を確認 → **GitHubに公開**
3. `shares/<ランダムID>/share.json` と写真が1コミットで追加され、ホスティングが再デプロイされると `https://…/share.html?id=<ID>` で誰でも見られます
4. もう一度公開すると同じURLが更新されます。「公開を取り消す」で削除コミット

GitHub を使わない場合は **ZIPでダウンロード** → 中身を `shares/` に置いてください。

## プライバシー

- データは端末内（IndexedDB）にだけ保存。公開ボタンを押すまでどこにも送りません
- プライバシーゾーン内の経路点は公開データから削除。途中で横切った場合も線をつながず分割
- ゾーン内の写真は自動的に非公開。公開写真は再エンコードしてEXIF（位置情報含む）を削除
- 公開データには時刻（何時に走ったか）を含めません。日付も非公開にできます
- 共有IDは推測困難なランダム文字列（`noindex` 指定）

## テスト

```bash
cd run
npm test                 # ロジックの単体テスト（node --test）
npm run serve &          # 別ターミナルでも可
npm run e2e              # Playwright による画面テスト（29項目）。node test/e2e.cjs all で動画書き出しも
```

E2E は地図タイルの代わりにテスト用画像を返します（テスト環境から地図サーバーに出られないため）。

## 構成

```
run/
  index.html            アプリ（ハッシュルーター）
  share.html            共有ページ（Leafletを読み込まない軽量ページ）
  manifest.webmanifest, sw.js, icons/
  css/                  base（デザイン基盤）/ app / share
  js/
    geo.js              距離・ペース・補間・簡略化（純粋関数）
    privacy.js          プライバシーゾーン
    photo-link.js       写真と経路の紐付け
    share-core.js       公開データの生成（公開前確認と同じデータ）
    replay/timeline.js  再生時刻 → 状態（決定的）
    replay/renderer.js  1フレーム描画（Canvas）
    replay/player.js    画面再生 / replay/exporter.js 動画書き出し
    tracker.js          GPS記録   photos.js 写真取込   publish.js 公開   db.js IndexedDB
    views/              各画面
  vendor/               Leaflet 1.9.4（BSD-2）, exifr 7.1.3（MIT）
  shares/               公開された共有データ
  test/                 単体テスト・E2E・テスト用画像
```

### MP4 出力の拡張ポイント
`renderFrame(ctx, timeline, t, assets)` は時刻 `t` だけで絵が決まるため、`replay/exporter.js` を WebCodecs `VideoEncoder` + MP4 muxer に差し替えれば、実時間より速いオフライン書き出しにできます（他のファイルは変更不要）。

## 更新するとき
`sw.js` の `VERSION` を上げると、利用者の端末のキャッシュが新しい版に入れ替わります。新しいJS/CSSを追加したら `SHELL` にも追記してください（`npm test` が漏れを検出します）。

## 地図・ライセンス
地図: [地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)（国土地理院）/ © OpenStreetMap contributors。どちらも無料・キー不要（出典表示が必要で、アプリ内に表示しています）。
