// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 600,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    const titleOf = () => page.evaluate(() => { const h = document.querySelector('[id="workbench.parts.sidebar"] .composite.title .title-label h2');
      return h && h.offsetParent ? h.textContent.trim() : null; });
    const title = await until(titleOf, 10000, 300);
    check(title === 'Agent Tower - Conversations', 'the side bar of the session list is titled Agent Tower - Conversations, once, with no view name after it', title);
    /* The activity bar entry's label is drawn under its badge, so the pointer is put on the middle of the entry rather
       than asked to hover the label. */
    const entryBox = await page.locator('.activitybar .action-item').filter({ has: page.locator('.action-label[aria-label^="Agent Tower - Conversations"]') }).first()
      .boundingBox().catch(() => null);
    await page.mouse.move(5, 5);
    await until(async () => !await anyHover(), 3000, 200);
    if (entryBox) await page.mouse.move(entryBox.x + entryBox.width / 2, entryBox.y + entryBox.height / 2, { steps: 4 });
    const said = (await until(() => page.evaluate(() => {
      const h = [...document.querySelectorAll('.monaco-hover, .workbench-hover')].find((e) => e.offsetParent && e.innerText.trim());
      return h ? h.innerText.trim() : '';
    }), 6000, 200)) || '';
    check(/^Agent Tower - Conversations/.test(said), 'and the hover of its activity bar entry says Agent Tower - Conversations', said);
    const barBox = await page.locator('#workbench\\.parts\\.activitybar').boundingBox().catch(() => null);
    await look('sessions-title-hover', { pointer: true, expect: 'The activity bar at the left, with the pointer on the entry of Agent Tower - Conversations. To the right of that entry, over the side bar, a hover says Agent Tower - Conversations, possibly followed by a number of conversations needing you.' },
      barBox ? { x: barBox.x, y: barBox.y, width: barBox.width + 360, height: barBox.height } : null);
    await page.mouse.move(5, 5);
    /* The buttons the looks below name, read from the bar: the navigation entries in order, then the more menu. */
    const buttons = await page.evaluate(() => [...document.querySelectorAll('[id="workbench.parts.sidebar"] .composite.title .title-actions .action-item')]
      .filter((e) => e.offsetParent).map((e) => { const a = e.querySelector('.action-label'); return a ? a.getAttribute('aria-label') || a.title || '' : ''; }));
    check(buttons.length === SESSION_TITLE_BUTTONS.length + 1 && SESSION_TITLE_BUTTONS.every((b, i) => buttons[i] === b.label || String(buttons[i]).startsWith(`${b.label} (`)) && /\bmore\b/i.test(buttons[buttons.length - 1] || ''),
      `the title bar shows the ${SESSION_TITLE_BUTTONS.length} buttons package.json puts there (${SESSION_TITLE_BUTTONS.map((b) => b.label).join(', ')}), in that order, and then the more menu`, buttons);
    await look('sessions-title-dark', { expect: `The top line of the side bar in a dark theme: the title Agent Tower - Conversations (in capitals or not, as the theme draws it) once, with nothing such as ": Conversations" after it; a narrow side bar may cut the title short with an ellipsis, as the step reads the whole title from the page. Then ${SESSION_TITLE_WORDS}.` },
      page.locator('[id="workbench.parts.sidebar"] .composite.title'));
    await slTheme(THEMES.light);
    check(await titleOf() === 'Agent Tower - Conversations', 'the title is the same in a light theme', await titleOf());
    await look('sessions-title-light', { expect: `The same top line of the side bar in a light theme: Agent Tower - Conversations once, perhaps cut short with an ellipsis in a narrow side bar, dark text on a light background, and the same ${SESSION_TITLE_BUTTONS.length + 1} buttons at the right.` },
      page.locator('[id="workbench.parts.sidebar"] .composite.title'));
    await slTheme(THEMES.dark);
  })(); },
};
