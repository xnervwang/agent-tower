// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's scheduled prompts, for test/vscode/chat/run.js on the stand-in claude program
 * (lib/t3-replies-common.js, the turn of helper/stand-in-turns/claude-fired-words.js), with
 * agentTower.chat.runInBackground off so that a reload draws the conversation again from its transcript. While the
 * conversation runs, three schedules set before the program started fire. The two whose records the transcript holds,
 * one written just after the program said it fired and one just before, are boxes as the Claude Code panel draws a
 * prompt nobody typed: a head with a clock, the time and what fired it ("Scheduled task started", "Loop woke up"), no
 * badge, the prompt's words under it, the page's own colour inside a hairline all round with no bar, in Dark Modern,
 * Light Modern and Dark High Contrast; the long one folded under Show more, which opens it whole and Show less folds
 * again. The third, with no record, is the line "Scheduled task started". Under the pointer neither box nor the line
 * shows Fork or rewind, which the message typed does, as the Claude Code panel draws none on a fired prompt's box.
 * /rewind lists the message typed alone. Drawn again from the transcript, the two boxes are as they were, still with no
 * Fork or rewind. The settings and the theme go back as they were.
 */
const common = require('./t3-replies-common');
const SP = require('./screen-px');
const { LINES } = require('../helper/stand-in-turns/claude-fired-words');

const THEMES = [['dark', 'Default Dark Modern'], ['light', 'Default Light Modern'], ['high-contrast', 'Default High Contrast']];

/* In the page: each scheduled prompt's box ({ head, tip, clock, time, badge, words, folded, more, less, fill, page,
   typed, edges, bar, menu }), the lines of those with no words ({ label, menu }), whether the message typed has its
   Fork or rewind (`typedMenu`), the theme and the rows of an open Rewind. `menu` is whether a row's Fork or rewind
   could show: not hidden by the page. */
function readFired() {
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none';
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data].join(','); };
  const probe = document.createElement('div');
  probe.style.setProperty('background-color', 'var(--page-bg)');
  document.getElementById('log').append(probe);
  const page = rgba(getComputedStyle(probe).backgroundColor);
  probe.remove();
  const typedBox = [...document.querySelectorAll('#log .msg.user:not(.fired):not(.line-msg) .user-box')].find(shown);
  const typed = typedBox ? rgba(getComputedStyle(typedBox).backgroundColor) : '';
  const menuOf = (r) => { const b = r.querySelector('button.msg-actions'); return !!b && !b.hidden; };
  const typedRow = typedBox ? typedBox.closest('.msg.user') : null;
  const boxes = [...document.querySelectorAll('#log .msg.user.fired:not(.line-msg)')].filter(shown).map((r) => {
    const box = r.querySelector('.user-box');
    const cs = getComputedStyle(box);
    const head = r.querySelector('.meta .wake-fired');
    const clip = r.querySelector('.fold-clip');
    return { head: head ? head.textContent : '', tip: head ? head.title : '', clock: shown(r.querySelector('.meta .wake-clock')),
      time: (r.querySelector('.meta .time') || {}).textContent || '', badge: shown(r.querySelector('.wake-badge')),
      words: (r.querySelector('.bubble') || {}).innerText || '', folded: !!clip && clip.classList.contains('folded'),
      more: shown(r.querySelector('.fold-more')), less: shown(r.querySelector('.fold-less')), fill: rgba(cs.backgroundColor), page, typed,
      edges: [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth].map((w) => parseFloat(w)),
      bar: cs.borderLeftColor !== cs.borderTopColor, menu: menuOf(r) };
  });
  const marks = [...document.querySelectorAll('#log .msg.user.line-msg.line-mark')].filter(shown).map((r) => ({ label: (r.querySelector('.line-label') || {}).textContent || '', menu: menuOf(r) }));
  const rewind = document.querySelector('.cl-cover > .cl-dialog-box.cl-rewind-box');
  const rows = rewind && shown(rewind) ? [...rewind.querySelectorAll('.cl-rewind-row .cl-rewind-text')].map((x) => x.textContent.trim()) : null;
  const theme = (document.body.className.match(/vscode-(high-contrast|dark|light)/) || [])[1] || '';
  return { boxes, marks, rows, theme, typedMenu: typedRow ? menuOf(typedRow) : null, text: document.getElementById('log').innerText };
}

/* In the page, with the pointer on a row: whether the Fork or rewind button of the row `sel` whose text includes `has`
   is on screen under the pointer, and whether the pointer is on the row. */
function menuUnder({ sel, has }) {
  const r = [...document.querySelectorAll(sel)].find((x) => (x.textContent || '').replace(/\s+/g, ' ').includes(has));
  if (!r) return null;
  const b = r.querySelector('button.msg-actions');
  const on = !!b && !b.hidden && b.getClientRects().length > 0 && getComputedStyle(b).visibility === 'visible' && getComputedStyle(b).display !== 'none';
  return { hover: r.matches(':hover'), on };
}

