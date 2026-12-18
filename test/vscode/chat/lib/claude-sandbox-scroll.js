// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's Sandbox dialog scrolling inside as the Claude Code panel's new look draws it, as the Status dialog does
 * (lib/claude-status-scroll.js), measured in the window (getComputedStyle, the parts' boxes and the pixels of the part
 * that scrolls) for test/vscode/chat/run.js, on the stand-in claude program of a channel whose profile
 * (helper/stand-in-profiles/claude-sandbox-scroll.js) gives more restrictions than the dialog shows at once, in Dark
 * Modern, Light Modern and Default High Contrast. Colours are compared with the colours the theme's own variables give,
 * worked out in the page apart from the page's CSS, a channel off by one at most; lengths within half a pixel.
 *
 *   the box        600px wide, or the view less 32px; 16px on each side, not scrolling; × 8px from its right edge
 *                  inside its border
 *   what scrolls   13px into the box's right padding and 16px into its foot: its edge 4px inside the box's right edge
 *                  and on its border at the foot; 5px and its scroll bar's 8px lane at its right (8px more where the
 *                  bar takes no room), so that its words end 17px from the box's right edge with the bar shown; 16px
 *                  under its last line; on the raised surface
 *   the fades      at its foot 16px high, clear for 3px and then to the raised surface, over the lines still under
 *                  it; at its top from the raised surface to clear, shown once it is scrolled and not before; in high
 *                  contrast none at the foot and a hairline at the top once it is scrolled
 *   the opening    Enter on Sandbox in the command menu opens the dialog at once, leaving the message box as it was
 *                  before the slash was typed
 *   the keys       with the focus on the box or on ×, ↓ scrolls what is in it 40px, Page Down 7/8 of what shows, Home
 *                  and End to either end, as the panel's dialog does; with the focus in its box for a pattern, ↓
 *                  scrolls nothing; the same keys scroll the Status dialog
 *
 * The theme and the channel setting are put back as they were.
 */
