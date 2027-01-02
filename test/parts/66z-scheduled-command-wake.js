// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window's side of a command task that wakes an existing conversation with its result: the form's Wake, offered only
 * while the host wakes conversations so, with its condition and message, the fields checked and sent, what changed sent
 * alone; a conversation whose agent cannot continue with no window said so under it; the view's row naming the
 * conversation and the condition, with its results that wait, are held or were not delivered, and each run what became
 * of its wake; the history's header; the summary counting the results that did not reach their conversation; the alarm
 * clock on a conversation a command wakes, with words of its own, and none while command tasks are off; the supervisors
 * counting only a command that wakes its conversation every time; the chat page's card of such a task.
 */
const path = require('path');

module.exports = async ({ eq, tmp }) => {
  const P = (f) => require(path.join(__dirname, '..', '..', 'src', 'scheduled-tasks', f));
  const F = P('form.js');
  const V = P('view.js');
  const Wd = P('words.js');
  const S = P('summary.js');
  const A = P('alarms.js');
  const H = P('history.js');
  const G = P('page.js');
  const NOW = Date.UTC(2026, 11, 28, 20, 0);
  const LA = 'America/Los_Angeles';

  /* ── The form ── */
  const choice = { key: 'claude-code\nc-1', sourceId: 'claude-code', sessionId: 'c-1', engine: 'claude', title: 'Build triage', cwd: '/w/proj', agent: 'Claude Code', here: true };
  const agy = { key: 'antigravity\ng-1', sourceId: 'antigravity', sessionId: 'g-1', engine: 'antigravity', title: 'Design notes', cwd: '/w/proj', agent: 'Antigravity', here: true };
  const draft = (x = {}) => Object.assign({ name: 'Nightly build', kind: 'command', line: 'make check', cwd: '/w/proj', timeout: '30', preset: 'daily', time: '02:00', tz: LA,
    catchUp: true, whenClosed: true, target: '', wake: choice.key, wakeWhen: 'failure', note: 'Find out why the build broke.' }, x);
  const err = (x, c = choice) => F.draftError(draft(x), { choice: c, folders: ['/w/proj'], isFolder: () => true, now: NOW, platform: 'linux' });
  eq([err({}), err({}, null), err({ wakeWhen: 'sometimes' }), err({ note: '  ' }), err({ note: 'x'.repeat(20001) }), err({ wake: 'none', note: '' }, null)],
    ['', 'Choose the conversation its result wakes.', 'Choose when its result wakes the conversation.', 'Write the message its result comes after.', 'The message is longer than 20,000 characters.', ''],
    'a conversation chosen for Wake needs its condition and its message; none needs neither');
  const made = F.taskOf(draft({ wakeWhen: 'output' }), choice, { platform: 'linux' });
  eq([made.target, made.wake, made.prompt], [{ kind: 'conversation', key: 'claude:c-1', engine: 'claude', sessionId: 'c-1', cwd: '/w/proj', title: 'Build triage' }, { when: 'output' }, 'Find out why the build broke.'],
    'the task the fields make wakes that conversation when it says, after the message');
  const kept = Object.assign({}, made, { id: 'aaaaaaaaaaa1', revision: 2, command: Object.assign({}, made.command, { origin: 'user' }), needs: ['wake-conversation'] });
  eq([F.patchOf(kept, F.taskOf(draft({ wakeWhen: 'output' }), Object.assign({}, choice, { title: 'Renamed' }), { platform: 'linux' })),
    F.patchOf(kept, F.taskOf(draft({ wakeWhen: 'always', note: 'Look.' }), choice, { platform: 'linux' })),
    F.patchOf(kept, F.taskOf(draft({ wake: 'none' }), null, { platform: 'linux' }))],
  [{}, { wake: { when: 'always' }, prompt: 'Look.' }, { target: { kind: 'none' } }], 'a rename sends nothing; a changed condition and message are sent alone; waking nobody sends only that');
  const start = F.startOf(kept, { readerZone: LA, now: NOW });
  eq([start.wakeWhen, start.note], ['output', 'Find out why the build broke.'], 'a task being changed starts with its condition and message');
  const html = (over = {}) => F.formHtml(Object.assign({ title: 'New', editing: false, start: Object.assign(F.startOf(null, { readerZone: LA, now: NOW }), { kind: 'command' }), choices: [choice, agy],
    missing: null, zones: [LA], preview: null, error: '', newOn: false, commandsOn: true, folders: [{ path: '/w/proj', here: true }], platform: 'linux', home: '/h' }, over));
  const wakeList = (h) => (/<select id="wake" name="wake">[\s\S]*?<\/select>/.exec(h) || [''])[0];
  eq([wakeList(html()).includes('value="claude-code\nc-1"'), wakeList(html({ wakeOn: true })).includes('<option value="claude-code\nc-1">Build triage — Claude Code</option>'),
    html({ wakeOn: true }).includes('data-wake-why="Antigravity cannot continue a conversation while no VS Code window is open: the command runs, and its result waits for a window."'),
    html({ wakeOn: true }).includes('Exit codes are only recorded: it counts as failed only when it times out, cannot start, cannot find its program or is killed.')],
  [false, true, true, true], 'Wake lists the conversations only while the host wakes them so; an agent that needs a window says its result waits for one; It prints something says what it does to exit codes');

  /* ── The view ── */
  const task = { id: 'aaaaaaaaaaa1', number: 4, name: 'Nightly build', revision: 2, kind: 'command', machine: 'm', command: { line: './check.sh', cwd: '/w/proj', timeoutMinutes: 30 },
    target: { kind: 'conversation', key: 'claude:c-1', engine: 'claude', sessionId: 'c-1', cwd: '/w/proj', title: 'Build triage' }, wake: { when: 'failure' }, prompt: 'Look.',
    schedule: { type: 'every', minutes: 60 }, tz: 'UTC', approval: { state: 'approved', revision: 2 } };
  const run = (wake, more = {}) => Object.assign({ runId: `aaaaaaaaaaa1-${NOW - 3600e3}`, slot: NOW - 3600e3, dispatchedAt: NOW - 3600e3, endedAt: NOW - 3500e3, outcome: 'failed', reason: 'exit: code 2',
    summary: 'boom', seen: false, command: { exitCode: 2, activeMs: 12000, log: '/l.log' }, wake }, more);
  const list = (state, runs) => ({ on: true, commands: true, kinds: ['prompt', 'command'], wakes: ['none', 'conversation'], machine: 'm', tasks: [{ task, state, number: 4, lastRuns: runs, unseen: runs.length, readOnly: null, next: [] }] });
  const rowOf = (state, runs) => V.model(list(Object.assign({ status: 'active' }, state), runs), { now: NOW, machine: 'm', titleOf: () => ({ title: 'Build triage', sourceId: 'claude-code', sessionId: 'c-1' }), open: ['aaaaaaaaaaa1'] }).groups[0].rows[0];
  const r0 = rowOf({}, []);
  eq([r0.command.wakes, r0.command.when, r0.target.title, r0.wake], ['', 'when it fails', 'Build triage', null], 'the row names the conversation it wakes and when');
  const body = V.body(V.model(list({ status: 'active' }, []), { now: NOW, machine: 'm', titleOf: () => ({ title: 'Build triage', sourceId: 'claude-code', sessionId: 'c-1' }) }));
  eq(/<span class="sep">→<\/span><a href="#" class="target" data-open="aaaaaaaaaaa1"[^>]*>Build triage<\/a><span class="when-wake">, when it fails<\/span>/.test(body), true, 'and a click on its name opens it');
  eq([rowOf({ wakePending: { count: 2, since: 1, state: 'pending', why: 'waiting-approval: it waits for the user to approve Bash' } }, []).wake,
    rowOf({ wakePending: { count: 1, since: 1, state: 'held', why: 'paused: user' } }, []).wake,
    rowOf({}, [run({ state: 'given-up', reason: 'target-gone: x' })]).wake,
    rowOf({}, [run({ state: 'suppressed', reason: 'repeat: x' })]).wake],
  [{ text: 'Result not delivered yet: the conversation was waiting for you to approve or answer something (it waits for the user to approve Bash)', tone: 'warn' },
    { text: 'Result held until the task is resumed', tone: 'none' }, { text: 'Result not delivered', tone: 'bad' },
    { text: 'The same failure no longer wakes the conversation until the result changes', tone: 'warn' }], 'under it, results that wait, are held, were not delivered, or are held back for being the same');
  const lines = [
    { state: 'sent', outcome: 'done', summary: 'Found it.' }, { state: 'sent', outcome: 'failed', reason: 'turn-failed: the agent stopped' }, { state: 'pending', reason: 'turn-running: x' },
    { state: 'held', reason: 'paused: user' }, { state: 'merged', mergedInto: `aaaaaaaaaaa1-${Date.UTC(2026, 11, 28, 7, 0)}` }, { state: 'suppressed', reason: 'repeat: x' },
    { state: 'given-up', reason: 'expired: it was not delivered within 24 hours; no-window: x' }, { state: 'none', reason: 'succeeded: it succeeded' },
  ].map((w) => rowOf({}, [run(w)]).runs[0].wake.text);
  eq(lines, ['Woke Build triage: done — Found it.', 'Woke Build triage: its turn failed — the turn ended in an error (the agent stopped)', 'Not delivered yet: the conversation was in a turn',
    'Held until the task is resumed', 'Merged into the run at Mon, Dec 28, 07:00 UTC', 'Not sent: the same failure woke it 3 times in a row',
    'Gave up after 24 hours: no VS Code window was open, and its agent cannot continue a conversation without one (x)', 'No wake: it succeeded'], 'each run says what became of its wake');
  eq(V.runHtml(rowOf({}, [run({ state: 'sent', outcome: 'done', summary: 'Found it.' })]).runs[0], 'aaaaaaaaaaa1').includes('<div class="wake ok">Woke Build triage: done — Found it.</div>'), true, 'drawn under the run');
  eq(H.pageHtml(H.pageModel({ task, rows: [], page: 1, pages: 1, total: 0 }, { now: NOW, sendsTo: 'Build triage' })).includes('Runs <code>./check.sh</code> and wakes &quot;Build triage&quot;, when it fails.'), true,
    'the history tab says whom it wakes');
  eq(Wd.reasonText('failures: wake env-failed'), 'its result could not be delivered three times in a row (the login shell\'s environment could not be read)', 'a pause for failed wakes says so');

  /* ── The summary ── */
  const sum = S.summaryOf(list({ status: 'active' }, [run({ state: 'given-up', reason: 'target-gone: x' }, { runId: 'r1' }), run({ state: 'sent', outcome: 'done' }, { runId: 'r2', outcome: 'done', reason: null }),
    run({ state: 'given-up', reason: 'expired: x' }, { runId: 'r3', outcome: 'done', reason: null }), run({ state: 'given-up', reason: 'x: y' }, { runId: 'r4', told: true })]), new Set());
  eq([sum.runs, sum.unsuccessful, sum.undelivered, S.textOf(sum)], [4, 1, 2, 'While you were away, scheduled tasks ran 4 times; 1 did not succeed (#4 "Nightly build"), and the results of 2 runs did not reach their conversation (#4 "Nightly build").'],
    'the summary counts the results that did not reach their conversation apart, a run told of already not again');

  /* ── The alarm clock, the supervisors ── */
  const prompt = { task: { id: 'bbbbbbbbbbb1', name: 'P', revision: 1, target: { kind: 'conversation', key: 'claude:c-2', engine: 'claude', sessionId: 'c-2' }, approval: { state: 'approved', revision: 1 }, schedule: { type: 'every', minutes: 60 } },
    state: { status: 'active' } };
  const both = { task: Object.assign({}, prompt.task, { id: 'bbbbbbbbbbb2', target: Object.assign({}, prompt.task.target, { key: 'claude:c-1', sessionId: 'c-1' }) }), state: { status: 'active' } };
  const l = list({ status: 'active' }, []);
  eq([A.targetsOf(l, { now: NOW }), A.targetsOf(Object.assign({}, l, { commands: false }), { now: NOW }), A.targetsOf({ tasks: [{ task: Object.assign({}, task, { target: { kind: 'none' } }), state: { status: 'active' } }], commands: true }, { now: NOW })],
    [['claude:c-1'], [], []], 'a command that wakes a conversation puts the clock on it, whatever its condition, but not while command tasks are off; one that wakes nobody puts none');
  eq([A.byCommandOf(Object.assign({}, l, { tasks: l.tasks.concat([prompt]) }), { now: NOW }), A.byCommandOf(Object.assign({}, l, { tasks: l.tasks.concat([both]) }), { now: NOW }), A.COMMAND_WORDS],
    [['claude:c-1'], [], "A scheduled task's command can wake this conversation"], 'the clock of a conversation only a command wakes says so; one a prompt is sent to too says a prompt is');
  {
    const { createStore, writeJson } = require(path.join(__dirname, '..', '..', 'src', 'schedules', 'store.js'));
    const { createScheduler } = require(path.join(__dirname, '..', '..', 'src', 'schedules', 'scheduler.js'));
    const { createWakes } = require(path.join(__dirname, '..', '..', 'src', 'schedules', 'wakes.js'));
    const base = tmp('wake-sup');
    const store = createStore({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: () => NOW });
    store.ready();
    const sw = (commands) => writeJson(path.join(store.root, 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true, commands });
    sw(true);
    const sched = createScheduler({ store, now: () => NOW, machine: 'm', machineLabel: 'm', pid: 4242, alive: () => true, log: () => {}, timers: { setTimeout: () => 0, clearTimeout: () => {} } });
    const mk = (key, when) => sched.create({ task: { kind: 'command', name: 'C', command: { line: 'x', cwd: '/w' }, target: { kind: 'conversation', key: `claude:${key}`, engine: 'claude', sessionId: key, cwd: '/w' },
      wake: { when }, prompt: 'Look.', schedule: { type: 'every', minutes: 60 }, tz: 'UTC' } });
    mk('s-1', 'failure'); mk('s-2', 'output'); mk('s-3', 'always');
    const keys = () => [...createWakes({ base, machine: 'm', now: () => NOW, cacheMs: 0 }).keys()].sort();
    eq(keys(), ['claude:s-3'], 'to the supervisors, only a command that wakes its conversation every time counts as waking it');
    sw(false);
    eq(keys(), [], 'and none while command tasks are off');
    sched.stop();
  }

  /* ── The chat page's card ── */
  const page = G.pageOf(list({ status: 'active', wakePending: { count: 1, since: 1, state: 'pending', why: 'turn-running: x' } }, []), 'claude:c-1',
    { on: true, now: NOW, machine: 'm', titleOf: () => ({ title: 'Build triage' }), readerZone: 'UTC' });
  eq([page.tasks.length, page.tasks[0].command, page.tasks[0].wake], [1, { line: './check.sh', title: './check.sh\nin /w/proj', when: 'when it fails' }, { text: 'Result not delivered yet: the conversation was in a turn', tone: 'warn' }],
    'the agent map lists it with its command, when it wakes the conversation, and its result that waits');
};
