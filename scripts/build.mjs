import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const moduleFiles = [
  "src/config.js",
  "src/audio.js",
  "src/scenes/index.js",
  "src/app.js",
];

function stripModuleSyntax(code) {
  return code
    .replace(/^\s*import\s+[\s\S]*?from\s+["'][^"']+["'];?\s*$/gm, "")
    .replace(/^\s*export\s+(?=(const|let|var|function|class)\b)/gm, "");
}

const bundledJs = moduleFiles
  .map((relPath) => {
    const abs = path.join(rootDir, relPath);
    const raw = fs.readFileSync(abs, "utf8");
    return `// === ${relPath} ===\n${stripModuleSyntax(raw).trim()}\n`;
  })
  .join("\n");

const templatePath = path.join(rootDir, "src/template.html");
const template = fs.readFileSync(templatePath, "utf8");

const scriptTag = `<script>\n(() => {\n"use strict";\n${bundledJs}\n})();\n</script>`;

// 1. Antigravity in-chat artifact build (uses host theme variables & allowlisted gstatic Tailwind)
const artifactHtml = template.replace("<!-- BUNDLED_SCRIPT_PLACEHOLDER -->", scriptTag);

const distDir = path.join(rootDir, "dist");
fs.mkdirSync(distDir, { recursive: true });
const artifactOutPath = path.join(distDir, "visualizer-preview.html");
fs.writeFileSync(artifactOutPath, artifactHtml, "utf8");

// 2. Standalone Web / GitHub Pages build (includes mobile PWA meta tags, dark theme tokens & public Tailwind CDN)
const webThemeHead = `  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="theme-color" content="#070913" />
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    :root {
      --background: #070913;
      --foreground: #f1f5f9;
      --card: #101526;
      --border: #232c47;
      --primary: #00e5ff;
      --primary-foreground: #04101c;
      --secondary: #1b233a;
      --secondary-foreground: #e2e8f0;
      --muted-foreground: #94a3b8;
      --chart-1: #00f0ff;
      --chart-2: #ff2a85;
      --chart-3: #a855f7;
    }
    html, body {
      background-color: var(--background);
      color: var(--foreground);
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      -webkit-tap-highlight-color: transparent;
    }
  </style>`;

const webHtml = artifactHtml.replace(
  '  <script src="https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js"></script>',
  webThemeHead
);

const docsDir = path.join(rootDir, "docs");
fs.mkdirSync(docsDir, { recursive: true });
const webOutPath = path.join(docsDir, "index.html");
fs.writeFileSync(webOutPath, webHtml, "utf8");
fs.writeFileSync(path.join(docsDir, ".nojekyll"), "", "utf8");

console.log(`Built artifact preview: ${artifactOutPath} (${(artifactHtml.length / 1024).toFixed(1)} KB)`);
console.log(`Built GitHub Pages web: ${webOutPath} (${(webHtml.length / 1024).toFixed(1)} KB)`);
