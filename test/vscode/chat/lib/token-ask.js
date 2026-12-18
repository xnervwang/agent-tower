// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ask for a token mode on the chat pages, for test/vscode/chat/run.js on the fake backend (src/token-choice.js
 * pageAsk, chat/src/host/token-ask.js, chat/media/token-ask.js). The run leaves the ask off (chat/index.js tokenAskOn);
 * this step turns it on and records the mode as still to be picked, as on a first install. A Claude Code page on the
 * stand-in claude program, a Codex page on the stand-in app-server and an OpenCode page open, and none of them asks
 * anything, in a notification or on the page. The Claude Code page's first message has every chat page of the window
 * ask over its message box, "Choose which Agent Tower features run", with Learn More, Not now and Choose a Mode...,
 * taking no focus, while the message goes in and is answered. Choose a Mode... on the Codex page opens the list of
 * modes; closed with Esc the card stays, and picking All features there writes the mode and takes the card away on
 * every page, after which a message asks nothing. With the mode to be picked again and no mode in the user settings,
 * the Codex page's first message asks again, and Not now on the OpenCode page takes the card away on every page,
 * leaving the mode unset. The ask is left off and answered afterwards, and the channels and the mode go back to their
 * defaults.
 */
const fs = require('fs');
const path = require('path');
const claude = require('./t6-asks-claude');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const TITLE = 'Choose which Agent Tower features run';
const DETAIL = 'Some features add text to the agent\'s context and use tokens. You can change this later from the token mode entry in the status bar.';
const NOTICE = 'Some features add text to the agent\'s context and use tokens.';
const EDITOR = '#workbench\\.parts\\.editor';
/* The stand-in claude program answers a message asking for "the single word" with that word alone
   (helper/claude-stand-in.js shortReply); the stand-in app-server answers every message with REPLY_CODEX
   (test/fake-codex-app-server.js runTurn). */
const FIRST = 'Reply with the single word first.';
const AFTER = 'Reply with the single word after.';
const REPLY_CODEX = 'Running it.';
/* How long a page is watched for the card, or the window for a notification, where neither may come. */
const QUIET_MS = 5000;

/* What a chat page shows: the card, where it is and its buttons, the user's messages, the replies' words, and where
   the focus is. */
