// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * cx-queue-dock: Codex's queue on a Codex page (the stand-in app-server, in an editor tab), for test/vscode/chat/run.js,
 * as Codex's own page lists the messages it holds for the next turn: in the bar under the log, over the message box's
 * panel, where it stays as the log scrolls; at most three tenths of the page high, scrolling within itself past that;
 * a line for each message. The page is sent made-up conversations of TURNS turns of long replies
 * (lib/bottom-stack.js eventsOf) whose last turn runs with one or four messages in Codex's queue (its `queue` event: a
 * long one, a hand-off from another conversation, an Agent Tower notice, one with a picture), with no request waiting
 * or with a command's approval, about 700 and 300 pixels wide; with four, also in a tab 40% of the editor's height,
 * where they are more than the panel holds. For each:
 *   CQ1 the queue is in the bar, no row of it in the log, and ends over the message box's panel (the plan bar, Work
 *       locally or the box), its panel whole on the page under its header;
 *   CQ2 at the log's end, 40px and 200px short of it and in its middle, each row of the queue stands where it stood;
 *   CQ3 an approval waiting stands over the queue, clear of each row of it, and whole on the page under its header,
 *       also in the short tab;
 *   CQ7 with an approval waiting, Work locally stays under its card in the tall tab, as Codex's own page keeps its run
 *       location under a request; in the short tab, which has no room for the card whole with it, it gives way, and
 *       comes back under the queue once the approval is no longer waiting;
 *   CQ4 each row is one line: no taller than LINE, its words on one line (cut with an ellipsis where they do not fit),
 *       its mark on the row's middle, its words clear of its buttons, its buttons within it and, where the row shows
 *       whole, each under the pointer at its middle, Edit message among them only on words the user typed; the rows of
 *       one width and one left edge, apart, at even gaps;
 *   CQ5 the queue's panel is no higher than three tenths of the page, and on a page too short for that and the rest of
 *       the bar, no higher than YIELD, one row, at YIELD_FROM high and growing with the page past that; where its rows
 *       are more than it holds, it scrolls within itself and the message box's panel stays whole on the page;
 *   CQ6 with the log at its end, one more message comes into the queue: it joins the rows in the bar, the approval stays
 *       on the bar (moving with its top as the panel grows), and the last row of the queue shows whole.
 * The stand-in app-server can send the page a view of its own while the step's is up, which has no queue: a view not
 * drawn within its time is sent again, at most SENDS times, and how many it took is noted; so are the places read again
 * on a view sent again where the queue changed between two of their reads, and CQ6's second message, read again on the
 * views sent again where the host sent a view of its own after the step's (an event the page counts, hostViews), never
 * where the rows went with no view of the host's. Pictures: each width with one
 * message in the tall tab and four in the short one, with and without the approval. The layout is put back as it was.
 */
const path = require('path');
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const { agentPages } = require('./tower-notice-look');
const { eventsOf } = require('./bottom-stack');
const { sideBarAwayFor } = require('./editor-room');

const EDITOR = '#workbench\\.parts\\.editor';
const WIDTHS = [700, 300];
const FIT = 24;
/* A tab this share of the editor's height, where four messages are more than the queue's panel holds. */
const SHORT = 0.4;
const ASKS = ['none', 'approval'];
/* How tall a row of one line may be, in CSS pixels; how far a part may move and still stand where it stood. */
const LINE = 32;
const STILL = 1;
const NEAR = 0.5;
const PLACES = ['end', 40, 200, 'middle'];
/* The height the queue's panel keeps on a page no higher than YIELD_FROM, which it grows from with the page
   (codex-chrome.css #dock > #queued). */
