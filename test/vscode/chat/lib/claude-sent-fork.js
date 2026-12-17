// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A sent slash command and /fork picked from the menu as Claude Code's panel has them, for test/vscode/chat/run.js on
 * the stand-in claude program (profile t1-menu-picks, writing its transcript as Claude Code does), in Dark Modern and
 * Light Modern (media/chat.js userWords and the slash menu's pick, media/page-extras.js, claude-sent-command.css):
 *   the name   the message "/init" sent from the menu starts with its name in the command font: the editor's font at
 *              weight 600, nine tenths of the chat font, with 2px after it, the message's other words as before; the
 *              message marks one name, not a second one drawn over the first
 *   /fork      Enter on the lit /fork row forks the whole conversation at once: the box is left empty, not holding
 *              "/fork ", and the copy opens in a tab of its own
 *   /fork <words>  typed in full in the copy and sent: a copy of the copy opens with the words in its message box, not
 *              sent, as Claude Code's panel puts them in the new copy's box
 * Each size within half a pixel. The channel setting, the theme and the tabs are put back as they were.
 */
const path = require('path');
const { kit, readMenu, litRow, sentIn, STAND_IN, EDITOR } = require('./t1-menu');

const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);
/* The words typed after /fork in the copy. */
const MORE = 'Say one more word';
const near = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 0.5;

/* In the page: the name of the last message of yours that starts with one, its font, and what the panel's command font
   resolves to in this theme, read from a probe given that font. */
