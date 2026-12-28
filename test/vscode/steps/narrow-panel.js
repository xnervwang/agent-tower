// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 90,
  window: 'main',
  needs: ['conversation-dots'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('conversation-dots');
    await showConversations();
    const view = pane('agentTower.conversations');
    const box = await view.boundingBox();
    const sash = await view.evaluate((p) => {
      const right = p.getBoundingClientRect().right;
      const s = [...document.querySelectorAll('.part.panel .monaco-sash.vertical')].map((el) => el.getBoundingClientRect())
        .find((r) => r.height > 0 && Math.abs(r.left + r.width / 2 - right) < 8);
      return s ? { x: s.left + s.width / 2, y: s.top + s.height / 2 } : null;
    });
    if (!sash) throw new Error('no sash beside the Conversations view to narrow it with');
    await page.mouse.move(sash.x, sash.y);
    await page.mouse.down();
    await page.mouse.move(sash.x - (box.width - 230), sash.y, { steps: 10 });
    await page.mouse.up();
    await sleep(800);
    const width = Math.round((await view.boundingBox()).width);
    const long = await convRow(LONG);
    check(!!long && long.cut && long.badge === COLOUR && long.room >= 8 && long.fits,
      `narrowed to ${width} px, the long title is cut short and its bell stays whole at the row's end`, long);
    const lost = (await convRows() || []).filter((r) => r.badge && (r.room < 8 || !r.fits)).map((r) => r.title);
    check(!lost.length, 'and no other row\'s bell loses its room', lost);
    await look('narrow-panel', { expect: 'The Conversations view, narrowed to about 230 pixels. The long title ends in an ellipsis, and after it the bell is drawn whole, inside the view. The other rows with a bell keep theirs whole too.' }, view);
    await page.mouse.move(sash.x - (box.width - 230), sash.y);
    await page.mouse.down();
    await page.mouse.move(sash.x, sash.y, { steps: 10 });
    await page.mouse.up();
    await sleep(500);
  })(); },
};
