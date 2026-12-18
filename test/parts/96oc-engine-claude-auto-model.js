// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Auto mode for a model whose row in the program's model list leaves supportsAutoMode out, as Claude Code's panel takes
 * it: such a model does not run auto mode (src/engines/claude/program-dialogs.js autoModeOf()). Where another model
 * runs it, the mode option leaves auto mode out of its values and names it in `unavailable` with "Not available for the
 * selected model" (conversation.js options()); where no model says it runs it (a program that lists none with the
 * field), auto mode is left out with no reason. A new conversation on such a model is neither started in auto mode
 * nor switched to it as the default (index.js createSession(), startInAuto()). The program is a stand-in in this
 * process (scripted() below), with made-up ids.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

/*
 * A spawn that starts a stand-in program in this process: it answers initialize with `models` and the mode it was
 * started in, get_settings with the model it applies (the one passed with --model, else `named`, the one its settings
 * name, else Default, as the model its row resolves to), and switches its mode when asked. `starts` holds each start's
 * arguments, `asked` each mode it was asked to switch to.
 */
function scripted(models, named = 'default') {
  const starts = [];
  const asked = [];
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 53000 + starts.length;
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    let mode = args.includes('--permission-mode') ? args[args.indexOf('--permission-mode') + 1] : 'default';
    const runs = args.includes('--model') ? args[args.indexOf('--model') + 1] : named;
    const row = models.find((m) => m.value === runs || m.resolvedModel === runs);
    const applies = row ? row.resolvedModel : runs;
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        if (sub === 'initialize') answer(m.request_id, { commands: [], models, current_permission_mode: mode });
        else if (sub === 'get_settings') answer(m.request_id, { applied: { model: applies, effort: 'medium' }, effective: {} });
        else if (sub === 'set_permission_mode') { asked.push(m.request.mode); mode = m.request.mode; answer(m.request_id, { mode }); }
        else if (sub) answer(m.request_id, {});
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    starts.push({ args });
    return c;
  };
  return { spawn, starts, asked };
}

/* Default runs auto mode; the older model's row leaves the field out, as Claude Code lists such a model on Bedrock. */
const DEFAULT_OLDER = [{ value: 'default', resolvedModel: 'claude-made-up-1', supportsAutoMode: true }, { value: 'older', resolvedModel: 'claude-made-up-old-1' }];
/* Default leaves the field out; another model runs auto mode. */
const OLDER_DEFAULT = [{ value: 'default', resolvedModel: 'claude-made-up-old-1' }, { value: 'newer', resolvedModel: 'claude-made-up-2', supportsAutoMode: true }];
/* A program whose model list marks no model as supporting auto mode. */
const NONE_SAY = [{ value: 'default', resolvedModel: 'claude-made-up-old-1' }, { value: 'other', resolvedModel: 'claude-made-up-old-2' }];

