// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line under a command on Claude Code's command card that says what the command does, for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-command-desc.js), its page about
 * 393 pixels wide, in Dark Modern, Light Modern and Default High Contrast. The Claude Code panel sets that line at the
 * chat's size on lines 1.45 high and keeps it at least 1.5em high (media/claude-look.css):
 *   one line    its words in the chat's size on a line 1.45 of it high (18.85px at 13px), the line itself 1.5 of it high
 *               (19.5px), 6px under the command's box, and the first answer 12px under it (its 4px and the answers' 8px);
 *               in the quiet ink, the colour the panel's formula gives from the theme's colours (the theme's description
 *               colour in a high contrast theme), a channel off by one at most
 *   two lines   words that take more than one line take their lines' height and no more: the floor adds nothing
 * Every length within half a pixel. The channel setting, the theme, the layout and the tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { inks, EXPECT } = require('./claude-styleset');
const { DESC } = require('../helper/stand-in-turns/claude-command-desc');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-command-desc] List the notes and count their lines.';
/* The chat's page this wide, as in a window of common size with an editor beside the chat. */
const WIDTH = 393;
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast']]);
/* The quiet ink of each theme: the panel's formula from the theme's colours, the description colour in high contrast. */
const QUIET = Object.freeze({ dark: EXPECT.dark, light: EXPECT.light, 'high contrast': { P: 'var(--vscode-foreground)', quiet: 'var(--vscode-descriptionForeground)' } });

/* In the page: the open command card's command, the line under it, its first answer, and the lines its words take. */
function readDesc() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const card = document.querySelector('.permission:not(.settled)');
  const desc = card && card.querySelector('.perm-desc');
  const command = card && card.querySelector('.perm-what.mono');
  const answer = card && [...card.querySelectorAll('.perm-actions > button[data-decision]')].find((b) => b.getClientRects().length);
  if (!desc || !command || !answer || !desc.getClientRects().length) return null;
  const c = getComputedStyle(desc), b = desc.getBoundingClientRect();
  const range = document.createRange();
  range.selectNodeContents(desc);
  const tops = new Set([...range.getClientRects()].filter((r) => r.width >= 0.5).map((r) => Math.round(r.top)));
  return { innerWidth, em: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13, words: desc.textContent,
    size: parseFloat(c.fontSize), line: parseFloat(c.lineHeight), minHeight: c.minHeight, top: b.top, bottom: b.bottom, h: b.height,
    commandBottom: command.getBoundingClientRect().bottom, answerTop: answer.getBoundingClientRect().top, lines: tops.size, color: rgba(c.color) };
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
const round = (v) => Math.round(v * 100) / 100;

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const log = path.join(root, 'claude-command-desc.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in command description', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;

    /* The chat's group the share of the editor area that leaves its page WIDTH wide, an empty group beside it. */
    const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
    let share = area > 0 ? Math.min(0.8, Math.max(0.15, WIDTH / area)) : 0.3;
    for (let i = 0; i < 3; i++) {
      await layout(share);
      const w = await until(async () => { const x = await f.evaluate(() => innerWidth); return Math.abs(x - share * area) < share * area * 0.2 ? x : null; }, 5000, 200) || await f.evaluate(() => innerWidth);
      if (Math.abs(w - WIDTH) <= 1) break;
      share = Math.min(0.8, Math.max(0.15, share * WIDTH / w));
    }

    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-command-desc]'))), 'the message goes to the stand-in program', sentIn(log));
    const cardSaying = (words) => until(async () => { const x = await f.evaluate(readDesc); return x && x.words === words ? x : null; }, 30000, 300);
    const allowFirst = async () => {
      await f.locator('.permission:not(.settled) .perm-actions > button[data-decision]').first().click();
      await until(async () => { const x = await f.evaluate(readDesc); return !x || x.words !== DESC.short.description || null; }, 15000, 200);
    };

    // D1. One line: at least 1.5em high, its words on a line 1.45 of the chat's size high.
    const first = await cardSaying(DESC.short.description);
    if (check(!!first, 'the turn asks to run a command said in a few words', first || await f.evaluate(() => document.body.innerText.slice(-400)))) {
      for (const [name, idOf, kind] of THEMES) {
        await theme(idOf);
        await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
        await sleep(400);
        const x = await f.evaluate(readDesc);
        const want = await f.evaluate(inks, QUIET[name]);
        check(x.lines === 1 && near(x.size, x.em, 0.05) && near(x.line, x.em * 1.45, 0.05) && x.minHeight === `${round(x.em * 1.5)}px` && near(x.h, x.em * 1.5),
          `what the command does (${name}): one line in the chat's ${x.em}px on a line ${round(x.em * 1.45)}px high, the line itself ${round(x.em * 1.5)}px high (at least 1.5em), as on the Claude Code panel`,
          { lines: x.lines, size: x.size, line: x.line, minHeight: x.minHeight, h: x.h, em: x.em, innerWidth: x.innerWidth });
        check(near(x.top - x.commandBottom, 6) && near(x.answerTop - x.bottom, 12),
          `what the command does (${name}): 6px under the command's box, and the first answer 12px under it`,
          { underCommand: round(x.top - x.commandBottom), answerUnder: round(x.answerTop - x.bottom) });
        check(same(x.color, want.quiet), `what the command does (${name}): in the quiet ink, as the theme's colours give it`, { color: x.color, want: want.quiet });
        const look = { features: ['claude-command-desc'], part: EDITOR,
          expect: `A Claude Code chat tab about ${WIDTH} pixels wide in ${name === 'dark' ? 'Dark Modern' : 'Light Modern'} with the card "Allow this bash command?" over the message box: its command "ls notes" after a grey "$" in a ${name === 'dark' ? 'dark' : 'faintly shaded'} box with rounded corners, under it "List the notes folder" on one line in grey, smaller and lighter than the title, then the answers "1 Yes", "2 Yes, ..." and "3 No" and the box "4 Tell Claude what to do instead". The grey line sits a little apart from both the command's box above it and the answers below it; it is not cut, does not touch the box, and no answer covers it.` };
        if (name === 'dark') await shot('claude-command-desc-01-dark', look);
        else if (name === 'light') await shot('claude-command-desc-02-light', look);
      }
      await theme('Default Dark Modern');
      await allowFirst();
    }

    // D2. Two lines or more: as high as its lines, the floor adding nothing.
    const second = await cardSaying(DESC.long.description);
    if (check(!!second, 'the turn then asks to run a command said in words longer than a line', second || await f.evaluate(() => document.body.innerText.slice(-400)))) {
      const x = second;
      check(x.lines >= 2 && near(x.h, x.lines * x.line) && x.h > x.em * 1.5 && near(x.answerTop - x.bottom, 12),
        `what the command does in longer words: ${x.lines} lines ${round(x.line)}px high each, the line as high as they are (${round(x.lines * x.line)}px) and no higher, the first answer 12px under it`,
        { lines: x.lines, line: x.line, h: x.h, answerUnder: round(x.answerTop - x.bottom), innerWidth: x.innerWidth });
      await f.locator('.permission:not(.settled) .perm-actions > button[data-decision]').first().click();
    }
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the turn ends once both commands are allowed', await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readDesc };
