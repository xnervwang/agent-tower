// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * cx-railcard: the rail on the right of a Codex page (top, previous, the list's handle, next, bottom) beside an open
 * request that waits right above the message box, for test/vscode/chat/run.js on the stand-in app-server
 * (lib/cx-timeline-rows.js): a command's approval, a change to a file's, an MCP server's form, Codex's suggestion of
 * settings and a question of Codex's own (in the message box's place), each with the page in a tab 1084 and 541
 * pixels wide and in the secondary side bar 346 and 262 wide, both in the window at its own height and in a window 600
 * pixels high.
 * Where the rail has room on the log's part of the page over the request, it stands there, as the rail beside Codex's
 * own page stays over Codex's message box with the approval in its place: no button of the card (its fold button, its
 * counts, its ×, its lists) is under the rail, the point in the middle of each is the button's own, and so is the point
 * in the middle of each of the rail's buttons (document.elementFromPoint); where the rail reaches into the bottom bar
 * past its fading strip, the bar's ground ends short of the rail. Where it has no room there, as over a tall request
 * in the short window, the rail is hidden while the request waits (rail-over.js puts rail-by on it, claude-row-look.css
 * hides it, as on a Claude Code or OpenCode page): the point in the middle of each of its buttons is not the button's,
 * and the points by the card's top right corner and at the middle of its right edge are the card's. Either way the card
 * is as wide as the message box and the box keeps its own width, the page's less --page-side at each side, and the
 * bottom bar its ground, the page's less the log's scrollbar: neither is narrowed for the rail. Both cases are seen in
 * a tab and in the side bar. In the short window, with the rail hidden over a command's approval, the rail comes back
 * when the window grows tall again with the request still waiting, and when it is answered in the short window; each
 * time the point in the middle of each of its buttons is again the button's own. A card in the message box's place is
 * as wide as the box, like Codex's question in that place, and no button of any card runs past the page's sides.
 * On a card with a file's change, the answers stand clear of the change's box and the row under it, with the card
 * scrolled to its top and to its end: in a low view a card that rises keeps its answers at its bottom and scrolls what
 * is above them (claude-view-under.css), so there the answers could cover that row.
 */
const cx = require('./cx-timeline-rows');
const SP = require('./screen-px');
const { sideLeftAsFound, sideBarAway } = require('./editor-room');
const { ownTabsClosed } = require('./own-tabs');

const EDITOR = '#workbench\\.parts\\.editor';
const AUX = '#workbench\\.parts\\.auxiliarybar';
const TAB_WIDTHS = [1084, 541];
const SIDE_WIDTHS = [346, 262];
/* The window's height for the short page, where a tall request leaves the rail no room over it. */
const SHORT = 600;
/* How far a right edge may sit from where it lines up before the misalignment counts. A card narrowed for the rail
   would lose the rail's whole width, tens of pixels, while edges a pixel or so apart do not show as misaligned; the
   page's fractional width and the log's scrollbar put the card about 1.1px past the message box's edge in macOS's side
   bar. 2px is the smallest step that reads as two edges rather than one. */
const OFF = 2;

const COMMAND_CHOICES = [
  { id: 'accept', label: 'Allow once' },
  { id: 'decline', label: 'Deny' },
  { id: 'cancel', label: 'Deny and stop the turn' },
];
const EDIT_CHOICES = [
  { id: 'accept', label: 'Allow once' },
  { id: 'acceptForSession', label: 'Allow for this session' },
  { id: 'decline', label: 'Deny' },
];
const BEFORE = 'const RATE = 0.05;\nfunction monthly(total) {\n  return total / 12;\n}\nmodule.exports = { monthly };\n';
const AFTER = 'const RATE = 0.05;\nconst MONTHS = 12;\nfunction monthly(total) {\n  return total / MONTHS;\n}\nfunction yearly(total) { return total; }\nmodule.exports = { monthly, yearly };\n';
const ASK = 'Which date format should the report use?';
const ASK_SCHEMA = { type: 'object', properties: { date_format: { type: 'string', title: 'Date format', description: ASK,
  oneOf: [{ const: 'ISO 8601', title: 'ISO 8601', description: 'Dates like 2024-03-09' }, { const: 'US', title: 'US', description: 'Dates like 03/09/2024' }] } } };
const settingsSchema = () => ({
  type: 'object', required: ['scope', 'reasoning_effort', 'max_concurrent_subagents'],
  properties: {
    scope: { type: 'string', title: 'Scope', oneOf: [{ const: 'now', title: 'Now' }, { const: 'save', title: 'Save' }, { const: 'no', title: 'No' }] },
    reasoning_effort: { type: 'string', title: 'Reasoning effort', enum: ['low', 'medium', 'high'], default: 'high' },
    max_concurrent_subagents: { type: 'integer', title: 'Subagent limit', default: 6, minimum: 3, maximum: 12 },
  },
});

