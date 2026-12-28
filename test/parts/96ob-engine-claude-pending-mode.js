// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A new Claude Code conversation's mode option before its program has said which mode it runs in
 * (src/engines/claude/conversation.js options(), index.js startInAuto): `pending` while nothing names the mode, and
 * while the engine is still to decide whether the program goes on in auto mode as the default, so that the page names no
 * mode the conversation may not run in; not pending for a mode picked, one the window's settings name, or the one the
 * program says. A mode Claude Code's settings name is the option's value, still pending, as Claude Code's panel shows
 * "Mode" then too. A conversation opened again knows the mode it was first shown in, kept for it. The effort option is
 * `pending` likewise until a program has said the effort it applies. The program is a stand-in in this process
 * (scripted() below), answering as Claude Code 2.1.346 does, with made-up ids.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

/*
 * A spawn that starts a stand-in program in this process: it answers initialize with `models` and the mode it was
 * started in, and switches its mode when asked, as the program does. `starts` holds each start's arguments.
 */
function scripted(models, effort = 'medium') {
  const starts = [];
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 52000 + starts.length;
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    const asked = args.includes('--permission-mode') ? args[args.indexOf('--permission-mode') + 1] : 'default';
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        if (sub === 'initialize') answer(m.request_id, { commands: [], models, current_permission_mode: asked });
        else if (sub === 'get_settings') answer(m.request_id, { applied: { model: 'claude-stand-in-1', ...(effort ? { effort } : {}) }, effective: {} });
        else if (sub === 'set_permission_mode') answer(m.request_id, { mode: m.request.mode });
        else if (sub) answer(m.request_id, {});
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    starts.push({ args });
    return c;
  };
  return { spawn, starts };
}

