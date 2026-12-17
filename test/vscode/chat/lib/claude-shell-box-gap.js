// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a shell call's box starts under its row on a Claude Code page about 393 pixels wide, for
 * test/vscode/chat/run.js, on the stand-in claude program (lib/t3-replies-common.js,
 * helper/stand-in-turns/claude-shell-box-gap.js), as the Claude Code panel's new look sets every call's box 6px under
 * what is over it (chat/media/claude-row-look.css): a Bash row's box 6px under the call's name line, 25.5px from that
 * line's top at the chat's 13px; a Bash row whose command the user changed, "Claude's request, before it was changed"
 * right under the name line on a line of its own 19.5px high and the box 6px under that line, 45px from the name line's
 * top; in Dark 2026, Light 2026 and both high contrast themes. The channel setting, the theme, the layout and the tab
 * are put back as they were.
 */
const common = require('./t3-replies-common');
const { GAP, DONE } = require('../helper/stand-in-turns/claude-shell-box-gap');
const { pointerAway } = require('./pointer-away');

/* The chat's page this wide, as in a window of common size with an editor beside the chat. */
const WIDTH = 393;
const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast'], ['Default High Contrast Light', 'high-contrast-light']];
/* How far a measured length may be from the expected one. */
const SLACK = 0.5;
/* The panel's new look at the chat's 13px: the name line and the changed-request line 19.5px high, the box 6px under
   what is over it. */
const LINE = 19.5;
const GAP_PX = 6;
const CHANGED_WORDS = 'Claude’s request, before it was changed';

/* Each shell row the log shows: its command, whether it is open, its name line's top and height, the changed-request
   line if one shows, its box's top and computed top margin, and the theme's kind. */
function readShellGap() {
  const r2 = (n) => Math.round(n * 1000) / 1000;
  const body = document.body.classList;
  const kind = body.contains('vscode-high-contrast-light') ? 'high-contrast-light' : body.contains('vscode-high-contrast') ? 'high-contrast'
    : body.contains('vscode-light') ? 'light' : 'dark';
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  return { width: innerWidth, kind, font: getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size').trim(),
    rows: [...document.querySelectorAll('#log .tool.cc-shell')].filter(shown).map((row) => {
      const head = row.querySelector(':scope > .tool-head');
      const box = row.querySelector(':scope > .tool-body');
      const line = row.querySelector(':scope > .tool-changed');
      const pre = row.querySelector('.tool-in pre');
      if (!head || !shown(box)) return { command: pre ? pre.textContent : '', open: row.classList.contains('open'), box: false };
      const hc = getComputedStyle(head), h = head.getBoundingClientRect();
      const nameTop = h.top + parseFloat(hc.borderTopWidth) + parseFloat(hc.paddingTop);
      const b = box.getBoundingClientRect();
      const l = shown(line) ? line.getBoundingClientRect() : null;
      return { command: pre ? pre.textContent : '', open: row.classList.contains('open'), box: true, nameLine: parseFloat(hc.lineHeight),
        headHeight: r2(h.height), margin: getComputedStyle(box).marginTop, boxFromName: r2(b.top - nameTop),
        line: l ? { words: line.textContent.trim(), height: r2(l.height), fromName: r2(l.top - nameTop), boxFromLine: r2(b.top - l.bottom) } : null };
    }) };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'shell-box-gap');
  if (!c) return;
  try {
    /* The chat's group the share of the editor area that leaves its page WIDTH wide, an empty group beside it; each
       time it waits for the page to take its new width. */
    const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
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
    await c.send('[turn:claude-shell-box-gap]');
    const ended = await c.ended(DONE);
    check(!!ended, 'the turn of two Bash calls, the second run as the user changed it, ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the shell box gap rows');

    for (const [name, tag] of THEMES) {
      await theme(name);
      await c.again();
      const got = await until(async () => {
        const v = await c.f.evaluate(readShellGap).catch(() => null);
        return v && v.kind === tag && v.rows.filter((r) => r.box).length >= 2 ? v : null;
      }, 20000, 200) || await c.f.evaluate(readShellGap);
      check(Math.abs(got.width - WIDTH) <= 2, `${tag}: the chat's page is about ${WIDTH} pixels wide`, got.width);
      const plain = got.rows.find((r) => r.command === GAP.plain.command);
      const changed = got.rows.find((r) => r.command === GAP.changed.command);
      if (!check(!!plain && plain.open && plain.box && !!changed && changed.open && changed.box,
        `${tag}: both Bash rows are open, each on its box`, got.rows)) continue;
      check(plain.nameLine === LINE && changed.nameLine === LINE, `${tag}: each row's name line is ${LINE}px high at the chat's ${got.font || '13px'}`,
        { plain: plain.nameLine, changed: changed.nameLine });
      check(plain.line === null, `${tag}: the row of the command run as asked has no line over its box`, plain.line);
      check(plain.margin === `${GAP_PX}px` && Math.abs(plain.boxFromName - (LINE + GAP_PX)) <= SLACK,
        `${tag}: that row's box starts ${GAP_PX}px under the name line, ${LINE + GAP_PX}px from its top`, { margin: plain.margin, boxFromName: plain.boxFromName });
      const l = changed.line;
      check(!!l && l.words === CHANGED_WORDS && Math.abs(l.fromName - LINE) <= SLACK && Math.abs(l.height - LINE) <= SLACK,
        `${tag}: the changed command's row says "${CHANGED_WORDS}" right under the name line, on a line ${LINE}px high`, l);
      check(!!l && changed.margin === `${GAP_PX}px` && Math.abs(l.boxFromLine - GAP_PX) <= SLACK && Math.abs(changed.boxFromName - (2 * LINE + GAP_PX)) <= SLACK,
        `${tag}: that row's box starts ${GAP_PX}px under that line, ${2 * LINE + GAP_PX}px from the name line's top`,
        { margin: changed.margin, boxFromLine: l && l.boxFromLine, boxFromName: changed.boxFromName });
      if (tag === 'high-contrast-light') continue;
      await pointerAway(page, c.f, until);
      const opts = { features: ['claude-shell-box-gap'], part: common.EDITOR,
        expect: `A Claude Code conversation in a ${tag} theme, its page about ${WIDTH} pixels wide on the left, an empty group on the right. In the log, after the message: "Bash Print a word" with a box under it holding "$ ${GAP.plain.command}" and "plain-row"; then "Bash Print another word", under it the grey line "Claude's request, before it was changed", and under that line a box holding "$ ${GAP.changed.command}", "asked" and "changed"; then the reply "${DONE}". Each box starts a little below the line over it, with a thin clear gap; no box touching the call's name or the grey line, and no grey line on the first row.` };
      if (tag === 'dark') await shot('claude-shell-box-gap-01-dark', opts);
      else if (tag === 'light') await shot('claude-shell-box-gap-02-light', opts);
      else await shot('claude-shell-box-gap-03-high-contrast', opts);
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readShellGap };
