// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Supervisor panel's rows at 300 and 500 pixels, for test/vscode/chat/run.js. The panel's own page in the bottom
 * panel draws, in place of what it lists, the rows src/supervisors/view.js makes for a fixed list (FIXTURE): a
 * supervisor in front that leads "Cursor quick", whose reply is not read yet, and observes "Prior method context
 * layer", which is working; two other supervisors, "Manage global move note" and "Flag reduce back find allow value";
 * a conversation with a long title, one whose title is "[turn:corpus-wait] acc-closed-running", a new one with no
 * message yet, and three with a long title that run in two processes, with their count and Stop the old process: one
 * unticked, one ticked and led from here, one ticked and observed. The page's body is set to that width, as in a panel that wide, so that its narrow rules apply. The list
 * drawn WIDE pixels wide (fixture({ wide: true })) adds a ticked "CR-334376217", led from here, and "TupleReader
 * release refresh", observed, each with a reply not read yet and a plan far longer than its line.
 *
 * Passes when, at each width, every row's state or plan ("finished, not read yet", "working") is drawn whole, neither
 * cut off nor squeezed to nothing, and so is every "a supervisor" label, which gives way only as far as 4em beside a
 * title on one line; no part of a row is past the page's right edge, and each row's time is beside its title; and the
 * Supervisor box names the new conversation "New conversation (Claude Code)", as its row is named, with no option that
 * is only an id. Then at every width from SWEEP's first to its last: every title is on one line, no supervisor's icon
 * is on a line by itself, no title is narrower than the least of 8em, a quarter of the panel and its own words, no
 * title is cut while a state or "a supervisor" on its line is wider than the least of 4em and its own words, and no
 * part of a row is past the right edge; and the same for the wide list from SWEEP's first width to WIDE. At WIDE, each
 * of the two long plans is cut with an ellipsis while its title is whole, on one line, and nothing is past the right
 * edge. The two observed rows and the one in two processes, drawn alone at 300 pixels, run past nothing, and so do the
 * three rows in two processes (FIXTURE's "c", ticked and led from here, "d", ticked and observed, and 9); in every sweep
 * Lead it from here is on its state's line and Stop the old process on its count's, or on the line under it at its left
 * edge, and the state or count beside it keeps 8em or its own words on its own line, 4em on the title's. Last, in the panel's own page at its own size, a list that fits only without a
 * scroll bar, drawn after one that needed the bar, shows no scroll bar (the bar's width would wrap the probe's two
 * boxes onto two lines, which no longer fit then). What was read is written to
 * <out>/supervisor-narrow.json; the page then shows its own list again.
 */
const fs = require('fs');
const path = require('path');
const view = require('../../../../src/supervisors/view');

const WIDTHS = [300, 500];
const WIDE = 760;
const SWEEP = { from: 280, to: 640, step: 2 };
const BARE_ID = /^\s*(?:[a-z-]+[:/])?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\s*(?:\([^)]*\))?\s*$/i;

/* The panel's model and body for the fixed list; `wide` adds the two rows with a long plan, and `rows`, the suffixes of
   the ids to keep, leaves only those rows. */
