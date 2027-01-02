// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's Sandbox dialog scrolling inside as the Claude Code panel's new look draws it, as the Status dialog does
 * (lib/claude-status-scroll.js), measured in the window (getComputedStyle, the parts' boxes and the pixels of the part
 * that scrolls) for test/vscode/chat/run.js, on the stand-in claude program of a channel whose profile
 * (helper/stand-in-profiles/claude-sandbox-scroll.js) gives more restrictions than the dialog shows at once, in Dark
 * Modern, Light Modern and Default High Contrast. Colours are compared with the colours the theme's own variables give,
 * worked out in the page apart from the page's CSS, a channel off by one at most; lengths that should match within
 * half a pixel. Lengths are not the panel's own: what is checked is that nothing is rough (claude-status-scroll.js
 * scrollRough).
 *
 *   the box        inside the view and in its middle; the same room on each side, not scrolling; × inside its border,
 *                  in its room at the right; the modes' names at weight 500 or more on lines with room between them,
 *                  the modes a little left of where the dialog's words start
 *   what scrolls   inside the box's border, its scroll bar's lane kept, its words starting where the title's do and
 *                  ending clear of that lane; some room under its last line; on the raised surface
 *   the fades      at its foot, taking no room, clear at first and then the raised surface, over the lines still under
 *                  it; at its top from the raised surface to clear, shown once it is scrolled and not before; in high
 *                  contrast none at the foot and a thin hairline at the top once it is scrolled
 *   the opening    Enter on Sandbox in the command menu opens the dialog at once, leaving the message box as it was
 *                  before the slash was typed
 *   the keys       with the focus on the box or on ×, ↓ scrolls what is in it 40px, Page Down 7/8 of what shows, Home
 *                  and End to either end, as the panel's dialog does; with the focus in its box for a pattern, ↓
 *                  scrolls nothing; the same keys scroll the Status dialog
 *   restrictions   in Light Modern, each row of Restrictions holds the profile's paths or domains written ", " apart,
 *                  each of them whole on one line of the row where a line has room for it
 *
 * The theme and the channel setting are put back as they were.
 */
const path = require('path');
const pixels = require('../../lib/pixels');
const { kit, litRow } = require('./t1-menu');
const { inks, EXPECT } = require('./claude-styleset');
const { readStatus, scrollRough, endRough } = require('./claude-status-scroll');
const { SANDBOX } = require('../helper/stand-in-profiles/claude-sandbox-scroll');
const SP = require('./screen-px');

/* The Restrictions rows the profile's sandbox gives, by the names the dialog writes, each with its entries. */
function restrictionLists() {
  const x = SANDBOX.restrictions;
  const rows = [['Denied reads', x.fs_deny_read], ['Allowed within denied reads', x.fs_allow_read], ['Allowed writes', x.fs_allow_write],
    ['Denied within allowed writes', x.fs_deny_write], ['Allowed domains', x.network_allowed_domains], ['Denied domains', x.network_denied_domains],
    ['Allowed Unix sockets', x.unix_sockets], ['Patterns ignored on Linux', x.ignored_glob_patterns], ['Unix socket entries with no effect on Linux', x.ignored_unix_sockets]];
  return Object.fromEntries(rows.filter(([, v]) => v.length));
}

const EDITOR = '#workbench\\.parts\\.editor';
const BOX = '.cl-cover > .cl-dialog-box.cl-sandbox-box';
const CONTENT = `${BOX} > .cl-dialog-content`;
const SEL = { box: BOX, content: CONTENT };
const STATUS_SEL = { box: '.cl-cover > .cl-dialog-box.cl-status-box', content: '.cl-cover > .cl-dialog-box.cl-status-box > .cl-dialog-content' };
const THEMES = Object.freeze([
  ['dark', 'Default Dark Modern', 'vscode-dark', { P: EXPECT.dark.P, raised: EXPECT.dark.raised, hairline: 'color-mix(in srgb, $P 11%, transparent)' }],
  ['light', 'Default Light Modern', 'vscode-light', { P: EXPECT.light.P, raised: EXPECT.light.raised, hairline: 'color-mix(in srgb, $P 11%, transparent)' }],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast', { P: 'var(--vscode-foreground)', raised: 'var(--vscode-editor-background)', hairline: 'var(--vscode-contrastBorder)' }],
]);
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;

