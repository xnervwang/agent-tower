// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The foot of a command's whole output on a Claude Code page about 393 pixels wide, for test/vscode/chat/run.js on the
 * stand-in claude program (lib/t3-replies-common.js, helper/stand-in-turns/claude-out-fold.js), as the Claude Code
 * panel's new look has it (chat/media/claude-out-fold.js and .css): the turn runs a listing of twelve long lines, a
 * script of five and a failing script of twelve. In Dark Modern, Light Modern and Default High Contrast: a click on the
 * listing's "7 more lines" shows its twelve lines, and the same button, with the focus, says Show less with its arrow
 * pointing up and no tip, read out as Show less, where the count was, Open in editor at the right as before; both in the
 * page's quiet ink (Open in editor in the text colour in the high contrast theme, where Show less's words are
 * underlined and its arrow is not). Show more under the script's five lines does the same. Show less folds the listing
 * again, back to its count with the focus on it, the button where it was in the view; under the script, Show more is
 * back at once. In Dark Modern: Enter on the count and on Show less does the same from the keyboard; a held Enter or
 * Space does nothing more; the failing script's output folds and unfolds too. Sizes within half a pixel. The theme, the
 * layout and the tab are put back as they were.
 */
const common = require('./t3-replies-common');
const { OUT } = require('../helper/stand-in-turns/claude-out-fold');

/* The chat's page this wide, as in a window of common size with an editor beside the chat. */
const WIDTH = 393;
const THEMES = Object.freeze([['Default Dark Modern', 'vscode-dark', 'dark'], ['Default Light Modern', 'vscode-light', 'light'],
  ['Default High Contrast', 'vscode-high-contrast', 'high-contrast']]);
/* How far a measured size may be from the expected one. */
const SLACK = 0.5;
const call = (key) => OUT.calls.find((c) => c.key === key);
/* The arrow after Show less, as the page's style computes its content: the codicon arrow up, with no words. */
const UP = '"" / ""';

/* In the page: the box of command `cmd`, its lines, its foot, whether the foot's button has the focus, the colours the
   theme's variables resolve to, and the log's scroll. */
function readFoot(cmd) {
  const row = [...document.querySelectorAll('#log .tool.cc-shell')].find((r) => (r.querySelector('.tool-in pre') || {}).textContent === cmd);
  if (!row) return null;
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const R = (e) => { const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; };
  const pre = row.querySelector('.tool-out pre');
  const more = row.querySelector('.out-more');
  const open = row.querySelector('.out-open');
  const probe = (v) => { const s = document.createElement('span'); s.style.color = v; row.append(s); const x = getComputedStyle(s).color; s.remove(); return x; };
  const words = more && more.querySelector('.out-words');
  const log = document.getElementById('log');
  const c = more && getComputedStyle(more);
  return {
    text: pre ? pre.textContent : '', lines: pre ? [...pre.querySelectorAll('.out-line')].map((s) => s.className) : [],
    more: shown(more) ? { text: more.textContent, less: more.classList.contains('out-less'), title: more.getAttribute('title'), r: R(more), color: c.color,
      deco: c.textDecorationLine, after: getComputedStyle(more, '::after').content, afterColor: getComputedStyle(more, '::after').color,
      words: words ? { text: words.textContent, deco: getComputedStyle(words).textDecorationLine, offset: getComputedStyle(words).textUnderlineOffset } : null } : null,
    open: shown(open) ? { r: R(open), color: getComputedStyle(open).color } : null,
    pre: pre ? R(pre) : null, focus: !!more && document.activeElement === more,
    want: { quiet: probe('var(--at-ink-quiet)'), text: probe('var(--at-fg)') },
    log: { top: log.scrollTop, height: log.scrollHeight, client: log.clientHeight, box: R(log) },
  };
}

