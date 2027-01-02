// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * bottom-stack: where the parts at the foot of a chat page stand as its log scrolls, takes in new rows and is narrowed,
 * for test/vscode/chat/run.js, on a Claude Code page (the stand-in claude program), a Codex page (the stand-in
 * app-server), an OpenCode page and an Antigravity page (the stand-in agy), each in an editor tab. The parts: a request
 * waiting for its answer (a command's approval, a plan to accept, a question), the messages queued behind the turn, the
 * plan bar and the message box. The Claude Code panel holds its request in the stack over its message box, out of its
 * transcript, which ends with the prompts it holds and then room as high as that stack: the request never moves as the
 * transcript scrolls, and the queued prompts end over it.
 *
 * Each page is sent made-up conversations of TURNS turns of long replies, as the extension sends them
 * (chat/src/ui/view-model.js), whose last turn waits on one of ASKS with one and then three messages queued behind it,
 * and the plan bar over the message box. On pages about 700 and 300 pixels wide, for each of them:
 *   BS1 at the log's end, 40px short of it, 200px short of it and in its middle, the request stands where it stood;
 *   BS2 at the log's end the queued messages and the working line end over the request (over the bottom bar when the
 *       request waits there), none of them under it, and the last of them shows whole; on a Codex page, whose queue is
 *       in the bar over the message box as on Codex's own page (lib/cx-queue-dock.js), the working line ends over the
 *       request and the queued messages are in the bar, clear of it: under one in the log, over one that waits in
 *       the bar over the box;
 *   BS3 the request stands clear of the message box and the plan bar, and is whole on the page under its header: one in
 *       the log over the bar and all it holds, one in the bar over the box (or a Codex page's Work locally);
 *   BS4 the plan bar stands where it stood at each of those places, clear of the message box;
 *   BS5 with the log at its end, a call's row and one more queued message come in: the request stays where it stood,
 *       and the new row and the queued messages end over it, the last of them whole (on a Codex page the new row over
 *       it and the queued messages in the bar clear of it, a request in the log moving with the bar's top as the
 *       queue in the bar grows);
 *   BS6 two commands' approvals waiting at once, one message queued: at the log's end the two requests stand one over
 *       the other, neither over the other's part, the queued message over both. A page that shows one request at a
 *       time, as the Codex page holds the next one back (media/codex-timeline.js holdAsk), shows one, the message
 *       under it in the bar;
 *   BS7 on an OpenCode and an Antigravity page, whose questions wait in the log with the requests, a question and then a
 *       command's approval waiting at once: the approval is the one the keys answer, the one drawn lit and the one held
 *       over the box, as the Claude Code panel shows one request at a time and its keys answer that one. At the log's
 *       end it stands over the question, neither over the other's part; with the log scrolled to its top it stands over
 *       the box, whole on the page; its first answer is lit; 1 with the focus on the question's Cancel answers no
 *       request, and 1 from the message box answers the approval.
 * The extension sends a page its conversation's own head with each post of what changed (src/ui/chat-panel.js flush),
 * whatever view a step has put up; on a Codex page the engine's first look at what its idle conversation still waits
 * for brings one about ten seconds after the page opens (src/engines/codex/pending.js). That head has no queue, so the
 * view it comes over loses its queued messages: a view not drawn within its time is sent again, at most UPDATES times,
 * and how many times it took is noted; so are the places read again on a view sent again where the queue changed
 * between two of their reads. At each width BS6 sends such a head itself once its view is drawn (ownHead), so that the
 * reading again is done on every run, not only where the engine's look comes at that moment.
 * Where each part stood is noted with the numbers it was read at. Pictures: the Claude Code page with its approval and
 * three messages queued, 200px short of the log's end, at each width. The layout is put back as it was.
 */
const path = require('path');
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const { agentPages } = require('./tower-notice-look');
const agy = require('./agy');

const EDITOR = '#workbench\\.parts\\.editor';
const TURNS = 30;
const WIDTHS = [700, 300];
const FIT = 24;
const ASKS = ['approval', 'plan', 'question'];
const QUEUES = [1, 3];
/* How far a part may move, in CSS pixels, and still stand where it stood. */
const STILL = 1;
const NEAR = 0.5;
/* Where the log is read: its end, short of it by these many pixels, and its middle. */
const PLACES = ['end', 40, 200, 'middle'];
/* How many times the view of BS5 is sent before the step gives up on its being drawn. */
const UPDATES = 3;
const PLAN = '## Plan\n\n1. Split the parser into a reader and a checker.\n2. Stream files over 5 MB.\n3. Update the docs.';
const PLAN_BAR = Object.freeze({
  total: 3, done: 1, questions: 0, counts: { doing: 1, todo: 1, done: 1 }, current: { number: '2', title: 'Split the parser' },
  open: [{ number: '2', title: 'Split the parser', state: 'doing', depth: 1 }, { number: '3', title: 'Update the docs', state: 'todo', depth: 1 }],
});
const QUEUED = Object.freeze([
  'Also update the changelog once the build is done.',
  'Sent by the supervisor "Lead planner" (claude:00000000-0000-4000-8000-0000000000b1) for the user:\nKeep the old parser behind a flag until the docs are out.',
  'Then run the slow tests as well, and tell me how long they took.',
  'One more: note the parser\'s new limits in the release notes.',
]);
const REPLY = (i) => [`Part ${i + 1} reads one line of the file at a time and keeps the line's number for the errors it reports.`,
  'It hands each line to the checker, which looks at its fields in order and stops at the first one that does not parse, so that the error names the field the user has to fix rather than the last one read.',
  'Nothing in this part allocates per line: the buffer is reused, and a line longer than the buffer is read in pieces that the checker sees as one.'].join('\n\n');

/* The events of a conversation of `engine` whose last turn waits on `ask` (one of ASKS, or 'two': two commands'
   approvals, each after its call; 'none' for a turn that runs on with no request) with the first `queued` of QUEUED
   behind it, and `more` call rows after the request. */
function eventsOf(engine, ask, queued, now, more = 0) {
  const at = (s) => now - 3600000 + s * 1000;
  const ev = [];
  for (let i = 0; i < TURNS; i++) {
    const t0 = i * 20;
    ev.push({ type: 'userMessage', text: `Look at part ${i + 1} of the parser and say what it does.`, at: at(t0) },
      { type: 'turnStart', turnId: `bs-${i}`, at: at(t0) },
      { type: 'text', delta: REPLY(i), at: at(t0 + 2) },
      { type: 'turnEnd', turnId: `bs-${i}`, reason: 'endTurn', at: at(t0 + 3) });
  }
  const t0 = TURNS * 20;
  const bash = engine === 'claude' ? 'Bash' : 'bash';
  ev.push({ type: 'userMessage', text: 'Run the tests, then tell me what failed.', at: at(t0) }, { type: 'turnStart', turnId: 'bs-last', at: at(t0) });
  if (ask === 'approval') {
    ev.push({ type: 'toolCall', id: 'bs-call', name: bash, input: { command: 'npm test', description: 'Run the tests' }, at: at(t0 + 1) },
      { type: 'permission', requestId: 'bs-req', toolId: 'bs-call', at: at(t0 + 2), request: { kind: 'command', tool: bash, command: 'npm test', summary: 'Run the tests' } });
  } else if (ask === 'two') {
    for (const [k, command] of [['a', 'npm test'], ['b', 'npm run lint']]) {
      ev.push({ type: 'toolCall', id: `bs-call-${k}`, name: bash, input: { command, description: `Run ${command}` }, at: at(t0 + 1) },
        { type: 'permission', requestId: `bs-req-${k}`, toolId: `bs-call-${k}`, at: at(t0 + 2), request: { kind: 'command', tool: bash, command, summary: `Run ${command}` } });
    }
  } else if (ask === 'mixed') {
    ev.push({ type: 'question', requestId: 'bs-ask', message: 'Which tests should run first?', at: at(t0 + 1),
      schema: { type: 'object', properties: { first: { type: 'string', title: 'Which tests should run first?', enum: ['The parser tests', 'The checker tests'] } }, required: ['first'] } },
    { type: 'toolCall', id: 'bs-call', name: bash, input: { command: 'npm test', description: 'Run the tests' }, at: at(t0 + 2) },
    { type: 'permission', requestId: 'bs-req', toolId: 'bs-call', at: at(t0 + 3), request: { kind: 'command', tool: bash, command: 'npm test', summary: 'Run the tests' } });
  } else if (ask === 'plan') {
    ev.push({ type: 'permission', requestId: 'bs-plan', at: at(t0 + 1), request: { kind: 'other', tool: 'ExitPlanMode', summary: 'Accept this plan?', plan: PLAN } });
  } else if (ask !== 'none') {
    ev.push({ type: 'question', requestId: 'bs-ask', message: 'Which tests should run first?', at: at(t0 + 1),
      schema: { type: 'object', properties: { first: { type: 'string', title: 'Which tests should run first?', enum: ['The parser tests', 'The checker tests'] } }, required: ['first'] } });
  }
  for (let k = 0; k < more; k++) {
    ev.push({ type: 'toolCall', id: `bs-more-${k}`, name: engine === 'claude' ? 'Read' : 'read', input: { file_path: `docs/part-${k + 1}.md` }, at: at(t0 + 3 + k) });
  }
  const words = QUEUED.slice(0, queued);
  if (engine === 'codex') {
    if (words.length) ev.push({ type: 'queue', items: words.map((text, i) => ({ id: `bs-q${i}`, text, mine: true })) });
  } else {
    for (const text of words) ev.push({ type: 'ui.queued', text, at: at(t0 + 5) });
  }
  return ev;
}
function viewOf(engine, ask, queued, now, more = 0) {
  return vm.toView(vm.reduceAll(eventsOf(engine, ask, queued, now, more), vm.reduce(vm.initialState(), { type: 'ui.agent', engine }), now));
}
/* The head the extension sends with a post of what changed on a new conversation of `engine`: idle, nothing queued. */
function ownHead(engine) {
  return vm.toView(vm.reduce(vm.initialState(), { type: 'ui.agent', engine })).head;
}

/* In the page: scrolls the log to `where` ('end', 'middle', or a number of pixels short of its end; null leaves it),
   waits a few frames, and reads where the parts at the page's foot stand: the request waiting (in the log, or over the
   box in the bar), the queued messages, the working line, the plan bar, the message box (or a Codex page's Work locally
   row, while the box is hidden), the bottom bar, the log and the page's header; and the rows `ids` name. */
async function readStack(o) {
  const { where, ids = [] } = o || {};
  const log = document.getElementById('log');
  if (!log) return null;
  const max = () => log.scrollHeight - log.clientHeight;
  if (where === 'end') log.scrollTop = log.scrollHeight;
  else if (where === 'top') log.scrollTop = 0;
  else if (where === 'middle') log.scrollTop = Math.round(max() / 2);
  else if (typeof where === 'number') log.scrollTop = Math.max(0, max() - where);
  for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(() => r()));
  await new Promise((r) => setTimeout(r, 60));
  const r1 = (n) => Math.round(n * 10) / 10;
  const R = (e) => { const b = e.getBoundingClientRect(); return { l: r1(b.left), r: r1(b.right), t: r1(b.top), b: r1(b.bottom) }; };
  const laid = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility !== 'hidden';
  const card = [...document.querySelectorAll('#log > .permission:not(.settled), #log > .question:not(.settled), #dock > .permission:not(.settled), #dock > .question:not(.settled)')]
    .filter(laid)[0] || null;
  const plan = document.querySelector('[data-agent-tower-plan-bar]');
  const head = document.getElementById('pageHead') || document.getElementById('cxHead');
  const status = document.getElementById('status');
  const box = document.getElementById('composer');
  const local = document.querySelector('#dock > .cx-where');
  return {
    agent: document.body.dataset.agent || '', w: innerWidth, h: innerHeight, away: r1(log.scrollHeight - log.scrollTop - log.clientHeight), scroll: r1(log.scrollTop),
    log: R(log), head: laid(head) ? R(head) : null, bar: R(document.getElementById('bottom')),
    card: card ? { ...R(card), in: card.parentElement.id, kind: card.classList.contains('question') ? 'question' : 'permission' } : null,
    cards: [...document.querySelectorAll('#log > .permission:not(.settled), #log > .question:not(.settled)')].filter(laid).map(R),
    queued: [...document.querySelectorAll('#queued > *')].filter(laid).map(R),
    queuedIn: (() => { const q = document.getElementById('queued'); return q && q.parentElement ? q.parentElement.id : ''; })(),
    status: laid(status) ? R(status) : null,
    plan: plan && plan.style.display !== 'none' && laid(plan) ? R(plan) : null,
    box: laid(box) ? R(box) : null,
    where: laid(local) ? R(local) : null,
    rows: ids.map((id) => { const e = log.querySelector(`[data-id="${id}"]`); return laid(e) ? R(e) : null; }),
  };
}

