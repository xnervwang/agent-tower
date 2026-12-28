// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * rail-clear: the rail on the right edge of a Claude Code and an OpenCode page beside the scrollbar and beside an open
 * request (media/rail-over.js, claude-row-look.css), for test/vscode/chat/run.js. A made-up conversation of TURNS
 * turns, long enough that the log scrolls, is posted to the page the way the extension posts one, its last turn waiting
 * on a request: a command's approval, a plan to accept on a Claude Code page, and a question. Each is read on pages
 * about 300, 700 and 1200 pixels wide (a share of the editor area, or the chat alone with the window zoomed for the wide
 * one) in the window as it is, and at 300 and 700 in a window SHORT pixels high, where the rail has no room over
 * the request; each with the log at its end and scrolled to its middle, where the request still waits right above the
 * message box:
 *   - the open request shows, as wide as the message box, and the log scrolls, so that its scrollbar is drawn;
 *   - no words of the card are cut short: each answer's words, and the placeholder of the box for other words, fit
 *     whole; nothing of the card runs past the page's right side; the elements by the card's top right corner, just
 *     inside its rounding, and at the middle of its right edge are the card;
 *   - where the card, with the figure standing on its top edge, starts at least the rail's height and 4px over and
 *     under it down the log's part of the page, the rail shows, ends 4px over the card and its figure and meets
 *     neither, stands at the scrollbar's left (no part of it over the scrollbar, the point in the scrollbar's middle
 *     level with it the log's), the element at the middle of each of its buttons is the button itself, and no words of
 *     the log are under it;
 *   - where the card starts higher than that, the rail is hidden (rail-by) while the request waits;
 *   - on a page 400 pixels wide or narrower (NARROW), which keeps no room for the rail (media/rail-peek.js), the log's
 *     column has the panel's 16px margin at both sides, the scrollbar counted in the right one, and at rest the rail is
 *     not drawn and takes no clicks; once the log is scrolled by the wheel it shows, and is read as above, but for the
 *     words of the log, which it stands over while it is in use.
 * The command's approval is read again at about 700 and 300 pixels with a message of yours queued while it waits, which
 * the log shows after it and which pushes it up as the log follows its end: at the log's end and scrolled up 120px, the
 * rail ends 4px over the request and the points by its top right corner and at its right edge are the request's, or the
 * rail is hidden for want of room.
 * Both cases are seen on each page. In the short window, the rail comes back as the window grows tall again with the
 * request still waiting, standing over it, and, back in the short window, once the request is answered. A question a
 * Claude Code page puts in the message box's place stays there when the next view is posted, so it is the last of that
 * page's requests. The layout, the window's size, the zoom and the side bars are put back as they were.
 */
const path = require('path');
const vm = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'ui', 'view-model.js'));
const common = require('./t3-replies-common');
const { helpers } = require('./window');
const { roomFor } = require('./claude-two-sides');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
/* Enough turns that the log scrolls on the wide page too. */
const TURNS = 40;
const WIDTHS = [300, 700, 1200];
/* The window's height where the rail has no room over a request, and the widths read there. */
const SHORT = 560;
const SHORT_WIDTHS = [300, 700];
/* The widths a request is read at with a message queued after it. */
const QUEUED_WIDTHS = [700, 300];
/* How close a page's width has to come to the width wanted. */
const FIT = 24;
/* The gap the rail keeps above the request under it, and the room it needs above and below itself to show
   (rail-over.js). */
const OVER = 4;
/* The widest page that keeps no room for the rail (rail-peek.js RAIL_NARROW), and the panel's margin there. */
const NARROW = 400;
const EDGE = 16;
const PLAN = '## Plan\n\n1. Split the parser into a reader and a checker.\n2. Stream files over 5 MB.\n3. Update the docs.';

/* The view of a conversation of `engine` ('claude' or 'opencode'): TURNS turns of a message and a reply of a few
   lines, then one that waits on the request `ask` ('approval', 'question' or 'plan'), or with `settled` has it answered;
   with `queued` a message of yours queued while it waits, which the log shows after it. */
