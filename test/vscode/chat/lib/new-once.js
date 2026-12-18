// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window step new-once, on the fake backend: one click on the session list's New bar starts one conversation of the
 * chat's source. New in tab clicked once adds one conversation; clicked twice in a row, as a double click, it still adds
 * one, not a second that opens over the first and leaves the first empty. Counted from the conversations the backend
 * lists, a moment after the tab opened. The conversations made are deleted at the end.
 */
const sessionList = require('./session-list');

/* t: { page, call, ext, check, until, sleep } */
async function run(t) {
  const { call, ext, check, until, sleep } = t;
  const h = sessionList.create(t);
  const ids = async () => (await ext('return (await api.test.sessions()).map((s) => s.id);')) || [];
  const made = [];
  try {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;');
    check(!!(await h.show()), 'the session list is shown for the New bar checks');
    if (!h.sl) return;
    /* The New bar's agent: the chat's source, which names itself after the extension (chat/src/brand.js displayName). */
    const label = (await ext('return api.test.source.label;').catch(() => '')) || 'Agent Tower';
    await h.sl.locator('.sl-new-agent').click();
    const agents = await h.menu();
    if (agents) await h.item(label).click().catch(() => {});
    else await t.page.keyboard.press('Escape');
    await until(() => h.sl.evaluate((l) => ((b) => (b.getAttribute('aria-label') || b.title).includes(`start in ${l}.`))(document.querySelector('.sl-new-agent')), label), 5000);
    const half = h.sl.locator('.sl-new-half[data-where="tab"]');

    /* Clicks the New in tab half with `act`, waits for a new conversation in front and then a moment for any other
       the click started; the conversations it added. */
    const added = async (act) => {
      const before = new Set(await ids());
      const was = await h.frontId();
      await act();
      const front = await until(async () => { const f = await h.frontId(); return f && f !== was && /^ses_/.test(f) ? f : null; }, 20000);
      await sleep(2500);
      const now = (await ids()).filter((id) => !before.has(id));
      made.push(...now);
      return { front, now };
    };

    const once = await added(() => half.click());
    check(!!once.front && once.now.length === 1, 'one click on New in tab starts one conversation of the chat\'s source', once);
    const twice = await added(() => half.dblclick());
    check(!!twice.front && twice.now.length === 1 && twice.now[0] === twice.front,
      'a double click on New in tab starts one conversation too, the one it opens in front', twice);
  } finally {
    for (const id of made) {
      await h.close(id).catch(() => {});
      await ext('return api.test.source.runSessionAction("delete", [arg], {});', id).catch(() => {});
    }
    await sleep(300);
  }
}

module.exports = { run };
