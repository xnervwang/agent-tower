// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page's keyboard focus ring and hover fill on a Claude Code and an OpenCode page, as the Claude Code panel's new
 * look draws them from its tokens (--app-focus-ring, --app-focus-outline, --app-fill-hover), for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-focus-ring.js), in Dark Modern,
 * Light Modern, Default High Contrast, Default High Contrast Light and Dark 2026, whose focus colour lets 30% through.
 * Each colour is compared with what the panel's formula gives from the theme's colours, worked out in the page apart
 * from the page's CSS, a channel off by one at most; each length within half a pixel.
 *
 *   the ring        the theme's focus colour at a lightness between .64 and .8 (.4 and .56 in a light theme), with
 *                   nothing let through whatever that colour's own alpha; the focus colour itself in a high contrast
 *                   theme; 1px wide, 2px in a high contrast theme
 *   a button        a request card's fold button: the ring 1px outside it; the / button under the message box,
 *                   as the panel rings its footer's buttons: 2px inside it
 *   the answers     a request card's answer with the keys on it ringed 1px inside it, where the lit answer's own ring
 *                   is (2px outside it in a high contrast theme)
 *   a link          a link in a reply ringed 1px inside it, its corners 4px, and underlined while it has the focus
 *   the mode button the ring round the whole button, 2px inside it; Enter opens its menu with the keys and the ring
 *                   left on it, Up moves them to the row before the mode in use, and Escape from there gives them back
 *                   to the button, its ring kept; opened with the pointer the button keeps the focus with no ring, and
 *                   Down moves it to the row after the mode in use
 *   a menu's row    the mode menu's row the arrow keys moved to: the ring 2px inside it, on the menu's fill (the text
 *                   colour 8% over nothing, 6% in a light theme, the list's hover fill in a high contrast theme); a row
 *                   under the pointer on that fill too
 *   under the pointer  a request card's last answer and a question's answer on the hover fill: the text colour 14%
 *                   over nothing (11% in a light theme), nothing in Default High Contrast, the list's hover fill in
 *                   Default High Contrast Light; the answer framed 1px inside in the focus colour in a high contrast
 *                   theme; a quiet button on the theme's hover colour for one, nothing in a high contrast theme
 *   an OpenCode page   its / button ringed as on a Claude Code page
 *
 * The theme and the channel setting are put back as they were.
 */
const common = require('./t3-replies-common');
const { inks, EXPECT } = require('./claude-styleset');
const { RING } = require('../helper/stand-in-turns/claude-focus-ring');
const SP = require('./screen-px');

const THEMES = Object.freeze([['Default Dark Modern', 'dark'], ['Default Light Modern', 'light'], ['Default High Contrast', 'high-contrast'],
  ['Default High Contrast Light', 'high-contrast-light'], ['Dark 2026', 'dark']]);
/* The panel's colours, from the theme's: the focus ring, the hover fill and a menu's fill. */
const FORMULAS = Object.freeze({
  dark: { P: EXPECT.dark.P, ring: 'oklab(from var(--vscode-focusBorder) clamp(.64, l, .8) a b / 1)', hover: 'color-mix(in srgb, $P 14%, transparent)', menu: 'color-mix(in srgb, $P 8%, transparent)',
    quiet: 'var(--vscode-button-secondaryHoverBackground)' },
  light: { P: EXPECT.light.P, ring: 'oklab(from var(--vscode-focusBorder) clamp(.4, l, .56) a b / 1)', hover: 'color-mix(in srgb, $P 11%, transparent)', menu: 'color-mix(in srgb, $P 6%, transparent)',
    quiet: 'var(--vscode-button-secondaryHoverBackground)' },
  'high-contrast': { P: 'var(--vscode-foreground)', ring: 'var(--vscode-focusBorder)', hover: 'transparent', menu: 'var(--vscode-list-hoverBackground)', quiet: 'transparent' },
  'high-contrast-light': { P: 'var(--vscode-foreground)', ring: 'var(--vscode-focusBorder)', hover: 'var(--vscode-list-hoverBackground)', menu: 'var(--vscode-list-hoverBackground)', quiet: 'transparent' },
});
const CARD = '.permission:not(.settled)';
const ASK = '.question.cc-ask:not(.settled)';

/* In the page: the theme's kind, and the part `what` names with the keyboard's focus on it (`focus`) or as it is: its
   ring (outline), corners and fill, or null when it is not shown. */