const path = require('path');
const pixels = require('../../lib/pixels');
const { kit, litRow } = require('./t1-menu');
const { inks, EXPECT } = require('./claude-styleset');
const { readStatus } = require('./claude-status-scroll');
const SP = require('./screen-px');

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
    /* The modes' names, set as in the panel's new look: at weight 500, line height 1.35, and the modes start 8px left
       of where the dialog's contents start, their marks where the dialog's words start. */
    const modes = await f.evaluate((s) => {
      const label = document.querySelector(`${s} .cl-option-label`), list = document.querySelector(`${s} .cl-options`);
      const cs = label ? getComputedStyle(label) : null;
      return label && list ? { weight: Number(cs.fontWeight), lh: parseFloat(cs.lineHeight) / parseFloat(cs.fontSize), off: list.getBoundingClientRect().left - document.querySelector(s).getBoundingClientRect().left - parseFloat(getComputedStyle(document.querySelector(s)).paddingLeft) } : null;
    }, CONTENT);
    check(!!modes && modes.weight === 500 && Math.abs(modes.lh - 1.35) <= 0.01 && near(modes.off, -8), 'the modes\' names are at weight 500 with a line height of 1.35, the modes 8px left of where the dialog\'s words start', modes);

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
      check(!!size && near(size.width, Math.min(600, size.view - 32)), `${name}: the box 600px wide, or the view less 32px`, size);
      check(B.pad.every((v) => near(v, 16)) && B.overflow === 'hidden',
        `${name}: the box keeps 16px on each side and does not scroll itself`, { pad: B.pad, overflow: B.overflow });
      check(C.max > 0 && C.gutter === 'stable' && near(C.lane, 8),
        `${name}: what is in it scrolls, with its scroll bar's 8px lane kept`, { max: C.max, gutter: C.gutter, lane: C.lane });
      check(near(B.right - C.right, B.edge + 3) && near(B.bottom - C.bottom, B.edge) && near(C.x - B.x, B.edge + 16 - 8),
        `${name}: it reaches 13px into the box's right padding and 16px into its foot, its edge 4px inside the box's right edge and on its border at the foot`,
        { box: B, content: { x: C.x, right: C.right, bottom: C.bottom } });
      const room = Math.max(0, 8 - x.sb);
      check(near(C.pad[1], 5 + room) && near(C.pad[2], 16) && near(C.pad[3], 8) && near(C.pad[0], 0),
        `${name}: 5px at its right (${room}px more as the page's scroll bar is ${x.sb}px wide), 16px under its last line, 8px at its left`, { pad: C.pad, sb: x.sb });
      check(B.right - x.words.right >= B.edge + 16 - 13 + C.lane + C.pad[1] - 0.5,
        `${name}: its words end at least 17px from the box's right edge, clear of the scroll bar's lane`, { boxRight: B.right, words: x.words.right });
      check(!!x.close && near(B.right - x.close.right, B.edge + 8), `${name}: × 8px from the box's right edge inside its border, as in the other dialogs`, { close: x.close, right: B.right });
      check(same(C.bg, want.raised) && C.attach === 'local' && same(B.bg, want.raised), `${name}: what scrolls on the raised surface`, { content: C.bg, box: B.bg, want: want.raised });
      const A = x.after;
      /* Its height exactly 16px, or within one screen pixel of it where the window is zoomed out. */
      check(A.content === '""' && A.position === 'sticky' && near(parseFloat(A.height), 16, 0) && A.bottom === '-16px' && A.marginBottom === '-16px',
        `${name}: a part 16px high held at the foot of what scrolls`, A);
      if (!hc) check(A.stops.length === 2 && A.stops[0][3] === 0 && A.clear === '3px' && same(A.stops[1], want.raised),
        `${name}: that fade clear for 3px and then to the raised surface`, { after: A, want: want.raised });
      else check(A.image === 'none', `${name}: no fade at the foot`, A);
      const P = x.before;
      check(P.content === '""' && P.position === 'sticky' && P.top === '0px' && near(parseFloat(P.height), 16, 0) && P.marginBottom === '-16px' && P.opacity === '0',
        `${name}: a part 16px high held at the top, hidden before it is scrolled`, P);
      if (!hc) check(P.stops.length === 2 && same(P.stops[0], want.raised) && P.stops[1][3] === 0 && P.edge === 0,
        `${name}: that fade from the raised surface to clear`, { before: P, want: want.raised });
      else check(P.image === 'none' && SP.isEdge(P.edge, 1, PX) && P.edgeStyle === 'solid' && same(P.edgeColor, want.hairline), `${name}: in its place a hairline 1px high`, { before: P, want: want.hairline });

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

      /* Scrolled to its end, the box shows 16px under its last line. Its scrollTop then reaches its scrollHeight
         minus its height to within a pixel, or a pixel plus a screen pixel when the window is zoomed out, because it
         scrolls by whole screen pixels there. */
      const END = PX > 1 ? 1 + PX : 1;
      await f.evaluate((s) => { const e = document.querySelector(s); e.scrollTop = e.scrollHeight; }, CONTENT);
      const z = await until(async () => { const v = await f.evaluate(readStatus, SEL); return v && v.content.scrollTop >= v.content.max - END ? v : null; }, 5000, 100);
      const zWas = z || await f.evaluate(readStatus, SEL);
      check(!!z && near(z.content.bottom - z.words.lastBottom, 16), `${name}: scrolled to its end, the box shows 16px under its last line`,
        zWas && { bottom: zWas.content.bottom, last: zWas.words.lastBottom, scrollTop: zWas.content.scrollTop, max: zWas.content.max });
      if (name === 'light') {
        await shot('claude-sandbox-scroll-03-light', { features: ['claude-sandbox-scroll'], part: EDITOR,
          expect: 'The Sandbox dialog in the light theme, white on a dimmed page, scrolled to its end: the section "Restrictions" with grey names ("Denied reads", "Allowed writes", "Allowed domains"…) beside long lists of made-up paths and domains, "Allowed Unix sockets" the last, some room under it before the dialog\'s rounded foot; at the top, under the title, the line scrolled past fades out into the white. The thin scroll bar\'s thumb is at the foot of its lane.' });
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
