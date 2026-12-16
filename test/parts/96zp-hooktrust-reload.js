// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Review hooks on a Codex page that was open before its hooks were trusted elsewhere: the work plan's trust dialog
 * writes the trust with an app-server of its own (chat/src/host/codex-work-plan.js), and the window then has the
 * app-servers of the open conversations read config.toml again (chat/src/host/codex-config-reload.js, the engine's
 * reloadUserConfig). From then on the page reads its hooks again, none waits for trust, and the button with its dot is
 * gone, as Codex's own panel drops it once the hooks are trusted, without the page being opened again.
 */
const fs = require('fs');
const path = require('path');

/* A small stand-in for the elements the page part makes: children, attributes, listeners. */
function fakeEl(tag = 'div') {
  return {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', attrs: {}, listeners: {}, title: '', type: '', textContent: '',
    append(...kids) { for (const k of kids) { if (k && typeof k === 'object') { if (k.parent) k.remove(); k.parent = this; } this.children.push(k); } },
    insertBefore(k, ref) { if (k.parent) k.remove(); k.parent = this; const i = this.children.indexOf(ref); if (i < 0) this.children.push(k); else this.children.splice(i, 0, k); },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    querySelector() { return null; },
  };
}
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; };
const icon = (name) => el('span', `codicon codicon-${name}`);

module.exports = async ({ eq, bad, tmp, root }) => {
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const settingsFake = path.join(root, 'test', 'fake-codex', 'settings.js');
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const plugin = require(path.join(root, 'src', 'engines', 'codex', 'plugin.js'));
  const { createCodexHooks } = require(path.join(root, 'chat', 'src', 'host', 'codex-hooks.js'));
  const { createConfigReload } = require(path.join(root, 'chat', 'src', 'host', 'codex-config-reload.js'));
  const HK = require(path.join(root, 'chat', 'media', 'codex-hooks.js'));

  /* The settings stand-in lists the work plan plugin's hook and one of the user's own, which the user trusted already,
     so the plugin's is the one waiting. */
  const dir = tmp('codex-hooktrust');
  const settingsFile = path.join(dir, 'settings.json');
  fs.writeFileSync(settingsFile, JSON.stringify({ config: { hooks: { state: { 'user:hooks.json:stop:0:0': { trusted_hash: 'sha256:def' } } } } }));
  const env = { FAKE_CODEX_EXTRA: settingsFake, FAKE_CODEX_SETTINGS_FILE: settingsFile };
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };

  const engine = createEngine({ channels: () => [{ name: 'A', program: process.execPath, args: [fake], env }], env: process.env,
    storageDir: tmp('codex-hooktrust-store') });
  try {
    await section('a page open before the trust', async () => {
      const conv = await engine.createSession('/w', { channel: 'A' });
      const fired = [];
      const sub = engine.onDidChangeCodexSettings((ev) => fired.push(ev));
      /* The engine as the page's host part sees it, with each hooks/list it starts kept so the check can wait for it. */
      const reads = [];
      const view = {
        hookList: (o) => { const p = engine.hookList(o); reads.push(p); return p; },
        setHookState: (o) => engine.setHookState(o),
        onDidChangeCodexSettings: (fn) => engine.onDidChangeCodexSettings(fn),
      };
      const tools = el('div', 'tools');
      const posted = [];
      const page = HK.create({ api: { postMessage: () => {} }, el, icon, tools, input: { focus() {} } });
      const host = createCodexHooks({ conversation: { id: conv.id, cwd: '/w' }, engine: () => view,
        post: (m) => { posted.push(m); page.onMessage(m); }, vscode: { commands: { executeCommand: () => Promise.resolve() } } });
      await host.ready();
      const button = () => tools.children.find((c) => c && /\bcx-hooks-btn\b/.test(c.className)) || null;
      eq([!!button(), button() && button().title], [true, 'Review hooks · 1 needs approval'],
        'before the trust the page has the Review hooks button, with one hook waiting');

      /* The work plan's trust dialog: another app-server lists the hooks waiting and writes the trust in them. */
      const trusted = await plugin.withAppServer({ program: process.execPath, args: [fake, 'app-server'], env: { ...process.env, ...env }, home: dir },
        async (s) => {
          const st = await plugin.hookStatus({ server: s, cwds: ['/w'] });
          return plugin.trustHooks({ server: s, cwds: ['/w'], shown: st.review.map((h) => ({ key: h.key, currentHash: h.currentHash })) });
        });
      eq([trusted.trusted, trusted.changed], [1, false], 'another app-server trusts the plugin\'s hook');
      eq([reads.length, !!button()], [1, true], 'which this engine hears nothing of: the page has not read its hooks again');

      const r = await createConfigReload({ engine: () => engine })();
      eq(r && r.reloaded, ['A'], 'the window has the conversation\'s app-server read config.toml again, as it does once the hooks are trusted');
      eq(fired.filter((ev) => ev && ev.what === 'hooks'), [{ what: 'hooks', channel: 'A' }],
        'and the engine then says the hooks of that channel changed');
      eq(reads.length, 2, 'so the page open since before the trust reads its hooks again');
      if (reads.length > 1) {
        await reads[reads.length - 1];
        await new Promise((done) => setImmediate(done));
      }
      const last = posted.filter((m) => m && m.type === 'codexHooks').pop();
      eq(last && last.hooks, [], 'and gets none waiting for trust');
      eq([!!button(), !!page.button()], [false, false], 'so the button and its dot are gone, without the page being opened again');
      host.dispose();
      sub.dispose();
      conv.dispose();
    });
  } finally {
    await engine.dispose();
  }
};