function readPart({ what, focus, link }) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const shown = (e) => !!e && e.getClientRects().length > 0 && !e.disabled;
  const find = {
    fold: () => document.querySelector('.permission:not(.settled) .perm-fold'),
    lit: () => document.querySelector('.permission:not(.settled) .perm-actions > button[data-decision]'),
    other: () => document.querySelectorAll('.permission:not(.settled) .perm-actions > button[data-decision]')[1],
    last: () => [...document.querySelectorAll('.permission:not(.settled) .perm-actions > button[data-decision]')].pop(),
    link: () => [...document.querySelectorAll('#log a')].find((a) => a.textContent.trim() === link),
    slash: () => document.getElementById('slashBtn'),
    mode: () => document.getElementById('mode'),
    row: () => document.activeElement && document.activeElement.closest('.mode-menu .mode-row'),
    otherRow: () => [...document.querySelectorAll('.mode-menu:not([hidden]) .mode-row:not(.off)')].find((r) => r !== document.activeElement),
    option: () => [...document.querySelectorAll('.question.cc-ask:not(.settled) .q-field:not([hidden]) .q-option')][1],
    optionInput: () => [...document.querySelectorAll('.question.cc-ask:not(.settled) .q-field:not([hidden]) .q-option > input:not(.q-other)')][0],
    quiet: () => document.getElementById('ringQuietProbe'),
  };
  const cls = document.body.classList;
  const theme = cls.contains('vscode-high-contrast-light') ? 'high-contrast-light' : cls.contains('vscode-high-contrast') ? 'high-contrast' : cls.contains('vscode-light') ? 'light' : 'dark';
  const e = find[what]();
  if (!shown(e)) return { theme, part: null };
  if (focus) e.focus({ preventScroll: true });
  /* A question's answer draws its ring on the answer round the round button that has the focus, the mode button on
     the whole button round its select. */
  const drawn = what === 'optionInput' ? e.closest('.q-option') : what === 'mode' ? e.closest('.mode-pick') : e;
  const s = getComputedStyle(drawn);
  return { theme, part: { tag: e.tagName, focused: document.activeElement === e, visible: e.matches(':focus-visible'), hover: drawn.matches(':hover'),
    style: s.outlineStyle, width: parseFloat(s.outlineWidth), offset: parseFloat(s.outlineOffset), color: rgba(s.outlineColor),
    radius: s.borderTopLeftRadius, bg: rgba(s.backgroundColor), line: s.textDecorationLine,
    frame: /inset/.test(s.boxShadow) ? rgba((s.boxShadow.match(/^(rgba?|oklab|oklch|color)\([^)]*\)/) || [''])[0]) : null } };
}

