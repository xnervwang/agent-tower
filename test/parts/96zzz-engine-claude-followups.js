// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code engine follow-ups:
 *   - the process wrapper's messages (a wrapper that cannot be run, Show Status, the Sign-in hover) name the setting the
 *     wrapper comes from, agentTower.chat.claude.processWrapper or Claude Code's claudeCode.claudeProcessWrapper
 *     (src/engines/claude/launch.js, index.js, account.js);
 *   - a background command's `background` events carry the file of its output once its call's result names it, which
 *     does not make the work read that file (src/engines/claude/background.js);
 *   - a background subagent that hands back while a command of its own runs says `parked: true` until it is started
 *     again, and once started again it is not ended for that wait (background.js, mapper.js).
 * The ids and paths are made up.
 */
const fs = require('fs');
const path = require('path');

const OWN = 'agentTower.chat.claude.processWrapper';
const THEIRS = 'claudeCode.claudeProcessWrapper';

async function wrapperPart({ eq, tmp, root }) {
  const L = require(path.join(root, 'src', 'engines', 'claude', 'launch.js'));
  const A = require(path.join(root, 'src', 'engines', 'claude', 'account.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));

  const ctx = (o) => ({ claudeSettings: () => o });
  eq([L.processWrapperSettingOf(ctx({ processWrapper: '/w/wrap', processWrapperSetting: OWN })), L.processWrapperSettingOf(ctx({ processWrapper: '/w/wrap', processWrapperSetting: THEIRS })),
    L.processWrapperSettingOf(ctx({ processWrapper: '/w/wrap' })), L.processWrapperSettingOf(ctx({ processWrapper: '', processWrapperSetting: OWN })),
    L.processWrapperSettingOf({ claudeSettings: () => { throw new Error('gone'); } }), L.processWrapperSettingOf(null)],
  [OWN, THEIRS, THEIRS, '', '', ''], 'the wrapper\'s setting is the one the window reports, Claude Code\'s own when a window reports a wrapper without it, and none without a wrapper');

  const chans = [{ name: 'Claude Code', program: '', args: [], env: {} }, { name: 'Own', program: '/opt/own/claude', args: [], env: {} }];
  const wrapped = L.withProcessWrapper(chans, '/w/wrap', '/e/claude', OWN);
  eq([wrapped[0].wrapper, wrapped[0].wrapperSetting, wrapped[1]], [true, OWN, chans[1]], 'a channel started through the wrapper carries the setting it comes from');
  eq('wrapperSetting' in L.withProcessWrapper(chans, '/w/wrap', '/e/claude')[0], false, 'and none when no setting is given');
  eq([L.wrapperSettingOf(wrapped[0]), L.wrapperSettingOf({ wrapper: true }), L.wrapperSettingOf(null)], [OWN, THEIRS, THEIRS], 'a wrapped channel names its setting, Claude Code\'s own by default');

  const said = L.wrapperMissing('/w/wrap', OWN);
  eq([said.includes(`Set ${OWN} to a program`), said.includes(THEIRS), said.endsWith('It is now set to /w/wrap.')], [true, false, true],
    'a wrapper that cannot be run is said with Agent Tower\'s setting when it comes from there');
  eq(L.wrapperMissing('/w/wrap').includes(`Set ${THEIRS} to a program`), true, 'and with Claude Code\'s setting by default');

  const home = tmp('followups-wrap-home');
  const read = (channel) => A.signInFromFiles({ env: { PATH: '/bin' }, channel, home, platform: 'linux', managed: '', documents: [] });
  eq(read({ name: 'Claude Code', program: '/w/wrap', args: ['/e/claude'], env: {}, wrapper: true, wrapperSetting: OWN }).tooltip,
    `Claude Code starts through its process wrapper /w/wrap (${OWN}), which decides how it signs in.`, 'the Sign-in hover names Agent Tower\'s setting when the wrapper comes from it');
  eq(read({ name: 'Claude Code', program: '/w/wrap', args: ['/e/claude'], env: {}, wrapper: true }).tooltip,
    `Claude Code starts through its process wrapper /w/wrap (${THEIRS}), which decides how it signs in.`, 'and Claude Code\'s setting otherwise');
  const b = read({ name: 'Claude Code', program: '/w/wrap', args: [], env: { CLAUDE_CODE_USE_BEDROCK: '1' }, wrapper: true, wrapperSetting: OWN });
  eq(b.tooltip.endsWith(`process wrapper /w/wrap (${OWN}), which can change this.`), true, 'a sign-in found is said with the wrapper\'s own setting too');

  /* The engine: the window says the wrapper comes from Agent Tower's setting. */
  let wrapper = path.join(tmp('followups-wrap-none'), 'no-such-wrapper');
  let setting = OWN;
  const engine = createEngine({ env: { PATH: tmp('followups-wrap-path'), CLAUDE_CONFIG_DIR: tmp('followups-wrap-config') }, storageDir: tmp('followups-wrap-store'), log: () => {},
    channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }],
    claudeSettings: () => ({ processWrapper: wrapper, processWrapperSetting: setting }) });
  try {
    const gone = await engine.createSession(tmp('followups-wrap-cwd'), {});
    let failed = null;
    try { await gone.start(); } catch (e) { failed = e; }
    eq([failed && failed.code, !!failed && failed.message === L.wrapperMissing(wrapper, OWN)], ['notFound', true], 'a wrapper that is not there is said with the setting the window read it from');
    wrapper = process.execPath;
    let rows = await engine.statusRows();
    eq([rows.filter((r) => r.includes(`the process wrapper of ${OWN},`)).length, rows.some((r) => r.includes(THEIRS))], [1, false], 'Show Status names Agent Tower\'s setting');
    setting = THEIRS;
    rows = await engine.statusRows();
    eq(rows.filter((r) => r.includes(`the process wrapper of ${THEIRS},`)).length, 1, 'and Claude Code\'s when the wrapper comes from there');
  } finally {
    await engine.dispose();
  }
}

