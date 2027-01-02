// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A scheduled task that starts a new conversation each time, on the window's side: the form (src/scheduled-tasks/
 * form.js), the view (view.js), the window (window.js) with the fake editor and a stand-in of the host's scheduler on
 * its link, enabled.json (enabled.js) and the trusted folders (src/agent-host/trust.js trustedFolders). One case for
 * each rule:
 *   - the form offers Start a new conversation only while agentTower.chat.scheduledNewConversations is on, with the
 *     folders of this window first and then the trusted ones, the agents the background host runs, and the model,
 *     effort and mode the agent offers, the modes that run every tool unasked saying so;
 *   - the task it makes names the folder, agent and run settings; a folder or an agent not offered is refused;
 *     an edit is a change of the target only when the agent, folder or settings change;
 *   - a task the host says would run every tool unasked is saved only once the user confirms it, then with the
 *     confirmation; declined, nothing is saved;
 *   - on the page, choosing Start a new conversation shows its fields and asks for the agent's choices, which fill the
 *     suggestions;
 *   - in the view such a task names its folder and agent, is run and changed as any while those tasks run, and each
 *     run that started a conversation opens it;
 *   - the window writes the setting to enabled.json, counts such a task as wanting the system's entry only while those
 *     tasks run, opens a run's conversation, says on Delete that its conversations are archived, and asks before it
 *     resumes one paused because its new conversation ran with more unasked.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const F = require(path.join(root, 'src', 'scheduled-tasks', 'form.js'));
  const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
  const { trustedFolders, writeTrust } = require(path.join(root, 'src', 'agent-host', 'trust.js'));
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const LA = 'America/Los_Angeles';
  const d = (over = {}) => Object.assign({ name: 'Fresh start', target: 'new', prompt: 'Look at the queue.', preset: 'weekdays', minute: '0', time: '09:03', weekday: '1', at: '', cron: '',
    minutes: '30', tz: LA, catchUp: true, whenClosed: true, folder: '/w/budget', engine: 'codex', model: 'gpt-x', effort: 'high', mode: 'ask' }, over);

  /* ── The trusted folders ── */
  {
    const base = tmp('sched-new-trust');
    const a = tmp('sched-new-trust-a'), b = tmp('sched-new-trust-b'), c = tmp('sched-new-trust-c');
    writeTrust({ base, folder: a, trusted: true, writer: { machine: 'm-here' } });
    writeTrust({ base, folder: b, trusted: false, writer: { machine: 'm-here' } });
    writeTrust({ base, folder: c, trusted: true, writer: { machine: 'm-there' } });
    eq(trustedFolders({ base, machine: 'm-here' }), [fs.realpathSync(a)], 'the folders this machine\'s windows recorded as trusted, and no other');
  }

  /* ── The form's fields ── */
  eq(F.newAgents(), [{ engine: 'claude', label: 'Claude Code' }, { engine: 'codex', label: 'Codex' }, { engine: 'antigravity', label: 'Antigravity' },
    { engine: 'opencode', label: 'OpenCode' }],
    'a new conversation can be of each agent the background host runs whose settings are declared');
  const folders = [{ path: '/w/budget', here: true }, { path: '/w/notes', here: false }];
  const htmlOf = (newOn, task = null) => F.formHtml({ title: 'New Scheduled Task', editing: !!task, start: F.startOf(task, { readerZone: LA, front: '', now: NOW, folder: '/w/budget' }),
    choices: [], missing: null, zones: [], preview: null, error: '', newOn, folders });
  eq([/<option value="new"/.test(htmlOf(false)), /id="folder"/.test(htmlOf(false))], [false, false], 'with the setting off the form offers no new conversation');
  const on = htmlOf(true);
  eq([/<optgroup label="Each time"><option value="new">Start a new conversation<\/option><option value="new-temp">Start a new temporary conversation<\/option><\/optgroup>/.test(on), /<option value="\/w\/budget" selected>budget \(this window\) — \/w\/budget<\/option>/.test(on),
    /<option value="\/w\/notes">notes — \/w\/notes<\/option>/.test(on), /<select name="engine" id="engine"><option value="claude" selected>Claude Code<\/option><option value="codex">Codex<\/option><option value="antigravity" data-closed-why="[^"]+">Antigravity<\/option><option value="opencode">OpenCode<\/option><\/select>/.test(on),
    /<input id="mode" name="mode" type="text" list="modes" value="" placeholder="The agent's default"/.test(on)],
  [true, true, true, true, true], 'with it on, it does: this window\'s folder first and chosen, then the trusted ones, the agents, and blank run settings for the agent\'s defaults');
  const kept = { id: 'aaaaaaaaaab1', revision: 3, name: 'Fresh start', tz: LA, schedule: { type: 'cron', cron: '3 9 * * 1-5' }, prompt: 'Look.', catchUp: true, whenClosed: true,
    target: { kind: 'new', engine: 'codex', cwd: '/w/notes', settings: { model: 'gpt-x', effort: 'high', permissionMode: 'ask' } } };
  const edit = htmlOf(false, kept);
  eq([/data-target="new"/.test(edit), /<option value="new" selected>/.test(edit), /<option value="\/w\/notes" selected>/.test(edit), /<option value="codex" selected>Codex/.test(edit),
    /name="model" type="text" list="models" value="gpt-x"/.test(edit), /name="mode" type="text" list="modes" value="ask"/.test(edit)], [true, true, true, true, true, true],
  'editing such a task, the form shows its folder, agent and settings, also with the setting off');
  const made = F.taskOf(d(), null);
  eq([made.target, made.whenClosed], [{ kind: 'new', engine: 'codex', cwd: '/w/budget', settings: { model: 'gpt-x', effort: 'high', permissionMode: 'ask' } }, true],
    'the task names the folder, the agent and the run settings, and runs while VS Code is closed where the host can start that agent then');
  const paths = folders.map((f) => f.path);
  eq([F.draftError(d(), { folders: paths, now: NOW }), F.draftError(d({ folder: '/w/elsewhere' }), { folders: paths, now: NOW }), F.draftError(d({ engine: 'gemini' }), { folders: paths, now: NOW })],
    ['', 'Choose the folder the new conversation works in.', 'Choose the agent of the new conversation.'], 'a folder or an agent the form does not offer is refused');
  eq([F.patchOf(kept, F.taskOf(d({ folder: '/w/notes', prompt: 'Look.', name: 'Renamed' }), null)), Object.keys(F.patchOf(kept, F.taskOf(d({ folder: '/w/notes', prompt: 'Look.', effort: 'low' }), null)))],
    [{ name: 'Renamed' }, ['target']], 'an edit changes the target only when the agent, folder or run settings change');
  eq(F.choicesHtml({ models: [{ id: 'gpt-x', name: 'GPT X' }], efforts: [{ value: 'high', name: 'high' }], modes: [{ value: 'ask', name: 'Ask', unasked: false }, { value: 'full-access', name: 'Full access', unasked: true }] }),
    { models: '<option value="gpt-x" label="GPT X"></option>', efforts: '<option value="high" label="high"></option>',
      modes: '<option value="ask" label="Ask"></option><option value="full-access" label="Full access (runs every tool without asking)"></option>' },
    'the agent\'s models, efforts and modes are the inputs\' suggestions, a mode that runs every tool unasked saying so');

  /* ── Saving, and the confirmation ── */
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
    const answers = [{ refused: 'unasked-unconfirmed: its new conversations would run every tool without asking' }, { id: 'aaaaaaaaaab2' }];
    const client = { create: async (t) => { calls.push(JSON.parse(JSON.stringify(t))); return answers.shift(); }, update: async () => ({ revision: 2 }) };
    const asked = [];
    let yes = true;
    const forms = F.createForms({ vscode, client, choices: () => [], readerZone: () => LA, now: () => NOW, newOn: () => true, folders: () => folders,
      newChoices: async (engine) => { asked.push(engine); return { models: [{ id: 'gpt-x', name: 'GPT X' }], efforts: [], modes: [] }; },
      confirmUnasked: async (t, editing) => { asked.push(`confirm:${t.name}`, `editing:${editing}`); return yes; } });
    forms.open(null);
    const tab = panels[0];
    await tab.send({ type: 'choices', engine: 'codex' });
    eq([asked, tab.said[tab.said.length - 1]], [['codex'], { type: 'choices', models: '<option value="gpt-x" label="GPT X"></option>', efforts: '', modes: '' }],
      'the page\'s request for an agent\'s choices is answered with what the host offers');
    await tab.send({ type: 'save', draft: d({ mode: 'full-access' }) });
    eq([calls.length, calls[0].permission, calls[1] && calls[1].permission, asked.includes('confirm:Fresh start'), tab.disposed],
      [2, undefined, { recorded: '', unasked: true }, true, true], 'one the host says would run every tool unasked is saved once the user confirms it, then with the confirmation');
    eq(asked.includes('editing:false'), true, 'the confirmation is told that the form makes a new task');
    forms.dispose();
    const tabs2 = panels.length;
    answers.push({ refused: 'unasked-unconfirmed: its new conversations would run every tool without asking' });
    yes = false;
    const forms2 = F.createForms({ vscode, client, choices: () => [], readerZone: () => LA, now: () => NOW, newOn: () => true, folders: () => folders, confirmUnasked: async () => yes });
    forms2.open(null);
    const tab2 = panels[tabs2];
    calls.length = 0;
    await tab2.send({ type: 'save', draft: d({ mode: 'full-access' }) });
    eq([calls.length, tab2.said[tab2.said.length - 1], tab2.disposed],
      [1, { type: 'error', text: 'Not saved: the new conversations would run every tool without asking, which you did not confirm.' }, false], 'declined, nothing is saved');
    forms2.dispose();
  }

  /* ── The confirmation's button, as the form's own: Create for a new task, Save for a change ── */
  {
    const { unaskedAsk } = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
    const prompt = { name: 'Fresh start', kind: 'prompt' };
    const command = { name: 'Nightly', kind: 'command', target: { kind: 'conversation' } };
    const commandNew = { name: 'Nightly', kind: 'command', target: { kind: 'new' } };
    eq([prompt, command, commandNew].flatMap((t) => [unaskedAsk(t, false).button, unaskedAsk(t, true).button]),
      ['Create Anyway', 'Save Anyway', 'Create Anyway', 'Save Anyway', 'Create Anyway', 'Save Anyway'],
      'every kind of task asks Create Anyway while the form makes it and Save Anyway while the form changes it');
    eq([unaskedAsk(prompt, false).message, unaskedAsk(command, true).message, unaskedAsk(commandNew, false).message],
      ['"Fresh start" runs its conversations without asking', '"Nightly" wakes a conversation that runs without asking', '"Nightly" wakes new conversations that run without asking'],
      'the title still says what the task would let run unasked');
  }

  /* ── The agents agentTower.sessions.newConversationAgents offers ── */
  {
    const ids = (list) => list.map((a) => a.engine);
    const allOff = { claude: false, codex: false, antigravity: false, opencode: false };
    eq([ids(F.newAgents({ value: {} })), ids(F.newAgents({ value: { codex: false, antigravity: false } })), ids(F.newAgents({ value: { codex: false, antigravity: false }, keep: 'codex' })),
      ids(F.newAgents({ value: allOff, fallback: 'opencode' })), ids(F.newAgents({ value: allOff, keep: 'codex', fallback: 'opencode' })), ids(F.newAgents({ value: allOff, fallback: 'zeta' }))],
    [['claude', 'codex', 'antigravity', 'opencode'], ['claude', 'opencode'], ['claude', 'codex', 'opencode'], ['opencode'], ['codex', 'opencode'], ['claude']],
    'a new conversation is offered in the agents the setting leaves on, and in the agent of the task being changed; with all of them off, in the New bar\'s agent');
    const panels = [];
    const vscode = { ViewColumn: { Active: -1 }, window: { createWebviewPanel: (type, title) => {
      const said = [], got = [];
      const panel = { type, title, said, disposed: false, webview: { html: '', cspSource: 'x', postMessage: (m) => { said.push(m); return true; }, onDidReceiveMessage: (fn) => { got.push(fn); } },
        reveal() {}, onDidDispose() {}, dispose() { panel.disposed = true; }, send: async (m) => { for (const fn of got) fn(m); await wait(10); } };
      panels.push(panel);
      return panel;
    } } };
    const made = [], changed = [], asked = [];
    const client = { create: async (t) => { made.push(t); return { id: 'aaaaaaaaaab5' }; }, update: async (id, rev, patch) => { changed.push([id, patch]); return { revision: 4 }; } };
    let value = { codex: false };
    const forms = F.createForms({ vscode, client, choices: () => [], readerZone: () => LA, now: () => NOW, newOn: () => true, folders: () => folders,
      newChoices: async (engine) => { asked.push(engine); return {}; }, newAgentsValue: () => value, newBarAgent: () => 'opencode' });
    const optionsOf = (html) => [...html.matchAll(/<option value="([a-z]+)"[^>]*>(?:Claude Code|Codex|Antigravity|OpenCode)<\/option>/g)].map((m) => m[1]);
    forms.open(null);
    const fresh = panels[panels.length - 1];
    eq([optionsOf(fresh.webview.html), /<option value="claude" selected>Claude Code<\/option>/.test(fresh.webview.html)], [['claude', 'antigravity', 'opencode'], true],
      'a new task\'s form offers the agents the setting leaves on, the first of them chosen');
    await fresh.send({ type: 'choices', engine: 'codex' });
    await fresh.send({ type: 'save', draft: d({ engine: 'codex' }) });
    eq([asked, made.length, fresh.said[fresh.said.length - 1]], [[], 0, { type: 'error', text: 'Choose the agent of the new conversation.', fault: true }],
      'an agent turned off gets no choices asked for and cannot be saved');
    forms.dispose();
    const kept = { id: 'aaaaaaaaaab6', revision: 3, name: 'Fresh start', tz: LA, schedule: { type: 'cron', cron: '3 9 * * 1-5' }, prompt: 'Look.', catchUp: true, whenClosed: true,
      target: { kind: 'new', engine: 'codex', cwd: '/w/budget', settings: { model: 'gpt-x', effort: 'high', permissionMode: 'ask' } } };
    forms.open({ task: kept });
    const edit = panels[panels.length - 1];
    eq([optionsOf(edit.webview.html), /<option value="codex" selected>Codex<\/option>/.test(edit.webview.html)], [['claude', 'codex', 'antigravity', 'opencode'], true],
      'changing a task whose agent is turned off, the form still lists that agent, chosen');
    await edit.send({ type: 'save', draft: d({ name: 'Renamed', prompt: 'Look.' }) });
    eq([changed, edit.disposed], [[['aaaaaaaaaab6', { name: 'Renamed' }]], true], 'and saves the task with it');
    forms.dispose();
    value = { claude: false, codex: false, antigravity: false, opencode: false };
    forms.open(null);
    eq(optionsOf(panels[panels.length - 1].webview.html), ['opencode'], 'with every agent off, the form offers the New bar\'s agent');
    forms.dispose();
  }

  /* ── An agent whose program is not installed here is not offered, whatever the setting says ── */
  {
    const ids = (list) => list.map((a) => a.engine);
    const allOff = { claude: false, codex: false, antigravity: false, opencode: false };
    const every = ['claude', 'codex', 'antigravity', 'opencode'];
    eq([ids(F.newAgents({ value: {}, missing: ['codex', 'antigravity'] })), ids(F.newAgents({ value: {}, missing: ['codex', 'antigravity'], keep: 'codex' })),
      ids(F.newAgents({ value: { codex: false }, missing: ['claude', 'antigravity', 'opencode'], fallback: 'codex' })),
      ids(F.newAgents({ value: { claude: false }, missing: ['codex', 'antigravity', 'opencode'], fallback: 'claude' })),
      ids(F.newAgents({ value: {}, missing: every, fallback: 'antigravity' })), ids(F.newAgents({ value: allOff, missing: ['claude'], fallback: 'zeta' }))],
    [['claude', 'opencode'], ['claude', 'codex', 'opencode'], ['codex'], ['claude'], ['antigravity'], ['codex']],
    'an agent not installed is left out though the setting leaves it on, but a task being changed keeps its own; with none left, the New bar\'s agent, else the first installed');
    const panels = [];
    const vscode = { ViewColumn: { Active: -1 }, window: { createWebviewPanel: (type, title) => {
      const said = [], got = [];
      const panel = { type, title, said, disposed: false, webview: { html: '', cspSource: 'x', postMessage: (m) => { said.push(m); return true; }, onDidReceiveMessage: (fn) => { got.push(fn); } },
        reveal() {}, onDidDispose() {}, dispose() { panel.disposed = true; }, send: async (m) => { for (const fn of got) fn(m); await wait(10); } };
      panels.push(panel);
      return panel;
    } } };
    const made = [], asked = [];
    const client = { create: async (t) => { made.push(t); return { id: 'aaaaaaaaaab7' }; }, update: async () => ({ revision: 4 }) };
    let missing = ['antigravity'];
    const forms = F.createForms({ vscode, client, choices: () => [], readerZone: () => LA, now: () => NOW, newOn: () => true, folders: () => folders,
      newChoices: async (engine) => { asked.push(engine); return {}; }, newAgentsValue: () => ({}), newBarAgent: () => 'claude', missingAgents: () => missing });
    const optionsOf = (html) => [...html.matchAll(/<option value="([a-z]+)"[^>]*>(?:Claude Code|Codex|Antigravity|OpenCode)<\/option>/g)].map((m) => m[1]);
    forms.open(null);
    const fresh = panels[panels.length - 1];
    await fresh.send({ type: 'save', draft: d({ engine: 'antigravity' }) });
    eq([optionsOf(fresh.webview.html), made.length, fresh.said[fresh.said.length - 1]], [['claude', 'codex', 'opencode'], 0, { type: 'error', text: 'Choose the agent of the new conversation.', fault: true }],
      'a new task\'s form leaves out an agent not installed, and a task of it cannot be saved');
    forms.dispose();
    const old = { id: 'aaaaaaaaaab8', revision: 2, name: 'Old start', tz: LA, schedule: { type: 'cron', cron: '3 9 * * 1-5' }, prompt: 'Look.', catchUp: true, whenClosed: false,
      target: { kind: 'new', engine: 'antigravity', cwd: '/w/budget', settings: {} } };
    forms.open({ task: old });
    const edit = panels[panels.length - 1];
    eq([optionsOf(edit.webview.html), /<option value="antigravity" selected[^>]*>Antigravity<\/option>/.test(edit.webview.html)], [every, true],
      'changing a task whose agent is not installed, the form still lists that agent, chosen');
    forms.dispose();
    missing = every;
    forms.open(null);
    eq(optionsOf(panels[panels.length - 1].webview.html), ['claude'], 'with no agent installed, the form offers the New bar\'s agent');
    forms.dispose();
  }

  /* ── The page ── */
  {
    const script = F.formShell('<form id="form"></form>', 'n0nce', 'x').match(/<script nonce="n0nce">([\s\S]*?)<\/script>/)[1];
    const on = {}, sent = [];
    const options = [{ value: 'claude-code\nc1', dataset: {} }, { value: 'new', dataset: {} }];
    const target = { name: 'target', type: 'select-one', value: options[0].value, options, selectedIndex: 0, addEventListener: (k, fn) => { on[`t:${k}`] = fn; } };
    const engine = { name: 'engine', type: 'select-one', value: 'codex', options: [{ value: 'codex', dataset: {} }], selectedIndex: 0, addEventListener: (k, fn) => { on[`e:${k}`] = fn; } };
    const closed = { name: 'whenClosed', type: 'checkbox', value: 'on', checked: true, disabled: false };
    const elements = [target, engine, closed, { name: 'preset', type: 'select-one', value: 'daily' }];
    Object.assign(elements, { target, engine, whenClosed: closed, preset: elements[3] });
    const form = { elements, dataset: {}, addEventListener: (k, fn) => { on[`f:${k}`] = fn; } };
    const nodes = { form, save: {}, cancel: { addEventListener() {} }, reopen: { addEventListener() {} }, preview: {}, error: {}, 'closed-why': { textContent: '', hidden: true },
      models: { innerHTML: '' }, efforts: { innerHTML: '' }, modes: { innerHTML: '' } };
    new Function('acquireVsCodeApi', 'document', 'window', 'Intl', script)(() => ({ postMessage: (m) => sent.push(m) }), { getElementById: (id) => nodes[id] }, { addEventListener: (k, fn) => { on[`w:${k}`] = fn; } },
      { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: LA }) }) });
    eq(sent.filter((m) => m.type === 'choices').length, 0, 'with a conversation chosen the page asks for no agent\'s choices');
    target.selectedIndex = 1; target.value = 'new';
    on['t:change']();
    on['f:change']();
    eq([form.dataset.target, sent.filter((m) => m.type === 'choices')], ['new', [{ type: 'choices', engine: 'codex' }]], 'choosing Start a new conversation shows its fields and asks for its agent\'s choices');
    on['w:message']({ data: { type: 'choices', models: '<option value="gpt-x"></option>', efforts: '', modes: '<option value="ask"></option>' } });
    eq([nodes.models.innerHTML, nodes.modes.innerHTML], ['<option value="gpt-x"></option>', '<option value="ask"></option>'], 'and its answer fills the suggestions');
  }

  /* ── The view ── */
  const newItem = (over = {}) => ({ task: Object.assign({ id: 'aaaaaaaaaab3', revision: 1, name: 'Fresh start', machine: 'm-here', tz: LA, schedule: { type: 'cron', cron: '3 9 * * 1-5' },
    target: { kind: 'new', engine: 'codex', cwd: '/w/budget', settings: {} }, approval: { state: 'approved', revision: 1 }, whenClosed: true }, over),
  state: { status: 'active' }, readOnly: null, next: [], unseen: 0,
  lastRuns: [{ runId: 'aaaaaaaaaab3-2', slot: 2, outcome: 'done', dispatchedAt: NOW - 1000, endedAt: NOW, conversationKey: 'codex:thread-2', seen: true },
    { runId: 'aaaaaaaaaab3-1', slot: 1, outcome: 'skipped', reason: 'previous-running: the conversation its latest run started (codex:thread-0) still runs', dispatchedAt: NOW - 5000, seen: true }] });
  {
    const ctx = { now: NOW, folders: ['/w/budget'], machine: 'm-here', trusted: true, background: true, host: { state: 'ok' }, open: new Set(['aaaaaaaaaab3']) };
    const m = V.model({ tasks: [newItem()], machine: 'm-here', newConversations: true }, ctx);
    const r = m.groups[0].rows[0];
    eq([r.target.title, r.readOnly, r.can.run, r.can.edit, r.can.pause], ['New conversation in budget — Codex', '', true, true, true], 'while those tasks run, such a task names its folder and agent and is run and changed as any');
    eq([r.runs[0].conversation, r.runs[1].conversation, r.runs[1].why], [{ sourceId: 'codex', sessionId: 'thread-2' }, null, 'the conversation its last run started was still running (the conversation its latest run started (codex:thread-0) still runs)'],
      'a run that started a conversation names it; one skipped because the last one still ran says so');
    eq(/<a href="#" class="open-run" data-run="aaaaaaaaaab3-2" data-id="aaaaaaaaaab3"[^>]*>Open Conversation<\/a>/.test(V.body(m)), true, 'and its row has Open Conversation');
    const off = V.model({ tasks: [newItem()], machine: 'm-here' }, ctx).groups[0].rows[0];
    eq([off.readOnly, off.can.run, off.can.remove], ['It starts a new conversation each time, which runs only while agentTower.chat.scheduledNewConversations is on', false, true],
      'while they do not, it is shown only, and can be deleted');
  }

  /* ── The window ── */
  {
    const fake = require(path.join(root, 'test', 'fake-vscode.js'));
    fake.fresh(root);
    const { vscode, control } = fake.create();
    vscode.window.createWebviewPanel = (type, title) => ({ type, title, webview: { html: '', cspSource: 'x', postMessage() {}, onDidReceiveMessage() {} }, reveal() {}, onDidDispose() {}, dispose() {} });
    const warned = [];
    const warn = vscode.window.showWarningMessage;
    vscode.window.showWarningMessage = (msg, opts, ...rest) => { warned.push({ msg, detail: (opts && opts.detail) || '' }); return warn(msg, opts, ...rest); };
    const undo = fake.install(vscode);
    const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
    const enabled = require(path.join(root, 'src', 'scheduled-tasks', 'enabled.js'));
    control.state.config['agentTower.chat.scheduledTasks'] = true;
    control.state.config['agentTower.chat.scheduledNewConversations'] = true;
    const base = tmp('sched-new-window');
    const asked = [];
    let list = { tasks: [newItem({}), Object.assign(newItem({ id: 'aaaaaaaaaab4', permission: { recorded: 'approval=on-request sandbox=workspaceWrite reviewer=user' } }), { state: { status: 'paused', pausedReason: 'permission-widened' } })],
      on: true, newConversations: true, machine: 'm-here' };
    const link = () => ({ running: async () => true, module: async (name, args) => { asked.push([name.replace(/^schedules\./, ''), args]); return name === 'schedules.list' ? JSON.parse(JSON.stringify(list)) : { ok: true }; },
      onConnect: () => ({ dispose() {} }), onModuleEvent: () => ({ dispose() {} }), dispose() {} });
    const w = W.create({ vscode, context: { globalState: fake.memento() }, say: () => {}, trusted: () => true, folders: () => ['/w/budget'], rows: () => [], others: () => [],
      front: () => ({}), link, base, now: () => NOW, machine: 'm-here', stopped: () => false, pollMs: 3600e3, autostart: null, trustedFolders: () => [] });
    await wait(40);
    await w.refresh();
    eq((enabled.read(base) || {}).newConversations, true, 'the window writes the setting for the host');
    eq([W.entryNeeded(list), W.entryNeeded(Object.assign({}, list, { newConversations: false }))], [true, false], 'such a task wants the system\'s entry only while those tasks run');
    await w.act({ type: 'openRun', id: 'aaaaaaaaaab3', runId: 'aaaaaaaaaab3-2' });
    eq(control.state.commands.filter((c) => c[0] === 'agentTower.openConversation').map((c) => c[1]), [{ sourceId: 'codex', sessionId: 'thread-2', title: '' }], 'a run\'s Open Conversation opens the conversation it started');
    control.answer('Delete the scheduled task', 'Delete');
    await w.act({ type: 'act', act: 'remove', id: 'aaaaaaaaaab3' });
    const del = warned.find((x) => /Delete the scheduled task/.test(x.msg));
    eq([/Each conversation it started is archived once nothing is running in it/.test((del && del.detail) || ''), asked.some((a) => a[0] === 'delete')], [true, true],
      'Delete says the conversations it started are archived, then deletes');
    eq([/under Archived in the Conversations list\.$/.test((del && del.detail) || ''), /session list/i.test((del && del.detail) || '')], [true, false],
      'and says where they are found by the list\'s name in the interface, the Conversations list');
    const res = () => warned.filter((x) => /^Resume "Fresh start"/.test(x.msg)).pop();
    asked.length = 0;
    let resumeWith;
    control.answer('Resume "Fresh start"', () => resumeWith);
    await w.act({ type: 'act', act: 'resume', id: 'aaaaaaaaaab4' });
    eq([asked.filter((a) => a[0] !== 'list').map((a) => a[0]), /run every tool without asking/.test((res() || {}).detail || '')], [[], true],
      'resuming one paused because its new conversation ran with more unasked asks first, saying what that means; declined, nothing is sent');
    resumeWith = 'Resume';
    await w.act({ type: 'act', act: 'resume', id: 'aaaaaaaaaab4' });
    eq(asked.filter((a) => a[0] !== 'list').map((a) => [a[0], a[1].patch || null]), [['update', { permission: { recorded: '', unasked: true } }], ['resume', null]],
      'confirmed, it is changed to run so and resumed');
    w.dispose();
    {
      /* The setting as this window reads it, and the New bar's agent the window is given. */
      const shown = [];
      vscode.window.createWebviewPanel = (type, title) => { const p = { type, title, webview: { html: '', cspSource: 'x', postMessage() {}, onDidReceiveMessage() {} }, reveal() {}, onDidDispose() {}, dispose() {} }; shown.push(p); return p; };
      const w2 = W.create({ vscode, context: { globalState: fake.memento() }, say: () => {}, trusted: () => true, folders: () => ['/w/budget'], rows: () => [], others: () => [],
        front: () => ({}), link, base, now: () => NOW, machine: 'm-here', stopped: () => false, pollMs: 3600e3, autostart: null, trustedFolders: () => [], newAgent: () => 'opencode-plus' });
      const engines = () => [...((shown[shown.length - 1] || { webview: { html: '' } }).webview.html.match(/<select name="engine" id="engine">([\s\S]*?)<\/select>/) || ['', ''])[1].matchAll(/value="([a-z]+)"/g)].map((m) => m[1]);
      control.state.config['agentTower.sessions.newConversationAgents'] = { codex: false };
      await w2.newTask();
      const someOff = engines();
      control.state.config['agentTower.sessions.newConversationAgents'] = { claude: false, codex: false, antigravity: false, opencode: false };
      for (const p of shown) p.dispose();
      w2.dispose();
      const w3 = W.create({ vscode, context: { globalState: fake.memento() }, say: () => {}, trusted: () => true, folders: () => ['/w/budget'], rows: () => [], others: () => [],
        front: () => ({}), link, base, now: () => NOW, machine: 'm-here', stopped: () => false, pollMs: 3600e3, autostart: null, trustedFolders: () => [], newAgent: () => 'opencode-plus' });
      await w3.newTask();
      eq([someOff, engines()], [['claude', 'antigravity', 'opencode'], ['opencode']],
        'the window\'s form follows agentTower.sessions.newConversationAgents, and with every agent off offers the agent of the New bar\'s source');
      w3.dispose();
      delete control.state.config['agentTower.sessions.newConversationAgents'];
      const views = fs.readFileSync(path.join(root, 'src', 'views.js'), 'utf8');
      eq(/newAgent: \(\) => sessionList\.list\.newAgent\(\)/.test(views), true, 'the window is given the New bar\'s agent from the session list');
      /* Before the form opens, the window looks for the agents' programs again, and the form leaves out those not found. */
      let missing = [], looked = 0;
      const w4 = W.create({ vscode, context: { globalState: fake.memento() }, say: () => {}, trusted: () => true, folders: () => ['/w/budget'], rows: () => [], others: () => [],
        front: () => ({}), link, base, now: () => NOW, machine: 'm-here', stopped: () => false, pollMs: 3600e3, autostart: null, trustedFolders: () => [], newAgent: () => 'claude-code',
        lookForAgents: async () => { looked++; await wait(20); missing = ['codex']; }, missingAgents: () => missing });
      await w4.newTask();
      eq([looked, engines()], [1, ['claude', 'antigravity', 'opencode']],
        'New Scheduled Task has the agents\' programs looked for again first, and its form leaves out the agent the look did not find');
      w4.dispose();
      eq([/lookForAgents: \(\) => \(typeof host\.lookForAgents === 'function' \? host\.lookForAgents\(\) : undefined\)/.test(views), /missingAgents: \(\) => sessionList\.list\.missingAgents\(\)/.test(views)], [true, true],
        'the window is given the look and the agents not installed from the session list\'s side');
    }
    undo();
  }
};