const AUTO_MODELS = [{ value: 'default', resolvedModel: 'claude-stand-in-1', supportsAutoMode: true }];
const MANUAL_MODELS = [{ value: 'default', resolvedModel: 'claude-stand-in-1', supportsAutoMode: false }];
const EFFORT_MODELS = [{ value: 'default', resolvedModel: 'claude-stand-in-1', supportsAutoMode: false, supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high'] }];

module.exports = async ({ eq, tmp }) => {
  const { createEngine } = require('../../src/engines/claude/index.js');
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  /* An engine on a stand-in program, with Claude Code's folder `config` and the window's settings `settings`. */
  const engineOf = (name, models, settings = { initialPermissionMode: '' }, config = tmp(`${name}-config`), { store = tmp(`${name}-store`), effort } = {}) => {
    const fake = scripted(models, effort);
    const engine = createEngine({ env: { PATH: '/nowhere', CLAUDE_CONFIG_DIR: config }, storageDir: store, log: () => {},
      claudeSettings: () => settings, spawn: fake.spawn,
      channels: () => [{ name: 'Claude Code', program: process.execPath, args: [], env: {} }] });
    return { engine, fake };
  };
  const modeOf = (c) => {
    const o = c.options().find((x) => x.id === 'mode');
    return { value: o.value, pending: o.pending === true };
  };
  /* The mode option of each options event of `c` from now on. */
  const heard = (c) => {
    const seen = [];
    c.on((ev) => {
      if (!ev || ev.type !== 'options') return;
      const o = (ev.options || []).find((x) => x.id === 'mode');
      if (o) seen.push({ value: o.value, pending: o.pending === true });
    });
    return seen;
  };

  /* A first conversation, the program never having listed its models: auto mode is the default to come. */
  {
    const { engine } = engineOf('pending-auto', AUTO_MODELS);
    try {
      const c = await engine.createSession(tmp('pending-auto-work'), {});
      eq(modeOf(c), { value: 'default', pending: true }, 'before its program has started, a new conversation\'s mode is pending: nothing names it');
      const seen = heard(c);
      await withTimeout(c.start(), 10000, 'the start');
      eq(modeOf(c), { value: 'auto', pending: false }, 'once its program has listed a model that runs auto mode, the conversation is in auto mode, which the option names');
      eq([...new Set(seen.filter((m) => !m.pending).map((m) => m.value))], ['auto'],
        'no options event names the manual mode the program started in before the switch to auto mode, and one names auto mode');
      eq(seen.length > 0 && !seen[seen.length - 1].pending, true, 'the last options event names the mode');
    } finally { await engine.dispose(); }
  }

  /* The program lists no model that runs auto mode: the manual mode it starts in is the conversation's. */
  {
    const { engine } = engineOf('pending-manual', MANUAL_MODELS);
    try {
      const c = await engine.createSession(tmp('pending-manual-work'), {});
      const seen = heard(c);
      eq(modeOf(c).pending, true, 'before the start the mode is pending');
      await withTimeout(c.start(), 10000, 'the start');
      eq([modeOf(c), seen.length > 0 && seen[seen.length - 1].pending === false], [{ value: 'default', pending: false }, true],
        'once the program has said, and no auto mode is to come, the option names the manual mode it runs in');
    } finally { await engine.dispose(); }
  }

  /* A mode picked before the start, one the window's settings name, and one Claude Code's settings name: not pending. */
  {
    const { engine } = engineOf('pending-picked', AUTO_MODELS);
    try {
      const c = await engine.createSession(tmp('pending-picked-work'), {});
      await c.setOption('mode', 'plan');
      eq(modeOf(c), { value: 'plan', pending: false }, 'a mode picked before the start is the option\'s, not pending');
      await withTimeout(c.start(), 10000, 'the start');
      eq(modeOf(c), { value: 'plan', pending: false }, 'and the program, started after it, keeps it');
    } finally { await engine.dispose(); }
  }
  {
    const { engine } = engineOf('pending-setting', AUTO_MODELS, { initialPermissionMode: 'acceptEdits' });
    try {
      const c = await engine.createSession(tmp('pending-setting-work'), {});
      eq(modeOf(c), { value: 'acceptEdits', pending: false }, 'the mode the window\'s initial permission mode setting names is not pending');
    } finally { await engine.dispose(); }
  }
  {
    const config = tmp('pending-default-mode-config');
    fs.writeFileSync(path.join(config, 'settings.json'), JSON.stringify({ permissions: { defaultMode: 'plan' } }));
    const { engine } = engineOf('pending-default-mode', AUTO_MODELS, { initialPermissionMode: '' }, config);
    try {
      const c = await engine.createSession(tmp('pending-default-mode-work'), {});
      eq(modeOf(c), { value: 'plan', pending: true }, 'the mode Claude Code\'s user settings name (permissions.defaultMode) is the value, still pending until the program says');
    } finally { await engine.dispose(); }
  }

  /* A conversation of a program that has listed a model that runs auto mode before: auto mode is asked for at the start. */
  {
    const { engine } = engineOf('pending-listed', AUTO_MODELS);
    try {
      const first = await engine.createSession(tmp('pending-listed-work'), {});
      await withTimeout(first.start(), 10000, 'the first start');
      const next = await engine.createSession(tmp('pending-listed-work2'), {});
      eq(modeOf(next), { value: 'auto', pending: false }, 'once the program has listed such a model, a new conversation starts in auto mode, which is not pending');
    } finally { await engine.dispose(); }
  }

  /* A conversation whose program said its mode, opened again by an engine on the same storage folder, as after a reload:
     its mode is known from the start, as Claude Code's panel keeps each conversation's mode, and its program starts in
     it (index.js make(), choices.js keepShown). */
  {
    const store = tmp('pending-again-store');
    const config = tmp('pending-again-config');
    const cwd = tmp('pending-again-work');
    let id = '';
    const first = engineOf('pending-again', MANUAL_MODELS, undefined, config, { store });
    try {
      const c = await first.engine.createSession(cwd, {});
      id = c.id;
      await withTimeout(c.start(), 10000, 'the first start');
      eq(modeOf(c), { value: 'default', pending: false }, 'its program says the manual mode it runs in');
    } finally { await first.engine.dispose(); }
    const again = engineOf('pending-again2', MANUAL_MODELS, undefined, config, { store });
    try {
      const c = await again.engine.session(id, { cwd });
      eq(modeOf(c), { value: 'default', pending: false }, 'opened again, before its program has started, the conversation names the mode it was in: not pending');
      await withTimeout(c.start(), 10000, 'the start once opened again');
      const args = again.fake.starts.length ? again.fake.starts[again.fake.starts.length - 1].args : [];
      const at = args.indexOf('--permission-mode');
      eq(at >= 0 ? args.slice(at, at + 2) : [], ['--permission-mode', 'default'], 'and its program is started in it');
    } finally { await again.engine.dispose(); }
  }

  /* The effort option before a program has said the effort it applies: pending, so that the page keeps the effort its
     model button showed last (media/claude-start-pills.js heldEffort); once one has said, the level it applies, or Auto
     where it applies none, and no longer pending. */
  {
    const effortOf = (c) => { const o = c.options().find((x) => x.id === 'effort'); return o ? { value: o.value, pending: o.pending === true } : null; };
    const { engine } = engineOf('pending-effort', EFFORT_MODELS);
    try {
      const c = await engine.createSession(tmp('pending-effort-work'), {});
      eq(effortOf(c), { value: '', pending: true }, 'before its program has started, the effort is Auto, pending: no program has said');
      await withTimeout(c.start(), 10000, 'the start');
      eq(effortOf(c), { value: 'medium', pending: false }, 'once the program has said, the level it applies, not pending');
    } finally { await engine.dispose(); }
    const none = engineOf('pending-effort-none', EFFORT_MODELS, undefined, undefined, { effort: '' });
    try {
      const c = await none.engine.createSession(tmp('pending-effort-none-work'), {});
      await withTimeout(c.start(), 10000, 'the start');
      eq(effortOf(c), { value: '', pending: false }, 'a program that says it applies no level leaves Auto, no longer pending');
    } finally { await none.engine.dispose(); }
  }
};
