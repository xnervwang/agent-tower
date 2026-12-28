// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A scheduled task that starts a new temporary conversation each time, on the window's side: the form (src/scheduled-
 * tasks/form.js), the view (view.js), the words (words.js), the window (window.js) with the fake editor and a stand-in
 * of the host's scheduler on its link, enabled.json (enabled.js) and the setting's default in package.json. One case
 * for each rule:
 *   - agentTower.chat.scheduledNewConversations is on by default, and the window reads it so when it is not set;
 *   - under Each time the form offers Start a new conversation and Start a new temporary conversation, both showing
 *     the new conversation's fields;
 *   - the temporary one makes a task whose target is a new conversation marked temporary; an edit between the two is
 *     a change of the target, and a temporary task opens with its choice made;
 *   - an agent that cannot start temporary conversations (Antigravity) says so on its option and under the agent once
 *     the temporary choice is made, and such a task is not saved;
 *   - in the view such a task names its folder and agent as a temporary conversation, a run whose conversation counts
 *     down says how long it has left, and one whose conversation was deleted says so in place of Open Conversation;
 *     its history tab (history.js) says the same, and Open Conversation there or in the view of one deleted, also since
 *     the tab was drawn, says so and opens nothing;
 *   - Delete says what happens to its temporary conversations;
 *   - the window writes agentTower.temporaryConversations.deleteAfterMinutes into enabled.json for the host.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const F = require(path.join(root, 'src', 'scheduled-tasks', 'form.js'));
  const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
  const words = require(path.join(root, 'src', 'scheduled-tasks', 'words.js'));
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const LA = 'America/Los_Angeles';
  const d = (over = {}) => Object.assign({ name: 'Throwaway', target: 'new-temp', prompt: 'Look at the queue.', preset: 'weekdays', minute: '0', time: '09:03', weekday: '1', at: '', cron: '',
    minutes: '30', tz: LA, catchUp: true, whenClosed: true, folder: '/w/budget', engine: 'codex', model: '', effort: '', mode: '' }, over);

  /* ── The setting's default ── */
  {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const sections = [].concat(pkg.contributes.configuration);
    const prop = sections.map((s) => s.properties && s.properties['agentTower.chat.scheduledNewConversations']).find(Boolean);
    eq([prop && prop.default, /temporary/i.test((prop && prop.markdownDescription) || '')], [true, true],
      'agentTower.chat.scheduledNewConversations is on by default, and its description names the temporary choice');
  }

  /* ── The form ── */
  const folders = [{ path: '/w/budget', here: true }];
  const htmlOf = (task = null, newOn = true) => F.formHtml({ title: 'New Scheduled Task', editing: !!task, start: F.startOf(task, { readerZone: LA, front: '', now: NOW, folder: '/w/budget' }),
    choices: [], missing: null, zones: [], preview: null, error: '', newOn, folders });
  const on = htmlOf();
  eq(/<optgroup label="Each time"><option value="new">Start a new conversation<\/option><option value="new-temp">Start a new temporary conversation<\/option><\/optgroup>/.test(on), true,
    'under Each time the form offers both a new conversation and a new temporary conversation');
  eq([/<option value="new-temp"/.test(htmlOf(null, false)), /<option value="new"/.test(htmlOf(null, false))], [false, false], 'with the setting off it offers neither');
  const agentOpts = (on.match(/<select name="engine" id="engine">([\s\S]*?)<\/select>/) || ['', ''])[1];
  eq([/<option value="antigravity"[^>]*data-temp-why="Antigravity cannot start temporary conversations\."[^>]*>Antigravity<\/option>/.test(agentOpts),
    /<option value="(claude|codex|opencode)"[^>]*data-temp-why/.test(agentOpts)], [true, false],
  'an agent that cannot start temporary conversations says so on its option; the others carry nothing');
  const made = F.taskOf(d(), null);
  eq([made.target, F.taskOf(d({ target: 'new' }), null).target.temporary], [{ kind: 'new', engine: 'codex', cwd: '/w/budget', settings: { model: '', effort: '', permissionMode: '' }, temporary: true }, undefined],
    'the temporary choice makes a task whose new conversation is temporary; the other leaves the mark out');
  const paths = folders.map((f) => f.path);
  eq([F.draftError(d(), { folders: paths, now: NOW }), F.draftError(d({ engine: 'antigravity' }), { folders: paths, now: NOW }), F.draftError(d({ target: 'new', engine: 'antigravity' }), { folders: paths, now: NOW })],
    ['', 'Antigravity cannot start temporary conversations. Choose another agent, or Start a new conversation.', ''],
    'a temporary conversation of an agent that cannot start one is refused; the same agent for a new conversation is not');
  const kept = { id: 'aaaaaaaaaac1', revision: 2, name: 'Throwaway', tz: LA, schedule: { type: 'cron', cron: '3 9 * * 1-5' }, prompt: 'Look.', catchUp: true, whenClosed: true,
    target: { kind: 'new', engine: 'codex', cwd: '/w/budget', settings: { model: '', effort: '', permissionMode: '' }, temporary: true } };
  const edit = htmlOf(kept, false);
  eq([/data-target="new"/.test(edit), /<option value="new-temp" selected>/.test(edit), F.startOf(kept, { readerZone: LA, now: NOW }).target], [true, true, 'new-temp'],
    'a temporary task opens with its choice made, also with the setting off');
  eq([Object.keys(F.patchOf(kept, F.taskOf(d({ target: 'new', prompt: 'Look.' }), null))), F.patchOf(kept, F.taskOf(d({ prompt: 'Look.', name: 'Renamed' }), null))],
    [['target'], { name: 'Renamed' }], 'changing between the two is a change of the target; a rename alone is not');
  eq(/Each run starts a temporary conversation[^<]*deleted 25 minutes after its turn ends/.test(F.formHtml({ title: 'x', editing: false, start: F.startOf(kept, { readerZone: LA, now: NOW }),
    choices: [], missing: null, zones: [], preview: null, error: '', newOn: true, folders, tempMinutes: 25 })), true,
  'the temporary choice says its conversation is deleted the set number of minutes after its turn ends');

  /* ── Saving one of Antigravity ── */
  {
    const panels = [];
    const vscode = { ViewColumn: { Active: -1 }, window: { createWebviewPanel: (type, title) => {
      const said = [], got = [];
      const panel = { type, title, said, disposed: false, webview: { html: '', cspSource: 'x', postMessage: (m) => { said.push(m); return true; }, onDidReceiveMessage: (fn) => { got.push(fn); } },
        reveal() {}, onDidDispose() {}, dispose() { panel.disposed = true; }, send: async (m) => { for (const fn of got) fn(m); await wait(10); } };
      panels.push(panel);
      return panel;
    } } };
    const calls = [];
    const client = { create: async (t) => { calls.push(t); return { id: 'aaaaaaaaaac2' }; }, update: async () => ({ revision: 2 }) };
    const forms = F.createForms({ vscode, client, choices: () => [], readerZone: () => LA, now: () => NOW, newOn: () => true, folders: () => folders });
    forms.open(null);
    const tab = panels[0];
    await tab.send({ type: 'save', draft: d({ engine: 'antigravity' }) });
    eq([calls.length, tab.said[tab.said.length - 1], tab.disposed], [0, { type: 'error', text: 'Antigravity cannot start temporary conversations. Choose another agent, or Start a new conversation.', fault: true }, false],
      'a temporary task of Antigravity is not saved, and the form says why');
    await tab.send({ type: 'save', draft: d({ engine: 'claude' }) });
    eq([calls.length, calls[0] && calls[0].target.temporary, tab.disposed], [1, true, true], 'one of Claude Code is saved, temporary');
    forms.dispose();
  }

  /* ── The page ── */
  {
    const script = F.formShell('<form id="form"></form>', 'n0nce', 'x').match(/<script nonce="n0nce">([\s\S]*?)<\/script>/)[1];
    const on2 = {}, sent = [];
    const options = [{ value: 'claude-code\nc1', dataset: {} }, { value: 'new', dataset: {} }, { value: 'new-temp', dataset: {} }];
    const target = { name: 'target', type: 'select-one', value: options[0].value, options, selectedIndex: 0, addEventListener: (k, fn) => { on2[`t:${k}`] = fn; } };
    const engOpts = [{ value: 'codex', dataset: {} }, { value: 'antigravity', dataset: { tempWhy: 'Antigravity cannot start temporary conversations.', closedWhy: 'Antigravity cannot start a conversation while no VS Code window is open.' } }];
    const engine = { name: 'engine', type: 'select-one', value: 'codex', options: engOpts, selectedIndex: 0, addEventListener: (k, fn) => { on2[`e:${k}`] = fn; } };
    const closed = { name: 'whenClosed', type: 'checkbox', value: 'on', checked: true, disabled: false };
    const elements = [target, engine, closed, { name: 'preset', type: 'select-one', value: 'daily' }];
    Object.assign(elements, { target, engine, whenClosed: closed, preset: elements[3] });
    const form = { elements, dataset: {}, addEventListener: (k, fn) => { on2[`f:${k}`] = fn; } };
    const nodes = { form, save: {}, cancel: { addEventListener() {} }, reopen: { addEventListener() {} }, preview: {}, error: {}, 'closed-why': { textContent: '', hidden: true },
      'temp-why': { textContent: '', hidden: true }, models: { innerHTML: '' }, efforts: { innerHTML: '' }, modes: { innerHTML: '' } };
    new Function('acquireVsCodeApi', 'document', 'window', 'Intl', script)(() => ({ postMessage: (m) => sent.push(m) }), { getElementById: (id) => nodes[id] }, { addEventListener: (k, fn) => { on2[`w:${k}`] = fn; } },
      { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: LA }) }) });
    target.selectedIndex = 2; target.value = 'new-temp';
    on2['t:change']();
    on2['f:change']();
    eq([form.dataset.target, form.dataset.temp, sent.filter((m) => m.type === 'choices'), nodes['temp-why'].hidden], ['new', 'true', [{ type: 'choices', engine: 'codex' }], true],
      'choosing Start a new temporary conversation shows the new conversation\'s fields and asks for its agent\'s choices');
    engine.selectedIndex = 1; engine.value = 'antigravity';
    on2['e:change']();
    eq([nodes['temp-why'].hidden, nodes['temp-why'].textContent], [false, 'Antigravity cannot start temporary conversations.'], 'an agent that cannot start one says so under the agent');
    target.selectedIndex = 1; target.value = 'new';
    on2['t:change']();
    on2['f:change']();
    eq([form.dataset.temp, nodes['temp-why'].hidden], ['false', true], 'for a new conversation that is not temporary, it says nothing of it');
  }

  /* ── The view ── */
  const tempItem = (runs) => ({ task: { id: 'aaaaaaaaaac3', revision: 1, name: 'Throwaway', machine: 'm-here', tz: LA, schedule: { type: 'cron', cron: '3 9 * * 1-5' },
    target: { kind: 'new', engine: 'codex', cwd: '/w/budget', settings: {}, temporary: true }, approval: { state: 'approved', revision: 1 }, whenClosed: true },
  state: { status: 'active' }, readOnly: null, next: [], unseen: 0, lastRuns: runs });
  {
    const ctx = { now: NOW, folders: ['/w/budget'], machine: 'm-here', trusted: true, background: true, host: { state: 'ok' }, open: new Set(['aaaaaaaaaac3']) };
    const runs = [
      { runId: 'aaaaaaaaaac3-3', slot: 3, outcome: 'done', dispatchedAt: NOW - 60e3, endedAt: NOW - 30e3, conversationKey: 'codex:thread-3', summary: 'Queue is empty.', seen: true,
        temporary: { state: 'counting', deleteAt: NOW + 7.5 * 60e3 } },
      { runId: 'aaaaaaaaaac3-2', slot: 2, outcome: 'done', dispatchedAt: NOW - 90e5, endedAt: NOW - 80e5, conversationKey: 'codex:thread-2', summary: 'Two items.', seen: true,
        temporary: { state: 'deleted', deleteAt: NOW - 70e5 } },
      { runId: 'aaaaaaaaaac3-1', slot: 1, outcome: 'done', dispatchedAt: NOW - 99e5, endedAt: NOW - 98e5, conversationKey: 'codex:thread-1', seen: true, temporary: { state: 'kept', deleteAt: 0 } },
    ];
    const m = V.model({ tasks: [tempItem(runs)], machine: 'm-here', newConversations: true }, ctx);
    const r = m.groups[0].rows[0];
    eq(r.target.title, 'New temporary conversation in budget — Codex', 'such a task names its folder and agent as a temporary conversation');
    eq(r.runs.map((x) => [x.conversation && x.conversation.sessionId, x.temporary]), [['thread-3', 'Temporary conversation: deleted in 8 minutes'],
      [undefined, 'The temporary conversation was deleted'], ['thread-1', '']],
    'a run whose conversation counts down says how long it has left; one deleted has no conversation to open and says so; one kept says nothing');
    const html = V.body(m);
    eq([/data-run="aaaaaaaaaac3-3"[^>]*>Open Conversation<\/a>/.test(html), /data-run="aaaaaaaaaac3-2"/.test(html), /<span class="temp">Temporary conversation: deleted in 8 minutes<\/span>/.test(html),
      /<span class="temp gone">The temporary conversation was deleted<\/span>/.test(html), /Two items\./.test(html)], [true, false, true, true, true],
    'on the page the counting one keeps Open Conversation beside its countdown; the deleted one keeps its summary, with the words in place of the button');
    eq(words.tempRunText({ state: 'counting', deleteAt: NOW + 10 }, NOW), 'Temporary conversation: deleted in 1 minute', 'less than a minute left reads as one minute');
    /* The task's history tab draws its runs as the arrow does (history.js, view.js runOf and runHtml). */
    const Hist = require(path.join(root, 'src', 'scheduled-tasks', 'history.js'));
    const hm = Hist.pageModel({ task: tempItem([]).task, running: false, rows: runs, total: 3, anchor: 3, newer: 0, page: 1, pages: 1 }, { now: NOW, name: 'Throwaway' });
    const hh = Hist.pageHtml(hm);
    eq([hm.rows.map((x) => [x.gone, !!x.conversation]), /data-run="aaaaaaaaaac3-3"[^>]*>Open Conversation<\/a>/.test(hh), /data-run="aaaaaaaaaac3-2"/.test(hh),
      /<span class="temp">Temporary conversation: deleted in 8 minutes<\/span>/.test(hh), /<span class="temp gone">The temporary conversation was deleted<\/span>/.test(hh)],
    [[[false, true], [true, false], [false, true]], true, false, true, true],
    'the history tab says the same of each run: the counting one with Open Conversation and its countdown, the deleted one with the words in place of the button');
  }

  /* ── The window ── */
  {
    const fake = require(path.join(root, 'test', 'fake-vscode.js'));
    fake.fresh(root);
    const { vscode, control } = fake.create();
    const shown = [];
    vscode.window.createWebviewPanel = (type, title) => { const p = { type, title, webview: { html: '', cspSource: 'x', postMessage() {}, onDidReceiveMessage(fn) { p.got = fn; } }, reveal() {}, onDidDispose() {}, dispose() {} }; shown.push(p); return p; };
    const warned = [];
    const warn = vscode.window.showWarningMessage;
    vscode.window.showWarningMessage = (msg, opts, ...rest) => { warned.push({ msg, detail: (opts && opts.detail) || '' }); return warn(msg, opts, ...rest); };
    const undo = fake.install(vscode);
    const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
    const enabled = require(path.join(root, 'src', 'scheduled-tasks', 'enabled.js'));
    control.state.config['agentTower.chat.scheduledTasks'] = true;
    delete control.state.config['agentTower.chat.scheduledNewConversations'];
    control.state.config['agentTower.temporaryConversations.deleteAfterMinutes'] = 25;
    const base = tmp('sched-temp-window');
    const asked = [];
    const list = { tasks: [tempItem([])], on: true, newConversations: true, machine: 'm-here' };
    const histRuns = [
      { runId: 'aaaaaaaaaac3-9', slot: 9, outcome: 'done', dispatchedAt: NOW - 60e3, endedAt: NOW - 30e3, conversationKey: 'codex:thread-9', summary: '', seen: true, temporary: { state: 'counting', deleteAt: NOW + 60e4 } },
      { runId: 'aaaaaaaaaac3-8', slot: 8, outcome: 'done', dispatchedAt: NOW - 90e5, endedAt: NOW - 80e5, conversationKey: 'codex:thread-8', summary: '', seen: true, temporary: { state: 'deleted', deleteAt: 0 } },
    ];
    const answers = { 'schedules.list': () => list, 'schedules.history': () => ({ task: tempItem([]).task, running: false, rows: histRuns, total: 2, anchor: 2, newer: 0, page: 1, pages: 1 }) };
    const link = () => ({ running: async () => true, module: async (name, args) => { asked.push([name.replace(/^schedules\./, ''), args]); return answers[name] ? JSON.parse(JSON.stringify(answers[name]())) : { ok: true }; },
      onConnect: () => ({ dispose() {} }), onModuleEvent: () => ({ dispose() {} }), dispose() {} });
    const w = W.create({ vscode, context: { globalState: fake.memento() }, say: () => {}, trusted: () => true, folders: () => ['/w/budget'], rows: () => [], others: () => [],
      front: () => ({}), link, base, now: () => NOW, machine: 'm-here', stopped: () => false, pollMs: 3600e3, autostart: null, trustedFolders: () => [] });
    await wait(40);
    await w.refresh();
    const e = enabled.read(base) || {};
    eq([e.newConversations, e.deleteAfterMinutes], [true, 25], 'with the setting not set, the window writes it on for the host, with the minutes a temporary conversation is kept');
    await w.newTask();
    const html = (shown[shown.length - 1] || { webview: { html: '' } }).webview.html;
    eq([/<option value="new-temp">Start a new temporary conversation<\/option>/.test(html), /deleted 25 minutes after its turn ends/.test(html)], [true, true],
      'its form offers the temporary choice, with the minutes the setting gives');
    for (const p of shown) p.dispose();
    /* Open Conversation in its history tab opens the one a run started, unless it was deleted: a notice says so. */
    await w.act({ type: 'act', act: 'history', id: 'aaaaaaaaaac3' });
    await wait(40);
    const tab = shown[shown.length - 1];
    const opened = () => control.state.commands.filter((c) => c[0] === 'agentTower.openConversation').map((c) => c[1] && c[1].sessionId);
    tab.got({ type: 'openRun', runId: 'aaaaaaaaaac3-8' });
    await wait(40);
    const told = control.state.said.some((x) => /The temporary conversation this run started was deleted/.test(String(x.message)));
    tab.got({ type: 'openRun', runId: 'aaaaaaaaaac3-9' });
    await wait(40);
    eq([told, opened()], [true, ['thread-9']], 'in the history tab, Open Conversation of a deleted temporary conversation says it was deleted and opens nothing; one counting down opens');
    /* Deleted since the tab was drawn: the view's latest list says so, in the view and in the tab. */
    list.tasks[0].lastRuns = [Object.assign({}, histRuns[0], { temporary: { state: 'deleted', deleteAt: 0 } })];
    await w.refresh();
    const before = control.state.said.length;
    tab.got({ type: 'openRun', runId: 'aaaaaaaaaac3-9' });
    await wait(40);
    await w.act({ type: 'openRun', id: 'aaaaaaaaaac3', runId: 'aaaaaaaaaac3-9' });
    eq([control.state.said.slice(before).filter((x) => /The temporary conversation this run started was deleted/.test(String(x.message))).length, opened()], [2, ['thread-9']],
      'one deleted since the tab was drawn, as the latest list says, is not opened from the tab or from the view; each says it was deleted');
    list.tasks[0].lastRuns = [];
    control.answer('Delete the scheduled task', 'Delete');
    await w.act({ type: 'act', act: 'remove', id: 'aaaaaaaaaac3' });
    const del = warned.find((x) => /Delete the scheduled task/.test(x.msg));
    eq([/^It stops running\. Its temporary conversations are deleted now, except one still in its turn, which is deleted when that turn ends\./.test((del && del.detail) || ''),
      /archived/.test((del && del.detail) || ''), asked.some((a) => a[0] === 'delete')], [true, false, true],
    'Delete says the temporary conversations go, at once or once a turn ends, and none is archived; then deletes');
    control.state.config['agentTower.temporaryConversations.deleteAfterMinutes'] = 3;
    control.changeConfig(['agentTower.temporaryConversations.deleteAfterMinutes']);
    await wait(20);
    eq((enabled.read(base) || {}).deleteAfterMinutes, 3, 'a change of the minutes is written for the host');
    w.dispose();
    undo();
  }
};
