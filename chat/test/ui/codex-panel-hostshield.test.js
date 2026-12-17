// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Review hooks on a Codex page while agentTower.chat.runInBackground has the conversations run in the conversation host
 * (src/agent-host/host.js), and the same without it. The window's backend is src/host/backend.js as chat/index.js makes
 * it, its engines src/agent-host/remote.js with a host started here, or the window's own; the page's host part is
 * src/host/codex-hooks.js with the engine chat/index.js gives it, backend.engine('codex'), which with the host is the
 * host's Codex engine as the window sees it: its hookList and setHookState go to the host, and its
 * onDidChangeCodexSettings is the host's. The conversation runs on the stand-in app-server
 * (test/fake-codex-app-server.js) with its settings answers (test/fake-codex/settings.js), which list the work plan
 * plugin's hook waiting for trust and one of the user's own trusted already.
 *
 * The page has the Review hooks button saying one needs approval; Allow all trusts it through the app-server that holds
 * the conversation, and the button goes. A trust written by another app-server, as the work plan's trust dialog writes
 * it, tells the page nothing until the window has the engine's app-servers read config.toml again (the trust reload of
 * chat/index.js, with backend.statusEngine('codex')): with the host that is the app-server in the host that holds the
 * conversation, which then runs the hooks from its next turn, and the page reads its hooks again and drops the button.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createBackend } = require('../../src/host/backend');
const { createCodexHooks } = require('../../src/host/codex-hooks');
const { createConfigReload } = require('../../src/host/codex-config-reload');
const HK = require('../../media/codex-hooks.js');

const ROOT = path.join(__dirname, '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const SETTINGS_FAKE = path.join(ROOT, 'test', 'fake-codex', 'settings.js');
const H = (f) => require(path.join(ROOT, 'src', 'agent-host', f));
const plugin = require(path.join(ROOT, 'src', 'engines', 'codex', 'plugin.js'));
const PLUGIN_HOOK = 'agent-work-plan@agent-tower:hooks/hooks.json:pre_tool_use:0:0';
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cx-hs-')));
const lines = (file) => { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };

/* A small stand-in for the elements the page part makes. */
function fakeEl(tag = 'div') {
  return {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, disabled: false,
    title: '', type: '', _text: '', checked: false,
    get textContent() { return this._text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return {
        add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); },
        remove: (...c) => { self.className = list().filter((x) => !c.includes(x)).join(' '); },
        toggle: (c, on) => { const want = on === undefined ? !list().includes(c) : !!on; if (want) self.classList.add(c); else self.classList.remove(c); return want; },
        contains: (c) => list().includes(c),
      };
    },
    append(...kids) { for (const k of kids) { if (k && typeof k === 'object') { if (k.parent) k.remove(); k.parent = this; } this.children.push(k); } },
    insertBefore(k, ref) { if (k.parent) k.remove(); k.parent = this; const i = this.children.indexOf(ref); if (i < 0) this.children.push(k); else this.children.splice(i, 0, k); },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    click() { if (!this.disabled) for (const fn of this.listeners.click || []) fn({ target: this, preventDefault() {}, stopPropagation() {} }); },
    focus() {},
    querySelector() { return null; },
    find(pred) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) return c; const f = c.find(pred); if (f) return f; } return null; },
  };
}
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (name) => el('span', `codicon codicon-${name}`);

/*
 * A window with one Codex conversation in /w on channel A and its page: with `host`, the conversation runs in a
 * conversation host started here. `log` is the file the app-server that holds the conversation writes each request to.
 */
async function windowWith(host) {
  const base = tmp();
  const settingsFile = path.join(base, 'settings.json');
  fs.writeFileSync(settingsFile, JSON.stringify({ config: { hooks: { state: { 'user:hooks.json:stop:0:0': { trusted_hash: 'sha256:def' } } } } }));
  const env = { FAKE_CODEX_EXTRA: SETTINGS_FAKE, FAKE_CODEX_SETTINGS_FILE: settingsFile };
  const log = path.join(base, 'conversation-app-server.jsonl');
  const said = [];
  const say = (l) => said.push(String(l));
  const codex = { channels: () => [{ name: 'A', program: process.execPath, args: [FAKE], env: { ...env, FAKE_CODEX_LOG: log } }], storageDir: path.join(base, 'store'),
    codexSettings: () => ({}), onDidChangeSettings: () => ({ dispose() {} }) };
  let theHost = null;
  let backend;
  if (host) {
    const d = H('dirs.js').dirs(path.join(base, 'h'));
    const runners = H('runners.js').createRunners({ d, node: process.execPath, log: say });
    const contexts = H('context.js').createContexts({ log: say, spawn: runners.spawn, d });
    const { createBackend: createRouter } = require(path.join(ROOT, 'src', 'engines', 'index.js'));
    theHost = H('host.js').createHost({ d, version: 't', log: say, runners, idleConversationMs: 60000, idleHostMs: 60000,
      makeBackend: () => createRouter({ engines: contexts.contexts(), log: say }), onConfigure: (p) => { contexts.update(p); }, onExit: () => {} });
    assert.deepEqual(await theHost.listen(), { listening: true }, 'the conversation host listens');
    const remote = H('remote.js');
    backend = createBackend({ host: true, options: { engines: { codex }, log: say },
      load: () => ({ createBackend: (o) => remote.createBackend({ ...o, dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000 }) }) });
  } else {
    backend = createBackend({ options: { engines: { codex }, log: say }, load: () => require(path.join(ROOT, 'src', 'engines', 'index.js')) });
  }
  assert.equal(backend.usesHost, host, host ? 'the window uses the conversation host' : 'the window runs its conversations itself');
  const conv = await backend.createSession('/w', { channel: 'A' });

  /* The page part and its host part, wired as a chat page wires them (codex-composer.js passes the messages on). */
  const waiting = [];
  const posted = [];
  const tools = el('div', 'tools');
  let part = null;
  const page = HK.create({ api: { postMessage: (m) => { part.onMessage(m); } }, el, icon, tools, input: { focus() {} } });
  part = createCodexHooks({ conversation: conv, engine: () => backend.engine('codex'), log: say,
    post: (m) => {
      posted.push(m);
      page.onMessage(m);
      for (const w of waiting.splice(0)) { if (w.type === m.type) w.done(m); else waiting.push(w); }
    },
    vscode: { commands: { executeCommand: () => Promise.resolve() } } });
  /* The next message of `type` the host part posts to the page. */
  const next = (type) => new Promise((done) => waiting.push({ type, done }));
  const button = () => tools.find((c) => c.classList.contains('cx-hooks-btn'));
  return {
    base, env, log, said, backend, conv, page, part, posted, next, button,
    async close() {
      part.dispose();
      conv.dispose();
      await backend.dispose();
      if (theHost) await theHost.close({});
    },
  };
}

