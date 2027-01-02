// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a window step reads the layout of a list's session rows (src/page/session-row.js, session-row.css) and what it
 * finds rough in it: the Conversations view's step sessions-row-layout and the chat pages' history-row-layout both use
 * it.
 *
 * rowsIn(selector) runs in the page and gives, for each row the selector matches that is shown:
 *   items   each thing the row has, with how it shows (whole, cut short, or left out) and the room it would take, of a
 *           part the page left out (sl-out) measured with it put back for a moment: the alarm clock, each mark after the title (a badge, the yellow count of questions on the user, the counts of
 *           other waits, the supervisor icon), the count of processes, the history list's label, the window or
 *           terminal icon, the pin, the bell, and the time of a row that does not wait for you;
 *   waits   whether it waits for you and is not the current row, and waitShown whether Needs input or its short form
 *           then shows whole where the time goes;
 *   room    the room it leaves that a thing left out could take: the blank before its end, the room kept for the
 *           columns of other rows' icons (a place no icon is drawn in, and the part of the place the time and Needs
 *           input share that what it shows leaves empty), and what its title can still give beyond the room it keeps;
 *   keeps   the room its title keeps before the marks and the icons at the end give way: 6em of its size, or its whole
 *           width when that is less; titleW the title's width as drawn, and titleOn whether it is on the row's line;
 *   ends    the right edge of each kind of icon at its end and of that end, and endKind what the end shows;
 *   parts   the box of each part on its line, for parts that overlap or reach past the row.
 * faultsOf(rows, { narrow, strict, longTitle }) lists what is rough, each a line naming the row.
 */

