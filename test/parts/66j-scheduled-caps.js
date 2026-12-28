// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the windows' part of the scheduled tasks takes from each engine's description (src/engines/registry.js): the
 * form (src/scheduled-tasks/form.js) and the window's reading of whether a task wants the system's entry
 * (src/scheduled-tasks/window.js entryNeeded), the reasons' words (words.js) and the view (view.js). One case for each
 * rule:
 *   - a task of a Claude Code, Codex or OpenCode conversation runs while VS Code is closed as the form's box says, and
 *     the box is on and free to change;
 *   - for a conversation of an agent the host cannot continue with no window (Antigravity), the task runs only while
 *     VS Code is open, the box is off and greyed with why under it, each option carries that reason, and the page's
 *     script turns the box off and back as the choice changes;
 *   - an active, approved task of this machine set to run while VS Code is closed wants the entry; one set not to does
 *     not, nor one of an agent the host cannot continue with no window;
 *   - each new reason has its words;
 *   - a task of an agent this build does not know is read-only in the view.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const F = require(path.join(root, 'src', 'scheduled-tasks', 'form.js'));
  const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
  const Words = require(path.join(root, 'src', 'scheduled-tasks', 'words.js'));
  const LA = 'America/Los_Angeles';
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const SOURCES = { claude: 'claude-code', codex: 'codex', opencode: 'opencode', antigravity: 'antigravity' };
  const choiceOf = (engine) => ({ key: `${SOURCES[engine]}\n${engine}-1`, sourceId: SOURCES[engine], sessionId: `${engine}-1`, engine, title: `${engine} work`, cwd: '/w/budget' });
  const d = (target, extra) => ({ name: 'Morning triage', target, prompt: 'Look at the new tickets.', preset: 'weekdays', minute: '0', time: '09:03', weekday: '1',
    at: '2026-12-21T09:03', cron: '0 9 * * *', minutes: '30', tz: LA, catchUp: true, whenClosed: true, ...extra });
  /* The whenClosed box of a form's HTML. */
  const boxOf = (html) => { const m = /<input type="checkbox" name="whenClosed"[^>]*>/.exec(html); return m ? m[0] : ''; };
  const formFor = (engine) => {
    const c = choiceOf(engine);
    return F.formHtml({ title: 'New Scheduled Task', editing: false, start: F.startOf(null, { readerZone: LA, front: c.key, now: NOW }), choices: [c], missing: null, zones: [], preview: null, error: '' });
  };

  /* ── The form ── */
  for (const engine of ['claude', 'codex', 'opencode']) {
    const c = choiceOf(engine);
    eq([F.taskOf(d(c.key), c).whenClosed, F.taskOf(d(c.key, { whenClosed: false }), c).whenClosed], [true, false], `${engine}: the task runs while VS Code is closed as the form's box says`);
    const box = boxOf(formFor(engine));
    eq([/ checked/.test(box), / disabled/.test(box)], [true, false], `${engine}: the box is on and free to change`);
  }

  /* An agent whose conversations the host cannot continue with no window. */
  {
    const WHY = 'Antigravity cannot continue a conversation while no VS Code window is open, so this task runs only while VS Code is open.';
    const c = choiceOf('antigravity');
    eq([F.taskOf(d(c.key), c).whenClosed, Words.closedText('antigravity'), Words.closedText('claude')], [false, WHY, ''],
      'a task of a conversation of an agent the host cannot continue with no window runs only while VS Code is open, whatever the box said');
    const html = formFor('antigravity');
    const box = boxOf(html);
    eq([/ checked/.test(box), / disabled/.test(box), /<p class="hint why" id="closed-why">Antigravity cannot continue a conversation while no VS Code window is open, so this task runs only while VS Code is open\.<\/p>/.test(html)],
      [false, true, true], 'with such a conversation chosen, the box is off and greyed, and the form says why under it');
    const both = F.formHtml({ title: 'New Scheduled Task', editing: false, start: F.startOf(null, { readerZone: LA, front: choiceOf('claude').key, now: NOW }),
      choices: [choiceOf('claude'), c], missing: null, zones: [], preview: null, error: '' });
    eq([/<option value="claude-code(?:&#10;|\n)claude-1" selected>/.test(both), new RegExp(`<option value="antigravity(?:&#10;|\\n)antigravity-1" data-closed-why="${WHY.replace(/\./g, '\\.')}">`).test(both),
      /<p class="hint why" id="closed-why" hidden><\/p>/.test(both), / checked/.test(boxOf(both))], [true, true, true, true],
    'each conversation carries why a task of it cannot run while VS Code is closed, for the page; with another chosen the box is on and the reason hidden');

    /* The page's script, on a page whose conversation list has one of each. */
    const page = F.formShell('<form id="form"></form>', 'n0nce', 'vscode-resource:');
    const script = page.match(/<script nonce="n0nce">([\s\S]*?)<\/script>/)[1];
    const on = {};
    const options = [{ value: 'claude-code\nclaude-1', dataset: {} }, { value: 'antigravity\nantigravity-1', dataset: { closedWhy: WHY } }];
    const target = { name: 'target', type: 'select-one', value: options[0].value, options, selectedIndex: 0, addEventListener: (k, fn) => { on[`t:${k}`] = fn; } };
    const closed = { name: 'whenClosed', type: 'checkbox', value: 'on', checked: true, disabled: false };
    const elements = [{ name: 'name', type: 'text', value: 'N' }, target, closed, { name: 'preset', type: 'select-one', value: 'daily' }];
    Object.assign(elements, { target, whenClosed: closed, preset: elements[3] });
    const why = { textContent: '', hidden: true };
    const nodes = { form: { elements, dataset: {}, addEventListener: (k, fn) => { on[`f:${k}`] = fn; } }, save: {}, cancel: { addEventListener() {} }, reopen: { addEventListener() {} },
      preview: {}, error: {}, 'closed-why': why };
    new Function('acquireVsCodeApi', 'document', 'window', 'Intl', script)(() => ({ postMessage() {} }), { getElementById: (id) => nodes[id] }, { addEventListener() {} },
      { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: LA }) }) });
    const pick = (i) => { target.selectedIndex = i; target.value = options[i].value; on['t:change'](); return [closed.checked, closed.disabled, why.hidden, why.textContent]; };
    eq([pick(1), pick(0)], [[false, true, false, WHY], [true, false, true, '']],
      'on the page, choosing such a conversation turns the box off and greys it with why, and choosing another gives the box back as it was');
  }

  /* ── Whether a task wants the entry ── */
  const item = (engine, over = {}) => ({ task: Object.assign({ id: 'aaaaaaaaaaa1', revision: 2, target: { kind: 'conversation', engine, key: `${engine}:x`, sessionId: 'x' }, whenClosed: true,
    approval: { state: 'approved', revision: 2 } }, over), state: { status: 'active' }, readOnly: null });
  const listOf = (...items) => ({ on: true, tasks: items });
  eq(['claude', 'codex', 'opencode'].map((e) => [W.entryNeeded(listOf(item(e))), W.entryNeeded(listOf(item(e, { whenClosed: false })))]),
    [[true, false], [true, false], [true, false]], 'an active, approved task set to run while VS Code is closed wants the entry; one set not to does not');
  eq(W.entryNeeded(listOf(item('antigravity'))), false, 'one of an agent the host cannot continue with no window wants no entry, set to run while VS Code is closed or not');

  /* ── The words ── */
  eq(['no-window: Antigravity cannot continue a conversation while no VS Code window is open', 'agent-unknown: "gemini" is no agent this version of Agent Tower knows',
    'closed-unsupported: Antigravity cannot continue a conversation while no VS Code window is open, so its tasks run only while VS Code is open'].map((r) => Words.reasonText(r).split(' (')[0]),
  ['no VS Code window was open, and its agent cannot continue a conversation without one', 'its agent is not one this version of Agent Tower knows',
    'its agent cannot continue a conversation while no VS Code window is open'], 'each new reason has its words');

  /* ── A task of an agent this build does not know, in the view ── */
  {
    const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
    const unknown = { task: { id: 'aaaaaaaaaaa3', revision: 1, name: 'Elsewhere', machine: 'm1', tz: 'UTC', schedule: { type: 'every', minutes: 10 },
      target: { kind: 'conversation', engine: 'gemini', key: 'gemini:abc', sessionId: 'abc', cwd: '/w/budget' }, approval: { state: 'approved', revision: 1 } },
    state: { status: 'active' }, lastRuns: [], readOnly: 'agent-unknown', next: [] };
    const m = V.model({ tasks: [unknown], on: true, machine: 'm1' }, { now: NOW, host: { state: 'ok' }, trusted: true, folders: ['/w/budget'], machine: 'm1' });
    const row = m.groups[0].rows[0];
    eq([row.readOnly, row.can.remove, row.can.run, row.can.edit], ['Its agent is not one this version of Agent Tower knows; update Agent Tower to run or change it', false, false, false],
      'the view shows a task of an agent this build does not know read-only, and offers nothing to do with it');
  }
};
