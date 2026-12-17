// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line across a Claude Code page's log where the model switched between turns, as the Claude Code panel's new look
 * draws it, for test/vscode/chat/run.js, on the stand-in claude program (lib/t3-replies-common.js) with the profile
 * stand-in-profiles/claude-switch-default.js, which says "Set model to `<model>`" after each switch, as the program
 * does. Sonnet is picked from the model menu after a first reply and a second message follows; then, in a dark, a light
 * and both high contrast themes, the line reads "Switched to Sonnet 5.5" between two wavy lines:
 *   the words    in the quiet ink (--at-ink-quiet, a high contrast theme's description colour) at 12/13 of the chat's
 *                size on lines 1.5 high, on one line, 10px from each wave; not the text colour
 *   the waves    7px high, centred on the words, the 14px wave repeated whole, in the quiet ink at half its alpha (a
 *                high contrast theme's contrast border)
 *   the line     8px over and under the words; 31px from its foot to the box of the message after it, as the panel's
 *                line stands; the arrow pointer over it and its words, no tooltip, no role, and no fill under the pointer
 * and then, Haiku and Default picked one after the other with nothing between them, the second line 4px under the
 * first, as the panel's two lines stand. Colours are compared as the page resolves them, sizes to 0.5px. The channel setting, the theme and the tab are put
 * back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');

const PROFILE = 'claude-switch-default';
const SONNET = 'claude/us.anthropic.claude-sonnet-5-5';
const HAIKU = 'claude/us.anthropic.claude-haiku-5-5';
const DEFAULT = 'claude/default';
const THEMES = [['Default Dark Modern', 'dark'], ['Default Light Modern', 'light'], ['Default High Contrast', 'high-contrast'], ['Default High Contrast Light', 'high-contrast-light']];

/* In the page: the last switch line's parts, what the theme's variables resolve to for it, and the box of the user's
   message after it. */
function readLine() {
  const theme = document.body.classList.contains('vscode-high-contrast-light') ? 'high-contrast-light'
    : document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark';
  const menu = document.getElementById('modelMenu');
  const lines = [...document.querySelectorAll('#log .switch-line')].filter((e) => e.getClientRects().length);
  const line = lines[lines.length - 1];
  const out = { theme, menuOpen: !!menu && !menu.hidden, count: lines.length, words: lines.map((e) => e.textContent.trim()) };
  if (!line) return out;
  const [w1, label, w2] = [...line.children];
  const box = (e) => { const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, height: b.height }; };
  /* A probe in the log for what the page's variables resolve to there. */
  const probe = (prop, value) => {
    const p = document.createElement('div');
    p.style.cssText = `position:absolute;visibility:hidden;${prop}:${value}`;
    document.getElementById('log').append(p);
    const v = getComputedStyle(p)[prop === 'font-size' ? 'fontSize' : prop === 'color' ? 'color' : 'backgroundColor'];
    p.remove();
    return v;
  };
  const hc = document.body.classList.contains('vscode-high-contrast');
  const ls = getComputedStyle(label), ws = getComputedStyle(w1), ds = getComputedStyle(line);
  let titled = '';
  for (let e = label; e && e.id !== 'log'; e = e.parentElement) if (e.getAttribute('title')) { titled = `${e.className}: ${e.getAttribute('title')}`; break; }
  const after = [...document.querySelectorAll('#log .msg.user .user-box')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().top > line.getBoundingClientRect().bottom)[0];
  /* The line before the last, where it stands right over it. */
  const over = lines.length > 1 && lines[lines.length - 2].nextElementSibling === line ? lines[lines.length - 2] : null;
  return { ...out, classes: line.className, label: box(label), line: box(line), w1: box(w1), w2: box(w2), after: after ? box(after) : null, over: over ? box(over) : null,
    color: ls.color, fontSize: parseFloat(ls.fontSize), lineHeight: parseFloat(ls.lineHeight), whiteSpace: ls.whiteSpace,
    waveBg: ws.backgroundColor, waveBg2: getComputedStyle(w2).backgroundColor, mask: ws.maskImage, repeat: ws.maskRepeat,
    lineBg: ds.backgroundColor, cursors: [ds.cursor, ls.cursor, ws.cursor], titled, role: line.getAttribute('role') || label.getAttribute('role') || '',
    want: {
      color: hc ? probe('color', 'var(--vscode-descriptionForeground)') : probe('color', 'var(--at-ink-quiet)'),
      wave: hc ? probe('background-color', 'var(--vscode-contrastBorder)') : probe('background-color', 'color-mix(in srgb, var(--at-ink-quiet) 50%, transparent)'),
      text: probe('color', 'var(--vscode-foreground)'),
      fontSize: parseFloat(probe('font-size', 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)')),
    } };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const log = path.join(t.root, 'claude-switch-line-control.jsonl');
  const moved = () => { try { return fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l).model); } catch (_) { return []; } };
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][0]);
  const c = await common.open(t, 'switch-line', { CLAUDE_STAND_IN_PROFILE: PROFILE, CLAUDE_DEFAULT_LABEL_LOG: log });
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const read = () => c.f.evaluate(readLine);
  const when = (ok, ms = 20000) => until(async () => { const r = await read().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 0.5;
  try {
    await c.send('Reply with the single word READY');
    check(!!(await c.ended('READY')), 'the stand-in answers a first message', await c.state().catch(() => null));

    // SL1. Sonnet picked from the menu after the reply: one switch line.
    await pointerAway(page, c.f, until);
    await c.f.click('#model');
    const menu = await when((r) => r.menuOpen);
    check(!!menu, 'the model menu opens', menu || await read());
    const before = moved().length;
    await c.f.click(`#modelMenu .model-row[data-model-id="${SONNET}"]`);
    await until(() => (moved().slice(before).includes(SONNET.replace(/^claude\//, '')) ? true : null), 15000, 200);
    const one = await when((r) => !r.menuOpen && r.count === 1);
    check(!!one && one.words[0] === 'Switched to Sonnet 5.5' && one.classes === 'switch-line', 'Sonnet picked after the reply draws one line, "Switched to Sonnet 5.5", with only the switch line\'s class',
      one || await read());

    await c.send('Reply with the single word NEXT');
    check(!!(await c.ended('NEXT')), 'the stand-in answers the message after the switch', await c.state().catch(() => null));

    for (const [name, tag] of THEMES) {
      await theme(name);
      await c.f.hover('#log .switch-line .switch-label');
      const r = await when((x) => x.theme === tag && x.count === 1 && !!x.after);
      if (!check(!!r, `${tag}: the switch line and the message after it are shown`, r || await read())) continue;
      // SL2. The words.
      check(r.color === r.want.color && r.color !== r.want.text, `${tag}: the words are in the quiet ink, ${r.want.color} (${r.color}), not the text colour ${r.want.text}`, r);
      check(near(r.fontSize, r.want.fontSize) && near(r.lineHeight, r.fontSize * 1.5) && r.whiteSpace === 'nowrap',
        `${tag}: the words are ${r.want.fontSize}px, 12/13 of the chat's size, on one line 1.5 high (${r.fontSize}px on ${r.lineHeight}px)`, r);
      // SL3. The waves.
      check(r.waveBg === r.want.wave && r.waveBg2 === r.want.wave, `${tag}: both waves are ${r.want.wave} (${r.waveBg}, ${r.waveBg2})`, r);
      check(near(r.w1.height, 7) && near(r.w2.height, 7) && near((r.w1.top + r.w1.bottom) / 2, (r.label.top + r.label.bottom) / 2)
        && /width='14' height='7'/.test(r.mask) && /M0 3\.5 Q 3\.5 0, 7 3\.5 T 14 3\.5/.test(r.mask) && r.repeat === 'round no-repeat',
        `${tag}: the waves are 7px high (${r.w1.height}px, ${r.w2.height}px), centred on the words, a 14px wave repeated whole`, r);
      check(near(r.label.left - r.w1.right, 10) && near(r.w2.left - r.label.right, 10), `${tag}: the words are 10px from each wave`, r);
      // SL4. The line's room and its pointer.
      check(near(r.label.top - r.line.top, 8) && near(r.line.bottom - r.label.bottom, 8) && near(r.line.height, r.lineHeight + 16),
        `${tag}: the line is 8px over and under its words, ${r.line.height}px high`, r);
      check(near(r.after.top - r.line.bottom, 31), `${tag}: the box of the message after the line is 31px under it, as on the panel (${(r.after.top - r.line.bottom).toFixed(1)}px)`, r);
      check(r.cursors.every((x) => x === 'auto') && !r.titled && !r.role && r.lineBg === 'rgba(0, 0, 0, 0)',
        `${tag}: under the pointer the line keeps the arrow and no fill, and has no tooltip and no role`, r);
      const look = { features: ['claude-switch-line'], part: common.EDITOR,
        expect: `A Claude Code chat tab in a ${tag} theme: the first message and its reply READY, then a line across the log reading "Switched to Sonnet 5.5" in small grey text between two thin wavy lines (in a high contrast theme the waves in the theme's border colour, the words grey), then the message "Reply with the single word NEXT" and its reply NEXT. The pointer rests on the line's words, which show no tooltip and no highlight. The waves are not straight lines and the words are not the white or black of the replies.` };
      if (tag === 'dark') await shot('claude-switch-line-01-dark', look);
      else if (tag === 'light') await shot('claude-switch-line-02-light', look);
      else if (tag === 'high-contrast') await shot('claude-switch-line-03-high-contrast', look);
      else await shot('claude-switch-line-04-high-contrast-light', look);
    }

    // SL5. Two switches with nothing between them: the second line 4px under the first, as the panel's two lines stand.
    for (const [id, n] of [[HAIKU, 2], [DEFAULT, 3]]) {
      await pointerAway(page, c.f, until);
      await c.f.click('#model');
      await when((r) => r.menuOpen);
      const was = moved().length;
      await c.f.click(`#modelMenu .model-row[data-model-id="${id}"]`);
      await until(() => (moved().length > was ? true : null), 15000, 200);
      await when((r) => !r.menuOpen && r.count === n);
    }
    const two = await when((r) => r.count === 3 && !!r.over);
    check(!!two && near(two.line.top - two.over.bottom, 4) && near(two.line.height, two.over.height),
      `two switches in a row draw two lines, the second 4px under the first (${two ? (two.line.top - two.over.bottom).toFixed(1) : '?'}px), each as high`, two || await read());
  } finally {
    await pointerAway(page, c.f, until).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readLine };
