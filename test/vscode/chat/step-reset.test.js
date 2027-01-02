// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/* What one step of the window tests leaves for the next, put back between them (lib/step-R().js): the user's and
   the workspace's settings, the webviews' localStorage, what is left open over the window and what the chat pages
   remember; run.js and test/vscode/ui.js putting it back between steps, the settings of lib/cc-compare.js kept to the
   steps that picture Claude Code's panel; and two steps that read what an earlier step left: big-image's open dialog
   taking the file before Enter (lib/big-image.js pickFile) and box-other-keys finding no quick input open before
   Ctrl+O (lib/box-other-keys.js). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const LIB = path.join(__dirname, 'lib');
/* Loaded by each test, so that each fails on its own where the module is missing. */
const R = () => require(path.join(LIB, 'step-reset.js'));

const tmp = (name) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `step-reset-${name}-`)));
const until = async (f, ms = 2000, every = 5) => {
  const end = Date.now() + ms;
  for (;;) {
    let v;
    try { v = await f(); } catch (_) { v = false; }
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, every));
  }
};

/* A window's settings as far as step-reset reaches them: call() runs its bodies against the files of `files`, the way
   VS Code's configuration API writes them, refusing the keys `refuse` matches, as VS Code refuses a setting no
   extension declares; `calls` records each body's first words. */
function fakeWindow(files, { refuse = /^$/ } = {}) {
  const calls = [];
  const fileOf = (scope) => files.find((f) => f.scope === scope).file;
  const call = async (body, arg) => {
    calls.push({ body: body.slice(0, 40), arg });
    if (body === undefined) return null;
    if (/ConfigurationTarget\.Workspace : vscode\.ConfigurationTarget\.Global;/.test(body) && /update\(c\.key/.test(body)) {
      const refused = [];
      const file = fileOf(arg.scope);
      const o = R().readSettings(file) || {};
      for (const c of arg.changes) {
        if (refuse.test(c.key)) { refused.push({ key: c.key, error: `Unable to write to User Settings because ${c.key} is not a registered configuration.` }); continue; }
        if (c.remove) delete o[c.key];
        else o[c.key] = c.value;
      }
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(o));
      return refused;
    }
    if (/inspect\(c\.key\)/.test(body)) {
      const o = R().readSettings(fileOf(arg.scope)) || {};
      return arg.changes.filter((c) => (c.remove ? c.key in o : JSON.stringify(o[c.key]) !== JSON.stringify(c.value))).map((c) => c.key);
    }
    if (/closeQuickOpen/.test(body)) return true;
    throw new Error(`the fake window does not know ${body.slice(0, 60)}`);
  };
  return { call, calls };
}

test('settingsChanges() gives what takes the settings back: a changed key its old value, an added one removed, a removed one back', () => {
  const was = { a: 1, b: { x: [1, 2] }, c: 'same', gone: true };
  const now = { a: 2, b: { x: [1, 2] }, c: 'same', added: 'x' };
  assert.deepStrictEqual(R().settingsChanges(was, now), [{ key: 'a', value: 1 }, { key: 'added', remove: true }, { key: 'gone', value: true }]);
  assert.deepStrictEqual(R().settingsChanges(was, was), []);
  assert.deepStrictEqual(R().settingsChanges({}, {}), []);
});

