// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 550,
  window: 'main',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    await clearToasts();
    await viaUi('agentTower.chooseTokenMode', () => entryLoc('tokenMode').click());
    const rows = await pickRows();
    check(!!rows && sameList(rows.map((r) => r.label), ['Interface features', 'Essential features', 'All features', 'Custom'])
      && /no tokens/.test(rows[0].text) && /current/.test(rows[2].text), 'a click on it lists the four modes, Interface saying it costs no tokens and All marked current', rows);
    const cut = await page.evaluate(() => [...document.querySelectorAll('.quick-input-widget .quick-input-list .monaco-list-row')]
      .filter((r) => [...r.querySelectorAll('*')].some((e) => getComputedStyle(e).textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1))
      .map((r) => r.innerText.replace(/\s+/g, ' ').trim()));
    check(!cut.length, 'each mode\'s line saying what it adds fits in the list, none cut short', cut);
    /* VS Code cuts the box's placeholder at its edge with no ellipsis: its words, in the box's font, fit its width. */
    const room = await page.evaluate(() => {
      const i = document.querySelector('.quick-input-widget .quick-input-box input');
      if (!i) return null;
      const c = getComputedStyle(i), x = document.createElement('canvas').getContext('2d');
      x.font = c.font;
      return { text: i.placeholder, need: Math.ceil(x.measureText(i.placeholder).width), have: Math.floor(i.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight)) };
    });
    check(!!room && !!room.text && room.need <= room.have, 'the words in the list\'s box fit it whole', room);
    await look('token-mode-list', { toasts: true, expect: 'A list at the top of the window titled Token mode with Interface features (no tokens), Essential features, All features (default, with a tick and current) and Custom, each with a line under it saying what it adds. No line ends in an ellipsis. The box at the top of the list reads, in grey, a whole sentence ending in the agent\'s context, not cut off at its right edge.' },
      page.locator('.quick-input-widget'));
    await pick('Interface features');
    check(!!await until(async () => (await userValue('agentTower.tokenMode')) === 'interface', 5000, 200), 'picking Interface features sets the mode');
    check(!!await until(async () => { const e = await entry('tokenMode'); return e && e.text === 'Token mode: Interface'; }, 5000, 200), 'and the entry says Interface', await entry('tokenMode'));
    check(!!await tipIs(tipFor('Interface features', [], [...ALL_FEATURES, ...PLUGIN_NOTES, 'skill search'])), 'and its hover says it adds nothing and lists every feature under Left out', await tip());
    await unhover();
    await clearToasts();
    await viaUi('agentTower.chooseTokenMode', () => entryLoc('tokenMode').click());
    await pickRows();
    await pick('Essential features');
    check(!!await until(async () => { const e = await entry('tokenMode'); return e && e.text === 'Token mode: Essential'; }, 5000, 200), 'choosing Essential features the same way shows Essential', await entry('tokenMode'));
    check(!!await tipIs(tipFor('Essential features', [...ALL_FEATURES.slice(0, 2), ...PLUGIN_NOTES, SEARCH_AUTO], ALL_FEATURES.slice(2))), 'with the work plan, the time-zone note, the plugin\'s notes and skill search only', await tip());
    await unhover();
    await setting('agentTower.tokenMode', 'all');
    check(!!await until(async () => { const e = await entry('tokenMode'); return e && e.text === 'Token mode: All'; }, 5000, 200), 'and the entry follows the setting changed by hand back to All', await entry('tokenMode'));
  })(); },
};