/* The five requests, each the last event of a turn of two messages of yours, so that the rail shows. */
function casesOf(file) {
  return [
    { name: 'command', ask: { type: 'permission', requestId: 'rc-cmd', toolId: 'rcc1',
      request: { kind: 'command', tool: 'shell', title: 'Create the approval test file', summary: 'touch approval-test.txt', command: 'touch approval-test.txt', cwd: '/w', choices: COMMAND_CHOICES } },
    call: { type: 'toolCall', id: 'rcc1', name: 'shell', input: { command: 'touch approval-test.txt' } } },
    { name: 'edit', ask: { type: 'permission', requestId: 'rc-edit',
      request: { kind: 'edit', tool: 'apply_patch', heading: 'Edit files', title: 'Allow Codex to edit the following file?', summary: `Edit ${file}`, path: file,
        diff: { path: file, before: BEFORE, after: AFTER }, files: [{ path: file }], choices: EDIT_CHOICES } } },
    { name: 'mcp form', ask: { type: 'question', requestId: 'rc-form', server: 'ledger', message: 'Which month should the ledger total?',
      schema: { type: 'object', required: ['month'], properties: { month: { type: 'string', title: 'Month', enum: ['April', 'May', 'June'] } } } } },
    { name: 'settings', ask: { type: 'question', requestId: 'rc-set', server: 'codex_settings',
      message: 'Update my settings?\n\nReasoning effort · medium → high\nSubagent limit · 2 → 6', schema: settingsSchema() } },
    { name: 'question', ask: { type: 'question', requestId: 'rc-ask', message: ASK, schema: ASK_SCHEMA, source: 'requestUserInput', toolId: 'rc-ask-call', blocking: true } },
  ];
}

/* The view of case `c`'s turn, its request waiting, or with `settled` the request (a permission) answered. */
function viewOf(c, now, settled) {
  const at = (s) => now - 90000 + s * 1000;
  return cx.viewOf([
    { type: 'userMessage', text: 'Check the budget totals.', at: at(1) },
    { type: 'turnStart', turnId: 'rc0', at: at(1) },
    { type: 'text', delta: 'The totals add up, each category under its limit.', at: at(2) },
    { type: 'turnEnd', turnId: 'rc0', reason: 'endTurn', at: at(3) },
    { type: 'userMessage', text: 'Split the monthly total out.', at: at(10) },
    { type: 'turnStart', turnId: 'rc1', at: at(10) },
    ...(c.call ? [{ ...c.call, at: at(11) }] : []),
    { ...c.ask, at: at(12) },
    ...(settled ? [{ type: 'permissionSettled', requestId: c.ask.requestId, decision: 'deny', choice: 'decline', at: at(15) }] : []),
  ], now);
}

/* In the page: the open request, where it is (the log or the dock over the message box), the rail and its buttons,
   and each button of the card: its box, whether it is under the rail, and which element is at its middle. With the
   rail hidden for want of room, which elements are at the middle of its buttons, and at the points by the card's top
   right corner and at the middle of its right edge. */
