// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The hover text of the Scheduled tasks view (src/scheduled-tasks/view.js). Every control drawn as an icon alone (a
 * task's Run now, Pause or Resume, Stop, Show All Runs, Open Log, Edit and Delete, its arrow) and every count of
 * unseen results has hover text that says what it does or counts, and a greyed-out button says why it cannot be used.
 * A webview does not show a native title in every VS Code, so the page draws the text itself with the page kit's
 * labels (chat/media/kit.js): it moves each title to data-tip as it draws a body, shows the text once the pointer
 * rests on the control, at once when it comes from another that showed its text, finds a greyed-out button, which
 * gets no pointer events, by its box, hides it on a press until the pointer is on another control, and puts it on
 * the control now under the pointer when a new body is drawn.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const task = (id, name, extra = {}) => ({ format: 1, id, revision: 1, name, machine: 'm-here', tz: 'UTC', schedule: { type: 'cron', cron: '3 9 * * 1-5' },
    target: { kind: 'conversation', key: `claude:${id}-conv`, engine: 'claude', sessionId: `${id}-conv`, cwd: '/w/a' }, prompt: 'p', catchUp: true, whenClosed: true, ...extra });
  const item = (t, state = {}, extra = {}) => ({ task: t, state: { status: 'active', ...state }, lastRuns: [], unseen: 0, ...extra });
  const ctx = (extra = {}) => ({ now: NOW, folders: ['/w/a'], machine: 'm-here', trusted: true, background: true, host: { state: 'ok' },
    titleOf: () => ({ title: 'Desk', sourceId: 'claude-code', sessionId: 'x' }), open: new Set(), ...extra });
  const logRun = { runId: 'r1', slot: 1, outcome: 'done', dispatchedAt: NOW - 60000, endedAt: NOW - 30000, seen: false, command: { exitCode: 0, log: 'r1.log', activeMs: 1000 } };
  const list = { commands: true, tasks: [
    item(task('t1', 'Active'), {}, { unseen: 150 }),
    item(task('t2', 'Paused by you'), { status: 'paused', pausedReason: 'user' }),
    item(task('t3', 'Paused by the scheduler'), { status: 'paused', pausedReason: 'failures: failed' }),
    item(task('t4', 'Waiting'), { status: 'pending' }),
    item(task('t5', 'Finished'), { status: 'done' }),
    item(task('t6', 'Command', { kind: 'command', command: { line: 'make check', cwd: '/w/a' }, target: { kind: 'none', cwd: '/w/a' } }), {}, { running: true, runningSince: NOW - 120000, lastRuns: [logRun] }),
    item(task('t7', 'Command, no log', { kind: 'command', command: { line: 'make lint', cwd: '/w/a' }, target: { kind: 'none', cwd: '/w/a' } })),
    item(task('t8', 'Elsewhere', { machine: 'm-there', machineLabel: 'devbox' })),
  ] };

  /* ── Every control drawn as an icon alone has hover text ── */
  const bodies = { 'as it is': V.body(V.model(list, ctx())), 'not trusted': V.body(V.model(list, ctx({ trusted: false }))),
    'with no host': V.body(V.model(list, ctx({ host: { state: 'gone' } }))),
    'folded': V.body(V.model(list, ctx({ folded: new Set(['/w/a']) }))) };
  const attr = (tag, k) => { const m = new RegExp(`\\s${k}="([^"]*)"`).exec(tag); return m ? m[1] : null; };
  const lacking = [];
  let iconOnly = 0;
  for (const [name, h] of Object.entries(bodies)) {
    for (const m of h.matchAll(/(<button\b[^>]*>)([\s\S]*?)<\/button>/g)) {
      const words = m[2].replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').trim();
      if (words) continue;
      iconOnly++;
      const title = attr(m[1], 'title');
      if (!title) lacking.push(`${name}: ${m[1]}`);
    }
    for (const m of h.matchAll(/<span class="new"[^>]*>/g)) if (!attr(m[0], 'title')) lacking.push(`${name}: ${m[0]}`);
  }
  eq([iconOnly > 30, lacking], [true, []], 'every button drawn as an icon alone, and every count of unseen results, has hover text');
  const h = bodies['as it is'];
  const tipOf = (id, act) => { const m = new RegExp(`<button class="icon" data-act="${act}" data-id="${id}"[^>]*>`).exec(h); return m ? [attr(m[0], 'title'), attr(m[0], 'aria-label'), /\sdisabled/.test(m[0])] : null; };
  eq(['run', 'pause', 'history', 'edit', 'remove'].map((a) => tipOf('t1', a)),
    [['Run now', 'Run now', false], ['Pause', 'Pause', false], ['Show All Runs', 'Show All Runs', false], ['Edit', 'Edit', false], ['Delete', 'Delete', false]],
    'an active task\'s buttons say what each does, as their accessible names do');
  eq([tipOf('t2', 'resume'), tipOf('t3', 'run'), tipOf('t4', 'run'), tipOf('t4', 'pause'), tipOf('t5', 'run'), tipOf('t5', 'pause')],
    [['Resume', 'Resume', false], ['Run now: Resume it first', 'Run now: Resume it first', true], ['Run now: It waits for your approval', 'Run now: It waits for your approval', true],
      ['Pause: It waits for your approval', 'Pause: It waits for your approval', true], ['Run now: It ran once and finished', 'Run now: It ran once and finished', true],
      ['Pause: It ran once and finished', 'Pause: It ran once and finished', true]],
    'a button greyed out by the task\'s state says why: paused by the scheduler, waiting for approval, finished');
  eq([tipOf('t6', 'stop'), tipOf('t6', 'pause') && tipOf('t6', 'pause')[0], /data-act="log" data-id="t6" data-run="r1" title="Open Log" aria-label="Open Log">/.test(h),
    /data-act="log" data-id="t7" title="Open Log: no run of it has a log" aria-label="Open Log: no run of it has a log" disabled>/.test(h)],
  [['Stop', 'Stop', false], V.PAUSE_COMMAND, true, true], 'a command\'s Stop, its Pause that says the command goes on, and Open Log, greyed out with why when no run has a log');
  eq(tipOf('t8', 'edit'), ['Edit: It runs on devbox, which keeps its schedule', 'Edit: It runs on devbox, which keeps its schedule', true], 'one this window cannot change says why');
  eq(/data-act="edit" data-id="t1" title="Edit: Trust this workspace to change scheduled tasks"/.test(bodies['not trusted']), true, 'and so does every button in a window that is not trusted');
  eq([/<span class="new" title="150 run results not seen yet">99\+<\/span>/.test(h), /<span class="new" title="[^"]*150 run results not seen yet[^"]*">99\+<\/span>/.test(bodies.folded)], [true, true],
    'the count of a task\'s unseen results says what it counts, past 99 too, as does a folded group\'s');
  eq(/\[data-tip\]:disabled\{pointer-events:none\}/.test(V.STYLE), true, 'a greyed-out control with hover text takes no pointer events, so that the page finds it by its box');

  /* ── The page draws the hover text ── */
  const page = V.shell('', 'n', 'x');
  const scripts = [...page.matchAll(/<script nonce="n">([\s\S]*?)<\/script>/g)].map((x) => x[1]);
  eq([scripts.length, /var agentTowerKit = /.test(scripts[0]), scripts[1].includes('acquireVsCodeApi')], [2, true, true], 'the page runs the page kit before its own script');

  /* Just enough of a document: elements with attributes, a box, and closest() by [data-tip]. */
  const el = (attrs, { text = '', box = [0, 0, 20, 20], disabled = false, parent = null, kids = [] } = {}) => {
    const n = { attrs: { ...attrs }, textContent: text, disabled, parentNode: parent, isConnected: true, kids,
      getAttribute: (k) => (k in n.attrs ? n.attrs[k] : null), setAttribute: (k, v) => { n.attrs[k] = String(v); },
      removeAttribute: (k) => { delete n.attrs[k]; }, hasAttribute: (k) => k in n.attrs,
      getBoundingClientRect: () => ({ left: box[0], top: box[1], right: box[2], bottom: box[3], width: box[2] - box[0], height: box[3] - box[1] }),
      closest: (sel) => { for (let x = n; x; x = x.parentNode) if (sel === '[data-tip]' ? x.hasAttribute('data-tip') : false) return x; return null; },
      querySelectorAll: (sel) => (sel === '[data-tip]:disabled' ? n.kids.filter((k) => k.disabled && k.hasAttribute('data-tip')) : []) };
    for (const k of kids) k.parentNode = n;
    return n;
  };
  let all = [];
  const draw = () => {
    const run = el({ title: 'Run now', 'aria-label': 'Run now', 'data-act': 'run' }, { box: [100, 0, 122, 22] });
    const edit = el({ title: 'Edit: Trust this workspace to change scheduled tasks', 'aria-label': 'Edit: Trust this workspace to change scheduled tasks' }, { box: [122, 0, 144, 22], disabled: true });
    const acts = el({ class: 'acts' }, { box: [100, 0, 200, 22], kids: [run, edit] });
    const twist = el({ title: 'Show the latest runs' }, { box: [0, 0, 18, 18] });
    const name = el({ title: 'Morning triage' }, { text: 'Morning triage', box: [20, 0, 90, 20] });
    const count = el({ title: '3 run results not seen yet' }, { text: '3', box: [90, 0, 100, 20] });
    all = [run, edit, acts, twist, name, count];
    return { run, edit, acts, twist, name, count };
  };
  let parts = draw();
  const shown = [];
  let timers = [];
  const handlers = {};
  let under = null;
  const document = {
    getElementById: () => ({ set innerHTML(v) { for (const n of all) n.isConnected = false; parts = draw(); } }),
    querySelector: () => null,
    querySelectorAll: (sel) => (sel === '#body [title]' ? all.filter((n) => n.hasAttribute('title')) : []),
    elementFromPoint: () => under, activeElement: null,
    addEventListener: (k, fn) => { (handlers[k] = handlers[k] || []).push(fn); },
  };
  const window = { addEventListener: (k, fn) => { (handlers[`w:${k}`] = handlers[`w:${k}`] || []).push(fn); } };
  const fire = (k, ev) => { for (const fn of handlers[k] || []) fn(ev); };
  const agentTowerKit = { labels: () => ({ show: (n, t) => shown.push(['show', n, t]), hide: () => shown.push(['hide']) }) };
  new Function('acquireVsCodeApi', 'document', 'window', 'agentTowerKit', 'setTimeout', 'clearTimeout', scripts[1])(
    () => ({ postMessage() {} }), document, window, agentTowerKit,
    (fn) => { timers.push(fn); return timers.length; }, (i) => { timers[i - 1] = null; });
  const later = () => { const t = timers; timers = []; for (const fn of t) if (fn) fn(); };
  const shows = () => shown.filter((x) => x[0] === 'show').map((x) => x[2]);
  const move = (target, x = 5, y = 5) => { under = target; fire('mousemove', { target, clientX: x, clientY: y }); };

  eq([parts.run.getAttribute('title'), parts.run.getAttribute('data-tip'), parts.twist.getAttribute('aria-label'), parts.name.getAttribute('aria-description'),
    parts.count.getAttribute('aria-description')],
  [null, 'Run now', 'Show the latest runs', null, '3 run results not seen yet'],
  'each title is moved to data-tip, so that the browser raises no tooltip of its own; it names an element with no name and describes one whose words say less');
  move(parts.run, 110, 10);
  eq(shows(), [], 'the text does not show the moment the pointer comes onto a button');
  later();
  eq(shows(), ['Run now'], 'it shows once the pointer has rested there');
  eq(V.TIP_MS > 0 && V.TIP_MS <= 600, true, 'after a short rest, as on the Conversations list\'s buttons');
  move(parts.acts, 130, 10);
  eq(shows(), ['Run now', 'Edit: Trust this workspace to change scheduled tasks'],
    'a greyed-out button under the pointer, whose events go to the row under it, shows its text at once after another\'s, found by its box');
  move(parts.acts, 190, 10);
  eq(shown[shown.length - 1], ['hide'], 'off every control, the text goes');
  move(parts.count, 95, 10);
  later();
  eq(shows().pop(), '3 run results not seen yet', 'the count of unseen results shows what it counts');
  fire('pointerdown', {});
  fire('pointerup', {});
  later();
  move(parts.count, 96, 10);
  later();
  eq([shown[shown.length - 1], shows().length], [['hide'], 3], 'a press takes the text away, and it does not come back on the control pressed');
  move(parts.name, 30, 10);
  later();
  eq(shows().pop(), 'Morning triage', 'on another control it shows again');
  move(parts.run, 110, 10);
  eq(shows().pop(), 'Run now', 'at once, coming from one that showed its text');
  under = null;
  fire('w:message', { data: { type: 'body', html: '<p></p>' } });
  eq(shown[shown.length - 1], ['hide'], 'a body drawn with nothing under the pointer takes the text away');
  move(parts.run, 110, 10);
  later();
  const before = parts.run;
  under = null;
  fire('w:message', { data: { type: 'body', html: '<p></p>' } });
  under = parts.run;
  move(parts.run, 110, 10);
  later();
  eq([before === parts.run, shows().pop(), parts.run.getAttribute('data-tip')], [false, 'Run now', 'Run now'], 'a body drawn anew has its titles moved too');
  move(parts.acts, 130, 10);
  document.elementFromPoint = () => parts.edit.parentNode;
  fire('w:message', { data: { type: 'body', html: '<p></p>' } });
  eq(shown.slice(-2).map((x) => x[0] === 'show' ? [x[0], x[1] === parts.edit, x[2]] : x), [['hide'], ['show', true, 'Edit: Trust this workspace to change scheduled tasks']],
    'a body drawn while the text shows puts it on the control now under the pointer');
  fire('mouseout', { relatedTarget: null });
  eq(shown[shown.length - 1], ['hide'], 'and the pointer leaving the view takes it away');
};