test('a step that changes, adds and removes settings finds them put back when it ends, through the API and the file for a key the API refuses', async () => {
  const dir = tmp('settings');
  const files = R().settingsFiles({ user: path.join(dir, 'user'), folder: path.join(dir, 'ws') });
  fs.mkdirSync(path.dirname(files[0].file), { recursive: true });
  fs.writeFileSync(files[0].file, JSON.stringify({ 'workbench.colorTheme': 'Default Dark Modern', 'agentTower.chat.dailyTip': false, 'claudeCode.disableLoginPrompt': true }));
  const w = fakeWindow(files, { refuse: /^claudeCode\./ });
  const notes = [];
  const r = R().createStepReset({ call: () => w.call, until, files, say: (l) => notes.push(l) });
  await r.begin('cards-bash');
  /* What the step did: a theme, a setting of its own, one of an extension that is not installed, and the workspace's. */
  fs.writeFileSync(files[0].file, JSON.stringify({ 'workbench.colorTheme': 'Default Light Modern', 'agentTower.chat.preferredLocation': 'sidebar' }));
  fs.mkdirSync(path.dirname(files[1].file), { recursive: true });
  fs.writeFileSync(files[1].file, JSON.stringify({ 'files.exclude': { '**/x': true } }));
  await r.end();
  assert.deepStrictEqual(R().readSettings(files[0].file), { 'workbench.colorTheme': 'Default Dark Modern', 'agentTower.chat.dailyTip': false, 'claudeCode.disableLoginPrompt': true });
  assert.deepStrictEqual(R().readSettings(files[1].file), {});
  assert.ok(notes.some((n) => /cards-bash left .*workbench\.colorTheme.*agentTower\.chat\.preferredLocation.*in the user's settings/.test(n)), notes.join('\n'));
  assert.ok(notes.some((n) => /claudeCode\.disableLoginPrompt written into User\/settings\.json itself/.test(n)), notes.join('\n'));
  assert.ok(notes.some((n) => /files\.exclude changed in the workspace folder's settings/.test(n)), notes.join('\n'));
});

test("a step that a later step needs keeps the settings it leaves, and a step's own settings are there only while it runs", async () => {
  const dir = tmp('keep');
  const files = R().settingsFiles({ user: path.join(dir, 'user'), folder: '' });
  fs.mkdirSync(path.dirname(files[0].file), { recursive: true });
  fs.writeFileSync(files[0].file, JSON.stringify({ base: 1 }));
  const w = fakeWindow(files, { refuse: /^claudeCode\./ });
  const notes = [];
  const r = R().createStepReset({ call: () => w.call, until, files, keep: new Set(['opencode']), say: (l) => notes.push(l) });
  await r.begin('opencode');
  fs.writeFileSync(files[0].file, JSON.stringify({ base: 1, left: 'for modes' }));
  await r.end();
  assert.deepStrictEqual(R().readSettings(files[0].file), { base: 1, left: 'for modes' }, 'kept');
  const own = { 'claudeCode.claudeProcessWrapper': '/w', 'claudeCode.disableLoginPrompt': true };
  await r.begin('cc-compare', { settings: own });
  assert.deepStrictEqual(R().readSettings(files[0].file), { base: 1, left: 'for modes', ...own }, 'while the step runs');
  await r.end();
  assert.deepStrictEqual(R().readSettings(files[0].file), { base: 1, left: 'for modes' }, 'after it');
  assert.deepStrictEqual(notes.filter((n) => /^cc-compare/.test(n) && !/ in the user's settings while it runs/.test(n)),
    ["cc-compare's own claudeCode.claudeProcessWrapper, claudeCode.disableLoginPrompt taken out of the user's settings again (claudeCode.claudeProcessWrapper, claudeCode.disableLoginPrompt written into User/settings.json itself (Unable to write to User Settings because claudeCode.claudeProcessWrapper is not a registered configuration.))"],
    'said as its own settings, not as what it left');
});

test('what the chat pages remember across conversations is put back as the step found it', async () => {
  const mem = { claude: '', opencode: 'fake/fake-small' };
  const ext = async (body, arg) => {
    if (/claudeLastMode\(arg\)/.test(body)) { mem.claude = arg; return true; }
    if (/openCodeKept\(arg\)/.test(body)) { mem.opencode = arg; return true; }
    if (/claudeLastMode/.test(body)) return mem.claude;
    if (/openCodeKept/.test(body)) return mem.opencode;
    return null;
  };
  const notes = [];
  const r = R().createStepReset({ call: () => null, ext, until, files: [], say: (l) => notes.push(l), memo: true });
  await r.begin('narrow-sidebar');
  mem.claude = 'acceptEdits';
  mem.opencode = 'fake/fake-large';
  await r.end();
  assert.deepStrictEqual(mem, { claude: '', opencode: 'fake/fake-small' });
  assert.strictEqual(notes.length, 2, notes.join('\n'));
});

/* A frame of a webview: its own window, Storage class and localStorage on the origin's storage `area` (a Map shared by
   every frame of that origin), as a browser gives each frame its own objects over one storage area. run(plan) is the
   journal as a step starts in it, or as its page's script before its scripts. */
function frame(area, protocol = 'vscode-webview:') {
  class Storage {
    getItem(k) { return this._area.has(String(k)) ? this._area.get(String(k)) : null; }
    setItem(k, v) { this._area.set(String(k), String(v)); }
    removeItem(k) { this._area.delete(String(k)); }
    clear() { this._area.clear(); }
    key(i) { return [...this._area.keys()][i] ?? null; }
    get length() { return this._area.size; }
  }
  const local = Object.assign(new Storage(), { _area: area });
  const session = Object.assign(new Storage(), { _area: new Map() });
  const ctx = vm.createContext({ location: { protocol }, localStorage: local, sessionStorage: session });
  ctx.window = ctx;
  const run = (plan) => { const r = vm.runInContext(R().storageScript(plan), ctx); return r && r.put ? { ...r, put: [...r.put] } : r; };
  return { ctx, local, session, run };
}
const KEY = 'agent-tower-claude-permission-destination';

test("what a step changed in a webview's localStorage is put back as the next step starts, in the frame open then", () => {
  const area = new Map([[KEY, 'localSettings']]);
  const a = frame(area);
  assert.deepStrictEqual(a.run({ epoch: 1, kept: [0], via: 'step' }), { at: 1, put: [], via: 'step' });
  a.local.setItem(KEY, 'session');
  a.local.setItem('agentTower.sentOnce', 'true');
  a.local.setItem(KEY, 'userSettings');
  assert.strictEqual(a.local.getItem(KEY), 'userSettings');
  const r = a.run({ epoch: 2, kept: [0], via: 'step' });
  assert.deepStrictEqual(r.put.sort(), [KEY, 'agentTower.sentOnce'].sort());
  assert.strictEqual(a.local.getItem(KEY), 'localSettings');
  assert.strictEqual(a.local.getItem('agentTower.sentOnce'), null, 'a key the step added is taken out');
});

test("with no frame open as the step ends, the next webview's outer frame puts the storage back before the page inside it reads it; a frame of the same step does not", () => {
  const area = new Map();
  const a = frame(area);
  a.run({ epoch: 1, kept: [0], via: 'step' });
  a.local.setItem(KEY, 'session');
  /* The step closes that tab and opens another: the same step, its change stays. */
  const b = frame(area);
  b.run({ epoch: 1, kept: [0], via: 'init' });
  assert.strictEqual(b.local.getItem(KEY), 'session');
  b.local.removeItem(KEY);
  b.local.setItem(KEY, 'projectSettings');
  /* The next step's first webview, with no frame open in between: its outer frame, before its scripts. */
  const outer = frame(area);
  assert.deepStrictEqual(outer.run({ epoch: 2, kept: [0], via: 'init' }), { at: 2, put: [KEY], via: 'init' });
  const inner = frame(area);
  assert.strictEqual(inner.local.getItem(KEY), null, 'the page inside finds it as the step before found it');
  /* A frame left from the earlier step, told of the new step later, puts nothing back twice. */
  assert.deepStrictEqual(a.run({ epoch: 2, kept: [0], via: 'step' }).put, []);
});

test('the changes of a step a later one needs stay, a plan older than the journal is not taken, and sessionStorage is left alone', () => {
  const area = new Map([[KEY, 'localSettings']]);
  const a = frame(area);
  a.run({ epoch: 1, kept: [0], via: 'step' });
  a.local.setItem(KEY, 'session');
  a.session.setItem('scroll', '40');
  a.run({ epoch: 2, kept: [0, 1], via: 'step' });
  assert.strictEqual(a.local.getItem(KEY), 'session', 'kept');
  a.local.setItem(KEY, 'userSettings');
  assert.deepStrictEqual(a.run({ epoch: 1, kept: [0], via: 'init' }).put, [], 'an older plan');
  a.local.setItem('x', '1');
  a.run({ epoch: 3, kept: [0, 1], via: 'step' });
  assert.strictEqual(a.local.getItem(KEY), 'session', "the changes under step 2 went, step 1's stayed");
  assert.strictEqual(a.local.getItem('x'), null);
  assert.strictEqual(a.session.getItem('scroll'), '40');
});

test('outside the frames of webviews the journal does nothing', () => {
  const area = new Map([[KEY, 'a']]);
  const w = frame(area, 'vscode-file:');
  assert.strictEqual(w.run({ epoch: 1, kept: [0], via: 'init' }), null);
  assert.deepStrictEqual([...area.keys()], [KEY], 'no journal written');
});

/* A page as closeLeftOpen() and noQuickInput() read it: a quick input shown until `closes` says it went. */
function fakePage({ quick = false, title = 'Attach files from your computer' } = {}) {
  const state = { quick, pressed: [] };
  return {
    state,
    isClosed: () => false,
    locator: () => ({ first: () => ({ isVisible: async () => state.quick }) }),
    evaluate: async (fn, arg) => {
      const src = String(fn);
      if (/quick-input-title/.test(src)) return title;
      return null;
    },
    keyboard: { press: async (k) => { state.pressed.push(k); } },
  };
}

test('a quick input a step left open is closed before the next step, with the window\'s closeQuickOpen, and said', async () => {
  const page = fakePage({ quick: true });
  const call = async (body) => { if (/closeQuickOpen/.test(body)) page.state.quick = false; return true; };
  const left = await R().closeLeftOpen({ page, call, until });
  assert.strictEqual(left.length, 1);
  assert.match(left[0], /^a quick input \(Attach files from your computer\) was closed$/);
  assert.deepStrictEqual(page.state.pressed, [], 'no key is pressed for it');
  assert.deepStrictEqual(await R().closeLeftOpen({ page, call, until }), []);
});

test('noQuickInput() says what was open and whether it went', async () => {
  const page = fakePage({ quick: true });
  let closes = 0;
  const call = async (body) => { if (/closeQuickOpen/.test(body)) { closes++; page.state.quick = false; } return true; };
  assert.deepStrictEqual(await R().noQuickInput({ page, call, until }), { was: 'Attach files from your computer', closed: true });
  assert.deepStrictEqual(await R().noQuickInput({ page, call, until }), { was: '', closed: true });
  assert.strictEqual(closes, 1);
  const stuck = fakePage({ quick: true });
  assert.strictEqual((await R().noQuickInput({ page: stuck, call: async () => true, until: (f) => until(f, 50) })).closed, false);
});

test("big-image's open dialog: the file's row ticked once the list has it, Enter only once the dialog counts it, and a dialog left open closed", async () => {
  const { pickFile } = require(path.join(LIB, 'big-image.js'));
  /* A dialog that lists the file's folder on the third read after the path is typed, ticks a row clicked, and closes on
     Enter once a row is ticked. */
  const fake = ({ closes = true } = {}) => {
    const events = [];
    const d = { shown: true, reads: 0, ticked: false };
    const field = {
      waitFor: async () => {},
      fill: async (v) => { events.push(`fill ${path.basename(v)}`); d.reads = 0; },
      press: async (k) => { events.push(`press ${k}${d.ticked ? ' ticked' : ''}`); if (closes && d.ticked) d.shown = false; },
    };
    const page = {
      locator: (sel) => ({
        first: () => (/input\.input/.test(sel) ? field : null),
        filter: ({ hasText }) => ({ first: () => ({ click: async () => { events.push(`click ${hasText}${d.reads >= 3 ? '' : ' before it is listed'}`); if (d.reads >= 3) d.ticked = true; } }) }),
      }),
      evaluate: async (fn, name) => {
        d.reads++;
        const row = d.reads >= 3 && name === 'big-screen.png' ? { ticked: d.ticked } : null;
        return { shown: d.shown, row, count: d.ticked ? '1 Selected' : '0 Selected' };
      },
    };
    return { page, events, d };
  };
  const a = fake();
  const r = await pickFile({ page: a.page, call: async () => true, until, file: path.join('/x', 'big-screen.png'), ms: 2000 });
  assert.deepStrictEqual(r, { shown: true, took: true, closed: true });
  assert.deepStrictEqual(a.events, ['fill big-screen.png', 'click big-screen.png', 'press Enter ticked']);

  const b = fake({ closes: false });
  let closed = 0;
  const r2 = await pickFile({ page: b.page, call: async (body) => { if (/closeQuickOpen/.test(body)) { closed++; b.d.shown = false; } return true; }, until, file: '/x/big-screen.png', ms: 1000 });
  assert.deepStrictEqual(r2, { shown: true, took: true, closed: false });
  assert.strictEqual(closed, 1, 'the dialog that stayed open is closed');
});

test("box-other-keys' Ctrl+O clears a quick input left open before its keys, and checks none is open, before it reads Quick Open from one showing", () => {
  const src = fs.readFileSync(path.join(LIB, 'box-other-keys.js'), 'utf8');
  const body = src.slice(src.indexOf('const ctrlO = async'), src.indexOf('const rowsNow ='));
  assert.ok(body.length > 0, 'ctrlO is there');
  const clear = body.indexOf('noQuickInput(');
  assert.ok(clear > 0 && clear < body.indexOf('KEYS.thoughts'), 'noQuickInput() before the first key');
  assert.match(body, /check\(before\.closed, `\$\{name\}: no quick input is open before the keys`/);
});

test('run.js awaits each of its steps, puts back what the step before left before the next starts, and gives cc-compare\'s settings to its steps alone', () => {
  const src = fs.readFileSync(path.join(__dirname, 'run.js'), 'utf8');
  const calls = src.match(/(^|[^.A-Za-z_])step\('[^']+'\)/gm) || [];
  assert.ok(calls.length > 40, `${calls.length} steps started in run.js`);
  const bare = src.split('\n').filter((l) => /(^|[^.A-Za-z_])step\('/.test(l) && !/await step\('/.test(l));
  assert.deepStrictEqual(bare, [], 'every step() of run.js is awaited');
  const def = src.slice(src.indexOf('const step = async (name) => {'), src.indexOf('/* Runs `body`, the steps whose stand-ins'));
  assert.ok(def.includes('await reset.end();') && def.indexOf('await reset.end();') < def.indexOf('stepNow = name;'), 'the step before is put back first');
  assert.match(def, /await reset\.begin\(name, \{ settings: ccPrepared && ccCompare\.wanted\(new Set\(\[name\]\)\) \? ccPrepared\.settings : null \}\);/);
  assert.match(src, /const keepLeft = new Set\(stepFilter\.BASE\);/);
  assert.match(src, /if \(ccPrepared\) \{\s+const gone = Object\.keys\(ccPrepared\.settings\)\.map\(\(key\) => \(\{ key, remove: true \}\)\);/, 'taken out before the first step');
  const steps = fs.readFileSync(path.join(LIB, 'steps.js'), 'utf8');
  assert.match(steps, /if \(await step\(s\.name\)\) await s\.run\(context\);/, 'lib/steps.js waits for step() too');
  const ui = fs.readFileSync(path.join(__dirname, '..', 'ui.js'), 'utf8');
  const coreStep = ui.slice(ui.indexOf('const step = async (name, fn) => {'), ui.indexOf('const needs = (name) =>'));
  assert.ok(coreStep.indexOf('await reset.begin(name);') < coreStep.indexOf('await fn();') && coreStep.indexOf('await fn();') < coreStep.indexOf('await reset.end()'),
    'test/vscode/ui.js puts back what each step left as it ends');
});

test("lib/step-source.js reads an awaited step() as the step it was: its if's test without the await, and a line of its own as bare", () => {
  const { sites } = require(path.join(LIB, 'step-source.js'));
  const src = [
    'async function main() {',
    "  if (await step('one')) {",
    '    await a();',
    '  }',
    "  await step('two');",
    "  if (!real && await step('three')) await b();",
    "  if ((real || line >= 2) && await step('four')) {",
    '  }',
    '}',
  ].join('\n');
  const got = sites(src).filter((s) => s.kind === 'step').map((s) => ({ name: s.name, cond: s.cond, form: s.form }));
  assert.deepStrictEqual(got, [
    { name: 'one', cond: '', form: 'block' },
    { name: 'two', cond: '', form: 'bare' },
    { name: 'three', cond: '!real', form: 'line' },
    { name: 'four', cond: '(real || line >= 2)', form: 'block' },
  ]);
});
