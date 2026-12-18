// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How wide a Claude Code page's column is, and so an edit's row and the box of its change, as the Claude Code panel's
 * new look lays its column out (chat/media/claude-row-look.css), for test/vscode/chat/run.js on the stand-in claude
 * program (lib/t2-cards.js, the turn of helper/stand-in-turns/claude-row-diff.js: an Edit of pyproject.toml allowed, a
 * Write of a new total.js allowed, an Edit of total.js declined).
 *
 * The column starts where the panel's does, 16px in or half of what the page has over 1280px. Its right edge is the
 * panel's, the same distance in from the page's right edge, while the rail on the right edge is turned off; while it is
 * on, it keeps 35px beside the scrollbar for the rail until the panel's margin is wider. So on a page wide enough the
 * column is 1280px and centred, and the box of the Edit's change, 20px into its row, is 1260px wide and side by side,
 * ending where the message box ends; on a narrow page with the rail off the box also ends where the message box does,
 * and with the rail on 35px and the scrollbar short of the page's edge. Your message ends where the column does. An open
 * request is as wide as the message box with the rail on or off, the rail at the scrollbar's left and over the card,
 * clear of it, or hidden where it has no room there. In a light theme the same. The rail's setting, the theme, the
 * layout and the side bars are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const { roomFor } = require('./claude-two-sides');
const { helpers } = require('./window');
const SP = require('./screen-px');

const MESSAGE = '[turn:claude-row-diff] Raise the version, write the total and raise its limit.';
const RAIL = 'agentTower.chat.conversationNavigation';
/* The panel's column at most, its least margin, the room the rail keeps beside the scrollbar, a call row's indent. */
const DOCK = 1280;
const EDGE = 16;
const RAIL_ROOM = 35;
const INDENT = 20;
/* The page this wide for the narrow layout, as with a file beside the chat. */
const NARROW = 480;
/* How far two edges may be apart and still be the same edge. */
const NEAR = 0.5;

/* The page's column, the box of the row whose change has `has`, the message box, your message's box, the scrollbar's
   width, whether the rail shows and whether the change is side by side; each edge to 0.01px. */
function readRow(has) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const edges = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: r2(b.left), right: r2(b.right), width: r2(b.width) }; };
  const diff = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => !d.hidden && d.textContent.includes(has));
  const log = document.getElementById('log');
  const ls = getComputedStyle(log);
  const lb = log.getBoundingClientRect();
  const rail = document.getElementById('rail');
  return {
    page: innerWidth, sb: log.offsetWidth - log.clientWidth,
    off: (document.body.dataset.off || '').split(' ').includes('conversationNavigation'),
    rail: !!rail && !rail.hidden && getComputedStyle(rail).display !== 'none',
    column: { left: r2(lb.left + parseFloat(ls.paddingLeft)), right: r2(lb.left + log.clientWidth - parseFloat(ls.paddingRight)) },
    box: edges(diff && diff.closest('.tool-body')), split: !!(diff && diff.querySelector('.diff-split')),
    message: edges(document.getElementById('composer')), user: edges(document.querySelector('#log .msg.user .user-box')),
  };
}

/* An open request's card, the message box, the log's scrollbar, and the rail while it shows. */
function readCard() {
  const edges = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; };
  const card = document.querySelector('#log .permission:not(.settled)');
  const log = document.getElementById('log');
  const lb = log.getBoundingClientRect();
  const rail = document.getElementById('rail');
  const railOn = !!rail && !rail.hidden && getComputedStyle(rail).display !== 'none' && getComputedStyle(rail).visibility !== 'hidden' && rail.getBoundingClientRect().width > 0;
  return { page: innerWidth, card: edges(card), message: edges(document.getElementById('composer')), scrollbar: lb.left + log.clientWidth, rail: railOn ? edges(rail) : null,
    off: (document.body.dataset.off || '').split(' ').includes('conversationNavigation') };
}

