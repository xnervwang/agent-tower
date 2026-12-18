// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The step corpus-empty-rows of test/vscode/chat/run.js, on the windows of lib/corpus-windows.js: a conversation that
 * never had a message and that no window shows is listed neither in the session list nor in the Supervisor panel, and
 * neither of them shows a row titled with a bare session id.
 *
 * The conversations with no message: the corpus's own (its manifest's shape `empty`, of every agent), and two made here
 * in Agent Tower on the stand-in claude program (lib/t7-bg-kit.js) with the conversation host on: one in window C, which
 * is then closed (the host keeps the conversation with no window), and one in window B whose tab is then closed. Then a
 * conversation with a message is put in front in window A and the Supervisor panel is opened there.
 *
 * Passes when, after EMPTY_WAIT_MS:
 *   - window A's session list has no row of any of those conversations, and no row whose title is a session id;
 *   - window A's Supervisor panel has no row of any of them (its rows name their conversation's key in data-open), and
 *     no row and no group heading whose text is a session id;
 *   - a third one with no message, left open in a tab of window A, is a row titled New conversation on the panel, and
 *     the panel's Supervisor box names it "New conversation (Claude Code)" as well, with no option that is only an id.
 * Besides, a conversation with a message whose tab in window B closes once it has answered, which the host then keeps
 * idle: window A's Supervisor panel does not list it, and window A's session list draws it closed, with the grey stripe.
 * What was read is written to <out>/corpus-empty-rows.json.
 */
const fs = require('fs');
const path = require('path');
const kit = require('./t7-bg-kit');
const { listRows } = require('./corpus-windows');
const { idsOf } = require('../../lib/corpus');

const EMPTY_WAIT_MS = 10000;
const BARE_ID = /^\s*(?:[a-z-]+[:/])?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\s*$/i;

/* The Supervisor panel of window `page`: { groups: [name], rows: [{ key, title }] }, or null when it is not drawn. */
async function panel(t, page) {
  return t.until(async () => {
    for (const f of page.frames()) {
      try {
        const got = await f.evaluate(() => (document.querySelector('#body .head .who') ? {
          head: document.querySelector('#body .head').textContent.replace(/\s+/g, ' ').trim(),
          groups: [...document.querySelectorAll('#body .group .gname')].map((g) => g.textContent),
          rows: [...document.querySelectorAll('#body li.row a.name')].map((a) => ({ key: a.dataset.open || '', title: a.textContent })),
          options: [...document.querySelectorAll('#body select[data-subject] option')].map((o) => ({ key: o.value, text: o.textContent })),
        } : null));
        if (got) return got;
      } catch (_) { /* not that frame */ }
    }
    return null;
  }, 20000, 300);
}

