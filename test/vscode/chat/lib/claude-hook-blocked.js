// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message a UserPromptSubmit hook blocked, drawn on a Claude Code page as in the Claude Code panel's new look,
 * for test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-hook-blocked.js;
 * media/chat.js, chat.css): three lines, the title "A hook blocked the prompt:" in the strong ink at weight 500, the
 * hook's reason on a line of its own under it in the chat's ink, and the hook's event and script under that in the
 * quiet ink at the chat's size, all three left-aligned; its warning sign in the panel's warning colour, 15px across on
 * the title's line, the title 21px from the sign's left and 6px after it. In Dark Modern, Light Modern and Default High
 * Contrast. Each colour is the one the page's own variable resolves to in the line, within one per channel; each length
 * within half a pixel. The theme, the channels and the tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const TURN = require('../helper/stand-in-turns/claude-hook-blocked');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-hook-blocked] Deploy with the key in this message.';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast']]);

/* In the page: the last blocked message's three lines and sign, with the colours the page's variables resolve to in
   that line; null while there is none. */
function readBlocked() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const line = [...document.querySelectorAll('#log .notice.prompt-blocked')].pop();
  if (!line) return null;
  const part = (sel) => {
    const n = line.querySelector(sel);
    if (!n || !n.getClientRects().length) return null;
    const s = getComputedStyle(n), r = n.getBoundingClientRect();
    return { words: (n.textContent || '').trim(), color: rgba(s.color), weight: s.fontWeight, size: parseFloat(s.fontSize), left: r.left, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
  };
  const ink = (v) => {
    const p = document.createElement('span');
    p.style.color = `var(${v})`;
    line.append(p);
    const c = rgba(getComputedStyle(p).color);
    p.remove();
    return c;
  };
  return { title: part('.blocked-title'), reason: part('.blocked-reason'), source: part('.blocked-source'), sign: part('.blocked-head .codicon'), head: part('.blocked-head'),
    want: { strong: ink('--at-ink-strong'), fg: ink('--at-fg'), quiet: ink('--at-ink-quiet'), warning: ink('--cc-warning-mark') } };
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
const near = (a, b) => Math.abs(a - b) <= 0.5;

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-hook-blocked.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in hook blocked', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-hook-blocked]'))), 'the message goes to the stand-in program', sentIn(log));
    const first = await until(async () => { const x = await f.evaluate(readBlocked); return x && x.reason ? x : null; }, 30000, 200);
    if (!check(!!first, 'the hook\'s blocking shows as a warning line with its reason', await f.evaluate(() => document.body.innerText.slice(-400)))) return;
    for (const [name, themeId, cls] of THEMES) {
      await theme(themeId);
      const on = await until(async () => (await f.evaluate((c2) => document.body.classList.contains(c2), cls)) || null, 15000, 100);
      if (!check(!!on, `the page takes ${themeId}`, await f.evaluate(() => document.body.className))) continue;
      const x = await f.evaluate(readBlocked);
      const { title, reason, source, sign, want } = x || {};
      if (!check(!!title && !!reason && !!source && !!sign, `the line has its title, reason, hook and sign (${name})`, x)) continue;
      check(title.words === 'A hook blocked the prompt:', `its title is "A hook blocked the prompt:" (${name})`, title.words);
      check(same(title.color, want.strong) && Number(title.weight) === 500, `the title is in the strong ink at weight 500 (${name})`, { title, want: want.strong });
      check(reason.words === TURN.REASON, `the reason is the hook's (${name})`, reason.words);
      check(reason.top + 0.5 >= title.bottom && near(reason.left, title.left), `the reason is on a line of its own under the title, at its left (${name})`, { title, reason });
      check(same(reason.color, want.fg), `the reason is in the chat's ink (${name})`, { reason: reason.color, want: want.fg });
      check(source.words === `UserPromptSubmit · ${TURN.SCRIPT}`, `under it the hook's event and script (${name})`, source.words);
      check(source.top + 0.5 >= reason.bottom && near(source.left, title.left), `the hook's line is under the reason, at the title's left (${name})`, { title, source });
      check(same(source.color, want.quiet) && near(source.size, title.size), `the hook's line is in the quiet ink at the chat's size (${name})`, { source, want: want.quiet, title: title.size });
      check(same(sign.color, want.warning), `the sign is in the panel's warning colour (${name})`, { sign: sign.color, want: want.warning });
      /* As the panel places a warning's sign: 15px across, 1px out into the column's edge, the words 6px after it, so 21px
         from the sign's left to theirs, and on the title's line rather than between the title and the reason. */
      check(near(sign.width, 15) && near(title.left - sign.left, 21) && near(title.left - (sign.left + sign.width), 6),
        `the sign is 15px across, the title 21px from its left and 6px after it (${name})`, { sign, title });
      /* The title's line runs from the head's top down to the reason's top; the sign sits within that line, centred on it. */
      check(!!x.head && sign.top + 0.5 >= x.head.top && sign.bottom <= reason.top + 0.5 && near(sign.top + sign.height / 2, (x.head.top + reason.top) / 2),
        `the sign is on the title's line, centred on it, above the reason's (${name})`, { sign, head: x.head, reason });
      if (name !== 'high contrast') {
        const look = { features: ['claude-hook-blocked'], part: EDITOR,
          expect: `A Claude Code chat tab in ${themeId}. Under the message "Deploy with the key in this message." a small warning sign in a soft amber level with the first of three lines: "A hook blocked the prompt:" a little stronger than the text around it, then "${TURN.REASON}" on a line of its own, then "UserPromptSubmit · ${TURN.SCRIPT}" in grey at the same size; the three lines start at the same left, a narrow gap after the sign. The sign is not halfway between the first and second lines. There is no reply from the model under them, and the reason is not on the title's line.` };
        if (name === 'dark') await shot('claude-hook-blocked-01-dark', look);
        else await shot('claude-hook-blocked-02-light', look);
      }
    }
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readBlocked };