function viewOf(engine, ask, now, settled, queued) {
  const at = (s) => now - 3600000 + s * 1000;
  const events = [];
  for (let i = 0; i < TURNS; i++) {
    const t0 = i * 20;
    events.push({ type: 'userMessage', text: `Look at part ${i + 1} of the parser and say what it does.`, at: at(t0) },
      { type: 'turnStart', turnId: `rc-${i}`, at: at(t0) },
      { type: 'text', delta: `Part ${i + 1} reads one line of the file at a time.\n\nIt keeps the line's number for the errors it reports, and hands the line to the checker.`, at: at(t0 + 2) },
      { type: 'turnEnd', turnId: `rc-${i}`, reason: 'endTurn', at: at(t0 + 3) });
  }
  const t0 = TURNS * 20;
  const bash = engine === 'claude' ? 'Bash' : 'bash';
  events.push({ type: 'userMessage', text: 'Run the tests, then tell me what failed.', at: at(t0) }, { type: 'turnStart', turnId: 'rc-last', at: at(t0) });
  if (ask === 'approval') {
    events.push({ type: 'toolCall', id: 'rc-call-1', name: bash, input: { command: 'npm test', description: 'Run the tests' }, at: at(t0 + 1) },
      { type: 'permission', requestId: 'rc-req-1', toolId: 'rc-call-1', at: at(t0 + 2), request: { kind: 'command', tool: bash, command: 'npm test', summary: 'Run the tests' } });
  } else if (ask === 'question') {
    events.push({ type: 'question', requestId: 'rc-ask-1', message: 'Which tests should run first?', at: at(t0 + 1),
      schema: { type: 'object', properties: { first: { type: 'string', title: 'Which tests should run first?', enum: ['The parser tests', 'The checker tests'] } }, required: ['first'] } });
  } else {
    events.push({ type: 'permission', requestId: 'rc-plan-1', at: at(t0 + 1),
      request: { kind: 'other', tool: 'ExitPlanMode', summary: 'Accept this plan?', plan: PLAN } });
  }
  if (settled) {
    events.push(ask === 'question'
      ? { type: 'questionSettled', requestId: 'rc-ask-1', action: 'accept', answer: { first: 'The parser tests' }, at: at(t0 + 5) }
      : { type: 'permissionSettled', requestId: ask === 'plan' ? 'rc-plan-1' : 'rc-req-1', decision: 'deny', choice: 'decline', at: at(t0 + 5) });
  }
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
  if (queued) events.push({ type: 'ui.queued', text: 'Then run the linter too, and say what it finds in the parser.', at: at(t0 + 4) });
  s = vm.reduceAll(events, s, now);
  return vm.toView(s);
}

/* In the page: the log, its column and its scrollbar, the rail and its buttons, whether it is drawn and takes clicks,
   the open request's card, the figure on its top edge and the message box, words of the log under the rail and words of
   the card cut short, and whose the points checked are. `arg` is where the log is scrolled first, 'end' or 'middle',
   or { where, peek }: with `peek` a turn of the wheel that moves nothing is given to the log first, which shows the
   rail of a narrow page (rail-peek.js). */
