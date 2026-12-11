# Visualizer MV Studio

コードベースでオーディオリアクティブなMV（ミュージックビデオ）を制作し、スマートフォンからでも即座にプレビューできる開発環境です。

## 構成

- `src/config.js` — タイトル・BPM・カラーパレット・字幕タイムライン
- `src/audio.js` — Web Audio API（スマホからの音源ファイル読み込み + 内蔵デモシンセ）
- `src/scenes/index.js` — ビジュアライザーのシーン定義（Canvas 2D / WebGL GLSLシェーダー）
- `src/app.js` — 再生コントロール・アスペクト比切替（16:9 / 9:16 / 1:1）・オフライン書き出しフック
- `src/template.html` — モバイル最適化UIシェル
- `scripts/build.mjs` — 全ソースを1枚の自己完結HTML (`dist/visualizer-preview.html`) にバンドル
- `scripts/render-mp4.mjs` — Headless Chrome (+ ffmpeg) でフレーム単位の動画書き出し

## コマンド

```bash
# 単一HTMLプレビューをビルド
npm run build

# 連番フレーム / MP4書き出し（必要に応じて ffmpeg をインストール）
npm run render -- --scene neonSpectrum --duration 10 --fps 30 --aspect 16:9
```
