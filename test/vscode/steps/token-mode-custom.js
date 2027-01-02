// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 560,
  window: 'main',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    try {
      await clearToasts();
    await viaUi('agentTower.chooseTokenMode', () => entryLoc('tokenMode').click());
      await pickRows();
      await pick('Custom');
      check(!!await until(async () => (await userValue('agentTower.tokenMode')) === 'custom', 5000, 200), 'picking Custom sets the mode');
      const settings = await until(async () => {
        const x = await page.evaluate(() => {
          const ed = document.querySelector('.settings-editor');
          if (!ed || !ed.offsetParent) return null;
          const q = ed.querySelector('.settings-header .suggest-input-container .view-lines');
          const count = ed.querySelector('.settings-count-widget');
          return { query: q ? q.innerText.replace(/\u00a0/g, ' ').trim() : '', found: count ? count.innerText.trim() : '' };
        });
        return x && x.found === `${CHAT_SWITCHES.length} Settings Found` && x;
      }, 20000, 500);
      check(!!settings && settings.query === `@id:${CHAT_SWITCHES.join(',')}`,
        `and opens the Settings editor on the ${CHAT_SWITCHES.length} feature settings of the chat pages`, settings || await page.evaluate(() => !!document.querySelector('.settings-editor')));
      await look('token-mode-custom', { expect: `The Settings editor in front (it may open as a box over the window), its search box holding @id: followed by agentTower.chat setting ids (the end of the box may cut the last of them off), ${CHAT_SWITCHES.length} Settings Found, and below it settings of Agent Tower's chat pages, each a ticked checkbox: the conversation brief, the work plan, a time-zone setting for each of Claude Code, Codex and OpenCode, the wake-ups and detached-command notices of Codex and of OpenCode, Claude Code's notices about background work, and the one that lets conversations register the files, folders and worktrees they make, in the Settings editor's order; in a short window the last of them are below the picture.` });
      /* The Settings editor opens either as an editor or as a box over the window; either way, hovering the status bar
         does nothing until it closes. Escape closes the box. An editor stays open, and is closed as the active editor
         only while it still shows. */
      await page.keyboard.press('Escape');
      if (await page.evaluate(() => { const ed = document.querySelector('.settings-editor'); return !!ed && !!ed.offsetParent; })) await exec('workbench.action.closeActiveEditor');
      await openNotes();
      check(!!await tipIs(tipFor('Custom', [...ALL_FEATURES, ...PLUGIN_NOTES, SEARCH_AUTO], [])), 'in Custom, with every feature setting at its default, the hover lists every feature', await tip());
      /* Codex's wake-ups off and OpenCode's on: the hover names the agent of each (src/token-choice.js). */
      await setting('agentTower.chat.codex.wakeUps', false);
      const ocOnly = ALL_FEATURES.map((f) => (f === 'wake-ups' ? 'wake-ups (Agent Tower for OpenCode)' : f));
      check(!!await tipIs(tipFor('Custom', [...ocOnly, ...PLUGIN_NOTES, SEARCH_AUTO], ['wake-ups (Agent Tower for Codex)'])),
        'and a feature turned off there for one agent is left out for that agent and kept for the other', await tip());
      await unhover();
    } finally {
      await setting('agentTower.chat.codex.wakeUps', undefined);
      await setting('agentTower.tokenMode', undefined);
    }
    check(!!await until(async () => { const e = await entry('tokenMode'); return e && e.text === 'Token mode: All'; }, 5000, 200), 'with the setting removed the mode is All, the default', await entry('tokenMode'));
    await openNotes();
  })(); },
};
