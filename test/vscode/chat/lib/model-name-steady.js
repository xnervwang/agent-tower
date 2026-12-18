// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words on the model button while Claude Code turns run, for test/vscode/chat/run.js, on the stand-in claude
 * program (lib/t3-replies-common.js) with the profile claude-figures-window. That profile answers as Claude Code does
 * on Amazon Bedrock for a model that the settings name with the [1m] mark and that the program applies in full without
 * it: each turn names the model with the mark, and once the turn has ended the program's options name it without.
 * After a first turn the button is read every 100ms through two more turns and after them; its words and the model it
 * names (data-current) stay the same throughout, and its words are never cut. The channel setting and the tab are put
 * back as they were.
 */
const common = require('./t3-replies-common');

const PROFILE = 'claude-figures-window';

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { check, until, sleep, shot } = t;
  const c = await common.open(t, 'model-name-steady', { CLAUDE_STAND_IN_PROFILE: PROFILE });
  if (!c) return;
  try {
    const pill = () => c.f.evaluate(() => {
      const b = document.getElementById('model');
      const n = b && b.querySelector('.model-name');
      return { words: b ? b.innerText.replace(/\s+/g, ' ').trim() : '', current: b ? b.dataset.current || '' : '', status: document.body.dataset.status || '',
        cut: !!n && n.scrollWidth > n.clientWidth + 1 };
    });
    /* Runs turn `n`, which asks for a one-word reply, and reads the button every 100ms until the page has been idle for
       2.5s. */
    const turn = async (n, seen) => {
      await c.send(`Reply with the single word STEADY${n}`);
      const end = Date.now() + 30000;
      let ran = false, idleAt = 0;
      while (Date.now() < end) {
        const p = await pill().catch(() => null);
        if (p) {
          if (seen) seen.push(p);
          if (p.status !== 'idle') { ran = true; idleAt = 0; } else if (ran) { idleAt = idleAt || Date.now(); if (Date.now() - idleAt > 2500) break; }
        }
        await sleep(100);
      }
      return ran && !!(await c.ended(`STEADY${n}`, 10000));
    };
    check(await turn(1), 'a first turn runs and ends');
    const before = await pill();
    check(!!before.words && !!before.current && !/Loading/.test(before.words), 'after it the model button shows a model\'s name', before);
    const seen = [before];
    for (const n of [2, 3]) check(await turn(n, seen), `turn ${n} runs and ends`, seen.slice(-2));
    const words = [...new Set(seen.map((p) => p.words))];
    const models = [...new Set(seen.map((p) => p.current))];
    check(seen.some((p) => p.status !== 'idle'), 'the button was read while the turns ran', seen.length);
    check(words.length === 1, `the model button's label stays "${before.words}" through two turns that name the model with the [1m] mark and after them`, { before, words });
    check(models.length === 1, 'and the model it names stays the same', { before: before.current, models });
    check(!seen.some((p) => p.cut), 'its label is never cut short', seen.filter((p) => p.cut).slice(0, 2));
    await shot('model-name-steady-01-dark', { features: ['model-name-steady'], part: common.EDITOR,
      expect: `A Claude Code chat tab after three short turns: your messages "Reply with the single word STEADY1" to "STEADY3", each with its one-word reply. Under the message box the model button reads "${before.words}" in full beside the other buttons of the row, none of them overlapping.` });
  } finally {
    await c.close();
  }
}

module.exports = { run };
