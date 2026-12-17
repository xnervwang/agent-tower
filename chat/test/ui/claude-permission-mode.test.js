// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the permission mode a new Claude Code conversation starts in while nothing names one, and the line that
 * says so at the top of the message box, as in Claude Code's panel: the engine starts such a conversation in auto mode
 * (src/engines/claude/index.js autoByDefault(), startInAuto()) and its autoMode() says the mode is the default's; the
 * page (media/claude-permission-mode.js) shows "Auto mode is now the default" or "Auto mode is on" in an empty
 * conversation until it is closed. Also the Claude Code page's model menu: the check at the right end of a model row
 * with its line under its name, and a switch row with its name only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const PM = require('../../media/claude-permission-mode.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-permission-mode.css'), 'utf8');
const EXTRAS_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8') + fs.readFileSync(path.join(ROOT, 'media', 'claude-extras.css'), 'utf8');
const { createEngine } = require(path.join(ROOT, '..', 'src', 'engines', 'claude', 'index.js'));

/* ---------- the page's line ---------- */

/* Just enough of a document for create(). */
class Node {
  constructor(tag, text) {
    this.tagName = tag; this.kids = []; this.attrs = {}; this.listeners = {}; this.text = text || ''; this.dataset = {}; this.parent = null;
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k]; }
  append(...cs) { for (const c of cs) { c.parent = this; this.kids.push(c); } }
  prepend(c) { c.parent = this; this.kids.unshift(c); }
  replaceChildren(...cs) { this.kids = []; this.append(...cs); }
  remove() { if (this.parent) this.parent.kids = this.parent.kids.filter((k) => k !== this); this.parent = null; }
  addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
  fire(k) { for (const fn of this.listeners[k] || []) fn({ preventDefault() {} }); }
  get textContent() { return this.text + this.kids.map((k) => k.textContent).join(''); }
  set textContent(v) { this.kids = []; this.text = String(v); }
  all(pred, out = []) { for (const c of this.kids) { if (pred(c)) out.push(c); c.all(pred, out); } return out; }
}
const el = (tag, cls, text) => { const n = new Node(tag, text); n.className = cls || ''; return n; };
const icon = (name) => el('i', `codicon codicon-${name}`);
const one = (root, cls) => root.all((n) => (` ${n.className} `).includes(` ${cls} `))[0];
const memoryStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };

/* A page with its message box, in mode `mode` and with `empty` as the conversation's state. */
function pageWith({ mode = 'auto', empty = true, store = memoryStore(), small = false } = {}) {
  const form = el('form', 'composer');
  form.append(el('textarea', 'input'));
  const state = { mode, empty, opened: [], focused: 0, watchers: [] };
  const media = { matches: small, listeners: [], addEventListener(k, fn) { this.listeners.push(fn); } };
  const line = PM.create({ el, icon, form, store, mode: () => state.mode, empty: () => state.empty,
    openLink: (href) => state.opened.push(href), focus: () => { state.focused++; }, media: () => media, observe: (fn) => state.watchers.push(fn) });
  return { form, state, line, store, media, box: () => one(form, 'cl-mode-line') };
}
const AUTO = { nudge: '', noticeSeen: false, fromDefaultFallback: false, available: 'available' };

test('the line shows in an empty conversation in auto mode, with its title by whether auto mode is the default', () => {
  const p = pageWith();
  p.line.onAuto({ auto: { ...AUTO, fromDefaultFallback: true }, mode: 'auto' });
  assert.equal(p.form.kids[0], p.box(), 'at the top of the message box');
  assert.equal(p.box().textContent.startsWith('Auto mode is now the default · Runs what it judges lower-risk, blocks the rest, rarely asks'), true);
  assert.equal(p.box().getAttribute('aria-label'), 'Auto mode is now the default');
  assert.equal(one(p.box(), 'codicon-info') !== undefined, true, 'with its info sign');
  const q = pageWith();
  q.line.onAuto({ auto: AUTO, mode: 'auto' });
  assert.equal(q.box().textContent.startsWith('Auto mode is on · Runs what it judges lower-risk'), true, 'a mode the user chose: Auto mode is on');
});

test('the line does not show outside auto mode, in a conversation with rows, before the program answered, once seen, or in a small page', () => {
  const none = (o, auto = AUTO) => { const p = pageWith(o); p.line.onAuto({ auto, mode: o.mode || 'auto' }); return p.box(); };
  assert.equal(none({ mode: 'default' }), undefined, 'manual mode');
  assert.equal(none({ empty: false }), undefined, 'a conversation with a message');
  assert.equal(none({}, null), undefined, 'the program has not answered yet');
  assert.equal(none({}, { ...AUTO, noticeSeen: true }), undefined, 'the program says the user saw it');
  assert.equal(none({ small: true }), undefined, 'a page too small for it');
  assert.deepEqual(PM.lineOf({ auto: AUTO, mode: 'auto', empty: true }), { kind: 'on', title: 'Auto mode is on' });
  assert.equal(PM.SMALL, '(max-width: 249px), (max-height: 399px)');
});

