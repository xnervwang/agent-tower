// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The menu of places once the keys move its focus, as the Claude Code panel's new look draws it, measured in the window
 * (getComputedStyle) for test/vscode/chat/run.js on the stand-in claude program (the turn of
 * helper/stand-in-turns/claude-styleset.js), in Default High Contrast, Default High Contrast Light, Dark Modern and
 * Light Modern. Every colour is compared with the colour the panel's own formula gives from the theme's colours
 * (claude-hc-hover.js EXPECT), a channel off by one at most; every length within half a pixel.
 *
 *   opened with a click   not marked; the row with the focus on the faint fill inside its 1px ring, no line round it
 *   Down                  marked "keys"; the next row has the focus, on the fill, framed by a solid line of the accent
 *                         2px inside its edge, 1px wide (2px in a high contrast theme), without the ring; no other row
 *                         filled, ringed or framed
 *   the pointer on a row  marked "pointer"; that row on the fill, the row with the focus without it but still framed
 *   the pointer leaves    marked "keys" again, the row with the focus on the fill and framed
 *   opened from the keys  marked "keys" as it opens, the checked row with the focus framed so, on the fill
 *
 * The theme and the channel setting are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { STYLE } = require('../helper/stand-in-turns/claude-styleset');
const { inks } = require('./claude-styleset');
const { readMenu, EXPECT } = require('./claude-hc-hover');
const SP = require('./screen-px');

