// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* The status bar entry while a conversation needs the user, in a light and a dark theme: no background of its own,
   its icon and words in Agent Tower's attention colour (agentTower.statusBar.attentionForeground), which is the
   theme's chart blue in both. On Light+'s blue bar, where the chart blue does not read, its icon and words keep the
   bar's own text colour (src/status-bar-ink.js). A close picture of the bar's right end in each theme is kept as
   statusbar-need-you-<theme>.png. */
module.exports = {
  order: 130,
  window: 'main',
  needs: ['question-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('question-rows');
    const read = () => page.evaluate(() => {
      const e = document.getElementById('xnervwang.agent-tower.agentTower.conversations');
      if (!e || !e.offsetParent) return null;
      const probe = document.createElement('div');
      probe.style.cssText = 'position: absolute; width: 0; height: 0; color: var(--vscode-charts-blue);';
      /* The theme's colours are set on the workbench, not on the document's body. */
      (document.getElementById('workbench.parts.statusbar') || document.body).append(probe);
      const want = { fg: getComputedStyle(probe).color };
      probe.style.color = 'var(--vscode-statusBar-foreground)';
      want.bar = getComputedStyle(probe).color;
      probe.remove();
      const label = e.querySelector('.statusbar-item-label') || e;
      return { text: e.innerText.trim(), warning: e.classList.contains('warning-kind'), error: e.classList.contains('error-kind'), bg: getComputedStyle(e).backgroundColor,
        fg: getComputedStyle(label).color, want };
    });
    try {
      for (const [key, name] of [['light', THEMES.light], ['dark', THEMES.dark], ['light-plus', 'Default Light+']]) {
        await theme(name);
        const plain = (r) => r && !r.warning && !r.error && /rgba\(0, 0, 0, 0\)|transparent/.test(r.bg);
        /* On Light+'s blue bar the bar's own text colour, elsewhere the chart blue. */
        const ink = (r) => (key === 'light-plus' ? r.want.bar : r.want.fg);
        const got = await until(async () => { const r = await read(); return r && /1 conversation needs you/.test(r.text) && plain(r) && r.fg === ink(r) ? r : null; }, 15000, 300) || await read();
        check(!!got && /1 conversation needs you/.test(got.text) && plain(got) && got.fg === ink(got),
          key === 'light-plus' ? `in ${name}, whose status bar is blue, the entry saying 1 conversation needs you has no background, its icon and words in the bar's own text colour`
            : `in ${name} the entry saying 1 conversation needs you has no background, its icon and words in the theme's chart blue`, got);
        await page.mouse.move(5, 5);
        await clearToasts();
        await sleep(400);
        const box = await entryLoc('conversations').boundingBox().catch(() => null);
        const bar = await page.locator('#workbench\\.parts\\.statusbar').boundingBox().catch(() => null);
        if (box && bar) {
          const vp = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
          const x = Math.max(0, Math.floor(box.x - 220)), y = Math.max(0, Math.floor(bar.y - 1));
          const clip = { x, y, width: Math.min(vp.width, Math.ceil(box.x + box.width + 220)) - x, height: Math.min(vp.height, Math.ceil(bar.y + bar.height + 1)) - y };
          await page.screenshot({ path: path.join(shotsDir, `statusbar-need-you-${key}.png`), clip, animations: 'disabled' }).catch(() => null);
        }
        const said = { expect: `The status bar at the bottom right in the ${name} theme: the entry with the speech-bubble icon reads 1 conversation needs you with no background of its own, ${key === 'light-plus'
          ? 'its icon and words in the bar\'s own white like the entries beside it, not blue on the blue bar' : 'its icon and words in blue'}, readable on the bar and not cut off.` };
        if (key === 'light') await look('status-need-you-light', said, page.locator('#workbench\\.parts\\.statusbar'));
        else if (key === 'dark') await look('status-need-you-dark', said, page.locator('#workbench\\.parts\\.statusbar'));
        else await look('status-need-you-light-plus', said, page.locator('#workbench\\.parts\\.statusbar'));
      }
    } finally {
      await theme(THEMES.dark);
    }
  })(); },
};