test('the line goes when the conversation gets a row or leaves auto mode, and comes back with the page grown', () => {
  const p = pageWith({ small: true });
  p.line.onAuto({ auto: AUTO, mode: 'auto' });
  assert.equal(p.box(), undefined);
  p.media.matches = false;
  p.media.listeners.forEach((fn) => fn());
  assert.notEqual(p.box(), undefined, 'the page grew');
  p.state.empty = false;
  p.state.watchers.forEach((fn) => fn());
  assert.equal(p.box(), undefined, 'a row came');
  p.state.empty = true;
  p.state.mode = 'acceptEdits';
  p.line.refresh();
  assert.equal(p.box(), undefined, 'another mode');
});

test('Learn more puts the description and a link in the line, and Show less takes them back', () => {
  const p = pageWith();
  p.line.onAuto({ auto: { ...AUTO, fromDefaultFallback: true }, mode: 'auto' });
  const more = one(p.box(), 'cl-mode-line-more');
  assert.deepEqual([more.textContent, more.getAttribute('aria-expanded')], ['Learn more', 'false']);
  more.fire('click');
  assert.equal(one(p.box(), 'cl-mode-line-words').textContent, `Auto mode is now the default · ${PM.WORDS.more}`);
  const less = one(p.box(), 'cl-mode-line-more');
  assert.deepEqual([less.textContent, less.getAttribute('aria-expanded')], ['Show less', 'true']);
  const link = one(p.box(), 'cl-mode-line-link');
  assert.equal(link.textContent, 'Permission modes');
  link.fire('click');
  assert.deepEqual(p.state.opened, ['https://code.claude.com/docs/en/permission-modes']);
  less.fire('click');
  assert.equal(one(p.box(), 'cl-mode-line-link'), undefined);
  assert.equal(one(p.box(), 'cl-mode-line-words').textContent, 'Auto mode is now the default · Runs what it judges lower-risk, blocks the rest, rarely asks');
});

test('a closed line stays closed on this computer; closing the default\'s closes the other too', () => {
  const store = memoryStore();
  const p = pageWith({ store });
  p.line.onAuto({ auto: { ...AUTO, fromDefaultFallback: true }, mode: 'auto' });
  const x = one(p.box(), 'cl-mode-line-close');
  assert.deepEqual([x.getAttribute('aria-label'), x.title], ['Close', 'Close']);
  x.fire('click');
  assert.equal(p.box(), undefined);
  assert.equal(p.state.focused, 1, 'back to the message box');
  assert.deepEqual([store.getItem(PM.KEYS.fromDefault), store.getItem(PM.KEYS.on)], ['true', 'true']);
  for (const fromDefaultFallback of [true, false]) {
    const again = pageWith({ store });
    again.line.onAuto({ auto: { ...AUTO, fromDefaultFallback }, mode: 'auto' });
    assert.equal(again.box(), undefined, `a later page shows neither line (${fromDefaultFallback})`);
  }
  const other = memoryStore();
  const q = pageWith({ store: other });
  q.line.onAuto({ auto: AUTO, mode: 'auto' });
  one(q.box(), 'cl-mode-line-close').fire('click');
  assert.deepEqual([other.getItem(PM.KEYS.on), other.getItem(PM.KEYS.fromDefault)], ['true', null], 'closing Auto mode is on leaves the default\'s line');
  const r = pageWith({ store: other });
  r.line.onAuto({ auto: { ...AUTO, fromDefaultFallback: true }, mode: 'auto' });
  assert.equal(r.box().getAttribute('aria-label'), 'Auto mode is now the default');
  const s = pageWith({ store: null });
  s.line.onAuto({ auto: AUTO, mode: 'auto' });
  one(s.box(), 'cl-mode-line-close').fire('click');
  assert.equal(s.box(), undefined, 'without a store it closes for the page');
});

