// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's close and reopen of a conversation the conversation host runs (src/agent-host/host-supervisors.js),
 * with a stand-in for the host's module API: a close only closes the tab that shows the conversation, and the host
 * keeps it, its running turn too, without aborting or letting go of it; a busy one is closed only when confirmed. The
 * supervisor is told what the window that has the tab answered: closed, or its refusal or doubt as it said it, and,
 * with no window that answers, that none has a tab of it open. One with no tab anywhere is not refused as busy, as
 * there is nothing to confirm: a temporary one the host keeps is closed, counting down to its deletion once its turn
 * ends, and another is said to go on in the background. A reopen of one the host still has, with no window
 * showing it, hands it the message there and shows it in a window rather than opening it again; one a window shows is
 * left as it is; one the host does not have is opened.
 */
const path = require('path');

const SID = '3f2b6c1e-0000-4000-8000-0000000000c1';
const NO_TAB = 'no VS Code window on this machine has a tab of it open';
const REFUSED = { outcome: 'refused', reason: 'Not closed: it is not shown in this window.' };
const NO_WINDOW = { outcome: 'noWindow', reason: 'no VS Code window connected to the conversation host could do it' };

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
    /* A window's close answers as src/supervisors/window.js has it answer, with the outcome of closeConversation(). */
    windowAction: async (name, args) => {
      calls.push(['window', name, args.sessionId]);
      if (name !== 'close') return { outcome: 'done' };
      has = has && { ...has, attached: 0 };
      return { outcome: 'closed', reason: '' };
    },
  };
  const hs = createHostSupervisors(api, { checks: { confirm: async () => true, forget() {} }, engines: ['claude'], shared: tmp('host-sup-close'), passMs: 1e9 });
  const { close, resume } = hs.requests;

  const busy = await close(SID, false);
  eq([busy.outcome, calls], ['busy', []], 'a working conversation is not closed unless the close is confirmed, and nothing is asked of a window');
  const closed = await close(SID, true);
  eq([closed, calls, !!has, has && has.attached], [{ outcome: 'closed', reason: '' }, [['window', 'close', SID]], true, 0],
    'confirmed, the window that shows it closes its tab, and the host keeps the conversation running: it neither aborts nor lets go of it');

  {
    /* The host has it, and the window it asks does not close its tab: the supervisor is told what that window said. */
    const seen = [];
    let answer = REFUSED;
    const held = { ...api, record: () => ({ ...rec, state: 'idle' }),
      windowAction: async (name, args, opts) => { seen.push([name, args.sessionId, args.confirmed, opts && opts.key]); if (answer instanceof Error) throw answer; return answer; } };
    const hs3 = createHostSupervisors(held, { checks: { confirm: async () => true, forget() {} }, engines: ['claude'], shared: tmp('host-sup-close-held'), passMs: 1e9 });
    const refused = await hs3.requests.close(SID, false);
    eq([refused, seen], [REFUSED, [['close', SID, true, `claude:${SID}`]]],
      'when the window that has its tab refuses to close it, the supervisor gets that refusal and its reason, not word that the tab was closed');
    answer = { outcome: 'uncertain', reason: 'Codex did not answer within 10 seconds' };
    eq(await hs3.requests.close(SID, false), { outcome: 'uncertain', reason: 'Codex did not answer within 10 seconds' },
      'a window that cannot tell whether it closed the tab is reported as unsure');
    answer = NO_WINDOW;
    eq(await hs3.requests.close(SID, false), { outcome: 'notShown', reason: NO_TAB },
      'with no window that answers, as when the user has closed its tab, the supervisor is told no window has a tab of it open');
    answer = new Error('the windows went away');
    eq(await hs3.requests.close(SID, false), { outcome: 'notShown', reason: NO_TAB }, 'and so when asking the windows fails');
    answer = { outcome: 'closed', reason: '' };
    eq(await hs3.requests.close(SID, false), { outcome: 'closed', reason: '' }, 'closed by that window, the tab is reported closed');
    hs3.dispose();
  }

  {
    /* A tab restored with its window and not looked at yet: the host has no record of it, and the window closes it. */
    const seen = [];
    let answer = { outcome: 'closed', reason: '' };
    const bare = { ...api, record: () => null, windowAction: async (name, args, opts) => { seen.push([name, args.sessionId, args.confirmed, opts && opts.key]); return answer; } };
    const hs2 = createHostSupervisors(bare, { checks: { confirm: async () => true, forget() {} }, engines: ['claude'], shared: tmp('host-sup-close-restored'), passMs: 1e9 });
    const restored = await hs2.requests.close(SID, false);
    eq([restored, seen], [{ outcome: 'closed', reason: '' }, [['close', SID, true, undefined]]],
      'a tab the host has no record of, as one restored with the window and not looked at yet, is closed by the window that has it');
    answer = REFUSED;
    eq(await hs2.requests.close(SID, false), REFUSED, 'one that window refuses to close is reported with its refusal');
    answer = NO_WINDOW;
    const nowhere = await hs2.requests.close(SID, false);
    eq([nowhere.outcome, nowhere.reason], ['notShown', NO_TAB],
      'with no window that has its tab, the reason says so rather than where the conversation runs');
    hs2.dispose();
  }

  {
    /* No tab of it anywhere: no page attached and no window's entry lists it. Nothing to close and nothing to confirm,
       so a busy one is not refused as busy; a temporary one the host keeps is closed, counting down, another goes on. */
    const seen = [];
    let state = 'working';
    const untabbed = { ...api, sourceIdOf: () => 'claude-code', record: () => ({ ...rec, state, attached: 0, lastUserAt: 0 }),
      windowAction: async (name, args) => { seen.push([name, args.sessionId]); return NO_WINDOW; } };
    const shared = tmp('host-sup-close-untabbed');
    const hs4 = createHostSupervisors(untabbed, { checks: { confirm: async () => true, forget() {} }, engines: ['claude'], shared, passMs: 1e9, tempPassMs: 0, tempGraceMs: () => 5 * 60e3 });
    eq([await hs4.requests.close(SID, false), seen],
      [{ outcome: 'notShown', reason: 'no VS Code window on this machine has a tab of it open, so there is no tab to close; it goes on in the background as before' }, []],
      'an ordinary conversation at work with no tab is not refused as busy, so the user is not asked: the answer says there is no tab to close and it goes on as before');
    const T = '3f2b6c1e-0000-4000-8000-0000000000d2';
    eq(hs4.temps.add({ id: 'supervisors' }, null, { key: `claude:${T}`, id: T, engine: 'claude', cwd: shared }), true, 'the host keeps a temporary one a supervisor opened');
    hs4.temps.settled(`claude:${T}`, { sent: true });
    eq(await hs4.requests.close(T, false), { outcome: 'closed', reason: 'it had no tab open; it is a temporary conversation, so it is deleted 5 minutes after its turn ends, unless a window opens it first' },
      'a temporary one at work with no tab is closed without asking: it is deleted once its turn has ended and the wait after it is over');
    const recordOf = () => require(path.join(root, 'src', 'session-store.js')).recordIn(path.join(shared, 'session-list'), require(path.join(root, 'src', 'agent-host', 'schedule-temps.js')).projectOf(shared), 'claude-code', T);
    state = 'idle';
    await hs4.temps.pass();
    const r = recordOf();
    eq([r.found, r.temp && r.temp.by, r.temp && r.temp.closedAt > 0, r.temp && r.temp.deleteAt - r.temp.closedAt, seen], [true, 'supervisorHost', true, 5 * 60e3, []],
      'once its turn ends its record says it is closed, deleted the minutes after, and no window was asked anything');
    hs4.dispose();
  }

  {
    /* The wait comes from the minutes the windows wrote (enabled.json), read the way the host's scheduled runs read it. */
    const base = tmp('host-sup-close-grace-home');
    require(path.join(root, 'src', 'scheduled-tasks', 'enabled.js')).write(true, { base, runInBackground: true, deleteAfterMinutes: 3 });
    const was = process.env.AGENT_TOWER_HOST_HOME;
    process.env.AGENT_TOWER_HOST_HOME = base;
    const untabbed = { ...api, sourceIdOf: () => 'claude-code', record: () => ({ ...rec, state: 'working', attached: 0, lastUserAt: 0 }),
      windowAction: async () => NO_WINDOW };
    const hs5 = createHostSupervisors(untabbed, { checks: { confirm: async () => true, forget() {} }, engines: ['claude'], shared: tmp('host-sup-close-grace'), passMs: 1e9, tempPassMs: 0 });
    try {
      const T = '3f2b6c1e-0000-4000-8000-0000000000d3';
      hs5.temps.add({ id: 'supervisors' }, null, { key: `claude:${T}`, id: T, engine: 'claude', cwd: base });
      hs5.temps.settled(`claude:${T}`, { sent: true });
      eq((await hs5.requests.close(T, false)).reason, 'it had no tab open; it is a temporary conversation, so it is deleted 3 minutes after its turn ends, unless a window opens it first',
        'with no wait given, the host waits the minutes enabled.json holds');
    } finally {
      hs5.dispose();
      if (was === undefined) delete process.env.AGENT_TOWER_HOST_HOME; else process.env.AGENT_TOWER_HOST_HOME = was;
    }
  }

  calls.length = 0;
  const back = await resume(SID, 'Go on with the tests.');
  eq([back.outcome, back.opened, calls.map((c) => c.slice(0, 2))], ['opened', true, [['deliver', `claude:${SID}`]]],
    'reopened while the host still has it and no window shows it, it gets the message in the host and no window opens a tab for it; it is not opened a second time');

  calls.length = 0;
  has = { ...rec, attached: 1 };
  const shown = await resume(SID, 'x');
  eq([shown.outcome, calls], ['alreadyOpen', []], 'one a window shows is left as it is, for a plain send');

  calls.length = 0;
  has = null;
  const opened = await resume(SID, '');
  eq([opened.outcome, calls.map((c) => c.slice(0, 2))], ['opened', [['open', SID]]], 'one the host does not have is opened in the host, and no window opens a tab for it');
  hs.dispose();
};