function fixture({ wide = false, rows = null } = {}) {
  const NOW = Date.now();
  const id = (n) => `5e0a0000-0000-4000-8000-00000000000${n}`;
  const cl = (n, title, extra = {}) => ({ key: id(n), sourceId: 'claude-code', sessionId: id(n), label: 'Claude Code', title, open: true, onPanel: true,
    activity: 'stopped', lastActiveAt: NOW - n * 60000, supervises: true, ...extra });
  const list = [cl(1, 'Say the single word REPLY'), cl(2, 'Cursor quick', { unseen: true }), cl(3, 'Manage global move note'),
    cl(4, 'Prior method context layer', { activity: 'working' }), cl(5, 'Guess either apply label write reason back expand ahead kind area branch always against.'),
    cl(6, 'New conversation', { empty: true, cwd: '/nowhere' }), cl(7, 'Flag reduce back find allow value'),
    cl(8, '[turn:corpus-wait] acc-closed-running', { activity: 'working' }), cl(9, 'Rebuild the session index after moving every project folder'),
    cl('c', 'Port the unread marks of every session list to the new attention files', { lastActiveAt: NOW - 10 * 60000, plan: { doing: ['Moving the Codex marks'] } }),
    cl('d', 'Retire the old plan copies once every window has read the new ones', { lastActiveAt: NOW - 11 * 60000, activity: 'working' })];
  const long = (n, title, doing, ago) => cl(n, title, { unseen: true, activity: 'working', lastActiveAt: NOW - ago * 60000, plan: { doing: [doing] } });
  if (wide) {
    list.push(long('a', 'CR-334376217', 'CR-335378541: the replies to all three reviewers are published; waiting for them to answer the last two threads before the next revision', 2),
      long('b', 'TupleReader release refresh', 'Reading the four TupleReader patches and their tests on the release branch to see which of them the worker still lacks', 4));
  }
  const sup = (manages) => ({ manages, names: {}, all: false, since: {} });
  const table = { [id(1)]: sup([id(2), id(4), id('c'), id('d')].concat(wide ? [id('a'), id('b')] : [])), [id(3)]: sup([id(4), id('d')].concat(wide ? [id('b')] : [])), [id(7)]: sup([id(2)]) };
  const leads = { [id(2)]: { lead: id(1) }, [id(4)]: { lead: id(3) }, [id('c')]: { lead: id(1) }, [id('d')]: { lead: id(3) }, ...(wide ? { [id('a')]: { lead: id(1) }, [id('b')]: { lead: id(3) } } : {}) };
  const svc = { sessions: () => list, titleOf: (k) => (list.find((c) => c.key === k) || {}).title || '', roomOf: () => [],
    state: () => ({ table, leads }), now: () => NOW };
  const model = view.model(svc, { sourceId: 'claude-code', sessionId: id(1) }, { windows: [], planOf: (p) => p || null });
  /* Two processes, the older one in a terminal that can be stopped from here: the unticked row 9, the ticked "c", led
     from here, and the ticked "d", observed. */
  for (const twice of model.groups.flatMap((g) => g.rows).filter((r) => [id(9), id('c'), id('d')].includes(r.key))) {
    Object.assign(twice, { processes: 2, processesText: 'Claude Code runs this conversation in 2 processes at once:\npid 4100, in Agent Tower\npid 4200, in tmux session "work"',
      old: { pid: 4200, startedAt: NOW - 3600000, where: 'tmux session "work"' }, stoppable: true });
  }
  if (rows) {
    const keep = new Set(rows.map(id));
    for (const g of model.groups) g.rows = g.rows.filter((r) => keep.has(r.key));
    model.groups = model.groups.filter((g) => g.rows.length);
  }
  return { model, html: view.body(model), fresh: id(6) };
}

/* In the panel's page: whether it is the Supervisor panel. */
function isPanel() {
  return !!document.getElementById('body') && [...document.querySelectorAll('style')].some((s) => s.textContent.includes('.pick select'));
}

/* In the panel's page: draws `html` in a body `width` pixels wide and reads its rows and its Supervisor box. The rows go
   in a box of their own beside the page's, which is hidden meanwhile, so that the page drawing its own list again, as it
   does when anything in it changes, leaves them in the picture. */