function readRailCard() {
  const rail = document.getElementById('rail');
  const shownEl = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0
    && getComputedStyle(e).visibility !== 'hidden';
  const card = [...document.querySelectorAll('.permission:not(.settled), .question:not(.settled)')].filter(shownEl).pop();
  if (!card) return null;
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: Math.round(r.left * 10) / 10, right: Math.round(r.right * 10) / 10, top: Math.round(r.top * 10) / 10, bottom: Math.round(r.bottom * 10) / 10 }; };
  const railOn = shownEl(rail);
  const rb = railOn ? box(rail) : null;
  /* The rail kept in its place but hidden for want of room over the request (rail-over.js, claude-row-look.css). */
  const laid = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0;
  const railHidden = laid(rail) && getComputedStyle(rail).visibility === 'hidden';
  const meets = (a, b) => !!a && !!b && a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
  const named = (e) => `${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? `.${e.className.trim().split(/\s+/).join('.')}` : ''}`;
  const controls = [...card.querySelectorAll('button, a[href], [role="button"], summary, input, select, textarea, .cc-file-effect')].filter(shownEl)
    .filter((e) => !(e.tagName === 'INPUT' && (e.type === 'radio' || e.type === 'checkbox') && getComputedStyle(e).opacity === '0'));
  const cb = box(card);
  /* The card's own view, inside its edges: a window zoomed out draws a 1px edge a screen pixel wide (1.44px at level -2),
     so a button the card has scrolled down to its foot can have its middle on the card's bottom edge. */
  const ccs = getComputedStyle(card);
  const cv = { left: cb.left + (parseFloat(ccs.borderLeftWidth) || 0), right: cb.right - (parseFloat(ccs.borderRightWidth) || 0),
    top: cb.top + (parseFloat(ccs.borderTopWidth) || 0), bottom: cb.bottom - (parseFloat(ccs.borderBottomWidth) || 0) };
  const parts = controls.map((e) => {
    const b = box(e);
    const at = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
    /* Whether its middle is in the card's view: one scrolled out of it is the card's to show. */
    const inCard = (b.left + b.right) / 2 >= cv.left && (b.left + b.right) / 2 <= cv.right && (b.top + b.bottom) / 2 >= cv.top && (b.top + b.bottom) / 2 <= cv.bottom;
    /* And in the log's view, for a card in the log: one the log has scrolled out of view, as a card taller than the log
       in a short window has its title row, is the log's to show. */
    const lv = card.parentElement && card.parentElement.id === 'log' ? box(card.parentElement) : { left: 0, right: innerWidth, top: 0, bottom: innerHeight };
    const inView = (b.left + b.right) / 2 >= lv.left && (b.left + b.right) / 2 <= lv.right && (b.top + b.bottom) / 2 >= lv.top && (b.top + b.bottom) / 2 <= lv.bottom;
    /* The middle of the part of it under the rail: whose a click there is. */
    const ov = meets(b, rb) ? document.elementFromPoint((Math.max(b.left, rb.left) + Math.min(b.right, rb.right)) / 2, (Math.max(b.top, rb.top) + Math.min(b.bottom, rb.bottom)) / 2) : null;
    return { what: named(e), text: (e.getAttribute('aria-label') || e.title || e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40), box: b,
      underRail: meets(b, rb), inCard, inView, own: !!at && (at === e || e.contains(at)), railTakes: !!at && !!rail && rail.contains(at), at: at ? named(at) : null,
      coveredTo: ov ? (rail.contains(ov) ? `rail ${named(ov.closest('.rail-btn') || ov)}` : (ov === e || e.contains(ov) ? 'own' : named(ov))) : null };
  });
  const fold = card.querySelector('.perm-fold, .q-card-fold');
  /* The points by the card's top right corner, just inside its rounding, and at the middle of its right edge, and
     whose they are; `view` is whether the point is in the log's view, for a card in the log. */
  const round = parseFloat(ccs.borderTopRightRadius) || 0;
  const pointOf = (x, y) => {
    const v = card.parentElement && card.parentElement.id === 'log' ? box(card.parentElement) : { left: 0, right: innerWidth, top: 0, bottom: innerHeight };
    const at = document.elementFromPoint(x, y);
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, view: x >= v.left && x <= v.right && y >= v.top && y <= v.bottom,
      own: !!at && (at === card || card.contains(at)), at: at ? named(at) : null };
  };
  const corner = [pointOf(cb.right - round - 1.5, cb.top + 1.5), pointOf(cb.right - 1.5, cb.top + round + 1.5)];
  const edge = pointOf(cb.right - 2, (cb.top + cb.bottom) / 2);
  const log = document.getElementById('log');
  const dock = document.getElementById('dock');
  const bottom = document.getElementById('bottom');
  /* Each of the rail's buttons, and whose the point in its middle is: the button's, or what covers it. */
  const railButtons = railOn ? [...rail.querySelectorAll('.rail-btn')].filter(shownEl).map((b) => {
    const x = box(b);
    const at = document.elementFromPoint((x.left + x.right) / 2, (x.top + x.bottom) / 2);
    return { id: b.id, ...x, own: !!at && (at === b || b.contains(at)), at: at ? named(at) : null };
  }) : [];
  /* The same for the hidden rail's buttons: a click at a button's middle reaches it only if the element there is the
     button. */
  const hiddenButtons = railHidden ? [...rail.querySelectorAll('.rail-btn')].filter(laid).map((b) => {
    const x = box(b);
    const at = document.elementFromPoint((x.left + x.right) / 2, (x.top + x.bottom) / 2);
    return { id: b.id, top: x.top, bottom: x.bottom, own: !!at && (at === b || b.contains(at)), at: at ? named(at) : null };
  }) : [];
  const mid = document.getElementById('middle');
  /* The bottom bar's ground (chat.css #bottom's background, its size resolved on a probe as wide as the bar), and the
     strip at its top where the ground fades in. */
  let ground = null;
  if (bottom) {
    const cs = getComputedStyle(bottom);
    const size = String(cs.backgroundSize || '');
    let depth = 0;
    let first = '';
    for (const ch of size) { if (ch === ' ' && !depth) break; if (ch === '(') depth++; if (ch === ')') depth--; first += ch; }
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;left:0;top:0;height:0;visibility:hidden;pointer-events:none';
    probe.style.width = first && first !== 'auto' ? first : '100%';
    document.body.append(probe);
    const bb = box(bottom);
    ground = { left: bb.left, right: Math.round((bb.left + probe.getBoundingClientRect().width) * 10) / 10, size, fade: parseFloat(cs.paddingTop) || 0,
      by: bottom.classList.contains('rail-by') };
    probe.remove();
  }
  return {
    page: { width: innerWidth, height: innerHeight }, where: card.parentElement ? card.parentElement.id || named(card.parentElement) : '', ground,
    cls: card.className, by: card.classList.contains('rail-by'), card: box(card), rail: rb, railOn, sb: log ? log.offsetWidth - log.clientWidth : null,
    railHidden, railBy: !!rail && rail.classList.contains('rail-by'), railBox: laid(rail) ? box(rail) : null, railH: rail ? Math.round(rail.getBoundingClientRect().height * 10) / 10 : 0, dpr: devicePixelRatio,
    midTop: mid ? Math.round(mid.getBoundingClientRect().top * 10) / 10 : 0, side: parseFloat(getComputedStyle(document.body).getPropertyValue('--page-side')) || 0,
    hiddenButtons, hiddenReached: hiddenButtons.filter((b) => b.own), corner, edge,
    dock: dock ? box(dock) : null, bottom: bottom ? box(bottom) : null, railButtons, railCovered: railButtons.filter((b) => !b.own),
    overlap: meets(box(card), rb), fold: fold && shownEl(fold) ? parts.find((p) => p.box.left === box(fold).left && p.box.top === box(fold).top) || null : null,
    under: parts.filter((p) => p.underRail || (p.inCard && p.inView && !p.own)), parts: parts.length,
    /* The card's buttons that run past the page's left or right side, cut off where the page ends. */
    past: parts.filter((p) => p.box.left < -0.5 || p.box.right > innerWidth + 0.5).map((p) => ({ what: p.what, text: p.text, box: p.box })),
  };
}

