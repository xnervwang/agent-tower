// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * /clear with words in a Claude Code conversation that has had no reply, for test/vscode/chat/run.js, on the stand-in
 * claude program (helper/claude-stand-in.js), set as a channel in agentTower.chat.claude.channels, in Dark Modern and
 * in Light Modern: a new conversation takes the tab's place, none of the words is sent, and its page shows the /clear
 * as your message and under it, in the conversation, only "The text after /clear wasn’t sent.", as the Claude Code
 * panel does when there is no earlier session to name (src/host/claude-clear.js, view-model ui.cleared): a note, a
 * short
 * dash and its words at 12/13 of the chat's size, with a line height of 1.5, in the quiet ink, 20px in, with no time;
 * nothing over the message box. The /clear message offers no Fork or rewind. The new page has the keyboard in its
 * message box, as the Claude Code panel's box keeps it after /clear. A bare /clear in the sidebar's conversation
 * leaves the view a new one with the keyboard in its box too. The channel setting, the agent of new conversations,
 * the theme and the tabs are put back.
 */
const path = require('path');
const { kit, readMenu, sentIn, EDITOR } = require('./t1-menu');
const { sideLeftAsFound } = require('./editor-room');
const { sleep } = require('./window');

const NOTE_EMPTY = 'The text after /clear wasn’t sent.';
const THEMES = [['Dark Modern', 'dark', 'hello there'], ['Light Modern', 'light', 'good morning']];

/* In the page: the note under the /clear in the log and its computed style, the /clear message, the line over the
   message box, and the inks the note is compared with. */
function noteLook() {
  const n = document.querySelector('#log .notice.cleared-note');
  const users = [...document.querySelectorAll('#log .msg.user')];
  const probe = (css) => { const s = document.createElement('span'); s.style.cssText = css; (document.getElementById('log') || document.body).append(s); const c = getComputedStyle(s).color; s.remove(); return c; };
  const cs = n ? getComputedStyle(n) : null;
  const dash = n ? getComputedStyle(n, '::before') : null;
  const over = document.getElementById('note');
  const user = users[users.length - 1] || null;
  const ub = user ? user.querySelector('.user-box').getBoundingClientRect() : null, nb = n ? n.getBoundingClientRect() : null;
  return { text: n ? (n.querySelector('.notice-text') || n).textContent : '', font: cs ? parseFloat(cs.fontSize) : 0, weight: cs ? cs.fontWeight : '', color: cs ? cs.color : '',
    line: cs ? parseFloat(cs.lineHeight) : 0, padLeft: cs ? parseFloat(cs.paddingLeft) : 0, padTop: cs ? parseFloat(cs.paddingTop) : 0,
    dash: dash ? { content: dash.content, width: parseFloat(dash.width), left: parseFloat(dash.left), line: parseFloat(dash.borderTopWidth) } : null,
    timeShown: !!n && [...n.querySelectorAll('.time, .elapsed')].some((e) => !e.hidden && e.getClientRects().length > 0),
    users: users.map((u) => (u.querySelector('.bubble') || u).textContent), after: !!(ub && nb && nb.top >= ub.bottom - 0.5), gap: ub && nb ? nb.top - ub.bottom : null,
    cmd: user && user.querySelector('.sent-cmd[data-command-name]') ? user.querySelector('.sent-cmd[data-command-name]').textContent : '',
    menu: !!user && [...user.querySelectorAll('.user-actions button')].some((b) => !b.hidden),
    over: over && !over.hidden && over.getClientRects().length ? over.textContent : '',
    chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    quiet: probe('color:var(--at-ink-quiet)'), warning: probe('color:var(--vscode-editorWarning-foreground)'),
    theme: document.body.classList.contains('vscode-light') ? 'light' : document.body.classList.contains('vscode-dark') ? 'dark' : '' };
}

/* In the page: whether it has the keyboard, and whether its message box does. */
const boxFocused = () => ({ has: document.hasFocus(), box: document.activeElement === document.getElementById('input'), at: document.activeElement ? document.activeElement.tagName.toLowerCase() : '' });

