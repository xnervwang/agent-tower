// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's turns and permissions as Codex's panel has them (src/engines/codex/
 * conversation.js, permission-picks.js, edit-files.js), against the stand-in app-server with test/fake-codex/bgturn.js:
 * no /compact while a turn runs, a caller's turnTrigger on the turn a message starts, an MCP approval and a page to open
 * that carry a countdown answered with decline when it ends without the conversation waiting, the approval to edit
 * files listing each file without Codex's reason or grantRoot, the mode menu from Codex's permission profiles and
 * requirements, settings read as Codex's menu reads them, and a conversation that never asks with full access running
 * unasked whoever reviews, as well as the commands a running turn runs listed for Show Status.
 */
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = [path.join(root, 'test', 'fake-codex', 'bgturn.js'), path.join(root, 'test', 'fake-codex', 'in-turn.js')].join(path.delimiter);
  const until = async (test, n = 300) => { for (let i = 0; i < n && !test(); i++) await wait(10); return test(); };
  const engineOf = (name, env = {}) => {
    const log = path.join(tmp(`codex-bgturn-${name}`), 'requests.jsonl');
    const engine = createEngine({ log: () => {}, channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extra, ...env } }],
      env: process.env, proc: tmp(`codex-bgturn-${name}-proc`), timers: { setInterval: () => ({ unref() {} }), clearInterval: () => {} } });
    return { engine, requests: () => readJsonLines(log) };
  };
  /* A turn the engine under check never ends (an older one) is not waited for past `ms`. */
  const within = (p, ms = 3000) => Promise.race([p, wait(ms).then(() => null)]);
  const modeOf = (events) => { const o = events.filter((e) => e.type === 'options').pop(); return o ? o.options.find((x) => x.id === 'mode') : null; };

  /* ── /compact, turnTrigger, countdowns, the edit approval ── */
  const a = engineOf('a');
  try {
    const conv = await a.engine.createSession('/w', {});
    const events = [];
    conv.on((ev) => events.push(ev));
    const busy = conv.send('wait');
    await until(() => conv.status === 'working');
    const refused = await Promise.race([conv.send('/compact'), wait(3000).then(() => 'none')]);
    eq([refused && refused.reason, refused && refused.error && refused.error.message, a.requests().some((r) => r.method === 'thread/compact/start')],
      ['error', 'Wait for the turn to end before compacting the conversation.', false], '/compact while a turn runs is refused, and Codex is not asked to compact');
    conv.abort();
    await within(busy);

    await within(conv.send('hello', { turnTrigger: 'implement_todo' }));
    eq(a.requests().filter((r) => r.method === 'turn/start').pop().params.turnTrigger, 'implement_todo', 'a message that names what started its turn gives Codex that turnTrigger');

    events.length = 0;
    const counting = conv.send('bgturn countdown');
    await until(() => events.filter((e) => e.type === 'permission').length === 2);
    const asked = events.filter((e) => e.type === 'permission');
    eq([asked.map((e) => [e.request.heading || (/ asks you to open a link$/.test(e.request.title || '') ? 'link' : e.request.title), e.blocking, e.autoResolveMs]), conv.status, conv.waitingKind],
      [[['Docs', false, 5000], ['link', false, 5000]], 'working', ''],
      'an MCP approval and a page to open that carry a countdown leave the conversation working');
    await until(() => events.filter((e) => e.type === 'permissionSettled').length === 2, 800);
    await within(counting, 1000);
    const got = (await within(conv._server.request('test/answers', {})) || { answers: [] }).answers;
    eq([events.filter((e) => e.type === 'permissionSettled').map((e) => [e.decision, e.timedOut]), got.map((x) => x && x.action)],
      [[['deny', true], ['deny', true]], ['decline', 'decline']], 'and when the countdown ends, each is declined');

    events.length = 0;
    const editing = conv.send('bgturn edit');
    await until(() => events.some((e) => e.type === 'permission'));
    const req = (events.find((e) => e.type === 'permission') || {}).request || {};
    eq([req.detail, (req.files || []).map((f) => [f.path, f.kind, f.added, f.removed, !!f.tooLarge, typeof f.patch])],
      [undefined, [['/w/a.txt', 'update', 1, 1, false, 'string'], ['/w/b.txt', 'add', 2, 0, false, 'string'], ['/w/big.txt', 'update', 3, 0, true, 'undefined']]],
      'the approval to edit files says nothing of Codex\'s reason or grantRoot, and lists each file with its lines added and removed, and its diff or that it is too large to preview');
    if (events.some((e) => e.type === 'permission')) conv.respondPermission(events.find((e) => e.type === 'permission').requestId, 'allowOnce');
    await within(editing);

    /* ── Show Status's commands of the running turn ── */
    const turn = conv.send('in turn');
    await until(() => conv.status === 'working');
    await conv._server.request('test/turnCommand', { threadId: conv.id, item: 'c1', processId: 'p1' });
    await until(() => (typeof conv.turnCommands === 'function' ? conv.turnCommands() : []).length === 1);
    eq((typeof conv.turnCommands === 'function' ? conv.turnCommands() : []).map((c) => c.command), ['sleep 60 # c1'], 'the conversation lists the unified exec commands its running turn runs');
    conv.abort();
    await within(turn);
    conv.dispose();
  } finally {
    await a.engine.dispose();
  }

  /* ── the mode menu from Codex's permission profiles and requirements ── */
  const profiles = [{ id: ':read-only', allowed: true }, { id: ':workspace', allowed: true }, { id: ':danger-full-access', allowed: false },
    { id: 'locked', allowed: true, description: 'Only the repo' }, { id: 'wide', allowed: true }];
  const b = engineOf('b', { FAKE_BGTURN_PROFILES: JSON.stringify(profiles), FAKE_BGTURN_REQUIREMENTS: JSON.stringify({ allowedApprovalPolicies: ['on-request'] }) });
  try {
    const conv = await b.engine.createSession('/w', {});
    const events = [];
    conv.on((ev) => events.push(ev));
    await until(() => { const m = modeOf(events); return !!m && m.values.some((v) => v.value === 'profile:locked'); });
    const m = modeOf(events) || { values: [] };
    eq(m.values.map((v) => [v.value, v.name, v.description, v.kind || '', v.disabledBy || '']), [
      ['ask', 'Ask for approval', 'Always ask to edit external files and use the internet', '', ''],
      ['auto-review', 'Approve for me', 'Only ask for actions detected as potentially unsafe', '', ''],
      ['full-access', 'Full access', 'Unrestricted access to the internet and any file on your computer', '', 'requirements'],
      ['profile:locked', 'locked', 'Only the repo', 'profile', ''],
      ['profile:wide', 'wide', '', 'profile', '']],
    'the menu has config.toml\'s own permission profiles, each by its id, and the mode the requirements rule out disabled with why');
    await conv.setOption('mode', 'full-access');
    await conv.setOption('mode', 'profile:locked');
    const updates = b.requests().filter((r) => r.method === 'thread/settings/update' && r.params.threadId === conv.id && 'permissions' in r.params).map((r) => r.params);
    eq([updates.map((u) => u.permissions), (modeOf(events) || {}).value], [['locked'], 'profile:locked'], 'a disabled mode cannot be picked; a profile is given to Codex by its id alone, and is the mode then');
    conv.dispose();
  } finally {
    await b.engine.dispose();
  }

  const c = engineOf('c', { FAKE_BGTURN_PROFILES: JSON.stringify([{ id: ':read-only', allowed: false }, { id: ':workspace', allowed: false }, { id: ':danger-full-access', allowed: false }]),
    FAKE_BGTURN_REQUIREMENTS: JSON.stringify({ allowedPermissionProfiles: {} }) });
  try {
    const conv = await c.engine.createSession('/w', {});
    const events = [];
    conv.on((ev) => events.push(ev));
    await until(() => { const m = modeOf(events); return !!m && m.values.some((v) => v.disabledBy); });
    const m = modeOf(events) || { values: [] };
    eq([m.value, m.values.map((v) => [v.value, v.disabledBy || '', v.listed === false])],
      ['custom', [['auto-review', 'sandbox', false], ['full-access', 'requirements', false], ['custom', '', true]]],
      'with every profile ruled out, Ask for approval is left out, Approve for me and Full access are disabled, and the conversation is Custom with no row of its own, as Codex\'s menu has it, with no Managed');
    conv.dispose();
  } finally {
    await c.engine.dispose();
  }

  const all = [{ id: ':read-only', allowed: true }, { id: ':workspace', allowed: true }, { id: ':danger-full-access', allowed: true }];
  const d = engineOf('d', { FAKE_BGTURN_PROFILES: JSON.stringify(all), FAKE_BGTURN_REQUIREMENTS: JSON.stringify({ autoReview: { requiredOnModels: ['gpt-test'] } }) });
  try {
    const conv = await d.engine.createSession('/w', {});
    const events = [];
    conv.on((ev) => events.push(ev));
    await until(() => { const m = modeOf(events); return !!m && m.value === 'auto-review'; });
    const m = modeOf(events) || { values: [] };
    eq([m.value, m.values.map((v) => [v.value, v.disabledBy || ''])], ['auto-review',
      [['ask', 'required'], ['auto-review', ''], ['full-access', 'requirements']]],
    'where the requirements make the model run with automatic review, the conversation is moved to Approve for me and the rest is disabled');
    conv.dispose();
  } finally {
    await d.engine.dispose();
  }

  const e = engineOf('e', { FAKE_BGTURN_PROFILES: JSON.stringify(all), FAKE_BGTURN_CONFIG: JSON.stringify({ features: { guardian_approval: false } }) });
  try {
    const conv = await e.engine.createSession('/w', {});
    const events = [];
    conv.on((ev) => events.push(ev));
    await until(() => { const m = modeOf(events); return !!m && m.values.some((v) => v.disabledBy); });
    eq(((modeOf(events) || {}).values || []).map((v) => [v.value, v.disabledBy || '']), [['ask', ''], ['auto-review', 'sandbox'], ['full-access', '']],
      'Approve for me turned off in config.toml is disabled, with the reason Codex\'s menu gives');
    conv.dispose();
  } finally {
    await e.engine.dispose();
  }

  /* ── settings read as Codex's menu reads them, and running unasked ── */
  const ID = '01a2dddd-0000-7000-8000-000000000001';
  const policies = {
    reviewed: { approvalPolicy: 'on-request', approvalsReviewer: 'auto_review',
      sandbox: { type: 'workspaceWrite', writableRoots: ['/x'], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false } },
    neverAuto: { approvalPolicy: 'never', sandbox: { type: 'dangerFullAccess' }, approvalsReviewer: 'auto_review' },
    neverProfile: { approvalPolicy: 'never', sandbox: { type: 'dangerFullAccess' }, approvalsReviewer: 'user', activePermissionProfile: { id: 'yolo' } },
  };
  const seen = {};
  for (const [name, policy] of Object.entries(policies)) {
    const x = engineOf(`p-${name}`, { FAKE_CODEX_RESUME_POLICY: JSON.stringify(policy) });
    try {
      const conv = await x.engine.session(ID, { cwd: '/w' });
      const mode = conv.options().find((o) => o.id === 'mode') || { values: [] };
      seen[name] = [mode.value, conv.runsUnasked()];
      conv.dispose();
    } finally {
      await x.engine.dispose();
    }
  }
  eq(seen, { reviewed: ['auto-review', false], neverAuto: ['full-access', true], neverProfile: ['profile:yolo', true] },
    'a workspace with the automatic reviewer is Approve for me whatever its roots, and never asking with full access is Full access whoever reviews; settings that never ask with full access run unasked, a profile of its own too');
};
