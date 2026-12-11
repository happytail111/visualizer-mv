# DAW MV STUDIO // 3D + 2D Accumulation Timeline

DAWのように**トラック × ブロック（クリップ）**でMVを構成し、各ブロックに「四角を動かす」ような単純処理から「p5風の画面蓄積」「Three.jsの3D空間」「自作の複雑な関数」まで自由に設定できる制作環境です。

## 構成

- `src/engine/timeline.js` — 固定60fpsクロック・状態保存可能なシード付き乱数・1秒ごとの自動スナップショットキャッシュ（巻き戻し完全一致）
- `src/engine/daw.js` — トラック（`M`/`S`対応）・ブロック評価・Three.jsオブジェクト自動マウント管理
- `src/engine/p5lite.js` — p5風の2D描画＆数学ヘルパー
- `src/engine/stage3d.js` — Canvas 2D とピクセル同期する Three.js 3Dステージ
- `src/blocks.js` — 再利用できるブロック関数ライブラリ（蓄積・2D・3D・FX）
- `src/arrangement.js` — **MV本体のタイムライン定義**（ここにトラックとブロック関数を並べる）
- `src/studio.js` / `src/index.html` — スマホタッチ対応DAWタイムラインUI・ブロックインスペクタ・クイック追加

## ブロックの書き方例 (`src/arrangement.js`)

```js
{
  id: "my-custom-block",
  name: "MY EFFECT",
  start: 2.0,       // 開始秒（または B(4) で拍指定）
  duration: 4.0,    // 長さ（秒）
  mode: "2d",       // "acc"（蓄積）| "2d" | "3d" | "hybrid" | "fx"
  color: "#E53524",
  fn({ g, three, u, t, localFrame, store, rng, theme, width, height }) {
    // 任意の自作コードを記述（u は 0.0 -> 1.0 のブロック内進行度）
  },
}
```

## 公開URL

https://happytail111.github.io/visualizer-mv/
