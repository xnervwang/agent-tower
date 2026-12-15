// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's close and reopen of a conversation the conversation host runs (src/agent-host/host-supervisors.js),
 * with a stand-in for the host's module API: a close only closes the tab that shows the conversation, and the host
 * keeps it, its running turn too, without aborting or letting go of it; a busy one is closed only when confirmed. A
 * reopen of one the host still has, with no window showing it, hands it the message there and shows it in a window
 * rather than opening it again; one a window shows is left as it is; one the host does not have is opened.
 */
const path = require('path');

const SID = '3f2b6c1e-0000-4000-8000-0000000000c1';

module.exports = async ({ eq, tmp, root }) => {
  const { createHostSupervisors } = require(path.join(root, 'src', 'agent-host', 'host-supervisors.js'));
  const calls = [];
  const rec = { key: `claude:${SID}`, id: SID, engine: 'claude', cwd: '/w', state: 'working', attached: 1 };
  let has = rec;
  const api = {
    onEvent: () => ({ dispose() {} }), handle: () => ({ dispose() {} }), sessions: () => [],
    hostKeyOf: (sourceId, sessionId) => `claude:${sessionId}`, engineOfSource: (s) => (s === 'claude-code' ? 'claude' : ''),
    record: () => has,
    close: (k, o) => { calls.push(['close', k, o]); has = null; return true; },
    open: async (id) => { calls.push(['open', id]); has = { ...rec, attached: 0 }; return has; },
    deliver: async (k, text) => { calls.push(['deliver', k, text]); return { outcome: 'submitted' }; },
    windowAction: async (name, args) => { calls.push(['window', name, args.sessionId]); if (name === 'close') has = has && { ...has, attached: 0 }; return { outcome: 'done' }; },
  };
  const hs = createHostSupervisors(api, { checks: { confirm: async () => true, forget() {} }, engines: ['claude'], shared: tmp('host-sup-close'), passMs: 1e9 });
  const { close, resume } = hs.requests;

  const busy = await close(SID, false);
  eq([busy.outcome, calls], ['busy', []], 'a working conversation is not closed unless the close is confirmed, and nothing is asked of a window');
  const closed = await close(SID, true);
  eq([closed.outcome, calls, !!has, has && has.attached], ['closed', [['window', 'close', SID]], true, 0],
    'confirmed, the window that shows it closes its tab, and the host keeps the conversation running: it neither aborts nor lets go of it');

  calls.length = 0;
  const back = await resume(SID, 'Go on with the tests.');
  eq([back.outcome, back.opened, calls.map((c) => c.slice(0, 2))], ['opened', true, [['window', 'openHere'], ['deliver', `claude:${SID}`]]],
    'reopened while the host still has it and no window shows it, a window shows it again and then it gets the message there; it is not opened a second time');

  calls.length = 0;
  has = { ...rec, attached: 1 };
  const shown = await resume(SID, 'x');
  eq([shown.outcome, calls], ['alreadyOpen', []], 'one a window shows is left as it is, for a plain send');

  calls.length = 0;
  has = null;
  const opened = await resume(SID, '');
  eq([opened.outcome, calls.map((c) => c.slice(0, 2))], ['opened', [['open', SID], ['window', 'openHere']]], 'one the host does not have is opened, and shown');
  hs.dispose();
};
