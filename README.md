# MV Timeline Tool

Three.js（3D）＋ Canvas 2D（p5風の蓄積描画＆ライブ2D）を、DAWのように **トラック × ブロック** で並べて制御する汎用MV制作ツールです。

## 構成

- `src/engine/` — ツール本体（案件ごとに触る必要のない共通基盤）
  - `timeline.js` — 固定60fpsクロック・シード付きPRNG・1秒ごとのスナップショットキャッシュ（巻き戻し完全再現）
  - `daw.js` — トラック（`M`/`S`）・拍同期BPM・ブロック評価・Three.js自動マウント管理
  - `p5lite.js` — p5風の2D描画＆数学ヘルパー
  - `stage3d.js` — Canvas 2D とピクセル同期する Three.js 3Dステージ
- `src/blocks/index.js` — 自作ブロック関数ライブラリ
- `src/project.js` — **現在のプロジェクトファイル**（BPM・拍数・比率・背景色・トラック＆ブロック配置）
- `src/studio.js` / `src/index.html` — 最小限ライトUI（再生/停止・BPM・DAWタイムライン）

## 公開URL

https://happytail111.github.io/visualizer-mv/
