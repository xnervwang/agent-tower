// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Bypass permissions in a Claude Code conversation (src/engines/claude/conversation.js): a pick of it is taken with the
 * confirmation a window gives once its warning is confirmed ({ confirmed: true }), or with none, as another
 * conversation asks through the conversation host's module api, once the conversation has been in it. One that has
 * not been in it refuses a pick with no confirmation, saying which conversation it is and what the user has to do. Every program starts with
 * --allow-dangerously-skip-permissions, so the mode option always offers it and a running program can switch to it,
 * but the flag does not put the program in it. A conversation keeps the mode it has, Bypass permissions too: the
 * window's initial mode, the mode kept for a conversation opened again, a settings file's defaultMode and a program
 * that says it runs in it all stand, and its mode option says that it has been in it (bypassAgreed), which its mode
 * menu and Shift+Tab then take without asking again. The window's old allowDangerouslySkipPermissions setting changes
 * none of this. The program is a stand-in in this process, which answers control requests as Claude Code 2.1.347
 * does, with made-up ids.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const FLAG = '--allow-dangerously-skip-permissions';
const REFUSAL = 'Cannot set permission mode to bypassPermissions because the session was not launched with --dangerously-skip-permissions';

/*
 * A spawn that starts a stand-in program in this process for each start. It answers initialize with `init()` (the
 * mode it starts in is that of --permission-mode, else init().current_permission_mode, else 'default'), get_settings
 * with what it applies, set_permission_mode to Bypass permissions with the program's error unless it was started with
 * the flag, and anything else with success. api.next(pred) resolves with the next line the conversation writes that
 * `pred` accepts.
 */
function standIn(init = () => ({})) {
  const starts = [];
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 43000 + starts.length;
    const seen = [], waiting = [];
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const api = {
      args, pid: c.pid, out, requests: [],
      next: (pred) => new Promise((resolve) => {
        const i = seen.findIndex(pred);
        if (i >= 0) { resolve(seen.splice(i, 1)[0]); return; }
        waiting.push({ pred, resolve });
      }),
    };
    const allows = args.includes(FLAG);
    const named = args.indexOf('--permission-mode');
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const req = m.type === 'control_request' ? m.request : null;
        if (req) api.requests.push(req);
        if (req && req.subtype === 'set_permission_mode' && req.mode === 'bypassPermissions' && !allows) {
          out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: REFUSAL } });
        } else if (req) {
          const given = init();
          const mode = named >= 0 ? args[named + 1] : given.current_permission_mode || 'default';
          const r = req.subtype === 'initialize' ? { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], ...given, current_permission_mode: mode }
            : req.subtype === 'get_settings' ? { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} } : {};
          out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: r } });
        }
        const w = waiting.find((x) => x.pred(m));
        if (w) { waiting.splice(waiting.indexOf(w), 1); w.resolve(m); } else seen.push(m);
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    starts.push(api);
    return c;
  };
  return { spawn, starts };
}