const T0 = Date.parse('2026-12-14T03:20:00.000Z');
const sys = (subtype, f) => ({ type: 'system', subtype, ...f });
const backgrounds = (evs) => evs.filter((e) => e.type === 'background').map((e) => { const x = { ...e }; delete x.at; return x; });

async function outputPart({ eq, root }) {
  const B = require(path.join(root, 'src', 'engines', 'claude', 'background.js'));
  const file = '/var/folders/made-up/tasks/b1.output';
  const w = B.createWork({ now: () => T0 });
  w.call('tu1', 'Bash', { command: 'sleep 400; echo bg-done', description: 'Sleep then echo', run_in_background: true });
  const started = [...w.system(sys('background_tasks_changed', { tasks: [{ task_id: 'b1', task_type: 'local_bash', description: 'Sleep then echo' }] })),
    ...w.system(sys('task_started', { task_id: 'b1', tool_use_id: 'tu1', description: 'Sleep then echo', is_backgrounded: true, task_type: 'local_bash' }))];
  eq(backgrounds(started).map((e) => [e.status, 'output' in e]), [['running', false]], 'a command started before its result names no file yet');
  const named = w.result('tu1', { meta: { backgroundTaskId: 'b1', backgroundOutputPath: file }, text: `Command running in background with ID: b1. Output is being written to: ${file}` });
  eq(backgrounds(named), [{ type: 'background', id: 'tu1', kind: 'shell', title: 'Sleep then echo', status: 'running', taskId: 'b1', command: 'sleep 400; echo bg-done', output: file }],
    'its result naming the file says it runs again, with the file');
  eq(w.watching(), false, 'the file is not one the work reads: nothing is checked for it');
  const ended = w.system(sys('task_notification', { task_id: 'b1', tool_use_id: 'tu1', status: 'completed', summary: 'Background command "Sleep then echo" completed (exit code 0)' }));
  eq(backgrounds(ended).map((e) => [e.status, e.output]), [['done', file]], 'its end keeps the file');

  const w2 = B.createWork({ now: () => T0 });
  w2.call('tu2', 'Bash', { command: 'make all', description: 'Build', run_in_background: true });
  eq(backgrounds(w2.result('tu2', { meta: { backgroundTaskId: 'b2', backgroundOutputPath: ' /made-up/b2.output ' }, text: 'Command running in background with ID: b2.' })), [],
    'a result before its task is said to start says nothing yet');
  const later = w2.system(sys('task_started', { task_id: 'b2', tool_use_id: 'tu2', description: 'Build', is_backgrounded: true, task_type: 'local_bash' }));
  eq(backgrounds(later).map((e) => [e.status, e.output]), [['running', '/made-up/b2.output']], 'and its start then carries the file');

  const w3 = B.createWork({ now: () => T0 });
  w3.call('tu3', 'Bash', { command: 'sleep 9', description: 'Nap', run_in_background: true });
  w3.system(sys('task_started', { task_id: 'b3', tool_use_id: 'tu3', description: 'Nap', is_backgrounded: true, task_type: 'local_bash' }));
  eq(backgrounds(w3.result('tu3', { meta: { backgroundTaskId: 'b3' }, text: 'Command running in background with ID: b3.' })), [], 'a result that names no file says nothing more');
}

