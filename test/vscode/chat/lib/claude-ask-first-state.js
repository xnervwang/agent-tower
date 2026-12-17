// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A request that comes before the conversation's first message, as the Claude Code panel's new look shows one, for
 * test/vscode/chat/run.js on the stand-in claude program inside helper/claude-ask-first.js, which asks about a Bash call
 * once the program has answered initialize, the model running auto mode (stand-in-profiles/t2-cards-auto.js):
 *   Dark Modern    the card says under its command what the call says it does, in the quiet ink the card's other
 *                  quiet words take; the conversation does not run: the message box says "Ask Claude" with the send
 *                  button and no stop button, and no working line shows; the status bar says the conversation needs
 *                  the user; the empty page, its mark and its words, stays over the card and ends at the card's top;
 *                  the pixel figure on the card's top edge (media/claude-perch.js) is the card's, not a row: right
 *                  before it, hidden from a screen reader, taking no pointer, as the panel's figure is outside its
 *                  list of messages
 *   Light Modern   the same
 *   No             in the frame the card is answered, the card staying in the log as a row, the auto mode line and the
 *                  empty page and the card's figure go, though the program writes nothing and no other row comes; the
 *                  conversation still does not run, and the status bar no longer says it needs the user
 * Every length within half a pixel, colours as the page works out its own. The line's closed state an earlier step kept
 * is cleared first and put back after; the channel setting and the theme are put back.
 */
const path = require('path');
const { helpers } = require('./window');
const T2 = require('./t2-cards');
const { ASK } = require('../helper/claude-ask-first');
const PM = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'media', 'claude-permission-mode.js'));

const ASK_FIRST = path.join(__dirname, '..', 'helper', 'claude-ask-first.js');
const CHANNEL = 'Stand-in ask first state';
const PROFILE = 't2-cards-auto';

/* In the page: the open card, its command's box and the line under it, with the colour the card's quiet ink works out
   to; the message box and its buttons, the working line, the auto mode line; the empty page and its parts. */
function readState() {
  const r = (e) => { if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, height: b.height }; };
  /* The pixel figure on the open card's top edge (media/claude-perch.js), which is the card's and no row of its own. */
  const perchOf = (c) => {
    const p = document.querySelector('#log > .cc-perch');
    if (!p) return null;
    return { before: !!c && c.previousElementSibling === p, hidden: p.getAttribute('aria-hidden') === 'true', pointer: getComputedStyle(p).pointerEvents,
      off: p.dataset.off || '', cut: p.querySelector('.cc-perch-stage') ? p.querySelector('.cc-perch-stage').hasAttribute('data-cut') : null };
  };
  const card = [...document.querySelectorAll('#log .permission')].find((c) => !c.hidden) || null;
  const open = card && !card.classList.contains('settled') ? card : null;
  const desc = open ? open.querySelector(':scope > .perm-desc') : null;
  let quiet = '';
  if (open) {
    const probe = document.createElement('span');
    probe.style.color = 'var(--cc-quiet)';
    open.append(probe);
    quiet = getComputedStyle(probe).color;
    probe.remove();
  }
  const welcome = document.getElementById('welcome');
  const status = document.getElementById('status');
  const line = document.querySelector('#composer > .cl-mode-line');
  return {
    rows: [...document.getElementById('log').children].filter((e) => e.id !== 'status' && e.id !== 'queued' && !e.hidden && !e.classList.contains('cc-perch')).map((e) => e.className),
    perch: perchOf(open),
    card: r(open), box: open ? r(open.querySelector(':scope > .perm-what.mono')) : null,
    desc: desc ? { text: desc.textContent, shown: !desc.hidden && desc.getClientRects().length > 0, top: desc.getBoundingClientRect().top, color: getComputedStyle(desc).color, quiet } : null,
    placeholder: document.getElementById('input').placeholder,
    send: !document.getElementById('send').hidden, stop: !document.getElementById('stop').hidden,
    status: { hidden: status.hidden, text: status.textContent },
    line: !!line && line.getClientRects().length > 0,
    welcome: { className: welcome.className, box: r(welcome), words: r(welcome.querySelector('.welcome-words')), mark: r(welcome.querySelector('.wordmark')),
      text: (welcome.querySelector('.welcome-words > p') || {}).textContent || '' },
    dark: document.body.classList.contains('vscode-dark'), light: document.body.classList.contains('vscode-light'),
  };
}

/* In the page: clicks No on the open card and resolves, in the frame after the card is answered, with what the page
   shows then (the card's class changes as the page fills it with the answer). */
