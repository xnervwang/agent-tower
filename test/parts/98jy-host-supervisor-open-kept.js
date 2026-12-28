// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's --open the conversation host carries out (src/agent-host/host-supervisors.js open) for an agent whose
 * program is not installed: the host looks for the program first, as the windows do (module API programHere), and with
 * none, or when the host's create fails with notInstalled, the window whose first folder it is is asked to keep the
 * request (window action keepStart) with its first message and the supervisor. Kept there, the supervisor hears it is
 * uncertain and why; a window that started it after all names the conversation; no window that keeps it, or an error of
 * another kind, is the failure it was. Claude Code starts a conversation without its program: found missing first, it
 * is kept with no create; found, it is created and given its first message as before; an engine that cannot say goes on
 * as before. With no window that has the folder first, none can offer to install it: the open is refused, nothing
 * started, saying so. The module API's programHere answers as the windows' look does: a channel that names a program counts as
 * there, a lookup that finds none as missing, an engine not loaded or one that cannot say as null.
 */
const fs = require('fs');
const path = require('path');

const SUP = '64aaaaaa-0000-4000-8000-0000000000ab';
const NEW = '64cccccc-0000-4000-8000-0000000000cd';

module.exports = async ({ eq, tmp, root }) => {
  const { createHostSupervisors } = require(path.join(root, 'src', 'agent-host', 'host-supervisors.js'));
  const windowEntries = require(path.join(root, 'chat', 'src', 'shared', 'window-entries.js'));
  const { ownDomain } = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js'));
  const shared = tmp('host-sup-open-kept');
  const folder = tmp('host-sup-open-kept-folder');
  const dir = path.join(shared, 'supervisors');
  fs.mkdirSync(dir, { recursive: true });
  windowEntries.publisher(dir, () => ({ name: 'Window', folders: [folder], sessions: [] }), { pid: process.ppid, domain: ownDomain() })();
  const asked = [];
  let answer = { outcome: 'kept', reason: '' };
  let failure = Object.assign(new Error('Claude Code is not installed: no claude program.'), { code: 'notFound', notInstalled: true, engine: 'claude' });
  let here = null;
  const created = [];
  const api = {
    programHere: async () => here,
    onEvent: () => ({ dispose() {} }), handle: () => ({ dispose() {} }), sessions: () => [],
    hostKeyOf: (sourceId, sessionId) => `claude:${sessionId}`, engineOfSource: (s) => (s === 'claude-code' ? 'claude' : ''), sourceIdOf: () => 'claude-code',
    record: () => null,
    create: async (cwd, o) => { created.push([cwd, o]); if (failure) throw failure; return { key: `claude:${NEW}`, id: NEW, engine: 'claude' }; },
    deliver: async () => ({ outcome: 'submitted' }),
    windowAction: async (name, args) => { asked.push([name, args]); return answer; },
  };
  const hs = createHostSupervisors(api, { checks: { confirm: async () => true, forget() {} }, engines: ['claude'], shared, passMs: 1e9 });
  const { open } = hs.requests;

  const kept = await open(SUP, folder, 'Fix the parser.', { open: 'none' });
  eq([kept.outcome, /is not installed here: the new conversation starts with this message once the user installs it/.test(kept.reason)], ['uncertain', true],
    'kept by the window: uncertain, saying it starts with this message once installed and that the supervisor is told then');
  eq(asked, [['keepStart', { sourceId: 'claude-code', folder, text: 'Fix the parser.', open: 'none', supervisor: { sourceId: 'claude-code', sessionId: SUP } }]],
    'the window is asked to keep it with its folder, first message, place and supervisor');
  answer = { outcome: 'submitted', reason: '', sessionId: '64bbbbbb-0000-4000-8000-0000000000bc' };
  eq(await open(SUP, folder, 'Go.', { open: 'tab' }), { outcome: 'submitted', reason: '', sessionId: '64bbbbbb-0000-4000-8000-0000000000bc', sessionKey: '64bbbbbb-0000-4000-8000-0000000000bc' },
    'a window that found the agent and started it names the conversation');
  answer = { outcome: 'noWindow', reason: 'no VS Code window is connected to the conversation host' };
  const none = await open(SUP, folder, 'Go.', {});
  eq([none.outcome, /not started: Claude Code is not installed/.test(none.reason)], ['notReceived', true], 'no window keeps it: the failure as it was');
  asked.length = 0;
  failure = new Error('the folder is gone');
  const other = await open(SUP, folder, 'Go.', {});
  eq([other.outcome, asked.length], ['notReceived', 0], 'another failure asks no window');

  /* Claude Code, whose create needs no program: looked for first. */
  failure = null;
  asked.length = 0;
  created.length = 0;
  answer = { outcome: 'kept', reason: '' };
  here = false;
  const missing = await open(SUP, folder, 'Fix the parser.', { open: 'none' });
  eq([missing.outcome, asked.map((a) => a[0]), created.length], ['uncertain', ['keepStart'], 0], 'not found on the host: kept by the window, with no conversation created');
  here = true;
  asked.length = 0;
  const found = await open(SUP, folder, 'Fix the parser.', { open: 'none' });
  eq([found.outcome, found.sessionId, asked.length, created.length], ['submitted', NEW, 0, 1], 'found: created and given its first message as before');
  here = null;
  created.length = 0;
  const unsaid = await open(SUP, folder, 'Fix the parser.', { open: 'none' });
  eq([unsaid.outcome, asked.length, created.length], ['submitted', 0, 1], 'an engine that cannot say: as before');
  here = false;
  answer = { outcome: 'noWindow', reason: '' };
  created.length = 0;
  const nowhere = await open(SUP, folder, 'Fix the parser.', { open: 'none' });
  eq([nowhere.outcome, created.length], ['submitted', 1], 'no window keeps it: created as before');
  hs.dispose();

  /* No window has the folder first: none can keep it until the user installs the agent. */
  {
    const lone = tmp('host-sup-open-kept-lone');
    const hs2 = createHostSupervisors(api, { checks: { confirm: async () => true, forget() {} }, engines: ['claude'], shared: lone, passMs: 1e9 });
    const said = (r) => !!r && r.outcome === 'refused' && /^(\S+) is not installed here, and no VS Code window has (.+) as its first folder to offer the user to install it, so nothing was started; ask the user to install \1, or to open that folder in VS Code$/.exec(r.reason || '')?.[2] === folder;
    here = false;
    created.length = 0;
    const notFound = await hs2.requests.open(SUP, folder, 'Fix the parser.', { open: 'none' });
    const createdFirst = created.length;
    here = null;
    failure = Object.assign(new Error('Claude Code is not installed: no claude program.'), { code: 'notFound', notInstalled: true, engine: 'claude' });
    const failed = await hs2.requests.open(SUP, folder, 'Fix the parser.', { open: 'none' });
    failure = null;
    eq([said(notFound), createdFirst, said(failed)], [true, 0, true],
      'with no window that has the folder first, an agent found missing, or a create that fails as not installed, is refused, with nothing started, saying why and what to ask the user');
    hs2.dispose();
  }

  /* The module API's programHere, on the host's engines. */
  const { createModuleApi } = require(path.join(root, 'src', 'agent-host', 'module-api.js'));
  const engines = [{ id: 'claude', channels: () => [{ name: 'Claude Code', program: '' }], program: async () => '' },
    { id: 'codex', channels: () => [{ name: 'Mine', program: '/nowhere/codex' }], program: async () => '' },
    { id: 'opencode', channels: () => [], program: async () => '/usr/bin/opencode' },
    { id: 'antigravity', channels: () => [], program: async () => '', askProgram: async () => { throw new Error('no host answered'); } }];
  const { api: m } = createModuleApi({ records: new Map(), backend: () => ({ engines: () => engines }), log: () => {} });
  eq(await Promise.all(['claude', 'codex', 'opencode', 'antigravity', 'nobody'].map((e) => m.programHere(e))), [false, true, true, null, null],
    "none found: false; a channel's own program, even one that is not there, or one found: true; an engine that cannot say, or none: null");
};
