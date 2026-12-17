// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The prompt before a command on Claude Code's request card, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-powershell-prompt.js), its page about 393 pixels wide, in Dark Modern, Light Modern and
 * Default High Contrast. As the Claude Code panel's new look draws it (media/command-lines.css, media/chat.js):
 *   PowerShell  the card asks "Allow this PowerShell command?" and its command box, marked data-shell="PowerShell", has
 *               ">" for its prompt, not read out, at the box's padding in the first 2ch of the first line, in the quiet
 *               ink of the theme; the command's words start 2ch past it
 *   bash        the next card, for a bash command, has its "$" back in the same place and ink, and no mark
 * Every length within half a pixel; colours as the page resolves the theme's variables. The channel setting, the theme,
 * the layout and the tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { PROMPT } = require('../helper/stand-in-turns/claude-powershell-prompt');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-powershell-prompt] List the notes with PowerShell, then with bash.';
/* The chat's page this wide, as in a window of common size with an editor beside the chat. */
const WIDTH = 393;
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast']]);

/* In the page: the open card's question, its command box's mark and text, and the sign before the box as it is drawn. */
function readPrompt() {
  const card = document.querySelector('.permission:not(.settled)');
  const e = card && card.querySelector('.perm-what.mono');
  if (!e || !e.getClientRects().length) return null;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  /* A colour as the page paints it, r,g,b,a over 0..255. */
  const paint = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data]; };
  /* What a custom property comes to on this page, as a text colour. */
  const resolve = (v) => { const p = document.createElement('span'); p.style.color = `var(${v})`; e.append(p); const out = getComputedStyle(p).color; p.remove(); return paint(out); };
  const probe = document.createElement('span');
  probe.textContent = '0'.repeat(100);
  probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
  e.append(probe);
  const ch = probe.getBoundingClientRect().width / 100;
  probe.remove();
  const c = getComputedStyle(e), b = e.getBoundingClientRect();
  const s = getComputedStyle(e, '::before');
  /* The left of the command's first character. */
  const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
  let first = null;
  for (let n = walker.nextNode(); n && first === null; n = walker.nextNode()) {
    const i = n.data.search(/\S/);
    if (i < 0) continue;
    const r = document.createRange();
    r.setStart(n, i);
    r.setEnd(n, i + 1);
    first = r.getBoundingClientRect().left - b.left;
  }
  const label = card.querySelector('.perm-label');
  return { question: label ? label.textContent : '', shell: e.dataset.shell === undefined ? null : e.dataset.shell, text: e.textContent, ch,
    edge: parseFloat(c.borderLeftWidth), pad: [parseFloat(c.paddingTop), parseFloat(c.paddingLeft)], first,
    sign: { content: s.content, position: s.position, left: parseFloat(s.left), top: parseFloat(s.top), color: paint(s.color) },
    quiet: resolve('--at-ink-quiet'), theme: ['vscode-high-contrast', 'vscode-light', 'vscode-dark'].find((k) => document.body.classList.contains(k)) || '' };
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const sameColour = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === 4 && a.every((v, i) => Math.abs(v - b[i]) <= 1);
const r2 = (n) => Math.round(n * 100) / 100;
/* The sign of a computed `content` with alternative text, '">" / ""', and its alternative text. */
const signOf = (content) => { const m = /^"(.*)"\s*\/\s*"(.*)"$/.exec(String(content || '')); return m ? { sign: m[1], alt: m[2] } : null; };

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const log = path.join(root, 'claude-powershell-prompt.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in PowerShell prompt', '', log);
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
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-powershell-prompt]'))), 'the message goes to the stand-in program', sentIn(log));
    const asked = await until(async () => { const x = await f.evaluate(readPrompt); return x && x.text === PROMPT.powershell ? x : null; }, 30000, 300);
    if (!check(!!asked, 'the turn asks to run a PowerShell command, shown in the card\'s command box', asked || await f.evaluate(() => document.body.innerText.slice(-400)))) return;
    check(asked.question === 'Allow this PowerShell command?' && asked.shell === 'PowerShell',
      'the card asks "Allow this PowerShell command?", and its command box is marked as PowerShell\'s', { question: asked.question, shell: asked.shell });

    let before = null;
    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      /* The theme is in once the page has its class and its quiet ink is no longer the last theme's. */
      const x = await until(async () => { const y = await f.evaluate(readPrompt); return y && y.theme === kind && (!before || !sameColour(y.quiet, before)) ? y : null; }, 15000, 200);
      if (!check(!!x, `the page takes the ${name} theme`, x)) continue;
      before = x.quiet;
      const s = signOf(x.sign.content);
      check(!!s && s.sign === '>' && s.alt === '', `the PowerShell command box (${name}): its prompt is ">", not read out`, x.sign.content);
      check(x.sign.position === 'absolute' && near(x.sign.left, x.pad[1]) && near(x.sign.top, x.pad[0]),
        `the PowerShell command box (${name}): the ">" at the box's padding (${r2(x.pad[1])}px in, ${r2(x.pad[0])}px down), out of the run of the words`, { sign: x.sign, pad: x.pad });
      check(sameColour(x.sign.color, x.quiet), `the PowerShell command box (${name}): the ">" in the theme's quiet ink (${x.quiet.join(',')})`, { painted: x.sign.color, quiet: x.quiet });
      check(near(x.first, x.edge + x.pad[1] + 2 * x.ch), `the PowerShell command box (${name}): the command's words start 2ch (${r2(2 * x.ch)}px) past the box's padding`,
        { first: r2(x.first), edge: x.edge, pad: x.pad, ch: x.ch });
      const look = { features: ['claude-powershell-prompt'], part: EDITOR,
        expect: `A Claude Code chat tab about ${WIDTH} pixels wide in ${name === 'dark' ? 'Dark Modern' : 'Default High Contrast'} with the card "Allow this PowerShell command?" over the message box. Its command box starts with a ${name === 'dark' ? 'grey' : 'white'} ">" and then "Get-ChildItem -Path notes -Filter *.md", the words starting a little to the right of the ">"; the row the command wraps onto starts with a small hooked arrow pointing right (like "↳") where the ">" is, then "| Select-Object -ExpandProperty Name". There is no "$" anywhere in the box, and no second ">".` };
      if (name === 'dark') await shot('claude-powershell-prompt-01-dark', look);
      else if (name === 'high contrast') await shot('claude-powershell-prompt-02-high-contrast', look);
    }

    /* Allowed, the turn asks to run a bash command on a card of its own: its "$" is back, in the same place and ink. */
    await theme('Default Dark Modern');
    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision]').first().click();
    const bash = await until(async () => { const y = await f.evaluate(readPrompt); return y && y.text === PROMPT.bash && y.theme === 'vscode-dark' ? y : null; }, 30000, 300);
    if (check(!!bash, 'once the PowerShell command is allowed, the turn asks to run a bash command', bash || await f.evaluate(() => document.body.innerText.slice(-400)))) {
      const s = signOf(bash.sign.content);
      check(bash.question === 'Allow this bash command?' && bash.shell === null && !!s && s.sign === '$' && s.alt === '',
        'the bash command\'s card asks "Allow this bash command?", its box has no mark and its prompt is "$", not read out', { question: bash.question, shell: bash.shell, sign: bash.sign.content });
      check(bash.sign.position === 'absolute' && near(bash.sign.left, bash.pad[1]) && near(bash.sign.top, bash.pad[0]) && sameColour(bash.sign.color, bash.quiet),
        'and its "$" is where the ">" was, in the same quiet ink', { sign: bash.sign, pad: bash.pad, quiet: bash.quiet });
      await f.locator('.permission:not(.settled) .perm-actions > button[data-decision]').first().click();
    }
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the turn ends once both commands are allowed', await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readPrompt };