/* t: run.js's corpus steps' fields, with `side` from lib/corpus-windows.js. */
async function run(t) {
  const { check, until, sleep, corpus, side, root } = t;
  if (!corpus) { t.note('corpus-empty-rows: no corpus given (--corpus or AGENT_TOWER_TEST_CORPUS); not run'); return; }
  if (!side || !side.a) { check(false, 'corpus-empty-rows: the windows of corpus-windows are open', 'corpus-windows gave none'); return; }
  const empty = ['claude', 'codex', 'opencode'].flatMap((a) => idsOf(corpus.manifest, 'empty', a));
  const made = [];
  /* One in window C, which then closes. */
  if (side.c) {
    const c = await kit.conversation({ page: side.c.page, call: side.c.call, check, until, sleep, folder: side.c.folder, root }, 'corpus-empty-c');
    if (c) { made.push(c.id); await side.c.close().catch(() => {}); side.c = null; }
  }
  /* One in window B, whose tab then closes. */
  if (side.b) {
    const b = await kit.conversation({ page: side.b.page, call: side.b.call, check, until, sleep, folder: side.b.folder, root }, 'corpus-empty-b');
    if (b) { made.push(b.id); await b.close(); }
  }
  /* One with a message in window B, whose tab closes once it has answered: kept idle by the host. */
  let idle = '';
  if (side.b) {
    const k = await kit.conversation({ page: side.b.page, call: side.b.call, check, until, sleep, folder: side.b.folder, root }, 'corpus-idle-b', { CLAUDE_STAND_IN_TRANSCRIPT: '1' });
    if (k) {
      await k.send('Say the single word IDLE');
      await until(() => k.f.evaluate(() => /IDLE/.test(document.getElementById('log').textContent)).catch(() => false), 30000);
      idle = k.id;
      await k.close();
    }
  }
  /* One with no message left open in a tab of window A, behind the one in front. */
  const shown = await kit.conversation({ page: side.a.page, call: side.a.call, check, until, sleep, folder: t.folder, root }, 'corpus-empty-a');
  if (shown) side.convs.push(shown);
  /* A conversation with a message in front in window A, for the Supervisor panel to be about. */
  const front = await kit.conversation({ page: side.a.page, call: side.a.call, check, until, sleep, folder: t.folder, root }, 'corpus-front');
  if (front) {
    side.convs.push(front);
    await front.send('Say the single word FRONT');
    await until(() => front.f.evaluate(() => /FRONT/.test(document.getElementById('log').textContent)).catch(() => false), 30000);
  }
  await sleep(EMPTY_WAIT_MS);
  const ids = new Set([...empty, ...made]);
  const rows = (await listRows(t, side.a.page, side.a.call)) || [];
  const listed = rows.filter((r) => ids.has(r.id));
  const bareRows = rows.filter((r) => BARE_ID.test(r.title));
  await side.a.call('await vscode.commands.executeCommand("agentTower.supervisor.focus"); return true;').catch(() => {});
  const sup = await panel(t, side.a.page);
  const supListed = sup ? sup.rows.filter((r) => [...ids].some((id) => r.key.includes(id))) : [];
  const supBare = sup ? [...sup.rows.filter((r) => BARE_ID.test(r.title)), ...sup.groups.filter((g) => BARE_ID.test(g)).map((g) => ({ group: g }))] : [];
  const shownRow = sup && shown ? sup.rows.find((r) => r.key.includes(shown.id)) || null : null;
  const shownOption = sup && shown ? (sup.options || []).find((o) => o.key.includes(shown.id)) || null : null;
  const bareOptions = sup ? (sup.options || []).filter((o) => BARE_ID.test(o.text.replace(/\s*\([^)]*\)\s*$/, ''))) : [];
  const idleRow = idle ? rows.find((r) => r.id === idle && r.section !== 'closed') || null : null;
  const idleOnPanel = !!sup && !!idle && sup.rows.some((r) => r.key.includes(idle));
  fs.writeFileSync(path.join(t.out, 'corpus-empty-rows.json'), JSON.stringify({ empty, made, shown: shown ? shown.id : '', shownRow, shownOption, bareOptions, idle, idleRow, idleOnPanel, rows: rows.length, listed, bareRows, supervisor: sup }, null, 2));
  check(made.length === 2, 'corpus-empty-rows: two conversations with no message are made, one in a window that then closes and one whose tab closes', made);
  check(!listed.length, 'corpus-empty-rows: window A\'s session list lists no conversation that never had a message and that no window shows', listed);
  check(!bareRows.length, 'corpus-empty-rows: no row of window A\'s session list is titled with a bare session id', bareRows);
  check(!!sup, 'corpus-empty-rows: window A\'s Supervisor panel is drawn about the conversation in front', sup ? sup.head : null);
  check(!!sup && !supListed.length, 'corpus-empty-rows: the Supervisor panel lists none of those conversations', supListed);
  check(!!sup && !supBare.length, 'corpus-empty-rows: no row or group of the Supervisor panel is titled with a bare session id', supBare);
  check(!!shownRow && shownRow.title === 'New conversation', 'corpus-empty-rows: the conversation with no message, open in a tab of window A, has a row titled New conversation on the Supervisor panel', shownRow || { shown: shown && shown.id });
  check(!!shownOption && shownOption.text === 'New conversation (Claude Code)', 'corpus-empty-rows: the Supervisor box names it "New conversation (Claude Code)", as its row is named', shownOption || (sup && sup.options));
  check(!!sup && !bareOptions.length, 'corpus-empty-rows: no option of the Supervisor box is only an id', bareOptions);
  check(!!idle && !!sup && !idleOnPanel, 'corpus-empty-rows: nor does it list a conversation whose tab closed in window B after it answered, which the host keeps idle', { idle, onPanel: idleOnPanel });
  check(!!idleRow && idleRow.stripe === 'closed', 'corpus-empty-rows: window A\'s session list draws that one closed, with the grey stripe, though another window closed it', idleRow || { idle });
  await t.shot('corpus-empty-rows-01', { on: side.a.page, features: ['corpus-empty-rows'],
    expect: 'Window A with the Supervisor panel open in the bottom panel and the conversation list in the side bar. Not: a row in either that shows only a session id such as 0f1e2d3c-…, a "Claude Code" group of such rows.' });
  await side.a.call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});
}

module.exports = { run, panel, BARE_ID };