function readClear(arg) {
  const where = arg && typeof arg === 'object' ? arg.where : arg;
  const log = document.getElementById('log');
  if (!log) return null;
  if (where === 'end') log.scrollTop = log.scrollHeight;
  else if (where === 'middle') log.scrollTop = Math.round((log.scrollHeight - log.clientHeight) / 2);
  if (arg && typeof arg === 'object' && arg.peek) log.dispatchEvent(new WheelEvent('wheel', { deltaY: 0, bubbles: true }));
  const r1 = (n) => Math.round(n * 10) / 10;
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: r1(r.left), right: r1(r.right), top: r1(r.top), bottom: r1(r.bottom) }; };
  const shownEl = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && e.getBoundingClientRect().width > 0 && getComputedStyle(e).display !== 'none'
    && getComputedStyle(e).visibility !== 'hidden';
  const named = (e) => (e ? `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${typeof e.className === 'string' && e.className.trim() ? `.${e.className.trim().split(/\s+/).join('.')}` : ''}` : null);
  const meets = (a, b) => !!a && !!b && a.right > b.left + 0.5 && a.left < b.right - 0.5 && a.bottom > b.top + 0.5 && a.top < b.bottom - 0.5;
  const rail = document.getElementById('rail');
  const railOn = shownEl(rail);
  const rb = railOn ? box(rail) : null;
  /* Laid out and shown, and also drawn and taking clicks: a narrow page's rail at rest is neither
     (claude-row-look.css). */
  const railDrawn = railOn && parseFloat(getComputedStyle(rail).opacity) > 0.99;
  const railClicks = railOn && getComputedStyle(rail).pointerEvents !== 'none';
  /* The rail kept, but hidden for want of room (rail-over.js, claude-row-look.css). */
  const railHidden = !!rail && !rail.hidden && rail.getClientRects().length > 0 && getComputedStyle(rail).visibility === 'hidden';
  const mid = document.getElementById('middle');
  const card = [...document.querySelectorAll('#log > .permission:not(.settled), #log > .question:not(.settled), #dock > .permission:not(.settled), #dock > .question:not(.settled)')]
    .filter(shownEl).pop() || null;
  const cb = card ? box(card) : null;
  /* The figure on the card's top edge (claude-perch.js), where it is drawn. */
  const perch = card && card.previousElementSibling && card.previousElementSibling.classList.contains('cc-perch') ? card.previousElementSibling.querySelector('.cc-perch-stage') : null;
  const figure = shownEl(perch) && perch.getBoundingClientRect().height > 0 ? box(perch) : null;
  /* The card's top right rounding, inside which the points by its corner are taken. */
  const round = card ? parseFloat(getComputedStyle(card).borderTopRightRadius) || 0 : 0;
  const lb = box(log);
  const ls = getComputedStyle(log);
  const sb = log.offsetWidth - log.clientWidth;
  const column = { left: r1(lb.left + parseFloat(ls.paddingLeft)), right: r1(lb.left + log.clientWidth - parseFloat(ls.paddingRight)) };
  const railButtons = railOn ? [...rail.querySelectorAll('.rail-btn')].filter(shownEl).map((b) => {
    const x = box(b);
    const at = document.elementFromPoint((x.left + x.right) / 2, (x.top + x.bottom) / 2);
    return { id: b.id, ...x, own: !!at && (at === b || b.contains(at)), at: named(at) };
  }) : [];
  /* The element at the scrollbar's middle, level with the rail's middle: the log, where the scrollbar is drawn. */
  const barAt = railOn && sb > 0 ? document.elementFromPoint(lb.left + log.offsetWidth - sb / 2, (rb.top + rb.bottom) / 2) : null;
  const pointOwn = (x, y) => { const at = document.elementFromPoint(x, y); return { own: !!at && !!card && (at === card || card.contains(at)), at: named(at) }; };
  /* Words of the log, outside the open card, whose lines the rail covers. */
  const under = [];
  if (rb && railDrawn) {
    const walk = document.createTreeWalker(log, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walk.nextNode()) && under.length < 5) {
      if (!n.data.trim() || (card && card.contains(n))) continue;
      const host = n.parentElement;
      if (!host || !shownEl(host)) continue;
      const hb = host.getBoundingClientRect();
      if (hb.bottom < rb.top || hb.top > rb.bottom) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const q of range.getClientRects()) {
        if (q.width > 0 && meets({ left: q.left, right: q.right, top: q.top, bottom: q.bottom }, rb)) { under.push({ text: n.data.trim().slice(0, 40), in: named(host), right: r1(q.right) }); break; }
      }
    }
  }
  /* Words of the card cut short: an answer's words wider than their box, or the placeholder of the box for other words
     wider than the room the box gives it. */
  const cut = [];
  if (card) {
    const cv = document.createElement('canvas').getContext('2d');
    for (const e of card.querySelectorAll('.perm-actions > button[data-decision] .perm-words, .q-option .q-label'))
      if (shownEl(e) && e.scrollWidth > e.clientWidth + 1) cut.push({ what: 'answer', text: e.textContent.trim(), scroll: e.scrollWidth, client: e.clientWidth });
    const deny = card.querySelector('.perm-deny');
    if (shownEl(deny) && deny.placeholder && !deny.value) {
      const cs = getComputedStyle(deny);
      cv.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const need = cv.measureText(deny.placeholder).width;
      const room = deny.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (need > room + 0.5) cut.push({ what: 'placeholder', text: deny.placeholder, need: Math.round(need), room: Math.round(room) });
    }
  }
  const message = document.getElementById('composer');
  const bottom = document.getElementById('bottom');
  return {
    agent: document.body.dataset.agent || '', page: innerWidth, height: innerHeight, dpr: devicePixelRatio, sb, scrolls: log.scrollHeight > log.clientHeight + 1, scrollTop: Math.round(log.scrollTop),
    log: lb, column, rail: rb, railOn, railDrawn, railClicks, railHidden, railBy: !!rail && rail.classList.contains('rail-by'), railH: rail ? r1(rail.getBoundingClientRect().height) : 0,
    midTop: mid ? r1(mid.getBoundingClientRect().top) : 0, railButtons, railCovered: railButtons.filter((b) => !b.own),
    bar: barAt ? { at: named(barAt), log: barAt === log } : null,
    card: cb, cardIn: card && card.parentElement ? card.parentElement.id : null, by: !!card && card.classList.contains('rail-by'),
    barBy: !!bottom && bottom.classList.contains('rail-by'), round, figure,
    top: cb ? Math.min(cb.top, figure ? figure.top : cb.top) : null,
    corner: cb ? [pointOwn(cb.right - round - 1.5, cb.top + 1.5), pointOwn(cb.right - 1.5, cb.top + round + 1.5)] : null,
    edge: cb ? pointOwn(cb.right - 2, (cb.top + cb.bottom) / 2) : null,
    message: shownEl(message) ? box(message) : null,
    /* Your messages queued in the log after the open request (chat.js keeps #queued at the log's end). */
    queued: card ? [...log.querySelectorAll('#queued > .queued-msg')].filter((q) => shownEl(q) && (card.compareDocumentPosition(q) & Node.DOCUMENT_POSITION_FOLLOWING)).length : 0,
    overlap: meets(cb, rb), figureOverlap: meets(figure, rb), under, cut,
  };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const PX = await SP.screenPx(t.page);
  const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const { setting } = helpers(call);
  /* Takes the first, second or third picture of a page of `kind`, or with any other `n` the one of its short window. */
  const picture = (kind, n, opts) => {
    if (kind === 'Claude Code') {
      if (n === 1) return shot('rail-clear-claude-01-approval-300', opts);
      if (n === 2) return shot('rail-clear-claude-02-plan-700', opts);
      if (n === 3) return shot('rail-clear-claude-03-approval-1200', opts);
      return shot('rail-clear-claude-04-approval-300-short', opts);
    }
    if (n === 1) return shot('rail-clear-opencode-01-approval-300', opts);
    if (n === 2) return shot('rail-clear-opencode-02-question-700', opts);
    if (n === 3) return shot('rail-clear-opencode-03-approval-1200', opts);
    return shot('rail-clear-opencode-04-approval-300-short', opts);
  };
  const update = (section, key, value) => call(`await vscode.workspace.getConfiguration(arg[0]).update(arg[1], arg[2] === null ? undefined : arg[2], vscode.ConfigurationTarget.Global);
    return true;`, [section, key, value === undefined ? null : value]);
  const zoomWas = await call('return vscode.workspace.getConfiguration("window").inspect("zoomLevel").globalValue;');
  const navWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("conversationNavigation").globalValue;');
  const layout = (share) => call(share ? 'await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;'
    : 'await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;', share || 0);
  /* The window `h` page pixels high, or with h null its own size again, its width and its scale kept (screen-px.js
     sizer: a window drawn at another scale keeps it, which page.setViewportSize would take away). Each time the page's
     height is read back: back at its own size, the window is as high as it was before it was made short. */
  const size = await SP.sizer(page);
  await size.back();
  let tall = null;
  const heightTo = async (h) => {
    const was = await page.evaluate(() => [window.innerWidth, window.innerHeight, window.devicePixelRatio]);
    if (h !== null && !tall) tall = was;
    const got = h === null ? await size.back() : await size.to(null, h);
    await sleep(500);
    const now = await page.evaluate(() => [window.innerWidth, window.innerHeight, window.devicePixelRatio]);
    const want = h === null ? (tall ? tall[1] : now[1]) : h;
    if (h === null) tall = null;
    check(!!got && Math.abs(now[1] - want) <= 2 && Math.abs(now[0] - was[0]) <= 2 && now[2] === was[2],
      `the window is brought ${h === null ? 'back to its own size' : `to ${h} pixels high`}, as wide as it was and drawn at its scale`, { want, was, now });
  };
  const readings = [];
  let reopen = null;
  let short = false;
  try {
    await setting('agentTower.chat.conversationNavigation', true);
    reopen = await roomFor(page, call);
    /* One page: `kind` names it, `open` opens it and gives { id, f, close }, and `asks` lists the requests it is read
       with. */
    const onePage = async (kind, open, engine, asks) => {
      const conv = await open();
      if (!check(!!conv && !!conv.f, `a new ${kind} conversation opens in a tab`)) return;
      let f = conv.f;
      const again = async () => { f = await frameWith(page, '#input', 20000, conv.id) || f; return f; };
      /* The page's width once two reads 300 ms apart agree. */
      const settled = async () => {
        await again();
        let last = 0;
        return await until(async () => { const v = await f.evaluate(() => document.documentElement.clientWidth).catch(() => 0); const same = v > 0 && v === last; last = v; return same ? v : null; }, 15000, 300) || last;
      };
      /* The page about `want` pixels wide: a share of the editor area at no zoom where the area is wider, else the chat
         alone with the window zoomed in or out until the page is that wide. */
      const widthOf = async (want) => {
        await layout(0);
        await update('window', 'zoomLevel', 0);
        let vw = await settled();
        if (want < vw - 240) {
          const area = await page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
          let share = want / area;
          for (let i = 0; i < 5 && Math.abs(vw - want) > FIT; i++) {
            await layout(Math.min(0.85, Math.max(0.08, share)));
            vw = await settled();
            share *= want / vw;
          }
          return vw;
        }
        let z = 0;
        for (let i = 0; i < 6 && Math.abs(vw - want) > FIT; i++) {
          const win = await page.evaluate(() => window.innerWidth);
          const chrome = win - vw;
          const device = win * 1.2 ** z;
          z = Math.log(device / (want + chrome)) / Math.log(1.2);
          await update('window', 'zoomLevel', Math.round(z * 1000) / 1000);
          vw = await settled();
        }
        return vw;
      };
      const seen = { room: 0, none: 0 };
      /* The checks of one page `vw` wide; `low` for the short window. */
      const measure = async (ask, want, vw, low) => {
        for (const where of ['end', 'middle']) {
          const tag = `${kind}, ${ask}, ${vw}px wide${low ? `, the window ${SHORT}px high` : ''}, the log at its ${where}`;
          await f.evaluate(readClear, where);
          await sleep(400);
          const narrow = vw <= NARROW;
          let r = await until(async () => { const x = await f.evaluate(readClear, where).catch(() => null); return x && x.card && x.message && ((x.railOn && !x.overlap) || x.railHidden) ? x : null; }, 5000, 250)
            || await f.evaluate(readClear, where).catch(() => null);
          if (narrow && r) {
            /* At rest, once the rail shown for the reading before has gone, then with the rail shown by a turn of the
               wheel. */
            r = await until(async () => { const x = await f.evaluate(readClear, where).catch(() => null); return x && x.card && x.message && (!x.railOn || !x.railDrawn) ? x : null; }, 4000, 250) || r;
            if (r.railOn) {
              check(!r.railDrawn && !r.railClicks, `${tag}: at rest the rail of a page this narrow is not drawn and takes no clicks`, { drawn: r.railDrawn, clicks: r.railClicks, rail: r.rail });
            }
            check(near(r.column.left - r.log.left, EDGE) && near(r.log.right - r.column.right, EDGE),
              `${tag}: the log's column has the panel's ${EDGE}px margin at both sides, the scrollbar counted in the right one, as no room is kept for the rail`, { column: r.column, log: r.log, sb: r.sb });
            const peeked = await f.evaluate(readClear, { where, peek: true }).catch(() => null);
            if (peeked && peeked.railOn) check(peeked.railDrawn && peeked.railClicks, `${tag}: once the log is scrolled by the wheel the rail is drawn and takes clicks`, { drawn: peeked.railDrawn, clicks: peeked.railClicks });
            if (peeked) r = peeked;
          }
          readings.push({ kind, ask, want, low, where, r });
          if (!check(!!r && r.agent === kind && !!r.card && !!r.message && (r.railOn || r.railHidden), `${tag}: the page shows the open request and the message box, and has its rail`, r)) continue;
          check(r.scrolls && r.sb > 0, `${tag}: the log scrolls and draws its scrollbar`, { scrolls: r.scrolls, sb: r.sb });
          check(near(r.card.left, r.message.left, 1) && near(r.card.right, r.message.right, 1), `${tag}: the card is as wide as the message box, over it`, { card: r.card, message: r.message, cardIn: r.cardIn });
          check(r.card.right <= r.page + 0.5, `${tag}: nothing of the card runs past the page's right side`, { card: r.card, page: r.page });
          check(!r.cut.length, `${tag}: no words of the card are cut short: its answers and the placeholder of the box for other words are whole`, { cut: r.cut, card: r.card });
          check(r.corner.every((x) => x.own) && r.edge.own, `${tag}: the elements by the card's top right corner, inside its ${r.round}px rounding, and at the middle of its right edge are the card`,
            { corner: r.corner, edge: r.edge, card: r.card, rail: r.rail });
          /* Where the card and its figure start down the log's part of the page, and the room the rail needs there. */
          const room = r.top - r.midTop;
          const need = r.railH + 2 * OVER;
          if (r.railOn) {
            seen.room++;
            check(room >= need - 1, `${tag}: the rail shows where the card starts ${Math.round(room)}px down, room for its ${r.railH}px and ${OVER}px over and under it`, { room, need });
            check(r.rail.bottom <= r.top - OVER + 0.5 && !r.overlap && !r.figureOverlap, `${tag}: the rail ends ${OVER}px over the card and the figure on it, meeting neither`,
              { card: r.card, top: r.top, figure: r.figure, rail: r.rail });
            check(r.rail.right <= r.log.right - r.sb + 0.5 && !!r.bar && r.bar.log,
              `${tag}: the rail stands at the scrollbar's left, and the element at the scrollbar's middle, level with the rail, is the log`, { rail: r.rail, log: r.log, sb: r.sb, bar: r.bar });
            check(!r.railCovered.length, `${tag}: the element at the middle of each of the rail's buttons is the button itself`, { covered: r.railCovered, card: r.card });
            if (!narrow) check(!r.under.length, `${tag}: no words of the log are under the rail`, { under: r.under, rail: r.rail, column: r.column });
          } else {
            seen.none++;
            check(r.railHidden && r.railBy && room < need + 1, `${tag}: where the card starts ${Math.round(room)}px down, short of the rail's ${need}px, the rail is hidden while the request waits`,
              { room, need, railHidden: r.railHidden, railBy: r.railBy });
          }
          const opts = (expect, part) => ({ features: ['rail-clear'], ...(part ? { part } : {}), expect });
          if (!low && where === 'end' && want === 300 && ask === 'approval') {
            await f.evaluate(readClear, { where, peek: true }).catch(() => null);
            await picture(kind, 1, opts(`A ${kind} conversation about 300 pixels wide, the chat's editor group at the left beside an empty one, scrolled to its end just after a turn of the wheel: right above the message box the request card asking to run "npm test", as wide as the message box, its fourth answer's words whole; the replies above it run on to about 16 pixels from the page's right side, as far as the message box does. On the right edge the scrollbar's thumb, and just left of it the strip of five buttons (to the top, up, a tall one with a chevron, down, to the bottom), shown while the log is scrolled, standing above the card${kind === 'Claude Code' ? ' and the small orange figure on its top edge' : ''}, clear of it, over the right end of the replies' lines. Not: a button over the card or its top right corner, the buttons over the scrollbar's thumb, "…" cutting the card's words, or the replies ending short of the message box's right edge.`, EDITOR));
          }
          if (!low && where === 'middle' && want === 700 && ask === (kind === 'OpenCode' ? 'question' : 'plan')) {
            await picture(kind, 2, opts(`A ${kind} conversation about 700 pixels wide, scrolled to the middle of a long run of "Look at part N of the parser" messages and their replies; right above the message box the open ${ask === 'plan' ? '"Accept this plan?" card' : 'card asking "Which tests should run first?"'} as wide as the message box, and the strip of five buttons at the right, just left of the scrollbar, standing above the card, clear of it. Not: a button over the card's top right corner or its right edge, or the buttons over the scrollbar.`, EDITOR));
          }
          if (!low && where === 'end' && want === 1200 && ask === 'approval') {
            await picture(kind, 3, opts(`A ${kind} conversation about 1200 pixels wide, the window zoomed so that the page is that wide (a window zoomed in has the picture of the whole window; one zoomed out can give a picture larger than the window, which then fills its top left, the rest blank), scrolled to its end: right above the message box the request card asking to run "npm test", as wide as the message box, and the strip of five buttons at the right beside the scrollbar, above the card, clear of it. Not: a button over the card's top right corner.`));
          }
          if (low && where === 'end' && want === 300 && ask === 'approval') {
            await picture(kind, 4, opts(`The same ${kind} conversation about 300 pixels wide in a window ${SHORT} pixels high: the request card asking to run "npm test" fills most of the log over the message box, as wide as the message box, its fourth answer's words whole, and no strip of buttons at the right edge, which has no room above the card. Not: buttons over the card, the card narrower than the message box, or its words cut with "…".`, EDITOR));
          }
        }
      };
      try {
        for (const ask of asks) {
          await again();
          await f.evaluate((v) => window.postMessage({ type: 'reset', items: v.items, head: v.head, now: Date.now() }, '*'), viewOf(engine, ask, Date.now()));
          for (const want of WIDTHS) {
            const vw = await widthOf(want);
            if (!check(Math.abs(vw - want) <= FIT, `${kind}, ${ask}: the page is brought to about ${want} pixels wide`, { want, got: vw })) continue;
            await measure(ask, want, vw, false);
          }
          if (ask === 'approval') {
            /* A message queued while the request waits comes after it in the log, which follows its end and pushes the
               request up: the rail stays over it, read at the log's end and after it is scrolled up a little. */
            for (const want of QUEUED_WIDTHS) {
              const vw = await widthOf(want);
              if (!check(Math.abs(vw - want) <= FIT, `${kind}, ${ask} with a message queued: the page is brought to about ${want} pixels wide`, { want, got: vw })) continue;
              await again();
              await f.evaluate((v) => window.postMessage({ type: 'update', items: v.items, head: v.head, now: Date.now() }, '*'), viewOf(engine, ask, Date.now(), false, true));
              await sleep(800);
              for (const where of ['end', 'up']) {
                const tag = `${kind}, ${ask} with a message queued after it, ${vw}px wide, the log ${where === 'end' ? 'at its end' : 'scrolled up 120px from its end'}`;
                /* Scrolls there first and reads a moment later, since the rail is measured again in the animation frame
                   after a scroll. */
                await f.evaluate((up) => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight - l.clientHeight - up; }, where === 'up' ? 120 : 0);
                await sleep(400);
                const r = await f.evaluate(readClear, { where: null, peek: true }).catch(() => null);
                readings.push({ kind, ask, want, low: false, where: `queued-${where}`, r });
                if (!check(!!r && !!r.card && r.queued > 0, `${tag}: the request waits with the queued message after it`, r && { card: r.card, queued: r.queued })) continue;
                if (r.railOn) {
                  check(!r.overlap && !r.figureOverlap && r.rail.bottom <= r.top - OVER + 0.5, `${tag}: the rail ends ${OVER}px over the request, meeting neither it nor its figure`,
                    { card: r.card, top: r.top, figure: r.figure, rail: r.rail });
                  check(r.corner.every((x) => x.own) && r.edge.own, `${tag}: the elements by the request's top right corner and at the middle of its right edge are the request`, { corner: r.corner, edge: r.edge, rail: r.rail });
                } else check(r.railHidden && r.railBy, `${tag}: with no room over the request, the rail is hidden`, { railHidden: r.railHidden, railBy: r.railBy });
              }
            }
            await f.evaluate((v) => window.postMessage({ type: 'reset', items: v.items, head: v.head, now: Date.now() }, '*'), viewOf(engine, ask, Date.now()));
            await sleep(800);
          }
          await update('window', 'zoomLevel', 0);
          await heightTo(SHORT);
          short = true;
          try {
            for (const want of SHORT_WIDTHS) {
              const vw = await widthOf(want);
              if (!check(Math.abs(vw - want) <= FIT, `${kind}, ${ask}: in the short window the page is brought to about ${want} pixels wide`, { want, got: vw })) continue;
              await measure(ask, want, vw, true);
            }
            /* With the window tall again and the request still waiting, the rail is back over it. */
            await heightTo(null);
            short = false;
            const grown = await until(async () => { const x = await f.evaluate(readClear, 'end').catch(() => null); return x && x.railOn && x.card ? x : null; }, 5000, 250)
              || await f.evaluate(readClear, 'end').catch(() => null);
            check(!!grown && grown.railOn && !grown.railBy && !!grown.card && grown.rail.bottom <= grown.top - OVER + 0.5,
              `${kind}, ${ask}: with the window tall again, the rail comes back over the waiting request`, grown && { rail: grown.rail, top: grown.top, railBy: grown.railBy, height: grown.height });
            /* Short again, with the request answered: the rail is back. */
            await heightTo(SHORT);
            short = true;
            await until(async () => { const x = await f.evaluate(readClear, 'end').catch(() => null); return x && x.railHidden ? x : null; }, 5000, 250);
            /* The answer as the extension sends it once a request settles: the items that changed, over those shown. */
            await f.evaluate((v) => window.postMessage({ type: 'update', items: v.items, head: v.head, now: Date.now() }, '*'), viewOf(engine, ask, Date.now(), true));
            const answered = await until(async () => { const x = await f.evaluate(readClear, 'end').catch(() => null); return x && !x.card && x.railOn ? x : null; }, 8000, 250)
              || await f.evaluate(readClear, 'end').catch(() => null);
            check(!!answered && !answered.card && answered.railOn && !answered.railBy, `${kind}, ${ask}: in the short window, once the request is answered, the rail comes back`,
              answered && { card: answered.card, railOn: answered.railOn, railBy: answered.railBy, height: answered.height });
          } finally {
            if (short) await heightTo(null);
            short = false;
          }
        }
        check(seen.room > 0 && seen.none > 0, `${kind}: both cases are seen, the rail over a request (${seen.room} readings) and the rail hidden for want of room (${seen.none})`, seen);
      } finally {
        await layout(0).catch(() => {});
        await update('window', 'zoomLevel', zoomWas).catch(() => {});
        await conv.close().catch(() => {});
      }
    };

    await onePage('Claude Code', async () => {
      const c = await common.open(t, 'rail-clear');
      return c && { id: c.id, f: c.f, close: c.close };
    }, 'claude', ['approval', 'plan', 'question']);

    await onePage('OpenCode', async () => {
      await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
      const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
      await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
      const id = await until(async () => (await activeId()) || null, 30000);
      if (!id) return null;
      const f = await frameWith(page, '#input', 30000, id);
      return f && { id, f, close: () => call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");') };
    }, 'opencode', ['approval', 'question']);
    console.log(`  note  rail-clear readings ${JSON.stringify(readings.map((x) => ({ kind: x.kind, ask: x.ask, want: x.want, low: x.low, where: x.where,
      page: x.r && x.r.page, height: x.r && x.r.height, dpr: x.r && x.r.dpr, sb: x.r && x.r.sb, railOn: x.r && x.r.railOn, railHidden: x.r && x.r.railHidden, railH: x.r && x.r.railH, midTop: x.r && x.r.midTop,
      card: x.r && x.r.card, cardIn: x.r && x.r.cardIn, top: x.r && x.r.top, rail: x.r && x.r.rail, column: x.r && x.r.column, message: x.r && x.r.message, overlap: x.r && x.r.overlap, cut: x.r && x.r.cut, under: x.r && x.r.under })))}`);
  } finally {
    if (short) await heightTo(null).catch(() => {});
    await size.close();
    await layout(0).catch(() => {});
    await update('window', 'zoomLevel', zoomWas).catch(() => {});
    await setting('agentTower.chat.conversationNavigation', navWas === undefined ? null : navWas).catch(() => {});
    if (reopen) await reopen().catch(() => {});
    await page.mouse.move(5, 5).catch(() => {});
  }
}

module.exports = { run, readClear, viewOf, TURNS, WIDTHS, SHORT };