/* In the page: where the open request's answers are against its change's box and the row under it (claude-box-cap.js),
   with the card scrolled to its top and to its end, and which of the two the answers cover at either position; null for
   a card without answers or without a change's box. The card's scroll is put back as it was. */
function readAnswersClear() {
  const shownEl = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0
    && getComputedStyle(e).visibility !== 'hidden';
  const card = [...document.querySelectorAll('.permission:not(.settled)')].filter(shownEl).pop();
  if (!card) return null;
  const answers = card.querySelector(':scope > .perm-actions');
  const parts = [...card.querySelectorAll(':scope > .perm-diff, :scope > .box-row')].filter(shownEl);
  if (!shownEl(answers) || !parts.length) return null;
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: Math.round(r.left * 10) / 10, right: Math.round(r.right * 10) / 10, top: Math.round(r.top * 10) / 10, bottom: Math.round(r.bottom * 10) / 10 }; };
  const meets = (a, b) => a.right > b.left + 0.5 && a.left < b.right - 0.5 && a.bottom > b.top + 0.5 && a.top < b.bottom - 0.5;
  const was = card.scrollTop;
  const at = [];
  try {
    for (const to of [0, card.scrollHeight]) {
      card.scrollTop = to;
      at.push({ scroll: card.scrollTop, answers: box(answers), parts: parts.map((e) => ({ what: e.classList.contains('box-row') ? 'row' : 'box', box: box(e) })) });
    }
  } finally {
    card.scrollTop = was;
  }
  const over = at.flatMap((x) => x.parts.filter((q) => meets(x.answers, q.box)).map((q) => ({ scroll: x.scroll, what: q.what, box: q.box, answers: x.answers })));
  return { rises: card.hasAttribute('data-rises'), scroll: was, scrolls: card.scrollHeight - card.clientHeight, card: box(card), at, over };
}

/* In the page: whether the rail is laid out, shown or hidden (visibility), marked rail-by, whose the point in the
   middle of each of its buttons is, and whether a request still waits. */
