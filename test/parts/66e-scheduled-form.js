// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The form that makes or changes a scheduled task (src/scheduled-tasks/form.js): the When presets and the cron lines
 * they stand for, both ways; what it refuses and why; the task it sends to schedules.create and the fields alone that
 * changed to schedules.update, with the revision it opened at; the conversations it offers; the next three times in the
 * task's zone and the reader's; the tab with a fake editor: create, save, a conflict with Open It Again, an error the
 * scheduler gives, Cancel; and the page's script, which sends the fields as they are.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const F = require(path.join(root, 'src', 'scheduled-tasks', 'form.js'));
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const LA = 'America/Los_Angeles';

  /* ── Presets ── */
  eq([F.presetOf({ type: 'cron', cron: '5 * * * *' }), F.presetOf({ type: 'cron', cron: '3 9 * * *' }), F.presetOf({ type: 'cron', cron: '3  9 * * 1-5' }),
    F.presetOf({ type: 'cron', cron: '30 16 * * 4' }), F.presetOf({ type: 'at', at: '2026-12-21T09:03' }), F.presetOf({ type: 'every', minutes: 45 }),
    F.presetOf({ type: 'cron', cron: '0 9 1 * *' })],
  [{ preset: 'hourly', minute: 5 }, { preset: 'daily', time: '09:03' }, { preset: 'weekdays', time: '09:03' }, { preset: 'weekly', time: '16:30', weekday: 4 },
    { preset: 'once', at: '2026-12-21T09:03' }, { preset: 'every', minutes: 45 }, { preset: 'cron', cron: '0 9 1 * *' }],
  'a schedule opens in the preset it matches, else as its cron line');
  const d = (extra) => ({ name: 'Morning triage', target: 'claude-code\nc1', prompt: 'Look at the new tickets.', preset: 'weekdays', minute: '0', time: '09:03', weekday: '1',
    at: '2026-12-21T09:03', cron: '0 9 * * *', minutes: '30', tz: LA, catchUp: true, whenClosed: true, ...extra });
  eq(['hourly', 'daily', 'weekdays', 'weekly', 'once', 'cron', 'every'].map((p) => F.scheduleOf(d({ preset: p, minute: '15', weekday: '4' }))),
    [{ type: 'cron', cron: '15 * * * *' }, { type: 'cron', cron: '3 9 * * *' }, { type: 'cron', cron: '3 9 * * 1-5' }, { type: 'cron', cron: '3 9 * * 4' },
      { type: 'at', at: '2026-12-21T09:03' }, { type: 'cron', cron: '0 9 * * *' }, { type: 'every', minutes: 30 }],
    'each preset gives its schedule');
  for (const p of ['hourly', 'daily', 'weekdays', 'weekly', 'once']) {
    const s = F.scheduleOf(d({ preset: p, minute: '15', weekday: '4' }));
    eq(F.scheduleOf({ ...d(), ...F.presetOf(s), time: F.presetOf(s).time || '09:03', minute: String(F.presetOf(s).minute === undefined ? 0 : F.presetOf(s).minute),
      weekday: String(F.presetOf(s).weekday === undefined ? 1 : F.presetOf(s).weekday) }), s, `${p}: the schedule opened in the form is saved unchanged`);
  }

  /* ── What it refuses ── */
  const choice = { key: 'claude-code\nc1', sourceId: 'claude-code', sessionId: 'c1', engine: 'claude', title: 'Budget desk', cwd: '/w/budget' };
  const err = (extra, c = choice) => F.draftError(d(extra), { choice: c, now: NOW });
  eq([err({}), err({ name: '  ' }), err({ name: 'x'.repeat(101) }), err({}, null), err({ prompt: '' }), err({ prompt: 'x'.repeat(20001) }), err({ tz: 'Mars/Base' }),
    err({ preset: 'hourly', minute: '60' }), err({ preset: 'daily', time: '' }), err({ preset: 'cron', cron: '0 9 * *' }), err({ preset: 'once', at: '2026-12-18T09:00' }), err({ preset: 'once', at: '2026-13-01T09:00' })],
  ['', 'Give the task a name.', 'The name is longer than 100 characters.', 'Choose the conversation it sends the prompt to.', 'Write the prompt it sends.',
    'The prompt is longer than 20,000 characters.', '"Mars/Base" is not a time zone this machine knows.', 'When: the minute is a number from 0 to 59.', 'When: choose a time.',
    'When: a cron schedule has five fields, not 4.', 'That time has passed.', 'When: choose a date and a time.'],
  'it refuses what cannot make a task, saying what to fix');

  /* ── What it sends ── */
  const made = F.taskOf(d({ name: '  Morning triage ' }), choice);
  eq(made, { name: 'Morning triage', target: { kind: 'conversation', key: 'claude:c1', engine: 'claude', sessionId: 'c1', cwd: '/w/budget', title: 'Budget desk' },
    prompt: 'Look at the new tickets.', schedule: { type: 'cron', cron: '3 9 * * 1-5' }, tz: LA, catchUp: true, whenClosed: true, createdBy: { kind: 'user' } },
  'a new task: its conversation by the host\'s key, engine and folder, made by the user');
  const kept = { id: 'aaaaaaaaaaa1', revision: 3, ...made };
  eq(F.patchOf(kept, F.taskOf(d({ name: 'Morning triage' }), choice)), {}, 'saving it unchanged changes nothing');
  eq(F.patchOf(kept, F.taskOf(d({ preset: 'daily', catchUp: false }), { ...choice, title: 'Renamed since' })), { schedule: { type: 'cron', cron: '3 9 * * *' }, catchUp: false },
    'a change sends only the fields that changed; a conversation renamed since is the same one');

  /* ── The conversations it offers ── */
  const rows = [
    { sourceId: 'claude-code', sessionId: 'c1', title: 'Budget desk', cwd: '/w/budget', label: 'Claude Code', lastActiveAt: 5, kind: 'user' },
    { sourceId: 'codex', sessionId: 'x1', title: '', cwd: '/w/other', label: 'Codex', lastActiveAt: 9 },
    { sourceId: 'claude-code', sessionId: 'c2', title: 'A sub-agent', cwd: '/w/budget', kind: 'subagent' },
    { sourceId: 'claude-code', sessionId: 'c3', title: 'Archived', cwd: '/w/budget', archived: true },
    { sourceId: 'claude-code', sessionId: 'c4', title: 'Temporary', cwd: '/w/budget', temporary: true },
    { sourceId: 'someone.else', sessionId: 'e1', title: 'Another extension', cwd: '/w/budget' },
    { sourceId: 'claude-code', sessionId: 'c1', title: 'Budget desk again', cwd: '/w/budget' },
    { sourceId: 'claude-code', sessionId: 'c5', title: 'Older here', cwd: '/w/budget/sub', lastActiveAt: 1 },
  ];
  const engineOf = (s) => ({ 'claude-code': 'claude', codex: 'codex' })[s] || '';
  eq(F.choicesOf(rows, { folders: ['/w/budget'], engineOf }).map((c) => [c.title, c.engine, c.here]),
    [['Budget desk', 'claude', true], ['Older here', 'claude', true], ['Archived', 'claude', true], ['Conversation x1', 'codex', false]],
    'it offers the conversations of an agent the host runs, archived ones as the others, not a sub-agent\'s, temporary or another extension\'s, each once, this window\'s first');
  /* The other windows' rows of the same conversations come after the session list's and carry none of its marks. */
  const others = [
    { sourceId: 'claude-code', sessionId: 'c2', title: 'A sub-agent', cwd: '/w/budget', label: 'Claude Code' },
    { sourceId: 'claude-code', sessionId: 'c3', title: 'Archived', cwd: '/w/budget', label: 'Claude Code' },
    { sourceId: 'claude-code', sessionId: 'c4', title: 'Temporary', cwd: '/w/budget', label: 'Claude Code' },
  ];
  eq(F.choicesOf(rows.concat(others), { folders: ['/w/budget'], engineOf }).map((c) => c.title), ['Budget desk', 'Older here', 'Archived', 'Conversation x1'],
    'a conversation the session list has as temporary or a sub-agent\'s is not offered by another window\'s row of it, and an archived one is offered once');

  /* ── The next three times ── */
  const p = F.previewOf(d({}), { now: NOW, readerZone: 'Asia/Shanghai' });
  eq([p.lines, p.localZone, p.local], [['Mon, Dec 21, 09:03 PST', 'Tue, Dec 22, 09:03 PST', 'Wed, Dec 23, 09:03 PST'], 'Asia/Shanghai',
    ['Tue, Dec 22, 01:03 GMT+8', 'Wed, Dec 23, 01:03 GMT+8', 'Thu, Dec 24, 01:03 GMT+8']], 'the next three times in the task\'s zone and, as it is another, in the reader\'s');
  eq([F.previewOf(d({}), { now: NOW, readerZone: LA }).local, F.previewOf(d({ preset: 'cron', cron: '0 0 31 2 *' }), { now: NOW }).error,
    F.previewOf(d({ preset: 'once', at: '2026-12-18T09:00' }), { now: NOW }).error, F.previewOf(d({ preset: 'cron', cron: 'bad' }), { now: NOW }).error],
  [[], 'it never falls due', 'that time has passed', 'a cron schedule has five fields, not 1'], 'in the reader\'s own zone once; and why there is no time');
  eq(/<span class="label">Next runs<\/span><ol><li>Mon, Dec 21, 09:03 PST<\/li>/.test(F.previewHtml(p)), true, 'drawn as a list');

  /* ── The tab ── */
  const panels = [];
  const fakeVscode = {
    ViewColumn: { Active: -1 },
    window: {
      createWebviewPanel: (type, title) => {
        const said = [], gotFns = [], gone = [];
        const panel = { type, title, revealed: 0, disposed: false, said,
          webview: { html: '', cspSource: 'vscode-resource:', postMessage: (m) => { said.push(m); return true; }, onDidReceiveMessage: (fn) => { gotFns.push(fn); } },
          reveal() { panel.revealed++; }, onDidDispose: (fn) => { gone.push(fn); },
          dispose() { if (panel.disposed) return; panel.disposed = true; for (const fn of gone) fn(); },
          send: async (m) => { for (const fn of gotFns) fn(m); await new Promise((r) => setTimeout(r, 10)); } };
        panels.push(panel);
        return panel;
      },
    },
  };
  const calls = [];
  let answer = { id: 'aaaaaaaaaaa9' };
  const client = { create: async (t) => { calls.push(['create', t]); return answer; }, update: async (...a) => { calls.push(['update', ...a]); return answer; } };
  const saved = [];
  const forms = F.createForms({ vscode: fakeVscode, client, choices: () => F.choicesOf(rows, { folders: ['/w/budget'], engineOf }), readerZone: () => LA,
    front: () => 'claude-code\nc1', now: () => NOW, onSaved: (id) => saved.push(id), reopen: async (id) => ({ task: { ...kept, id, revision: 5, name: 'Changed elsewhere' } }) });
  forms.open(null);
  const tab = panels[0];
  eq([tab.type, tab.title, /<option value="claude-code&#10;c1" selected>Budget desk — Claude Code<\/option>/.test(tab.webview.html) || /<option value="claude-code\nc1" selected>Budget desk — Claude Code<\/option>/.test(tab.webview.html),
    /<optgroup label="budget \(this window\)">/.test(tab.webview.html), /<input id="tz" name="tz" type="text" list="zones" value="America\/Los_Angeles"/.test(tab.webview.html),
    /<form id="form" data-preset="weekdays"/.test(tab.webview.html), /name="catchUp" checked/.test(tab.webview.html), /name="whenClosed" checked/.test(tab.webview.html),
    /<button type="submit" class="primary" id="save">Create<\/button>/.test(tab.webview.html)],
  ['agentTower.scheduledTaskForm', 'New Scheduled Task', true, true, true, true, true, true, true],
  'New Scheduled Task opens a tab: the conversation in front chosen, by folder; the reader\'s zone; weekdays at 09:00; catch-up and VS Code closed on');
  forms.open(null);
  eq([panels.length, tab.revealed], [1, 1], 'opening it again brings the same tab forward');
  {
    const other = F.createForms({ vscode: { ...fakeVscode, window: { createWebviewPanel: (type, title) => ({ type, title, webview: { html: '', cspSource: 'x', postMessage() {}, onDidReceiveMessage() {} },
      reveal() {}, onDidDispose() {}, dispose() {} }) } }, client, choices: () => F.choicesOf(rows, { folders: ['/w/budget'], engineOf }), readerZone: () => LA,
    front: () => 'claude-code\nnot-a-choice', now: () => NOW });
    const html = other.open(null).panel.webview.html;
    const picker = html.slice(html.indexOf('<select name="target"'), html.indexOf('</select>', html.indexOf('<select name="target"')));
    eq([/<option value="" selected disabled>Choose a conversation<\/option>/.test(picker), /<option value="[^"]+" selected>/.test(picker)], [true, false],
      'with the conversation in front not among them, none is chosen for the user');
  }
  await tab.send({ type: 'preview', draft: d({ preset: 'hourly', minute: '7' }) });
  eq(/<li>Sat, Dec 19, 12:07 PST<\/li>/.test(tab.said[tab.said.length - 1].html), true, 'a changed field gets the next times back');
  await tab.send({ type: 'save', draft: d({ name: '' }) });
  eq([tab.said[tab.said.length - 1], calls.length], [{ type: 'error', text: 'Give the task a name.', fault: true }, 0], 'Create with a field missing says what, and sends nothing');
  await tab.send({ type: 'preview', draft: d({ name: '' }) });
  const still = tab.said[tab.said.length - 1].fault;
  await tab.send({ type: 'preview', draft: d({}) });
  eq([still, tab.said[tab.said.length - 1].fault], ['Give the task a name.', ''], 'each changed field gets back what the fields lack still, nothing once the name is there');
  answer = { refused: 'untrusted' };
  await tab.send({ type: 'save', draft: d({}) });
  eq([tab.said[tab.said.length - 1], tab.disposed], [{ type: 'error', text: 'Not saved: its folder is not trusted.' }, false], 'a task the scheduler refuses stays in the form with why');
  answer = { gone: true };
  await tab.send({ type: 'save', draft: d({}) });
  eq(tab.said[tab.said.length - 1].text, 'Not saved: the background process is not running. It starts when a conversation opens.', 'and with no host answering');
  answer = { id: 'aaaaaaaaaaa9' };
  await tab.send({ type: 'save', draft: d({}) });
  eq([calls[calls.length - 1][0], calls[calls.length - 1][1].name, tab.disposed, saved], ['create', 'Morning triage', true, ['aaaaaaaaaaa9']], 'Create sends the task and closes the tab');

  forms.open({ task: kept, state: {}, lastRuns: [] });
  const edit = panels[1];
  eq([edit.title, /<button type="submit" class="primary" id="save">Save<\/button>/.test(edit.webview.html), /value="Morning triage"/.test(edit.webview.html), /Look at the new tickets\.<\/textarea>/.test(edit.webview.html)],
    ['Edit "Morning triage"', true, true, true], 'Edit opens the task with its fields filled in');
  answer = { conflict: 5 };
  await edit.send({ type: 'save', draft: d({ prompt: 'A new prompt.' }) });
  eq([calls[calls.length - 1], edit.said[edit.said.length - 1].type, /it is at version 5 now/.test(edit.said[edit.said.length - 1].text)],
    [['update', 'aaaaaaaaaaa1', 3, { prompt: 'A new prompt.' }], 'conflict', true], 'Save sends the changed fields with the revision it opened at; a conflict says so');
  await edit.send({ type: 'reopen' });
  const again = panels[2];
  eq([edit.disposed, again.title, /value="Changed elsewhere"/.test(again.webview.html)], [true, 'Edit "Changed elsewhere"', true], 'Open It Again opens the task as it is now');
  answer = { revision: 6 };
  await again.send({ type: 'save', draft: d({ name: 'Changed elsewhere', prompt: 'A new prompt.' }) });
  eq([calls[calls.length - 1][2], again.disposed], [5, true], 'and saves against the revision it has now');
  forms.open(null);
  await panels[3].send({ type: 'cancel' });
  eq(panels[3].disposed, true, 'Cancel closes the tab');
  forms.open({ task: { ...kept, id: 'aaaaaaaaaaa2', target: { kind: 'conversation', engine: 'claude', sessionId: 'zz', cwd: '/w/x', title: 'Gone now' } } });
  eq(/<optgroup label="Not listed now"><option value="listed-not&#10;zz" selected>Gone now<\/option>|<optgroup label="Not listed now"><option value="listed-not\nzz" selected>Gone now<\/option>/.test(panels[4].webview.html), true,
    'a task whose conversation no list has keeps it, under Not listed now');
  calls.length = 0;
  answer = { revision: 4 };
  await panels[4].send({ type: 'save', draft: d({ target: 'listed-not\nzz', name: 'Morning triage', prompt: 'Another prompt.' }) });
  eq(calls.map((c) => [c[0], Object.keys(c[3] || {})]), [['update', ['prompt']]], 'and saving it keeps that conversation');
  forms.dispose();

  /* ── The page's script ── */
  {
    const html = F.formShell('<form id="form"></form>', 'n0nce', 'vscode-resource:');
    const script = html.match(/<script nonce="n0nce">([\s\S]*?)<\/script>/)[1];
    const sent = [], on = {};
    const el = (name, type, value, checked) => ({ name, type, value, checked });
    const elements = [el('name', 'text', 'N', false), el('catchUp', 'checkbox', 'on', true), el('whenClosed', 'checkbox', 'on', false), el('preset', 'select-one', 'once', false), el('', 'button', '', false)];
    elements.preset = elements[3];
    const form = { elements, dataset: {}, addEventListener: (k, fn) => { on[`f:${k}`] = fn; } };
    const nodes = { form, save: { disabled: false }, cancel: { addEventListener: (k, fn) => { on.cancel = fn; } }, reopen: { hidden: true, addEventListener: (k, fn) => { on.reopen = fn; } },
      preview: { innerHTML: '' }, error: { textContent: '', className: '' } };
    const document = { getElementById: (id) => nodes[id] };
    const window = { addEventListener: (k, fn) => { on[`w:${k}`] = fn; } };
    new Function('acquireVsCodeApi', 'document', 'window', 'Intl', script)(() => ({ postMessage: (m) => sent.push(m) }), document, window,
      { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: 'Europe/Paris' }) }) });
    on['f:change']();
    on['f:submit']({ preventDefault() {} });
    on['f:submit']({ preventDefault() {} });
    eq([sent[0], sent[1], sent[2], sent.length, form.dataset.preset, nodes.save.disabled],
      [{ type: 'ready', zone: 'Europe/Paris' }, { type: 'preview', draft: { name: 'N', catchUp: true, whenClosed: false, preset: 'once' } },
        { type: 'save', draft: { name: 'N', catchUp: true, whenClosed: false, preset: 'once' } }, 3, 'once', true],
      'the page says its zone, sends the fields on a change and once on Create, and shows the choice of When it has');
    on['w:message']({ data: { type: 'conflict', text: 'Changed elsewhere.' } });
    eq([nodes.error.textContent, nodes.error.className, nodes.reopen.hidden, nodes.save.disabled], ['Changed elsewhere.', 'error notice', false, false], 'a conflict shows with Open It Again');
    on['w:message']({ data: { type: 'preview', html: '<ol></ol>' } });
    on.cancel();
    eq([nodes.preview.innerHTML, sent[sent.length - 1]], ['<ol></ol>', { type: 'cancel' }], 'the next times are drawn as they come, and Cancel goes to the extension');
    on['w:message']({ data: { type: 'error', text: 'Give the task a name.', fault: true } });
    on['w:message']({ data: { type: 'preview', html: '<ol></ol>', fault: 'Give the task a name.' } });
    const kept = nodes.error.textContent;
    on['w:message']({ data: { type: 'preview', html: '<ol></ol>', fault: '' } });
    eq([kept, nodes.error.textContent], ['Give the task a name.', ''], 'what the fields lack is said until a change gives them all they need');
    on['w:message']({ data: { type: 'error', text: 'Not saved: its folder is not trusted.' } });
    on['w:message']({ data: { type: 'preview', html: '<ol></ol>', fault: '' } });
    eq(nodes.error.textContent, 'Not saved: its folder is not trusted.', 'a refusal stays until Create is pressed again');
  }
  {
    /* Each checkbox's label lays its box and its words in a row 8px apart: its rule says more than the one that makes a
       field's label a block over its field, which would put the box on the words' baseline, against them. */
    const html = F.formShell('', 'n0nce', 'vscode-resource:');
    eq([/\.field>label\{display:block;/.test(html), /\.field>label\.check\{display:flex;align-items:center;gap:8px;/.test(html)], [true, true],
      "a checkbox's label is a row of its own, over the block of a field's label");
  }
};
