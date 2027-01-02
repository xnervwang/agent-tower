// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A scheduled task's whole run history in a tab of the editor area (src/scheduled-tasks/history.js), opened from the
 * history button of the task's row in the Scheduled tasks view (view.js): the button beside the row's others, which a
 * task's being read-only or the window's being untrusted leaves alone; each run drawn as the view draws those under a
 * task's arrow (view.js runOf and runHtml, which both use); the page's First, Previous, Next and Last and its "Page k of
 * n" and count of runs; the pages standing on the count read with the first page, so that a new run reads the first page
 * again and leaves another page where it is; Open Conversation, and the runs shown marked seen; what the page says for a
 * task that is gone and while no host answers; and the window handing the button to it.
 */
const path = require('path');

module.exports = async ({ eq, root, wait }) => {
  const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
  let Hist = null;
  try { Hist = require(path.join(root, 'src', 'scheduled-tasks', 'history.js')); } catch (_) { Hist = null; }
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const H = 3600000;
  const LA = 'America/Los_Angeles';
  const task = (id, name, extra = {}) => ({ format: 1, id, revision: 1, name, machine: 'm-here', tz: LA, schedule: { type: 'cron', cron: '3 9 * * 1-5' },
    target: { kind: 'conversation', key: `claude:${id}-conv`, engine: 'claude', sessionId: `${id}-conv`, cwd: '/w/budget' }, prompt: 'p', ...extra });
  const fresh = { kind: 'new', engine: 'codex', cwd: '/w/budget', settings: {} };
  const run = (n, outcome, extra = {}) => ({ runId: `aaaaaaaaaaa1-${n}`, slot: n, outcome, dispatchedAt: NOW - n * H, endedAt: NOW - n * H + 60000, seen: true, ...extra });
  const item = (t, state = {}, lastRuns = [], unseen = 0) => ({ task: t, state: { status: 'active', ...state }, lastRuns, unseen });
  const ctx = (extra = {}) => ({ now: NOW, folders: ['/w/budget'], machine: 'm-here', trusted: true, background: true, host: { state: 'ok' },
    titleOf: (t) => ({ title: 'Budget desk', sourceId: 'claude-code', sessionId: t.sessionId }), open: new Set(), ...extra });

  /* ── The history button ── */
  const list = { tasks: [
    item(task('aaaaaaaaaaa1', 'Morning triage')),
    item(task('aaaaaaaaaaa2', 'Elsewhere', { machine: 'm-other', machineLabel: 'devbox' })),
  ] };
  const m = V.model(list, ctx());
  const rows = m.groups.flatMap((g) => g.rows);
  eq(rows.map((r) => r.can.history), [true, true], 'every task can show its whole history, one that runs on another machine too');
  const h = V.body(m);
  eq([/data-act="run" data-id="aaaaaaaaaaa1"[^]*data-act="pause" data-id="aaaaaaaaaaa1"[^]*data-act="history" data-id="aaaaaaaaaaa1" title="Show All Runs" aria-label="Show All Runs">[^]*data-act="edit" data-id="aaaaaaaaaaa1"/.test(h),
    /data-act="history" data-id="aaaaaaaaaaa2" title="Show All Runs"/.test(h)], [true, true],
  'its button, Show All Runs, comes after Pause and before Edit, with the row\'s other buttons that show while the pointer is over it');
  const untrusted = V.body(V.model(list, ctx({ trusted: false })));
  eq([/data-act="history" data-id="aaaaaaaaaaa1" title="Show All Runs" aria-label="Show All Runs">/.test(untrusted), /data-act="edit" data-id="aaaaaaaaaaa1" title="Edit: Trust/.test(untrusted)], [true, true],
    'a window that is not trusted shows the history, and changes nothing');
  const gone = V.body(V.model(list, ctx({ host: { state: 'gone' } })));
  eq(/data-act="history" data-id="aaaaaaaaaaa1" title="Show All Runs: The background process is not running, so the runs cannot be read now"[^>]*disabled/.test(gone), true,
    'while no host runs it is greyed out, and gives the reason the view\'s banner gives');
  const mute = V.body(V.model(list, ctx({ host: { state: 'failed', reason: 'no answer' } })));
  eq(/data-act="history" data-id="aaaaaaaaaaa1" title="Show All Runs: The background process does not answer, so the runs cannot be read now"[^>]*disabled/.test(mute), true,
    'while a host runs but does not answer it is greyed out, and says so');

  /* ── One drawing of a run, the view's and the history's ── */
  const newTask = task('aaaaaaaaaaa1', 'Morning triage', { target: fresh });
  const runs = [run(1, 'failed', { reason: 'credentials: token expired', seen: false, conversationKey: 'codex:0000-1' }), run(2, 'done', { summary: 'All green.', catchUp: true, conversationKey: 'codex:0000-2' })];
  const opened = V.body(V.model({ tasks: [item(newTask, {}, runs, 1)] }, ctx({ open: new Set(['aaaaaaaaaaa1']) })));
  const shared = typeof V.runOf === 'function' && typeof V.runHtml === 'function' ? runs.map((r) => V.runHtml(V.runOf(r, newTask, NOW), 'aaaaaaaaaaa1')).join('') : null;
  eq([!!shared, !!shared && opened.includes(`<ol class="runs">${shared}</ol>`)], [true, true], 'the runs under a task\'s arrow are drawn by runOf and runHtml, which the history draws its runs by');
  eq(!!shared && [/<span class="what ok">Done <span class="tag">caught up<\/span><\/span>/.test(shared), /class="open-run" data-run="aaaaaaaaaaa1-2" data-id="aaaaaaaaaaa1"[^>]*>Open Conversation<\/a>/.test(shared),
    /<div class="summary">All green\.<\/div>/.test(shared)], [true, true, true], 'with its time, result, tag, reason, summary and Open Conversation');

  if (!Hist) { eq('history.js', null, 'the history page is there'); return; }

  /* ── The page ── */
  const answer = (over = {}) => Object.assign({ task: newTask, running: false, rows: runs.map((r, i) => Object.assign({ n: 1 }, r, { slot: NOW - (i + 1) * H })), total: 270, anchor: 270, newer: 0, page: 2, pages: 6, size: 50 }, over);
  const pm = Hist.pageModel(answer(), { now: NOW });
  const ph = Hist.pageHtml(pm);
  eq([pm.name, pm.page, pm.pages, pm.total, pm.rows.length, ph.includes(`<ol class="runs">${shared}</ol>`)], ['Morning triage', 2, 6, 270, 2, true],
    'the page shows the task\'s name and its runs, each as the view draws it');
  const pager = (html) => [...html.matchAll(/<button data-page="(\w+)"( disabled)?[^>]*>([^<]+)<\/button>/g)].map((x) => `${x[3]}${x[2] ? ' (off)' : ''}`).slice(0, 4);
  eq([pager(ph), /<span class="where">Page 2 of 6<\/span>/.test(ph), /<span class="count">270 runs<\/span>/.test(ph)], [['First', 'Previous', 'Next', 'Last'], true, true],
    'with First, Previous, Next and Last, which page it is of how many, and how many runs there are');
  eq(pager(Hist.pageHtml(Hist.pageModel(answer({ page: 1 }), { now: NOW }))), ['First (off)', 'Previous (off)', 'Next', 'Last'], 'the first page has no First or Previous');
  eq(pager(Hist.pageHtml(Hist.pageModel(answer({ page: 6 }), { now: NOW }))), ['First', 'Previous', 'Next (off)', 'Last (off)'], 'the last no Next or Last');
  eq(/<span class="count">2,034 runs · 3 newer<\/span>/.test(Hist.pageHtml(Hist.pageModel(answer({ total: 2037, anchor: 2034, newer: 3, page: 3, pages: 41 }), { now: NOW }))), true,
    'a page read while new runs came says how many are newer than its pages');
  eq(/<p class="runs none">No runs yet\.<\/p>/.test(Hist.pageHtml(Hist.pageModel(answer({ rows: [], total: 0, anchor: 0, page: 1, pages: 1 }), { now: NOW }))), true, 'a task that never ran says so');
  eq(/This task was deleted\./.test(Hist.pageHtml(Hist.pageModel({ refused: 'there is no such task' }, { now: NOW, name: 'Morning triage' }))), true, 'nor one that was deleted');
  const goneHtml = Hist.pageHtml(Hist.pageModel({ gone: true }, { now: NOW, name: 'Morning triage' }));
  eq([/The background process is not running, so the runs cannot be read\./.test(goneHtml), /<button data-page="again">Try Again<\/button>/.test(goneHtml)], [true, true], 'while no host answers it says so, with Try Again');
  eq(/<h1>Morning triage<\/h1>/.test(ph), true, 'the task\'s name heads the page');

  /* ── The tab ── */
  const panels = [];
  const fakeVscode = { ViewColumn: { Active: -1 }, window: { createWebviewPanel: (type, title, col, opts) => {
    const p = { type, title, opts, revealed: 0, disposed: false, posted: [], got: null, gone: [],
      webview: { html: '', cspSource: 'x', postMessage: (msg) => { p.posted.push(msg); return true; }, onDidReceiveMessage: (fn) => { p.got = fn; } },
      reveal: () => { p.revealed++; }, onDidDispose: (fn) => { p.gone.push(fn); }, dispose: () => { p.disposed = true; for (const fn of p.gone) fn(); } };
    panels.push(p);
    return p;
  } } };
  const asked = [], seen = [], keys = [];
  let total = 270;
  const client = {
    history: async (id, page, anchor) => {
      asked.push([page, anchor]);
      const at = anchor > 0 && anchor <= total ? anchor : total;
      const pages = Math.ceil(at / 50);
      const p = Math.min(pages, Math.max(1, page));
      return answer({ page: p, pages, total, anchor: at, newer: total - at, rows: [run(p * 10 + 1, 'done', { seen: p !== 1, conversationKey: 'codex:0000-1' })] });
    },
    markSeen: async (id, runIds) => { seen.push(runIds); return {}; },
  };
  const tab = Hist.createHistory({ vscode: fakeVscode, client, now: () => NOW, say: () => {}, openKey: async (k) => { keys.push(k); } });
  const it = item(newTask);
  tab.open(it);
  await wait(30);
  const p = panels[0];
  eq([panels.length, p && p.type, p && p.title, p && p.opts.retainContextWhenHidden, asked], [1, 'agentTower.scheduledTaskHistory', 'Runs of "Morning triage"', true, [[1, 0]]],
    'Show All Runs opens a tab of the editor area that keeps its page while hidden, and reads the first page');
  eq([/<h1>Morning triage<\/h1>/.test(p.webview.html), seen], [true, [['aaaaaaaaaaa1-11']]], 'it shows it, and marks seen the runs of it nobody had seen');
  tab.open(it);
  eq([panels.length, p.revealed], [1, 1], 'a second Show All Runs brings the same tab to the front');
  const say = async (msg) => { p.got(msg); await wait(30); };
  await say({ type: 'page', to: 'next' });
  eq(asked[asked.length - 1], [2, 270], 'Next reads page 2, standing on the count the first page was read at');
  total = 273;
  tab.changed('aaaaaaaaaaa1');
  await wait(30);
  eq(asked.length, 2, 'a new run leaves page 2 as it is');
  await say({ type: 'page', to: 'next' });
  eq(asked[asked.length - 1], [3, 270], 'and Next goes on from it with the same count');
  await say({ type: 'page', to: 'last' });
  eq(asked[asked.length - 1], [6, 270], 'Last reads the last page of that count');
  const body = p.posted[p.posted.length - 1];
  eq([body.type, body.top, /<span class="count">270 runs · 3 newer<\/span>/.test(body.html)], ['body', true, true], 'a page read goes to the tab from its top, and says how many runs are newer');
  await say({ type: 'page', to: 'first' });
  eq(asked[asked.length - 1], [1, 0], 'First reads the first page afresh');
  const before = asked.length;
  tab.changed('aaaaaaaaaaa1');
  tab.changed('bbbbbbbbbbb1');
  await wait(30);
  const last = p.posted[p.posted.length - 1];
  eq([asked.length - before, asked[asked.length - 1], last.top], [1, [1, 0], false], 'on the first page a new run of its task reads it again, where the user had scrolled to; another task\'s does not');
  await say({ type: 'openRun', runId: 'aaaaaaaaaaa1-11' });
  eq(keys, ['codex:0000-1'], 'Open Conversation opens the conversation the run started');
  tab.dispose();
  eq([p.disposed, tab.isOpen('aaaaaaaaaaa1')], [true, false], 'and the tabs close with the window\'s scheduled tasks');

  /* ── The window hands the button over ── */
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  fake.fresh(root);
  const { vscode, control } = fake.create();
  const made = [];
  vscode.window.createWebviewPanel = (type, title) => { const x = { type, title, webview: { html: '', cspSource: 'x', postMessage() { return true; }, onDidReceiveMessage() {} }, reveal() {}, onDidDispose() {}, dispose() {} }; made.push(x); return x; };
  const undo = fake.install(vscode);
  try {
    control.state.config['agentTower.chat.scheduledTasks'] = true;
    const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
    const ops = [];
    const link = () => ({ running: async () => true, onConnect: () => ({ dispose() {} }), onModuleEvent: () => ({ dispose() {} }), dispose() {},
      module: async (name, args) => { ops.push(name); return name === 'schedules.list' ? { tasks: [item(task('aaaaaaaaaaa1', 'Morning triage'))] } : name === 'schedules.history' ? answer({ page: 1, rows: [] }) : {}; } });
    const w = W.create({ vscode, context: { globalState: fake.memento() }, say: () => {}, trusted: () => false, folders: () => ['/w/budget'], rows: () => [], others: () => [],
      front: () => ({}), link, base: path.join(root, 'test', '.no-such-base'), now: () => NOW, machine: 'm-here', stopped: () => false, autostart: null });
    await w.refresh();
    await w.act({ type: 'act', act: 'history', id: 'aaaaaaaaaaa1' });
    await wait(30);
    eq([made.map((x) => [x.type, x.title]), ops.includes('schedules.history')], [[['agentTower.scheduledTaskHistory', 'Runs of "Morning triage"']], true],
      'the view\'s history button opens the task\'s tab, in a window that is not trusted too');
    w.dispose();
  } finally { undo(); }
};
