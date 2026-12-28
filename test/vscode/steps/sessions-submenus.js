// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* Row menu submenus: resting the pointer on their item opens one, leaving the item and the submenu closes it, and the
   right arrow key and Enter still open it. */
module.exports = {
  order: 710,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    const subItems = () => sl.evaluate(() => { const b = document.querySelector('.sl-ctx-sub'); return b ? [...b.querySelectorAll('.sl-ctx-item')].map((x) => x.textContent.trim()) : null; });
    const placed = () => sl.evaluate(() => {
      const sub = document.querySelector('.sl-ctx-sub'), item = document.querySelector('.sl-ctx:not(.sl-ctx-sub) .sl-ctx-open');
      if (!sub || !item) return null;
      const a = sub.getBoundingClientRect(), b = item.getBoundingClientRect();
      const covers = a.left < b.right - 2 && a.right > b.left + 2 && a.top < b.bottom && a.bottom > b.top;
      const menu = document.querySelector('.sl-ctx:not(.sl-ctx-sub)').getBoundingClientRect();
      return { inPlace: !!sub.querySelector('.sl-ctx-back'), covers, uncovered: covers ? Math.round(Math.max(a.left - b.left, b.right - a.right)) : Math.round(b.width), width: innerWidth,
        peek: Math.round(menu.right - a.right) };
    });
    const menuOn = async (title) => { await page.mouse.move(5, 5); await slRowLoc(title).click({ button: 'right' }); return slMenu(); };
    /* START is a point near the start of an item, which a submenu laid over the menu leaves in view. offBoth moves the
       pointer away from both menus without scrolling the list, which would close them. */
    const START = { position: { x: 10, y: 8 } };
    const offBoth = async () => {
      const m = await sl.locator('.sl-ctx:not(.sl-ctx-sub)').boundingBox().catch(() => null);
      const v = await sidebarBox().boundingBox().catch(() => null);
      if (!m || !v) return;
      const y = m.y - 10 > v.y + 40 ? m.y - 10 : m.y + m.height + 10;
      await page.mouse.move(m.x + 12, y, { steps: 4 });
    };
    await exec('agentTower.newSessionGroup');
    await until(() => sl.evaluate(() => !!document.querySelector('.sl-head-label.sl-editing')), 8000, 200);
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Hover group');
    await page.keyboard.press('Enter');
    await until(() => sl.evaluate(() => [...document.querySelectorAll('.sl-section[data-kind="group"] .sl-head-label')].some((x) => x.textContent === 'Hover group')), 8000, 200);
    for (const [label, want] of [['Title Color', 'Green'], ['Add to Group', 'Hover group']]) {
      await menuOn(SLT.quiet);
      await slItem(label).hover(START);
      const items = await until(subItems, 3000, 100);
      check(!!items && items.some((x) => x.includes(want)), `resting the pointer on ${label} opens its submenu`, items);
      const where = await placed();
      check(!!where && !where.inPlace && (!where.covers || where.uncovered >= 40), `${label}'s submenu sits beside the menu, or over part of it with ${label} still showing at its left`, where);
      if (label === 'Title Color') {
        await look('sessions-submenu-dark', { pointer: true, expect: 'A row\'s right-click menu in a dark theme with the pointer resting on Title Color, which is highlighted, and its submenu open: Default, then the colours Red, Blue, Green, Yellow, Purple, Orange, Pink and Cyan, each with a round swatch. The submenu sits beside the menu, or, in a side bar too narrow for that, covers the right part of the menu while the start of Title Color stays visible at its left.' },
          sidebarBox());
      }
      await offBoth();
      const shut = await until(() => sl.evaluate(() => !document.querySelector('.sl-ctx-sub') && !!document.querySelector('.sl-ctx')), 3000, 100);
      /* The menu also closes when the window loses the focus (session-list-page.js, on the window's blur), as when
         another window opens on the same screen; what is open and which has the focus tell that apart. */
      check(!!shut, `moving the pointer off both ${label} and its submenu closes the submenu and leaves the menu open`, shut ? null : {
        list: await sl.evaluate(() => ({ submenu: !!document.querySelector('.sl-ctx-sub'), menu: !!document.querySelector('.sl-ctx'), focused: document.hasFocus() })).catch((e) => String(e.message)),
        window: await page.evaluate(() => document.hasFocus()).catch((e) => String(e.message)) });
      await slClose();
    }
    await menuOn(SLT.quiet);
    /* The menu opens under the pointer, and a pointer moved out of the window leaves the page thinking it is still on
       one of the items: the next change of layout gives that item a mouseover, which takes the focus from the keys and
       closes a submenu they opened. */
    await offBoth();
    await sleep(300);
    /* A key reaches the webview a moment after page.keyboard.press() returns, so each press waits for the focus to move
       before the focused item is read again; reading at once can count one item twice and press past the item being
       looked for. */
    const focused = () => sl.evaluate(() => { const a = document.activeElement; return a && a.closest && a.closest('.sl-ctx-item') ? a.textContent.replace('›', '').trim() : ''; });
    const focusOn = async (label) => {
      for (let i = 0; i < 20; i++) {
        const at = await focused();
        if (at === label) return true;
        await page.keyboard.press('ArrowDown');
        await until(async () => (await focused()) !== at || null, 2000, 50);
      }
      return false;
    };
    const subFocus = () => sl.evaluate(() => { const b = document.querySelector('.sl-ctx-sub'); return b && b.contains(document.activeElement) ? document.activeElement.textContent.trim() : ''; });
    /* The submenu marks the row's colour, and opens on it. */
    const subTicked = () => sl.evaluate(() => { const t = document.querySelector('.sl-ctx-sub .sl-ctx-item .sl-checked'); return t ? t.closest('.sl-ctx-item').textContent.trim() : ''; });
    const onText = await focusOn('Title Color');
    await page.keyboard.press('ArrowRight');
    const byRight = await until(subFocus, 3000, 100), ticked = await subTicked();
    check(onText && !!ticked && byRight === ticked, 'the right arrow key on Title Color opens its submenu, on the colour it ticks', { byRight, ticked });
    await page.keyboard.press('ArrowLeft');
    const back = await until(() => sl.evaluate(() => !document.querySelector('.sl-ctx-sub') && document.activeElement && document.activeElement.textContent.replace('›', '').trim()), 3000, 100);
    check(back === 'Title Color', 'the left arrow key closes it again, back on Title Color', back);
    await page.keyboard.press('Enter');
    check(await until(subFocus, 3000, 100) === ticked, 'and Enter opens it as well');
    await slClose();
    await sideBarWidth(230);
    await showSessions('agentTower.sessions');
    /* The menu can open with Title Color under the pointer that right-clicked it, and the pointer stays there. Title
       Color gets the events a browser sends to an element that appears under a still pointer, from the right-click's
       own point, and its submenu has to stay closed. */
    await sl.evaluate(() => {
      window.__ctxAt = null;
      document.addEventListener('contextmenu', (e) => { window.__ctxAt = { x: e.clientX, y: e.clientY }; }, { capture: true, once: true });
    });
    await menuOn(SLT.quiet);
    const resting = await sl.evaluate(async () => {
      const at = window.__ctxAt;
      const b = [...document.querySelectorAll('.sl-ctx:not(.sl-ctx-sub) .sl-ctx-item')].find((x) => x.textContent.includes('Title Color'));
      if (!at || !b) return { ready: false, at: !!at, item: !!b };
      const o = { clientX: at.x, clientY: at.y };
      b.dispatchEvent(new MouseEvent('mouseover', Object.assign({ bubbles: true }, o)));
      b.dispatchEvent(new MouseEvent('mouseenter', o));
      b.dispatchEvent(new MouseEvent('mousemove', Object.assign({ bubbles: true }, o)));
      await new Promise((r) => setTimeout(r, 700));
      return { ready: true, sub: !!document.querySelector('.sl-ctx-sub') };
    });
    check(resting.ready && !resting.sub, 'in a narrow side bar, a right-click that leaves the pointer on Title Color opens no submenu', resting);
    await slItem('Title Color').hover(START);
    const narrow = await until(async () => { const p = await placed(); return p && p; }, 3000, 100);
    check(!!narrow && !narrow.inPlace && (!narrow.covers || narrow.uncovered >= 40), 'in a narrow side bar, resting the pointer on Title Color opens its submenu too, laid over the menu but clear of the start of Title Color', narrow);
    check(!!narrow && (!narrow.covers || narrow.peek <= 0), 'and no edge of the menu shows past the right edge of the submenu laid over it', narrow);
    await look('sessions-submenu-narrow', { pointer: true, expect: 'In a narrow side bar, a row\'s menu with the pointer on Title Color and its submenu of colours open over the right part of the menu: the first letters of Title Color, highlighted, show at the left of the submenu, as do those of the items under it.' },
      sidebarBox());
    await slItem('Pin').hover({ position: { x: 8, y: 6 } });
    check(!!await until(() => sl.evaluate(() => !document.querySelector('.sl-ctx-sub')), 3000, 100), 'and moving the pointer onto the part of another item still in view closes it');
    await slClose();
    await sideBarWidth(420);
    await slTheme(THEMES.light);
    await menuOn(SLT.quiet);
    await slItem('Add to Group').hover(START);
    await until(subItems, 3000, 100);
    await look('sessions-submenu-light', { pointer: true, expect: 'The same right-click menu in a light theme, this time on Add to Group: highlighted under the pointer, with its submenu open and listing Hover group, beside the menu or over its right part with the start of Add to Group in view.' },
      sidebarBox());
    await slClose();
    await slTheme(THEMES.dark);
    await page.mouse.move(5, 5);
    await slHead('Hover group').click({ button: 'right' });
    await slItem('Delete Group').click();
    await until(() => sl.evaluate(() => ![...document.querySelectorAll('.sl-section[data-kind="group"] .sl-head-label')].some((x) => x.textContent === 'Hover group')), 8000, 200);
  })(); },
};