test('a Claude Code page creates the line and passes it the auto mode, the mode and the conversation\'s rows', () => {
  assert.match(PAGE, /const PM = AGENT === 'Claude Code' && window\.ClaudePermissionMode \? window\.ClaudePermissionMode\.create\(\{/);
  assert.ok(PAGE.indexOf("if (PM && m.type === 'claudeAuto') PM.onAuto(m);") < PAGE.indexOf('if (CL && CL.handles(m.type)) { CL.onMessage(m); return; }'),
    'claudeAuto reaches the line before claude-extras.js takes it');
  assert.match(PAGE, /if \(CL\) CL\.modeChanged\(\);\n\s*if \(PM\) PM\.refresh\(\);/, 'a new mode');
  assert.match(PAGE, /paintHookWarning\(\);\n\s*if \(PM\) PM\.refresh\(\);/, 'the conversation drawn');
  assert.match(PAGE, /empty: \(\) => drawnOnce && !!welcomeEl && \(!welcomeEl\.classList\.contains\('log-has-rows'\) \|\| \(!!CCAP && CCAP\.asksOnly\(log\)\)\)/);
  assert.match(CSS, /\.cl-mode-line \{[^}]*display: flex;/);
  assert.match(CSS, /\.cl-mode-line-close \{[^}]*margin-left: auto;/);
});

/* ---------- the model menu ---------- */

test('a Claude Code model row with its line under its name has its check at the right end; a switch row has its name only', () => {
  assert.match(PAGE, /if \(current && AGENT === 'Claude Code' && cls\.includes\('described'\)\) row\.append\(el\('span', 'cl-grow'\)\);\n\s*if \(current\) row\.append\(AGENT === 'Codex' \? icon\('check'\) : drawnCheck\(\)\);/);
  assert.match(EXTRAS_CSS, /\.cl-grow \{\n\s*flex: 1 1 auto;/, 'the gap takes the room');
  assert.match(EXTRAS_CSS, /\.menu-item\.model-row\.described \.menu-desc \{[^}]*order: 3;[^}]*flex-basis: 100%;/, 'and the line wraps under the name, the check on the name\'s line');
  const rows = PAGE.slice(PAGE.indexOf('  function renderSwitches() {'), PAGE.indexOf("  switchBox.addEventListener('click'"));
  assert.match(rows, /words\.append\(el\('span', 'model-switch-name', o\.name \|\| o\.id\)\);\n\s*if \(o\.description\) row\.title = o\.description;/);
  assert.equal(rows.includes('model-switch-desc'), false, 'no line under Ultracode');
});

/* ---------- the engine: auto mode as the default ---------- */

/*
 * A spawn that runs a stand-in program in this process: it answers initialize with `models` in the mode it was started
 * with ('default' without one), set_permission_mode with success unless the mode is in `refuse`, and any other control
 * request with success. `starts` has each start's { args, next(pred), modes }, `modes` the mode the program was in as
 * each user message reached it; started(n) resolves with the nth once it starts.
 */
function fakeProgram({ models, refuse = [] }) {
  const starts = [];
  const awaited = new Map();
  const started = (n) => (starts[n] ? Promise.resolve(starts[n]) : new Promise((resolve) => awaited.set(n, resolve)));
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 61000 + starts.length;
    const seen = [], waiting = [];
    const api = {
      args,
      modes: [],
      next: (pred) => new Promise((resolve) => {
        const i = seen.findIndex(pred);
        if (i >= 0) { resolve(seen.splice(i, 1)[0]); return; }
        waiting.push({ pred, resolve });
      }),
    };
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const asked = args.includes('--permission-mode') ? args[args.indexOf('--permission-mode') + 1] : 'default';
    let inMode = asked;
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        if (m.type === 'user') api.modes.push(inMode);
        if (sub === 'set_permission_mode' && refuse.includes(m.request.mode)) {
          out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: `Cannot set permission mode to ${m.request.mode}: auto mode unavailable for this model` } });
        } else if (sub) {
          if (sub === 'set_permission_mode') inMode = m.request.mode;
          const r = sub === 'initialize' ? { commands: [], models, current_permission_mode: asked }
            : sub === 'get_settings' ? { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} }
              : sub === 'set_permission_mode' ? { mode: m.request.mode } : {};
          out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: r } });
        }
        const w = waiting.find((x) => x.pred(m));
        if (w) { waiting.splice(waiting.indexOf(w), 1); w.resolve(m); } else seen.push(m);
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    starts.push(api);
    const waiter = awaited.get(starts.length - 1);
    if (waiter) { awaited.delete(starts.length - 1); waiter(api); }
    return c;
  };
  return { spawn, starts, started };
}

const AUTO_MODELS = [{ value: 'default', resolvedModel: 'claude-fake-1', supportsAutoMode: true }];
const OLD_MODELS = [{ value: 'default', resolvedModel: 'claude-fake-1' }];
const temps = [];
const temp = (name) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `pm-${name}-`)); temps.push(d); return d; };
test.after(() => { for (const d of temps) fs.rmSync(d, { recursive: true, force: true }); });