const YIELD = 38;
const YIELD_FROM = 300;
const SENDS = 3;
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const QUEUE = Object.freeze([
  { id: 'cq-0', text: 'Also update the changelog once the build is done, and list every test that took longer than a second, slowest first.', mine: true },
  { id: 'cq-1', text: 'Handoff from "Docs writer" (codex:0190a7c2-0000-7000-8000-00000000c0d1)\n\nWhat it wrote:\nThe docs for the parser are ready for a look.', mine: false },
  { id: 'cq-2', text: 'Agent Tower notice, not a message from the user: Docs writer finished its turn and is waiting for an answer.', mine: false },
  { id: 'cq-3', text: 'Then run the slow tests as well.', mine: true, attachments: [{ kind: 'image', name: 'image', url: `data:image/png;base64,${PNG}` }] },
]);
/* The rows of QUEUE that are not words the user typed, a hand-off and a notice, which have Delete, Steer and the …
   but no Edit message (chat.js paintAgentQueue); the others have all four. The last of two or more rows has Send all
   now too, after its Steer (chat.js placeSendAll). */
const NOT_TYPED = new Set(['cq-1', 'cq-2']);
const ACTIONS = (id, last) => [...(NOT_TYPED.has(id) ? ['remove', 'steer'] : ['remove', 'edit', 'steer']), ...(last ? ['steerAll'] : []), 'more'];
const PLAN_BAR = Object.freeze({
  total: 3, done: 1, questions: 0, counts: { doing: 1, todo: 1, done: 1 }, current: { number: '2', title: 'Split the parser' },
  open: [{ number: '2', title: 'Split the parser', state: 'doing', depth: 1 }, { number: '3', title: 'Update the docs', state: 'todo', depth: 1 }],
});

/* The view of a Codex conversation whose last turn waits on `ask` ('none' or 'approval') with the first `queued` of QUEUE
   in Codex's queue. */
function viewOf(ask, queued, now) {
  const ev = eventsOf('codex', ask, 0, now).filter((e) => e.type !== 'queue');
  ev.push({ type: 'queue', items: QUEUE.slice(0, queued).map((q) => ({ ...q })) });
  return vm.toView(vm.reduceAll(ev, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), now));
}

/* In the page: scrolls the log to `where` ('end', 'middle', or a number of pixels short of its end; null leaves it),
   waits a few frames, and reads the queue (its panel, where it is and how it scrolls, and each of its rows: its mark,
   its words, its buttons and whether each is under the pointer at its middle), the request waiting, the parts over the
   message box, the bar, the log and the page's header. */
async function readQueue(o) {
  const { where } = o || {};
  const log = document.getElementById('log');
  const q = document.getElementById('queued');
  if (!log || !q) return null;
  const max = () => log.scrollHeight - log.clientHeight;
  if (where === 'end') log.scrollTop = log.scrollHeight;
  else if (where === 'middle') log.scrollTop = Math.round(max() / 2);
  else if (typeof where === 'number') log.scrollTop = Math.max(0, max() - where);
  for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(() => r()));
  await new Promise((r) => setTimeout(r, 60));
  const r1 = (n) => Math.round(n * 10) / 10;
  const R = (e) => { const b = e.getBoundingClientRect(); return { l: r1(b.left), r: r1(b.right), t: r1(b.top), b: r1(b.bottom) }; };
  const laid = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility !== 'hidden';
  const card = [...document.querySelectorAll('#log > .permission:not(.settled), #log > .question:not(.settled)')].filter(laid)[0] || null;
  const plan = document.querySelector('[data-agent-tower-plan-bar]');
  const head = document.getElementById('pageHead') || document.getElementById('cxHead');
  const box = document.getElementById('composer');
  const local = document.querySelector('#dock > .cx-where');
  const panel = R(q);
  const row = (e) => {
    const text = e.querySelector('.cx-queued-text') || e.querySelector('.bubble');
    const acts = e.querySelector('.queued-actions');
    const lead = e.firstElementChild;
    const cs = text ? getComputedStyle(text) : null;
    const line = cs ? parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5 : 0;
    const whole = R(e).t >= panel.t - 0.5 && R(e).b <= panel.b + 0.5;
    const btns = acts ? [...acts.querySelectorAll('.queued-act')].filter(laid) : [];
    const hit = (b) => { const x = b.getBoundingClientRect(); const at = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2); return !!at && (at === b || b.contains(at)); };
    return {
      ...R(e), id: e.dataset.queue || '', whole, text: text ? R(text) : null, lines: text && line ? r1(text.getBoundingClientRect().height / line) : 0,
      wraps: !!text && text.scrollHeight > text.clientHeight + 1, cut: !!text && text.scrollWidth > text.clientWidth + 1,
      ellipsis: cs ? cs.textOverflow : '', nowrap: cs ? cs.whiteSpace : '', lead: lead && lead !== text ? R(lead) : null,
      acts: acts && laid(acts) ? R(acts) : null, shown: acts ? getComputedStyle(acts).opacity : '', btns: btns.map(R), actions: btns.map((b) => b.dataset.action || ''), hit: whole ? btns.map(hit) : [],
    };
  };
  return {
    w: innerWidth, h: innerHeight, away: r1(log.scrollHeight - log.scrollTop - log.clientHeight),
    log: R(log), head: laid(head) ? R(head) : null, bar: R(document.getElementById('bottom')),
    card: card ? R(card) : null,
    queue: { ...panel, parent: q.parentElement ? q.parentElement.id : '', inLog: log.querySelectorAll('.queued-msg').length, scrollH: q.scrollHeight, clientH: q.clientHeight,
      maxH: getComputedStyle(q).maxHeight, overflowY: getComputedStyle(q).overflowY },
    rows: [...q.querySelectorAll(':scope > .queued-msg')].filter(laid).map(row),
    plan: plan && plan.style.display !== 'none' && laid(plan) ? R(plan) : null,
    box: laid(box) ? R(box) : null,
    where: laid(local) ? R(local) : null,
  };
}
/* In the page: which page this is (its document's time origin) and how many views (reset, update) its host has sent
   since the counter was put in, told apart from the step's own, which the page posts to itself and whose event's source
   is the page's own window; as one string, which changes when the host sends a view or the page is built anew. The
   counter is put in on the first call. */
