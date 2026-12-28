// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 1040,
  window: 'codex',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    const id = await cxStart('Watch the nightly build');
    if (!check(!!id, 'a Codex conversation is started in a tab and its turn ends', await cxConvs())) return;
    await showSessions('agentTower.sessions');
    setWakeup(id, 60, Date.now());
    /* The pill under the box of a conversation that only a wake-up is left in: the theme's orange, as on the other
       pages, not the Codex page's green, which is for work that runs; and the theme's grey at 0.4 for a pill with
       nothing left (data-dot set to idle for that reading, the page's own value put back after it). */
    const tab = await cxPage('editor', id).catch(() => null);
    const pillDot = () => tab.evaluate(() => {
      const b = document.getElementById('background');
      const s = b && b.querySelector('summary');
      if (!s || b.hidden) return null;
      const probe = document.createElement('i');
      document.body.append(probe);
      const tone = (v) => { probe.style.background = v; return getComputedStyle(probe).backgroundColor; };
      const orange = tone('var(--vscode-charts-orange)');
      const grey = tone('var(--vscode-descriptionForeground)');
      probe.remove();
      const read = () => { const c = getComputedStyle(s, '::before'); return { color: c.backgroundColor, opacity: c.opacity }; };
      const r = { dot: b.dataset.dot, text: s.textContent.trim(), ...read(), orange, grey };
      const was = b.dataset.dot;
      b.dataset.dot = 'idle';
      r.idle = read();
      b.dataset.dot = was;
      return r;
    });
    const timer = tab ? await until(async () => { const r = await pillDot(); return r && r.dot === 'timer' && /\b1 timer\b/.test(r.text) ? r : null; }, 15000, 250) : null;
    check(!!timer && timer.color === timer.orange && timer.color !== 'rgb(34, 197, 94)',
      'the pill of the conversation with only its wake-up left says 1 timer and its dot is the theme\'s orange, not green', timer || (tab && await pillDot()));
    check(!!timer && timer.idle.color === timer.grey && timer.idle.opacity === '0.4',
      'with nothing left its dot is the theme\'s grey at 0.4, not green', timer && timer.idle);
    await clearToasts();
    await start('agentTower.chat.archiveConversation', id);
    const ask = await dialogWith(ARCHIVE_ASK);
    check(!!ask && ask.text.includes(ARCHIVE_DETAIL) && ask.buttons.includes('Archive and remove') && ask.buttons.includes('Cancel'),
      'archiving the idle conversation with a wake-up asks first, in the words of Codex\'s header for a chat with a scheduled task, with Archive and remove and Cancel', ask || await dialog());
    await look('cx-archive-wakeup-ask', { expect: `A dialog in the middle of the window with a warning icon: ${ARCHIVE_ASK} in bold, under it ${ARCHIVE_DETAIL} and the buttons Archive and remove and Cancel. No other text cut off.` },
      page.locator('.monaco-dialog-box').first());
    await dialogPress('Cancel');
    await sleep(1500);
    check(fs.existsSync(wakeupFile(id)) && !((await cxRow(id)) || {}).archived, 'Cancel leaves the wake-up and does not archive the conversation', await cxRow(id));
    await start('agentTower.chat.archiveConversation', id);
    if (!check(!!await dialogWith(ARCHIVE_ASK), 'asked again', await dialog())) return;
    await dialogPress('Archive and remove');
    check(!!await until(() => !fs.existsSync(wakeupFile(id)), 10000, 250), 'Archive and remove removes the wake-up');
    const archived = await cxRowWait(id, (r) => r.archived, 15000);
    check(!!archived, 'and the session list shows the conversation under Archived', archived || await cxRow(id));
    await slOpen('Archived sessions').catch(() => {});
    await cxRest();
    const shown = { away: await slOutOfView(['Archived sessions'], ['Watch the nightly build']), hover: await slHoverUp() };
    check(!shown.away.length && !shown.hover, 'the ARCHIVED SESSIONS band and the archived row are in view for the picture, with no hover box over the list', shown);
    await look('cx-archive-wakeup-done', { expect: `The Conversations side bar with its ARCHIVED SESSIONS section open, holding Watch the nightly build with ${CX_LETTER}.` }, sidebarBox());
  })(); },
};