function readRail() {
  const rail = document.getElementById('rail');
  const card = [...document.querySelectorAll('.permission:not(.settled), .question:not(.settled)')].some((e) => e.getClientRects().length > 0);
  if (!rail || rail.hidden || !rail.getClientRects().length) return { laid: false, on: false, by: false, buttons: [], card, height: innerHeight };
  const buttons = [...rail.querySelectorAll('.rail-btn')].filter((b) => !b.hidden && b.getClientRects().length > 0).map((b) => {
    const x = b.getBoundingClientRect();
    const at = document.elementFromPoint((x.left + x.right) / 2, (x.top + x.bottom) / 2);
    return { id: b.id, top: Math.round(x.top), own: !!at && (at === b || b.contains(at)) };
  });
  return { laid: true, on: getComputedStyle(rail).visibility !== 'hidden', by: rail.classList.contains('rail-by'), buttons, card, height: innerHeight };
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep } = t;
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const single = () => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  const post = (frame, v) => frame.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
  const folder = (await call('const f = vscode.workspace.workspaceFolders; return f && f[0] ? f[0].uri.fsPath : "";').catch(() => '')) || '/w';
  const file = `${folder.replace(/[\\/]+$/, '')}/src/report/totals.js`;
  const cases = casesOf(file);
  const readings = [];
  /* The window sized with its scale kept, a window drawn at another scale (AGENT_TOWER_UI_SCALE) too, which
     page.setViewportSize would draw at 1 from then on; the size read back from the page (screen-px.js sizer). A step
     before this one may have left the window sized at 1, so it is given its own size and scale first. */
  const sizer = await SP.sizer(page);
  await sizer.back();
  const sizeTo = async (w, h) => {
    const was = await page.evaluate(() => window.devicePixelRatio);
    const r = await sizer.to(w, h);
    const now = await page.evaluate(() => window.devicePixelRatio);
    check(!!r && Math.abs(r[0] - w) <= 2 && Math.abs(r[1] - h) <= 2 && now === was, `the window is brought to ${w} by ${h} pixels, drawn at its scale`, { got: r, scale: [was, now] });
  };
  /* The window's size before it was made SHORT high, while it is. */
  let sized = null;
  const heightTo = async (h) => {
    await sizeTo(sized[0], h);
    await sleep(500);
  };
  /* Each request posted to `frame` and read once its card and the rail show, in the window as it is and SHORT high;
     `where` names the page's place, `asked` is the one of TAB_WIDTHS or SIDE_WIDTHS the page was brought to, and
     `width` the width it got, a few pixels off at times. */
  const measure = async (frame, where, width, asked) => {
    for (const low of [false, true]) {
      if (low) { sized = await page.evaluate(() => [window.innerWidth, window.innerHeight]); await heightTo(SHORT); }
      try {
        for (const c of cases) await measureOne(frame, low ? `${where} short` : where, width, asked, c);
        if (low) await comeBack(frame, where);
      } finally {
        if (low && sized) { await heightTo(sized[1]); sized = null; }
      }
    }
  };
  /* The rail's place, whether it shows, an open request's and the bottom bar's rail-by follow the request in the page's
     next frames (rail-over.js, from requestAnimationFrame and a ResizeObserver), which a slow window draws late: a
     reading is checked once it shows all of these settled, or as it stands after 3 seconds. */
  const railDone = (r) => !!r && ((r.railHidden && !r.hiddenReached.length) || (r.railOn && !r.under.length && !r.overlap && !r.railCovered.length
    && !(r.ground && r.bottom && r.rail.bottom > r.bottom.top + r.ground.fade + 0.5 && r.ground.right > r.rail.left + 0.5)));
  const measureOne = async (frame, where, width, asked, c) => {
    await post(frame, viewOf(c, Date.now()));
    await cx.pointerAway(frame);
    const got = await until(async () => { const r = await frame.evaluate(readRailCard); return r && (r.railOn || r.railHidden) && Math.abs(r.page.width - width) <= 4 ? r : null; }, 10000, 200)
      || await frame.evaluate(readRailCard);
    await sleep(300);
    const r = (await until(async () => { const x = await frame.evaluate(readRailCard); return railDone(x) ? x : null; }, 3000, 100))
      || (await frame.evaluate(readRailCard)) || got;
    readings.push({ where, width, card: c.name, r });
    const at = `${where} ${r ? Math.round(r.page.width) : '?'}x${r ? Math.round(r.page.height) : '?'}, ${c.name}`;
    console.log(`    measured ${at}: ${JSON.stringify(r)}`);
    if (!check(!!r && (r.railOn || r.railHidden), `${at}: the open request shows, and the rail beside it, or hidden for want of room over it`, r)) return;
    check(!r.under.length, `${at}: no button of the card is under the rail, and the middle of each is the button's own`, { under: r.under, card: r.card, rail: r.rail, where: r.where });
    /* A fold button the log has scrolled out of view (a card taller than the log in a short window) is the log's to show. */
    if (r.fold && r.fold.inView) check(r.fold.own && !r.fold.underRail, `${at}: the point in the middle of the card's fold button is the fold button's`, r.fold);
    /* Where a card in the log starts down the log's part of the page, and the room the rail needs over it: its height
       and 4px over and under it (rail-over.js). */
    const room = r.where === 'log' ? r.card.top - r.midTop : null;
    const need = r.railH + 8;
    if (r.railOn) {
      if (room !== null) check(room >= need - 1, `${at}: the rail shows where the card starts ${Math.round(room)}px down the log's part of the page, room for its ${r.railH}px and 4px over and under it`, { room, need, card: r.card, midTop: r.midTop });
      check(!r.overlap, `${at}: the rail is clear of the card, on the log's part of the page over it`, { card: r.card, rail: r.rail, where: r.where });
      check(!r.railCovered.length, `${at}: nothing of the page covers the middle of any of the rail's buttons`, { covered: r.railCovered, card: r.card, rail: r.rail, where: r.where, bottom: r.bottom });
      const reaches = !!r.ground && !!r.bottom && r.rail.bottom > r.bottom.top + r.ground.fade + 0.5;
      if (reaches) check(r.ground.right <= r.rail.left + 0.5, `${at}: where the rail reaches into the bottom bar past its fading strip, the bar's ground ends short of the rail`, { ground: r.ground, rail: r.rail, bottom: r.bottom });
    } else {
      check(r.railBy && (room === null || room < need + 1), room === null
        ? `${at}: the rail is hidden (rail-by) while the request waits in the message box's place, for want of room over the bottom bar`
        : `${at}: where the card starts ${Math.round(room)}px down the log's part of the page, short of the rail's ${need}px, the rail is hidden (rail-by) while the request waits`,
      { room, need, railBy: r.railBy, rail: r.railBox, card: r.card, midTop: r.midTop });
      check(r.hiddenButtons.length > 0 && !r.hiddenReached.length, `${at}: with the rail hidden, a click at the middle of any of its buttons does not reach the button`, { buttons: r.hiddenButtons });
      const points = [...r.corner, r.edge].filter((p) => p.view);
      check(points.length > 0 && points.every((p) => p.own), `${at}: the points by the card's top right corner, inside its rounding, and at the middle of its right edge are the card's`, { corner: r.corner, edge: r.edge, card: r.card, rail: r.railBox });
    }
    check(Math.abs(r.card.right - (r.page.width - r.side)) < OFF, `${at}: the card is as wide as the message box, its right side ${r.side}px short of the page's, not narrowed for the rail`,
      { card: r.card, page: r.page, side: r.side, by: r.by, railBy: r.railBy, where: r.where });
    check(!!r.dock && Math.abs(r.dock.right - (r.page.width - r.side)) < OFF && !!r.ground && !!r.bottom && Math.abs(r.ground.right - (r.bottom.right - (r.sb || 0))) < OFF,
      `${at}: the message box keeps its width, ${r.side}px short of the page's right side, and the bottom bar keeps its ground, the page's width less the log's scrollbar: neither is narrowed for the rail`,
      { dock: r.dock, ground: r.ground, bottom: r.bottom, sb: r.sb, page: r.page });
    if (r.where === 'dock') {
      check(!!r.dock && Math.abs(r.card.left - r.dock.left) < OFF && Math.abs(r.card.right - r.dock.right) < OFF,
        `${at}: the card in the message box's place is as wide as the box, its right side at the box's`, { card: r.card, dock: r.dock, page: r.page });
    }
    check(!r.past.length, `${at}: no button of the card runs past the page's sides`, { past: r.past, card: r.card, page: r.page });
    const clear = await frame.evaluate(readAnswersClear);
    if (clear) {
      console.log(`    answers ${at}: ${JSON.stringify(clear)}`);
      check(!clear.over.length, `${at}: the card's answers are clear of its change's box and the row under it, with the card scrolled to its top and to its end`, clear);
    }
    if (where === 'tab' && asked === TAB_WIDTHS[0] && c.name === 'edit') {
      await shot('cx-railcard-1-edit-tab', { given: true, features: ['codex rail clear of a request'], part: EDITOR,
        expect: 'A Codex conversation in a wide tab: "Check the budget totals." with its reply, then "Split the monthly total out." and at the foot of the page, right above Work locally, the message box hidden while it waits, the open request "Make this edit to totals.js?" with its change. On the right the strip of five buttons (to the top, up, a tall one with a chevron, down, to the bottom) stands over the log above the card, clear of it: the card\'s fold arrow at the right end of its title is whole and nothing covers it.' });
    }
    if (where === 'side' && asked === SIDE_WIDTHS[1] && c.name === 'command') {
      await shot('cx-railcard-2-command-side', { features: ['codex rail clear of a request'], part: AUX,
        expect: 'The secondary side bar, narrow, with a Codex conversation: at the foot of the page, right above Work locally, the message box hidden while it waits, the open request "Allow this command?" with "$ touch approval-test.txt" and its answers. The strip of five buttons on the right stands over the log above the card, clear of it; the card\'s fold arrow at the right end of its title is whole.' });
    }
    if (where === 'side short' && asked === SIDE_WIDTHS[1] && c.name === 'edit') {
      await shot('cx-railcard-3-edit-side-short', { features: ['codex rail clear of a request'], part: AUX,
        expect: 'The secondary side bar, narrow, in a window 600 pixels high, with a Codex conversation: the open request "Make this edit to totals.js?" fills the log over Work locally, the message box not shown while it waits; the request has its folder line, the change in a box, a whole "N more lines" row with a down arrow under that box, then the answers "Allow once", "Allow for this session" and "Deny". No answer stands over the row or the box. No strip of buttons at the right edge, which has no room above the card: the card reaches as far right as Work locally under it, and the fold arrow at the right end of its title is whole. Not: buttons over the card, or the card narrower than Work locally.' });
    }
  };

  /* In the short window, with the rail hidden over a command's approval, which has room over it in the window as it
     is: the window tall again with the request still waiting, then short again and the request answered as the
     extension sends it (the items that changed, over those shown); the rail comes back each time, and the point in the
     middle of each of its buttons is the button's own. `where` names the page's place. */
  const comeBack = async (frame, where) => {
    const c = cases.find((x) => x.name === 'command');
    const reading = () => frame.evaluate(readRail);
    const hidden = (x) => x.laid && !x.on && x.by && x.card;
    const back = (x) => x.laid && x.on && !x.by && x.buttons.length > 0 && x.buttons.every((b) => b.own);
    await post(frame, viewOf(c, Date.now()));
    await cx.pointerAway(frame);
    const low = await until(async () => { const x = await reading(); return hidden(x) ? x : null; }, 5000, 100) || await reading();
    if (!check(hidden(low) && !low.buttons.some((b) => b.own), `${where} short, command: the rail is hidden over the waiting request, none of its buttons taking a click`, low)) return;
    await heightTo(sized[1]);
    const tall = await until(async () => { const x = await reading(); return back(x) && x.card ? x : null; }, 5000, 100) || await reading();
    check(back(tall) && tall.card, `${where}, command: the window tall again, the rail comes back with the request still waiting, and the middle of each of its buttons is the button's own`, tall);
    await heightTo(SHORT);
    const again = await until(async () => { const x = await reading(); return hidden(x) ? x : null; }, 5000, 100) || await reading();
    check(hidden(again), `${where} short again, command: the rail is hidden again while the request waits`, again);
    await frame.evaluate((v) => window.postMessage({ type: 'update', items: v.items, head: v.head, now: Date.now() }, '*'), viewOf(c, Date.now(), true));
    const answered = await until(async () => { const x = await reading(); return back(x) && !x.card ? x : null; }, 8000, 100) || await reading();
    check(back(answered) && !answered.card, `${where} short, command: the request answered, the rail comes back, and the middle of each of its buttons is the button's own`, answered);
  };

  try {
    /* In a tab: the chat's group the share of the editor area that makes its page `width` wide, an empty group beside it.
       A step before this one can leave the secondary side bar shown, a column beside the editor area that leaves it
       short of the wide tab, so the side bar is closed for the tab and shown again after it, before the side bar's part. */
    const putSide = await sideBarAway(t);
    try {
      const opened = await cx.codexPage(t, {}, 'Rail and request stand-in');
      if (check(!!opened, 'a new Codex conversation on the stand-in app-server opens in a tab')) {
        const { chat } = opened;
        await post(chat, viewOf(cases[0], Date.now()));
        const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
        for (const width of TAB_WIDTHS) {
          let share = area > 0 ? Math.min(1, Math.max(0.1, width / area)) : 0.5;
          let got = 0;
          if (share >= 0.98) { await single(); await sleep(500); got = await chat.evaluate(() => innerWidth); } else {
            for (let i = 0; i < 6; i++) {
              await layout(share);
              await sleep(400);
              got = await chat.evaluate(() => innerWidth);
              if (Math.abs(got - width) <= 2) break;
              share = Math.min(0.95, Math.max(0.08, share + (width - got) / area));
            }
            /* VS Code keeps an editor group a few hundred pixels wide at least, so in an editor area less than that wider
               than the wide tab the group beside it leaves the page short of it: there the chat's group takes the area. */
            if (width === TAB_WIDTHS[0] && got < width - 4) { await single(); await sleep(500); got = await chat.evaluate(() => innerWidth); }
          }
          if (!check(Math.abs(got - width) <= 4 || (width === TAB_WIDTHS[0] && got >= width - 4), `the Codex page in a tab is brought to about ${width} pixels wide`, got)) continue;
          await measure(chat, 'tab', got, width);
        }
        await single();
        await cx.closeTab(call, opened.uri);
      }
    } finally {
      await putSide();
    }

    /* In the secondary side bar, dragged by its left edge to each width. */
    const state = () => ext('return api.test.sidebar();').catch(() => null);
    const where = await state();
    if (check(!!where && where.viewId === 'agentTower.chat.sidebarSecondary', 'the chat view is in the secondary side bar, for a new Codex conversation there', where)) {
      const engineWas = await call('const i = vscode.workspace.getConfiguration("agentTower.chat").inspect("engine"); return i ? i.globalValue : undefined;');
      const setEngine = (v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg, vscode.ConfigurationTarget.Global); return true;', v);
      const inSide = (selector, ms) => until(async () => {
        const area = await page.locator(AUX).first().boundingBox().catch(() => null);
        if (!area) return null;
        for (const fr of page.frames()) {
          try {
            if (!(await fr.$(selector)) || (await fr.evaluate(() => document.body.dataset.agent || '')) !== 'Codex') continue;
            let top = fr;
            while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
            const el = top.parentFrame() ? await top.frameElement() : null;
            const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
            if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
          } catch (_) { /* detached */ }
        }
        return null;
      }, ms);
      const widthTo = async (want) => {
        for (let i = 0; i < 4; i++) {
          const edge = await page.evaluate(() => {
            const b = document.getElementById('workbench.parts.auxiliarybar').getBoundingClientRect();
            const s = [...document.querySelectorAll('.monaco-sash.vertical')].map((e) => e.getBoundingClientRect())
              .find((r) => r.height > 100 && Math.abs((r.left + r.right) / 2 - b.left) < 4);
            return s && { x: (s.left + s.right) / 2, y: b.top + b.height / 2, width: b.width };
          });
          if (!edge) return 0;
          if (Math.abs(edge.width - want) < 1) break;
          await page.mouse.move(edge.x, edge.y);
          await page.mouse.down();
          await page.mouse.move(edge.x - (want - edge.width), edge.y, { steps: 10 });
          await page.mouse.up();
          await sleep(600);
        }
        return page.evaluate(() => Math.round(document.getElementById('workbench.parts.auxiliarybar').getBoundingClientRect().width));
      };
      const sideWidth = () => page.evaluate(() => { const e = document.getElementById('workbench.parts.auxiliarybar'); return e ? Math.round(e.getBoundingClientRect().width) : 0; });
      /* The side bar's width as the step found it, or, where it was closed, the width it shows at before it is dragged,
         which VS Code keeps for the next time it is shown: put back either way, so that a step after this one that shows
         the side bar has it as wide as before. */
      let widthWas = await sideWidth();
      await cx.useStandIn(call, {}, 'Rail and request stand-in');
      await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
      await setEngine('codex');
      await call(`await vscode.commands.executeCommand("${where.viewId}.focus"); return true;`).catch(() => {});
      try {
        const f = await inSide('#input', 45000);
        if (!widthWas) widthWas = await sideWidth();
        if (check(!!f, "with Codex for new conversations, the side bar shows a new Codex conversation's page", await state())) {
          for (const want of SIDE_WIDTHS) {
            const got = await widthTo(want);
            if (!check(Math.abs(got - want) <= 1, `the secondary side bar is dragged to ${want} pixels`, got)) continue;
            const w = await until(async () => { const x = await f.evaluate(() => innerWidth); return Math.abs(x - want) <= 4 ? x : null; }, 5000, 200) || await f.evaluate(() => innerWidth);
            await measure(f, 'side', w, want);
          }
        }
      } finally {
        if (widthWas) {
          const back = await widthTo(widthWas);
          check(Math.abs(back - widthWas) <= 1, `the secondary side bar is put back to ${widthWas} pixels, the width it had before it was dragged`, back);
        }
        await setEngine(engineWas);
        await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
      }
    }
    for (const place of ['tab', 'side']) {
      const mine = readings.filter((x) => x.where === place || x.where === `${place} short`);
      if (!mine.length) continue;
      const on = mine.filter((x) => x.r && x.r.railOn).length;
      const off = mine.filter((x) => x.r && x.r.railHidden).length;
      check(on > 0 && off > 0, `${place}: both cases are seen, the rail over a request (${on} readings) and the rail hidden for want of room (${off})`, { on, off });
    }
    console.log(`  note  cx-railcard readings ${JSON.stringify(readings.map((x) => ({ where: x.where, width: x.width, card: x.card, page: x.r && x.r.page, dpr: x.r && x.r.dpr, inside: x.r && x.r.where,
      card_: x.r && x.r.card, rail: x.r && x.r.rail, railHidden: x.r && x.r.railHidden, railBy: x.r && x.r.railBy, midTop: x.r && x.r.midTop, by: x.r && x.r.by, dock: x.r && x.r.dock, past: x.r && x.r.past, bottom: x.r && x.r.bottom, ground: x.r && x.r.ground,
      railCovered: x.r && x.r.railCovered.map((b) => ({ id: b.id, at: b.at, top: b.top, bottom: b.bottom })),
      under: x.r && x.r.under.map((u) => ({ what: u.what, text: u.text, own: u.own, railTakes: u.railTakes, coveredTo: u.coveredTo, box: u.box })) })))}`);
  } finally {
    if (sized) await sizeTo(sized[0], sized[1]).catch(() => {});
    await sizer.close();
    await single();
    await cx.dropStandIn(call);
  }
}

/* Its tab is closed however the step ends, by the id it is named by (lib/own-tabs.js). */
module.exports = { run: sideLeftAsFound(ownTabsClosed(run)), readRailCard, readAnswersClear, readRail, viewOf, casesOf };