/* Run in the page: the rows `sel` matches that are shown. */
function rowsIn(sel) {
  const shown = (e) => { if (!e || !e.isConnected) return false; const g = getComputedStyle(e); const b = e.getBoundingClientRect();
    return g.display !== 'none' && g.visibility !== 'hidden' && b.width > 0 && b.height > 0 && !e.closest('.sl-hidden, [hidden]'); };
  const box = (e, name) => { const b = e.getBoundingClientRect(); return { name, l: b.left, r: b.right, t: b.top, b: b.bottom }; };
  const r1 = (n) => Math.round(n * 10) / 10;
  return [...document.querySelectorAll(sel)].filter(shown).map((r) => {
    const nameBox = r.querySelector('.sl-name');
    const line = nameBox.getBoundingClientRect();
    /* On the row's own line: a part wrapped onto the line under it is out of view, left out whole. */
    const on = (e) => { const b = e.getBoundingClientRect(); return b.top < line.bottom - 0.5 && b.bottom > line.top + 0.5; };
    const cut = (e) => e.scrollWidth > e.clientWidth + 1;
    const meta = r.querySelector('.sl-meta');
    const title = r.querySelector('.sl-title'), text = r.querySelector('.sl-title-main') || title;
    const procs = r.querySelector('.sl-procs'), tag = r.querySelector('.hl-tag'), alarm = r.querySelector('.sl-alarm');
    const away = r.querySelector('.sl-away'), pin = r.querySelector('.sl-pinned'), bell = r.querySelector('.sl-mail .sl-unread');
    const time = r.querySelector('.sl-time'), needs = r.querySelector('.sl-needs'), ask = r.querySelector('.sl-needs-short');
    const waits = r.matches('.sl-needs-input:not(.sl-current)');
    const has = [];
    if (alarm && !alarm.hidden) has.push([alarm, 'alarm clock']);
    for (const m of r.querySelectorAll('.sl-marks > *')) {
      const t = m.textContent;
      has.push([m, m.matches('.sl-dep-you') ? `question count "${t}"` : m.matches('.sl-dep') ? `count of waits "${t}"` : m.matches('.sl-badge') ? `badge "${t}"` : 'supervisor icon']);
    }
    if (procs && !procs.classList.contains('sl-hidden')) has.push([procs, 'count of processes']);
    if (tag && !tag.hidden && tag.textContent) has.push([tag, `label "${tag.textContent}"`]);
    if (away && !away.classList.contains('sl-hidden')) has.push([away, 'window or terminal icon']);
    if (pin && !pin.classList.contains('sl-hidden')) has.push([pin, 'pin']);
    if (bell) has.push([bell, 'bell']);
    if (!waits && time && time.textContent) has.push([time, 'time']);
    /* Each thing's width as drawn with what the page left out (sl-out) put back for a moment. */
    const outs = [...r.querySelectorAll('.sl-out')];
    for (const e of outs) e.classList.remove('sl-out');
    const natural = new Map(has.map(([e]) => [e, e.getBoundingClientRect().width]));
    for (const e of outs) e.classList.add('sl-out');
    const items = has.map(([e, name]) => {
      const state = !shown(e) || !on(e) ? 'out' : cut(e) ? 'cut' : 'whole';
      const whole = natural.get(e);
      return { name, state, width: r1(state === 'cut' ? e.scrollWidth - e.clientWidth : whole + 4) };
    });
    const before = Math.max(line.right, procs && shown(procs) ? procs.getBoundingClientRect().right : 0);
    const takes = (c) => getComputedStyle(c).display !== 'none' && c.getBoundingClientRect().width > 0 && on(c);
    const kids = [...meta.children].filter(takes);
    const free = (kids.length ? Math.min(...kids.map((c) => c.getBoundingClientRect().left)) : meta.getBoundingClientRect().right) - before
      - (parseFloat(getComputedStyle(r).columnGap) || 0);
    let kept = 0;
    for (const c of kids) {
      if (getComputedStyle(c).visibility === 'hidden' || (c.matches('.sl-mail') && !c.firstElementChild)) kept += c.getBoundingClientRect().width + 4;
      else if (c.matches('.sl-end')) kept += c.getBoundingClientRect().width - Math.max(0, ...[...c.children].filter(shown).map((x) => x.getBoundingClientRect().width));
    }
    /* The room the title keeps before the marks after it and the icons at the row's end give way: about six of its
       letters (6em), or all of it when it is shorter. What it can give is what it has beyond that. */
    const titleW = title.getBoundingClientRect().width;
    const end = title.querySelector('.sl-title-end');
    const titleWords = text === title ? title.scrollWidth : text.scrollWidth + (end ? end.getBoundingClientRect().width : 0);
    const keeps = Math.min(6 * parseFloat(getComputedStyle(title).fontSize), titleWords);
    const give = Math.max(0, titleW - keeps);
    /* Blank in the title's box after the title and the marks on its line, while the title is cut short. */
    const marksOn = [...r.querySelectorAll('.sl-marks > *')].filter((m) => shown(m) && on(m));
    const blank = line.right - Math.max(title.getBoundingClientRect().right, ...marksOn.map((m) => m.getBoundingClientRect().right));
    const at = (e) => (e && shown(e) && on(e) ? r1(e.getBoundingClientRect().right) : null);
    const endEl = [needs, ask, time].find((e) => e && shown(e) && on(e)) || null;
    const parts = [[r.querySelector('.sl-logo'), 'icon'], [alarm, 'alarm clock'], [title, 'title'], ...marksOn.map((m) => [m, `mark "${m.textContent}"`]),
      [procs, 'count of processes'], [tag, 'label'], [r.querySelector('.sl-away svg'), 'window or terminal icon'], [r.querySelector('.sl-pinned svg'), 'pin'],
      [r.querySelector('.sl-mail svg'), 'bell'], [time, 'time'], [needs, 'Needs input'], [ask, 'short Needs input']]
      .filter(([e]) => e && shown(e) && on(e)).map(([e, n]) => box(e, n));
    return {
      title: title.textContent, crowded: r.classList.contains('sl-crowded'), waits,
      waitShown: [needs, ask].some((e) => e && shown(e) && on(e) && !cut(e)),
      items, room: { free: r1(free), kept: r1(kept), give: r1(give) }, titleCut: cut(text), blank: r1(blank), titleW: r1(titleW), keeps: r1(keeps),
      titleOn: shown(title) && on(title),
      ends: { away: at(r.querySelector('.sl-away svg')), pin: at(r.querySelector('.sl-pinned svg')), mail: at(r.querySelector('.sl-mail svg')), end: at(endEl) },
      endKind: endEl ? `${endEl === time ? 'time' : endEl === needs ? 'Needs input' : 'short Needs input'} ${Math.round(endEl.getBoundingClientRect().width)}px` : '',
      row: box(r, 'row'), parts,
    };
  });
}

const ICONS = { away: 'window or terminal icon', pin: 'pin', mail: 'bell' };
/* What a row leaves out before its title goes under the room it keeps (rowsIn `keeps`), by the names rowsIn gives:
   the marks after the title, the history list's label and the icons at the end; not the alarm clock before the title,
   the count of processes or the time. */
const YIELDS = [/^badge /, /^question count /, /^count of waits /, /^supervisor icon$/, /^label /, /^window or terminal icon$/, /^pin$/, /^bell$/];
/* The marks after the title, in the order they stand on the row. */
const MARKS = YIELDS.slice(0, 4);

/* What is rough in `rows` (rowsIn()) at one width: parts that overlap or reach past the row; a row that waits for you
   with neither Needs input nor its short form showing, or a time cut short or left out; a title not on the row's line;
   a thing the row has left out
   or cut short while the room it would take is there, or at all with `strict`, as a wide width whose rows fit
   everything they have is judged; a title narrower than the room it keeps while a mark after it or an icon at the end
   still shows, since those give way first; a title cut short beside blank before the row's end or in its own box; an icon
   kind out of its column among the rows whose end shows the same thing, rows that keep no room for the columns
   (sl-crowded) apart; the ends not in one column; and at the narrowest the row titled `longTitle` not cut short. */