const meets = (a, b) => !!a && !!b && a.r > b.l + NEAR && a.l < b.r - NEAR && a.b > b.t + NEAR && a.t < b.b - NEAR;
const moved = (a, b) => !a || !b ? Infinity : Math.max(Math.abs(a.t - b.t), Math.abs(a.b - b.b), Math.abs(a.l - b.l), Math.abs(a.r - b.r));
const span = (x) => (x ? `${x.t}-${x.b}` : '-');
/* What the parts over the message box stand over: the top of the plan bar, else the box, else Work locally. */
const floorOf = (r) => Math.min(...[r.plan, r.box, r.where].filter(Boolean).map((x) => x.t), r.h);
/* In the page: the question and the request waiting in the log, each with its place and whether it is answered (its
   answers no longer take a press), and the request's first two answers' looks. */
function readMixed() {
  const q = document.querySelector('#log > .question:not(.settled)');
  const p = document.querySelector('#log > .permission:not(.settled)');
  const R = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
  const look = (b) => { if (!b) return ''; const c = getComputedStyle(b); return `${c.backgroundColor} | ${c.boxShadow} | ${c.color}`; };
  const answers = p ? [...p.querySelectorAll('.perm-actions > button[data-decision]')].filter((b) => !b.hidden) : [];
  return { q: q ? R(q) : null, p: p ? R(p) : null, answered: !p || answers.every((b) => b.disabled), first: look(answers[0]), second: look(answers[1]),
    log: R(document.getElementById('log')), bar: R(document.getElementById('bottom')), h: innerHeight,
    scroll: (() => { const l = document.getElementById('log'); return { top: l.scrollTop, height: l.scrollHeight, client: l.clientHeight }; })() };
}