function denyAndRead() {
  return new Promise((resolve) => {
    const card = document.querySelector('#log .permission:not(.settled)');
    if (!card) { resolve(null); return; }
    const watch = new MutationObserver(() => {
      if (!card.classList.contains('settled')) return;
      watch.disconnect();
      requestAnimationFrame(() => {
        const line = document.querySelector('#composer > .cl-mode-line');
        resolve({ rows: [...document.getElementById('log').children].filter((e) => e.id !== 'status' && e.id !== 'queued' && !e.hidden && !e.classList.contains('cc-perch')).map((e) => e.className),
          perch: !!document.querySelector('#log > .cc-perch'),
          line: !!line && line.getClientRects().length > 0, welcome: document.getElementById('welcome').className });
      });
    });
    watch.observe(card, { attributes: true, attributeFilter: ['class'] });
    card.querySelector('.perm-actions > button[data-decision="deny"]').click();
  });
}

const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
const askAlone = (x) => !!x && x.rows.length === 1 && /^permission$/.test(x.rows[0]) && !!x.card;
/* The empty page over the card, ending at its top, its mark and words above it. */
const overCard = (x) => !!x.card && !/\blog-has-rows\b/.test(x.welcome.className) && /\basks-room\b/.test(x.welcome.className) && !!x.welcome.box && !!x.welcome.mark && !!x.welcome.words
  && near(x.welcome.box.bottom, x.card.top) && x.welcome.words.bottom <= x.card.top + 0.5 && x.welcome.mark.height > 0;
const idle = (x) => x.placeholder === 'Ask Claude' && x.send && !x.stop && x.status.hidden && !/Waiting for you/.test(x.status.text);

