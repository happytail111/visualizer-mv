// Optional offline renderer: captures deterministic frames from dist/visualizer-preview.html
// Usage: node scripts/render-mp4.mjs --scene neonSpectrum --duration 10 --fps 30 --aspect 16:9
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function parseArgs() {
  const args = process.argv.slice(2);
  const opts = {
    scene: "neonSpectrum",
    palette: "cyber",
    aspect: "16:9",
    duration: 6,
    fps: 30,
    out: path.join(rootDir, "dist", "output.mp4"),
  };
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i]?.replace(/^--/, "");
    const val = args[i + 1];
    if (key && val !== undefined) {
      opts[key] = key === "duration" || key === "fps" ? Number(val) : val;
    }
  }
  return opts;
}

async function main() {
  const opts = parseArgs();
  const htmlPath = path.join(rootDir, "dist", "visualizer-preview.html");
  if (!fs.existsSync(htmlPath)) {
    throw new Error("Run `npm run build` first to generate dist/visualizer-preview.html");
  }

  const framesDir = path.join(rootDir, "dist", "frames");
  fs.rmSync(framesDir, { recursive: true, force: true });
  fs.mkdirSync(framesDir, { recursive: true });

  const [aw, ah] = opts.aspect.split(":").map(Number);
  const width = aw >= ah ? 1280 : 720;
  const height = Math.round(width * (ah / aw));

  // Uses Python playwright since playwright CLI is preinstalled in the VM
  const pyScript = `
import os, sys, json
from playwright.sync_api import sync_playwright

html_url = "file://" + sys.argv[1]
frames_dir = sys.argv[2]
width = int(sys.argv[3])
height = int(sys.argv[4])
duration = float(sys.argv[5])
fps = int(sys.argv[6])
scene = sys.argv[7]
palette = sys.argv[8]
aspect = sys.argv[9]

total = int(duration * fps)
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--use-gl=angle", "--use-angle=swiftshader"])
    page = browser.new_page(viewport={"width": width + 64, "height": height + 240})
    page.goto(html_url, wait_until="domcontentloaded")
    page.evaluate("([s, p, a]) => window.__MV_SET_STATE__({ sceneId: s, paletteId: p, aspect: a })", [scene, palette, aspect])
    canvas = page.locator("#mv-canvas")
    for i in range(total):
        t = i / fps
        page.evaluate("(t) => window.__MV_RENDER_FRAME__(t)", t)
        canvas.screenshot(path=os.path.join(frames_dir, f"frame_{i:05d}.png"))
    browser.close()
print(f"Rendered {total} frames to {frames_dir}")
`;

  execFileSync(
    "python3",
    ["-c", pyScript, htmlPath, framesDir, String(width), String(height), String(opts.duration), String(opts.fps), opts.scene, opts.palette, opts.aspect],
    { stdio: "inherit" }
  );

  try {
    execFileSync("which", ["ffmpeg"], { stdio: "ignore" });
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-framerate",
        String(opts.fps),
        "-i",
        path.join(framesDir, "frame_%05d.png"),
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        opts.out,
      ],
      { stdio: "inherit" }
    );
    console.log(`Encoded video: ${opts.out}`);
  } catch {
    console.log(`Frames saved in ${framesDir}. Install ffmpeg (\`sudo apt-get install -y ffmpeg\`) to encode MP4.`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