/* The parts that end the log at its end and show over the request: the queued messages (but on a page whose queue is in
   the bar, `docked`), the working line, and `rows`. */
const tail = (r, rows = [], docked = false) => [...(docked ? [] : r.queued), ...(r.status ? [r.status] : []), ...rows];
/* Whether the queued messages of a page whose queue is in the bar are there, clear of `card` (the request at the log's
   end, or the lowest of those shown): under a request in the log, which stands over the bar, and over one that waits in
   the bar over the message box. */
const underCard = (r, card = r.card) => r.queuedIn === 'dock' && !!card
  && r.queued.every((x) => (card.in === 'dock' ? x.b <= card.t + NEAR : x.t >= card.b - NEAR) && !meets(x, card));
/* Whether request `card` of reading `r` stands where it stood in reading `was`: in place, or, for one in the log over a
   bar that holds the queue, moved with the bar's top as the queue grew. */
const stays = (was, r, docked) => (docked && r.card && r.card.in === 'log'
  ? Math.abs((r.card.t - was.card.t) - (r.bar.t - was.bar.t)) <= STILL && Math.abs((r.card.b - was.card.b) - (r.bar.t - was.bar.t)) <= STILL
  : moved(was.card, r.card) <= STILL);
/* Whether `parts` end over the request at the log's end: over its top while it waits in the log, over the bar's top
   while it waits there, none under the request, and the lowest of them whole under the log's top (those over it may be
   scrolled out of sight, the log being taller than its view). */
