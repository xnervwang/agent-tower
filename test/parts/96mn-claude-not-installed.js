// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code engine that finds no claude program of its own, or finds one it cannot run: the turn a message begins
 * ends with an error of kind notInstalled that says so (notInstalled, engine 'claude') under the same words as before,
 * and a start ends with an error of code notFound that says so too. A channel that names a program that is not there,
 * and a process wrapper that is not there, end the turn as a start that failed (notStarted), with neither mark:
 * installing Claude Code would not mend that setting. Opening a conversation starts no program. Then the two marks on
 * their way: across the line between a window and the conversation host (src/agent-host/wire.js), for an engine of
 * any id, and in a delivery receipt (src/delivery-receipt.js), which takes such an end as one whose program never got
 * the message.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root, wait }) => {
  const L = require(path.join(root, 'src', 'engines', 'claude', 'launch.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { createConversation } = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const within = (p, ms) => Promise.race([p, wait(ms).then(() => 'timed out')]);
  const errorOf = (end) => (end && typeof end === 'object' ? end.error : end);
  /* The fields of an error a start threw, in a fixed order. */
  const thrownOf = (err) => (err ? { code: err.code, notInstalled: err.notInstalled, engine: err.engine, message: err.message } : null);
  const marks = (e) => ({ notInstalled: e && e.notInstalled, engine: e && e.engine });

  /* The engine looks for its program in the home folder's installers' places: an empty one, for this part alone. */
  const home = tmp('claude-ni-home');
  const before = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  try {
    const machineWide = L.installedPrograms({ env: {}, home }).filter((f) => !f.startsWith(home) && fs.existsSync(f));
    if (machineWide.length) {
      note('a claude program is installed for every user of this machine, so a missing one cannot be checked here');
      return;
    }
    const bin = tmp('claude-ni-path');
    const engineOf = (o = {}) => createEngine({ env: { PATH: bin, CLAUDE_CONFIG_DIR: tmp('claude-ni-config') }, storageDir: tmp('claude-ni-store'), log: () => {}, ...o });

    /* None found. */
    {
      const e = engineOf();
      try {
        const c = await e.createSession(tmp('claude-ni-cwd'), {});
        const opened = await e.session(c.id, {});
        eq(!!opened && typeof opened.send === 'function', true, 'a conversation opens with no claude program anywhere: opening one starts no program');
        let thrown = null;
        try { await c.start(); } catch (err) { thrown = err; }
        eq(thrownOf(thrown), { code: 'notFound', notInstalled: true, engine: 'claude', message: L.NOT_FOUND },
          'its start fails with code notFound, saying the program is not installed and whose it is, in the words it had');
        const end = await within(c.send('hi'), 10000);
        eq(errorOf(end), { kind: 'notInstalled', notInstalled: true, engine: 'claude', message: L.NOT_FOUND },
          'the turn a message begins ends with an error of kind notInstalled that names the engine, in the words it had');
      } finally { await e.dispose(); }
    }

    /* One found that cannot run: a claude on PATH that is not executable. Windows does not say whether a file is. */
    if (process.platform !== 'win32') {
      const dir = tmp('claude-ni-noexec');
      const p = path.join(dir, 'claude');
      fs.writeFileSync(p, '#!/bin/sh\nexit 0\n');
      fs.chmodSync(p, 0o644);
      const e = createEngine({ env: { PATH: dir, CLAUDE_CONFIG_DIR: tmp('claude-ni-config') }, storageDir: tmp('claude-ni-store'), log: () => {} });
      try {
        const c = await e.createSession(tmp('claude-ni-cwd'), {});
        const end = await within(c.send('hi'), 10000);
        eq(errorOf(end), { kind: 'notInstalled', notInstalled: true, engine: 'claude', message: `Claude Code could not be started: ${p} is not executable. ${L.NOT_FOUND}` },
          'a claude the engine found that cannot run counts as not installed too, in the words it had');
      } finally { await e.dispose(); }
    } else note('a claude found that is not executable is checked off Windows, which does not say whether a file is');

    /* A conversation given no program finder of its own looks for none and finds none. */
    {
      const c = createConversation({ ctx: { env: { PATH: bin, CLAUDE_CONFIG_DIR: tmp('claude-ni-config') }, channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }] },
        cwd: tmp('claude-ni-cwd'), elsewhere: () => null });
      try {
        let thrown = null;
        try { await c.start(); } catch (err) { thrown = err; }
        eq(thrownOf(thrown), { code: 'notFound', notInstalled: true, engine: 'claude', message: L.NOT_FOUND }, 'a channel with no program and none found: the start says it is not installed');
        const end = await within(c.send('hi'), 10000);
        eq(errorOf(end), { kind: 'notInstalled', notInstalled: true, engine: 'claude', message: L.NOT_FOUND }, 'and so does the turn');
      } finally { c.dispose(); }
    }

    /* A channel's own program that is not there. */
    {
      const missing = path.join(tmp('claude-ni-gone'), 'claude');
      const e = engineOf({ channels: () => [{ name: 'Mine', program: missing, args: [], env: {} }] });
      try {
        const c = await e.createSession(tmp('claude-ni-cwd'), {});
        let thrown = null;
        try { await c.start(); } catch (err) { thrown = err; }
        eq([thrown && thrown.code, marks(thrown)], ['notFound', { notInstalled: undefined, engine: undefined }], 'a channel\'s own program that is not there: the start is not said to want an install');
        const end = await within(c.send('hi'), 10000);
        const err = errorOf(end) || {};
        eq([err.kind, marks(err), /could not be started: .* does not exist\. Set "program" in the Mine channel/.test(err.message || '')], ['notStarted', { notInstalled: undefined, engine: undefined }, true],
          'nor is the turn, which ends as a start that failed, naming the channel\'s setting');
      } finally { await e.dispose(); }
    }

    /* The process wrapper the window names, not there. */
    {
      const wrapper = path.join(tmp('claude-ni-nowrapper'), 'wrap');
      const e = engineOf({ claudeSettings: () => ({ processWrapper: wrapper }) });
      try {
        const c = await e.createSession(tmp('claude-ni-cwd'), {});
        const end = await within(c.send('hi'), 10000);
        const err = errorOf(end) || {};
        eq([err.kind, marks(err), err.message], ['notStarted', { notInstalled: undefined, engine: undefined }, L.wrapperMissing(wrapper, '')],
          'a process wrapper that is not there: the turn ends as a start that failed, naming the wrapper\'s setting, not as one that wants an install');
      } finally { await e.dispose(); }
    }
  } finally {
    for (const [k, v] of Object.entries(before)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }

  /* The line between a window and the conversation host: an engine's error comes back with both marks, whatever the
     engine. */
  {
    const { errorOut, errorIn } = require(path.join(root, 'src', 'agent-host', 'wire.js'));
    const across = (e) => errorIn(JSON.parse(JSON.stringify(errorOut(e))));
    const { EngineError } = require(path.join(root, 'src', 'engines', 'contract.js'));
    const got = ['codex', 'antigravity', 'claude'].map((engine) => {
      const back = across(Object.assign(new EngineError('notFound', `${engine} is not installed.`), { notInstalled: true, engine }));
      return [back.name, back.code, back.notInstalled, back.engine, back.message];
    });
    eq(got, [['EngineError', 'notFound', true, 'codex', 'codex is not installed.'], ['EngineError', 'notFound', true, 'antigravity', 'antigravity is not installed.'],
      ['EngineError', 'notFound', true, 'claude', 'claude is not installed.']], 'an engine\'s error that its program is not installed keeps both marks across the line to a window, for an engine of any id');
    const plain = across(new EngineError('notFound', 'No conversation x.'));
    eq([plain.code, 'notInstalled' in plain, 'engine' in plain], ['notFound', false, false], 'an error with neither mark gets none on the way');
  }

  /* A delivery receipt: a turn that ends so, in the same pass as the message shown, did not take the message. */
  {
    const { receive } = require(path.join(root, 'src', 'delivery-receipt.js'));
    let finish = null;
    const subs = new Set();
    const c = { engine: 'claude', status: 'idle', on(fn) { subs.add(fn); return () => subs.delete(fn); }, send: () => new Promise((r) => { finish = r; }) };
    const text = 'From the lead: go on.';
    const r = receive(c, () => c.send(text), { engine: 'claude', text, waitMs: 400, graceMs: 120, closeMs: 120 });
    for (const fn of [...subs]) fn({ type: 'userMessage', text, at: 1, messageId: 'm1', held: true });
    finish({ type: 'turnEnd', turnId: 't1', reason: 'error', at: 2, error: { kind: 'notInstalled', notInstalled: true, engine: 'claude', message: 'Claude Code was not found.' } });
    eq(await r.result, { taken: false, reason: 'the conversation could not start on it: Claude Code was not found.' },
      'a message held when the program turns out not to be installed was not taken, as for a program that could not start');
  }
};
