import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rollup } from "rollup";
import { nodeResolve } from "@rollup/plugin-node-resolve";
import terser from "@rollup/plugin-terser";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const docsDir = path.join(rootDir, "docs");

async function build() {
  fs.mkdirSync(docsDir, { recursive: true });

  const bundle = await rollup({
    input: path.join(rootDir, "src/studio.js"),
    plugins: [
      nodeResolve({ browser: true }),
      terser(),
    ],
  });

  const outJs = path.join(docsDir, "app.js");
  await bundle.write({
    file: outJs,
    format: "es",
    sourcemap: false,
  });
  await bundle.close();

  fs.copyFileSync(path.join(rootDir, "src/index.html"), path.join(docsDir, "index.html"));
  if (fs.existsSync(path.join(rootDir, "src/manifest.webmanifest"))) {
    fs.copyFileSync(
      path.join(rootDir, "src/manifest.webmanifest"),
      path.join(docsDir, "manifest.webmanifest")
    );
  }
  if (fs.existsSync(path.join(rootDir, "src/sw.js"))) {
    fs.copyFileSync(path.join(rootDir, "src/sw.js"), path.join(docsDir, "sw.js"));
  }
  const iconsSrc = path.join(rootDir, "src/icons");
  const iconsDst = path.join(docsDir, "icons");
  if (fs.existsSync(iconsSrc)) {
    fs.rmSync(iconsDst, { recursive: true, force: true });
    fs.cpSync(iconsSrc, iconsDst, { recursive: true });
  }
  fs.writeFileSync(path.join(docsDir, ".nojekyll"), "", "utf8");

  const dataSrc = path.join(rootDir, "data");
  const dataDst = path.join(docsDir, "data");
  if (fs.existsSync(dataSrc)) {
    fs.rmSync(dataDst, { recursive: true, force: true });
    fs.cpSync(dataSrc, dataDst, { recursive: true });
  }

  const jsKb = (fs.statSync(outJs).size / 1024).toFixed(1);
  console.log(`Built GitHub Pages bundle: docs/app.js (${jsKb} KB) + docs/index.html + docs/data/`);
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