/* t: { page, call, check, shot, until, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, frameWith, root } = t;
  const { setting } = helpers(call);
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const needsYou = () => page.evaluate(() => [...document.querySelectorAll('.statusbar-item')].some((e) => /conversations? needs? you/.test(e.textContent)));
  const log = path.join(root, 'claude-ask-first-state.jsonl');
  const asks = path.join(root, 'claude-ask-first-state-asks.jsonl');
  /* The lines closed on this computer, as the extension keeps them (chat/src/host/claude-mode-line-kept.js): cleared
     for this step and put back after it. */
  const kept = await call(`const fs = require("fs"), path = require("path");
    const e = vscode.extensions.getExtension("xnervwang.agent-tower");
    const K = require(path.join(e.extensionPath, "chat", "src", "host", "claude-mode-line-kept.js"));
    const file = K.fileOf();
    let text = null;
    try { text = fs.readFileSync(file, "utf8"); } catch (_) { return { file, text: null }; }
    fs.writeFileSync(file, "{}\\n");
    return { file, text };`);
  let id = '';
  try {
    /* The line's closed state in the pages' own storage, cleared on a first page, which also trusts the folder. */
    const first = await T2.open(t, { channel: `${CHANNEL} (clear)`, profile: PROFILE });
    if (!first) return;
    await first.f.evaluate((keys) => { for (const k of keys) localStorage.removeItem(k); }, Object.values(PM.KEYS));
    /* A new conversation starts in the mode used last (chat/src/host/claude-settings.js), which an earlier step may have
       left other than Auto: the first page picks Auto, as the user would, and the program on it takes it. */
    await first.f.selectOption('#mode', 'auto');
    const picked = await until(() => first.f.evaluate(() => (document.getElementById('mode').value === 'auto' && !!document.querySelector('#composer > .cl-mode-line')) || null), 15000, 100);
    check(!!picked, 'Auto picked on the first page, its line shows, for the conversation the step opens to start in it', await first.f.evaluate(() => document.getElementById('mode').value));
    await first.close();

    await theme('Default Dark Modern');
    await setting('agentTower.chat.claude.channels', [{ name: CHANNEL, program: process.execPath, args: [ASK_FIRST, T2.STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_PROFILE: PROFILE, CLAUDE_ASK_FIRST_LOG: asks } }]);
    const known = ((await tabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
    id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
    const f = id ? await frameWith(page, '#input', 30000, id) : null;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', `New Claude Code Conversation opens a Claude Code chat tab on the ${CHANNEL} channel`, id)) return;

    const ready = (x) => askAlone(x) && !!x.desc && x.desc.shown && x.line && overCard(x);
    const x = await until(async () => { const y = await f.evaluate(readState); return y.dark && ready(y) ? y : null; }, 30000, 300) || await f.evaluate(readState);
    if (!check(askAlone(x), 'before any message the program asks to run its Bash command, its card alone in the log', x.rows)) return;
    check(!x.perch || (x.perch.before && x.perch.hidden && x.perch.pointer === 'none'),
      'the figure on the card\'s top edge, if drawn, stands right before the card, hidden from a screen reader and taking no pointer, as the panel\'s', x.perch);
    check(!!x.desc && x.desc.shown && x.desc.text === ASK.input.description && !!x.box && x.desc.top >= x.box.bottom - 0.5,
      `under the command's box the card says what the call says it does: "${ASK.input.description}"`, { desc: x.desc, box: x.box });
    check(!!x.desc && !!x.desc.quiet && x.desc.color === x.desc.quiet, 'in the card\'s quiet ink, as the theme works it out', x.desc);
    check(idle(x), 'the conversation does not run: the box says "Ask Claude" beside the send button, no stop button and no working line',
      { placeholder: x.placeholder, send: x.send, stop: x.stop, status: x.status });
    /* The status bar's entry is the extension host's, which counts the conversations that need the user on its own
       pass over them (src/views.js paintConversations), after the page has drawn the card: it is waited for. */
    const told = await until(async () => ((await needsYou()) ? true : null), 15000, 200);
    check(!!told, 'the status bar says a conversation needs the user',
      await page.evaluate(() => [...document.querySelectorAll('.statusbar-item')].map((e) => e.textContent.trim()).filter((s) => /conversation/i.test(s))));
    check(overCard(x), 'the empty page, its mark and its words, stays over the card and ends at the card\'s top', { welcome: x.welcome, card: x.card });
    check(x.line, 'the auto mode line stays at the top of the message box');
    await shot('claude-ask-first-state-01-dark', { features: ['claude-ask-first-state'], part: T2.EDITOR,
      expect: `A Claude Code chat tab in Dark Modern with no message in it. At the top the empty page: the Claude Code mark and "Claude Code", and under them "${x.welcome.text.trim()}", all above the card. Under them a card "Allow this bash command?" whose box holds "echo abcdefghij…" over many lines, and right under the box, in grey, "${ASK.input.description}", then the answers. Under the card the message box with the auto mode line at its top, the box reading "Ask Claude", the round send button at its right. Not: a stop button, "Queue another message…", "Waiting for you to allow or deny a request", the mark or its words under the card.` });

    await theme('Default Light Modern');
    const lit = await until(async () => { const y = await f.evaluate(readState); return y.light && ready(y) ? y : null; }, 15000, 200) || await f.evaluate(readState);
    check(lit.light && !!lit.desc && lit.desc.shown && lit.desc.color === lit.desc.quiet && lit.desc.color !== x.desc.color,
      'in Light Modern the line under the command is the light theme\'s quiet ink', { dark: x.desc && x.desc.color, light: lit.desc });
    check(idle(lit) && overCard(lit), 'and the conversation does not run, the empty page over the card', { welcome: lit.welcome, card: lit.card, placeholder: lit.placeholder });
    await shot('claude-ask-first-state-02-light', { features: ['claude-ask-first-state'], part: T2.EDITOR,
      expect: `The same Claude Code chat tab in Light Modern: the Claude Code mark and its words at the top above the card, the card with "${ASK.input.description}" in grey under its command's box, the message box reading "Ask Claude" with the send button. Not: a stop button, the mark under the card.` });

    /* No: the helper keeps the answer from the program, which writes nothing, so no row comes after it. */
    const at = await f.evaluate(denyAndRead);
    check(!!at && at.rows.length === 1 && /\bsettled\b/.test(at.rows[0]) && !at.perch && !at.line && /\blog-has-rows\b/.test(at.welcome),
      'in the frame the card is answered, the card staying as a row, its figure, the auto mode line and the empty page go, with no other row', at);
    const answered = await until(() => {
      let text = '';
      try { text = require('fs').readFileSync(asks, 'utf8'); } catch (_) { return null; }
      const a = text.split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((l) => l.answered);
      return a ? a.answered : null;
    }, 15000, 200);
    check(!!answered && answered.response && answered.response.behavior === 'deny', 'No answers the request of the program that asked, as a denial', answered);
    const after = await until(async () => { const y = await f.evaluate(readState); return idle(y) && !(await needsYou()) ? y : null; }, 15000, 200) || await f.evaluate(readState);
    check(idle(after), 'answered, the conversation still does not run', { placeholder: after.placeholder, send: after.send, stop: after.stop, status: after.status });
    check(!(await needsYou()), 'and the status bar no longer says it needs the user');
    await shot('claude-ask-first-state-03-answered-light', { features: ['claude-ask-first-state'], part: T2.EDITOR,
      expect: `The Claude Code chat tab in Light Modern after No: at the top one row "Permission Bash ${ASK.input.description}" with the command under it and "Denied" in red. Under it empty space down to the message box, which reads "Ask Claude" with the send button and no auto mode line over it. Not: the Claude Code mark or "What to do first?", a stop button, "Queue another message…".` });
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) {
      await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => {});
      await until(async () => (((await tabs()) || []).some((x) => x.id === id) ? null : true), 10000, 200);
    }
    await setting('agentTower.chat.claude.channels', was === undefined ? null : was).catch(() => {});
    if (kept && kept.text !== null) await call('require("fs").writeFileSync(arg[0], arg[1]); return true;', [kept.file, kept.text]).catch(() => {});
  }
}

module.exports = { run, readState };