/* In the page: scrolls what is in the dialog so that the middle of a line of words is `at` px under its top (or over
   its foot, when `at` is negative), and waits two frames for the fades to follow: under the top the third of its
   lines, over the foot the first still under it. */
async function putLine({ sel, at }) {
  const c = document.querySelector(sel.content);
  c.scrollTop = 0;
  const top = c.getBoundingClientRect().top, foot = c.getBoundingClientRect().bottom;
  const lines = [...c.querySelectorAll('.cl-option-label, .cl-option-desc, .cl-switch-label, .cl-help, .cl-list > li, dt, dd')]
    .filter((e) => e.getClientRects().length).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
  const line = at < 0 ? lines.find((e) => e.getBoundingClientRect().top > foot) || lines[lines.length - 1] : lines[2];
  const r = line.getBoundingClientRect();
  const middle = r.top + Math.min(r.height, 18) / 2;
  c.scrollTop = at >= 0 ? middle - (top + at) : middle - (foot + at);
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const q = line.getBoundingClientRect();
  return { scrollTop: c.scrollTop, middle: q.top + Math.min(q.height, 18) / 2 - (at >= 0 ? top : foot) };
}
/* In the page: hides (or shows again) one of the scrolling part's pseudo-elements, to compare the pixels with and
   without it. */
function hide(which) {
  let s = document.getElementById('sandbox-scroll-probe');
  if (!which) { if (s) s.remove(); return true; }
  if (!s) { s = document.createElement('style'); s.id = 'sandbox-scroll-probe'; document.head.append(s); }
  s.textContent = `.cl-cover > .cl-sandbox-box > .cl-dialog-content::${which} { visibility: hidden !important; }`;
  return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))));
}
/* In the page: the dialog's width, the view's, and how far what is in it has scrolled and can scroll. */
function sizes(sel) {
  const box = document.querySelector(sel.box), c = document.querySelector(sel.content);
  if (!box || !c) return null;
  return { width: box.getBoundingClientRect().width, view: innerWidth, scrollTop: c.scrollTop, max: c.scrollHeight - c.clientHeight, shown: c.clientHeight };
}
/* In the page: the rows of the dialog's Restrictions section, read against `lists` (each row's name to the entries the
   program gave for it): how many rows there are; each row whose words are not its entries written ", " apart; and each
   entry (a path or a domain with the comma after it) broken over two lines or more though one line of its row's value
   has room for the whole of it, which is measured on one line in the value's own font. */
function restrictionsRough({ box, lists }) {
  const d = document.querySelector(box);
  const sec = d && [...d.querySelectorAll('.cl-section')].find((s) => ((s.querySelector('.cl-section-title') || {}).textContent || '') === 'Restrictions');
  if (!sec) return null;
  const out = { rows: 0, words: [], broken: [] };
  for (const dt of sec.querySelectorAll('dt.cl-label')) {
    const dd = dt.nextElementSibling;
    if (!dd) continue;
    out.rows += 1;
    const label = dt.textContent, text = dd.textContent;
    if (!lists[label] || text !== lists[label].join(', ')) out.words.push({ label, text });
    /* The value's text nodes, each with where its words start in the value's words. */
    const nodes = [];
    const walk = document.createTreeWalker(dd, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(), at = 0; n; at += n.length, n = walk.nextNode()) nodes.push({ n, at });
    const point = (i) => { const k = nodes.filter((x) => x.at <= i).pop(); return k ? [k.n, Math.min(i - k.at, k.n.length)] : [dd, 0]; };
    const cs = getComputedStyle(dd);
    const room = dd.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;white-space:nowrap';
    dd.append(probe);
    let start = 0;
    for (const entry of text.split(', ')) {
      const piece = start + entry.length < text.length ? `${entry},` : entry;
      const r = document.createRange();
      r.setStart(...point(start));
      r.setEnd(...point(start + piece.length));
      const lines = new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top))).size;
      probe.textContent = piece;
      const wide = probe.getBoundingClientRect().width;
      if (lines > 1 && wide <= room - 0.5) out.broken.push({ label, entry: piece, lines, wide: Math.round(wide), room: Math.round(room) });
      start += entry.length + 2;
    }
    probe.remove();
  }
  return out;
}
/* In the page: puts the focus on the dialog's box, on its ×, or in its box for a pattern, what is in it scrolled to its
   top. */
