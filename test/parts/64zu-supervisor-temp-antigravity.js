// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's temporary Antigravity conversation, which only an agy that deletes conversations can have (1.5.19 on,
 * src/engines/registry.js deletesFrom): the place that starts it judges it by the program it runs there, before anything
 * starts. In a window (src/supervisors/window.js open), the Antigravity source says why it cannot delete now
 * (chat/src/host/engine-source.js sessionActions deleteWhy, from the window's own reading of agy at a listing,
 * deps.deleteRefusal) and src/sources.js temporaryWhy() turns the open down with that reason; in the conversation
 * host (src/agent-host/host-supervisors.js open), its module API's deleteRefusal() does. With a new enough agy the
 * conversation opens as temporary. A temporary Claude Code conversation, and an ordinary Antigravity one, open as before,
 * whatever the agy. Ids are made up.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SUP = '64ad0000-0000-4000-8000-0000000000a1';
const M = '64ad0000-0000-4000-8000-0000000000b2';
const OLD = 'Antigravity CLI 1.5.18 cannot delete conversations; update it to 1.5.19 or later';
const UNREAD = 'Antigravity CLI deletes conversations only from 1.5.19 on, and the version of the one here could not be read';

module.exports = async ({ eq, tmp, root, wait }) => {
  const win = require(path.join(root, 'src', 'supervisors', 'window.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const registry = require(path.join(root, 'src', 'engines', 'registry.js'));
  const { createResources } = require(path.join(root, 'src', 'resources.js'));
  const { createEngineSource, AGENTS } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  /* What the supervisor is told (src/engines/registry.js noTemporary), the words pinned. */
  const refused = (why) => `Antigravity cannot start temporary conversations here (${why}), so nothing was started; `
    + 'tell the user, and open an ordinary conversation only if they want one';

  eq([registry.deleteRefusal('antigravity', '1.5.18'), registry.deleteRefusal('antigravity', null), registry.deleteRefusal('antigravity', '1.5.19'),
    registry.deleteRefusal('claude', null)], [OLD, UNREAD, '', ''],
  'agy deletes conversations from 1.5.19 on, and one whose version cannot be read counts as one that cannot; Claude Code deletes whatever its version');

  /* ── In a window ── */
  const folder = fs.realpathSync(tmp('sup-temp-agy-folder'));
  let agyVersion = '1.5.19';
  const made = new Set();
  const created = [];
  const vs = { Uri: { file: (p) => ({ fsPath: p }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } };
  /* A window's Claude Code or Antigravity source: it keeps temporary conversations, and reads the agy here at a listing. */
  const sourceOf = (engine) => createEngineSource(AGENTS.find((a) => a.engine === engine), {
    vscode: vs, log: () => {}, isChatTab: () => false, sessionOfUri: () => '', folders: () => [folder],
    backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => engine },
    manager: { has: (id) => made.has(id), snapshot: () => null, list: () => [], onDidChange: () => ({ dispose() {} }) },
    temporary: () => ({ supported: () => true, registered: () => false, answered: () => {} }),
    deleteRefusal: (e) => registry.deleteRefusal(e, agyVersion),
    create: async (e) => { const id = crypto.randomUUID(); made.add(id); created.push([e, id]); return id; },
  });
  const agy = sourceOf('antigravity'), claude = sourceOf('claude');
  const bySource = { antigravity: agy.source, 'claude-code': claude.source };
  const listed = async (version) => { agyVersion = version; await agy.source.listSessions({ folders: [folder] }); };

  const home = tmp('sup-temp-agy-home');
  const dir = path.join(home, 'supervisors');
  const delivered = [], madeTemporary = [];
  const core = {
    allConversations: () => [{ sourceId: 'claude-code', sessionId: SUP, title: 'Lead', cwd: folder, supervises: true, lastActiveAt: Date.now() }],
    planPathOf: () => '',
    onDidChangeAllConversations: () => ({ dispose() {} }),
    confirmRequest: async () => true,
    deliver: async (a) => { delivered.push(a.sessionId); return { outcome: 'submitted', reason: '' }; },
    addTemporary: async (sourceId, sessionId, o) => { madeTemporary.push([sourceId, sessionId, o.by]); return { ok: true, reason: '' }; },
  };
  const vscode = {
    workspace: { workspaceFolders: [{ uri: { fsPath: folder } }], name: 'work', getConfiguration: () => ({ get: (k, d) => d }), onDidChangeConfiguration: () => ({ dispose() {} }) },
    commands: { executeCommand: async () => {} },
  };
  const host = { api: core, registry: { get: (id) => bySource[id] || null }, say: () => {}, trusted: () => true, closing: () => false };
  const link = () => ({ connected: false, running: async () => false, module: async () => { const e = new Error('no host'); e.code = 'ENOENT'; throw e; }, dispose() {} });
  const sup = win.create({ vscode, host, home, view: false, resources: createResources({ home: () => tmp('sup-temp-agy-chat') }), hostEngines: [], link, confirmMs: 0,
    showsHere: (s, id) => s === 'claude-code' && id === SUP });
  try {
    for (let i = 0; i < 200 && !sup.service(); i++) await wait(10);
    const svc = sup.service();
    table.setManaged(SUP, [M], { [M]: 'b2' }, { dir, title: 'Lead', now: Date.now() });
    await svc.pass();
    /* The request a Claude Code supervisor's steward-relay.js --open writes, carried out by this window. */
    const open = async (fields) => {
      const id = crypto.randomUUID();
      const text = 'A one-off check.';
      const req = Object.assign({ id, at: Date.now(), seq: 1, steward: SUP, caller: SUP, via: 'command', action: 'open', to: folder, text,
        call: Object.assign({ tool: 'steward-relay.js', text, folder }, fields) }, fields);
      fs.mkdirSync(path.join(dir, 'relay'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'relay', `${id}.v4.json`), JSON.stringify(req));
      await svc.take();
      for (let i = 0; i < 200 && !fs.existsSync(path.join(dir, 'relay', `${id}.result.json`)); i++) await wait(20);
      try { return JSON.parse(fs.readFileSync(path.join(dir, 'relay', `${id}.result.json`), 'utf8')); } catch (_) { return null; }
    };
    const said = (r) => r && [r.outcome, r.reason, r.temporary];
    const counts = () => [created.length, delivered.length, madeTemporary.length];

    await listed('1.5.19');
    const fresh = await open({ temp: true, agent: 'antigravity' });
    eq([fresh && fresh.outcome, fresh && fresh.temporary, created.slice(-1).map(([e]) => e), madeTemporary.slice(-1).map(([s, , by]) => [s, by]), delivered.length],
      ['submitted', true, ['antigravity'], [['antigravity', 'supervisor']], 1],
      'with agy 1.5.19 the window starts the temporary Antigravity conversation, gives it its message and registers it as the supervisor\'s temporary one');

    await listed('1.5.18');
    let before = counts();
    const old = await open({ temp: true, agent: 'antigravity' });
    await listed(null);
    const unread = await open({ temp: true, agent: 'antigravity' });
    eq([said(old), said(unread), counts()], [['refused', refused(OLD), false], ['refused', refused(UNREAD), false], before],
      'with agy 1.5.18, or one whose version cannot be read, it is turned down with the reason, before anything starts');

    await listed('1.5.18');
    before = counts();
    const cc = await open({ temp: true, agent: 'claude' });
    const ordinary = await open({ temp: false, agent: 'antigravity' });
    eq([said(cc), created.slice(before[0]).map(([e]) => e), said(ordinary), counts().map((n, i) => n - before[i])],
      [['submitted', '', true], ['claude', 'antigravity'], ['submitted', '', undefined], [2, 2, 1]],
      'with that old agy, a temporary Claude Code conversation still opens as one, and an ordinary Antigravity one opens');
  } finally {
    sup.dispose();
    agy.dispose();
    claude.dispose();
  }

  /* ── In the conversation host ── */
  const { createHostSupervisors } = require(path.join(root, 'src', 'agent-host', 'host-supervisors.js'));
  const windowEntries = require(path.join(root, 'chat', 'src', 'shared', 'window-entries.js'));
  const { ownDomain } = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js'));
  const shared = tmp('host-sup-temp-agy');
  const hostFolder = tmp('host-sup-temp-agy-folder');
  fs.mkdirSync(path.join(shared, 'supervisors'), { recursive: true });
  windowEntries.publisher(path.join(shared, 'supervisors'), () => ({ name: 'Window', folders: [hostFolder], sessions: [] }), { pid: process.ppid, domain: ownDomain() })();
  const SOURCES = { 'claude-code': 'claude', antigravity: 'antigravity' };
  let hostVersion = '1.5.19';
  const asked = [], hostCreated = [];
  const api = {
    programHere: async () => true, onEvent: () => ({ dispose() {} }), handle: () => ({ dispose() {} }), sessions: () => [],
    hostKeyOf: (s, id) => `${SOURCES[s]}:${id}`, engineOfSource: (s) => SOURCES[s] || '', sourceIdOf: (e) => (e === 'claude' ? 'claude-code' : e),
    record: () => null, models: async () => [],
    deleteRefusal: async (e) => { asked.push(e); return registry.deleteRefusal(e, hostVersion); },
    create: async (cwd, o) => { const id = crypto.randomUUID(); hostCreated.push(o.engine); return { key: `${o.engine}:${id}`, id, engine: o.engine }; },
    deliver: async () => ({ outcome: 'submitted' }), windowAction: async () => ({ outcome: 'noWindow' }),
  };
  const hs = createHostSupervisors(api, { checks: { confirm: async () => true, forget() {} }, engines: ['claude', 'antigravity'], shared, passMs: 1e9 });
  try {
    const { open } = hs.requests;
    const said = (r) => [r.outcome, r.reason, r.temporary];
    const fresh = await open(SUP, hostFolder, 'Go.', { agent: 'antigravity', temp: true });
    eq([said(fresh), hostCreated, asked], [['submitted', '', true], ['antigravity'], ['antigravity']],
      'with the agy it runs at 1.5.19, the host starts the temporary Antigravity conversation, asking its engine first');
    hostVersion = '1.5.18';
    const old = await open(SUP, hostFolder, 'Go.', { agent: 'antigravity', temp: true });
    hostVersion = null;
    const unread = await open(SUP, hostFolder, 'Go.', { agent: 'antigravity', temp: true });
    eq([said(old), said(unread), hostCreated.length], [['refused', refused(OLD), undefined], ['refused', refused(UNREAD), undefined], 1],
      'with 1.5.18, or one whose version cannot be read, the host turns it down with the reason and starts nothing');
    hostVersion = '1.5.18';
    asked.length = 0;
    const cc = await open(SUP, hostFolder, 'Go.', { agent: 'claude', temp: true });
    const ordinary = await open(SUP, hostFolder, 'Go.', { agent: 'antigravity' });
    eq([said(cc), said(ordinary), hostCreated.slice(1), asked], [['submitted', '', true], ['submitted', '', undefined], ['claude', 'antigravity'], []],
      'a temporary Claude Code conversation and an ordinary Antigravity one start as before, without asking about agy');
  } finally { hs.dispose(); }
};
