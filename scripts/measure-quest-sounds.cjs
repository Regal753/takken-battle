"use strict";

// 実際の操作イベントから音を合成し、端末のスピーカーを使わずに確認する。
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");

async function measure(browser, sampleRate) {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  try {
    await page.addScriptTag({ path: path.resolve(__dirname, "../feel.js") });
    return await page.evaluate(async (rate) => {
      const feel = window.TAKKEN_FEEL;
      window.TAKKEN_ANSWER_CHECK = { isOn: () => true };
      let current;
      window.AudioContext = function () {
        current = new OfflineAudioContext(1, rate, rate);
        return current;
      };
      const rows = {};
      async function render(name, act) {
        current = null;
        act();
        if (!current) throw new Error(name + " did not schedule any sound");
        const samples = (await current.startRendering()).getChannelData(0);
        let peak = 0;
        let last = 0;
        for (let i = 0; i < samples.length; i++) {
          const level = Math.abs(samples[i]);
          if (!Number.isFinite(level)) throw new Error("invalid sample in " + name);
          peak = Math.max(level, peak);
          if (level > 0.00032) last = i + 1;
        }
        if (name) rows[name] = { ms: Math.ceil(last * 1000 / rate), peakDb: +(20 * Math.log10(peak)).toFixed(1) };
      }
      const answer = (options) => () => feel.onAnswer({ correct: true, combo: 1, today: "2026-12-31", ...options });
      const next = () => document.querySelector(".feel-result-continue").click();
      await render("select", feel.onSelect);
      await render("correct", answer());
      await render("wrong", answer({ correct: false, combo: 0 }));
      await render("combo5", answer({ combo: 5 }));
      await render("combo10", answer({ combo: 10 }));
      // 宝箱は通常の正解音との重なりも含めて測る。
      await render("correctWithChest", answer({ chestOpened: true }));
      await render(null, answer({ questComplete: true }));
      await render("streak", () => feel.finishResult());
      await render("fanfare", next);
      next();
      for (let i = 1; i <= 3; i++) await render(null, answer({ combo: i, questComplete: i === 3 }));
      await render("perfect", () => feel.finishResult());
      next();
      // 最初の2打を聴いてすぐ進む。未再生の連続音・宝箱が次問に残らないこと。
      for (const options of [{ combo: 10 }, { chestOpened: true }, { correct: false, combo: 0 }]) {
        answer(options)();
        const ctx = current;
        const paused = ctx.suspend(.14);
        const rendering = ctx.startRendering();
        await paused;
        const at = Math.round(ctx.currentTime * rate);
        feel.finishResult(false);
        await ctx.resume();
        const pcm = (await rendering).getChannelData(0);
        if (!pcm.subarray(at - 512, at).some(v => Math.abs(v) > .001)) throw new Error("no sound before advance");
        const silentAt = at + Math.ceil(rate * .03);
        if (!pcm.subarray(at, silentAt).some(v => Math.abs(v) > .0001)) throw new Error("hard cut");
        if (!pcm.subarray(silentAt).every(v => v === 0)) throw new Error("sound leaked into next question");
      }
      current = null;
      feel.toggleSound();
      feel.onSelect();
      answer()();
      if (current) throw new Error("muted actions created an audio context");
      return rows;
    }, sampleRate);
  } finally {
    await page.close();
  }
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.TAKKEN_CHROME_PATH ? { executablePath: process.env.TAKKEN_CHROME_PATH } : { channel: "chrome" })
  });
  try {
    for (const rate of [44100, 48000, 96000]) {
      const row = await measure(browser, rate);
      for (const [name, sound] of Object.entries(row)) {
        assert.ok(sound.peakDb > -35 && sound.peakDb < -3, name + " must be audible with headroom");
        assert.ok(sound.ms > 25 && sound.ms < 950, name + " should decay within the capture");
      }
      assert.ok(row.select.ms < 100 && row.combo10.ms > row.combo5.ms && row.combo5.ms > row.correct.ms);
      assert.ok(row.perfect.ms > row.fanfare.ms);
      console.log(JSON.stringify({ rate, ...row }));
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
