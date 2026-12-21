// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's --open the conversation host carries out (src/agent-host/host-supervisors.js open) for an agent whose
 * program is not installed: the host's create fails with notInstalled, and the window whose first folder it is is asked
 * to keep the request (window action keepStart) with its first message and the supervisor. Kept there, the supervisor
 * hears it is uncertain and why; a window that started it after all names the conversation; no window that keeps it, or
 * an error of another kind, is the failure it was.
 */
const fs = require('fs');
const path = require('path');

const SUP = '64aaaaaa-0000-4000-8000-0000000000ab';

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
  const api = {
    onEvent: () => ({ dispose() {} }), handle: () => ({ dispose() {} }), sessions: () => [],
    hostKeyOf: (sourceId, sessionId) => `claude:${sessionId}`, engineOfSource: (s) => (s === 'claude-code' ? 'claude' : ''), sourceIdOf: () => 'claude-code',
    record: () => null,
    create: async () => { throw failure; },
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
  hs.dispose();
};