for (const host of [true, false]) {
  const where = host ? 'with the conversation host' : 'without the conversation host';

  test(`${where}, the Codex page's Review hooks button says how many hooks wait, and Allow all trusts them where the conversation runs`, { timeout: 60000 }, async () => {
    const w = await windowWith(host);
    try {
      const e = w.backend.engine('codex');
      assert.ok(e && typeof e.hookList === 'function' && typeof e.setHookState === 'function' && typeof e.onDidChangeCodexSettings === 'function',
        'the engine the page gets lists and trusts hooks and says when they change');
      await w.part.ready();
      const first = w.posted.filter((m) => m.type === 'codexHooks').pop();
      assert.deepEqual(first && first.hooks.map((h) => [h.key, h.trustStatus]), [[PLUGIN_HOOK, 'untrusted']], 'the page gets the hook that waits for trust');
      assert.equal(w.button() && w.button().title, 'Review hooks · 1 needs approval', 'and has the Review hooks button saying one needs approval');

      w.button().click();
      const box = w.page.dialog() && w.page.dialog().box;
      assert.ok(box, 'the button opens the Review hooks dialog');
      const allowAll = box.find((c) => c.tagName === 'BUTTON' && c.textContent === 'Allow all');
      const done = w.next('codexHooksDone');
      allowAll.click();
      assert.deepEqual(await done, { type: 'codexHooksDone', ok: true }, 'Allow all trusts the hook');
      const after = await w.next('codexHooks');
      assert.deepEqual(after.hooks, [], 'then the page reads its hooks again and none waits');
      assert.equal(w.button(), null, 'so the button goes');
      assert.equal(w.page.dialog(), null, 'and the dialog closes');

      const writes = lines(w.log).filter((r) => r.method === 'config/batchWrite');
      assert.deepEqual(writes.map((r) => [r.params.edits.map((x) => [x.keyPath, x.value]), r.params.reloadUserConfig]),
        [[[[`hooks.state.${JSON.stringify(PLUGIN_HOOK)}.trusted_hash`, 'sha256:abc']], true]],
        'the trust is written, and config.toml read again, by the app-server that holds the conversation');
    } finally { await w.close(); }
  });

  test(`${where}, hooks trusted by another app-server: the window has the conversation's app-server read config.toml again, and the page's button goes`, { timeout: 60000 }, async () => {
    const w = await windowWith(host);
    try {
      await w.part.ready();
      assert.equal(w.button() && w.button().title, 'Review hooks · 1 needs approval', 'before the trust the page has the button with one hook waiting');
      const reads = w.posted.length;

      /* The work plan's trust dialog: an app-server of the window's own lists the hooks waiting and writes the trust. */
      const trusted = await plugin.withAppServer({ program: process.execPath, args: [FAKE, 'app-server'], env: { ...process.env, ...w.env }, home: w.base },
        async (s) => {
          const st = await plugin.hookStatus({ server: s, cwds: ['/w'] });
          return plugin.trustHooks({ server: s, cwds: ['/w'], shown: st.review.map((h) => ({ key: h.key, currentHash: h.currentHash })) });
        });
      assert.equal(trusted.trusted, 1, 'another app-server trusts the plugin\'s hook');
      assert.equal(w.posted.length, reads, 'which the conversation\'s engine hears nothing of');

      const again = w.next('codexHooks');
      const r = await createConfigReload({ engine: () => w.backend.statusEngine('codex'), log: (l) => w.said.push(l) })();
      assert.deepEqual(r, { reloaded: ['A'], failed: [] }, 'the trust reload reaches the engine that holds the conversation');
      const reloads = lines(w.log).filter((x) => x.method === 'config/batchWrite' && x.params.reloadUserConfig === true && x.params.edits.length === 0);
      assert.equal(reloads.length, 1, 'whose app-server reads config.toml again, so the conversation runs the hooks from its next turn');
      assert.deepEqual((await again).hooks, [], 'and the page reads its hooks again, none waiting');
      assert.equal(w.button(), null, 'so the button goes');
    } finally { await w.close(); }
  });
}