function drawAndRead({ html, width }) {
  const own = document.getElementById('body');
  if (!window.__supNarrowWas) window.__supNarrowWas = { width: document.body.style.width, display: own.style.display };
  let holder = document.getElementById('sup-narrow');
  if (!holder) { holder = document.createElement('div'); holder.id = 'sup-narrow'; own.after(holder); }
  own.style.display = 'none';
  document.body.style.width = `${width}px`;
  holder.innerHTML = html;
  /* A group with a part of it ticked has the dash, as the panel's own script gives it to every list it draws. */
  for (const b of holder.querySelectorAll('input[data-mixed]')) b.indeterminate = true;
  const edge = document.body.getBoundingClientRect().right;
  const part = (el) => {
    const r = el.getBoundingClientRect();
    return { cls: el.className, text: el.textContent, width: Math.round(r.width), cut: el.scrollWidth > el.clientWidth + 1, past: r.right > edge + 0.5 };
  };
  const rows = [...holder.querySelectorAll('li.row')].map((li) => {
    const name = li.querySelector('.name'), when = li.querySelector('.when');
    const n = name ? name.getBoundingClientRect() : null, w = when ? when.getBoundingClientRect() : null;
    return {
      title: name ? name.textContent : '',
      nameCut: name ? name.scrollWidth > name.clientWidth : false,
      lines: name ? window.__supTitleLines(name).lines : 0,
      em: parseFloat(getComputedStyle(li).fontSize) || 13,
      says: [...li.querySelectorAll('.doing, .by')].map(part),
      past: [...li.children].filter((c) => c.getBoundingClientRect().width > 0).some((c) => c.getBoundingClientRect().right > edge + 0.5),
      /* Its time beside its title, not on a line of its own under it. */
      timeBeside: !n || !w || (w.left >= n.right - 1 && w.top < n.bottom),
    };
  });
  const sel = holder.querySelector('select[data-subject]');
  /* The lines the heading's counts are drawn on, word by word as laid out: each line's words. */
  const said = holder.querySelector('.who .said');
  const saidLines = [];
  if (said) {
    const walker = document.createTreeWalker(said, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      for (const m of n.textContent.matchAll(/\S+/g)) {
        const r = document.createRange();
        r.setStart(n, m.index);
        r.setEnd(n, m.index + m[0].length);
        const top = Math.round(r.getBoundingClientRect().top);
        const line = saidLines.find((l) => Math.abs(l.top - top) < 4);
        if (line) line.words.push(m[0]); else saidLines.push({ top, words: [m[0]] });
      }
    }
  }
  return { width, edge: Math.round(edge), rows, options: sel ? [...sel.options].map((o) => ({ value: o.value, text: o.textContent })) : null,
    saidLines: saidLines.map((l) => l.words.join(' ')) };
}

/* In the panel's page, as window.__supTitleLines (run() puts it there, since a function handed to the page takes
   nothing of this file with it): how a row's title `name` is laid out, leaving its supervisor's icon out, as { lines,
   breaks, iconAlone }: `breaks` holds the two characters around each line break, and `iconAlone` says whether the icon
   is on a line of its own. */
function titleLines(name) {
  const walker = document.createTreeWalker(name, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) if (!walker.currentNode.parentElement.closest('.steward')) nodes.push(walker.currentNode);
  let top = null, before = '', lines = 0, mid = 0;
  const breaks = [];
  for (const node of nodes) {
    for (let i = 0; i < node.length; i++) {
      const ch = node.data[i];
      if (ch === ' ') { before = ' '; continue; }
      const r = document.createRange();
      r.setStart(node, i);
      r.setEnd(node, i + 1);
      const b = r.getBoundingClientRect();
      if (top === null) lines = 1;
      else if (b.top > top + 4) { lines++; breaks.push(`${before}|${ch}`); }
      top = b.top; before = ch; mid = (b.top + b.bottom) / 2;
    }
  }
  const icon = name.querySelector('.steward');
  let iconAlone = false;
  if (icon && lines) { const c = icon.getBoundingClientRect(); iconAlone = Math.abs((c.top + c.bottom) / 2 - mid) > 6; }
  return { lines, breaks, iconAlone };
}

/* In the panel's page: `html` drawn at each width from `from` to `to`, and where a row was laid out wrong (the checks
   of run()'s sweep), at most 40 of them. */