function hostViews() {
  if (!window.__cxQueueDockHost) {
    const seen = { n: 0 };
    window.__cxQueueDockHost = seen;
    window.addEventListener('message', (e) => {
      const type = e.data && e.data.type;
      if (e.source !== window && (type === 'reset' || type === 'update')) seen.n++;
    });
  }
  return `${performance.timeOrigin}:${window.__cxQueueDockHost.n}`;
}
/* In the page: scrolls the queue's panel to its end and reads how far it went and whether it could. */
function scrollQueue() {
  const q = document.getElementById('queued');
  if (!q) return null;
  q.scrollTop = q.scrollHeight;
  const went = q.scrollTop;
  q.scrollTop = 0;
  return { went, room: q.scrollHeight - q.clientHeight };
}

const meets = (a, b) => !!a && !!b && a.r > b.l + NEAR && a.l < b.r - NEAR && a.b > b.t + NEAR && a.t < b.b - NEAR;
const moved = (a, b) => !a || !b ? Infinity : Math.max(Math.abs(a.t - b.t), Math.abs(a.b - b.b), Math.abs(a.l - b.l), Math.abs(a.r - b.r));
const span = (x) => (x ? `${x.t}-${x.b}` : '-');
/* The top of the message box's panel: of the plan bar, else Work locally, else the box. */
const floorOf = (r) => Math.min(...[r.plan, r.where, r.box].filter(Boolean).map((x) => x.t), r.h);

