// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a task a model asked for sends, and who asked, as the user is shown them before approving it
 * (src/scheduled-tasks/view.js targetText, newRunText, askerText; window.js approvalText; page.js asks; history.js):
 * the approval dialog names another conversation by its title and agent, or a new conversation each time by its folder
 * and agent, with what those run with and may run without asking, and names the conversation that asked rather than
 * the one it sends to. The chat page of the conversation that asked shows the card for a task it asked for that sends
 * elsewhere, and so does the page of the conversation it sends to; the history tab says where a task that starts new
 * conversations sends. A task whose new conversations run every tool without asking (permission.unasked, which the host
 * keeps for a model's such task) carries a warning that says so (view.js unaskedWarning): first in the dialog, which is
 * a warning's, and in the card apart from its facts; another task carries none.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
  const page = require(path.join(root, 'src', 'scheduled-tasks', 'page.js'));
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const SUP = 'aaaaaaaa-0000-4000-8000-000000000001';
  const NOTES = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a61';
  const task = (id, name, target, extra = {}) => ({ format: 1, id, revision: 1, name, machine: 'm-here', tz: 'UTC', schedule: { type: 'cron', cron: '0 9 * * *' }, target,
    prompt: 'Look at the release notes.', createdBy: { kind: 'model', key: `claude:${SUP}`, title: 'Supervisor' }, expiresAt: Date.UTC(2026, 11, 26, 20, 0),
    approval: { state: 'pending', revision: 1, at: 0 }, permission: { recorded: '' }, ...extra });
  const other = task('ddddddddddd1', 'Notes', { kind: 'conversation', key: `codex:${NOTES}`, engine: 'codex', sessionId: NOTES, cwd: '/w/notes', title: 'Release notes' },
    { permission: { recorded: 'on-request/workspaceWrite/user' } });
  const fresh = task('ddddddddddd2', 'Daily', { kind: 'new', engine: 'claude', cwd: '/w/project', settings: { model: '', effort: '', permissionMode: '' } }, { permission: { recorded: 'acceptEdits' } });
  const temp = task('ddddddddddd3', 'Temp', { kind: 'new', engine: 'codex', cwd: '/w/notes', settings: { model: '', effort: '', permissionMode: '' }, temporary: true });
  const loose = task('ddddddddddd4', 'Loose', { kind: 'new', engine: 'opencode', cwd: '/w/project', settings: { model: '', effort: '', permissionMode: '' } },
    { permission: { recorded: '', unasked: true } });
  const item = (t) => ({ task: t, state: { status: 'pending', pausedReason: 'approval-needed' }, lastRuns: [], unseen: 0 });
  const WARN = 'Its new conversations run every tool without asking: with nobody watching, the agent runs commands, edits files and reaches the network as it '
    + 'sees fit, as soon as the task runs. Approve it only if that is what you want.';

  /* ── New conversations that run every tool without asking ── */
  eq([V.unaskedWarning(loose), V.unaskedWarning(fresh), V.unaskedWarning(other), V.unaskedWarning(temp)], [WARN, '', '', ''],
    'a task whose new conversations run every tool without asking has the warning; one whose do not, or that sends to a conversation, has none');
  eq([V.newRunText(loose).allowed, V.newRunText({ ...loose, permission: { recorded: 'unasked', unasked: true } }).allowed,
    V.newRunText({ ...loose, target: { ...loose.target, engine: 'claude' }, permission: { recorded: 'default', unasked: true } }).allowed],
  ['Every tool', 'Every tool', 'No more than default allows; a run whose new conversation would allow more pauses the task'],
  'what a model\'s such task allows is every tool, which the approval says, not "as you confirmed", also once a run found a mode that runs every tool unasked; a narrower mode found holds it');

  /* ── The words ── */
  eq([V.targetText(other.target), V.targetText(other.target, 'Notes, renamed'), V.targetText(fresh.target), V.targetText(temp.target)],
    ['"Release notes" (Codex)', '"Notes, renamed" (Codex)', 'A new conversation in /w/project each time (Claude Code)', 'A new temporary conversation in /w/notes each time (Codex)'],
    'a conversation by its name and agent, a new one by its folder and agent');
  eq([V.newRunText(fresh), V.newRunText(temp).allowed, V.newRunText({ target: { engine: 'codex', settings: { model: 'gpt-5', effort: '', permissionMode: '' } }, permission: { unasked: true } })],
    [{ runsWith: 'Claude Code\'s own default model, effort and permission mode', allowed: 'No more than acceptEdits allows; a run whose new conversation would allow more pauses the task' },
      'Not every tool; a run whose new conversation would run every tool without asking pauses the task',
      { runsWith: 'model gpt-5; Codex\'s own default for the rest', allowed: 'Every tool, as you confirmed' }],
    'what a new conversation runs with and may run without asking');
  eq([V.askerText(other), V.askerText(other, 'Lead'), V.askerText(task('x', 'x', { kind: 'conversation', key: `claude:${SUP}`, engine: 'claude', sessionId: SUP })), V.askerText({ createdBy: { kind: 'user' } })],
    ['the model of "Supervisor" (Claude Code)', 'the model of "Lead" (Claude Code)', 'the model of "Supervisor" (Claude Code), the conversation it sends to', 'you'],
    'who asked: the conversation that did, by its name and agent');
  eq([V.targetText({ kind: 'conversation', engine: 'opencode', title: 'Get ready.\nPlay:  [1]' }), V.askerText({ createdBy: { kind: 'model', key: 'opencode:s1', title: 'Two\nlines' } })],
    ['"Get ready. Play: [1]" (OpenCode)', 'the model of "Two lines" (OpenCode)'], 'a title over several lines is named on one line, as the dialog has one line for it');

  /* ── The chat pages ── */
  {
    const list = { tasks: [item(other), item(fresh), item(loose)], machine: 'm-here', on: true, newConversations: true };
    const titleOf = (t) => ({ title: t && t.sessionId === SUP ? 'Supervisor' : t && t.sessionId === NOTES ? 'Release notes' : '' });
    const ctx = { on: true, now: NOW, machine: 'm-here', host: { state: 'ok' }, titleOf };
    const asker = page.pageOf(list, `claude:${SUP}`, ctx);
    eq([asker.tasks.length, asker.asks.filter((a) => a.id !== 'ddddddddddd4').map((a) => [a.id, a.target, a.by.self])],
      [0, [['ddddddddddd1', '"Release notes" (Codex)', true], ['ddddddddddd2', 'A new conversation in /w/project each time (Claude Code)', true]]],
      'the page of the conversation that asked shows the card of each task it asked for, sending elsewhere, and lists none of them as its own timers');
    const fresh1 = asker.asks.find((a) => a.id === 'ddddddddddd2');
    eq([fresh1.runsWith, fresh1.allowed, fresh1.mode.value, asker.asks[0].runsWith, asker.asks[0].mode.value],
      ['Claude Code\'s own default model, effort and permission mode', 'No more than acceptEdits allows; a run whose new conversation would allow more pauses the task', '', '', ''],
      'a new conversation\'s card says what it runs with and may run unasked, and names no mode of this page\'s menu for another conversation\'s');
    eq(asker.asks.map((a) => [a.id, a.warning]), [['ddddddddddd1', ''], ['ddddddddddd2', ''], ['ddddddddddd4', WARN]],
      'a card carries the warning for a task whose new conversations run every tool without asking, and only then');
    const receiver = page.pageOf(list, `codex:${NOTES}`, ctx);
    eq([receiver.tasks.map((t) => t.id), receiver.asks.map((a) => [a.id, a.by.title, a.by.self])], [['ddddddddddd1'], [['ddddddddddd1', 'Supervisor', false]]],
      'the page of the conversation it sends to lists it and shows its card, naming the conversation that asked');
  }

  /* ── The window's dialog ── */
  fake.fresh(root);
  const { vscode, control } = fake.create();
  const undo = fake.install(vscode);
  try {
    const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
    control.state.config['agentTower.chat.scheduledTasks'] = true;
    const link = () => ({
      running: async () => true,
      module: async (name) => (name === 'schedules.list' ? { tasks: [item(other), item(fresh), item(temp), item(loose)].map((x) => JSON.parse(JSON.stringify(x))), on: true, newConversations: true } : {}),
      onConnect: () => ({ dispose() {} }),
      onModuleEvent: () => ({ dispose() {} }),
      dispose() {},
    });
    const dialogs = [];
    const info = vscode.window.showInformationMessage;
    vscode.window.showInformationMessage = (message, ...rest) => { const o = rest.find((x) => x && typeof x === 'object'); if (o && o.modal) dialogs.push([message, o.detail, 'info']); return info(message, ...rest); };
    const warning = vscode.window.showWarningMessage;
    vscode.window.showWarningMessage = (message, ...rest) => { const o = rest.find((x) => x && typeof x === 'object'); if (o && o.modal) dialogs.push([message, o.detail, 'warning']); return warning(message, ...rest); };
    const w = W.create({ vscode, context: { globalState: fake.memento() }, say: () => {}, trusted: () => true, folders: () => ['/w/project'],
      rows: () => [{ sourceId: 'claude-code', sessionId: SUP, title: 'Supervisor', cwd: '/w/project', label: 'Claude Code' }, { sourceId: 'codex', sessionId: NOTES, title: 'Release notes', cwd: '/w/notes', label: 'Codex' }],
      others: () => [], front: () => ({}), link, base: tmp('sched-approve-target'), now: () => NOW, machine: 'm-here', stopped: () => false, pollMs: 3600e3 });
    const view = { visible: true, badge: undefined, got: null, webview: { options: {}, html: '', cspSource: 'x', postMessage: () => true, onDidReceiveMessage: (fn) => { view.got = fn; } },
      onDidChangeVisibility: () => {}, onDidDispose: () => {} };
    await wait(30);
    control.state.webviews['agentTower.scheduledTasks'].resolveWebviewView(view);
    await wait(30);
    for (const id of ['ddddddddddd1', 'ddddddddddd2', 'ddddddddddd3', 'ddddddddddd4']) { await view.got({ type: 'act', act: 'approve', id }); await wait(30); }
    const lines = (i) => String((dialogs[i] || [])[1] || '').split('\n');
    eq([lines(0)[0], lines(0).find((l) => l.startsWith('Asked for by'))], ['Sends to: "Release notes" (Codex)', 'Asked for by: the model of "Supervisor" (Claude Code)'],
      'the dialog names the other conversation by its title and agent, and the conversation that asked');
    eq(lines(1).slice(0, 3), ['Sends to: A new conversation in /w/project each time (Claude Code)', 'Runs with: Claude Code\'s own default model, effort and permission mode',
      'Allowed without asking: No more than acceptEdits allows; a run whose new conversation would allow more pauses the task'],
    'for a new conversation each time, its folder and agent, what it runs with and what it may run unasked');
    eq(lines(2)[0], 'Sends to: A new temporary conversation in /w/notes each time (Codex)', 'and for a temporary one, that it is temporary');
    eq([dialogs.map((d) => d[2]), lines(3).slice(0, 3), lines(1).includes(WARN)], [['info', 'info', 'info', 'warning'], [WARN, '', 'Sends to: A new conversation in /w/project each time (OpenCode)'], false],
      'the approval of a task whose new conversations run every tool unasked is a warning\'s dialog that says so first, apart from the rest; the others\' say nothing of it');
    w.dispose();
  } finally { undo(); }

  /* ── The history tab ── */
  {
    const H = require(path.join(root, 'src', 'scheduled-tasks', 'history.js'));
    const m = H.pageModel({ task: temp, number: 3, rows: [], total: 0, page: 1, pages: 1, newer: 0, anchor: 0, size: 20 }, { now: NOW, name: 'Temp', number: 3, sendsTo: V.targetText(temp.target) });
    eq(/Sends to A new temporary conversation in \/w\/notes each time \(Codex\)\./.test(H.pageHtml(m)), true, 'the history tab says where a task that starts new conversations sends');
  }
};
