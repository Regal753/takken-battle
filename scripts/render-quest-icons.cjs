"use strict";

// ホームと同じ案内役を、端末側で角を丸められる正方形のアイコンに書き出す。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

async function main() {
  const root = path.resolve(__dirname, "..");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const guide = html.match(/<symbol id="q-guide"[\s\S]*?<\/symbol>/)?.[0];
  assert.ok(guide?.includes('id="q-guide-face"'), "the guide must contain a reusable face");
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.TAKKEN_CHROME_PATH ? { executablePath: process.env.TAKKEN_CHROME_PATH } : { channel: "chrome" })
  });
  try {
    const page = await browser.newPage({ deviceScaleFactor: 1 });
    await page.setContent(`<!doctype html><style>body{margin:0;background:#d7f8ff}svg{display:block}</style>
      <svg width="100%" height="100vh" viewBox="27 6 136 136" xmlns="http://www.w3.org/2000/svg">
        <defs>${guide}</defs>
        <use href="#q-guide-face"/>
      </svg>`);
    for (const size of [180, 192, 512]) {
      await page.setViewportSize({ width: size, height: size });
      const png = await page.screenshot();
      assert.equal(png.readUInt32BE(16), size);
      assert.equal(png.readUInt32BE(20), size);
      assert.ok(png.length > 3000, "empty icon");
      fs.writeFileSync(path.join(root, "assets", `quest-icon-${size}.png`), png);
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