const MESSAGE = '[turn:claude-styleset] Write the plan, revise it, make the folder, read the problems and ask.';
/* [name, theme, the class the page's body has in it]. */
const THEMES = Object.freeze([['hc', 'Default High Contrast', 'vscode-high-contrast'], ['hcl', 'Default High Contrast Light', 'vscode-high-contrast-light'],
  ['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);
const HIGH = new Set(['hc', 'hcl']);
const ARROW = '.permission:not(.settled) .perm-actions .perm-more';

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
const clear = (c) => !!c && c[3] === 0;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* Whether row `r` is framed as the panel frames the row the keys put the focus on, in theme `name` of colours `want`. */
const framed = (r, name, want) => !!r && r.outline.style === 'solid' && near(r.outline.width, HIGH.has(name) ? 2 : 1) && near(r.outline.offset, -2) && same(r.outline.color, want.ring) && !r.ring;
/* Whether row `r` is neither filled, ringed nor framed. */
const bare = (r) => !!r && clear(r.bg) && !r.ring && r.outline.style === 'none';

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-place-keys.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in keys', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-styleset]'))), 'the message goes to the stand-in program', sentIn(log));

    /* Puts theme [name, id, class] on and waits for the page to follow; the colours of its formulas. */
    const inTheme = async ([name, idOf, kind]) => {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x) && (x !== 'vscode-high-contrast' || !document.body.classList.contains('vscode-high-contrast-light')), kind)) || null, 15000, 200);
      return until(async () => {
        const w = await f.evaluate(inks, EXPECT[name]);
        return Object.values(w).every((v) => v !== null) ? w : null;
      }, 5000, 200);
    };
    const titled = (words) => until(async () => {
      const x = await f.evaluate(() => { const card = document.querySelector('.permission:not(.settled)'); return card && card.getClientRects().length ? (card.querySelector('.perm-title') || {}).textContent || '' : null; });
      return x && x.includes(words) ? x : null;
    }, 30000, 300);
    const answerFirst = async () => {
      await f.locator('.permission:not(.settled) .perm-actions > button[data-decision]').first().click();
      await until(async () => !(await f.evaluate(() => !!document.querySelector('.permission:not(.settled)'))) || null, 15000, 200);
    };
    /* The menu read until `ok` holds of it, or the last read. */
    const menuWhen = async (ok) => (await until(async () => { const m = await f.evaluate(readMenu); return m && ok(m) ? m : null; }, 5000, 100)) || f.evaluate(readMenu);
    const closed = () => until(async () => !(await f.evaluate(readMenu)) || null, 5000, 100);
    const rows = f.locator('.cc-place-menu .cc-place-item');

    // PK1. The Write and Edit cards, answered.
    if (check(!!(await titled(path.basename(STYLE.write))), `the turn asks to write ${STYLE.write}`)) await answerFirst();
    if (check(!!(await titled(path.basename(STYLE.edit))), `the turn asks to edit ${STYLE.edit}`)) await answerFirst();

    // PK2. The command card's menu of places, its focus moved by the keys.
    if (check(!!(await titled('bash command')), 'the turn asks to run a bash command')) {
      for (const th of THEMES) {
        const [name, label] = th;
        const want = await inTheme(th);
        /* A click in the message box and one on the arrow: the focus a click puts in the menu. */
        await f.locator('textarea#input').click();
        await f.locator(ARROW).first().click();
        const open = await menuWhen((m) => m.rows.some((r) => r.focus));
        check(!!open && open.roving === null && open.rows[1].focus && open.rows[1].checked && same(open.rows[1].bg, want.marked) && same(open.rows[1].ring, want.ring)
          && open.rows[1].outline.style === 'none', `the menu of places in ${label}, opened with a click: not marked, the checked row with the focus filled inside its 1px ring, no line round it`, { open, want });
        await page.keyboard.press('ArrowDown');
        const keyed = await menuWhen((m) => m.rows[2].focus && m.roving === 'keys');
        check(keyed.roving === 'keys' && keyed.rows[2].focus && same(keyed.rows[2].bg, want.marked) && framed(keyed.rows[2], name, want) && [0, 1, 3].every((i) => bare(keyed.rows[i])),
          `the menu of places in ${label}, Down: marked "keys", "This project (shared)" with the focus on the fill, framed by a solid ${HIGH.has(name) ? 2 : 1}px line of the accent 2px inside its edge without its ring, no other row filled, ringed or framed`, { keyed, want });
        if (name === 'hc') {
          await shot('claude-place-keys-01-high-contrast', { features: ['claude-place-keys'],
            expect: 'The command card in Default High Contrast with the menu of places open over it: "This session", "This project (just you)" with a tick, "This project (shared)", "All projects". "This project (shared)" is inside a solid orange line 2px thick, a little inside its edge, on a faint light fill. The ticked row has no fill and no ring. No row has a dashed line.' });
        }
        if (name === 'dark') {
          await shot('claude-place-keys-02-dark', { features: ['claude-place-keys'],
            expect: 'The same menu of places in Dark Modern (grey ground): "This project (shared)" on a faint grey fill inside a thin solid blue line 1px thick, a little inside its edge. The ticked "This project (just you)" has no fill and no ring. No other row is filled or framed.' });
        }
        await rows.nth(0).hover();
        const over = await menuWhen((m) => m.roving === 'pointer' && m.rows[0].hover);
        check(over.roving === 'pointer' && same(over.rows[0].bg, want.marked) && clear(over.rows[2].bg) && framed(over.rows[2], name, want) && over.rows[2].focus,
          `the menu of places in ${label}, the pointer on "This session": marked "pointer", that row on the fill, "This project (shared)" keeping the focus and its line but not the fill`, { over, want });
        await f.locator('.cc-place-cover').hover({ position: { x: 20, y: 20 } });
        const left = await menuWhen((m) => m.rows.every((r) => !r.hover) && m.roving !== 'pointer');
        check(left.roving === 'keys' && same(left.rows[2].bg, want.marked) && framed(left.rows[2], name, want) && [0, 1, 3].every((i) => bare(left.rows[i])),
          `the menu of places in ${label}, the pointer away from the menu: marked "keys" again, "This project (shared)" on the fill and framed`, { left, want });
        await f.locator('.cc-place-cover').click({ position: { x: 3, y: 3 } });
        await closed();
      }
      /* Opened while the last thing done was a key: Tab closes the menu, and the arrow opens it again from a script. */
      const th = THEMES[0];
      const want = await inTheme(th);
      await f.locator(ARROW).first().click();
      await menuWhen((m) => m.rows.some((r) => r.focus));
      await page.keyboard.press('ArrowDown');
      await menuWhen((m) => m.roving === 'keys');
      await page.keyboard.press('Tab');
      await closed();
      await f.evaluate((sel) => { const a = document.querySelector(sel); if (a) a.click(); }, ARROW);
      const again = await menuWhen((m) => m.rows.some((r) => r.focus));
      check(!!again && again.roving === 'keys' && again.rows[1].focus && same(again.rows[1].bg, want.marked) && framed(again.rows[1], th[0], want),
        'the menu of places in Default High Contrast, opened while the keys were last used: marked "keys" as it opens, the checked row with the focus on the fill inside the 2px line without its ring', again);
      await f.locator('.cc-place-cover').click({ position: { x: 3, y: 3 } });
      await closed();
      await answerFirst();
    }

    // PK3. The MCP tool's card, answered; the question card answered.
    if (check(!!(await titled('Allow MCP tool')), 'the turn asks to call getDiagnostics')) await answerFirst();
    const ask = await until(() => f.evaluate(() => { const card = document.querySelector('.question.cc-ask.docked:not(.settled)'); return card && card.getClientRects().length ? (card.querySelector('.q-field:not([hidden]) legend') || {}).textContent || '' : null; }), 30000, 300);
    if (check(ask !== null, 'the turn asks two questions', ask)) {
      const answers = f.locator('.question.cc-ask:not(.settled) .q-field:not([hidden]) .q-option');
      await answers.first().click();
      await until(async () => (await f.evaluate(() => (document.querySelector('.question.cc-ask.docked:not(.settled) .q-field:not([hidden]) legend') || {}).textContent || '')) !== ask || null, 5000, 100);
      await answers.nth(1).click();
      await f.locator('.question.cc-ask:not(.settled) .perm-actions button.q-submit').first().click().catch(() => {});
    }
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the turn ends once the questions are answered', await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run };