async function parkedPart({ eq, root }) {
  const B = require(path.join(root, 'src', 'engines', 'claude', 'background.js'));
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const listAgent = { task_id: 'aT', task_type: 'local_agent', description: 'Background checker', start_time: T0 };
  const listChild = { task_id: 'bC', task_type: 'local_bash', description: 'Sleep 30 seconds', start_time: T0, parent_task_id: 'aT' };
  const subs = (evs) => evs.filter((e) => e.type === 'subagent' || e.type === 'subagentEnd').map((e) => [e.type, e.status, e.parked === true]);

  let clock = T0;
  const w = B.createWork({ now: () => clock });
  w.call('ag', 'Agent', { description: 'Background checker', prompt: 'x' });
  w.system(sys('background_tasks_changed', { tasks: [listAgent] }));
  w.system(sys('task_started', { task_id: 'aT', tool_use_id: 'ag', task_type: 'local_agent', is_backgrounded: true, description: 'Background checker' }));
  w.call('tb', 'Bash', { command: 'sleep 30', run_in_background: true });
  w.system(sys('background_tasks_changed', { tasks: [listAgent, listChild] }));
  w.system(sys('task_started', { task_id: 'bC', tool_use_id: 'tb', task_type: 'local_bash', is_backgrounded: true }));
  eq(w.parked('ag'), false, 'a subagent at work is not parked');
  const handed = w.system(sys('task_notification', { task_id: 'aT', tool_use_id: 'ag', status: 'completed', summary: 'The sleep is still running.' }));
  eq([subs(handed), w.parked('ag')], [[['subagent', 'running', true]], true], 'handing back while its own command runs, it runs on, parked');
  eq(subs(w.system(sys('task_notification', { task_id: 'aT', tool_use_id: 'ag', status: 'completed', summary: 'Still waiting.' }))), [], 'a second notice while it waits says nothing again');
  w.system(sys('background_tasks_changed', { tasks: [listChild] }));
  w.system(sys('task_notification', { task_id: 'bC', tool_use_id: 'tb', status: 'completed', summary: 'done (exit code 0)' }));
  w.system(sys('background_tasks_changed', { tasks: [] }));
  w.system(sys('background_tasks_changed', { tasks: [listAgent] }));
  const again = w.system(sys('task_started', { task_id: 'aT', tool_use_id: 'ag', task_type: 'local_agent', is_backgrounded: true }));
  eq([subs(again), w.parked('ag')], [[['subagent', 'running', false]], false], 'started again once its command ended, it works again, not parked');
  clock += 5 * 60000;
  eq(subs([...w.check(), ...w.check()]), [], 'working again, it is not ended for the wait it had, however long it now takes');
  const done = w.system(sys('task_notification', { task_id: 'aT', tool_use_id: 'ag', status: 'completed', summary: 'REPORT-OK', summary_is_report: true }));
  eq(subs(done), [['subagentEnd', 'done', false]], 'its next notice ends it');

  /* The same through the mapper, as a conversation's page gets it. */
  const OTHER = '5e1f0000-0000-4000-8000-00000000f011';
  const msys = (subtype, f) => ({ type: 'system', subtype, session_id: OTHER, ...f });
  const as = (id, content, parent = null) => ({ type: 'assistant', message: { id, content }, parent_tool_use_id: parent, session_id: OTHER });
  const us = (content, parent = null, meta) => ({ type: 'user', message: { content }, parent_tool_use_id: parent, session_id: OTHER, ...(meta ? { tool_use_result: meta } : {}) });
  const m = M.createMapper({ now: () => T0, durable: () => [] });
  m.startTurn('t1');
  const seen = [];
  const feed = (msg) => { for (const e of m.feed(msg)) if (e.type === 'subagent' && !e.event) seen.push([e.status, e.parked === true, e.summary || '']); };
  [as('m1', [{ type: 'tool_use', id: 'ag1', name: 'Agent', input: { description: 'Background checker', prompt: 'x', run_in_background: true } }]),
    msys('background_tasks_changed', { tasks: [listAgent] }),
    msys('task_started', { task_id: 'aT', tool_use_id: 'ag1', task_type: 'local_agent', is_backgrounded: true, description: 'Background checker' }),
    us([{ type: 'tool_result', tool_use_id: 'ag1', content: 'Async agent launched' }], null, { isAsync: true, status: 'async_launched' }),
    { type: 'result', subtype: 'success', stop_reason: 'end_turn', total_cost_usd: 0, usage: {}, session_id: OTHER },
    as('m2', [{ type: 'tool_use', id: 'tb1', name: 'Bash', input: { command: 'sleep 30', run_in_background: true } }], 'ag1'),
    msys('background_tasks_changed', { tasks: [listAgent, listChild] }),
    msys('task_started', { task_id: 'bC', tool_use_id: 'tb1', task_type: 'local_bash', is_backgrounded: true, owned_by_subagent: true }),
    us([{ type: 'tool_result', tool_use_id: 'tb1', content: 'running' }], 'ag1'),
    msys('task_notification', { task_id: 'aT', tool_use_id: 'ag1', status: 'completed', summary: 'The sleep is still running.' }),
    msys('background_tasks_changed', { tasks: [listChild] }),
    msys('task_notification', { task_id: 'bC', tool_use_id: 'tb1', status: 'completed', summary: 'done (exit code 0)', owned_by_subagent: true }),
    msys('background_tasks_changed', { tasks: [] }),
    msys('background_tasks_changed', { tasks: [listAgent] }),
    msys('task_started', { task_id: 'aT', tool_use_id: 'ag1', task_type: 'local_agent', is_backgrounded: true }),
    as('m4', [{ type: 'text', text: 'REPORT-OK' }], 'ag1'),
    msys('task_notification', { task_id: 'aT', tool_use_id: 'ag1', status: 'completed', summary: 'REPORT-OK', summary_is_report: true }),
  ].forEach(feed);
  eq(seen, [['running', false, ''], ['running', true, ''], ['running', false, ''], ['done', false, 'REPORT-OK']],
    'the page hears it run, wait parked on its own command, work again, and end with its report');
}

module.exports = async (h) => {
  await wrapperPart(h);
  await outputPart(h);
  await parkedPart(h);
};
