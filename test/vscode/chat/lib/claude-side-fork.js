// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * /fork on a Claude Code page in the side bar, as Claude Code's panel forks there, for test/vscode/chat/run.js on the
 * stand-in claude program writing its transcript as Claude Code does (helper/stand-in-turns/claude-side-fork.js: a
 * short reply, then a /rename and what it printed). The stand-in starts slowly (CLAUDE_STAND_IN_START_MS), so it
 * records the first message seconds after the page sent it, as a program slow to start does. Enter on the lit /fork row
 * of the side bar's page:
 *   where      the side bar shows the copy in place of the original, and no editor tab opens (chat/index.js, the page
 *              command fork from the side bar)
 *   the copy   still says "Session renamed to: Side name", what the /rename after the reply printed (fork.js goes on to
 *              a command's output); its reply, copied from the original, has no context share and no cost under it,
 *              though the original's has both (reply-figures.js, history.js); and its first message shows the time
 *              the original's shows, to the second; its header goes by the name the /rename gave, the stand-in having
 *              written the custom-title record Claude Code writes for a rename
 * In Dark Modern and Light Modern. The engine for new conversations, the theme and the channel setting are put back as
 * they were, and the side bar's conversation is closed.
 * The secondary side bar is left shown or closed as the step found it (lib/editor-room.js).
 */
const { NEW_IN_SIDEBAR } = require('./window');
const path = require('path');
const { kit, readMenu, litRow, STAND_IN } = require('./t1-menu');
const { SIDE_FORK } = require('../helper/stand-in-turns/claude-side-fork');
const { sideLeftAsFound } = require('./editor-room');

const SIDE = '#workbench\\.parts\\.auxiliarybar';
const VIEW = 'agentTower.chat.sidebarSecondary';
const WORDS = '[turn:claude-side-fork] Say one word';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);

/* In the page: its first message's time, its replies with the figures under each, and the lines a command printed. */
function readCopy(printed) {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const user = document.querySelector('#log > .msg.user');
  const replies = [...document.querySelectorAll('#log > .msg.reply')].filter((n) => !n.hidden).map((n) => ({
    words: text(n.querySelector('.md')).slice(0, 60),
    figs: [...n.querySelectorAll('.fig')].map((s) => [...s.classList].filter((c) => c !== 'fig').join(' ')),
    figText: [...n.querySelectorAll('.fig')].map(text).join(' | '),
  }));
  const log = document.getElementById('log');
  return { place: document.documentElement.dataset.place || '', conversation: document.body.dataset.conversation || '', status: document.body.dataset.status || '',
    firstTime: user ? text(user.querySelector('.time')) : '', replies, printed: !!log && log.innerText.includes(printed) };
}

