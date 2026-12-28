// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What is picked on a Codex conversation's page after its last turn (model, effort, speed, plan mode, approval mode),
 * against the stand-in app-server with test/fake-codex/thread-settings.js and test/fake-codex/conv.js, which keep a
 * thread's settings as Codex 0.179 does: each pick goes to Codex at once with thread/settings/update, as Codex's panel
 * sends it, also while a turn runs; an app-server without the method is asked once, also when picks come before its
 * answer, and the picks go with the next turn/start; what Codex reports meanwhile does not undo a pick it has not
 * taken; and, with the conversation host closing the conversation once no window shows it (idleConversationMs made
 * short here), the conversation opened again shows the picks and its next turn/start runs with them, on either kind of
 * app-server.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extras = [path.join(root, 'test', 'fake-codex', 'thread-settings.js'), path.join(root, 'test', 'fake-codex', 'conv.js')].join(path.delimiter);
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const { createHeldSettings, MAX_AGE_MS } = require(path.join(root, 'src', 'engines', 'codex', 'held-settings.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await wait(step); } };
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const opt = (c, id) => ((typeof c.options === 'function' ? c.options() : []).find((o) => o && o.id === id) || {}).value;
  /* A stand-in's request log and thread records, in a folder of their own. */
  const standIn = (name, unsupported, more = {}) => {
    const dir = tmp(name);
    const log = path.join(dir, 'requests.jsonl');
    const state = path.join(dir, 'state.json');
    fs.writeFileSync(log, '');
    fs.writeFileSync(state, '{}');
    const env = { FAKE_CODEX_EXTRA: extras, FAKE_CODEX_LOG: log, FAKE_CONV_STATE: state, ...(unsupported ? { FAKE_CODEX_SETTINGS: 'unsupported' } : {}), ...more };
    const sent = (method) => readJsonLines(log).filter((r) => r.method === method).map((r) => r.params);
    return { dir, env, sent };
  };
  /* What a turn/start ran with: the model and effort its plan mode carries, else its own. */
  const ranWith = (p) => {
    const c = p && p.collaborationMode && p.collaborationMode.settings ? p.collaborationMode.settings : null;
    return { model: (c && c.model) || p.model || null, effort: (c && c.reasoning_effort) || p.effort || null, plan: p.collaborationMode ? p.collaborationMode.mode : null,
      serviceTier: 'serviceTier' in p ? p.serviceTier : '(none)', permissions: p.permissions || null };
  };
  const fields = (p) => { const { threadId, ...rest } = p; return Object.keys(rest).sort().join('+'); };

  /* ── The store the engine keeps the picks in ── */
  await section('the held settings store', async () => {
    let t = 1000;
    const dir = tmp('held-store');
    const store = createHeldSettings({ dir, now: () => t });
    store.set('a', { model: 'gpt-mini', effort: 'low' });
    store.set('b', { serviceTier: 'fast' });
    const other = createHeldSettings({ dir, now: () => t });
    eq([other.get('a'), other.get('b'), other.get('c')], [{ model: 'gpt-mini', effort: 'low' }, { serviceTier: 'fast' }, null],
      'what one engine holds for a conversation, another engine of the same folder reads, as the windows of one machine share it');
    store.set('a', {});
    eq([store.get('a'), store.get('b')], [null, { serviceTier: 'fast' }], 'holding nothing for a conversation drops it, and leaves the others');
    t += MAX_AGE_MS + 1;
    eq(store.get('b'), null, 'an entry older than its age limit is left out');
    const none = createHeldSettings({});
    none.set('x', { model: 'gpt-mini' });
    eq(none.get('x'), { model: 'gpt-mini' }, 'without a folder the store keeps them while the engine runs');
  });

  /* ── An app-server that has thread/settings/update: each pick at once, also while a turn runs ── */
  await section('picks given at once', async () => {
    const si = standIn('cxpicks-at-once', false);
    const engine = createEngine({ home: tmp('cxpicks-home'), storageDir: si.dir,
      channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: si.env }], env: process.env });
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      await conv.send('hello');
      const running = conv.send('hold');
      await until(() => conv.status === 'working');
      const before = si.sent('thread/settings/update').length;
      await conv.setModel('codex/gpt-mini');
      const during = await until(() => si.sent('thread/settings/update').slice(before).find((p) => p.model === 'gpt-mini'));
      eq([!!during, conv.status], [true, 'working'],
        "a model picked while a turn runs goes to Codex's settings at once, for the turns after it, as Codex's panel sends it");
      await conv._server.request('fake/release', {});
      await running;
      eq(conv._held(), {}, 'once Codex answers, nothing is held for it');
      /* Another client changes the conversation's settings, and the conversation follows. */
      conv._onNotification('thread/settings/updated', { threadId: conv.id, threadSettings: { cwd: '/w', model: 'gpt-other', effort: 'high' } });
      eq([conv.getModel(), conv._effort()], ['codex/gpt-other', 'high'], 'what Codex reports of the settings another client changed is what the conversation shows');
      const n = si.sent('turn/start').length;
      await conv.send('next');
      eq(ranWith(si.sent('turn/start')[n]).model, 'gpt-other', 'and its next turn runs with it');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  /* ── An app-server without thread/settings/update: asked once, the picks go with the next turn/start ── */
  await section('an app-server without thread/settings/update', async () => {
    /* The stand-in holds its answer back until fake/settings/answer: the picks below come while it is on its way. */
    const si = standIn('cxpicks-unsupported', true, { FAKE_CODEX_SETTINGS_LATE: '1' });
    const engine = createEngine({ home: tmp('cxpicks-home2'), storageDir: si.dir,
      channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: si.env }], env: process.env });
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      await conv.send('hello');
      const open = await engine.createSession('/w', { model: 'codex/gpt-test' });
      await open.send('hello');
      await conv.setModel('codex/gpt-mini');
      await conv.setOption('effort', 'low');
      await open.setModel('codex/gpt-mini');
      /* Answered after every request sent before it, so the log has them all. */
      await conv._server.request('fake/settings/answer', {});
      const asked = si.sent('thread/settings/update').length;
      await until(() => conv._durable().now.settingsKept === false && open._durable().now.settingsKept === false);
      const other = await engine.createSession('/w', { model: 'codex/gpt-test' });
      await other.send('hello');
      await other.setModel('codex/gpt-mini');
      eq([asked, si.sent('thread/settings/update').length, conv.getModel(), conv._effort(), open.getModel()], [1, 1, 'codex/gpt-mini', 'low', 'codex/gpt-mini'],
        'the app-server is asked once: neither a pick made before its answer, here or in another conversation open in it, nor a conversation opened in it later asks it again, and the picks stand');
      eq(conv._held(), { model: 'gpt-mini', effort: 'low' }, 'until a turn carries them, the picks are held');
      conv._onNotification('thread/settings/updated', { threadId: conv.id, threadSettings: { cwd: '/w', model: 'gpt-other', effort: 'high' } });
      eq([conv.getModel(), conv._effort()], ['codex/gpt-mini', 'low'], 'what Codex reports meanwhile does not undo a pick it has not taken');
      const n = si.sent('turn/start').length;
      await conv.send('next');
      eq([ranWith(si.sent('turn/start')[n]).model, ranWith(si.sent('turn/start')[n]).effort, conv._held()], ['gpt-mini', 'low', {}],
        'the next turn/start carries them, and once Codex answers it nothing is held');
      conv.dispose();
      open.dispose();
      other.dispose();
    } finally { await engine.dispose(); }
  });

  /* ── The conversation host closes the conversation, and it is opened again ── */
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const { createContexts } = H('context.js');
  const remote = H('remote.js');
  const { createBackend } = require(path.join(root, 'src', 'engines', 'index.js'));
  const throughHost = async (name, unsupported) => {
    const si = standIn(name, unsupported);
    const base = tmp(`${name}-host`);
    const d = dirs(base);
    const hostLog = [];
    const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
    const contexts = createContexts({ log: (l) => hostLog.push(l), spawn: runners.spawn, d });
    const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 300, idleHostMs: 60000,
      makeBackend: () => createBackend({ engines: contexts.contexts(), log: (l) => hostLog.push(l) }), onConfigure: (p) => { contexts.update(p); }, onExit: () => {} });
    eq(await host.listen(), { listening: true }, `${name}: a host with the Codex engine listens`);
    const window = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000,
      engines: { codex: { channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: si.env }], storageDir: si.dir,
        codexSettings: () => ({ skillsListBudget: 0, disabledSkills: [] }) } } });
    const closeAndOpen = async (conv) => {
      const id = conv.id;
      conv.dispose();
      const closed = await until(() => !host.records.get(`codex:${id}`), 10000);
      const again = await window.session(id, { cwd: si.dir });
      await until(() => opt(again, 'collaborationMode') && opt(again, 'effort'), 5000);
      return { closed: !!closed, again };
    };
    const shown = (c) => [c.getModel(), opt(c, 'effort'), opt(c, 'collaborationMode'), opt(c, 'mode')];
    try {
      const conv = await window.createSession(si.dir, { model: 'codex/gpt-test' });
      const seen = [];
      conv.on((ev) => seen.push(ev));
      await conv.send('hello');
      await until(() => seen.some((e) => e.type === 'turnEnd') && opt(conv, 'collaborationMode'));
      const before = si.sent('thread/settings/update').length;
      await conv.setModel('codex/gpt-mini');
      await conv.setOption('effort', 'low');
      await conv.setOption('collaborationMode', 'plan');
      await conv.setOption('mode', 'full-access');
      await window.engine('codex').setServiceTier({ sessionId: conv.id, tier: 'fast' });
      await wait(200);
      const updates = si.sent('thread/settings/update').slice(before).map(fields);
      if (unsupported) {
        eq(updates, ['effort+model'], `${name}: the app-server without thread/settings/update is asked once, at the first pick`);
      } else {
        eq(updates, ['effort+model', 'effort+model', 'collaborationMode', 'approvalPolicy+approvalsReviewer+permissions', 'serviceTier'],
          `${name}: each pick goes to Codex's settings at once, as Codex's panel sends it`);
      }
      const { closed, again } = await closeAndOpen(conv);
      eq([closed, ...shown(again)], [true, 'codex/gpt-mini', 'low', 'plan', 'full-access'],
        `${name}: the host closes the conversation no window shows, and opened again it shows the model, effort, plan mode and approval mode picked`);
      const n = si.sent('turn/start').length;
      const seen2 = [];
      again.on((ev) => seen2.push(ev));
      await again.send('again');
      await until(() => seen2.some((e) => e.type === 'turnEnd'));
      const ran = ranWith(si.sent('turn/start')[n] || {});
      eq(ran, unsupported ? { model: 'gpt-mini', effort: 'low', plan: 'plan', serviceTier: 'fast', permissions: ':danger-full-access' }
        : { model: 'gpt-mini', effort: 'low', plan: 'plan', serviceTier: '(none)', permissions: null },
        unsupported ? `${name}: its next turn/start carries every pick, the speed and the approval mode among them`
          : `${name}: its next turn runs with them, which Codex keeps in the conversation's settings`);
      const heldFile = path.join(si.dir, 'held-settings.json');
      const left = fs.existsSync(heldFile) ? JSON.parse(fs.readFileSync(heldFile, 'utf8'))[again.id] || null : null;
      eq(left, null, `${name}: once Codex took them, nothing is held for the conversation`);
      const { again: third } = await closeAndOpen(again);
      eq(shown(third).slice(0, 3), ['codex/gpt-mini', 'low', 'plan'], `${name}: closed and opened again after that turn, it shows what Codex recorded with it`);
      third.dispose();
    } finally {
      await window.dispose();
      await host.close({});
    }
  };
  await section('closed by the host and opened again, the app-server keeping the settings', () => throughHost('cxpicks-host', false));
  await section('closed by the host and opened again, the app-server without thread/settings/update', () => throughHost('cxpicks-host-old', true));
};
