// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The height of a Claude Code page's log through a turn, as the Claude Code panel keeps its message list's height, for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-command-cap.js), the page about
 * 393 pixels wide beside an empty group. A first turn only answers, so that the conversation has a cost; the next asks
 * to run two long commands, one after the other, and each is denied, which leaves its row in the log with its time line
 * over it (its time, its delay and the conversation's figures, the cost among them). The log is as high before the
 * first turn, after it, under the first card, under the second and after the turn: the page's height less its header,
 * with no scrollbar under it, so the second card's view, which the page works out from the log's height, is the first
 * card's. Nothing of the rows runs past the log's column, their time lines wrapping between their parts. The log
 * keeps that height in Dark Modern, Light Modern and Default High Contrast. The channel setting, the theme, the layout
 * and the tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { CAP } = require('../helper/stand-in-turns/claude-command-cap');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
const TURN = '[turn:claude-command-cap]';
/* The chat's page this wide, as in a window of common size with an editor beside the chat. */
const WIDTH = 393;
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark', 'claude-log-height-01-dark'],
  ['light', 'Default Light Modern', 'vscode-light', 'claude-log-height-02-light'],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast', 'claude-log-height-03-high-contrast']]);
/* The dialog a stand-in app-server's conversation of an earlier step brings up, put away with Cancel: it would take
   the clicks on the card. */
const HOOKS_DIALOG = 'Trust the work plan hooks in Codex?';

/* In the page: the log's height and what takes from it, the open card's view and command, and the rows' time lines. */
function readLog() {
  const log = document.getElementById('log');
  const head = document.getElementById('pageHead');
  const cs = getComputedStyle(log);
  const r = log.getBoundingClientRect();
  const right = r.right - parseFloat(cs.paddingRight);
  const card = document.querySelector('.permission:not(.settled)');
  const box = card && card.querySelector('.perm-what.mono');
  const shown = (n) => !!n && getComputedStyle(n).display !== 'none' && n.getClientRects().length > 0;
  const rects = (nodes) => nodes.flatMap((n) => [...n.getClientRects()]).filter((x) => x.width > 0);
  const lines = (rs) => new Set(rs.map((x) => Math.round(x.top + x.height / 2))).size;
  const calls = [...log.querySelectorAll('.tool > .meta')].filter(shown).map((m) => {
    const parts = [...m.querySelectorAll(':scope > .time, :scope > .elapsed, :scope > .call-figures > :is(.fig, .dur), :scope > .stamp > .time, :scope > .stamp > .elapsed, :scope > .stamp > .call-figures > :is(.fig, .dur)')].filter(shown);
    const rs = rects(parts);
    return { right: rs.length ? Math.max(...rs.map((x) => x.right)) : 0, lines: lines(rs), whole: parts.every((x) => lines(rects([x])) === 1),
      figures: (m.querySelector('.call-figures') || {}).textContent || '' };
  });
  return {
    innerHeight, innerWidth, head: head && shown(head) ? head.getBoundingClientRect().height : 0,
    client: log.clientHeight, box: log.offsetHeight - parseFloat(cs.borderTopWidth) - parseFloat(cs.borderBottomWidth),
    sideways: log.scrollWidth > log.clientWidth + 1, right, status: document.body.dataset.status || '',
    card: card ? { view: parseFloat(card.style.getPropertyValue('--view')), text: box ? box.textContent : '' } : null, calls,
  };
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const log = path.join(root, 'claude-log-height.jsonl');
  const putAway = async () => {
    const open = await page.evaluate(() => { const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent); return b ? b.innerText : ''; }).catch(() => '');
    if (open.includes(HOOKS_DIALOG)) await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button', { hasText: /^Cancel$/ }).first().click({ timeout: 5000 }).catch(() => {});
  };
  const deny = async () => { await putAway(); await f.locator('.permission:not(.settled) .perm-actions > button[data-decision="deny"]').first().click(); };
  let id = '';
  let f = null;
  try {
    await k.standIn('Stand-in log height', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    await putAway();
    const c = await k.open();
    id = c.id;
    f = c.f;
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
    await theme('Default Dark Modern');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    await sleep(500);

    const before = await f.evaluate(readLog);
    check(near(before.innerWidth, WIDTH, 1), `the page is about ${WIDTH} pixels wide`, { width: before.innerWidth });
    check(near(before.client, before.innerHeight - before.head) && near(before.client, before.box),
      `before the turn the log is the page's height less its header (${before.innerHeight - before.head}px), with no scrollbar under it`, before);

    const echoed = await k.send(f, log, '[turn:echo] Ready.');
    const first0 = echoed && await until(async () => { const x = await f.evaluate(readLog); return x.status === 'idle' && /\bReady\./.test(await f.evaluate(() => document.getElementById('log').innerText)) ? x : null; }, 30000, 300);
    if (!check(!!first0, 'a first turn is answered', await f.evaluate(readLog))) return;
    check(near(first0.client, before.client) && near(first0.client, first0.box), 'after the first turn the log keeps its height, with no scrollbar under it', { before: before.client, now: first0 });

    const went = await k.send(f, log, `${TURN} tall=3000 many`);
    check(went && !!(await k.readIn(log, (w) => w.startsWith(TURN))), 'the message goes to the stand-in program', sentIn(log));
    const asks = (file) => async () => { const x = await f.evaluate(readLog); return x.card && x.card.text.includes(file) && x.card.view > 0 ? x : null; };
    const first = await until(asks(CAP.tallFile), 30000, 300);
    if (!check(!!first, 'the turn asks to run a long run of letters on a card', await f.evaluate(readLog))) return;
    check(near(first.client, before.client) && near(first.client, first.box), 'under the first card the log keeps its height, with no scrollbar under it', { before: before.client, now: first });

    await deny();
    const second = await until(asks(CAP.manyFile), 30000, 300);
    if (!check(!!second, 'once it is denied the turn asks to run the heredoc of 42 lines', await f.evaluate(readLog))) return;
    check(near(second.client, before.client) && near(second.client, second.box) && !second.sideways,
      'with the first command\'s row and its time line in the log, the log keeps its height and does not scroll sideways', { before: before.client, now: second });
    check(near(second.card.view, first.card.view), `so the second card's view is the first card's (${first.card.view}px)`, { first: first.card.view, second: second.card.view });

    await deny();
    const idle = await until(async () => { const x = await f.evaluate(readLog); return x.status === 'idle' && x.calls.length >= 2 ? x : null; }, 30000, 300);
    if (!check(!!idle, 'the turn ends once both are denied, a row with its time line for each command', await f.evaluate(readLog))) return;
    const lined = idle.calls.filter((x) => x.figures);
    check(lined.length >= 2 && lined.every((x) => x.right <= idle.right + 1 && x.whole && /cost /.test(x.figures)),
      'each command\'s time line, the cost among its figures, stays inside the log\'s column, each of its parts whole', { right: idle.right, calls: idle.calls });
    /* Whether a time line is too long for a column 393 pixels wide depends on the system's monospace font (on Windows
       the lines here fit on one line), so the column is narrowed to 240px for this reading, which no time line here
       fits on one line in any of those fonts, and given back its width after it. */
    await f.evaluate(() => document.body.style.setProperty('--dock', '240px'));
    const narrowed = await until(async () => { const x = await f.evaluate(readLog); return x.calls.filter((c) => c.figures).some((c) => c.lines >= 2) ? x : null; }, 5000, 200)
      || await f.evaluate(readLog);
    await f.evaluate(() => document.body.style.removeProperty('--dock'));
    const wrapped = narrowed.calls.filter((x) => x.figures);
    check(wrapped.some((x) => x.lines >= 2) && wrapped.every((x) => x.right <= narrowed.right + 1 && x.whole),
      'a time line too long for the column wraps between its parts, each part whole and inside the column', { right: narrowed.right, calls: narrowed.calls });

    for (const [name, idOf, kind, look] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((cls) => document.body.classList.contains(cls), kind)) || null, 15000, 200);
      await sleep(500);
      const x = await f.evaluate(readLog);
      check(near(x.client, before.client) && near(x.client, x.box) && !x.sideways, `after the turn the log keeps its height, with no scrollbar under it (${name})`, { before: before.client, now: x });
      await putAway();
      await pointerAway(page, f, until);
      const words = name === 'dark' ? 'Dark Modern' : name === 'light' ? 'Light Modern' : 'Default High Contrast';
      const opts = { features: ['claude-log-height'], part: EDITOR,
        expect: `A Claude Code chat tab about ${WIDTH} pixels wide in ${words}, an empty editor group beside it, scrolled to the end of the conversation. Near the top your message "${TURN} tall=3000 many"; under it the Bash row "Write numbered lines", its small grey time line (its times, 1s, "ctx 0%", "cost $0.010" and "stand-in-1") on one line, or, where the system's monospace font makes it too long for the column, on two lines with "stand-in-1" alone on the second, over a box of the heredoc's lines ("line 01 of the notes file" and on) with a thin scrollbar at its right and "The user refused this call." under it; then the reply's time line and "${CAP.done}", and the message box at the bottom. Nothing runs past the conversation's right edge or under the rail of buttons at its right, and there is no horizontal scrollbar at the foot of the conversation.` };
      if (look === 'claude-log-height-01-dark') await shot('claude-log-height-01-dark', opts);
      else if (look === 'claude-log-height-02-light') await shot('claude-log-height-02-light', opts);
      else await shot('claude-log-height-03-high-contrast', opts);
    }
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readLog };