/* t: { page, call, ext, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const engineWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("engine").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const engine = (v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg, vscode.ConfigurationTarget.Global); return true;', v);
  const log = path.join(root, 'claude-side-fork.jsonl');
  const current = async () => ((await ext('return api.test.sidebar();')) || {}).current || '';
  /* The frame of conversation `id`'s page whose webview lies over the side bar. */
  const inSide = (id, ms) => until(async () => {
    const area = await page.locator(SIDE).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$('#input')) || (await fr.evaluate(() => document.body.dataset.conversation || '')) !== id) continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms);
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in side fork', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_PROFILE: 't1-menu-picks', CLAUDE_STAND_IN_TRANSCRIPT: '1', CLAUDE_STAND_IN_START_MS: '2500' } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await engine('claude');
    await call(`await vscode.commands.executeCommand("${VIEW}.focus"); return true;`).catch(() => {});
    const before = await current();
    await call(NEW_IN_SIDEBAR);
    const orig = await until(async () => { const s = await current(); return s && s !== before ? s : null; }, 30000);
    const f = orig ? await inSide(orig, 30000) : null;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code',
      'with Claude Code for new conversations, New Conversation in Side Bar shows a Claude Code conversation in the secondary side bar', await ext('return api.test.sidebar();'))) return;

    const went = await k.send(f, log, WORDS, 30000);
    check(went, 'the message goes to the stand-in program', WORDS);
    const done = await until(async () => {
      const x = await f.evaluate(readCopy, SIDE_FORK.printed);
      return x.status === 'idle' && x.replies.some((r) => r.words === SIDE_FORK.reply && r.figs.length) ? x : null;
    }, 60000, 300);
    if (!check(!!done, 'the turn ends with the reply and its figures under it', await f.evaluate(readCopy, SIDE_FORK.printed))) return;
    const mine = done.replies.find((r) => r.words === SIDE_FORK.reply);
    check(mine.figs.includes('contextShare') && mine.figs.includes('cost'), 'in the original the reply shows the context share and the cost the turn ran with', mine);

    const tabsBefore = ((await k.tabs()) || []).map((x) => x.id);
    const fork = await k.menuFor(f, '/fork', (x) => x.open && (litRow(x) || {}).name === '/fork', 15000);
    if (!check(!!fork, '"/fork" lights the page\'s /fork in the side bar', fork || await f.evaluate(readMenu))) return;
    await f.press('#input', 'Enter');
    const copy = await until(async () => { const s = await current(); return s && s !== orig ? s : null; }, 30000, 200);
    if (!check(!!copy, 'Enter on /fork shows the copy in the side bar in place of the original, as Claude Code\'s panel forks there', await ext('return api.test.sidebar();'))) return;
    const tabsAfter = ((await k.tabs()) || []).map((x) => x.id);
    check(tabsAfter.length === tabsBefore.length && tabsAfter.every((x) => tabsBefore.includes(x)), 'and no editor tab opens for the copy', { before: tabsBefore, after: tabsAfter });
    const cf = await inSide(copy, 30000);
    if (!check(!!cf, 'the copy\'s page is the one in the side bar', copy)) return;
    const c = await until(async () => { const x = await cf.evaluate(readCopy, SIDE_FORK.printed); return x.printed && x.replies.length ? x : null; }, 30000, 300)
      || await cf.evaluate(readCopy, SIDE_FORK.printed);
    check(c.place === 'sidebar' && c.conversation === copy, 'the copy\'s page says it is in the side bar', { place: c.place, conversation: c.conversation });
    check(c.printed, `the copy still says "${SIDE_FORK.printed}", what the /rename after the reply printed`, c);
    const theirs = c.replies.find((r) => r.words === SIDE_FORK.reply);
    check(!!theirs && !theirs.figs.includes('contextShare') && !theirs.figs.includes('cost'),
      'the copy\'s reply, copied from the original, shows no context share and no cost: the copy made no such call', theirs || c.replies);
    check(!!done.firstTime && c.firstTime === done.firstTime, 'the copy\'s first message shows the time the original\'s shows', { original: done.firstTime, copy: c.firstTime });
    const headTitle = () => cf.evaluate(() => { const t = document.querySelector('#pageHead .title-inner, #pageHead .page-title'); return t ? t.textContent.trim() : ''; });
    const named = await until(async () => { const x = await headTitle(); return x.startsWith(SIDE_FORK.name) ? x : null; }, 15000, 300) || await headTitle();
    check(named.startsWith(SIDE_FORK.name), `the copy's header goes by "${SIDE_FORK.name}", the name the /rename gave the conversation`, named);

    for (const [name, id, kind] of THEMES) {
      await theme(id);
      await until(async () => (await cf.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      const look = { features: ['claude-side-fork'], part: SIDE,
        expect: `The secondary side bar in ${name === 'dark' ? 'Dark Modern' : 'Light Modern'} showing the copy that /fork made of the conversation, its header's title starting with "${SIDE_FORK.name}": the message "${WORDS}" with its time, the reply "${SIDE_FORK.reply}" with its time and duration and no "ctx" or "cost" figure after them, the /rename message, and the grey line "${SIDE_FORK.printed}". The message box is empty. No editor tab for the copy, no red error card.` };
      if (name === 'dark') await shot('claude-side-fork-01-copy-dark', look);
      else await shot('claude-side-fork-02-copy-light', look);
    }
  } finally {
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await k.putBack(was);
    await theme(themeWas);
    await engine(engineWas).catch(() => {});
  }
}

module.exports = { run: sideLeftAsFound(run), readCopy };
