# HYBRID 3D + 2D ACCUMULATION MV ENGINE

Three.js（3D WebGL）＋ Canvas 2D（p5風の蓄積描画＆グラフィック）の2層ハイブリッド構成で、**決定論的な時間 `t` ＋ スナップショットキャッシュによる巻き戻し対応の蓄積表現**を実現するMV制作基盤です。

## 構成

- `src/engine/timeline.js` — 固定60fpsステップ・シード付きPRNG・1秒ごとの自動スナップショットキャッシュ（巻き戻しでもビット単位で完全再現）
- `src/engine/p5lite.js` — p5風の軽量2D描画・数学ヘルパー（`circle`, `rect`, `line`, `triangle`, `cross`, `noise2D`, `map`, `easeOutExpo` など）
- `src/engine/stage3d.js` — Canvas 2D とピクセル同期する Three.js 3Dステージ（正投影カメラ）
- `src/sketch.js` — **作品の本体**（`initState` / `stepAccumulation` / `setup3D` / `render3D` / `renderOverlay`）
- `src/studio.js` / `src/index.html` — スマホ対応タイムラインシーク・1フレーム送り・レイヤー切替UI
- `scripts/build.mjs` — Rollup による `docs/app.js` + `docs/index.html` ビルド（GitHub Pages 公開用）

## コマンド

```bash
npm run build
```

## ライブプレビュー（GitHub Pages）

https://happytail111.github.io/visualizer-mv/