const same = (a, b) => !!a && !!b && ((a[3] === 0 && b[3] === 0) || (a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01));
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'focus-ring');
  if (!c) return;
  let oid = '';
  try {
    await c.send('[turn:claude-focus-ring]');
    const asked = await until(() => c.f.evaluate((s) => !!document.querySelector(s), `${CARD} .perm-actions > button.primary[data-decision]`), 30000, 300);
    if (!check(!!asked, 'the turn asks to run a command, and its request card shows its answers', await c.state())) return;

    /* The pointer onto the log's empty corner, until nothing in the page is under it. */
    const away = async (fr = c.f) => {
      await fr.locator('#log').hover({ position: { x: 4, y: 4 } }).catch(() => {});
      await until(() => fr.evaluate(() => !document.querySelector('.perm-actions > button:hover, .q-option:hover, .mode-row:hover')), 5000, 100);
    };
    /* The keyboard used in the message box first, so that the focus moved from there shows its ring as after a key. */
    const keyed = async (fr, what) => {
      await fr.press('#input', 'Shift');
      return (await fr.evaluate(readPart, { what, focus: true, link: RING.link })).part;
    };
    const inTheme = async (name, tag, fr = c.f) => {
      await theme(name);
      const got = await until(async () => { const x = await fr.evaluate(readPart, { what: 'slash', focus: false }); return x.theme === tag ? x : null; }, 20000, 200);
      check(!!got, `${name}: the page is in the theme`, got);
      await sleep(300);
      return fr.evaluate(inks, FORMULAS[tag]);
    };
    /* Part `p` ringed as the panel rings it, `out` px outside it (inside when below 0), in theme `tag`. */
    const ringed = (p, want, tag, out) => {
      const wide = tag.startsWith('high-contrast') ? 2 : 1;
      return !!p && p.focused && p.visible && p.style === 'solid' && near(p.width, wide) && near(p.offset, out) && same(p.color, want.ring);
    };

    for (const [name, tag] of THEMES) {
      const want = await inTheme(name, tag);
      const wide = tag.startsWith('high-contrast') ? 2 : 1;
      const ring = `a ring of ${tag.startsWith('high-contrast') ? 'the focus colour' : "the theme's accent with nothing let through"}, ${wide}px wide`;
      for (let [what, out, words] of [['fold', [1, -2], "the request card's fold button"], ['slash', -2, 'the / button under the message box'],
        ['lit', 0, "the request card's first answer"], ['other', 0, "the request card's second answer"], ['link', -1, 'the link in the reply']]) {
        /* An answer with the keys on it: 1px inside it, 1px outside it in a high contrast theme. */
        if (!out) out = tag.startsWith('high-contrast') ? 1 : -1;
        const p = await keyed(c.f, what);
        /* The fold button's ring 1px outside it, or 2px inside it as claude-card-states.css draws the card's controls': either
           is whole and clear of the card, so the button takes either. */
        const outs = Array.isArray(out) ? out : [out];
        const at = (o) => `${Math.abs(o)}px ${o < 0 ? 'inside' : 'outside'}`;
        check(outs.some((o) => ringed(p, want, tag, o)), `${name}: with the keys on it, ${words} has ${ring}, ${outs.map(at).join(' or ')} it`, { part: p, want: want.ring });
        if (what === 'link') check(!!p && p.radius === '4px', `${name}: the link's ring has corners of 4px`, p && p.radius);
        if (what === 'link') check(!!p && /underline/.test(p.line), `${name}: the link with the keys on it is underlined`, p && p.line);
      }
      if (name === 'Dark 2026') await shot('claude-focus-ring-04-link-dark-2026', { features: ['claude-focus-ring'], part: common.EDITOR,
        expect: 'A Claude Code chat tab in Dark 2026 (a dark grey ground): in the reply "See the notes before the command runs." the link "notes" has the keyboard\'s ring, a thin solid blue line just inside the edge of the word and its arrow with slightly rounded corners, the word underlined, as bright as the blue of the link itself, not a dim or see-through one; under it the request card "Allow this bash command?".' });
      /* The keys on the mode button: the ring round the whole button, 2px inside it; Enter opens the mode menu with the
         keys left there, and Up moves them to the row before the mode in use. */
      const pick = await keyed(c.f, 'mode');
      check(ringed(pick, want, tag, -2), `${name}: with the keys on it, the mode button has ${ring}, 2px inside the whole button`, { part: pick, want: want.ring });
      await c.f.press('#mode', 'Enter');
      await until(() => c.f.evaluate(() => !!document.querySelector('.mode-menu:not([hidden]) .mode-row')), 5000, 100);
      const kept = (await c.f.evaluate(readPart, { what: 'mode', focus: false })).part;
      check(ringed(kept, want, tag, -2), `${name}: Enter opens the mode menu with the keys left on the mode button, its ring kept`, { part: kept, want: want.ring });
      await page.keyboard.press('ArrowUp');
      const before = await until(() => c.f.evaluate(() => { const rows = [...document.querySelectorAll('.mode-menu:not([hidden]) .mode-row')]; const a = rows.indexOf(document.activeElement); const u = rows.findIndex((r) => r.classList.contains('current')); return a >= 0 ? { a, u, n: rows.length } : null; }), 5000, 100);
      check(!!before && before.a === (before.u <= 0 ? before.n : before.u) - 1, `${name}: Up from the mode button moves the keys to the row before the mode in use`, before);
      await page.keyboard.press('Escape');
      await until(() => c.f.evaluate(() => !document.querySelector('.mode-menu:not([hidden])')), 5000, 100);
      /* Opened with the keys, Escape from a row gives them back to the mode button, as the panel's does. */
      const back = (await c.f.evaluate(readPart, { what: 'mode', focus: false })).part;
      check(ringed(back, want, tag, -2), `${name}: Escape from the row the keys moved to shuts the menu they opened and gives them back to the mode button, its ring kept`,
        { part: back, active: await c.f.evaluate(() => document.activeElement && (document.activeElement.id || document.activeElement.className)), want: want.ring });
      /* The menu opened with the pointer leaves the keys on the button; Down moves them to the row after the mode in use,
         then the pointer on another row. The click comes from the message box, as when the keys are not on the button. */
      await c.f.focus('#input');
      await c.f.locator('.send-group .mode-pick').first().click();
      await until(() => c.f.evaluate(() => !!document.querySelector('.mode-menu:not([hidden]) .mode-row')), 5000, 100);
      const pressed = await c.f.evaluate(() => ({ on: document.activeElement && document.activeElement.id, keys: !!document.activeElement && document.activeElement.matches(':focus-visible') }));
      check(pressed.on === 'mode' && !pressed.keys, `${name}: the mode menu opened with the pointer leaves the focus on the mode button, with no ring of the keys`, pressed);
      await page.keyboard.press('ArrowDown');
      await until(() => c.f.evaluate(() => !!(document.activeElement && document.activeElement.closest('.mode-row'))), 5000, 100);
      const row = (await c.f.evaluate(readPart, { what: 'row', focus: false })).part;
      const after = await c.f.evaluate(() => { const rows = [...document.querySelectorAll('.mode-menu:not([hidden]) .mode-row')]; return { a: rows.indexOf(document.activeElement), u: rows.findIndex((r) => r.classList.contains('current')), n: rows.length }; });
      check(after.a === (after.u + 1) % after.n, `${name}: Down from the mode button moves the keys to the row after the mode in use`, after);
      check(ringed(row, want, tag, -2) && same(row.bg, want.menu), `${name}: the mode menu's row the arrow keys moved to has ${ring}, 2px inside it, on the menu's fill`,
        { row, want: { ring: want.ring, menu: want.menu } });
      if (tag === 'dark' && name === 'Default Dark Modern') await shot('claude-focus-ring-01-menu-dark', { features: ['claude-focus-ring'], part: common.EDITOR,
        expect: 'A Claude Code chat tab in Dark Modern, a request card "Allow this bash command?" over the message box and the mode menu open over the box\'s right end. The row under the menu\'s current one is on a faint grey fill with a thin light blue ring just inside its rounded edges; no other row has a ring.' });
      await c.f.locator('.mode-menu:not([hidden]) .mode-row:not(.off)').first().hover();
      const under = (await c.f.evaluate(readPart, { what: 'otherRow', focus: false })).part;
      /* Read on a canvas kept in memory, as readPart reads: one drawn by the graphics card gives back a faint colour's
         channels rounded otherwise. */
      const pointed = await c.f.evaluate(() => { const r = document.querySelector('.mode-menu:not([hidden]) .mode-row:hover'); if (!r) return null; const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true }); cx.fillStyle = getComputedStyle(r).backgroundColor; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; });
      check(!!pointed && same(pointed, want.menu), `${name}: a row of the mode menu under the pointer is on the menu's fill`, { pointed, under, want: want.menu });
      await page.keyboard.press('Escape');
      await until(() => c.f.evaluate(() => !document.querySelector('.mode-menu:not([hidden])')), 5000, 100);

      /* Under the pointer: the last answer, which is not the lit one. */
      await c.f.locator(`${CARD} .perm-actions > button[data-decision]`).last().hover();
      const over = (await c.f.evaluate(readPart, { what: 'last', focus: false })).part;
      check(!!over && over.hover && same(over.bg, want.hover), `${name}: under the pointer the request card's last answer is on the panel's hover fill`, { over, want: want.hover });
      if (tag.startsWith('high-contrast')) check(!!over && same(over.frame, want.ring), `${name}: and is framed 1px inside it in the focus colour`, { frame: over && over.frame, want: want.ring });
      const look = { features: ['claude-focus-ring'], part: common.EDITOR,
        expect: `A Claude Code chat tab in ${name}: the reply "See the notes before the command runs." with "notes" a link, a request card "Allow this bash command?" with "ls -la" and its answers "1 Yes", "2 Yes, and don't ask again…" and "3 No" over the message box, the pointer on "3 No", which sits on a ${tag === 'high-contrast' ? 'black (no) fill with an orange frame' : 'faint fill'}${tag === 'high-contrast-light' ? ' of the list\'s pale blue-grey' : ''}. No answer drawn twice, nothing cut at the card's edges.` };
      if (name === 'Default Dark Modern') await shot('claude-focus-ring-02-hover-dark', look);
      else if (tag === 'high-contrast-light') await shot('claude-focus-ring-03-hover-high-contrast-light', look);
      /* A quiet button, put on the page for the pointer and taken away again. */
      await c.f.evaluate(() => { const b = document.createElement('button'); b.id = 'ringQuietProbe'; b.className = 'secondary'; b.textContent = 'Quiet';
        b.style.cssText = 'position: fixed; left: 40px; top: 260px; z-index: 99999'; document.body.append(b); });
      await c.f.locator('#ringQuietProbe').hover();
      const quiet = (await c.f.evaluate(readPart, { what: 'quiet', focus: false })).part;
      await c.f.evaluate(() => { const b = document.getElementById('ringQuietProbe'); if (b) b.remove(); });
      check(!!quiet && quiet.hover && same(quiet.bg, want.quiet), `${name}: under the pointer a quiet button is on ${tag.startsWith('high-contrast') ? 'no fill' : "the theme's hover colour for one"}`, { quiet, want: want.quiet });
      await away();
    }
    await theme('Default Dark Modern');

    /* The question card, once the command is allowed. */
    await c.f.locator(`${CARD} .perm-actions > button.primary[data-decision]`).first().click();
    const q = await until(() => c.f.evaluate((s) => !!document.querySelector(`${s} .q-field .q-option`), ASK), 30000, 300);
    if (check(!!q, 'once the command is allowed the turn asks its question', await c.state())) {
      for (const [name, tag] of THEMES) {
        const want = await inTheme(name, tag);
        const wide = tag.startsWith('high-contrast') ? 2 : 1;
        const p = await keyed(c.f, 'optionInput');
        const out = tag.startsWith('high-contrast') ? -2 : -1;
        check(ringed(p && { ...p, focused: p.focused, visible: p.visible }, want, tag, out), `${name}: with the keys on a question's first answer, the answer has the ring, ${wide}px wide, ${-out}px inside it`, { part: p, want: want.ring });
        await c.f.locator(`${ASK} .q-field:not([hidden]) .q-option`).nth(1).hover();
        const o = (await c.f.evaluate(readPart, { what: 'option', focus: false })).part;
        check(!!o && o.hover && same(o.bg, want.hover), `${name}: under the pointer a question's answer is on the panel's hover fill`, { option: o, want: want.hover });
        await away();
      }
      await theme('Default Dark Modern');
      await c.f.locator(`${ASK} .q-field:not([hidden]) .q-option`).first().click();
    }

    /* An OpenCode page's / button. */
    const known = ((await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom).map((x) => x.input.uri.path.split("/")[1]);')) || []);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    oid = await until(async () => {
      const x = await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.isActive).map((x) => x.input.uri.path.split("/")[1]);');
      return (x || []).find((y) => !known.includes(y)) || null;
    }, 30000) || '';
    const o = oid ? await frameWith(page, 'body[data-agent="OpenCode"] #input', 20000, oid) : null;
    if (check(!!o, 'New Conversation opens an OpenCode page', oid)) {
      for (const [name, tag] of THEMES) {
        const want = await inTheme(name, tag, o);
        const p = await keyed(o, 'slash');
        check(ringed(p, want, tag, -2), `${name}: on an OpenCode page, with the keys on it, the / button under the message box is ringed the same way, 2px inside it`, { part: p, want: want.ring });
        if (name !== 'Default Dark Modern') continue;
        /* Its mode menu, which is the Claude Code page's: Enter on the mode button opens it, Tab goes on to its first
           row with the menu kept open, and Escape gives the keys back to the button. */
        const pick = await until(async () => { const x = (await o.evaluate(readPart, { what: 'mode', focus: false })).part; return x ? x : null; }, 20000, 300);
        if (!check(!!pick, `${name}: the OpenCode page shows its mode button`)) continue;
        await keyed(o, 'mode');
        await o.press('#mode', 'Enter');
        const opened = await until(() => o.evaluate(() => !!document.querySelector('.mode-menu:not([hidden]) .mode-row')), 5000, 100);
        check(!!opened, `${name}: on an OpenCode page Enter on the mode button opens the mode menu`);
        await page.keyboard.press('Tab');
        const into = await until(() => o.evaluate(() => { const rows = [...document.querySelectorAll('.mode-menu:not([hidden]) .mode-row')]; const a = rows.indexOf(document.activeElement); return a >= 0 ? { a, n: rows.length } : null; }), 5000, 100);
        check(!!into && into.a === 0, `${name}: on an OpenCode page Tab from the mode button goes to the menu's first row, the menu kept open`, into);
        await page.keyboard.press('Escape');
        await until(() => o.evaluate(() => !document.querySelector('.mode-menu:not([hidden])')), 5000, 100);
        const back = (await o.evaluate(readPart, { what: 'mode', focus: false })).part;
        check(ringed(back, want, tag, -2), `${name}: on an OpenCode page Escape from that row gives the keys back to the mode button, its ring kept`, { part: back, want: want.ring });
      }
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    if (oid) await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', oid).catch(() => false);
    await c.close();
  }
}

module.exports = { run, readPart, FORMULAS };