/* The sidebar's chat page and its conversation, other than `not`; null when it has none. */
async function sidePage(page, not = '') {
  for (const f of page.frames()) {
    try {
      const id = await f.evaluate(() => (document.documentElement.dataset.place === 'sidebar' && document.getElementById('input') ? document.body.dataset.conversation || '' : null));
      if (id && id !== not) return { f, id };
    } catch (_) { /* not ready */ }
  }
  return null;
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const conf = () => call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const put = (v) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', v === undefined ? null : v);
  const themeWas = await conf();
  const engineWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.engine").globalValue;');
  const log = path.join(root, 'claude-clear-empty.jsonl');
  const ids = [];
  try {
    await k.standIn('Stand-in clear empty', 't1-menu-picks', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    for (const [theme, kind, words] of THEMES) {
      await put(theme);
      const a = await k.open();
      if (a.id) ids.push(a.id);
      if (!check(!!a.f, `${theme}: New Claude Code Conversation opens a chat page in a tab of its own`, a.id)) continue;
      const inTheme = await until(async () => ((await a.f.evaluate(noteLook)).theme === kind) || null, 20000, 200);
      check(!!inTheme, `${theme}: the page is in the ${kind} theme`, await a.f.evaluate(noteLook));
      const known = ((await k.tabs()) || []).map((x) => x.id);
      await a.f.click('#input');
      await a.f.fill('#input', `/clear ${words}`);
      await a.f.press('#input', 'Enter');
      const next = await until(async () => { const x = ((await k.tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      const nf = next ? await until(() => k.pageOf(next), 30000) : null;
      if (next) ids.push(next);
      if (!check(!!nf, `${theme}: /clear ${words}, with no reply in the conversation, opens a new conversation in the tab's place`, next)) continue;
      const look = await until(async () => { const x = await nf.evaluate(noteLook); return x.text ? x : null; }, 15000, 100);
      check(!!look && look.text === NOTE_EMPTY, `${theme}: the new page says "${NOTE_EMPTY}" in the conversation, and not that the earlier session is named after the words, as the Claude Code panel does with no reply`, look);
      if (look) console.log(`  note  ${theme}: the note is ${look.font}px, weight ${look.weight}, ink ${look.color} (quiet ink ${look.quiet}, warning ink ${look.warning})`);
      const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 0.5;
      check(!!look && look.users.length === 1 && look.users[0] === `/clear ${words}` && look.cmd === '/clear' && look.after,
        `${theme}: over the note the page shows the /clear you typed as your message, its name in the command font`, look);
      check(!!look && near(look.font, look.chat * 12 / 13) && near(look.line, look.font * 1.5) && look.weight === '400' && look.color === look.quiet && look.color !== look.warning && near(look.padLeft, 20) && near(look.padTop, 5),
        `${theme}: the note's words are ${look ? (look.chat * 12 / 13).toFixed(1) : 12}px with a line height of 1.5, weight 400, in the quiet ink, 20px in with 5px over them`, look);
      check(!!look && !!look.dash && near(look.dash.width, 7) && near(look.dash.left, 3) && look.dash.line > 0 && !look.timeShown, `${theme}: a short dash 7px long 3px in is before them, and no time`, look);
      check(!!look && near(look.gap, 14.5), `${theme}: the note starts 14.5px under the box of the /clear message, as the panel's line there`, look && look.gap);
      check(!!look && look.over === '' && !look.menu, `${theme}: nothing over the message box, and the /clear message offers no Fork or rewind`, look);
      check(!sentIn(log).some((m) => JSON.stringify(m).includes(words)), `${theme}: the words after /clear are not sent to the program`, sentIn(log));
      const menu = await nf.evaluate(readMenu);
      check(menu.input === '' && menu.status !== 'working', `${theme}: the new page's box is empty and no turn runs in it`, { log: menu.log.slice(0, 200), input: menu.input, status: menu.status });
      const focused = await until(async () => { const x = await nf.evaluate(boxFocused); return x.has && x.box ? x : null; }, 5000, 100) || await nf.evaluate(boxFocused);
      check(focused.has && focused.box, `${theme}: the new page has the keyboard in its message box, as the Claude Code panel's box keeps it after /clear`, focused);
      if (look) {
        const o = { features: ['claude-clear-empty'], part: EDITOR,
          expect: `A new Claude Code chat tab in ${theme}: at the top of the conversation your message "/clear ${words}" in its filled box, "/clear" in bold fixed-width letters, and under it a small grey line with a short dash before it: "${NOTE_EMPTY}".`,
          avoid: 'No "It’s now the name of the earlier session in Session history." after that line, no yellow line over the message box, no time before the grey line, and no reply.' };
        if (kind === 'dark') await shot('claude-clear-empty-01-dark', o);
        else await shot('claude-clear-empty-02-light', o);
      }
    }
    /* A bare /clear in the sidebar's conversation: the view's new one has the keyboard in its box. */
    await call('await vscode.workspace.getConfiguration().update("agentTower.chat.engine", "claude", vscode.ConfigurationTarget.Global); return true;');
    await call('await vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar"); return true;');
    /* The view may build its page again as the new conversation starts: the box is found again until it takes the
       words. */
    let side = null;
    for (let i = 0; i < 5; i++) {
      side = await until(() => sidePage(t.page), 30000, 300);
      if (!side) break;
      try { await side.f.click('#input'); await side.f.fill('#input', '/clear'); await side.f.press('#input', 'Enter'); break; } catch (e) { console.log(`  note  the sidebar's page went away under the click (${e.message.split('\n')[0]}); found again`); side = null; await sleep(500); }
    }
    if (check(!!side, "the sidebar's view shows a new Claude Code conversation, and /clear goes into its box", null)) {
      const next = await until(() => sidePage(t.page, side.id), 30000, 300);
      if (check(!!next, "a bare /clear in the sidebar's conversation leaves the view a new conversation", side.id)) {
        const focused = await until(async () => { const x = await next.f.evaluate(boxFocused); return x.has && x.box ? x : null; }, 5000, 100) || await next.f.evaluate(boxFocused);
        check(focused.has && focused.box, "and the view's new page has the keyboard in its message box", focused);
      }
    }
  } finally {
    for (const id of ids) await k.close(id).catch(() => {});
    await call('await vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation"); return true;').catch(() => {});
    await call('await vscode.workspace.getConfiguration().update("agentTower.chat.engine", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', engineWas === undefined ? null : engineWas).catch(() => {});
    await put(themeWas).catch(() => {});
    await k.putBack(was);
  }
}

module.exports = { run: sideLeftAsFound(run) };