/* What is rough about the rows of reading `r`, by row: none for a row of one line laid out as CQ4 has it. */
function roughRows(r) {
  const out = [];
  r.rows.forEach((x, i) => {
    const say = (what) => out.push(`row ${i + 1} (${x.id || '?'}): ${what}`);
    if (x.b - x.t > LINE + NEAR) say(`${r1(x.b - x.t)}px high, over one line`);
    if (!x.text) say('no words');
    else {
      if (x.lines > 1.5 || x.wraps) say(`its words take ${x.lines} lines`);
      if (x.cut && (x.ellipsis !== 'ellipsis' || !/nowrap/.test(x.nowrap))) say('its words cut without an ellipsis');
      if (x.text.l < x.l - NEAR || x.text.r > x.r + NEAR) say('its words out of the row');
      if (x.acts && meets(x.text, x.acts)) say('its words under its buttons');
    }
    if (!x.acts || Number(x.shown) < 1) say('its buttons do not show');
    else if (x.acts.l < x.l - NEAR || x.acts.r > x.r + NEAR || x.acts.t < x.t - NEAR || x.acts.b > x.b + NEAR) say('its buttons out of the row');
    const want = ACTIONS(x.id, i === r.rows.length - 1 && r.rows.length > 1);
    if ((x.actions || []).join() !== want.join()) say(`buttons ${(x.actions || []).join(', ')}, not ${want.join(', ')}`);
    if (x.hit.some((h) => !h)) say('a button covered at its middle');
    if (x.lead && Math.abs((x.lead.t + x.lead.b) / 2 - (x.t + x.b) / 2) > 1) say('its mark off the row\'s middle');
    if (x.l < r.queue.l - NEAR || x.r > r.queue.r + NEAR) say('out of the queue\'s panel');
  });
  const rows = r.rows;
  for (let i = 1; i < rows.length; i++) {
    if (meets(rows[i - 1], rows[i]) || rows[i].t < rows[i - 1].b - NEAR) out.push(`rows ${i} and ${i + 1} over each other`);
    if (Math.abs(rows[i].l - rows[0].l) > NEAR || Math.abs(rows[i].r - rows[0].r) > NEAR) out.push(`row ${i + 1} not of the first's width and left edge`);
  }
  const gaps = rows.slice(1).map((x, i) => x.t - rows[i].b);
  if (gaps.length > 1 && Math.max(...gaps) - Math.min(...gaps) > 1) out.push(`gaps of ${gaps.map(r1).join(', ')}px`);
  return out;
}
const r1 = (n) => Math.round(n * 10) / 10;

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  /* `share` of the editor's width (0 for all of it) and `tall` of its height for the tab's group. */
  const layout = (share, tall = 1) => {
    const col = tall < 1 ? { groups: [{ size: tall }, { size: 1 - tall }] } : {};
    const want = share ? { orientation: 0, groups: [{ size: share, ...col }, { size: 1 - share }] } : tall < 1 ? { orientation: 1, groups: [{ size: tall }, { size: 1 - tall }] } : null;
    return call(want ? 'await vscode.commands.executeCommand("vscode.setEditorLayout", arg); return true;' : 'await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;', want);
  };
  /* The picture of the page at width-queued-ask, by its name. */
  const picture = (key, o) => {
    switch (key) {
      case '700-1-none': return shot('cx-queue-dock-700-1-none', o);
      case '700-1-approval': return shot('cx-queue-dock-700-1-approval', o);
      case '700-4-none': return shot('cx-queue-dock-700-4-none', o);
      case '700-4-approval': return shot('cx-queue-dock-700-4-approval', o);
      case '300-1-none': return shot('cx-queue-dock-300-1-none', o);
      case '300-1-approval': return shot('cx-queue-dock-300-1-approval', o);
      case '300-4-none': return shot('cx-queue-dock-300-4-none', o);
      default: return shot('cx-queue-dock-300-4-approval', o);
    }
  };
  const p = agentPages(t).find((x) => x.engine === 'codex');
  await layout(0);
  const opened = await p.open();
  if (!check(!!opened && !!opened.id, 'cx queue dock: a new Codex conversation opens in a tab', opened)) { if (opened) await opened.done(); return; }
  try {
    let f = await frameWith(page, 'body[data-agent="Codex"] #input', 30000, opened.id);
    if (!check(!!f, 'cx queue dock: the Codex page loads')) return;
    await sleep(1500);
    const again = async () => { f = await frameWith(page, 'body[data-agent="Codex"] #input', 20000, opened.id) || f; return f; };
    const settled = async () => {
      await again();
      let last = '';
      return await until(async () => {
        const v = await f.evaluate(() => `${document.documentElement.clientWidth}x${document.documentElement.clientHeight}`).catch(() => '');
        const same = !!v && v === last;
        last = v;
        return same ? v.split('x').map(Number) : null;
      }, 15000, 300) || last.split('x').map(Number);
    };
    /* Brings the tab to about `want` pixels wide (all of the editor's width for none) and `tall` of its height. */
    const sizeTo = async (want, tall) => {
      await layout(0, tall);
      let [vw, vh] = await settled();
      if (!want || want >= vw - FIT) return { vw, vh };
      const area = await page.evaluate((sel) => { const e = document.querySelector(sel); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
      let share = want / area;
      for (let i = 0; i < 5 && Math.abs(vw - want) > FIT; i++) { await layout(Math.min(0.85, Math.max(0.08, share)), tall); [vw, vh] = await settled(); share *= want / vw; }
      return { vw, vh };
    };
    const read = (where) => f.evaluate(readQueue, { where }).catch(() => null);
    /* Waits until the page has drawn the view: `queued` rows in the queue, the request when `ask` is one, the log's
       height steady over two reads. */
    const drawn = async (ask, queued) => {
      let high = 0;
      return until(async () => {
        const s = await f.evaluate((x) => {
          const log = document.getElementById('log');
          const asks = !!document.querySelector('#log > .permission:not(.settled)');
          const rows = document.querySelectorAll('#queued > .queued-msg').length;
          return log && asks === (x.ask !== 'none') && rows === x.queued ? log.scrollHeight : 0;
        }, { ask, queued }).catch(() => 0);
        const same = s > 0 && s === high;
        high = s;
        return same || null;
      }, 10000, 250);
    };
    const post = async (type, ask, queued, at) => {
      const v = viewOf(ask, queued, Date.now());
      for (let sent = 1; sent <= SENDS; sent++) {
        await again();
        await f.evaluate((x) => window.postMessage({ type: x.type, items: x.v.items, head: x.v.head, now: Date.now() }, '*'), { type, v });
        if (type === 'reset') await f.evaluate((s) => window.postMessage({ type: 'planBar', summary: s }, '*'), PLAN_BAR);
        if (await drawn(ask, queued)) {
          if (sent > 1) console.log(`  note  cx queue dock, ${at}: the view was drawn after being sent ${sent} times`);
          return true;
        }
      }
      return false;
    };
    for (const want of WIDTHS) {
      for (const tall of [1, SHORT]) {
        const { vw, vh } = await sizeTo(want, tall);
        if (!check(Math.abs(vw - want) <= FIT, `cx queue dock: the page is brought to about ${want} pixels wide`, { want, got: vw, tall })) continue;
        for (const ask of ASKS) {
          for (const queued of tall < 1 ? [4] : [1, 4]) {
            const at = `${vw}x${vh}, ${ask === 'none' ? 'no request' : 'an approval'} waiting, ${queued} queued`;
            if (!check(await post('reset', ask, queued, at), `cx queue dock, ${at}: the page draws the view`, await read(null))) continue;
            /* The places are read on one view: where the app-server's own view comes between two reads and takes the
               queue away, the rows are gone from the later reads, which is that view's doing and not the page's. So the
               step's view is sent again and the places read again, at most SENDS times. */
            let reads = {};
            for (let tries = 0; tries < SENDS; tries++) {
              reads = {};
              for (const where of PLACES) reads[where] = await read(where);
              if (PLACES.every((w) => reads[w] && reads[w].rows.length === queued)) break;
              console.log(`  note  cx queue dock, ${at}: the queue changed between the reads (${PLACES.map((w) => (reads[w] ? reads[w].rows.length : '-')).join(', ')} rows), read again on the view sent again`);
              if (!(await post('reset', ask, queued, at))) break;
            }
            const end = reads.end;
            if (!check(!!end && end.rows.length === queued && end.away < 2, `cx queue dock, ${at}: the page reads at the log's end with the queue drawn`, end && { away: end.away, rows: end.rows.length })) continue;
            console.log(`  note  cx queue dock, ${at}: queue ${span(end.queue)} in #${end.queue.parent} (${end.queue.clientH} of ${end.queue.scrollH}px shown, max ${end.queue.maxH}), rows ${end.rows.map(span).join(' ')}, `
              + `request ${span(end.card)}, plan bar ${span(end.plan)}, Work locally ${span(end.where)}, box ${span(end.box)}, bar ${end.bar.t}; `
              + PLACES.slice(1).map((w) => `${w === 'middle' ? 'middle' : `${w}px short`}: rows ${(reads[w] ? reads[w].rows : []).map(span).join(' ')}`).join('; '));
            // CQ1.
            const under = end.head ? Math.max(end.head.b, end.log.t) : end.log.t;
            check(end.queue.parent === 'dock' && end.queue.inLog === 0 && end.queue.b <= floorOf(end) + NEAR && end.queue.t >= under - NEAR,
              `cx queue dock, ${at}, CQ1: the queue is in the bar, none of it in the log, over the message box's panel and under the page's header`,
              { queue: end.queue, plan: end.plan, where: end.where, box: end.box, head: end.head });
            // CQ2.
            /* A place read with another number of rows than the end says so (`rows`), not a distance worked out of the
               rows it lacks. */
            const drift = PLACES.slice(1).map((w) => {
              const rows = reads[w] ? reads[w].rows.length : 0;
              return { where: w, rows, by: rows === end.rows.length ? Math.max(...end.rows.map((x, i) => moved(x, reads[w].rows[i]))) : null };
            });
            check(drift.every((d) => d.rows === end.rows.length && d.by <= STILL), `cx queue dock, ${at}, CQ2: each row of the queue stands where it stood as the log scrolls from its end to 40px and 200px short of it and to its middle`,
              { drift, end: end.rows.map(span) });
            // CQ3.
            if (ask !== 'none') {
              const top = end.head ? Math.max(end.head.b, end.log.t) : end.log.t;
              check(!!end.card && end.card.b <= end.queue.t + NEAR && end.rows.every((x) => !meets(x, end.card)) && end.card.t >= top - NEAR,
                `cx queue dock, ${at}, CQ3: the approval stands over the queue, clear of each row of it, whole on the page under its header`,
              { card: end.card, queue: end.queue, rows: end.rows.map(span), head: end.head, log: end.log, where: end.where });
              if (tall < 1) console.log(`  note  cx queue dock, ${at}: the approval's top ${end.card && end.card.t}, the header's foot ${top}, Work locally ${end.where ? span(end.where) : 'not shown'}`);
              // CQ7.
              if (tall === 1) {
                check(!!end.where && !!end.card && end.card.b <= end.where.t + NEAR,
                  `cx queue dock, ${at}, CQ7: Work locally stays under the approval's card, as Codex's page keeps its run location under a request`,
                  { card: end.card, where: end.where });
              } else {
                check(!end.where, `cx queue dock, ${at}, CQ7: in the short tab, which has no room for the card whole with it, Work locally gives way to the card`,
                  { card: end.card, where: end.where, head: end.head });
              }
            }
            // CQ4.
            const rough = roughRows(end);
            check(rough.length === 0, `cx queue dock, ${at}, CQ4: each row of the queue is one line, its words cut to it, its mark on its middle, its buttons clear of its words and within it, the rows even`,
              { rough, rows: end.rows });
            // CQ5.
            const over = end.queue.scrollH > end.queue.clientH + 1;
            const scrolled = over ? await f.evaluate(scrollQueue).catch(() => null) : null;
            const panelFloor = Math.max(...[end.where, end.box].filter(Boolean).map((x) => x.b), 0);
            const most = Math.min(0.3 * end.h, Math.max(YIELD, end.h - YIELD_FROM));
            check(end.queue.b - end.queue.t <= most + 1 && (!over || (!!scrolled && scrolled.went > 0 && end.queue.overflowY === 'auto' && panelFloor <= end.h + NEAR)),
              `cx queue dock, ${at}, CQ5: the queue's panel is no higher than ${Math.round(most)}px${over ? ', scrolls within itself to its last row, and the message box\'s panel stays whole on the page' : ''}`,
              { queue: end.queue, h: end.h, scrolled, panelFloor });
            if (tall < 1) check(over, `cx queue dock, ${at}: in the short tab four messages are more than the queue's panel holds`, { queue: end.queue, h: end.h });
            await read('end');
            const yields = tall < 1 && ask !== 'none';
            if (queued === 1 || tall < 1) await picture(`${want}-${queued}-${ask}`, { features: ['cx-queue-dock'], part: EDITOR, settle: 300,
              expect: `A Codex chat tab about ${want} pixels wide${tall < 1 ? ' and short' : ''}, at the end of a long run of "Look at part N of the parser" messages and their replies, the last turn running${ask === 'none' ? '' : ', the card asking to allow "npm test" right over the bar, its title "Allow this command?" whole under the page\'s header'}. In the bar, over ${yields ? 'the plan bar, with no Work locally row under it while the card waits' : 'the plan bar, Work locally and the message box'}, a panel listing ${queued === 1 ? 'one queued message' : 'four queued messages'}, each on one line: a mark at its left (an arrow under two lines, a round D for "Docs writer", Agent Tower's mark, a small picture), its words cut with an ellipsis where they do not fit, and its buttons at its right: a bin, a pencil, an up arrow and "…", with no pencil on the Docs writer and Agent Tower lines${tall < 1 ? `; the panel has a scrollbar, its last row out of sight under it${ask === 'none' ? ', the message box whole under it' : ''}` : ''}. Not: a queued message in the log or under the card, words over the buttons, a row of two lines, rows over each other, the box pushed out of the page${ask === 'none' ? '' : ', the card\'s title cut by the header'}.` });
            // CQ7, once the approval is no longer waiting.
            if (yields) {
              const gone = `${at}, the approval no longer waiting`;
              if (check(await post('reset', 'none', queued, gone), `cx queue dock, ${gone}: the page draws the view`, await read(null))) {
                const back = await read('end');
                check(!!back && !back.card && !!back.where && !!back.box && back.where.t < back.box.t && back.queue.b <= floorOf(back) + NEAR,
                  `cx queue dock, ${gone}, CQ7: Work locally is back over the message box, under the queue`, back && { where: back.where, box: back.box, queue: back.queue, plan: back.plan });
              }
            }
            // CQ6.
            if (queued === 1) {
              const more = `${at}, one more queued`;
              /* The second message is read once the page has drawn it. Where the rows are gone by then and the host sent
                 a view of its own after the step's (hostViews), that view took the queue away, as above: the step's
                 view with one message and then with two are sent again and read again, at most SENDS times. Rows gone
                 with no view of the host's in between are the page's own doing, and the check below says so. */
              let drew = false, r = null, host = '';
              for (let sent = 1; sent <= SENDS; sent++) {
                if (sent > 1 && !(await post('reset', ask, 1, more))) break;
                const before = await f.evaluate(hostViews).catch(() => '');
                drew = await post('update', ask, 2, more);
                if (!drew) break;
                r = await read(null);
                const after = await f.evaluate(hostViews).catch(() => '');
                host = `${before} then ${after}`;
                if ((r && r.rows.length === 2) || !before || after === before) break;
                console.log(`  note  cx queue dock, ${more}: the host sent a view of its own after the step's (${before} then ${after}), and the queue showed ${r ? r.rows.length : '-'} rows; the step's view is sent again`);
              }
              if (check(drew, `cx queue dock, ${more}: the page draws the second message`, r || await read(null))) {
                const last = r && r.rows[r.rows.length - 1];
                const onBar = ask === 'none' || (!!r && !!r.card && Math.abs((r.card.b - end.card.b) - (r.bar.t - end.bar.t)) <= STILL && r.card.b <= r.queue.t + NEAR);
                check(!!r && r.rows.length === 2 && r.queue.parent === 'dock' && r.queue.inLog === 0 && onBar && !!last
                  && last.t >= r.queue.t - NEAR && last.b <= r.queue.b + NEAR && roughRows(r).length === 0,
                `cx queue dock, ${more}, CQ6: the new message joins the queue in the bar, the approval stays on the bar, and the last row shows whole`,
                r && { before: end.card, card: r.card, barWas: end.bar.t, bar: r.bar.t, queue: r.queue, rows: r.rows.map(span), rough: roughRows(r), host });
              }
            }
          }
        }
      }
    }
  } finally {
    await layout(0).catch(() => {});
    await opened.done().catch(() => {});
  }
}

module.exports = { run: sideBarAwayFor(run), viewOf, readQueue, roughRows, QUEUE, LINE };