module.exports = async ({ eq, tmp, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
  const modeOf = (c) => (c.options() || []).find((o) => o.id === 'mode') || { values: [] };
  const offers = (c) => modeOf(c).values.some((v) => v.value === 'bypassPermissions');
  const at = (args, flag) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : null; };
  const outcome = (p) => withTimeout(p.then(() => 'resolved', (e) => `rejected: ${e.message}`), 3000, 'the pick');
  const toBypass = (m) => m.type === 'control_request' && m.request.subtype === 'set_permission_mode' && m.request.mode === 'bypassPermissions';
  /* Pick `p`'s request to the program `api` to switch to Bypass permissions, or the pick's outcome when it ends with
     none, and its outcome: [request, outcome]. */
  const switched = async (api, p) => {
    const res = outcome(p);
    const sent = await withTimeout(Promise.race([api.next(toBypass), res.then((r) => ({ request: r }))]), 3000, 'the switch');
    return [sent.request, await res];
  };
  const engineOf = (name, settings, fake, config = tmp(`bypass-confirm-${name}-config`), store = tmp(`bypass-confirm-${name}-store`)) => createEngine({
    env: { PATH: '/nowhere', CLAUDE_CONFIG_DIR: config }, storageDir: store, log: () => {},
    channels: () => [{ name: 'Claude Code', program: process.execPath, args: [], env: {} }], spawn: fake.spawn, claudeSettings: () => ({ ...settings }) });

  /* ---------- no setting: offered, the flag always passed, entered only once confirmed ---------- */
  {
    const fake = standIn();
    const engine = engineOf('plain', {}, fake);
    try {
      const c = await engine.createSession(tmp('bypass-confirm-plain-work'), {});
      eq([offers(c), modeOf(c).bypassAgreed], [true, undefined], 'the mode menu offers Bypass permissions with no setting to allow it, the conversation not in it yet');
      await withTimeout(c.start(), 5000, 'the start');
      const first = fake.starts[0];
      await settle();
      eq([first.args.includes(FLAG), at(first.args, '--permission-mode') === 'bypassPermissions', c.permissionMode() === 'bypassPermissions'], [true, false, false],
        'the program starts with --allow-dangerously-skip-permissions, and not in Bypass permissions');
      const refused = await outcome(c.setOption('mode', 'bypassPermissions'));
      await settle();
      eq([/^rejected: /.test(refused), first.requests.some((r) => r.subtype === 'set_permission_mode' && r.mode === 'bypassPermissions'), modeOf(c).value === 'bypassPermissions'], [true, false, false],
        'a pick of it with no confirmation, as another conversation asks through the module api, is refused while the conversation has not been in it, the program not asked, the mode as it was');
      const why = refused.replace(/^rejected: /, '');
      eq([why.includes(c.id), /has not been in Bypass permissions/.test(why), /mode menu/.test(why), /confirm/.test(why) && /warning/.test(why), why.length <= 200], [true, true, true, true, true],
        'the refusal names the conversation, says why, and says that the user picks it once in that conversation\'s mode menu and confirms the warning, short enough for the module api to pass on whole');
      eq([...await switched(first, c.setOption('mode', 'bypassPermissions', { confirmed: true })), modeOf(c).value, c.permissionMode(), modeOf(c).bypassAgreed], [{ subtype: 'set_permission_mode', mode: 'bypassPermissions' }, 'resolved', 'bypassPermissions', 'bypassPermissions', true],
        'confirmed, the running program is switched to it, and the mode option says the conversation has been in it');
      c.stop('the check starts it again');
      await withTimeout(c.stopped(), 3000, 'the stop');
      await withTimeout(c.start(), 5000, 'the second start');
      const second = fake.starts[1];
      eq([at(second.args, '--permission-mode'), second.args.includes(FLAG)], ['bypassPermissions', true], 'its program started again stays in it, the warning confirmed for this conversation');
      await c.setOption('mode', 'acceptEdits');
      eq(modeOf(c).value, 'acceptEdits', 'another mode is picked as before');
      eq(modeOf(c).bypassAgreed, true, 'which the mode option still says once it is in another mode');
      const [asked, unasked] = await switched(second, c.setOption('mode', 'bypassPermissions'));
      eq([asked, unasked, modeOf(c).value], [{ subtype: 'set_permission_mode', mode: 'bypassPermissions' }, 'resolved', 'bypassPermissions'],
        'once the conversation has been in it, a pick with no confirmation, as another conversation asks through the module api, switches it with no warning');
      /* Its tab closed while the program runs, and the conversation opened again. */
      await switched(second, c.setOption('mode', 'bypassPermissions', { confirmed: true }));
      c.dispose();
      const reopened = await engine.session(c.id);
      eq([reopened === c, modeOf(reopened).value, reopened.permissionMode(), modeOf(reopened).bypassAgreed], [true, 'bypassPermissions', 'bypassPermissions', true],
        'opened again, before its idle program has gone, the conversation is the same one, still in Bypass permissions');
      await withTimeout(reopened.stopped(), 3000, 'the idle program\'s stop');
      await withTimeout(reopened.start(), 5000, 'the start once opened again');
      eq([fake.starts.length, at(fake.starts[2].args, '--permission-mode')], [3, 'bypassPermissions'], 'its next program starts in it');
    } finally {
      await engine.dispose();
    }
  }

  /* ---------- a new conversation that would start in it, and one opened again that was in it ---------- */
  {
    const fake = standIn();
    const store = tmp('bypass-confirm-start-store');
    const config = tmp('bypass-confirm-start-config');
    const settings = { initialPermissionMode: 'bypassPermissions' };
    const engine = engineOf('start', settings, fake, config, store);
    let kept = '';
    try {
      const c = await engine.createSession(tmp('bypass-confirm-start-work'), {});
      eq([modeOf(c).value, modeOf(c).bypassAgreed], ['bypassPermissions', true], 'a new conversation whose initial mode is Bypass permissions is in it');
      await withTimeout(c.start(), 5000, 'the start');
      eq([at(fake.starts[0].args, '--permission-mode'), c.permissionMode()], ['bypassPermissions', 'bypassPermissions'], 'its program starts in it');
      const asked = await engine.createSession(tmp('bypass-confirm-start-work3'), { permissionMode: 'bypassPermissions' });
      eq(modeOf(asked).value, 'bypassPermissions', 'so is one made with Bypass permissions named as its mode, as a copy or a scheduled task makes one');

      const d = await engine.createSession(tmp('bypass-confirm-start-work2'), {});
      await outcome(d.setOption('mode', 'bypassPermissions', { confirmed: true }));
      eq(modeOf(d).value, 'bypassPermissions', 'picked with the warning confirmed, it is in Bypass permissions');
      kept = d.id;
    } finally {
      await engine.dispose();
    }
    /* The same storage in another window: the conversation in Bypass permissions opened again. */
    const again = standIn();
    const other = engineOf('start', {}, again, config, store);
    try {
      const d = await other.session(kept);
      eq([modeOf(d).value, modeOf(d).bypassAgreed], ['bypassPermissions', true], 'opened again, a conversation that was in Bypass permissions is in it');
      await withTimeout(d.start(), 5000, 'the start of the one opened again');
      eq(at(again.starts[0].args, '--permission-mode'), 'bypassPermissions', 'its program starts in it');
    } finally {
      await other.dispose();
    }
  }

  /* ---------- the old setting left in the user settings ---------- */
  {
    const fake = standIn();
    const engine = engineOf('old', { allowDangerouslySkipPermissions: true, initialPermissionMode: 'bypassPermissions' }, fake);
    try {
      const c = await engine.createSession(tmp('bypass-confirm-old-work'), {});
      await withTimeout(c.start(), 5000, 'the start');
      eq([modeOf(c).value, at(fake.starts[0].args, '--permission-mode')], ['bypassPermissions', 'bypassPermissions'], 'with the old setting on, a new conversation starts in its initial mode as with it off');
    } finally {
      await engine.dispose();
    }
    const off = standIn();
    const engine2 = engineOf('old-off', { allowDangerouslySkipPermissions: false }, off);
    try {
      const c = await engine2.createSession(tmp('bypass-confirm-old-off-work'), {});
      await withTimeout(c.start(), 5000, 'the start');
      const [, picked] = await switched(off.starts[0], c.setOption('mode', 'bypassPermissions', { confirmed: true }));
      eq([offers(c), off.starts[0].args.includes(FLAG), picked, modeOf(c).value], [true, true, 'resolved', 'bypassPermissions'], 'nor off does it take Bypass permissions away');
    } finally {
      await engine2.dispose();
    }
  }

  /* ---------- a settings file's defaultMode, and a program that says it runs in it ---------- */
  {
    const fake = standIn();
    const config = tmp('bypass-confirm-file-config');
    fs.writeFileSync(path.join(config, 'settings.json'), JSON.stringify({ permissions: { defaultMode: 'bypassPermissions' } }));
    const engine = engineOf('file', {}, fake, config);
    try {
      const c = await engine.createSession(tmp('bypass-confirm-file-work'), {});
      const before = modeOf(c);
      await withTimeout(c.start(), 5000, 'the start');
      eq([before.value, before.bypassAgreed, at(fake.starts[0].args, '--permission-mode')], ['bypassPermissions', true, null],
        'a settings file whose defaultMode is Bypass permissions is the mode shown before the program starts, and left to start the program, no other mode named');
    } finally {
      await engine.dispose();
    }
    const says = standIn(() => ({ current_permission_mode: 'bypassPermissions' }));
    const engine2 = engineOf('says', {}, says);
    try {
      const c = await engine2.createSession(tmp('bypass-confirm-says-work'), {});
      await withTimeout(c.start(), 5000, 'the start');
      await settle();
      eq([says.starts[0].requests.some((r) => r.subtype === 'set_permission_mode'), c.permissionMode(), modeOf(c).bypassAgreed], [false, 'bypassPermissions', true],
        'a program that says it started in Bypass permissions is left in it');
    } finally {
      await engine2.dispose();
    }
  }

  /* ---------- "Switch to bypass permissions?" answered with Bypass permissions ---------- */
  {
    const sw = { pause_days: 7, offers_setup: false, introduces_setup: false, has_switched: true, asks_reason: false };
    const fake = standIn(() => ({ current_permission_mode: 'auto', bypass_auto_switch: sw }));
    const engine = engineOf('switch', {}, fake);
    try {
      const c = await engine.createSession(tmp('bypass-confirm-switch-work'), {});
      await withTimeout(c.start(), 5000, 'the start');
      await settle();
      const plain = await c.answerBypassSwitch('bypass_now');
      eq([plain.outcome, fake.starts[0].requests.some((r) => r.subtype === 'set_permission_mode' && r.mode === 'bypassPermissions')], ['refused', false],
        'answered with no confirmation from a window it is refused, the program not asked');
    } finally {
      await engine.dispose();
    }
  }
};
