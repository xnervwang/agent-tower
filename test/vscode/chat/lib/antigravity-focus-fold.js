// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Focus view on an Antigravity page, which folds a turn's steps as the Claude Code panel does (media/focus-folds.js),
 * for test/vscode/chat/run.js on the stand-in agy (lib/agy.js), whose `tools` turn has a thought, a read of a.js and a
 * reply. With agentTower.chat.focusView on, the turn is your message, one folded row for the thought and the read, and
 * the reply: no thought and no call in a row of its own. A click on the row shows the thought and the read under it,
 * ended by a Collapse row, which folds them again. The setting, the channel and the tab are put back.
 */
const path = require('path');
const agy = require('./agy');
const { readSteps } = require('./claude-focus-steps');
const { helpers } = require('./window');

const EDITOR = '#workbench\\.parts\\.editor';
const ASK = 'tools Look at a.js.';

/* The rows of the turn of ASK, from your message on. */
function turnOf(r) {
  const rows = r ? r.rows : [];
  const at = rows.findIndex((x) => x.k === 'user' && x.text.includes(ASK));
  return at < 0 ? [] : rows.slice(at);
}

/* t: { page, call, check, shot, until, root } */
async function run(t) {
  const { page, call, check, shot, until, root } = t;
  const { setting } = helpers(call);
  const k = agy.kit(t);
  const was = await k.was();
  const focusWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.focusView").globalValue;');
  let id = '';
  try {
    await setting('agentTower.chat.focusView', true);
    await k.channel({ FAKE_AGY_LOG: path.join(root, 'antigravity-focus-fold.jsonl') });
    const o = await k.open();
    id = o.id;
    if (!check(!!o.f, 'antigravity focus fold: New Antigravity Conversation opens a page', o.id)) return;
    const f = o.f;
    const read = () => f.evaluate(readSteps).catch(() => null);
    const when = (ok, ms = 30000) => until(async () => { const r = await read(); return r && ok(r) ? r : null; }, ms, 200);
    check(!!(await when((r) => r.focus, 15000)), 'antigravity focus fold: Focus view is on in the new conversation', await read());
    await k.send(f, ASK);
    const done = await when((r) => r.status === 'idle' && turnOf(r).some((x) => x.k === 'reply'));
    const t1 = turnOf(done || await read());
    check(!!done && JSON.stringify(t1.map((x) => x.k)) === JSON.stringify(['user', 'line', 'reply']),
      'antigravity focus fold: once the turn has ended it is your message, one folded row and the reply, no thought or call in a row of its own', t1.map((x) => [x.k, x.text.slice(0, 60)]));
    check(!!done && t1[1] && /read/i.test(t1[1].text) && !t1[1].open, 'antigravity focus fold: the folded row tells of the read and is closed', t1[1]);
    await page.mouse.move(2, 450);
    await shot('antigravity-focus-fold-01-folded', { on: page, part: EDITOR, features: ['antigravity-focus-fold'],
      expect: `Focus view on an Antigravity page in a dark theme: your message "${ASK}", under it one folded row in grey saying it read a file, with a chevron after it, then agy's reply "a.js sets a to 1.". Not: a "Thought for…" row of its own, a "read a.js" call row, or the row twice.` });
    await f.click('#log .focus-line >> nth=-1');
    const opened = await when((r) => turnOf(r).some((x) => x.k === 'end'), 10000);
    const t2 = turnOf(opened || await read());
    const inside = t2.slice(2, t2.findIndex((x) => x.k === 'end'));
    check(!!opened && t2[1].open && inside.some((x) => x.k === 'reasoning') && inside.some((x) => x.k === 'tool'),
      'antigravity focus fold: a click on the row shows the thought and the read under it, ended by a Collapse row', t2.map((x) => [x.k, x.text.slice(0, 40)]));
    await f.click('#log .focus-end >> nth=-1');
    const folded = await when((r) => !turnOf(r).some((x) => x.k === 'end'), 10000);
    check(!!folded && JSON.stringify(turnOf(folded).map((x) => x.k)) === JSON.stringify(['user', 'line', 'reply']), 'antigravity focus fold: Collapse folds them into the one row again', folded && turnOf(folded).map((x) => x.k));
  } finally {
    if (id) await k.close(id);
    await setting('agentTower.chat.focusView', focusWas === undefined ? null : focusWas).catch(() => {});
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run };
