// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Pictures of the conversation dependency graph tab and the chat pages' agent map view (prototype), shots of
 * test/vscode/readme-shots.js, whose header says what a shot is and what the context `t` gives.
 *
 * prepare() leaves made-up conversations beside the demo ones: plans of Claude Code conversations that have no
 * transcript, a supervisor that manages the demo conversations, and the window entry of another VS Code window that
 * shows two of the made-up ones. The demo Claude Code and Codex conversations get rows that wait on them, on the user
 * and on each other; the OpenCode one gets its rows once the window has copied OpenCode's plans over. The other modules'
 * pictures must show none of it (the supervisor leads the conversation the README's first picture makes a supervisor),
 * so the module is `alone`: its shots are taken in a run of their own.
 */
const fs = require('fs');
const path = require('path');

const id = (n) => `5a5a5a5a-0001-4000-8000-${String(n).padStart(12, '0')}`;
const SUP = id(1);
const REVIEW = id(2);
const FLAKY = id(3);
const FOLDED = [id(4), id(5), id(6), id(7)];
const OTHER_WINDOW = 'billing-api';

const claudePlans = (home) => path.join(home, '.claude', 'plugins', 'data', 'agent-work-plan-agent-tower');
const codexPlans = (home) => path.join(home, '.codex', 'plugins', 'data', 'agent-work-plan-agent-tower');
const iso = (agoMin = 5) => new Date(Date.now() - agoMin * 60e3).toISOString();
const row = (title, state, extra = {}) => Object.assign({ title, state, opened: iso(90), since: iso(20) }, extra);
const waitOn = (title, key, awaitsTitle) => row(title, 'waiting', { waitingOn: 'session', awaits: { session: key, title: awaitsTitle } });
const askYou = (title, question) => row(title, 'waiting', { waitingOn: 'user', question, asked: iso(10) });
const write = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data, null, 2)); };
/* Adds `rows` to the plan in `file`, or starts one. */
function addRows(file, rows, title = '') {
  let plan = { nodes: [] };
  try { plan = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { plan = { title, nodes: [] }; }
  plan.nodes = (plan.nodes || []).concat(rows);
  write(file, plan);
}
const titled = (home, key, title) => write(path.join(claudePlans(home), `${key}.title.json`), { format: 1, title, by: 'user', at: Date.now() });
const replied = (home, key, reply) => write(path.join(claudePlans(home), `${key}.reply.json`), { format: 1, at: Date.now() - 120e3, reply });

let demoKeys = null;

function prepare(demo) {
  const home = demo.home;
  const cl = demo.claude[0], cx = `codex:${demo.codex[0]}`;
  const oc = (demo.opencode || []).map((x) => `opencode:${x}`);
  demoKeys = { cl, cx, oc };
  const plans = claudePlans(home);
  write(path.join(plans, `${SUP}.json`), { title: 'Release supervisor', nodes: [
    askYou('Release 0.4.0', 'Tag 0.4.0 today, or wait for the CSV export review?'),
    askYou('Changelog wording', 'Keep the changelog to one line per fix?'),
    waitOn('CSV export lands', cl, 'Add CSV export'),
    row('Watch the importer fix', 'doing'),
  ] });
  titled(home, SUP, 'Release supervisor');
  replied(home, SUP, 'Two decisions are yours; the rest is moving.\n\nThe export review is waiting on the exporter.');
  write(path.join(plans, `${REVIEW}.json`), { title: 'Review: currency rounding', nodes: [
    waitOn('Exporter writes amounts as strings', cl, 'Add CSV export'),
    row('Read the rounding tests', 'doing'),
  ] });
  titled(home, REVIEW, 'Review: currency rounding');
  replied(home, REVIEW, 'Rounding is right; I need the exporter to write amounts as strings before I sign off.');
  write(path.join(plans, `${FLAKY}.json`), { title: 'Fix flaky date test', nodes: [row('Pin the clock in test_dates.py', 'doing')] });
  titled(home, FLAKY, 'Fix flaky date test');
  replied(home, FLAKY, 'The test reads the wall clock at midnight UTC; pinning it now.');
  const folded = [['Docs site refresh', [row('Rebuild the screenshots', 'doing')]], ['Budget alerts', [askYou('Alert channel', 'Send alerts by email or only in the app?')]],
    ['Import from OFX', [row('Parse the sample bank file', 'doing')]], ['Speed up reports', [row('Profile the monthly report', 'doing')]]];
  folded.forEach(([title, nodes], i) => { write(path.join(plans, `${FOLDED[i]}.json`), { title, nodes }); titled(home, FOLDED[i], title); });
  /* The demo conversations' own rows. */
  addRows(path.join(plans, `${cl}.json`), [
    row('Write the CSV exporter', 'doing'),
    waitOn('Rounding sign-off', REVIEW, 'Review: currency rounding'),
    waitOn('Rounding of negative refunds', REVIEW, 'Review: currency rounding'),
    askYou('Column order', 'Put the date column first in the CSV?'),
    row('Which importer branch to rebase on', 'waiting', { waitingOn: 'session' }),
  ]);
  addRows(path.join(codexPlans(home), `${demo.codex[0]}.json`), [waitOn('Reuse the CSV writer', cl, 'Add CSV export'), row('Wire the report command', 'doing')]);
  /* The supervisor manages the demo conversations. */
  const manages = [cl, cx, ...oc];
  write(path.join(home, '.agent-work-plan', 'supervisors', 'stewards.json'), { version: 5, rev: 1,
    stewards: { [SUP]: { manages, names: {}, at: Date.now(), title: 'Release supervisor', since: Object.fromEntries(manages.map((k) => [k, Date.now() - 3600e3])) } },
    leads: Object.fromEntries(manages.map((k) => [k, { lead: SUP, term: 1, at: Date.now() - 3600e3, why: 'first' }])) });
  otherWindow(home);
}

/* The entry of another VS Code window showing the supervisor and the review, kept fresh while the pictures are taken. */
function otherWindow(home) {
  write(path.join(claudePlans(home), 'windows', `${process.pid}.json`), { pid: process.pid, at: Date.now(), name: OTHER_WINDOW, folders: [], sessions: [SUP, REVIEW] });
}

const graphFrame = (t, ms = 30000) => t.frame(() => !!document.getElementById('graph') && document.querySelectorAll('#graph .gc-card').length > 2, ms);

/* The chat tabs' group is locked, so the graph opens in a group beside it; that group is made the whole editor area once. */
let maximized = false;
async function openGraph(t) {
  otherWindow(t.demo.home);
  await t.exec('agentTower.openDependencyGraph');
  const f = await graphFrame(t);
  if (!f) t.log('depgraph: the graph tab drew nothing in 30 s');
  if (!maximized) { maximized = true; await t.exec('workbench.action.toggleMaximizeEditorGroup').catch((e) => t.log(`depgraph: maximize: ${e.message}`)); await t.sleep(800); if (f) await f.click('#fit').catch(() => {}); }
  await t.sleep(1500);
  return f;
}

/* The window's colour theme, by name; resolves once it is set. */
const theme = (t, name) => t.call("await vscode.workspace.getConfiguration('workbench').update('colorTheme', arg, vscode.ConfigurationTarget.Global); return true;", name)
  .then(() => t.sleep(1500), (e) => t.log(`depgraph: theme ${name}: ${e.message}`));
const LIGHT = 'Default Light Modern';
const DARK = 'Default Dark Modern';
/* Closes the graph tab, so that a chat page has the editor area to itself. */
const closeGraph = (t) => t.call(`for (const g of vscode.window.tabGroups.all) for (const tab of g.tabs) {
  if (tab.input && tab.input.viewType && String(tab.input.viewType).includes('agentTower.dependencyGraph')) await vscode.window.tabGroups.close(tab);
} return true;`).catch((e) => t.log(`depgraph: closing the graph: ${e.message}`));

const shots = [
  {
    /* The demo conversations open in this window, then the graph tab. */
    /* The handbook's picture of the tab (docs/conversations.md). */
    name: 'conversations-dependencies',
    async arrange(t) {
      await t.sideTo(380);
      await t.open('claude');
      await t.open('opencode', 0);
      /* OpenCode's plans are there once the window has copied them over. */
      addRows(path.join(t.demo.home, '.agent-tower-chat', 'plans', `${t.demo.opencode[0]}.json`), [waitOn('Flaky date test fixed', FLAKY, 'Fix flaky date test'), row('Leave refunds out of the top list', 'doing')]);
      await t.open('codex');
      /* Codex's tab closed: its conversation goes on in Agent Tower's background process. */
      await t.exec('workbench.action.closeActiveEditor');
      /* The session list and the graph see the closed tab at their next look, every 15 s. */
      await t.sleep(20000);
      await openGraph(t);
      await t.sleep(2500);
    },
    area: (t) => t.editor(),
  },
  {
    /* A click on the supervisor shows its card. */
    name: 'depgraph-card',
    async arrange(t) {
      const f = await openGraph(t);
      if (f) await f.click(`#graph .gc-card[data-key="${SUP}"]`).catch((e) => t.log(`depgraph-card: ${e.message}`));
      await t.sleep(800);
    },
    area: (t) => t.editor(),
    async restore(t) { const f = await graphFrame(t, 5000); if (f) await f.click(`#graph .gc-card[data-key="${SUP}"]`).catch(() => {}); },
  },
  {
    /* Show all: the folded conversations on an outer ring. */
    name: 'depgraph-all',
    async arrange(t) {
      const f = await openGraph(t);
      if (f) { await f.check('#all').catch((e) => t.log(`depgraph-all: ${e.message}`)); await t.sleep(1500); await f.click('#fit').catch(() => {}); }
      await t.sleep(800);
    },
    area: (t) => t.editor(),
    async restore(t) { const f = await graphFrame(t, 5000); if (f) await f.uncheck('#all').catch(() => {}); await t.sleep(800); },
  },
  {
    /* The graph in a light theme. */
    name: 'depgraph-tab-light',
    async arrange(t) { await theme(t, LIGHT); const f = await openGraph(t); if (f) await f.click('#fit').catch(() => {}); await t.sleep(800); },
    area: (t) => t.editor(),
    async restore(t) { await theme(t, DARK); },
  },
  {
    /* The Conversations list with the counts on its rows. */
    name: 'depgraph-list',
    async arrange(t) {
      if (maximized) { maximized = false; await t.exec('workbench.action.toggleMaximizeEditorGroup').catch(() => {}); }
      await t.list();
      await t.sleep(16000);
    },
    area: (t) => t.sidebar(),
  },
];

/* Shows the agent map view on chat page `f`: by the pill under the message box where it shows, or else as the extension
   shows it when the dependency graph asks for this conversation on its map (chat-panel.js wantMap, 'mapView'). */
const showMap = (f) => f.evaluate(() => {
  if (document.body.classList.contains('map-view')) return true;
  const bg = document.getElementById('background');
  const pill = bg && !bg.hidden ? bg.querySelector(':scope > summary') : null;
  if (pill) pill.click(); else window.postMessage({ type: 'mapView', on: true }, '*');
  return true;
}).catch(() => false);

/* The agent map view of each kind of chat page. */
for (const kind of ['claude', 'codex', 'opencode']) {
  shots.push({
    /* The Claude Code page's is the handbook's picture of the view (docs/chat.md). */
    name: kind === 'claude' ? 'chat-agent-map-view' : `depgraph-map-${kind}`,
    async arrange(t) {
      await closeGraph(t);
      const f = await t.open(kind, 0);
      if (!f) { t.log(`depgraph-map-${kind}: the page did not open`); return; }
      await t.sleep(1500);
      if (!(await showMap(f))) t.log(`depgraph-map-${kind}: the page did not take the map view`);
      await t.sleep(3000);
    },
    area: (t) => t.editor(),
    async restore(t) { await t.exec('workbench.action.closeActiveEditor').catch(() => {}); await t.sleep(800); },
  });
}

/* The Claude Code page's agent map view in a light theme. */
shots.push({
  name: 'depgraph-map-claude-light',
  async arrange(t) {
    await theme(t, LIGHT);
    const f = await t.open('claude', 0);
    if (!f) { t.log('depgraph-map-claude-light: the page did not open'); return; }
    await t.sleep(1500);
    await showMap(f);
    await t.sleep(3000);
  },
  area: (t) => t.editor(),
  async restore(t) { await theme(t, DARK); await t.exec('workbench.action.closeActiveEditor').catch(() => {}); },
});

module.exports = { shots, prepare, alone: true, keys: () => demoKeys };