function faultsOf(rows, { narrow = false, strict = !narrow, longTitle = '' } = {}) {
  const out = [];
  for (const x of rows) {
    const ps = x.parts.slice().sort((a, b) => a.l - b.l);
    for (let i = 1; i < ps.length; i++) if (ps[i].l < ps[i - 1].r - 0.5) out.push(`${x.title}: ${ps[i - 1].name} and ${ps[i].name} overlap`);
    for (const p of ps) if (p.l < x.row.l - 0.5 || p.r > x.row.r + 0.5) out.push(`${x.title}: ${p.name} reaches past the row`);
    if (x.waits && !x.waitShown) out.push(`${x.title}: it waits for you, and neither Needs input nor its short form shows`);
    /* The title is on the row's own line, however short: one wrapped onto the line below is out of view. */
    if (!x.titleOn) out.push(`${x.title}: its title is not on its row's line`);
    const room = x.room.free + x.room.kept + x.room.give;
    const said = `(${Math.round(x.room.free)} px free, ${Math.round(x.room.kept)} px kept for columns, ${Math.round(x.room.give)} px the title could give)`;
    /* The marks after the title leave from the last one back: once one is left out, those after it go with it. */
    let markOut = false;
    for (const it of x.items) {
      const mark = MARKS.some((re) => re.test(it.name));
      if (it.state === 'whole') continue;
      const how = it.state === 'cut' ? 'is cut short' : 'is left out';
      const after = mark && markOut;
      if (mark && it.state === 'out') markOut = true;
      if (it.name === 'time') out.push(`${x.title}: its time ${how}`);
      else if (strict) out.push(`${x.title}: its ${it.name} ${how} ${said}`);
      else if (!after && it.width <= room + 0.5) out.push(`${x.title}: its ${it.name} ${how} though there is room for it, ${Math.round(it.width)} px ${said}`);
    }
    /* The title keeps about six letters before what gives way for it shows: a badge or another mark after it, a label,
       the icon for where else the row is open, the pin and the bell. */
    const yielding = x.items.filter((it) => it.state !== 'out' && YIELDS.some((re) => re.test(it.name)));
    if (yielding.length && x.titleW < x.keeps - 1) {
      out.push(`${x.title}: its title is ${Math.round(x.titleW)} px, under the ${Math.round(x.keeps)} px it keeps, while it still shows its ${yielding.map((it) => it.name).join(', ')}`);
    }
    if (x.titleCut && x.room.free > 1) out.push(`${x.title}: its title is cut short beside ${Math.round(x.room.free)} px left blank before its end`);
    if (x.titleCut && x.blank > 1) out.push(`${x.title}: its title is cut short beside ${Math.round(x.blank)} px of blank in its box`);
  }
  const kept = rows.filter((x) => !x.crowded);
  for (const k of Object.keys(ICONS)) {
    const groups = new Map();
    for (const x of kept) if (x.ends[k] != null) groups.set(x.endKind, [...(groups.get(x.endKind) || []), x.ends[k]]);
    for (const [kind, rs] of groups) {
      if (rs.length > 1 && Math.max(...rs) - Math.min(...rs) > 1) out.push(`the ${ICONS[k]}s of the rows whose end shows the ${kind} are not in one column: right edges ${[...new Set(rs.map(Math.round))].join(', ')}`);
    }
  }
  const ends = rows.map((x) => x.ends.end).filter((v) => v != null);
  if (ends.length > 1 && Math.max(...ends) - Math.min(...ends) > 1) out.push(`the ends of the rows are not in one column: right edges ${[...new Set(ends.map(Math.round))].join(', ')}`);
  if (narrow && longTitle) {
    const long = rows.find((x) => x.title === longTitle);
    if (!long || !long.titleCut) out.push('at the narrowest the long title is not cut short');
  }
  return out;
}

/* One line for the log: each row's title, cut to `n`, whether it keeps no room for the columns, the right edges of its
   icons and its end, and what of it shows less than whole. */
function summary(rows, n = 24) {
  return JSON.stringify(rows.map((x) => [x.title.slice(0, n), x.crowded ? 'crowded' : '', ...['away', 'pin', 'mail', 'end'].map((k) => (x.ends[k] == null ? '-' : Math.round(x.ends[k]))),
    x.endKind, x.items.filter((i) => i.state !== 'whole').map((i) => `${i.name} ${i.state}`).join('+')]));
}

module.exports = { rowsIn, faultsOf, summary };
