// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Mode box of a scheduled task that starts a new conversation each time (src/scheduled-tasks/form.js): it takes a
 * mode by the name the agent's page gives it in its mode menu (src/scheduled-tasks/page.js modeName, modeChoices), in
 * any case, as well as by the value the task keeps, and the task keeps the value; a word that is neither, for an agent
 * whose modes are all known, is refused with the names of its menu; OpenCode's, whose modes are the agents its folders
 * define, and a Codex permission profile are kept as typed. With the host's answer of what the agent offers, the names
 * the host gives are taken too, and its suggestions are named as the page's menu names them. One case for each rule.
 */
const path = require('path');

module.exports = async ({ eq, root, wait }) => {
  const F = require(path.join(root, 'src', 'scheduled-tasks', 'form.js'));
  const P = require(path.join(root, 'src', 'scheduled-tasks', 'page.js'));
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const LA = 'America/Los_Angeles';
  const folders = [{ path: '/w/budget', here: true }];
  const d = (engine, mode, over = {}) => Object.assign({ name: 'Fresh start', target: 'new', prompt: 'Look at the queue.', preset: 'weekdays', minute: '0', time: '09:03', weekday: '1', at: '',
    cron: '', minutes: '30', tz: LA, catchUp: true, whenClosed: true, folder: '/w/budget', engine, model: '', effort: '', mode }, over);
  const err = (engine, mode, opts = {}) => F.draftError(d(engine, mode), { folders: ['/w/budget'], now: NOW, ...opts });
  const kept = (engine, mode, opts = {}) => F.taskOf(d(engine, mode), null, opts).target.settings.permissionMode;

  /* ── By the menu's name, or by the value ── */
  const typed = [['claude', 'Accept edits', 'acceptEdits'], ['claude', 'manual', 'default'], ['claude', "Don't ask", 'dontAsk'], ['claude', 'Bypass permissions', 'bypassPermissions'],
    ['claude', 'acceptEdits', 'acceptEdits'], ['codex', 'Full access', 'full-access'], ['codex', '  approve for me ', 'auto-review'], ['codex', 'ask', 'ask'],
    ['antigravity', 'Accept edits', 'accept-edits'], ['antigravity', 'Plan', 'plan'], ['opencode', 'Ask before edits', 'build'], ['opencode', 'Build', 'build'], ['opencode', 'Plan', 'plan'],
    ['claude', '', '']];
  eq(typed.map(([e, m]) => [err(e, m), kept(e, m)]), typed.map(([, , v]) => ['', v]),
    'a mode by the name its agent\'s page gives it in the mode menu, in any case and with \' for its ’, is taken and kept as its value; a value as it is; none for the agent\'s default');
  eq([F.patchOf({ name: 'Fresh start', tz: LA, schedule: { type: 'cron', cron: '3 9 * * 1-5' }, prompt: 'Look at the queue.', catchUp: true, whenClosed: true,
    target: { kind: 'new', engine: 'claude', cwd: '/w/budget', settings: { model: '', effort: '', permissionMode: 'acceptEdits' } } }, F.taskOf(d('claude', 'Accept edits'), null))],
  [{}], 'an edit that writes the name of the mode the task keeps changes nothing');

  /* ── A word that is neither ── */
  eq([err('claude', 'Edit automatically'), err('codex', 'auto'), err('antigravity', 'yolo')],
    ['Mode: Claude Code has no mode "Edit automatically". Write Don’t ask, Manual, Plan, Accept edits, Auto or Bypass permissions, or leave it empty for the agent\'s default.',
      'Mode: Codex has no mode "auto". Write Ask for approval, Approve for me or Full access, or leave it empty for the agent\'s default.',
      'Mode: Antigravity has no mode "yolo". Write Default, Plan, Accept edits or Auto, or leave it empty for the agent\'s default.'],
    'a word that is no mode of an agent whose modes are all known is refused, with the names its mode menu gives them');
  eq([err('opencode', 'review'), kept('opencode', 'review'), err('codex', 'profile:locked'), kept('codex', 'profile:locked')], ['', 'review', '', 'profile:locked'],
    'an OpenCode mode is any agent its folders define, and a Codex permission profile is config.toml\'s: they are kept as typed, for the run to find');
  eq([err('opencode', 'Edit automatically', {}), kept('opencode', 'Edit automatically')], ['', 'Edit automatically'],
    'nor is OpenCode\'s Edit automatically, which is its build with edits allowed on its page alone, taken for build');
  const wake = F.draftError(d('codex', 'auto', { kind: 'command', line: 'make check', cwd: '/w/budget', timeout: '30', target: '', wake: 'new', wakeWhen: 'failure', note: 'Look.' }),
    { choice: null, folders: ['/w/budget'], now: NOW, platform: 'linux', isFolder: () => true });
  eq(wake, 'Mode: Codex has no mode "auto". Write Ask for approval, Approve for me or Full access, or leave it empty for the agent\'s default.',
    'the new conversation a command wakes is checked alike');

  /* ── With the host's answer of what the agent offers ── */
  const offered = [{ value: 'default', name: 'Ask before edits' }, { value: 'acceptEdits', name: 'Edit automatically' }, { value: 'plan', name: 'Plan mode' }];
  const modes = (engine) => P.modeChoices(engine, { offered: engine === 'claude' ? offered : [] });
  eq([err('claude', 'Ask before edits', { modes }), kept('claude', 'Ask before edits', { modes }), kept('claude', 'Edit automatically', { modes }), kept('claude', 'Manual', { modes })],
    ['', 'default', 'acceptEdits', 'default'], 'with the host\'s list, the names it gives the modes are taken too, and the menu\'s still');
  eq(P.modeChoices('codex', { offered: [{ value: 'profile:locked', name: 'locked' }] }).map((m) => [m.value, m.name]),
    [['profile:locked', 'locked'], ['ask', 'Ask for approval'], ['auto-review', 'Approve for me'], ['full-access', 'Full access']],
    'a mode the host offers that the page names none of goes by the host\'s name, before the modes every conversation of the agent has');
  eq(F.choicesHtml({ models: [], efforts: [], modes: [{ value: 'default', name: 'Ask before edits' }, { value: 'bypassPermissions', name: 'Bypass permissions', unasked: true }] }, 'claude').modes,
    '<option value="default" label="Manual"></option><option value="bypassPermissions" label="Bypass permissions (runs every tool without asking)"></option>',
    'the suggestions name the modes as the agent\'s mode menu does');
  eq(F.choicesHtml({ models: [], efforts: [], modes: [{ value: 'build', name: 'build' }], defaultUnasked: true }, 'opencode').modes, '<option value="build" label="Build"></option>',
    'OpenCode\'s build is named Build while its permission prompts are off, as its page names it then');

  /* ── The form tab: the host's answer, then Create ── */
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
    const client = { create: async (t) => { calls.push(JSON.parse(JSON.stringify(t))); return { id: 'aaaaaaaaaab3' }; }, update: async () => ({ revision: 2 }) };
    const forms = F.createForms({ vscode, client, choices: () => [], readerZone: () => LA, now: () => NOW, newOn: () => true, folders: () => folders,
      newChoices: async () => ({ models: [], efforts: [], modes: offered }) });
    forms.open(null);
    const tab = panels[0];
    await tab.send({ type: 'save', draft: d('claude', 'Plan mode') });
    eq([calls.length, tab.said[tab.said.length - 1]],
      [0, { type: 'error', text: 'Mode: Claude Code has no mode "Plan mode". Write Don’t ask, Manual, Plan, Accept edits, Auto or Bypass permissions, or leave it empty for the agent\'s default.', fault: true }],
      'before the host has said what the agent offers, a name only the host gives is refused, and nothing is sent');
    await tab.send({ type: 'choices', engine: 'claude' });
    await tab.send({ type: 'save', draft: d('claude', 'Plan mode') });
    eq([calls.length, calls[0] && calls[0].target.settings.permissionMode, tab.disposed], [1, 'plan', true],
      'once it has, the same name is taken, and the task made keeps the mode\'s value');
    forms.dispose();
  }
};