module.exports = async ({ eq, tmp }) => {
  const D = require('../../src/engines/claude/program-dialogs.js');
  const NA = 'Not available for the selected model';

  /* ---------- autoModeOf(): the row of the model in use, as Claude Code's panel reads it ---------- */
  {
    const pick = (models, o) => { const a = D.autoModeOf({ models }, o); return [a.available, a.unavailable]; };
    eq(pick(DEFAULT_OLDER, { model: 'older' }), ['model', NA], 'a model whose row leaves supportsAutoMode out does not run auto mode, with the panel\'s reason where another model runs it');
    eq([pick(DEFAULT_OLDER, { model: 'claude-made-up-old-1' }), pick(DEFAULT_OLDER, { model: 'older[1m]' })], [['model', NA], ['model', NA]],
      'the row is found by the model it resolves to, also with its 1M context mark left off');
    eq([pick(DEFAULT_OLDER, { model: 'default' }), pick(DEFAULT_OLDER, { model: '' }), pick(OLDER_DEFAULT, {})], [['available', undefined], ['available', undefined], ['model', NA]],
      'with no model named the Default row is the one read');
    eq(pick(NONE_SAY, { model: 'default' }), ['model', undefined], 'where no model is marked as running auto mode, auto mode is left out with no reason given');
    eq(pick(DEFAULT_OLDER, { model: 'older', provisional: true }), ['model', undefined],
      'while the model comes from the settings and the program has not yet said which model it runs, no reason is given, as in the panel');
    eq(pick(DEFAULT_OLDER, { model: 'claude-unlisted-9' }), ['unknown', undefined], 'a model with no row of its own leaves auto mode unknown');
    eq(pick([{ value: 'default', resolvedModel: 'claude-made-up-1', supportsAutoMode: false }, { value: 'newer', supportsAutoMode: true }], {}), ['model', NA], 'a row that says false is out too');
    const sw = { pause_days: 3, offers_setup: false, introduces_setup: false, has_switched: true, asks_reason: false };
    eq(D.autoModeOf({ models: DEFAULT_OLDER, bypass_auto_switch: sw, current_permission_mode: 'default' }, { model: 'older' }).bypassSwitch.choices.map((x) => x.id).includes('auto'), false,
      'the switch back to Bypass permissions does not offer auto mode for that model');
  }

  /* ---------- the engine: the mode option and the start of a new conversation ---------- */
  const { createEngine } = require('../../src/engines/claude/index.js');
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const engineOf = (name, models, config = tmp(`${name}-config`), named = 'default') => {
    const fake = scripted(models, named);
    const engine = createEngine({ env: { PATH: '/nowhere', CLAUDE_CONFIG_DIR: config }, storageDir: tmp(`${name}-store`), log: () => {},
      claudeSettings: () => ({ initialPermissionMode: '' }), spawn: fake.spawn,
      channels: () => [{ name: 'Claude Code', program: process.execPath, args: [], env: {} }] });
    return { engine, fake };
  };
  const modeOf = (c) => {
    const o = c.options().find((x) => x.id === 'mode');
    return { value: o.value, values: o.values.map((v) => v.value), unavailable: o.unavailable || [] };
  };
  const startedIn = (start) => (start.args.includes('--permission-mode') ? start.args[start.args.indexOf('--permission-mode') + 1] : '');

  /* The Default model leaves the field out and another runs auto mode: a first conversation is not switched to it. */
  {
    const { engine, fake } = engineOf('auto-model-first', OLDER_DEFAULT);
    try {
      const c = await engine.createSession(tmp('auto-model-first-work'), {});
      await withTimeout(c.start(), 10000, 'the start');
      const m = modeOf(c);
      eq([m.value, fake.asked], ['default', []], 'a first conversation on a model that does not run auto mode stays in manual mode, and auto mode is not requested');
      eq([m.values.includes('auto'), m.unavailable], [false, [{ value: 'auto', name: 'Auto mode', reason: NA }]],
        'its mode option leaves auto mode out of the choices and lists it with the reason Claude Code\'s menu gives');
      const next = await engine.createSession(tmp('auto-model-first-work2'), {});
      await withTimeout(next.start(), 10000, 'the next start');
      eq([startedIn(fake.starts[fake.starts.length - 1]), modeOf(next).value, fake.asked], ['', 'default', []],
        'once the program has listed its models, the next conversation on that model is not started in auto mode either');
    } finally { await engine.dispose(); }
  }

  /* The Default model runs auto mode, the older one leaves the field out. */
  {
    const { engine, fake } = engineOf('auto-model-older', DEFAULT_OLDER);
    try {
      const first = await engine.createSession(tmp('auto-model-older-work'), {});
      await withTimeout(first.start(), 10000, 'the first start');
      eq(modeOf(first).value, 'auto', 'a first conversation on the Default model, which runs auto mode, stays in it');
      const older = await engine.createSession(tmp('auto-model-older-work2'), { model: 'claude/older' });
      await withTimeout(older.start(), 10000, 'the older model\'s start');
      eq([startedIn(fake.starts[fake.starts.length - 1]), modeOf(older).value], ['', 'default'],
        'a new conversation on the older model is started without a mode of its own and takes the program\'s manual mode');
      eq([modeOf(older).values.includes('auto'), modeOf(older).unavailable.map((u) => u.reason)], [false, [NA]], 'and its mode menu has auto mode greyed with the reason');
      const again = await engine.createSession(tmp('auto-model-older-work3'), {});
      eq(modeOf(again).value, 'auto', 'a new conversation on the Default model still starts in auto mode');
    } finally { await engine.dispose(); }
  }

  /* With no model chosen, the model named in Claude Code's settings is used: here the older one. */
  {
    const config = tmp('auto-model-settings-config');
    fs.writeFileSync(path.join(config, 'settings.json'), JSON.stringify({ model: 'older' }));
    const { engine, fake } = engineOf('auto-model-settings', DEFAULT_OLDER, config, 'older');
    try {
      const first = await engine.createSession(tmp('auto-model-settings-work'), {});
      await withTimeout(first.start(), 10000, 'the first start');
      const m = modeOf(first);
      eq([m.value, fake.asked, m.values.includes('auto'), m.unavailable.map((u) => u.reason)], ['default', [], false, [NA]],
        'with the settings naming the older model, a first conversation stays in manual mode, with auto mode greyed in its menu once the program reports the model it applies');
      const next = await engine.createSession(tmp('auto-model-settings-work2'), {});
      await withTimeout(next.start(), 10000, 'the next start');
      eq(startedIn(fake.starts[fake.starts.length - 1]), '', 'nor is the next conversation started in auto mode');
    } finally { await engine.dispose(); }
  }

  /* A program whose model list marks no model as supporting auto mode: auto mode is left out, with no reason. */
  {
    const { engine, fake } = engineOf('auto-model-none', NONE_SAY);
    try {
      const c = await engine.createSession(tmp('auto-model-none-work'), {});
      await withTimeout(c.start(), 10000, 'the start');
      const m = modeOf(c);
      eq([m.value, fake.asked, m.values, m.unavailable], ['default', [], ['default', 'acceptEdits', 'plan'], []],
        'where no model is marked as running auto mode, the mode menu has no auto mode at all, as in Claude Code\'s menu');
    } finally { await engine.dispose(); }
  }
};
