// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window's side of a command task that wakes a new conversation each time with its result, ordinary or temporary:
 * the form's Wake ending with the two choices under Each time, offered only while the host wakes new conversations so
 * and those are on, their fields shown under Wake, checked as a prompt task's new conversation's are, and sent as its
 * target; a task being changed starting with them; the view's row naming the new conversation's folder and agent with
 * the condition, each run what became of its wake with the conversation it started to open, and its row read-only
 * while new conversations are off; the history's header; the words of the confirmation.
 */
const path = require('path');

module.exports = async ({ eq }) => {
  const P = (f) => require(path.join(__dirname, '..', '..', 'src', 'scheduled-tasks', f));
  const F = P('form.js');
  const V = P('view.js');
  const H = P('history.js');
  const Win = P('window.js');
  const NOW = Date.UTC(2026, 11, 28, 20, 0);
  const LA = 'America/Los_Angeles';

  /* ── The form ── */
  const agents = F.newAgents();
  const draft = (x = {}) => Object.assign({ name: 'Nightly build', kind: 'command', line: 'make check', cwd: '/w/proj', timeout: '30', preset: 'daily', time: '02:00', tz: LA,
    catchUp: true, whenClosed: true, target: '', wake: 'new', folder: '/w/notes', engine: 'codex', model: '', effort: '', mode: '', wakeWhen: 'failure', note: 'Find out why the build broke.' }, x);
  const err = (x, more = {}) => F.draftError(draft(x), Object.assign({ choice: null, folders: ['/w/proj', '/w/notes'], agents, isFolder: () => true, now: NOW, platform: 'linux' }, more));
  eq([err({}), err({ folder: '' }), err({ folder: '/w/else' }), err({ engine: 'nobody' }), err({ wake: 'new-temp', engine: 'antigravity' }), err({ wake: 'new-temp' }), err({ note: ' ' }),
    err({ folder: '/w/kept' }, { newFolders: ['/w/proj', '/w/notes', '/w/kept'] })],
  ['', 'Choose the folder the new conversation works in.', 'Choose the folder the new conversation works in.', 'Choose the agent of the new conversation.',
    '', '', 'Write the message its result comes after.', ''],
  'a new conversation chosen for Wake needs its folder and agent as a prompt task\'s does, then its message; a kept folder is offered; a temporary one of Antigravity is not refused, as its program deletes conversations from agy 1.5.19 on');
  const made = F.taskOf(draft({ model: 'gpt-5.5', mode: 'auto' }), null, { platform: 'linux' });
  const temp = F.taskOf(draft({ wake: 'new-temp' }), null, { platform: 'linux' });
  eq([made.target, made.command.cwd, made.wake, made.prompt, temp.target.temporary],
    [{ kind: 'new', engine: 'codex', cwd: '/w/notes', settings: { model: 'gpt-5.5', effort: '', permissionMode: 'auto' } }, '/w/proj', { when: 'failure' }, 'Find out why the build broke.', true],
    'the task the fields make wakes a new conversation of that agent, in that folder, with those settings, its command in its own folder; temporary for the other choice');
  const kept = Object.assign({}, made, { id: 'aaaaaaaaaaa2', revision: 2, command: Object.assign({}, made.command, { origin: 'user' }), needs: ['wake-new'] });
  eq([F.patchOf(kept, F.taskOf(draft({ model: 'gpt-5.5', mode: 'auto' }), null, { platform: 'linux' })),
    F.patchOf(kept, F.taskOf(draft({ model: 'gpt-5.5', mode: 'auto', folder: '/w/proj' }), null, { platform: 'linux' })).target.cwd,
    Object.keys(F.patchOf(kept, F.taskOf(draft({ model: 'gpt-5.5', mode: 'auto', wake: 'new-temp' }), null, { platform: 'linux' }))),
    F.patchOf(kept, F.taskOf(draft({ wake: 'none' }), null, { platform: 'linux' }))],
  [{}, '/w/proj', ['target'], { target: { kind: 'none' } }], 'the same new conversation sends nothing; another folder, or temporary, sends the target alone; waking nobody only that');
  const start = F.startOf(kept, { readerZone: LA, now: NOW });
  eq([start.target, start.folder, start.engine, start.model, start.mode, start.cwd], ['new', '/w/notes', 'codex', 'gpt-5.5', 'auto', '/w/proj'], 'a task being changed starts with its new conversation\'s fields');
  const begin = Object.assign(F.startOf(null, { readerZone: LA, now: NOW, folder: '/w/proj' }), { kind: 'command' });
  const html = (over = {}, s = begin) => F.formHtml(Object.assign({ title: 'New', editing: false, start: s, choices: [], missing: null, zones: [LA], preview: null, error: '', newOn: true,
    commandsOn: true, wakeOn: true, folders: [{ path: '/w/proj', here: true }, { path: '/w/notes', here: false }], platform: 'linux', home: '/h' }, over));
  const wakeList = (h) => (/<select id="wake" name="wake">[\s\S]*?<\/select>/.exec(h) || [''])[0];
  const EACH = '<optgroup label="Each time"><option value="new">Start a new conversation</option><option value="new-temp">Start a new temporary conversation</option></optgroup>';
  eq([wakeList(html()).includes(EACH), wakeList(html({ wakeNewOn: true })).includes(EACH), wakeList(html({ wakeNewOn: true, newOn: false })).includes(EACH),
    html({ wakeNewOn: true }).includes('data-wake-why="Antigravity cannot start a conversation while no VS Code window is open: the command runs, and its result waits for a window."'),
    html().includes('data-wake-why="Antigravity cannot start'),
    html({ wakeNewOn: true }).includes('<span class="k-prompt">Folder</span><span class="k-command">Conversation folder</span>')],
  [false, true, false, true, false, true],
  'Wake offers a new conversation each time only while the host wakes them so and new conversations are on; an agent that needs a window says its result waits for one; the folder is the conversation\'s');
  const editing = Object.assign({}, start, { wake: 'new-temp', target: '', engine: 'antigravity' });
  const e = html({ editing: true, newOn: false, wakeOn: false }, editing);
  eq([/data-target="new"/.test(e), /data-wake="new"/.test(e), /data-temp="true"/.test(e), /<option value="new-temp" selected>Start a new temporary conversation<\/option>/.test(wakeList(e)),
    /<option value="\/w\/notes" selected>/.test(e), /<p class="hint" id="temp-why" hidden><\/p>/.test(e),
    /id="wake-why">Antigravity cannot start a conversation while no VS Code window is open/.test(e),
    e.includes('Each time its result wakes one, it starts a temporary conversation and sends it the message and the result.')],
  [true, true, true, true, true, true, true, true], 'one being changed shows its choice and its new conversation\'s fields, with the setting off too, gives no reason against a temporary one of Antigravity, and says what a temporary one is');
  const both = html({ wakeNewOn: true });
  eq([(/class="hint p-new p-temp">([^<]*)</.exec(both) || [])[1] || '', (/class="hint p-new w-temp">([^<]*)</.exec(both) || [])[1] || ''].map((x) => x.slice(0, 40)),
    ['Each run starts a temporary conversation', 'Each time its result wakes one, it start'], 'the prompt task\'s hints keep their classes; those under Wake have their own');
  eq([F.formShell('', 'n', 'c').includes('form[data-kind=command] .k-prompt'), /form\[data-kind=command\] \.p-new/.test(F.formShell('', 'n', 'c')), F.SCRIPT.includes("const newBox = () => (commandNow() ? form.elements.wake : targetBox);")],
    [true, false, true], 'the page shows the new conversation\'s fields for a command by the choice under Wake, as a prompt task\'s by its conversation');

  /* ── The view ── */
  const task = { id: 'aaaaaaaaaaa2', number: 5, name: 'Nightly build', revision: 2, kind: 'command', machine: 'm', command: { line: './check.sh', cwd: '/w/proj', timeoutMinutes: 30 },
    target: { kind: 'new', engine: 'claude', cwd: '/w/notes', settings: {} }, needs: ['wake-new'], wake: { when: 'failure' }, prompt: 'Look.',
    schedule: { type: 'every', minutes: 60 }, tz: 'UTC', approval: { state: 'approved', revision: 2 } };
  const run = (wake, more = {}) => Object.assign({ runId: `aaaaaaaaaaa2-${NOW - 3600e3}`, slot: NOW - 3600e3, dispatchedAt: NOW - 3600e3, endedAt: NOW - 3500e3, outcome: 'failed', reason: 'exit: code 2',
    summary: 'boom', seen: false, command: { exitCode: 2, activeMs: 12000, log: '/l.log' }, wake }, more);
  const list = (t, state, runs, more = {}) => Object.assign({ on: true, commands: true, newConversations: true, kinds: ['prompt', 'command'], wakes: ['none', 'conversation', 'new'], machine: 'm',
    tasks: [{ task: t, state, number: 5, lastRuns: runs, unseen: runs.length, readOnly: null, next: [] }] }, more);
  const ctx = { now: NOW, machine: 'm', titleOf: () => ({ title: '', sourceId: '', sessionId: '' }), open: ['aaaaaaaaaaa2'] };
  const rowOf = (state, runs, t = task, more = {}) => V.model(list(t, Object.assign({ status: 'active' }, state), runs, more), ctx).groups[0].rows[0];
  const r0 = rowOf({}, []);
  eq([r0.command.wakes, r0.command.when, r0.target.title, r0.wake, r0.readOnly], ['', 'when it fails', 'New conversation in notes — Claude Code', null, ''],
    'the row names the folder and agent of the new conversation it wakes, and when');
  const body = V.body(V.model(list(task, { status: 'active' }, []), ctx));
  eq(/<span class="sep">→<\/span><span class="target">New conversation in notes — Claude Code<\/span><span class="when-wake">, when it fails<\/span>/.test(body), true, 'drawn after the command');
  const sent = rowOf({}, [run({ state: 'sent', outcome: 'done', summary: 'Found it.' }, { conversationKey: 'claude:n-1' })]).runs[0];
  const tempTask = Object.assign({}, task, { target: Object.assign({}, task.target, { temporary: true }) });
  eq([sent.wake.text, sent.conversation, rowOf({}, [run({ state: 'sent', outcome: 'done' }, { conversationKey: 'claude:n-1' })], tempTask).runs[0].wake.text,
    rowOf({}, [run({ state: 'suppressed', reason: 'repeat: x' })]).wake.text],
  ['Woke a new conversation: done — Found it.', { sourceId: 'claude-code', sessionId: 'n-1' }, 'Woke a new temporary conversation: done',
    'The same failure no longer wakes a new conversation until the result changes'], 'each run says what became of its wake, with the conversation it started to open');
  eq(rowOf({}, [], task, { newConversations: false }).readOnly, 'Its result wakes a new conversation each time, which runs only while agentTower.chat.scheduledNewConversations is on',
    'while new conversations are off it is shown only');
  const hist = H.pageModel({ task, rows: [run({ state: 'sent', outcome: 'done', summary: 'Found it.' }, { conversationKey: 'claude:n-1' })], page: 1, pages: 1, total: 1 },
    { now: NOW, sendsTo: V.targetText(task.target) });
  eq([H.pageHtml(hist).includes('Runs <code>./check.sh</code> and wakes a new conversation in /w/notes each time (Claude Code), when it fails.'), hist.rows[0].wake.text],
    [true, 'Woke a new conversation: done — Found it.'], 'the history tab says where it starts them, and its runs name a new conversation');

  /* ── The confirmation ── */
  eq([Win.WAKE_NEW_UNASKED_TEXT.startsWith('Its new conversations run every tool without asking'), Win.WAKE_NEW_UNASKED_TEXT.includes('what the command prints goes to it')], [true, true],
    'the confirmation of new conversations that run every tool unasked says what the command\'s output can do');
};
