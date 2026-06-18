# Road to 2026: SAMURAI BLUE Qualification Story Map

MapLibre GL JS と OpenFreeMap を使った、静的な3Dストーリーテリングマップです。

テーマは「日本代表の2026年W杯出場への軌跡」。過去のW杯出場史、2026年W杯アジア予選、出場決定シーン、エンディングまでを、3D地図・カメラ移動・Orbit演出・ルート線・マーカー・サイドパネルで見せるプロトタイプです。

## Features

- MapLibre GL JS による3D地図表示
- OpenFreeMap の地図スタイルを使用
- 3D建物レイヤー表示
- 29シーン構成のストーリーテリング
- 過去W杯出場史シーン
- 2026年W杯アジア2次予選・最終予選シーン
- 出場決定シーンのクライマックス演出
- 前へ / 次へ / 再生・停止ボタン
- 自動再生
- シーンごとのカメラ移動とOrbit回転
- 次シーンのプリロード
- 白画面対策の二段階カメラ移動
- 試合会場マーカー
- 勝敗・特殊シーン・出場決定のマーカー色分け
- 全体ルート線と通過済みルート線
- サイドパネルのシーン別表示
- 得点者リストのタイムライン風表示
- レスポンシブ対応

## File Structure

```txt
/
├── index.html
├── css/
│   └── style.css
├── js/
│   └── main.js
├── data/
│   └── scenes.js
└── README.md
```

## How to Run Locally

ビルドツールは不要です。静的ファイルだけで動作します。

```bash
python3 -m http.server 8000
```

ブラウザで以下を開きます。

```txt
http://127.0.0.1:8000/
```

`index.html` を直接開くこともできますが、ブラウザの制約を避けるため、ローカルHTTPサーバー経由での確認を推奨します。

## GitHub Pages Deployment

このリポジトリは静的サイト構成なので、そのまま GitHub Pages に配置できます。

1. このファイル構成のままGitHubリポジトリへpushする
2. GitHubのリポジトリ設定を開く
3. `Settings` → `Pages`
4. `Deploy from a branch` を選択
5. `main` ブランチの `/root` を公開対象にする

APIキーは不要です。

## 公開URL

```txt
https://ユーザー名.github.io/リポジトリ名/
```

公開後、上記を実際のGitHub Pages URLに置き換えてください。

## GitHub Pages 公開前チェック

- [ ] `index.html` がリポジトリルートにある
- [ ] CSS/JS/data のパスが相対パスになっている
- [ ] `data/scenes.js` が `js/main.js` より先に読み込まれている
- [ ] ブラウザコンソールに致命的エラーがない
- [ ] 地図が表示される
- [ ] 3D建物が表示される
- [ ] 自動再生が動く
- [ ] マーカーとルート線が表示される
- [ ] 出場決定シーンが特別表示される
- [ ] スマホ幅でも閲覧できる
- [ ] MapLibre / OpenStreetMap / OpenFreeMap の著作権表示が残っている

## Scene Data

シーンデータは [data/scenes.js](data/scenes.js) に定義されています。

各シーンは、おおむね以下の情報を持ちます。

```js
{
  id: "scene-id",
  type: "match",
  phase: "アジア最終予選",
  title: "シーンタイトル",
  subtitle: "サブタイトル",
  description: "説明文",
  date: "YYYY-MM-DD",
  opponent: "対戦相手",
  score: "日本 2-0 バーレーン",
  venue: "会場名",
  city: "都市名",
  country: "国名",
  center: [lng, lat],
  zoom: 15,
  pitch: 58,
  bearing: -20,
  orbitDegrees: 60,
  orbitDuration: 8000,
  scorers: [],
  highlight: false,
  specialStyle: null,
  popup: true
}
```

## Main Implementation

[js/main.js](js/main.js) がアプリケーションの中心です。

主な役割:

- MapLibre地図の初期化
- OpenFreeMapスタイルの読み込み
- 3D建物レイヤーの追加
- シーン遷移制御
- 二段階カメラ移動
- タイル読み込み待ち
- Orbit演出
- 次シーンプリロード
- 自動再生制御
- ルート線と通過済みルートの更新
- マーカー生成と現在シーン強調
- サイドパネルとポップアップ更新

## Design Notes

- 基調色は日本代表を意識した深い青
- アクセントに明るい青
- 出場決定シーンは金色で強調
- 不開催シーンは紫系アクセント
- 敗戦は赤、引き分けはグレーで表現
- 地図を主役にするため、UIは左側パネルと小さなポップアップに集約

## Data and Accuracy Notes

緯度経度や会場位置はプロトタイプ用の代表値です。
必要に応じて、OpenStreetMap上の実際のスタジアム位置に合わせて微調整してください。

## Credits

- Map rendering: [MapLibre GL JS](https://maplibre.org/)
- Map style and tiles: [OpenFreeMap](https://openfreemap.org/)
- Map data: OpenStreetMap contributors

MapLibre / OpenFreeMap / OpenStreetMap の著作権表示は、地図上に表示される既定の attribution を維持しています。