/* An engine whose conversations run the stand-in program, with the window's settings `settings`; `logged(re)` resolves
   once a log line matches. */
function engineWith({ models = AUTO_MODELS, refuse = [], settings = { initialPermissionMode: '' }, userSettings = null } = {}) {
  const config = temp('config');
  if (userSettings) fs.writeFileSync(path.join(config, 'settings.json'), JSON.stringify(userSettings));
  const fake = fakeProgram({ models, refuse });
  const lines = [], waits = [];
  const log = (line) => { lines.push(String(line)); for (const w of waits.splice(0)) { if (w.re.test(line)) w.resolve(line); else waits.push(w); } };
  const engine = createEngine({ env: { PATH: '/nowhere', CLAUDE_CONFIG_DIR: config }, storageDir: temp('store'), log,
    channels: () => [{ name: 'Claude Code', program: process.execPath, args: [], env: {} }], spawn: fake.spawn, claudeSettings: () => ({ ...settings }) });
  const logged = (re) => { const hit = lines.find((l) => re.test(l)); return hit ? Promise.resolve(hit) : new Promise((resolve) => waits.push({ re, resolve })); };
  return { engine, fake, logged };
}
const modeArg = (args) => (args.includes('--permission-mode') ? args[args.indexOf('--permission-mode') + 1] : null);
const setMode = (m) => m.type === 'control_request' && m.request.subtype === 'set_permission_mode';
/* The conversation's next options event in which its mode is `mode`. */
const modeBecomes = (c, mode) => new Promise((resolve) => {
  const off = c.on((ev) => { if (ev.type === 'options' && (ev.options || []).some((o) => o.id === 'mode' && o.value === mode)) { off(); resolve(); } });
});
/* The first mode the conversation's program is asked to switch to, once the user picks Plan: 'plan' says it was asked
   for no other before. */
const firstAsked = async (c, api) => { const pick = c.setOption('mode', 'plan'); const m = await api.next(setMode); await pick; return m.request.mode; };

test('with nothing naming a mode, a new conversation\'s program is asked for auto mode once it lists a model that runs it, and later ones start in it', async () => {
  const { engine, fake } = engineWith();
  try {
    const c = await engine.createSession(temp('work'), {});
    const toAuto = modeBecomes(c, 'auto');
    await c.start();
    const api = fake.starts[0];
    assert.equal(modeArg(api.args), null, 'the first program, which listed no models yet, starts in its own mode');
    assert.equal((await api.next(setMode)).request.mode, 'auto', 'and is asked for auto mode');
    await toAuto;
    assert.deepEqual([c.permissionMode(), c.autoMode().fromDefaultFallback], ['auto', true], 'auto mode as the default');
    const d = await engine.createSession(temp('work'), {});
    assert.equal(d.options().find((o) => o.id === 'mode').value, 'auto', 'the next one shows auto mode before its program starts');
    await d.start();
    const next = fake.starts[1];
    assert.equal(modeArg(next.args), 'auto', 'and its program starts in it');
    assert.equal(d.autoMode().fromDefaultFallback, true);
    assert.equal(await firstAsked(d, next), 'plan', 'without being asked again');
    assert.equal(d.autoMode().fromDefaultFallback, false, 'a mode picked after it is not the default\'s');
  } finally { await engine.dispose(); }
});

test('a program that refuses auto mode stays in manual mode, and one that lists no model that runs it is not asked', async () => {
  {
    const { engine, fake, logged } = engineWith({ refuse: ['auto'] });
    try {
      const c = await engine.createSession(temp('work'), {});
      await c.start();
      assert.equal((await fake.starts[0].next(setMode)).request.mode, 'auto');
      await logged(/auto mode as the default was refused/);
      assert.equal(c.permissionMode(), 'default', 'refused: manual mode');
      assert.equal(c.autoMode().fromDefaultFallback, false);
    } finally { await engine.dispose(); }
  }
  {
    const { engine, fake } = engineWith({ models: OLD_MODELS });
    try {
      const c = await engine.createSession(temp('work'), {});
      await c.start();
      assert.equal(await firstAsked(c, fake.starts[0]), 'plan', 'a program whose models do not say they run auto mode is not asked for it');
      const d = await engine.createSession(temp('work'), {});
      await d.start();
      assert.equal(modeArg(fake.starts[1].args), null, 'nor started in it later');
    } finally { await engine.dispose(); }
  }
  {
    const { engine, fake } = engineWith({ models: [{ value: 'default', resolvedModel: 'claude-fake-1', supportsAutoMode: false }, { value: 'opus', resolvedModel: 'claude-fake-2', supportsAutoMode: true }] });
    try {
      const c = await engine.createSession(temp('work'), {});
      await c.start();
      assert.equal(await firstAsked(c, fake.starts[0]), 'plan', 'nor one whose model cannot run it');
    } finally { await engine.dispose(); }
  }
});