const near = (a, b, d = SLACK) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call: api, check, shot, until } = t;
  const themeWas = await api('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => api('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'out-fold');
  if (!c) return;
  try {
    /* The chat's group the share of the editor area that leaves its page WIDTH wide, an empty group beside it; each
       time it waits for the page to take its new width. */
    const layout = (left) => api('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
    const widthNow = () => c.f.evaluate(() => innerWidth).catch(() => 0);
    const area = await page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
    let share = area > 0 ? Math.min(0.8, Math.max(0.15, WIDTH / area)) : 0.3;
    for (let i = 0; i < 4; i++) {
      const was = await widthNow();
      await layout(share);
      const w = await until(async () => { const n = await widthNow(); return n && (n !== was || Math.abs(n - WIDTH) <= 1) ? n : null; }, 10000, 100) || await widthNow();
      if (!w || Math.abs(w - WIDTH) <= 1) break;
      share = Math.min(0.8, Math.max(0.15, share * WIDTH / w));
    }
    await c.again();

    const foot = (key) => c.f.evaluate(readFoot, call(key).command).catch(() => null);
    /* The box of `key` once `test` holds for it, or as it is after ten seconds. */
    const footWhen = async (key, test) => await until(async () => { const x = await foot(key); return x && test(x) ? x : null; }, 10000, 100) || await foot(key);
    /* Scrolls the log so that the top of the foot's button of `key` is `y` pixels down the log; the log's scroll after. */
    const placeFoot = (key, y) => c.f.evaluate(([cmd, y]) => {
      const row = [...document.querySelectorAll('#log .tool.cc-shell')].find((r) => (r.querySelector('.tool-in pre') || {}).textContent === cmd);
      const log = document.getElementById('log');
      log.scrollTop += row.querySelector('.out-more').getBoundingClientRect().top - log.getBoundingClientRect().top - y;
      return log.scrollTop;
    }, [call(key).command, y]);
    /* A pointer click on the foot's button of `key`, the pointer then moved off the log. */
    const tap = async (key) => {
      const p = await c.f.evaluate((cmd) => {
        const row = [...document.querySelectorAll('#log .tool.cc-shell')].find((r) => (r.querySelector('.tool-in pre') || {}).textContent === cmd);
        const b = row && row.querySelector('.out-more');
        if (!b || b.hidden) return null;
        const r = b.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }, call(key).command);
      if (!p) return false;
      const o = await (await c.f.frameElement()).boundingBox();
      await page.mouse.click(o.x + p.x, o.y + p.y);
      await page.mouse.move(2, 450);
      return true;
    };
    /* The foot of `key` as the accessibility tree has it, or null with a Playwright that cannot read it. */
    const spoken = async (key) => {
      const all = c.f.locator('#log .tool.cc-shell').filter({ has: c.f.locator('.tool-in pre', { hasText: call(key).command }) }).locator('.out-foot');
      return typeof all.ariaSnapshot === 'function' ? all.first().ariaSnapshot() : null;
    };
    const lessNow = (x) => !!x && !!x.more && x.more.less && x.more.text === 'Show less';
    const countNow = (x) => !!x && !!x.more && !x.more.less && /^\d+ more lines$/.test(x.more.text);

    // FO1. The turn's three commands, each with its box.
    await c.send('[turn:claude-out-fold] Run the three commands.');
    const ended = await c.ended(OUT.done);
    check(!!ended, 'the turn of three commands ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the boxes of three commands');
    const listingText = call('listing').output;

    for (const [name, cls, tag] of THEMES) {
      await theme(name);
      const hc = cls === 'vscode-high-contrast';
      /* The page in the theme once VS Code has given it the theme's class, the listing folded behind its count and the
         script's foot worked out: Show more under its five lines. */
      const folded = await until(async () => {
        const x = await foot('listing');
        const y = await foot('five');
        const cl = await c.f.evaluate(() => [...document.body.classList]).catch(() => []);
        return cl.includes(cls) && countNow(x) && y && y.more && y.more.text === 'Show more' ? x : null;
      }, 20000, 200) || await foot('listing');
      if (!check(countNow(folded) && folded.open, `${tag}: the listing is folded behind its count, Open in editor at its right`, folded)) continue;

      // FO2. A click on "7 more lines": the twelve lines, and the same button says Show less, with the focus.
      await placeFoot('listing', 200);
      check(await tap('listing'), `${tag}: the listing's count is there to click`);
      const shown = await footWhen('listing', (x) => lessNow(x) && x.lines.length === 12 && x.more.color === x.want.quiet);
      if (check(lessNow(shown), `${tag}: a click on "7 more lines" turns it into Show less`, shown && shown.more)) {
        check(shown.text === listingText && shown.lines.length === 12, `${tag}: the box shows the listing's twelve lines whole`, shown.lines.length);
        check(shown.more.title === null && shown.focus, `${tag}: Show less has no tip and keeps the focus`, { title: shown.more.title, focus: shown.focus });
        check(shown.more.after === UP, `${tag}: its arrow points up, with no words for a screen reader`, shown.more.after);
        check(near(shown.more.r.left, folded.more.r.left) && near(shown.more.r.top - shown.pre.bottom, folded.more.r.top - folded.pre.bottom),
          `${tag}: Show less is where the count was, under the box`, { less: shown.more.r, count: folded.more.r, pre: [shown.pre.bottom, folded.pre.bottom] });
        check(!!shown.open && near(shown.open.r.right, folded.open.r.right) && near(shown.open.r.top, shown.more.r.top),
          `${tag}: Open in editor stays at the right of the foot, on Show less's line`, { open: shown.open, was: folded.open });
        check(shown.more.color === shown.want.quiet && shown.more.afterColor === shown.want.quiet,
          `${tag}: Show less and its arrow in the page's quiet ink (${shown.want.quiet})`, { color: shown.more.color, arrow: shown.more.afterColor, want: shown.want.quiet });
        check(!!shown.open && shown.open.color === (hc ? shown.want.text : shown.want.quiet),
          `${tag}: Open in editor in the ${hc ? 'text colour' : 'quiet ink'} (${hc ? shown.want.text : shown.want.quiet})`, { open: shown.open && shown.open.color, want: shown.want });
        const w = shown.more.words || {};
        check(w.text === 'Show less' && shown.more.deco === 'none' && (hc ? w.deco === 'underline' && w.offset === '2px' : w.deco === 'none'),
          hc ? `${tag}: Show less's words are underlined, two pixels under them, the arrow not` : `${tag}: Show less's words are not underlined`, { words: w, button: shown.more.deco });
        const said = await spoken('listing');
        if (said !== null) check(/- button "Show less"\n/.test(`${said}\n`), `${tag}: a screen reader reads the button as Show less`, said);
      }

      // FO3. Show more under the script's five lines: every line whole, Show less and Open in editor.
      await placeFoot('five', 300);
      check(await tap('five'), `${tag}: the script's Show more is there to click`);
      const five = await footWhen('five', (x) => lessNow(x) && x.lines.every((l) => l === 'out-line out-wraps'));
      check(lessNow(five) && five.lines.length === 5 && five.lines.every((l) => l === 'out-line out-wraps') && !!five.open && five.focus
        && five.more.color === five.want.quiet && five.more.after === UP,
      `${tag}: Show more under the script shows its five lines whole, then Show less with the focus and Open in editor`, five);
      await page.mouse.move(2, 450);
      const look = { features: ['claude-out-fold'], part: common.EDITOR,
        expect: hc
          ? `A Claude Code conversation in Default High Contrast, black with white text, its page about ${WIDTH} pixels wide on the left. In view, the box of "sh five.sh": its five lines whole, the long ones wrapping, and under them "Show less" with a small arrow pointing up, the words underlined and the arrow not, a focus ring around it, and "Open in editor" underlined in white at the right. Not: "Show more" or a count under that box, an underline under the arrow, a line ending in "…".`
          : `A Claude Code conversation in ${name.replace(/^Default /, '')}, its page about ${WIDTH} pixels wide on the left, an empty group on the right. In view, the box of "sh five.sh": its five lines whole, the long ones wrapping, the rows after a line's first set in, and under them "Show less" in a quiet grey with a small arrow pointing up, and "Open in editor" underlined at the right. Not: "Show more" or a count under that box, a line ending in "…", the arrow pointing down.` };
      if (tag === 'dark') await shot('claude-out-fold-01-dark', look);
      else if (tag === 'light') await shot('claude-out-fold-02-light', look);
      else await shot('claude-out-fold-03-high-contrast', look);

      // FO4. Show less folds the listing again, back to its count with the focus, the button where it was in the view.
      const room = shown && shown.pre ? shown.pre.bottom - shown.pre.top : 0;
      await placeFoot('listing', Math.round((folded.log.client || 600) * 0.6));
      const before = await foot('listing');
      check(!!before && lessNow(before) && before.log.top > room + 20, `${tag}: the log is scrolled down past the listing's box, so that folding it moves nothing to the top`,
        before && { top: before.log.top, room });
      check(await tap('listing'), `${tag}: Show less is there to click`);
      const back = await footWhen('listing', (x) => countNow(x) && x.lines.length === 5);
      check(countNow(back) && back.lines.length === 5 && back.text !== listingText && !!back.open && back.focus,
        `${tag}: Show less folds the listing to its first five lines and its count, Open in editor beside it, the focus on the count`, back);
      check(!!before && !!back && near(back.more.r.top, before.more.r.top), `${tag}: the button stays where it was in the view, within half a pixel`,
        { before: before && before.more.r.top, after: back && back.more.r.top, scroll: [before && before.log.top, back && back.log.top] });
      check(!!back && back.more.title === 'Show the whole output' && back.more.after !== UP, `${tag}: the count is as it was, its tip and its arrow down`, back && back.more);

      // FO5. Show less under the script: Show more back at once, while a line of it is cut again.
      const at = await c.f.evaluate((cmd) => {
        const row = [...document.querySelectorAll('#log .tool.cc-shell')].find((r) => (r.querySelector('.tool-in pre') || {}).textContent === cmd);
        const b = row.querySelector('.out-more');
        b.click();
        const o = row.querySelector('.out-open');
        return { text: b.textContent, hidden: b.hidden, less: b.classList.contains('out-less'), open: !o.hidden, focus: document.activeElement === b };
      }, call('five').command);
      check(at.text === 'Show more' && !at.hidden && !at.less && at.open && at.focus,
        `${tag}: Show less under the script brings Show more back at once, Open in editor beside it, the focus on it`, at);

      if (cls === 'vscode-dark') {
        // FO6. The keyboard: Enter on the count, then on Show less, the focus on the button each time.
        const focusOn = (key) => c.f.evaluate((cmd) => {
          const row = [...document.querySelectorAll('#log .tool.cc-shell')].find((r) => (r.querySelector('.tool-in pre') || {}).textContent === cmd);
          const b = row.querySelector('.out-more');
          b.focus();
          return document.activeElement === b;
        }, call(key).command);
        await placeFoot('listing', 200);
        check(await focusOn('listing'), 'Dark: the focus on the listing\'s count');
        await page.keyboard.press('Enter');
        const keyed = await footWhen('listing', (x) => lessNow(x) && x.lines.length === 12);
        check(lessNow(keyed) && keyed.focus && keyed.more.r.bottom <= keyed.log.box.bottom + SLACK && keyed.more.r.top >= keyed.log.box.top - SLACK,
          'Dark: Enter on the count shows the whole listing, Show less in view with the focus', keyed && { more: keyed.more, log: keyed.log, focus: keyed.focus });
        await page.keyboard.press('Enter');
        const unkeyed = await footWhen('listing', (x) => countNow(x) && x.lines.length === 5);
        check(countNow(unkeyed) && unkeyed.focus, 'Dark: Enter on Show less folds it again, the focus on the count', unkeyed && { more: unkeyed.more, focus: unkeyed.focus });

        // FO7. A held key's repeat on the button is taken and does nothing.
        const held = await c.f.evaluate((cmd) => {
          const row = [...document.querySelectorAll('#log .tool.cc-shell')].find((r) => (r.querySelector('.tool-in pre') || {}).textContent === cmd);
          const b = row.querySelector('.out-more');
          b.focus();
          const was = b.textContent;
          const taken = ['Enter', ' '].map((key) => { const ev = new KeyboardEvent('keydown', { key, code: key === ' ' ? 'Space' : key, repeat: true, bubbles: true, cancelable: true }); b.dispatchEvent(ev); return ev.defaultPrevented; });
          return { taken, was, now: b.textContent };
        }, call('listing').command);
        check(held.taken.every(Boolean) && held.now === held.was, 'Dark: a held Enter or Space on the count is taken and does nothing', held);

        // FO8. The failing script's output folds behind its count and unfolds with it too.
        await placeFoot('failed', 200);
        const failedFolded = await foot('failed');
        check(countNow(failedFolded), 'Dark: the failing script\'s output is folded behind its count', failedFolded && failedFolded.more);
        check(await tap('failed'), 'Dark: the failing script\'s count is there to click');
        const failedShown = await footWhen('failed', lessNow);
        check(lessNow(failedShown) && /step 12 failed/.test(failedShown.text) && !!failedShown.open && failedShown.focus,
          'Dark: a click on it shows its twelve lines, Show less and Open in editor under them', failedShown);
        check(await tap('failed'), 'Dark: Show less is there to click under them');
        const failedBack = await footWhen('failed', countNow);
        check(countNow(failedBack) && !!failedFolded && failedBack.text === failedFolded.text && failedBack.more.text === failedFolded.more.text,
          'Dark: Show less folds them back to the same lines and count', failedBack);
      }
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await api('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readFoot };