function focusOn({ sel, on }) {
  const box = document.querySelector(sel.box), c = document.querySelector(sel.content);
  c.scrollTop = 0;
  const e = on === 'close' ? box.querySelector('.cl-dialog-head > .cl-icon-btn:last-child') : on === 'pattern' ? c.querySelector('.cl-add-row > .cl-input') : box;
  e.focus({ preventScroll: true });
  c.scrollTop = 0;
  return document.activeElement === e;
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-sandbox-scroll.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in sandbox', 'claude-sandbox-scroll', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    /* Enter on Sandbox, lit in the command menu for /sandbox, opens the dialog at once, as the panel runs the item's
       action, even though /sandbox exclude <pattern> takes words. */
    const lit = await k.menuFor(f, '/sandbox', (m) => m.open && (litRow(m) || {}).name === 'Sandbox');
    check(!!lit, '/sandbox lights Customize\'s Sandbox in the command menu', lit);
    await f.press('#input', 'Enter');
    const picked = await until(() => f.evaluate((s) => !!document.querySelector(s) || null, BOX), 10000, 100);
    const box = await f.evaluate(() => document.querySelector('#input').value);
    check(!!picked && box === '', 'Enter on it opens the Sandbox dialog at once, and the box no longer holds /sandbox', { picked: !!picked, box });
    const first = await until(() => f.evaluate(readStatus, SEL), 15000, 300);
    if (!check(!!first && (await f.evaluate((s) => document.querySelectorAll(`${s} .cl-option`).length, CONTENT)) === 3,
      '/sandbox opens the Sandbox dialog with the program\'s three modes and its restrictions', first)) return;
    /* The modes' names, at weight 500 or more on lines with room between them, and the modes a little left of where the
       dialog's contents start, their marks where the dialog's words start. */
    const modes = await f.evaluate((s) => {
      const label = document.querySelector(`${s} .cl-option-label`), list = document.querySelector(`${s} .cl-options`);
      const cs = label ? getComputedStyle(label) : null;
      return label && list ? { weight: Number(cs.fontWeight), lh: parseFloat(cs.lineHeight) / parseFloat(cs.fontSize), size: parseFloat(cs.fontSize), off: list.getBoundingClientRect().left - document.querySelector(s).getBoundingClientRect().left - parseFloat(getComputedStyle(document.querySelector(s)).paddingLeft) } : null;
    }, CONTENT);
    check(!!modes && modes.weight >= 500 && modes.lh >= 1.15 && modes.lh <= 1.7 && modes.off <= 0.5 && -modes.off <= modes.size, 'the modes\' names are at weight 500 or more on lines with room between them, the modes a little left of where the dialog\'s words start', modes);

    /* The image of what scrolls: the picture, where the part starts in it and how wide and high it is there, and its
       pixels to a page pixel. In a zoomed-out window a picture of the part alone is taken from the part's place in page
       pixels read as screen pixels, which is somewhere else; there the part is cut out of the picture of the whole
       window, which has the window's screen pixels from its top left. */
    const pictureOf = async () => {
      const r = await f.evaluate((s) => { const q = document.querySelector(s).getBoundingClientRect(); return { w: q.width, h: q.height }; }, CONTENT);
      if (PX <= 1) {
        const img = pixels.decode(await f.locator(CONTENT).screenshot());
        return { img, x0: 0, y0: 0, w: img.width, h: img.height, scale: img.width / r.w, r };
      }
      const bb = await f.locator(CONTENT).boundingBox();
      const img = pixels.decode(await page.screenshot());
      return { img, x0: Math.round(bb.x / PX), y0: Math.round(bb.y / PX), w: Math.round(bb.width / PX), h: Math.round(bb.height / PX), scale: 1 / PX, r };
    };
    /* The ink in rows [from, to) of the image of what scrolls, at its left half (the words): how far its pixels are
       from the raised surface, summed. */
    const inkOf = async (from, to, raised) => {
      const { img, x0, y0: top, w, h, scale, r } = await pictureOf();
      const y0 = Math.max(0, Math.round((from < 0 ? r.h + from : from) * scale)), y1 = Math.min(h, Math.round((to <= 0 ? r.h + to : to) * scale));
      let sum = 0;
      for (let y = y0; y < y1; y++) for (let x = Math.round(12 * scale); x < Math.round(w / 2); x++) {
        const i = ((top + y) * img.width + x0 + x) * 4;
        sum += Math.abs(img.data[i] - raised[0]) + Math.abs(img.data[i + 1] - raised[1]) + Math.abs(img.data[i + 2] - raised[2]);
      }
      return Math.round(sum);
    };

    for (const [name, idOf, kind, formulas] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      const want = await f.evaluate(inks, formulas);
      const hc = kind === 'vscode-high-contrast';
      await f.evaluate((s) => { document.querySelector(s).scrollTop = 0; }, CONTENT);
      const x = await until(async () => { const v = await f.evaluate(readStatus, SEL); return v && v.content.scrollTop === 0 && v.before.opacity === '0' && same(v.box.bg, want.raised) ? v : null; }, 10000, 200)
        || await f.evaluate(readStatus, SEL);
      if (!check(!!x, `${name}: the Sandbox dialog is open`, x)) continue;
      const B = x.box, C = x.content;
      const size = await f.evaluate(sizes, SEL);
      check(!!size && B.x >= -tol(0.5) && B.right <= size.view + tol(0.5) && Math.abs(B.x - (size.view - B.right)) <= tol(1), `${name}: the box inside the view, in its middle`, { size, box: B });
      const rough = scrollRough(x, PX);
      check(rough.length === 0, `${name}: nothing of the dialog rough: even room in the box, which does not scroll itself; what scrolls inside its border with its scroll bar's lane kept, its words starting where the title's do and clear of that lane, some room under its last line; × in the box's room at its right; the parts at its top and foot held there taking no room`,
        { rough, box: B, content: C, words: x.words, close: x.close });
      check(same(C.bg, want.raised) && C.attach === 'local' && same(B.bg, want.raised), `${name}: what scrolls on the raised surface`, { content: C.bg, box: B.bg, want: want.raised });
      const A = x.after;
      if (!hc) check(A.stops.length === 2 && A.stops[0][3] === 0 && parseFloat(A.clear) >= 0 && parseFloat(A.clear) < parseFloat(A.height) && same(A.stops[1], want.raised),
        `${name}: the part at the foot a fade, clear at first and then the raised surface`, { after: A, want: want.raised });
      else check(A.image === 'none', `${name}: no fade at the foot`, A);
      const P = x.before;
      check(P.opacity === '0', `${name}: the part at the top hidden before it is scrolled`, P);
      if (!hc) check(P.stops.length === 2 && same(P.stops[0], want.raised) && P.stops[1][3] === 0 && P.edge === 0,
        `${name}: that fade from the raised surface to clear`, { before: P, want: want.raised });
      else check(P.image === 'none' && P.edge >= Math.min(1, PX) - 0.02 && P.edge <= 2 && P.edgeStyle === 'solid' && same(P.edgeColor, want.hairline), `${name}: in its place a thin hairline`, { before: P, want: want.hairline });

      if (name === 'dark') {
        await shot('claude-sandbox-scroll-01-foot', { features: ['claude-sandbox-scroll'], part: EDITOR,
          expect: 'The page dimmed under a dialog titled "Sandbox" near the top of the tab, a little wider than the Status dialog, with a close button at the right of the title, not scrolled: "Mode" and its three choices in full under the title, with no fade at the top, the second choice "Sandbox commands, with regular permissions" marked with a check, then "Overrides" with "Allow unsandboxed fallback" and its switch, and further down "Excluded commands". The dialog is cut off part way down: the last visible line is faint, faded into the dialog\'s background at the foot, with no hard edge and nothing drawn under the dialog\'s border. A thin scroll bar runs at the right inside the dialog, a few pixels from its edge, its thumb at the top of its lane with a little room above it; the switch and the choices end clear of it. No wide grey scroll bar with arrows, no second scroll bar outside the dialog.' });
      }

      /* A line 8px over the foot: the fade dims it (no fade in high contrast). */
      const foot = await f.evaluate(putLine, { sel: SEL, at: -8 });
      const shown = await inkOf(-16, 0, want.raised);
      await f.evaluate(hide, 'after');
      const bare = await inkOf(-16, 0, want.raised);
      await f.evaluate(hide, '');
      if (!hc) check(near(foot.middle, -8, 1) && bare > 0 && shown < bare * 0.85, `${name}: the fade at the foot dims the line under it`, { withFade: shown, without: bare, foot });
      else check(near(foot.middle, -8, 1) && bare > 0 && shown === bare, `${name}: nothing dims the line at the foot`, { withFade: shown, without: bare, foot });

      /* A line 8px under the top, once scrolled: the fade there dims it, or a hairline is drawn over it. */
      const under = await f.evaluate(putLine, { sel: SEL, at: 8 });
      const y = await until(async () => { const v = await f.evaluate(readStatus, SEL); return v && v.content.scrollTop > 1 && v.before.opacity === '1' ? v : null; }, 5000, 100)
        || await f.evaluate(readStatus, SEL);
      check(!!y && y.before.opacity === '1' && y.box.scrollTop === 0, `${name}: scrolled, the part at the top shows, and the box itself still has not scrolled`, y && { before: y.before, box: y.box.scrollTop, content: y.content.scrollTop });
      const top = await inkOf(0, 16, want.raised);
      await f.evaluate(hide, 'before');
      const topBare = await inkOf(0, 16, want.raised);
      await f.evaluate(hide, '');
      if (!hc) check(near(under.middle, 8, 1) && topBare > 0 && top < topBare * 0.85, `${name}: the fade at the top dims the line scrolled under it`, { withFade: top, without: topBare, under });
      else check(near(under.middle, 8, 1) && top > topBare, `${name}: the hairline is drawn over the line scrolled under it`, { withLine: top, without: topBare, under });
      if (name === 'dark') {
        await shot('claude-sandbox-scroll-02-top', { features: ['claude-sandbox-scroll'], part: EDITOR,
          expect: 'The same Sandbox dialog scrolled a little: the title "Sandbox" and the close button stay where they were, and the line just under them fades in from the dialog\'s background, so the choices seem to slide in under the title with no hard edge; the thin scroll bar\'s thumb has moved down a little. Nothing of the choices is drawn over the title.' });
      }
      if (hc) {
        await shot('claude-sandbox-scroll-04-high-contrast', { features: ['claude-sandbox-scroll'], part: EDITOR,
          expect: 'The Sandbox dialog in the high contrast theme, black with a light blue border, scrolled a little: a thin light blue line runs across the top of what is under the title, the words under it in white, with no grey fade at the top or the foot; the last visible line at the foot is cut off sharply by the border.' });
      }

      /* Scrolled to its end, the box shows some room under its last line. Its scrollTop then reaches its scrollHeight
         minus its height to within a pixel, or a pixel plus a screen pixel when the window is zoomed out, because it
         scrolls by whole screen pixels there. */
      const END = PX > 1 ? 1 + PX : 1;
      await f.evaluate((s) => { const e = document.querySelector(s); e.scrollTop = e.scrollHeight; }, CONTENT);
      const z = await until(async () => { const v = await f.evaluate(readStatus, SEL); return v && v.content.scrollTop >= v.content.max - END ? v : null; }, 5000, 100);
      const zWas = z || await f.evaluate(readStatus, SEL);
      check(!!z && endRough(z).length === 0, `${name}: scrolled to its end, the box shows some room under its last line, no more than two and a half lines`,
        zWas && { bottom: zWas.content.bottom, last: zWas.words.lastBottom, scrollTop: zWas.content.scrollTop, max: zWas.content.max });
      if (name === 'light') {
        /* The restrictions' paths and domains: each whole on its line where the line has room for it. */
        const lists = restrictionLists();
        const cut = await f.evaluate(restrictionsRough, { box: BOX, lists });
        check(!!cut && cut.rows === Object.keys(lists).length && !cut.words.length && !cut.broken.length,
          'the Restrictions rows hold the program\'s paths and domains written ", " apart, each whole on one line of its row where a line has room for it, not broken at a hyphen or a slash inside it',
          cut);
        await shot('claude-sandbox-scroll-03-light', { features: ['claude-sandbox-scroll'], part: EDITOR,
          expect: 'The Sandbox dialog in the light theme, white on a dimmed page, scrolled to its end: the section "Restrictions" with grey names ("Denied reads", "Allowed writes", "Allowed domains"…) beside long lists of made-up paths and domains written a comma apart, "Allowed Unix sockets" the last, some room under it before the dialog\'s rounded foot; at the top, under the title, the line scrolled past fades out into the white. The thin scroll bar\'s thumb is at the foot of its lane. Each path and domain whole on its line, a line ending after a comma. Not: a path or a domain split over two lines, as "/projects/stand-" over "in/workspace-2/build" or "mirror-" over "3.example.com".' });
      }
    }

    /* The keys, as the panel's dialog that scrolls inside takes them: on the box, on ×, and in the box for a pattern. */
    await theme('Default Dark Modern');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark') && !document.body.classList.contains('vscode-high-contrast'))) || null, 15000, 200);
    const keys = async (sel, on, key, want, what) => {
      const held = await f.evaluate(focusOn, { sel, on });
      await page.keyboard.press(key);
      const at = await until(async () => { const v = await f.evaluate(sizes, sel); return v && near(v.scrollTop, want(v), 1) ? v : null; }, 5000, 50)
        || await f.evaluate(sizes, sel);
      return check(held && !!at && near(at.scrollTop, want(at), 1), what, { held, at });
    };
    await keys(SEL, 'box', 'ArrowDown', () => 40, 'the focus on the box: ↓ scrolls what is in it 40px');
    await keys(SEL, 'box', 'PageDown', (v) => Math.min(v.max, v.shown * 0.875), 'Page Down scrolls 7/8 of what shows');
    await keys(SEL, 'box', 'End', (v) => v.max, 'End scrolls to its end');
    await f.evaluate((s) => { const c = document.querySelector(s.content); c.scrollTop = c.scrollHeight; document.querySelector(s.box).focus({ preventScroll: true }); }, SEL);
    await page.keyboard.press('Home');
    const home = await until(async () => { const v = await f.evaluate(sizes, SEL); return v && v.scrollTop === 0 ? v : null; }, 5000, 50);
    check(!!home, 'Home scrolls back to its top', home || await f.evaluate(sizes, SEL));
    await keys(SEL, 'close', 'ArrowDown', () => 40, 'the focus on ×: ↓ scrolls what is in it 40px too');
    /* In the box for a pattern ↓ is the box's: what is in the dialog stays where it was. */
    const inPattern = await f.evaluate(focusOn, { sel: SEL, on: 'pattern' });
    await page.keyboard.press('ArrowDown');
    await f.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const stayed = await f.evaluate(sizes, SEL);
    check(inPattern && !!stayed && stayed.scrollTop === 0, 'the focus in the box for a pattern: ↓ scrolls nothing', { inPattern, stayed });

    /* Status scrolls inside too, and takes the same keys. */
    await page.keyboard.press('Escape');
    await until(async () => !(await f.evaluate((s) => !!document.querySelector(s), BOX)) || null, 5000);
    await f.fill('#input', '/status');
    await f.press('#input', 'Enter');
    const status = await until(() => f.evaluate(readStatus, STATUS_SEL), 15000, 300);
    if (check(!!status && status.content.max > 0, '/status opens the Status dialog, more facts than it shows at once', status && status.content)) {
      await keys(STATUS_SEL, 'box', 'ArrowDown', () => 40, 'Status, the focus on the box: ↓ scrolls its facts 40px');
    }
    await page.keyboard.press('Escape');
    await until(async () => !(await f.evaluate(() => !!document.querySelector('.cl-cover'))) || null, 5000);
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run };