/* Scrolls the log so that the row with `has` in its change is in the middle. */
function bringIn(has) {
  const diff = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => !d.hidden && d.textContent.includes(has));
  if (diff) diff.closest('.tool').scrollIntoView({ block: 'center' });
  return !!diff;
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* Where the column's edges are on a page `w` wide, its scrollbar `sb` wide, with the rail on or off. */
const leftOf = (w) => Math.max(EDGE, (w - DOCK) / 2);
const rightOf = (w, sb, rail) => w - (rail ? Math.max(RAIL_ROOM + sb, (w - DOCK) / 2) : Math.max(EDGE, (w - DOCK) / 2));
/* Whether the panel's margin on a page `w` wide is wider than the rail's room. */
const panelWider = (w, sb) => (w - DOCK) / 2 >= RAIL_ROOM + sb;

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, frameWith, folder } = t;
  const { setting } = helpers(call);
  const { EDIT, WRITE } = C.turnOf('claude-row-diff');
  C.putFiles(folder, { [EDIT.file]: EDIT.before });
  fs.rmSync(path.join(folder, WRITE.file), { force: true });
  const railWas = await call(`return vscode.workspace.getConfiguration().inspect(${JSON.stringify(RAIL)}).globalValue;`);
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', id === undefined ? null : id);
  const conv = await C.open(t, { channel: 'Stand-in row width' });
  if (!conv) return;
  let { f } = conv;
  const refresh = async () => { f = await frameWith(page, '#input', 20000, conv.id) || f; };
  const rowOf = () => f.evaluate(readRow, EDIT.new);
  /* The row once two reads 300 ms apart agree, and with `from` once the page is no longer that wide. */
  const settled = async (from) => {
    await refresh();
    let last = null;
    const got = await until(async () => {
      const r = await rowOf();
      const same = !!r && !!last && JSON.stringify(r) === JSON.stringify(last) && (from === undefined || r.page !== from);
      last = r;
      return same ? r : null;
    }, 15000, 300);
    return got || last;
  };
  /* The rail turned on or off, once the page has the setting. */
  const railTo = async (on) => {
    await setting('agentTower.chat.conversationNavigation', on);
    await refresh();
    return !!(await until(() => f.evaluate((v) => (document.body.dataset.off || '').split(' ').includes('conversationNavigation') === !v, on).catch(() => false), 15000, 200));
  };
  const layout = (share) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', share);
  const single = () => call(`const diffs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputTextDiff);
    await vscode.window.tabGroups.close(diffs); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;`).catch(() => false);
  /* The chat's group the share of the editor area that leaves its page about `px` wide, an empty group beside it. */
  const sizeTo = async (px) => {
    const area = await page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
    let share = area > 0 ? Math.min(0.8, Math.max(0.15, px / area)) : 0.4;
    let r = await rowOf();
    for (let i = 0; i < 4; i++) {
      const from = r ? r.page : undefined;
      await layout(share);
      r = await settled(from !== undefined && Math.abs(share * area - from) > 2 ? from : undefined);
      if (!r || Math.abs(r.page - px) <= 2) break;
      share = Math.min(0.8, Math.max(0.15, share * px / r.page));
    }
    return r;
  };
  /* The checks of the column at one width with the rail `rail`; `what` says which. */
  const column = (r, rail, what) => {
    if (!check(!!r && !!r.box && !!r.message && !!r.user && r.off === !rail && r.rail === rail, `${what}: the page has the rail ${rail ? 'on' : 'off'}, the Edit's open row and your message`,
      r && { off: r.off, rail: r.rail, box: r.box })) return;
    const w = r.page;
    check(near(r.column.left, leftOf(w)) && near(r.column.right, rightOf(w, r.sb, rail)),
      `${what}: on a page ${w}px wide the column runs from ${leftOf(w)}px to ${w - rightOf(w, r.sb, rail)}px short of the right edge, ${rail && !panelWider(w, r.sb) ? `the rail's ${RAIL_ROOM}px and the scrollbar` : 'the panel\'s margin'}`,
      { page: w, sb: r.sb, column: r.column, want: [leftOf(w), rightOf(w, r.sb, rail)] });
    check(near(r.box.left, r.column.left + INDENT) && near(r.box.right, r.column.right) && near(r.user.right, r.column.right),
      `${what}: the Edit's box starts ${INDENT}px into the column and ends at its right edge, and so does your message`, { column: r.column, box: r.box, user: r.user });
    if (!rail || panelWider(w, r.sb)) check(near(r.box.right, r.message.right), `${what}: the Edit's box ends where the message box does`, { box: r.box, message: r.message });
    else check(r.box.right < r.message.right - 1, `${what}: the Edit's box ends short of the message box's right edge, the rail's room kept`, { box: r.box, message: r.message });
  };
  let reopen = null;
  let themed = false;
  try {
    // RW1. An open request as wide as the message box, the rail on and off; the rail at the scrollbar's left, clear of
    // the card.
    await C.send(f, MESSAGE);
    const cardWith = (pred) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find(pred) || null; }, 30000, 300);
    const answer = (request, decision) => C.tap(f, `#log .permission:not(.settled) button[data-decision="${decision}"][data-request="${request}"]`);
    const e = await cardWith((c) => c.label === 'Make this edit to' && c.tool === 'pyproject.toml?');
    if (!check(!!e, 'the Edit of pyproject.toml asks with its card', await f.evaluate(C.readCards))) return;
    for (const on of [true, false]) {
      const turned = await railTo(on);
      await refresh();
      const c = await until(async () => { const x = await f.evaluate(readCard); return x.card && x.off === !on ? x : null; }, 15000, 300) || await f.evaluate(readCard);
      check(turned && !!c.card && !!c.message && near(c.card.left, c.message.left) && near(c.card.right, c.message.right),
        `with the rail ${on ? 'on' : 'off'} the Edit's request card is as wide as the message box and over it`, c);
      if (on && c.rail) {
        const meets = !!c.card && c.rail.right > c.card.left + 0.5 && c.rail.left < c.card.right - 0.5 && c.rail.bottom > c.card.top + 0.5 && c.rail.top < c.card.bottom - 0.5;
        check(!meets && c.rail.right <= c.scrollbar + 0.5, 'with the rail on it stands at the scrollbar\'s left and does not meet the card', c);
      }
    }
    await railTo(true);
    await answer(e.request, 'allowOnce');
    const w = await cardWith((c) => c.label === 'Allow write to' && c.tool === 'total.js?');
    if (!check(!!w, 'the Write of total.js asks with its card', await f.evaluate(C.readCards))) return;
    await answer(w.request, 'allowOnce');
    const d = await cardWith((c) => c.label === 'Make this edit to' && c.tool === 'total.js?');
    if (!check(!!d, 'the second Edit, of total.js, asks with its card', await f.evaluate(C.readCards))) return;
    await answer(d.request, 'deny');
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes('the limit stays at 10') ? r : null; }, 30000, 300);
    check(!!ended && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { errors: ended.errors });

    // RW2. The chat alone in the editor area as the window opened it.
    await single();
    const first = await settled();
    column(first, true, 'the chat alone, the rail on');
    await railTo(false);
    column(await settled(), false, 'the chat alone, the rail off');
    await railTo(true);

    // RW3. The side bars closed: a page wide enough for the panel's 1280px column, centred.
    const from = (await rowOf() || {}).page;
    reopen = await roomFor(page, call);
    const wide = await settled(from);
    column(wide, true, 'the side bars closed, the rail on');
    if (check(!!wide && panelWider(wide.page, wide.sb), `with the side bars closed the page is wider than ${DOCK}px and the rail's room on either side`, wide && { page: wide.page })) {
      check(near(wide.column.right - wide.column.left, DOCK) && near(wide.column.left, wide.page - wide.column.right),
        `the column is ${DOCK}px wide and centred, its right margin, the scrollbar in it, as wide as its left`, { page: wide.page, column: wide.column });
      check(!!wide.box && near(wide.box.width, DOCK - INDENT) && wide.split, `the Edit's box is ${DOCK - INDENT}px wide, as the panel's, and its change side by side`, wide.box && { width: wide.box.width, split: wide.split });
    }
    await f.evaluate(bringIn, EDIT.new);
    await shot('row-width-01-wide', { features: ['claude-row-width'], part: C.EDITOR,
      expect: 'The conversation alone in the window, no side bar. Your message, the Read and Edit rows and the reply in a column centred over the message box: the right edge of your message\'s box and of the Edit\'s box of pyproject.toml, its change side by side, level with the message box\'s right edge, and the rail\'s buttons at the window\'s right edge well clear of them. Not: your message or the Edit\'s box running on past the message box\'s right edge.' });

    // RW4. A narrow page beside an empty group: the rail's room kept while it is on, the panel's margin once it is off.
    const narrow = await sizeTo(NARROW);
    column(narrow, true, `a page about ${NARROW}px wide, the rail on`);
    await f.evaluate(bringIn, EDIT.new);
    await shot('row-width-02-narrow-rail', { features: ['claude-row-width'], part: C.EDITOR,
      expect: 'The conversation on the left of the editor area, about 480px wide, an empty group on the right. The Edit\'s box of pyproject.toml and your message end about 30px short of the message box\'s right edge, where the rail\'s buttons stand at the page\'s right edge, clear of them. Not: the rail\'s buttons over the box or over your message.' });
    await railTo(false);
    column(await settled(), false, `a page about ${NARROW}px wide, the rail off`);
    await f.evaluate(bringIn, EDIT.new);
    await shot('row-width-03-narrow-no-rail', { features: ['claude-row-width'], part: C.EDITOR,
      expect: 'The same narrow conversation with the rail turned off: no rail at the right edge, and the Edit\'s box of pyproject.toml and your message ending level with the message box\'s right edge, 16px from the page\'s edge, as on the Claude Code panel. Not: a gap at the right where the rail was.' });

    // RW5. A light theme: the same edges.
    const light = await call(`const x = vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes && e.packageJSON.contributes.themes) || [])
      .find((e) => e.uiTheme === "vs" && /light_modern|light_plus/.test(e.path || ""));
      return x ? (x.id || x.label) : null;`);
    if (check(!!light, 'VS Code has its light theme to pick', light)) {
      themed = true;
      await setTheme(light);
      await until(() => f.evaluate(() => document.body.classList.contains('vscode-light')).catch(() => false), 20000, 300);
      column(await settled(), false, `in the light theme ${light}, the rail off`);
      await railTo(true);
      column(await settled(), true, `in the light theme ${light}, the rail on`);
      await f.evaluate(bringIn, EDIT.new);
      await shot('row-width-04-light', { features: ['claude-row-width'], part: C.EDITOR,
        expect: 'The narrow conversation in a light theme with the rail on: the Edit\'s box of pyproject.toml and your message ending about 30px short of the message box\'s right edge, the rail\'s buttons at the page\'s right edge clear of them. Not: the rail\'s buttons over the box.' });
      await setTheme(themeWas);
      themed = false;
    }
  } finally {
    await setting('agentTower.chat.conversationNavigation', railWas === undefined ? null : railWas).catch(() => {});
    if (themed) await setTheme(themeWas).catch(() => {});
    await single();
    if (reopen) await reopen();
    await page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readRow };