function readName() {
  const users = [...document.querySelectorAll('#log .msg.user')];
  const user = users[users.length - 1] || null;
  const name = user ? user.querySelector('.sent-cmd[data-command-name]') : null;
  const probe = document.createElement('span');
  probe.style.font = '600 calc(var(--vscode-chat-font-size, 13px) * .9) / 1 var(--vscode-editor-font-family, monospace)';
  (user || document.body).append(probe);
  const want = getComputedStyle(probe);
  const exp = { size: parseFloat(want.fontSize), family: want.fontFamily, weight: want.fontWeight };
  probe.remove();
  if (!name) return { found: false, exp, words: user ? user.textContent : '' };
  const c = getComputedStyle(name);
  const body = getComputedStyle(name.parentElement);
  return { found: true, exp, words: name.textContent, command: name.dataset.commandName, names: user.querySelectorAll('[data-command-name]').length,
    size: parseFloat(c.fontSize), family: c.fontFamily, weight: c.fontWeight,
    after: parseFloat(c.marginInlineEnd), bodySize: parseFloat(body.fontSize), chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13 };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-sent-fork.jsonl');
  const opened = [];
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in sent fork', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_PROFILE: 't1-menu-picks', CLAUDE_STAND_IN_TRANSCRIPT: '1' } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    if (c.id) opened.push(c.id);
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;

    const lit = await k.menuFor(f, '/ini', (x) => x.open && (litRow(x) || {}).name === '/init', 30000);
    if (!check(!!lit, '"/ini" lights /init, the program\'s command', lit || await f.evaluate(readMenu))) return;
    const before = sentIn(log).length;
    await f.press('#input', 'Enter');
    const went = await k.readIn(log, (w) => w === '/init', 15000);
    check(!!went && sentIn(log).length > before, 'Enter sends /init to the program', sentIn(log).slice(before));
    /* The turn's last reply, so that /fork below does not meet a turn still running. */
    const idle = await until(async () => (await f.evaluate(() => document.body.dataset.status === 'idle' && !!document.querySelector('#log .msg.user')
      && document.getElementById('log').innerText.includes('All three calls ran.'))) || null, 60000, 300);
    if (!check(!!idle, 'the turn for /init ends', await f.evaluate(() => document.body.innerText.slice(-300)))) return;

    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      const n = await until(async () => { const x = await f.evaluate(readName); return x.found ? x : null; }, 10000, 200) || await f.evaluate(readName);
      if (!check(n.found && n.words === '/init' && n.command === 'init' && n.names === 1, `the message "/init" starts with its name in a span of its own, drawn once (${name})`, n)) continue;
      check(n.weight === '600' && n.family === n.exp.family && near(n.size, n.exp.size) && near(n.size, n.chat * 0.9) && near(n.after, 2),
        `the name is in the panel's command font: the editor's font at 600, ${n.exp.size}px (nine tenths of the chat font ${n.chat}px), 2px after it (${name})`, n);
      check(n.bodySize > n.size + 0.5, `the message's other words keep the message's size, larger than the name (${name})`, { name: n.size, message: n.bodySize });
      const look = { features: ['claude-sent-fork'], part: EDITOR,
        expect: `A Claude Code chat tab in ${name === 'dark' ? 'Dark Modern' : 'Light Modern'}: the message "/init" in its band, drawn bold in the editor's fixed-width font and a little smaller than the reply's words under it, which are in the normal font. The name is not in the normal font and not the same size as the reply. No red error card.` };
      if (name === 'dark') await shot('claude-sent-fork-01-name-dark', look);
      else await shot('claude-sent-fork-02-name-light', look);
    }

    const tabsBefore = ((await k.tabs()) || []).map((x) => x.id);
    const fork = await k.menuFor(f, '/fork', (x) => x.open && (litRow(x) || {}).name === '/fork', 15000);
    if (!check(!!fork, '"/fork" lights the page\'s /fork', fork || await f.evaluate(readMenu))) return;
    await f.press('#input', 'Enter');
    const box = await until(async () => { const x = await f.evaluate(readMenu); return !x.open ? x : null; }, 5000, 100) || await f.evaluate(readMenu);
    check(box.input === '' && !box.open, 'Enter on /fork leaves the box empty and closes the menu, not "/fork " in the box', { box: box.input, open: box.open });
    const copy = await until(async () => { const x = ((await k.tabs()) || []).find((y) => !tabsBefore.includes(y.id)); return x ? x.id : null; }, 30000, 300);
    if (copy) opened.push(copy);
    check(!!copy, 'and the copy of the conversation opens in a tab of its own at once, as Claude Code\'s panel forks the session picked from its menu', { before: tabsBefore, now: await k.tabs() });
    if (copy) {
      const cf = await until(() => k.pageOf(copy), 30000);
      if (cf) await until(async () => (await cf.evaluate(() => !!document.querySelector('#log .msg.user')) || null), 20000, 300);
      await shot('claude-sent-fork-03-copy', { features: ['claude-sent-fork'], part: EDITOR,
        expect: 'A Claude Code chat tab in Light Modern, the copy that /fork made: its title ends in "(fork)", it shows the message "/init" and the replies under it ending in "All three calls ran.", and its message box is empty. The box does not hold "/fork". No red error card.' });
    }
    const cf = copy ? await until(() => k.pageOf(copy), 30000) : null;
    if (cf) {
      const tabsNow = ((await k.tabs()) || []).map((x) => x.id);
      const sentBefore = sentIn(log).length;
      await cf.fill('#input', `/fork ${MORE}`);
      await sleep(300);
      if ((await cf.evaluate(readMenu)).open) await cf.press('#input', 'Escape');
      await cf.press('#input', 'Enter');
      const second = await until(async () => { const x = ((await k.tabs()) || []).find((y) => !tabsNow.includes(y.id)); return x ? x.id : null; }, 30000, 300);
      if (second) opened.push(second);
      const sf = second ? await until(() => k.pageOf(second), 30000) : null;
      const held = sf ? (await until(async () => ((await sf.inputValue('#input')) === MORE ? MORE : null), 15000, 200)) || await sf.inputValue('#input') : '';
      await sleep(1500);
      const ran = sf ? await sf.evaluate((w) => [...document.querySelectorAll('#log .msg.user')].some((n) => n.textContent.includes(w)), MORE) : null;
      const heard = sentIn(log).slice(sentBefore);
      check(!!second && held === MORE && ran === false && !heard.includes(MORE),
        `"/fork ${MORE}" opens a copy of the copy with "${MORE}" in its message box, not sent, as Claude Code's panel puts the words in the new copy's box`,
        { second, held, ran, heard });
    }
  } finally {
    for (const id of opened.reverse()) await k.close(id);
    await k.putBack(was);
    await theme(themeWas);
  }
}

module.exports = { run, readName };