function readPage() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const card = document.querySelector('.tk-ask');
  const form = document.getElementById('composer');
  const c = card ? card.getBoundingClientRect() : null;
  const f = form ? form.getBoundingClientRect() : null;
  const btn = (sel) => { const b = card && card.querySelector(sel); return b ? { text: text(b), disabled: !!b.disabled } : null; };
  return {
    agent: document.body.dataset.agent || '',
    card: card ? { title: text(card.querySelector('.tk-ask-title')), desc: text(card.querySelector('.tk-ask-desc')), role: card.getAttribute('role'),
      icon: !!card.querySelector('.codicon-dashboard'), shown: !!(c && c.width > 0 && c.height > 0), above: !!(c && f && c.bottom <= f.top + 1 && f.top - c.bottom < 80),
      more: btn('.tk-ask-more'), later: btn('.tk-ask-later'), choose: btn('.tk-ask-choose'),
      focused: !!(document.activeElement && card.contains(document.activeElement)) } : null,
    users: [...document.querySelectorAll('#log .msg.user')].map(text),
    replies: [...document.querySelectorAll('#log .msg.reply')].map((r) => text(r.querySelector('.md') || r)),
    log: text(document.getElementById('log')),
  };
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith, folder, root, out } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, out } = t;
  const { setting } = require('./window').helpers(call);
  const work = path.join(out, 'token-ask');
  fs.mkdirSync(path.join(work, 'codex-home'), { recursive: true });
  const asked = (o) => ext('return api.test.tokenAsk(arg);', o || {});
  const clear = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const notices = () => page.evaluate(() => [...document.querySelectorAll('.notification-list-item')].filter((n) => n.offsetParent)
    .map((n) => (n.querySelector('.notification-list-item-message') || n).textContent.trim())).catch(() => []);
  const noticed = async () => (await notices()).find((x) => x.includes(NOTICE)) || null;
  const userMode = () => call('return vscode.workspace.getConfiguration().inspect("agentTower.tokenMode").globalValue ?? null;');
  const tabs = () => call(claude.TABS).then((x) => x || [], () => []);
  /* Conversation `id`'s chat page, on the screen or not: a hidden tab keeps its page. */
  const pageOf = async (id) => {
    for (const f of page.frames()) {
      try { if (await f.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return f; } catch (_) { /* not ready */ }
    }
    return null;
  };
  const read = async (id) => { const f = await pageOf(id); return f ? f.evaluate(readPage) : null; };
  const front = async (id) => {
    await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => {});
    return frameWith(page, '#input', 15000, id);
  };
  const CARD = (r) => !!r && !!r.card && r.card.title === TITLE && r.card.desc === `${DETAIL} Learn More` && r.card.role === 'status' && r.card.icon
    && JSON.stringify([r.card.more, r.card.later, r.card.choose]) === JSON.stringify([{ text: 'Learn More', disabled: false }, { text: 'Not now', disabled: false },
      { text: 'Choose a Mode...', disabled: false }]);
  let cl = null, cxId = '', ocId = '';
  const ids = () => [cl && cl.id, cxId, ocId].filter(Boolean);
  const wasChannels = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.codex.channels").globalValue;');
  try {
    const on = await asked({ on: true, start: 'new' });
    if (!check(!!on && on.on === true && on.start === 'new' && on.ask === null, 'with the question turned on, a first install still has a mode to pick and nothing is asked yet', on)) return;
    await setting('agentTower.tokenMode', null);
    await clear();

    /* A page of each agent opens, and none of them asks. */
    cl = await claude.open(t, 'token-ask');
    if (!cl) return;
    await setting('agentTower.chat.codex.channels', [{ name: 'Token ask stand-in', program: process.execPath, args: [FAKE_CODEX],
      env: { CODEX_HOME: path.join(work, 'codex-home'), FAKE_CODEX_LOG: path.join(work, 'app-server.jsonl') } }]);
    const known = new Set((await tabs()).map((x) => x.id));
    await call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    cxId = await until(async () => { const x = (await tabs()).find((y) => !known.has(y.id)); return x ? x.id : null; }, 30000) || '';
    const cxPage = cxId && await frameWith(page, 'body[data-agent="Codex"] #input', 30000, cxId);
    if (!check(!!cxPage, 'a Codex conversation opens on the stand-in app-server', await tabs())) return;
    known.add(cxId);
    await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    ocId = await until(async () => { const x = (await tabs()).find((y) => !known.has(y.id)); return x ? x.id : null; }, 30000) || '';
    const ocPage = ocId && await frameWith(page, 'body[data-agent="OpenCode"] #input', 30000, ocId);
    if (!check(!!ocPage, 'an OpenCode conversation opens', await tabs())) return;
    const opened = await until(async () => (await noticed()) || null, QUIET_MS);
    const quiet = await Promise.all(ids().map((id) => read(id)));
    check(!opened && quiet.every((r) => !!r && !r.card), 'as the three pages open, nothing asks for a token mode, in a notification or on a page',
      { notice: opened, pages: quiet.map((r) => r && { agent: r.agent, card: r.card }) });

    /* The Claude Code page's first message. */
    let f = await front(cl.id);
    if (!check(!!f, 'the Claude Code page comes to the front')) return;
    await cl.send(FIRST, f);
    const up = await until(async () => { const r = await read(cl.id); return r && r.card && r.card.shown ? r : null; }, 20000);
    if (!check(CARD(up) && up.card.above && !up.card.focused,
      'its first message puts a card over its message box with the question, its words ending in Learn More, and Not now and Choose a Mode...; the card does not take the focus',
      up || await read(cl.id))) return;
    const answered = (r, sent, word) => !!r && r.users.some((u) => u.includes(sent)) && r.replies.some((x) => new RegExp(`\\b${word}\\b`).test(x));
    const went = await until(async () => { const r = await read(cl.id); return answered(r, FIRST, 'first') ? r : null; }, 30000);
    check(!!went && !!(await read(cl.id)).card, 'the message goes into the conversation and is answered while the card still asks', went || await read(cl.id));
    const all = await Promise.all([cxId, ocId].map((id) => read(id)));
    check(all.every((r) => CARD(r)), 'the Codex and OpenCode pages ask the same, over their own boxes', all.map((r) => r && { agent: r.agent, card: r.card }));
    check(!(await noticed()), 'no notification asks', await notices());
    await clear();
    await shot('tka1-claude-card', { features: ['token mode ask'], part: EDITOR,
      expect: `A Claude Code conversation: its log holds the user's message "${FIRST}" and the reply "first". Over the message box a rounded card as wide as the box, with a dashboard icon at its left, "${TITLE}" in bold, and under it in grey "${DETAIL}" ending in an underlined link "Learn More"; at its right two round buttons, "Not now" and "Choose a Mode..." filled in the theme's button colour. No notification about tokens at the bottom right. Nothing cut off.` });
    f = await front(cxId);
    await shot('tka2-codex-card', { features: ['token mode ask'], part: EDITOR,
      expect: `A new Codex conversation with nothing sent yet. Over its message box, and over any row joined to the box's top, the same card as on the Claude Code page: a dashboard icon, "${TITLE}" in bold, its grey words ending in an underlined "Learn More", and the round buttons "Not now" and "Choose a Mode...". Nothing cut off.` });
    f = await front(ocId);
    await shot('tka3-opencode-card', { features: ['token mode ask'], part: EDITOR,
      expect: `A new OpenCode conversation with nothing sent yet. Over its message box the same card: a dashboard icon, "${TITLE}" in bold, its grey words ending in an underlined "Learn More", and the round buttons "Not now" and "Choose a Mode...". Nothing cut off.` });

    /* Choose a Mode... on the Codex page: closed with Esc, then All features. */
    f = await front(cxId);
    const rows = () => page.evaluate(() => [...document.querySelectorAll('.quick-input-widget .quick-input-list .monaco-list-row')].filter((r) => r.offsetParent)
      .map((r) => (r.querySelector('.label-name') || r).textContent.trim())).catch(() => []);
    await f.click('.tk-ask-choose');
    const listed = await until(async () => { const r = await rows(); return r.length ? r : null; }, 10000);
    check(JSON.stringify(listed) === JSON.stringify(['Interface features', 'Essential features', 'All features', 'Custom']), 'Choose a Mode... opens the list of the four modes', listed);
    const waiting = await read(cxId);
    check(!!waiting && !!waiting.card && waiting.card.choose.disabled && waiting.card.later.disabled, 'while it is open the card\'s buttons wait', waiting && waiting.card);
    await page.keyboard.press('Escape');
    const back = await until(async () => { const r = await read(cxId); return r && CARD(r) ? r : null; }, 10000);
    check(!!back && (await userMode()) === null, 'closed with Esc, the card is back as it was and no mode is written', { card: back && back.card, mode: await userMode() });
    await f.click('.tk-ask-choose');
    await until(async () => ((await rows()).length ? true : null), 10000);
    await page.locator('.quick-input-widget .quick-input-list .monaco-list-row').filter({ hasText: 'All features' }).first().click({ timeout: 5000 }).catch(() => {});
    const chosen = await until(async () => ((await userMode()) === 'all' ? true : null), 10000);
    const gone = await until(async () => { const rs = await Promise.all(ids().map((id) => read(id))); return rs.every((r) => !!r && !r.card) ? rs : null; }, 10000);
    const state = await asked();
    check(!!chosen && !!gone && state.start === 'asked', 'All features picked there writes the mode and puts the card away on all three pages for good',
      { mode: await userMode(), state, pages: (gone || []).map((r) => r && r.agent) });
    f = await front(cl.id);
    await cl.send(AFTER, f);
    const later = await until(async () => { const r = await read(cl.id); return answered(r, AFTER, 'after') ? r : null; }, 30000);
    const none = await until(async () => { const r = await read(cl.id); return r && r.card ? r : null; }, QUIET_MS);
    check(!!later && !none, 'a message after that gets its answer with no question', { later: !!later, card: none && none.card });

    /* Owed again with no mode set: the Codex page's first message asks, and Not now on the OpenCode page answers. */
    await setting('agentTower.tokenMode', null);
    await asked({ start: 'new' });
    f = await front(cxId);
    await f.fill('#input', 'hello');
    await f.press('#input', 'Enter');
    const again = await until(async () => { const r = await read(ocId); return r && CARD(r) ? r : null; }, 20000);
    /* A new Codex conversation has no thread until its page sends the first message, which starts one in its place, under
       an id of its own. */
    const started = await frameWith(page, 'body[data-agent="Codex"] #log .msg.user', 30000);
    if (started) cxId = (await started.evaluate(() => document.body.dataset.conversation || '').catch(() => '')) || cxId;
    const cxWent = await until(async () => { const r = await read(cxId); return r && r.users.some((u) => u.includes('hello')) && r.log.includes(REPLY_CODEX) ? r : null; }, 30000);
    check(!!again && !!cxWent, 'with the mode to be picked again, the Codex page\'s first message has the pages ask again, and goes to Codex and is answered',
      { opencode: again && again.card, codex: cxWent && cxWent.users });
    f = await front(ocId);
    await f.click('.tk-ask-later');
    const away = await until(async () => { const rs = await Promise.all(ids().map((id) => read(id))); return rs.every((r) => !!r && !r.card) ? rs : null; }, 10000);
    const after = await asked();
    check(!!away && after.start === 'asked' && (await userMode()) === null, 'Not now on the OpenCode page puts the card away on all three pages, the mode left unset',
      { state: after, mode: await userMode() });
    await f.fill('#input', 'Say: no card');
    await f.press('#input', 'Enter');
    const sent = await until(async () => { const r = await read(ocId); return r && r.users.some((u) => u.includes('Say: no card')) ? r : null; }, 20000);
    const still = await until(async () => { const r = await read(ocId); return r && r.card ? r : null; }, QUIET_MS);
    check(!!sent && !still, 'and its next message is sent without a question', { sent: !!sent, card: still && still.card });
    await clear();
    await shot('tka4-answered', { features: ['token mode ask'], part: EDITOR,
      expect: 'An OpenCode conversation whose log holds the user\'s message "Say: no card". Nothing over the message box: no card asking which features run. No notification about tokens.' });
  } finally {
    await asked({ on: false, start: 'asked' }).catch(() => {});
    await setting('agentTower.tokenMode', null).catch(() => {});
    for (const id of [ocId, cxId]) {
      if (id) await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => {});
    }
    if (cl) await cl.close();
    await setting('agentTower.chat.codex.channels', wasChannels === undefined ? null : wasChannels).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readPage };
