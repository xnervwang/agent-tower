// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The dot of an OpenCode conversation's own card in its Agent map, for test/vscode/chat/run.js, on the run's fake
 * backend (lib/opencode-turns.js), in the picture the pill under the message box shows in the conversation's place
 * (chat/media/agent-map-graph.js, graph-cards.css).
 *   - Its turn over with only a command it left in the background running, the conversation is listed as working in the
 *     background, and its card's dot is a green ring, as its tab rings it.
 *   - While a subagent it started waits on a permission request, the conversation is listed as waiting, and its card's
 *     dot is the red used for a request waiting on you, like the tab's dot, and not the running mark.
 * The request is then allowed, so that the turn ends, and the tab is closed.
 */
const MAP_DIALOG = require('./map-dialog');
const oc = require('./opencode-turns');

const BG = 'md-bg';
const CHILD = 'ses_mdchild0001';
const SUB = { childId: CHILD, title: 'Wait for a go' };
const STARTED = 'Left sleep 600 running in the background.';
const DONE = 'The subagent is done.';

/* The turn that leaves a command running in the background. */
const LEAVE = [
  { type: 'toolCall', id: BG, name: 'bash', input: { command: 'sleep 600', description: 'Wait in the background', run_in_background: true } },
  { type: 'toolResult', id: BG, content: 'Started in the background.', isError: false },
  { type: 'background', id: BG, kind: 'shell', title: 'sleep 600', status: 'running', pid: 0 },
];
/* The turn that ends that command and starts a subagent whose command waits on a permission request. */
const ASK = [
  { type: 'background', id: BG, kind: 'shell', title: 'sleep 600', status: 'done', outcome: 'completed', pid: 0 },
  { type: 'toolCall', id: 'md-task', name: 'task', input: { description: SUB.title, prompt: 'Run sleep 1 once it is allowed.', subagent_type: 'general' } },
  { type: 'subagent', childId: CHILD, title: SUB.title, status: 'running', toolId: 'md-task', event: { type: 'toolCall', id: 'md-step', name: 'bash', input: { command: 'sleep 1', description: 'Wait a second' } } },
  { type: 'toolResult', id: 'md-task', content: `Started the subagent ${CHILD} in the background.`, isError: false },
  { type: 'permission', requestId: 'md-ask', toolId: 'md-step', request: { kind: 'execute', tool: 'bash', summary: 'sleep 1', command: 'sleep 1' }, subagent: SUB },
  { type: 'subagent', childId: CHILD, status: 'running', event: { type: 'toolResult', id: 'md-step', content: '', isError: false } },
  { type: 'subagent', childId: CHILD, status: 'done' },
];

/* In the page: whether the view shows this conversation's card, its dot, and the inks the picture uses for a green
   ring and for a waiting dot. */
function read() {
  const card = document.querySelector('#mapView .mv-canvas .gc-card.gc-me');
  const dot = card && card.querySelector('.gc-dot');
  const ink = (v) => { const p = document.createElement('span'); p.style.color = v; document.body.append(p); const got = getComputedStyle(p).color; p.remove(); return got; };
  const s = dot ? getComputedStyle(dot) : null;
  return {
    open: document.body.classList.contains('map-view') && !!card,
    dot: s ? { cls: [...dot.classList].filter((x) => x.startsWith('gc-dot-')), fill: s.fill, stroke: s.stroke, strokeWidth: s.strokeWidth } : null,
    green: ink('var(--vscode-charts-green, #89d185)'),
    red: ink('var(--vscode-charts-red, #f14c4c)'),
    pending: [...document.querySelectorAll('#log .permission button[data-decision="allowOnce"]')].filter((b) => b.offsetParent !== null).length,
  };
}

/* t: { page, call, ext, check, shot, until } */
async function run(t) {
  const { ext, check, shot, until } = t;
  const c = await oc.open(t);
  if (!c) return;
  const now = () => c.f.evaluate(read);
  const when = (ok, ms = 20000) => until(async () => { const r = await now().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  const activity = async () => {
    const x = ((await ext('return api.test.conversations();').catch(() => [])) || []).find((y) => y && (y.sessionId === c.id || y.id === c.id));
    return x ? x.activity : '';
  };
  const openMap = async () => { await MAP_DIALOG.graph(c.f); return when((r) => r.open && !!r.dot); };
  const shutMap = async () => { await MAP_DIALOG.leave(c.f); await when((r) => !r.open, 10000); };
  try {
    await c.play(LEAVE, STARTED, 'Leave a command running.');
    const left = await c.ended(STARTED);
    check(!!left, 'the turn that leaves a command in the background ends', left || await c.state().catch(() => null));
    const bgActivity = await until(async () => ((await activity()) === 'background' ? 'background' : null), 20000, 200);
    check(bgActivity === 'background', 'with only that command running, the conversation is listed as working in the background, which its tab rings', { activity: await activity() });
    const ringed = await openMap();
    check(!!ringed && ringed.dot.cls.includes('gc-dot-background') && ringed.dot.fill === 'none' && ringed.dot.stroke === ringed.green && parseFloat(ringed.dot.strokeWidth) > 0,
      `then the map's own card has a green ring, ${ringed ? ringed.green : '?'}, as the tab is ringed, not the idle grey`, ringed || await now());
    await shot('opencode-map-me-dot-00-work', { features: ['opencode-map-me-dot'], part: oc.EDITOR,
      expect: "An OpenCode chat tab showing the agent map in the conversation's place: this conversation's card with a small green ring at its top right, and on its right under Started here the card of the background command sleep 600, joined to it by a line. No error is shown." });
    await shutMap();

    await c.play(ASK, DONE, 'Start a subagent that asks.');
    const asking = await until(async () => { const r = await now().catch(() => null); return r && r.pending > 0 && (await activity()) === 'waiting' ? r : null; }, 30000, 200);
    check(!!asking, "while the subagent's request waits, the conversation is listed as waiting, which its tab marks red", { activity: await activity(), page: await now().catch(() => null) });
    const red = await openMap();
    check(!!red && red.dot.cls.includes('gc-dot-needs') && red.dot.fill === red.red,
      `then the map's own card's dot is the red of a request waiting on you, ${red ? red.red : '?'}, like the tab's, and not the running mark`, red || await now());
    await shot('opencode-map-me-dot-01-waiting', { features: ['opencode-map-me-dot'], part: oc.EDITOR,
      expect: "An OpenCode chat tab showing the agent map in the conversation's place: its top bar (Agent map, Show ended), the column of its buttons at the right (a back arrow, the two-cell Graph and Table switch, the dependency graph's mark), under the bar the amber line \"1 request waits for your answer in the conversation.\" with Answer, for the subagent's permission request for sleep 1, and this conversation's card with a small red dot at its top right, the subagent \"Wait for a go\" on its right. No error is shown." });
    await shutMap();
    await c.f.evaluate(() => { const b = [...document.querySelectorAll('#log .permission button[data-decision="allowOnce"]')].find((x) => x.offsetParent !== null); if (b) b.click(); });
    const ended = await c.ended(DONE);
    check(!!ended && ended.errors.length === 0, 'allowed, the turn ends, and the page logged no error', ended || await c.state().catch(() => null));
  } finally {
    await c.close();
  }
}

module.exports = { run };