/* In the page: presses Show more (`more`) or Show less on the box whose words begin with `start`. */
function pressFold({ start, more }) {
  const r = [...document.querySelectorAll('#log .msg.user.fired:not(.line-msg)')].find((x) => ((x.querySelector('.bubble') || {}).textContent || '').startsWith(start));
  const b = r && r.querySelector(more ? '.fold-more' : '.fold-less');
  if (!b) return false;
  b.click();
  return true;
}

const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/* t: { page, call, ext, check, shot, until, sleep, reload, folder, root } */
async function run(t) {
  const { call, ext, until, reload } = t;
  const { setting } = require('./window').helpers(call);
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const hostWas = await ext('return api.test.usesHost();');
  const backgroundWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.runInBackground").globalValue;');
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  let c = null;
  try {
    await setting('agentTower.chat.runInBackground', false);
    if (hostWas) await reloaded();
    c = await steps(t, reloaded);
  } finally {
    if (c) await c.close();
    await call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', themeWas === undefined ? null : themeWas).catch(() => {});
    await setting('agentTower.chat.runInBackground', backgroundWas === undefined ? null : backgroundWas).catch(() => {});
    if (hostWas) await reloaded().catch(() => {});
  }
}

async function steps(t, reloaded) {
  const { call, check, shot, until, sleep } = t;
  const c = await common.open(t, 'fired-box', { CLAUDE_STAND_IN_TRANSCRIPT: '1' });
  if (!c) return null;
  /* An edge of 1px is one screen pixel in a window zoomed out (screen-px.js). */
  const px = await SP.screenPx(c.f);
  const read = () => c.f.evaluate(readFired).catch(() => null);
  const when = (ok, ms = 20000) => until(async () => { const r = await read(); return r && ok(r) ? r : null; }, ms, 200);
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const longOf = (r) => r.boxes.find((b) => flat(b.words).startsWith(flat(LINES.long).slice(0, 40)));
  const shortOf = (r) => r.boxes.find((b) => flat(b.words) === LINES.short);
  try {
    // FB1. While the conversation runs, three prompts fire: two whose records the transcript holds, one with none.
    await c.send('[turn:claude-fired-words] Note it.');
    if (!check(!!(await c.ended(LINES.done, 30000)), `the stand-in answers "${LINES.done}"`, await c.state().catch(() => null))) return c;
    const live = await when((x) => x.text.includes(LINES.third) && x.boxes.length >= 2 && x.marks.length >= 1, 30000);
    const long = live ? longOf(live) : null;
    const short = live ? shortOf(live) : null;
    check(!!long && long.head === 'Scheduled task started' && long.clock && /\d/.test(long.time) && !long.badge && /^Scheduled task started · Sent by the wake-up/.test(long.tip),
      'the prompt whose record came just after it fired is a box headed by a clock, its time and "Scheduled task started", with no badge, what fired it and who sent it in the head\'s hover', live || (await read()));
    check(!!long && long.folded && long.more && !long.less, 'its long words fold under Show more', long);
    check(!!short && short.head === 'Loop woke up' && !short.folded && !short.more && !short.badge,
      'the prompt whose record came just before it fired, of a ScheduleWakeup, is a box headed "Loop woke up" with its words whole', short || (live && live.boxes));
    check(!!live && live.marks.length === 1 && live.marks[0].label === 'Scheduled task started' && live.boxes.length === 2,
      'the prompt with no record is the line "Scheduled task started", not a box', live && { marks: live.marks, boxes: live.boxes.length });
    for (const [tag, name] of THEMES) {
      await theme(name);
      const r = await when((x) => x.theme === tag && x.boxes.length >= 2, 30000);
      const b = r ? shortOf(r) : null;
      check(!!b && b.fill === b.page && (tag === 'high-contrast' || b.fill !== b.typed) && b.edges.every((w) => SP.isEdge(w, 1, px)) && !b.bar,
        `${tag}: a scheduled prompt's box is the page's own colour (not a typed message's fill, but in a high contrast theme, where every message has the page's) inside an edge of 1px all round, with no bar down its left side`, b);
      if (tag === 'dark') {
        await shot('claude-fired-box-01-running-dark', { features: ['claude-fired-box'], part: common.EDITOR,
          expect: 'A Claude Code page in a dark theme while the conversation runs: under the typed message "[turn:claude-fired-words] Note it." and its reply "Noted.", a box with a thin grey edge all round and no blue bar, the page\'s own colour inside, headed by a small clock, a time and "Scheduled task started" in small grey words, then three lines of the prompt "Check the nightly build of the upload client…" fading out with "Show more" at the right; the reply "The nightly build had two failures."; a second such box headed "Loop woke up" holding "Look at the deploy again." whole; the reply "The deploy is done."; a small grey centred line with a clock, a time and "Scheduled task started" and no box; the reply "Twelve tests pass.". Not: a badge "Scheduled wake-up", a box with only a time and no words, or a folded line "Scheduled wake-up: Check…".' });
      }
    }
    await theme('Default Dark Modern');
    await when((x) => x.theme === 'dark', 30000);
    // FB2. Show more opens the long prompt whole, Show less folds it again.
    await c.f.evaluate(pressFold, { start: LINES.long.slice(0, 30), more: true });
    const opened = await when((x) => { const b = longOf(x); return b && !b.folded && b.less; }, 10000);
    const o = opened ? longOf(opened) : null;
    check(!!o && LINES.long.split('\n\n').every((p) => flat(o.words).includes(flat(p))), 'Show more opens the whole prompt, and Show less is under it', o || (await read()));
    await shot('claude-fired-box-02-open-dark', { features: ['claude-fired-box'], part: common.EDITOR,
      expect: 'The same page with the first scheduled prompt\'s box opened: its head with the clock, the time and "Scheduled task started", the three paragraphs of the prompt whole, and "Show less" at the end of its last line.' });
    await c.f.evaluate(pressFold, { start: LINES.long.slice(0, 30), more: false });
    check(!!(await when((x) => { const b = longOf(x); return b && b.folded && b.more; }, 10000)), 'Show less folds it again', await read());
    // FB2b. Under the pointer a scheduled prompt shows no Fork or rewind; the message typed does.
    const idle = await when((x) => x.typedMenu === true, 15000);
    check(!!idle && idle.boxes.length >= 2 && idle.boxes.every((b) => !b.menu) && idle.marks.every((m) => !m.menu),
      'no scheduled prompt, box or line, has a Fork or rewind the pointer could show, and the message typed has one', idle || (await read()));
    /* Null when no row is there to point at, which the checks above have said already. */
    const hoverOn = async (sel, has) => {
      const row = c.f.locator(sel).filter({ hasText: has }).first();
      if (!(await row.count())) return null;
      await row.hover();
      return until(async () => { const x = await c.f.evaluate(menuUnder, { sel, has }).catch(() => null); return x && x.hover ? x : null; }, 5000, 100);
    };
    const typedHover = await hoverOn('#log .msg.user:not(.fired):not(.line-msg)', 'Note it.');
    check(!!typedHover && typedHover.on, 'the pointer on the message typed shows its Fork or rewind', typedHover);
    const markHover = await hoverOn('#log .msg.user.line-msg.line-mark', 'Scheduled task started');
    check(!!markHover && !markHover.on, 'the pointer on the line of the prompt with no words shows no Fork or rewind', markHover);
    const longHover = await hoverOn('#log .msg.user.fired:not(.line-msg)', flat(LINES.long).slice(0, 30));
    check(!!longHover && !longHover.on, 'the pointer on the long prompt\'s box shows no Fork or rewind', longHover);
    const shortHover = await hoverOn('#log .msg.user.fired:not(.line-msg)', LINES.short);
    check(!!shortHover && !shortHover.on, 'the pointer on the "Loop woke up" box shows no Fork or rewind', shortHover);
    await shot('claude-fired-box-03-hover-dark', { features: ['claude-fired-box'], part: common.EDITOR,
      expect: 'The same page with the pointer on the second scheduled prompt\'s box, headed "Loop woke up" and holding "Look at the deploy again.": no button at its top right, where a message you typed shows a small square with a bent arrow (Fork or rewind) under the pointer.' });
    await t.page.mouse.move(0, 0);
    // FB3. /rewind lists the message typed alone.
    await c.f.fill('#input', '/rewind');
    await c.f.press('#input', 'Enter');
    const rw = await when((x) => Array.isArray(x.rows), 15000);
    check(!!rw && rw.rows.length === 1 && /Note it\./.test(rw.rows[0]), '/rewind lists the message typed alone: no scheduled prompt and no empty row', rw && rw.rows);
    await t.page.keyboard.press('Escape');
    await when((x) => x.rows === null, 5000);
    // FB4. Drawn again from the transcript.
    await reloaded();
    let f = await c.again(30000);
    if (!f) {
      await call(`const x = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.path.split("/")[1] === arg);
        if (x) await vscode.commands.executeCommand("vscode.openWith", x.input.uri, "agentTower.chat.chat", { viewColumn: x.group.viewColumn, preview: false }); return !!x;`, c.id).catch(() => false);
      f = await c.again(30000);
    }
    if (!check(!!f, 'after the window reloads the conversation\'s tab has its page again')) return c;
    const back = await when((x) => x.boxes.length >= 2 && x.text.includes(LINES.third), 30000);
    const bl = back ? longOf(back) : null;
    const bs = back ? shortOf(back) : null;
    check(!!bl && !!bs && bl.head === 'Scheduled task started' && bl.folded && bs.head === 'Loop woke up' && !bl.badge && !bs.badge,
      'drawn again from its transcript, the two prompts are the same boxes with the same heads, the long one folded', back || (await read()));
    const again = await when((x) => x.boxes.length >= 2 && x.typedMenu === true, 15000);
    check(!!again && again.boxes.every((b) => !b.menu), 'drawn again, still no Fork or rewind on a scheduled prompt\'s box, and the message typed has one', again || (await read()));
    await sleep(200);
  } catch (e) {
    check(false, `the step runs through: ${e && e.message}`);
  }
  return c;
}

module.exports = { run, readFired, menuUnder };