test('a mode the settings name, or one Claude Code\'s settings start the folder in, is not replaced by auto mode', async () => {
  for (const [what, o, arg] of [
    ['the initial mode setting', { settings: { initialPermissionMode: 'manual' } }, 'default'],
    ['a mode picked in an earlier conversation', { settings: { initialPermissionMode: 'acceptEdits' } }, 'acceptEdits'],
    ['permissions.defaultMode in Claude Code\'s user settings', { userSettings: { permissions: { defaultMode: 'acceptEdits' } } }, null],
    ['a host that gives no initial mode', { settings: {} }, null],
  ]) {
    const { engine, fake } = engineWith(o);
    try {
      const c = await engine.createSession(temp('work'), {});
      await c.start();
      assert.equal(modeArg(fake.starts[0].args), arg, `${what}: its start`);
      assert.equal(await firstAsked(c, fake.starts[0]), 'plan', `${what}: no auto mode asked for`);
      const d = await engine.createSession(temp('work'), {});
      await d.start();
      assert.equal(modeArg(fake.starts[1].args), arg, `${what}: nor in the next conversation`);
    } finally { await engine.dispose(); }
  }
});

const isUser = (m) => m.type === 'user';

test('a message sent before the program listed its models waits for auto mode and reaches the program in it', async () => {
  const { engine, fake } = engineWith();
  try {
    const c = await engine.createSession(temp('work'), {});
    const toAuto = modeBecomes(c, 'auto');
    c.send('hello').catch(() => {});
    const api = await fake.started(0);
    assert.equal(modeArg(api.args), null, 'the program, which listed no models yet, starts in its own mode');
    await api.next(isUser);
    assert.deepEqual(api.modes, ['auto'], 'the message reached the program once it was in auto mode');
    await toAuto;
    assert.deepEqual([c.permissionMode(), c.autoMode().fromDefaultFallback], ['auto', true], 'auto mode as the default');
    assert.equal((await api.next(setMode)).request.mode, 'auto', 'it was asked for auto mode');
    assert.equal(await firstAsked(c, api), 'plan', 'and it is not asked again');
    const d = await engine.createSession(temp('work'), {});
    d.send('again').catch(() => {});
    const next = await fake.started(1);
    await next.next(isUser);
    assert.deepEqual([modeArg(next.args), next.modes], ['auto', ['auto']], 'the next conversation starts in it');
  } finally { await engine.dispose(); }
});

test('a message sent before the program listed its models still goes when auto mode is refused, ruled out or not offered', async () => {
  for (const [what, o] of [
    ['refused', { refuse: ['auto'] }],
    ['no model that runs it', { models: OLD_MODELS }],
    ['its model cannot run it', { models: [{ value: 'default', resolvedModel: 'claude-fake-1', supportsAutoMode: false }, { value: 'opus', resolvedModel: 'claude-fake-2', supportsAutoMode: true }] }],
  ]) {
    const { engine, fake, logged } = engineWith(o);
    try {
      const c = await engine.createSession(temp('work'), {});
      c.send('hello').catch(() => {});
      const api = await fake.started(0);
      await api.next(isUser);
      assert.deepEqual([api.modes, c.permissionMode()], [['default'], 'default'], `${what}: the message reached the program in manual mode`);
      assert.equal(await firstAsked(c, api), o.refuse ? 'auto' : 'plan', `${what}: asked for auto mode only where it is offered`);
      if (o.refuse) await logged(/auto mode as the default was refused/);
    } finally { await engine.dispose(); }
  }
});

test('a mode picked before the program listed its models is kept for the message sent then', async () => {
  for (const mode of ['default', 'acceptEdits']) {
    const { engine, fake } = engineWith();
    try {
      const c = await engine.createSession(temp('work'), {});
      await c.setOption('mode', mode);
      c.send('hello').catch(() => {});
      const api = await fake.started(0);
      await api.next(isUser);
      assert.deepEqual([modeArg(api.args), api.modes, c.permissionMode()], [mode, [mode], mode], `${mode}: the program starts and takes the message in it`);
      assert.equal(await firstAsked(c, api), 'plan', `${mode}: no auto mode asked for`);
    } finally { await engine.dispose(); }
  }
});