function sweep({ html, from, to, step }) {
  const own = document.getElementById('body');
  if (!window.__supNarrowWas) window.__supNarrowWas = { width: document.body.style.width, display: own.style.display };
  let holder = document.getElementById('sup-narrow');
  if (!holder) { holder = document.createElement('div'); holder.id = 'sup-narrow'; own.after(holder); }
  own.style.display = 'none';
  holder.innerHTML = html;
  const bad = [];
  /* An element's words at their own width, as drawn: a copy laid out beside it at its own width, in the page's font at
     the page's zoom. A canvas's measure is not that: in a window zoomed out on macOS its system font measures 0.1px
     wider there than the page draws it. */
  const words = (li, el) => {
    const copy = el.cloneNode(true);
    copy.style.cssText = 'position:absolute;visibility:hidden;width:max-content;min-width:0;max-width:none;flex:none';
    li.appendChild(copy);
    const w = copy.getBoundingClientRect().width;
    copy.remove();
    return w;
  };
  for (let width = from; width <= to && bad.length < 40; width += step) {
    document.body.style.width = `${width}px`;
    const edge = document.body.getBoundingClientRect().right;
    const bs = getComputedStyle(document.body);
    /* The panel's width as the style's cqw takes it: the body's, less its padding. */
    const panel = document.body.getBoundingClientRect().width - parseFloat(bs.paddingLeft) - parseFloat(bs.paddingRight);
    for (const li of holder.querySelectorAll('li.row')) {
      const name = li.querySelector('.name');
      if (!name) continue;
      const t = window.__supTitleLines(name);
      const title = name.textContent;
      if (t.lines > 1) bad.push({ width, title, what: `is on ${t.lines} lines` });
      if (t.iconAlone) bad.push({ width, title, what: 'its supervisor\'s icon is on a line by itself' });
      const em = parseFloat(getComputedStyle(name).fontSize) || 13;
      const n = name.getBoundingClientRect(), whole = words(li, name);
      /* Cut by a fraction of a pixel, a title already shows the ellipsis, which its whole-pixel widths do not reveal. */
      const cut = n.width + 0.05 < whole;
      const least = Math.min(8 * em, panel / 4, whole);
      if (n.width + 0.5 < least) bad.push({ width, title, what: `is ${n.width.toFixed(2)}px wide, under the ${least.toFixed(2)}px it keeps` });
      /* A state or "a supervisor" on the title's line gives way first, down to 4em or its own width. */
      for (const el of li.querySelectorAll('.doing, .by')) {
        const r = el.getBoundingClientRect();
        if (!cut || !el.textContent || Math.abs((r.top + r.bottom) / 2 - (n.top + n.bottom) / 2) > 4) continue;
        const keep = Math.min(4 * em, words(li, el));
        if (r.width > keep + 1) bad.push({ width, title, what: `is cut (${n.width.toFixed(2)}px of ${whole.toFixed(2)}) while "${el.textContent}" beside it has ${r.width.toFixed(2)}px` });
      }
      /* Lead it from here is on its state's line, and Stop the old process on its count's, or on the line under it at
         its left edge; the state or count keeps 8em or its own words, not cut to a few letters beside the button. */
      const mid = (el) => { const r = el.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
      for (const [a, b, what] of [['.doing', '.take', 'Lead it from here'], ['.twice', '.stop-old', 'Stop the old process']]) {
        const x = li.querySelector(a), y = li.querySelector(b);
        if (!x || !y) continue;
        const rx = x.getBoundingClientRect(), ry = y.getBoundingClientRect();
        /* The line under it starts with the count of questions where the row has one, then Lead it from here. */
        const first = (b === '.take' && li.querySelector('.questions')) || y;
        const same = Math.abs(mid(x) - mid(y)) <= 6;
        const under = ry.top >= rx.bottom - 1 && ry.top - rx.bottom < em * 1.5 && Math.abs(first.getBoundingClientRect().left - rx.left) <= 1;
        if (!same && !under) bad.push({ width, title, what: `${what} is neither on the line of ${x.textContent} nor under it at its left edge` });
        /* On the title's line it keeps its 4em, as above; on a line of its own under the title, 8em. */
        const keep = Math.min((Math.abs(mid(x) - (n.top + n.bottom) / 2) <= 4 ? 4 : 8) * em, words(li, x));
        if (rx.width + 0.5 < keep) bad.push({ width, title, what: `"${x.textContent}" is cut to ${rx.width.toFixed(2)}px beside ${what}, under the ${keep.toFixed(2)}px it keeps` });
      }
      if ([...li.children].some((c) => c.getBoundingClientRect().width > 0 && c.getBoundingClientRect().right > edge + 0.5)) bad.push({ width, title, what: 'runs past the right edge' });
    }
  }
  return bad;
}

/* In the panel's page, at its own size: draws a list that needs a scroll bar with the page's own apply(), then one that
   fits only without the bar, and reports whether the bar went away. The second list is a probe of two boxes whose total
   width is the page's width minus half the bar's, so that with the bar they wrap onto two lines, and a spacer that
   leaves the probe 2px of room at the bottom. Resolves to what it saw; the page's own list is drawn again after. */
async function scrollBack() {
  const de = document.documentElement, own = document.getElementById('body');
  if (typeof apply !== 'function') return { error: 'the page has no apply()' };
  const was = own.innerHTML;
  /* A list the panel sends meanwhile would replace the probe's; the page holds it back while a press is under way
     (pressing, release()), so the probe is one, and the list is drawn once it is done. */
  const hold = typeof pressing === 'boolean';
  if (hold) pressing = true;
  const settle = () => new Promise((r) => setTimeout(r, 400));
  const bar = () => window.innerWidth - de.clientWidth;
  /* Runs `f` with the scroll bar hidden, to measure the page's room for content. */
  const without = (f) => { const s = de.style.overflowY; de.style.overflowY = 'hidden'; try { return f(); } finally { de.style.overflowY = s; } };
  const bottom = () => Math.ceil(document.body.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(document.body).marginBottom) || 0));
  try {
    apply(`<div style="height:${3 * de.clientHeight}px"></div>`);
    await settle();
    const barWidth = bar();
    if (barWidth <= 0) return { error: 'a list three times the page\'s height drew no scroll bar', barWidth };
    const room = without(() => own.getBoundingClientRect().width);
    const first = Math.floor(room - barWidth / 2 - 20);
    const probe = `<div id="sb-probe" style="line-height:0"><span style="display:inline-block;width:${first}px;height:20px"></span><span style="display:inline-block;width:20px;height:20px"></span></div>`;
    apply(probe);
    const left = without(() => de.clientHeight - bottom());
    apply(`<div style="height:${3 * de.clientHeight}px"></div>`);
    await settle();
    /* Reading the bar's width forces a layout with the bar before the next list comes. */
    const barBefore = bar();
    apply(`${probe}<div style="height:${Math.max(0, left - 2)}px"></div>`);
    await settle();
    const boxes = [...document.querySelectorAll('#sb-probe span')].map((x) => Math.round(x.getBoundingClientRect().top));
    return { barWidth, room: Math.round(room), left, barBefore, barAfter: bar(), oneLine: boxes.length === 2 && boxes[0] === boxes[1], overflowY: de.style.overflowY,
      held: hold && held !== null };
  } finally {
    apply(was);
    if (hold) { pressing = false; release(); }
  }
}

