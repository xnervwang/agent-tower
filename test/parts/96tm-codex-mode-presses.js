// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's approval mode picked again before Codex has answered the pick before it, as Shift+Tab pressed
 * quickly on its page picks them, against the stand-in app-server with test/fake-codex/modes.js: each pick goes to
 * Codex, the one that comes back to the mode the conversation still has too; the conversation ends in the last one
 * picked; and the options it reports meanwhile name that one, so that the answer to an earlier pick does not show an
 * earlier mode on the page.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'modes.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const log = path.join(tmp('codex-mode-presses-log'), 'requests.jsonl');
  const state = path.join(tmp('codex-mode-presses-state'), 'state.json');
  fs.writeFileSync(state, '{}');
  fs.writeFileSync(log, '');
  const updates = () => readJsonLines(log).filter((r) => r.method === 'thread/settings/update').map((r) => r.params.approvalsReviewer + ' ' + r.params.permissions);
  const engine = createEngine({ storageDir: tmp('codex-mode-presses-storage'),
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_MODES_STATE: state } }],
    env: process.env });
  const modeOf = (conv) => (conv.options().find((o) => o.id === 'mode') || {}).value;
  /* The modes the options named in turn, a mode named again at once counted once. */
  const runs = (list) => list.filter((v, i) => i === 0 || v !== list[i - 1]);
  try {
    const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
    await conv.send('count');
    eq(modeOf(conv), 'ask', 'the conversation starts in Ask for approval');
    const shown = [];
    conv.on((ev) => { if (ev && ev.type === 'options') shown.push((ev.options.find((o) => o.id === 'mode') || {}).value); });

    // Approve for me, then Ask for approval again before Codex has answered the first.
    fs.writeFileSync(log, '');
    await Promise.all([conv.setOption('mode', 'auto-review'), conv.setOption('mode', 'ask')]);
    eq(updates(), ['auto_review :workspace', 'user :workspace'], 'both picks go to Codex, the one back to the mode the conversation had too');
    eq([modeOf(conv), conv.policy().approvalsReviewer], ['ask', 'user'], 'the conversation is in the last one picked');
    eq(runs(shown), ['auto-review', 'ask'], 'the options it reports name each pick from the moment it is picked, and the earlier one Codex answered first does not come back after the last');

    // Round the three modes and back, each picked before the one before it was answered.
    fs.writeFileSync(log, '');
    shown.length = 0;
    await Promise.all([conv.setOption('mode', 'auto-review'), conv.setOption('mode', 'full-access'), conv.setOption('mode', 'ask')]);
    eq(updates(), ['auto_review :workspace', 'user :danger-full-access', 'user :workspace'], 'all three go to Codex in turn');
    eq([modeOf(conv), conv.runsUnasked()], ['ask', false], 'the conversation ends in Ask for approval, which asks');
    eq(runs(shown), ['auto-review', 'full-access', 'ask'], 'and its options name each pick in turn, ending on the last');

    // One pick alone, with nothing on its way, of the mode the conversation is in: nothing to send, as before.
    fs.writeFileSync(log, '');
    await conv.setOption('mode', 'ask');
    eq(updates(), [], 'the mode the conversation is in, picked again alone, does not go to Codex');
    conv.dispose();
  } catch (e) {
    bad(`codex mode presses threw: ${(e && e.stack) || e}`);
  } finally { await engine.dispose(); }
};
