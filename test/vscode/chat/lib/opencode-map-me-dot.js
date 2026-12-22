// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The dot of an OpenCode conversation's own row in its Agent map, for test/vscode/chat/run.js, on the run's fake backend
 * (lib/opencode-turns.js): its tab's dot (chat/media/chat.js meDot).
 *   - Its turn over with only a command it left in the background running, the conversation is listed as working in the
 *     background, and its row's dot is the green ring of the tab marks, the same ring the tab shows. The command's row
 *     under Work left running is aligned with the conversation's row, as the Claude Code panel's background task stands
 *     under its main agent: the command row's chevron ends where the conversation's does, its time, where it has one,
 *     just before it, and its dot is on the same line down as the conversation's.
 *   - While a subagent it started waits on a permission request, the conversation is listed as waiting, and its row's
 *     dot is the red used for a request waiting on you, like the tab's dot, and not the running mark.
 * The request is then allowed, so that the turn ends, and the tab is closed.
 */
const MAP_DIALOG = require('./map-dialog');
const oc = require('./opencode-turns');

const GREEN = 'rgb(34, 197, 94)';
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

/* In the page: whether the map's dialog is open, its own row's dot, with the inks used for a ring and for a waiting dot,
   and where its rows stand. */
function read() {
  /* The map's rows, where they stand on the page: this conversation's and each background task's under Work left
     running, by its title: the horizontal middle of its dot, the right edge of its chevron and the right edge of its
     time. */
  function rowsOf(dlg) {
    const at = (row) => {
      if (!row) return null;
      const box = (sel) => { const n = row.querySelector(sel); if (!n) return null; const r = n.getBoundingClientRect(); return r.width || r.height ? r : null; };
        /* Its time is null where the row shows none. */
      const dot = box('.map-line > .map-dot'), go = box(':scope > .map-go'), nums = box(':scope > .map-nums');
      const r2 = (v) => Math.round(v * 100) / 100;
      const name = row.querySelector('.map-name');
      return { title: name ? name.textContent : '', dot: dot ? r2((dot.left + dot.right) / 2) : null, go: go ? r2(go.right) : null, nums: nums ? r2(nums.right) : null,
        left: r2(row.getBoundingClientRect().left), right: r2(row.getBoundingClientRect().right) };
    };
    return { me: at(dlg.querySelector('.map-main')), work: [...dlg.querySelectorAll('.map-work .map-card.map-row')].map(at) };
  }
  const dlg = document.querySelector('#background .map-dialog');
  const dot = dlg && dlg.querySelector('.map-main .map-dot');
  const ink = (v) => { const p = document.createElement('span'); p.style.color = v; document.body.append(p); const got = getComputedStyle(p).color; p.remove(); return got; };
  const s = dot ? getComputedStyle(dot) : null;
  /* The ring: an inset shadow, the way claude-map-states.css draws this conversation's ring, or else the border. */
  const shadow = s && /^(.+?)\s+0px\s+0px\s+0px\s+([\d.]+)px\s+inset$/.exec(s.boxShadow);
  return {
    open: !!dlg,
    dot: s ? { cls: [...dot.classList].filter((x) => x.startsWith('dot-')), fill: s.backgroundColor, ring: shadow ? shadow[1] : s.borderTopColor, ringWidth: shadow ? `${shadow[2]}px` : s.borderTopWidth } : null,
    red: ink('var(--vscode-charts-red, #ef4444)'),
    pending: [...document.querySelectorAll('#log .permission button[data-decision="allowOnce"]')].filter((b) => b.offsetParent !== null).length,
    rows: dlg ? rowsOf(dlg) : null,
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
  const openMap = async () => { await MAP_DIALOG.open(c.f); return when((r) => r.open && !!r.dot); };
  const shutMap = async () => { await c.f.evaluate(() => { const x = document.querySelector('#background .map-close'); if (x) x.click(); }); await when((r) => !r.open, 10000); };
  try {
    await c.play(LEAVE, STARTED, 'Leave a command running.');
    const left = await c.ended(STARTED);
    check(!!left, 'the turn that leaves a command in the background ends', left || await c.state().catch(() => null));
    const bgActivity = await until(async () => ((await activity()) === 'background' ? 'background' : null), 20000, 200);
    check(bgActivity === 'background', 'with only that command running, the conversation is listed as working in the background, which its tab rings', { activity: await activity() });
    const ringed = await openMap();
    check(!!ringed && ringed.dot.cls.includes('dot-background') && ringed.dot.ring === GREEN && parseFloat(ringed.dot.ringWidth) > 0,
      `then the map's own row is ringed in the tab marks' green, ${GREEN}, as the tab is, not the idle grey`, ringed || await now());
    const rows = ringed && ringed.rows;
    const task = rows && (rows.work.find((w) => /sleep 600/.test(w.title)) || rows.work[0]);
    check(!!task && !!rows.me && task.go != null && rows.me.go != null && Math.abs(task.go - rows.me.go) <= 1 && task.dot != null && rows.me.dot != null
      && Math.abs(task.dot - rows.me.dot) <= 1 && (task.nums == null || task.nums < task.go - 16),
      "the command's row under Work left running is aligned with the conversation's row: its chevron ends where the conversation's does, its dot is straight below the conversation's, and its time is just before its chevron",
      rows);
    await shot('opencode-map-me-dot-00-work', { features: ['opencode-map-me-dot'], part: oc.EDITOR,
      expect: "An OpenCode chat tab with the Agent map open near its top: this conversation's row with a green ring and a chevron at its right, then under the heading WORK LEFT RUNNING the row of the background command sleep 600, its dot below the ring and its chevron directly below the conversation's chevron, as wide as the conversation's row. No error is shown." });
    await shutMap();

    await c.play(ASK, DONE, 'Start a subagent that asks.');
    const asking = await until(async () => { const r = await now().catch(() => null); return r && r.pending > 0 && (await activity()) === 'waiting' ? r : null; }, 30000, 200);
    check(!!asking, "while the subagent's request waits, the conversation is listed as waiting, which its tab marks red", { activity: await activity(), page: await now().catch(() => null) });
    const red = await openMap();
    check(!!red && red.dot.cls.includes('dot-waiting') && red.dot.fill === red.red,
      `then the map's own row's dot is the red of a request waiting on you, ${red ? red.red : '?'}, like the tab's, and not the running mark`, red || await now());
    await shot('opencode-map-me-dot-01-waiting', { features: ['opencode-map-me-dot'], part: oc.EDITOR,
      expect: "An OpenCode chat tab with the Agent map open near its top: this conversation's row with a red dot, and under it the subagent \"Wait for a go\" that needs input. Behind it, dimmed, the agent map view in the conversation's place: its top bar (Agent map, Show ended), the column of its buttons at the right (a back arrow, a list, the dependency graph's mark) and under the bar the amber line \"1 request waits for your answer in the conversation.\" with Answer, for the subagent's permission request for sleep 1, which waits in the conversation the view covers. No error is shown." });
    await shutMap();
    await c.f.evaluate(() => { const b = [...document.querySelectorAll('#log .permission button[data-decision="allowOnce"]')].find((x) => x.offsetParent !== null); if (b) b.click(); });
    const ended = await c.ended(DONE);
    check(!!ended && ended.errors.length === 0, 'allowed, the turn ends, and the page logged no error', ended || await c.state().catch(() => null));
  } finally {
    await c.close();
  }
}

module.exports = { run };
