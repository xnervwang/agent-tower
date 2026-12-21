// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 1010,
  window: 'codex',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    /* Taken as the chat pages start: once for each setting, and only where the user has not set it. */
    check(await until(async () => (await userValue('agentTower.chat.timestamps')) === false, 15000, 300),
      'a setting of the extension Agent Tower replaces found under its older prefix codexExtras. only is carried over: codexExtras.timestamps false sets agentTower.chat.timestamps', await userValue('agentTower.chat.timestamps'));
    check(await userValue('agentTower.chat.turnFigures') === false,
      'one set under both prefixes is carried over from the newer, codexPlus.: false, not codexExtras.\'s true', await userValue('agentTower.chat.turnFigures'));
    check(await userValue('codexExtras.timestamps') === false && await userValue('codexExtras.turnFigures') === true && await userValue('codexPlus.turnFigures') === false,
      'and the old settings are left as they were', [await userValue('codexExtras.timestamps'), await userValue('codexExtras.turnFigures'), await userValue('codexPlus.turnFigures')]);
    await exec('workbench.action.openSettings', '@id:agentTower.chat.timestamps,agentTower.chat.turnFigures');
    const found = await until(() => page.evaluate(() => {
      const ed = document.querySelector('.settings-editor');
      const count = ed && ed.offsetParent && ed.querySelector('.settings-count-widget');
      return count && /^2 Settings Found$/.test(count.innerText.trim()) ? count.innerText.trim() : null;
    }), 20000, 500);
    check(!!found, 'the Settings editor finds the two', found);
    await look('cx-old-settings', { expect: 'The Settings editor in front (it may open as a box over the window), its search box holding @id:agentTower.chat.timestamps,agentTower.chat.turnFigures and 2 Settings Found. Under it two settings of Agent Tower\'s chat pages, one about showing the time of messages and one about the figures of a turn, each with an unticked checkbox and a mark that it was changed from its default. No error or warning text.' });
    await page.keyboard.press('Escape');
    if (await page.evaluate(() => { const ed = document.querySelector('.settings-editor'); return !!ed && !!ed.offsetParent; })) await exec('workbench.action.closeActiveEditor');
    await setting('agentTower.chat.timestamps', undefined);
    await setting('agentTower.chat.turnFigures', undefined);
  })(); },
};