function overCard(r, parts) {
  const top = r.card && r.card.in === 'log' ? r.card.t : r.bar.t;
  const last = parts.filter(Boolean).sort((a, b) => b.b - a.b)[0];
  return parts.every((x) => !!x && x.b <= top + NEAR && !meets(x, r.card)) && (!last || last.t >= r.log.t - NEAR);
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const layout = (share) => call(share ? 'await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;'
    : 'await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;', share || 0);
  const trustDialog = async () => {
    const b = page.locator('.monaco-dialog-box button', { hasText: 'Trust folder' });
    if (await b.count().catch(() => 0)) await b.first().click().catch(() => {});
  };
  const k = agy.kit(t);
  const agyWas = await k.was();
  const pages = [...agentPages(t), { engine: 'antigravity', agent: agy.NAME, open: async () => {
    await k.channel();
    const o = await k.open();
    return o.id ? { id: o.id, done: () => k.close(o.id) } : null;
  } }];
  try {
    for (const p of pages) {
      await layout(0);
      const opened = await p.open();
      /* A Codex page keeps its queue in the bar over the message box, as Codex's own page lists it. */
      const docked = p.engine === 'codex';
      if (!check(!!opened && !!opened.id, `bottom stack: a new ${p.agent} conversation opens in a tab`, opened)) { if (opened) await opened.done(); continue; }
      try {
        let f = await frameWith(page, `body[data-agent="${p.agent}"] #input`, 30000, opened.id);
        if (!check(!!f, `bottom stack: the ${p.agent} page loads`)) continue;
        await sleep(1500);
        await trustDialog();
        const again = async () => { f = await frameWith(page, `body[data-agent="${p.agent}"] #input`, 20000, opened.id) || f; return f; };
        const settled = async () => {
          await again();
          let last = 0;
          return await until(async () => { const v = await f.evaluate(() => document.documentElement.clientWidth).catch(() => 0); const same = v > 0 && v === last; last = v; return same ? v : null; }, 15000, 300) || last;
        };
        const widthOf = async (want) => {
          await layout(0);
          let vw = await settled();
          if (!want || want >= vw - FIT) return vw;
          const area = await page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
          let share = want / area;
          for (let i = 0; i < 5 && Math.abs(vw - want) > FIT; i++) { await layout(Math.min(0.85, Math.max(0.08, share))); vw = await settled(); share *= want / vw; }
          return vw;
        };
        const read = (where, ids) => f.evaluate(readStack, { where, ids }).catch(() => null);
        /* Waits until the page has drawn the view: its request and `queued` messages, the log's height steady over two reads. */
        const drawn = async (queued, ids = []) => {
          let high = 0;
          return until(async () => {
            const s = await f.evaluate((x) => {
              const log = document.getElementById('log');
              const asks = document.querySelector('#log > .permission:not(.settled), #log > .question:not(.settled), #dock > .permission:not(.settled), #dock > .question:not(.settled)');
              const rows = document.querySelectorAll('#queued > .queued-msg').length;
              const all = x.ids.every((id) => !!document.querySelector(`#log [data-id="${id}"]`));
              return log && asks && rows === x.queued && all ? log.scrollHeight : 0;
            }, { queued, ids }).catch(() => 0);
            const same = s > 0 && s === high;
            high = s;
            return same || null;
          }, 10000, 250);
        };
        /* Puts up the view of `ask` with `queued` messages and the plan bar, sent again while it is not drawn in time. */
        const post = async (ask, queued, at) => {
          const v = viewOf(p.engine, ask, queued, Date.now());
          for (let sent = 1; sent <= UPDATES; sent++) {
            await again();
            await f.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
            await f.evaluate((s) => window.postMessage({ type: 'planBar', summary: s }, '*'), PLAN_BAR);
            if (await drawn(queued)) {
              if (sent > 1) console.log(`  note  bottom stack, ${at}: the view was drawn after being sent ${sent} times`);
              return true;
            }
          }
          return false;
        };
        for (const want of WIDTHS) {
          const vw = await widthOf(want);
          if (!check(Math.abs(vw - want) <= FIT, `bottom stack, ${p.agent}: the page is brought to about ${want} pixels wide`, { want, got: vw })) continue;
          for (const ask of ASKS) {
            for (const queued of QUEUES) {
              const at = `${p.agent}, ${vw}px wide, ${ask} waiting, ${queued} queued`;
              if (!check(await post(ask, queued, at), `${at}: the page draws the view, its request and the ${queued} queued`, await read(null))) continue;
              /* The places are read on one view: where the conversation's own head comes between two reads and takes the
                 queue away, the bar loses its height and a request in the log moves with it, which is that head's doing
                 and not the page's. So the step's view is sent again and the places read again, at most UPDATES times. */
              let reads = {};
              for (let tries = 0; tries < UPDATES; tries++) {
                reads = {};
                for (const where of PLACES) reads[where] = await read(where);
                if (PLACES.every((w) => reads[w] && reads[w].queued.length === queued)) break;
                console.log(`  note  bottom stack, ${at}: the queue changed between the reads (${PLACES.map((w) => (reads[w] ? reads[w].queued.length : '-')).join(', ')}), read again on the view sent again`);
                if (!(await post(ask, queued, at))) break;
              }
              const end = reads.end;
              if (!check(!!end && !!end.card && end.away < 2 && end.queued.length === queued, `${at}: the page reads at the log's end with its request and the ${queued} queued shown`,
                end && { away: end.away, card: end.card, queued: end.queued.length })) continue;
              console.log(`  note  bottom stack, ${at}: request ${span(end.card)} (in #${end.card.in}), queued ${end.queued.map(span).join(' ')}, working line ${span(end.status)}, plan bar ${span(end.plan)}, box ${span(end.box || end.where)}, bar ${end.bar.t}, log ${end.log.t}-${end.log.b}; `
                + PLACES.slice(1).map((w) => `${w === 'middle' ? 'middle' : `${w}px short`}: request ${span(reads[w] && reads[w].card)}, queued ${(reads[w] ? reads[w].queued : []).map(span).join(' ')}`).join('; '));
              // BS1.
              const drift = PLACES.slice(1).map((w) => ({ where: w, by: moved(end.card, reads[w] && reads[w].card) }));
              check(drift.every((d) => d.by <= STILL), `${at}, BS1: the request stands where it stood as the log scrolls from its end to 40px and 200px short of it and to its middle`,
                { end: end.card, drift, at: PLACES.map((w) => reads[w] && reads[w].card) });
              // BS2.
              check(overCard(end, tail(end, [], docked)) && (!docked || underCard(end)), docked
                ? `${at}, BS2: at the log's end the working line ends over the request, and the queued messages are in the bar, clear of it (under one in the log, over one in the bar)`
                : `${at}, BS2: at the log's end the queued messages and the working line end over the request, none under it, the last of them whole`,
              { card: end.card, bar: end.bar.t, queued: end.queued, queuedIn: end.queuedIn, status: end.status, log: end.log });
              // BS3.
              /* A request in the log stands over the bar's parts; one in the bar, over the box or Work locally. */
              const floor = end.card.in === 'log' ? floorOf(end) : Math.min(...[end.box, end.where].filter(Boolean).map((x) => x.t), end.h);
              const top = end.head ? Math.max(end.head.b, end.log.t) : end.log.t;
              check(end.card.b <= floor + NEAR && end.card.t >= top - NEAR && end.card.b <= end.h + NEAR && !meets(end.card, end.plan) && !meets(end.card, end.box),
                `${at}, BS3: the request stands clear of the message box and the plan bar, whole on the page under its header`,
                { card: end.card, plan: end.plan, box: end.box, where: end.where, head: end.head, log: end.log, h: end.h });
              // BS4.
              if (end.plan) {
                const planDrift = PLACES.slice(1).map((w) => moved(end.plan, reads[w] && reads[w].plan));
                check(planDrift.every((d) => d <= STILL) && (!end.box || end.plan.b <= end.box.t + NEAR),
                  `${at}, BS4: the plan bar stands where it stood as the log scrolls, clear of the message box`, { plan: end.plan, box: end.box, drift: planDrift });
              }
              if (p.engine === 'claude' && ask === 'approval' && queued === 3) {
                await read(200);
                const look = { features: ['bottom-stack'], part: EDITOR, settle: 300,
                  expect: `A Claude Code chat tab about ${want} pixels wide, scrolled a little up from the end of a long run of "Look at part N of the parser" messages and their replies. Right above the plan bar and the message box the card asking "Allow this bash command?" for "npm test" with its answers; the three queued messages ("Also update the changelog…", the supervisor's "Keep the old parser behind a flag…", "Then run the slow tests…"), each with Queued at its right, are in the log above the card or scrolled out of sight under it. Not: a queued message showing between the card and the plan bar, the card's lower edge over the upper half of a queued message, the card cut off at the top of the page.` };
                /* Each picture's name written out, as test/parts/77-ui-features.js finds the pictures a step takes. */
                if (want === 700) await shot('bottom-stack-claude-700', look);
                else await shot('bottom-stack-claude-300', look);
              }
              // BS5.
              if (queued === QUEUES[QUEUES.length - 1]) {
                await read('end');
                const v = viewOf(p.engine, ask, queued + 1, Date.now(), 1);
                const added = v.items.find((it) => it && it.kind === 'tool' && /bs-more-0/.test(JSON.stringify(it)));
                const ids = added ? [added.id] : [];
                let came = null;
                let sent = 0;
                while (!came && sent < UPDATES) {
                  sent++;
                  await again();
                  await f.evaluate((x) => window.postMessage({ type: 'update', items: x.items, head: x.head }, '*'), v);
                  came = await drawn(queued + 1, ids);
                }
                if (sent > 1) console.log(`  note  bottom stack, ${at}: the update was drawn after being sent ${sent} times`);
                const r = await read(null, ids);
                if (check(!!came && !!r && !!r.card && r.rows.every(Boolean), `${at}, BS5: a call's row and a fourth queued message come in with the log at its end`, r && { rows: r.rows, queued: r.queued.length, ids })) {
                  console.log(`  note  bottom stack, ${at}, after a row and a message came in: request ${span(r.card)}, new row ${r.rows.map(span).join(' ')}, queued ${r.queued.map(span).join(' ')}, away ${r.away}`);
                  check(stays(end, r, docked) && overCard(r, tail(r, r.rows, docked)) && (!docked || underCard(r)),
                    docked ? `${at}, BS5: the request stays on the bar (moving with its top as the queue in it grows), the new row ends over it, and the queued messages are in the bar clear of it`
                      : `${at}, BS5: the request stays where it stood, and the new row and the queued messages end over it, the last of them whole`,
                    { before: end.card, card: r.card, rows: r.rows, queued: r.queued, queuedIn: r.queuedIn, status: r.status, bar: r.bar.t, away: r.away });
                }
              }
            }
          }
          // BS6.
          const at6 = `${p.agent}, ${vw}px wide, two approvals waiting, 1 queued`;
          /* The Codex page shows one request at a time. */
          const cards6 = p.engine === 'codex' ? 1 : 2;
          let r = null;
          let shown6 = false;
          for (let tries = 0; tries < UPDATES; tries++) {
            shown6 = await post('two', 1, at6);
            if (!shown6) break;
            if (tries === 0) {
              await f.evaluate((h) => window.postMessage({ type: 'update', items: [], head: h, now: Date.now() }, '*'), ownHead(p.engine));
              const gone = await until(() => f.evaluate(() => (document.querySelectorAll('#queued > .queued-msg').length === 0 ? true : null)).catch(() => null), 5000, 100);
              check(!!gone, `${at6}, BS6: a head of the conversation's own that comes over the view takes its queued message away`);
            }
            r = await read('end');
            if (r && r.queued.length === 1) break;
            console.log(`  note  bottom stack, ${at6}: the queue was gone when read (${r ? r.queued.length : '-'}), read again on the view sent again`);
          }
          if (shown6 && r) {
            const shown = r.cards.slice().sort((a, b) => a.t - b.t);
            console.log(`  note  bottom stack, ${at6}: requests ${shown.map(span).join(' ')}, queued ${r.queued.map(span).join(' ')}, bar ${r.bar.t}`);
            check(shown.length === cards6 && r.queued.length === 1 && (cards6 === 1 || (shown[0].b <= shown[1].t + NEAR && !meets(shown[0], shown[1])))
              && (docked ? underCard(r, shown[shown.length - 1]) : r.queued.every((x) => x.b <= shown[0].t + NEAR)),
              `${at6}, BS6: at the log's end ${cards6 === 2 ? 'the two requests stand one over the other, neither over the other\'s part, the queued message over both' : 'the request shown first stands alone, the next held back, the queued message under it in the bar'}`,
              { cards: r.cards, queued: r.queued, queuedIn: r.queuedIn, bar: r.bar.t, away: r.away });
          } else check(false, `${at6}, BS6: the page draws the view, ${cards6 === 2 ? 'both requests' : 'the request shown first'} and the queued message`, await read(null));
          // BS7.
          if (p.engine === 'opencode' || p.engine === 'antigravity') {
            const at7 = `${p.agent}, ${vw}px wide, a question and then an approval waiting`;
            const drawn7 = await post('mixed', 0, at7) && await until(() => f.evaluate(() => (document.querySelector('#log > .question:not(.settled)') && document.querySelector('#log > .permission:not(.settled)') ? true : null)).catch(() => null), 10000, 200);
            if (check(!!drawn7, `${at7}, BS7: the page draws the question and the approval`, await f.evaluate(readMixed).catch(() => null))) {
              const mixed = (where) => f.evaluate(async (w) => {
                const log = document.getElementById('log');
                log.scrollTop = w === 'top' ? 0 : log.scrollHeight;
                for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(() => r()));
                return true;
              }, where).then(() => f.evaluate(readMixed)).catch(() => null);
              const end7 = await mixed('end');
              check(!!end7 && !!end7.p && !!end7.q && end7.p.b <= end7.q.t + NEAR,
                `${at7}, BS7: at the log's end the approval, the one the keys answer, stands over the question, neither over the other's part`, end7);
              const top7 = await mixed('top');
              const scrolls7 = !!end7 && end7.scroll.height > end7.scroll.client + 1;
              check(!scrolls7 || (!!top7 && !!top7.p && top7.p.t >= top7.log.t - NEAR && top7.p.b <= top7.bar.t + NEAR + 30 && top7.p.b <= top7.h && (!top7.q || top7.q.t >= top7.p.b - NEAR)),
                `${at7}, BS7: with the log scrolled to its top the approval still stands over the box, whole on the page, the question not over it`, { scrolls: scrolls7, top: top7 });
              await mixed('end');
              check(!!end7 && end7.first !== '' && end7.first !== end7.second, `${at7}, BS7: the approval's first answer is drawn lit`, end7);
              /* The keys: the page takes them with a click in its message box, as a person's would. */
              await f.click('#input').catch(() => {});
              await f.focus('#log > .question:not(.settled) button.q-cancel').catch(() => {});
              const onQ = await f.evaluate(() => document.hasFocus() && !!document.activeElement && document.activeElement.classList.contains('q-cancel')).catch(() => false);
              if (check(onQ, `${at7}, BS7: the focus on the question's Cancel`, onQ)) {
                await page.keyboard.press('1');
                await sleep(300);
                const still = await f.evaluate(readMixed).catch(() => null);
                check(!!still && !still.answered, `${at7}, BS7: 1 with the focus in the question answers no request, the approval still waiting`, still);
              }
              await f.click('#input').catch(() => {});
              await f.evaluate(() => { const i = document.getElementById('input'); i.value = ''; i.dispatchEvent(new Event('input')); }).catch(() => {});
              await sleep(1700);
              await page.keyboard.press('1');
              const answered = await until(async () => { const r = await f.evaluate(readMixed).catch(() => null); return r && r.answered ? r : null; }, 3000, 100);
              check(!!answered, `${at7}, BS7: 1 from the message box answers the approval, the request held over the box and drawn lit`, answered || await f.evaluate(readMixed).catch(() => null));
            }
          }
        }
      } finally {
        await layout(0).catch(() => {});
        await opened.done().catch(() => {});
      }
    }
  } finally {
    await layout(0).catch(() => {});
    await k.putBack(agyWas).catch(() => {});
  }
}

module.exports = { run, viewOf, eventsOf, readStack, ASKS, QUEUES, PLACES };