/* In the panel's page: puts back its own list, as it was before drawAndRead. */
function restore() {
  const was = window.__supNarrowWas;
  if (!was) return false;
  const holder = document.getElementById('sup-narrow');
  if (holder) holder.remove();
  document.getElementById('body').style.display = was.display;
  document.body.style.width = was.width;
  delete window.__supNarrowWas;
  return true;
}

/* t: { page, call, check, shot, until, sleep, out } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const { html, fresh, model } = fixture();
  await call('await vscode.commands.executeCommand("agentTower.supervisor.focus"); return true;').catch(() => {});
  const f = await until(async () => {
    for (const fr of page.frames()) { try { if (await fr.evaluate(isPanel)) return fr; } catch (_) { /* not that frame */ } }
    return null;
  }, 20000, 300);
  if (!check(!!f, 'supervisor-narrow: the Supervisor panel\'s page is drawn in the bottom panel', null)) return;
  await f.evaluate(`window.__supTitleLines = ${titleLines.toString()}`);
  const read = [];
  try {
    for (const width of WIDTHS) {
      const got = await f.evaluate(drawAndRead, { html, width });
      read.push(got);
      const says = got.rows.flatMap((r) => r.says.map((s) => ({ row: r.title, lines: r.lines, em: r.em, ...s })));
      /* "a supervisor" may give way down to 4em, beside a title on one line; a state may not. */
      const bad = says.filter((s) => s.past || (/\bby\b/.test(s.cls) ? s.width < 4 * s.em - 1 || (s.cut && s.lines > 1) : s.cut || s.width < 8));
      check(says.some((s) => s.text === 'finished, not read yet') && says.some((s) => s.text === 'a supervisor') && !bad.length,
        `supervisor-narrow: at ${width}px every row's state ("finished, not read yet", "working") is drawn whole, and so is every "a supervisor", which may be cut only beside a title that fits on one line`, { bad, says });
      const past = got.rows.filter((r) => r.past).map((r) => r.title);
      check(!past.length, `supervisor-narrow: at ${width}px nothing of a row is past the panel's right edge`, past);
      const alone = got.rows.filter((r) => !r.timeBeside).map((r) => r.title);
      check(!alone.length, `supervisor-narrow: at ${width}px each row's time is beside its title, not on a line of its own`, alone);
      check(got.saidLines.length > 0 && got.saidLines.join(' ') === 'manages 4 conversations: leads 2, observes 2' && !got.saidLines.some((l) => /^[\d,:]+$/.test(l)),
        `supervisor-narrow: at ${width}px the heading says "manages 4 conversations: leads 2, observes 2", and no line of it is a number alone`, got.saidLines);
      const look = { on: page, part: '#workbench\\.parts\\.panel', features: ['supervisor-narrow-rows'],
        expect: `The bottom panel shows the Supervisor tab, its list ${width} pixels wide at the left. Under the heading Say the single word REPLY, with the crown and manages 4 conversations: leads 2, observes 2, the row Cursor quick, ticked with an orange Lead, `
          + `says "finished, not read yet" in full${width <= 420 ? ' on a line of its own under it' : ' after its title'}; Prior method context layer, ticked as Observer, says "working" and has Lead it from here; `
          + 'the row Manage global move note says "a supervisor" in full. Not: a state cut to one or two letters, "a supervisor" missing, a row running past the right edge.' };
      if (width === 300) await shot('supervisor-narrow-300', look); else await shot('supervisor-narrow-500', look);
    }
    const swept = await f.evaluate(sweep, { html, ...SWEEP });
    read.push({ sweep: SWEEP, bad: swept });
    check(!swept.length, `supervisor-narrow: at every width from ${SWEEP.from} to ${SWEEP.to}px every title is on one line, no supervisor's icon is on a line by itself, `
      + 'no title is narrower than the least of 8em, a quarter of the panel and its words, no title is cut while a state or "a supervisor" beside it has more than 4em, and nothing runs past the right edge', swept);
    const wideList = fixture({ wide: true }).html;
    const wide = await f.evaluate(drawAndRead, { html: wideList, width: WIDE });
    read.push(wide);
    const longRows = wide.rows.filter((r) => r.title === 'CR-334376217' || r.title === 'TupleReader release refresh');
    const longBad = longRows.filter((r) => r.lines !== 1 || r.nameCut || r.past || !r.says.length || !r.says[0].cut).map((r) => ({ title: r.title, lines: r.lines, nameCut: r.nameCut, past: r.past, says: r.says }));
    check(longRows.length === 2 && !longBad.length && !wide.rows.some((r) => r.past),
      `supervisor-narrow: at ${WIDE}px a title followed by a plan longer than its line stays whole on one line, the plan is cut with an ellipsis, and nothing is past the right edge`, { longBad, past: wide.rows.filter((r) => r.past).map((r) => r.title) });
    await shot('supervisor-wide', { on: page, part: '#workbench\\.parts\\.panel', features: ['supervisor-narrow-rows'],
      expect: `The bottom panel shows the Supervisor tab, its list ${WIDE} pixels wide at the left. The row CR-334376217, ticked with an orange Lead, has its title whole on one line, then a bell and a plan `
        + 'beginning "CR-335378541: the replies" cut with an ellipsis before its time; TupleReader release refresh, ticked as Observer, has its title whole, a bell, its plan cut with an ellipsis and Lead it from here. '
        + 'Not: a title on two lines or cut to a few letters while the plan beside it is long, a row running past the right edge.' });
    const busy = await f.evaluate(drawAndRead, { html: fixture({ wide: true, rows: ['b', 4, 9] }).html, width: 300 });
    read.push(busy);
    check(busy.rows.length === 3 && !busy.rows.some((r) => r.past), 'supervisor-narrow: at 300px an observed row with a long plan, one with a short state and an unticked one in two processes run past nothing', busy.rows.map((r) => [r.title, r.past]));
    await shot('supervisor-narrow-busy-300', { on: page, part: '#workbench\\.parts\\.panel', features: ['supervisor-narrow-rows'],
      expect: 'The bottom panel shows the Supervisor tab, its list 300 pixels wide at the left, with three rows. Prior method context layer and TupleReader release refresh, ticked as Observer, each have on the indented line under the title '
        + 'their state and Lead it from here, TupleReader\'s long plan cut with an ellipsis before the button; Rebuild the session index..., unticked, has its title cut on its line and under it, indented, "2 processes" and Stop the old process. '
        + 'Not: Lead it from here or Stop the old process on a third line at the left, a row running past the right edge.' });
    const procs = await f.evaluate(drawAndRead, { html: fixture({ rows: ['c', 'd', 9] }).html, width: 300 });
    read.push(procs);
    check(procs.rows.length === 3 && !procs.rows.some((r) => r.past), 'supervisor-narrow: at 300px the rows in two processes, ticked and led from here, ticked and observed, and unticked, run past nothing', procs.rows.map((r) => [r.title, r.past]));
    await shot('supervisor-narrow-procs-300', { on: page, part: '#workbench\\.parts\\.panel', features: ['supervisor-narrow-rows'],
      expect: 'The bottom panel shows the Supervisor tab, its list 300 pixels wide at the left, with three rows, each in two processes. Port the unread marks..., ticked with an orange Lead, has its title cut on its line, '
        + 'its plan, Moving the Codex marks, on the indented line under it, and on a third line, indented the same, "2 processes" and Stop the old process; Retire the old plan copies..., ticked as Observer, has its state, working, and Lead it from here on the second line '
        + 'and "2 processes" and Stop the old process on the third; Rebuild the session index..., unticked, has "2 processes" and Stop the old process on the indented line under its title. '
        + 'Not: Stop the old process or Lead it from here on a line of its own at the left, a row running past the right edge.' });
    const sweptWide = await f.evaluate(sweep, { html: wideList, from: SWEEP.from, to: WIDE, step: SWEEP.step });
    read.push({ sweep: { from: SWEEP.from, to: WIDE, step: SWEEP.step, wide: true }, bad: sweptWide });
    check(!sweptWide.length, `supervisor-narrow: the list with two long plans, at every width from ${SWEEP.from} to ${WIDE}px, has every title on one line, no title narrower than the least it keeps, `
      + 'no title cut while the plan beside it has more than 4em, and nothing past the right edge', sweptWide);
    await f.evaluate(restore).catch(() => {});
    const back = await f.evaluate(scrollBack).catch((e) => ({ error: String(e && e.message) }));
    read.push({ scrollBack: back });
    check(!back.error && back.barBefore > 0 && back.barAfter === 0 && back.oneLine,
      'supervisor-narrow: a list that fits only without a scroll bar, drawn after one that needed the bar, shows no scroll bar and keeps its full width', back);
    const opts = (read[0] && read[0].options) || [];
    const freshOpt = opts.find((o) => o.value === fresh);
    const freshRow = model.groups.flatMap((g) => g.rows).find((r) => r.key === fresh);
    check(!!freshOpt && freshOpt.text === 'New conversation (Claude Code)' && !!freshRow && freshRow.title === 'New conversation',
      'supervisor-narrow: the Supervisor box names a conversation with no message yet "New conversation (Claude Code)", as its row is named', { option: freshOpt || null, row: freshRow ? freshRow.title : null });
    check(!opts.some((o) => BARE_ID.test(o.text)), 'supervisor-narrow: no option of the Supervisor box is only an id', opts.map((o) => o.text));
  } finally {
    await f.evaluate(restore).catch(() => {});
    try { fs.writeFileSync(path.join(t.out, 'supervisor-narrow.json'), JSON.stringify(read, null, 2)); } catch (_) { /* no out */ }
    await call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});
  }
}

module.exports = { run, fixture, drawAndRead, sweep, scrollBack, titleLines, BARE_ID };
