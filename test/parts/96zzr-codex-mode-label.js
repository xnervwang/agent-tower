// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The approval mode button and menu of an opened Codex conversation, as Codex's composer gives them with its newer
 * menu of permission selections switched off (src/engines/codex/conversation.js, permission-picks.js), against the
 * stand-in app-server with test/fake-codex/bgturn.js: the mode its settings are in whatever the built-in profile
 * (Custom for settings of no mode, never Managed), config.toml's own Custom and profiles, the menu's rows with what
 * rules each out, the conversation's own mode that the menu has no row for, the mode picked last on this machine shown
 * in place of a conversation's own and carried by its next turn, and Custom picked from the menu.
 */
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const picks = require(path.join(dir, 'permission-picks.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = [path.join(root, 'test', 'fake-codex', 'bgturn.js'), path.join(root, 'test', 'fake-codex', 'in-turn.js')].join(path.delimiter);
  const until = async (test, n = 300) => { for (let i = 0; i < n && !test(); i++) await wait(10); return test(); };
  let made = 0;
  const engineOf = (env = {}) => {
    const name = `codex-mode-label-${++made}`;
    const log = path.join(tmp(name), 'requests.jsonl');
    const engine = createEngine({ log: () => {}, channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extra, ...env } }],
      env: process.env, proc: tmp(`${name}-proc`), timers: { setInterval: () => ({ unref() {} }), clearInterval: () => {} } });
    return { engine, requests: () => readJsonLines(log) };
  };
  const BUILT_IN = [{ id: ':read-only', allowed: true }, { id: ':workspace', allowed: true }, { id: ':danger-full-access', allowed: true }];
  const plainWorkspace = { type: 'workspaceWrite', writableRoots: ['/w'], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false };
  /* What the page draws from the mode option: the button's word (the name, without " (config.toml)") and the menu's
     rows, each [value, why it is disabled], the lit one marked with a "*". */
  const shown = (o) => {
    const now = o.values.find((v) => v.value === o.value) || {};
    return { button: String(now.name || '').replace(/\s*\(config\.toml\)\s*$/, ''),
      menu: o.values.filter((v) => v.listed !== false).map((v) => [`${v.value === o.value ? '*' : ''}${v.value}`, v.disabledBy || '']) };
  };
  /* A conversation opened again with `policy` as thread/resume reports it, once its permission choices are read. */
  async function opened(x, id) {
    const conv = await x.engine.session(id, { cwd: '/w' });
    await until(() => x.requests().some((r) => r.method === 'config/read') && x.requests().some((r) => r.method === 'configRequirements/read'));
    await wait(50);
    return conv;
  }
  const modeOf = (conv) => conv.options().find((o) => o.id === 'mode');

  /* ── how Codex's menu reads a conversation's settings ── */
  const ro = { type: 'readOnly', networkAccess: false };
  const read = (p) => (typeof picks.agentModeOf === 'function' ? picks.agentModeOf(p) : 'no reading');
  eq([
    read({ approvalPolicy: 'never', approvalsReviewer: 'auto_review', sandbox: ro }),
    read({ approvalPolicy: 'on-request', approvalsReviewer: 'auto_review', sandbox: ro }),
    read({ approvalPolicy: 'on-request', approvalsReviewer: 'auto_review', sandbox: plainWorkspace }),
    read({ approvalPolicy: 'never', approvalsReviewer: 'auto_review', sandbox: { type: 'dangerFullAccess' } }),
    read({ approvalPolicy: 'on-request', approvalsReviewer: 'user', sandbox: { ...plainWorkspace, networkAccess: true } }),
    read({ approvalPolicy: 'never', approvalsReviewer: 'user', sandbox: null })],
  ['custom', 'read-only', 'guardian-approvals', 'full-access', 'custom', null],
  'Codex\'s menu reads settings by their sandbox, policy and reviewer: read only asking on request is its read-only mode whoever reviews, a workspace whatever its roots, never with full access is Full access whoever reviews');

  /* ── each kind of conversation, opened again ── */
  const cases = [
    ['the seeded conversation: never asks, read only, the automatic reviewer, Codex\'s read-only profile',
      { approvalPolicy: 'never', approvalsReviewer: 'auto_review', sandbox: ro, activePermissionProfile: { id: ':read-only' } }, {},
      { button: 'Custom', menu: [['ask', ''], ['auto-review', ''], ['full-access', '']] }],
    ['config.toml sets approval settings of no mode, which the conversation runs with',
      { approvalPolicy: 'never', approvalsReviewer: 'user', sandbox: plainWorkspace }, { FAKE_BGTURN_CONFIG: JSON.stringify({ approval_policy: 'never', sandbox_mode: 'workspace-write' }) },
      { button: 'Custom', menu: [['ask', ''], ['auto-review', ''], ['full-access', ''], ['*custom', '']] }],
    ['a permission profile of config.toml\'s own',
      { approvalPolicy: 'on-request', approvalsReviewer: 'user', sandbox: plainWorkspace, activePermissionProfile: { id: 'repo' } },
      { FAKE_BGTURN_PROFILES: JSON.stringify([...BUILT_IN, { id: 'repo', description: 'Only the repo', allowed: true }]),
        FAKE_BGTURN_CONFIG: JSON.stringify({ default_permissions: 'repo', permissions: { repo: { extends: ':workspace', description: 'Only the repo' } } }) },
      { button: 'repo', menu: [['ask', ''], ['auto-review', ''], ['full-access', ''], ['*profile:repo', '']] }],
    ['settings of Ask for approval on Codex\'s workspace profile',
      { approvalPolicy: 'on-request', approvalsReviewer: 'user', sandbox: plainWorkspace, activePermissionProfile: { id: ':workspace' } }, {},
      { button: 'Ask for approval', menu: [['*ask', ''], ['auto-review', ''], ['full-access', '']] }],
    ['never asking with full access and the automatic reviewer',
      { approvalPolicy: 'never', approvalsReviewer: 'auto_review', sandbox: { type: 'dangerFullAccess' }, activePermissionProfile: { id: ':danger-full-access' } }, {},
      { button: 'Full access', menu: [['ask', ''], ['auto-review', ''], ['*full-access', '']] }],
    ['read only, asking on request',
      { approvalPolicy: 'on-request', approvalsReviewer: 'user', sandbox: ro, activePermissionProfile: { id: ':read-only' } }, {},
      { button: 'Ask for approval', menu: [['*ask', ''], ['auto-review', ''], ['full-access', '']] }],
    ['config.toml turns Approve for me off',
      { approvalPolicy: 'on-request', approvalsReviewer: 'user', sandbox: plainWorkspace, activePermissionProfile: { id: ':workspace' } }, { FAKE_BGTURN_CONFIG: JSON.stringify({ features: { guardian_approval: false } }) },
      { button: 'Ask for approval', menu: [['*ask', ''], ['auto-review', 'sandbox'], ['full-access', '']] }],
    ['the requirements allow only Codex\'s read-only profile',
      { approvalPolicy: 'on-request', approvalsReviewer: 'user', sandbox: ro, activePermissionProfile: { id: ':read-only' } },
      { FAKE_BGTURN_REQUIREMENTS: JSON.stringify({ allowedPermissionProfiles: { ':read-only': true } }) },
      { button: 'Custom', menu: [['auto-review', 'sandbox'], ['full-access', 'requirements']] }],
  ];
  const seen = {};
  const want = {};
  const said = {};
  for (const [what, policy, env, expect] of cases) {
    const x = engineOf({ FAKE_BGTURN_PROFILES: JSON.stringify(BUILT_IN), ...env, FAKE_CODEX_RESUME_POLICY: JSON.stringify(policy) });
    try {
      const conv = await opened(x, '01a2eeee-0000-7000-8000-000000000001');
      seen[what] = shown(modeOf(conv));
      said[what] = Object.fromEntries(modeOf(conv).values.map((v) => [v.value, v.description]));
      want[what] = expect;
      conv.dispose();
    } finally {
      await x.engine.dispose();
    }
  }
  eq(seen, want, 'each conversation\'s button and menu are those of Codex\'s composer: Custom for settings of no mode on a built-in profile, never Managed, with no row lit where the menu has no Custom');
  eq([said[cases[5][0]].ask, said[cases[1][0]].custom], ['Always ask to edit external files and use the internet', 'Uses permissions defined in config.toml'],
    'Ask for approval and Custom have Codex\'s descriptions, the same whatever the settings');

  /* ── the mode picked last on this machine ── */
  {
    const seed = cases[0][1];
    const x = engineOf({ FAKE_BGTURN_PROFILES: JSON.stringify(BUILT_IN), FAKE_CODEX_RESUME_POLICY: JSON.stringify(seed) });
    try {
      const a = await opened(x, '01a2eeee-0000-7000-8000-00000000000a');
      const b = await opened(x, '01a2eeee-0000-7000-8000-00000000000b');
      const before = shown(modeOf(b)).button;
      const events = [];
      b.on((ev) => events.push(ev));
      await a.setOption('mode', 'ask');
      await until(() => events.some((e) => e.type === 'options'));
      const after = shown(modeOf(b));
      await Promise.race([b.send('hello'), wait(3000)]);
      const start = x.requests().filter((r) => r.method === 'turn/start' && r.params.threadId === b.id).pop() || { params: {} };
      eq([before, after, [start.params.approvalPolicy, start.params.approvalsReviewer, start.params.permissions], shown(modeOf(b)).button],
        ['Custom', { button: 'Ask for approval', menu: [['*ask', ''], ['auto-review', ''], ['full-access', '']] }, ['on-request', 'user', ':workspace'], 'Ask for approval'],
        'a mode picked in one conversation stands in for another\'s own on a built-in profile, at once, and its next turn carries that mode\'s settings, as Codex\'s composer sends them');
      a.dispose();
      b.dispose();
    } finally {
      await x.engine.dispose();
    }
  }

  /* ── between Ask for approval and Approve for me, a conversation keeps its own ── */
  {
    const seed = cases[3][1];
    const x = engineOf({ FAKE_BGTURN_PROFILES: JSON.stringify(BUILT_IN), FAKE_CODEX_RESUME_POLICY: JSON.stringify(seed) });
    try {
      const a = await opened(x, '01a2eeee-0000-7000-8000-00000000000d');
      const b = await opened(x, '01a2eeee-0000-7000-8000-00000000000e');
      const before = shown(modeOf(b)).button;
      const events = [];
      b.on((ev) => events.push(ev));
      await a.setOption('mode', 'auto-review');
      await until(() => events.some((e) => e.type === 'options'));
      const asking = shown(modeOf(b)).button;
      await a.setOption('mode', 'full-access');
      await until(() => events.filter((e) => e.type === 'options').length > 1);
      const full = shown(modeOf(b)).button;
      eq([before, asking, full], ['Ask for approval', 'Ask for approval', 'Full access'],
        'Approve for me picked in one conversation leaves another in Ask for approval as it is, as Codex\'s composer shows a conversation between those two in its own; Full access picked still stands in for it');
      a.dispose();
      b.dispose();
    } finally {
      await x.engine.dispose();
    }
  }

  /* ── Custom picked from the menu ── */
  {
    const config = { approval_policy: 'never', sandbox_mode: 'workspace-write', sandbox_workspace_write: { writable_roots: ['/extra'] } };
    const x = engineOf({ FAKE_BGTURN_PROFILES: JSON.stringify(BUILT_IN), FAKE_BGTURN_CONFIG: JSON.stringify(config), FAKE_CODEX_RESUME_POLICY: JSON.stringify(cases[3][1]) });
    try {
      const conv = await opened(x, '01a2eeee-0000-7000-8000-00000000000c');
      await conv.setOption('mode', 'custom');
      const u = x.requests().filter((r) => r.method === 'thread/settings/update' && r.params.threadId === conv.id).pop() || { params: {} };
      eq([u.params.approvalPolicy, u.params.approvalsReviewer, u.params.sandboxPolicy, 'permissions' in u.params, shown(modeOf(conv)).button],
        ['never', 'user', { type: 'workspaceWrite', writableRoots: ['/w', '/extra'], excludeSlashTmp: false, excludeTmpdirEnvVar: false, networkAccess: false }, false, 'Custom'],
        'Custom picked puts the conversation in config.toml\'s approval policy, reviewer and sandbox, which writes to its workspace and to the roots config.toml names');
      conv.dispose();
    } finally {
      await x.engine.dispose();
    }
  }
};
