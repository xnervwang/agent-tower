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
 * modes; Esc closes the list, the card stays, and picking All features in it writes the mode and takes the card away on
 * every page, after which a message asks nothing. With the mode to be picked again and no mode in the user settings,
 * the Codex page's next message asks again, and Not now on the OpenCode page takes the card away on every page,
 * leaving the mode unset. While a request waits on a page the card steps aside there (chat/media/dock-yield.js): on the
 * Codex page laid out 300 pixels wide, a command's approval in the log and then a question of Codex's own over the box
 * each leave the card out of the page, still asking, the request whole on the page with each of its answers its own to
 * click, and the page's header in view; answered, the card is back. Without a request the rail there, as the page
 * draws it, ends 4px over the bottom bar's top, which covers it. On the Claude Code page a command's approval does the
 * same. The ask is left off and answered afterwards, and the channels, the layout and the mode go back to their
 * defaults. The three tabs close, the Codex one by both ids: it keeps the id of the conversation that waited even after
 * the conversation its first message started has taken over its page. None is left open for a later step to find.
 */
const fs = require('fs');
const path = require('path');
const claude = require('./t6-asks-claude');
const { widthTo } = require('./editor-room');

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
/* The width of a narrow page, as in the side bar, where the card and a request had to share the page's height. */
const NARROW = 300;
/* What the stand-in app-server asks for (test/fake-codex-app-server.js runTurn): a command's approval, and a question. */
const CX_APPROVE = 'approve';
const CX_ASK = 'ask';
/* The stand-in claude program's turn asking to run a command (helper/stand-in-turns/echo.js). */
const CL_ASK = '[turn:echo] ask echo yield';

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

/* What a chat page shows while a request may wait: whether the dock is marked, the card there and whether it takes room
   on the page, the waiting request and each of its answers (the point in the middle of each its own), the page's
   header, the rail's buttons and the bottom bar's top, and what the page placed the rail from: the bottom bar's height
   written on the rail (chat.js floatH) beside the bar's height now, and the top of an open request (rail-over.js). */
function readYield() {
  const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) }; };
  const own = (e) => {
    const r = e.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return false;
    const at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
    return !!at && (at === e || e.contains(at) || at.contains(e));
  };
  const dock = document.getElementById('dock');
  const card = document.querySelector('#dock > .tk-ask-wrap');
  const req = [...document.querySelectorAll(':is(#log, #dock) > :is(.permission, .question):not(.settled)')].find((e) => !e.hidden) || null;
  const answers = req ? [...req.querySelectorAll('.perm-actions button[data-decision], .q-option')].filter((b) => b.getClientRects().length) : [];
  const head = ['cxHead', 'pageHead'].map((id) => document.getElementById(id)).find((h) => h && h.getClientRects().length) || null;
  const rail = document.getElementById('rail');
  const shown = !!rail && !rail.hidden && rail.getClientRects().length > 0 && getComputedStyle(rail).visibility !== 'hidden';
  const bar = document.getElementById('bottom');
  return {
    agent: document.body.dataset.agent || '', width: innerWidth, height: innerHeight,
    marked: !!dock && dock.hasAttribute('data-request-waits'),
    card: !!card, cardRoom: card ? Math.round(card.getBoundingClientRect().height) : 0,
    request: req ? { kind: req.classList.contains('permission') ? 'approval' : 'question', in: req.parentElement.id, box: box(req) } : null,
    answers: answers.map((b) => ({ words: b.textContent.replace(/\s+/g, ' ').trim().slice(0, 40), own: own(b) })),
    head: box(head), headIn: !!head && head.getBoundingClientRect().top >= -0.5 && head.getBoundingClientRect().height > 0,
    rail: shown ? box(rail) : null, barTop: bar ? Math.round(bar.getBoundingClientRect().top * 100) / 100 : null,
    railBottom: shown ? Math.round(rail.getBoundingClientRect().bottom * 100) / 100 : null,
    placedBy: shown ? { floatH: rail.style.getPropertyValue('--float-h'), barH: bar ? bar.offsetHeight : null,
      askTop: rail.style.getPropertyValue('--rail-ask-top') } : null,
  };
}

/* Whether reading `y` (readYield) has the rail shown and ending 4px over the bottom bar's top: on a Codex page the bar
   stands over the rail, and its fading strip would cover the rail's last button from the bar's top down
   (codex-chrome.css #rail). */
const railClear = (y) => !!y && !!y.rail && y.railBottom <= y.barTop - 4 + 0.5;

/* How long the rail is given to take its place for what the page holds, as cx-railcard gives it. */
const RAIL_MS = 3000;

/* The rail's place as the page draws it, with `read` a reading (readYield) and `until` the run's bounded wait. The page
   places the rail from the bottom bar's height and the open requests, which it writes on the rail in its next frame
   (chat.js floatH from a ResizeObserver, rail-over.js from requestAnimationFrame), before that frame is drawn. A
   reading taken after the card has come back but before that frame can still have the rail where the bar's height while
   the approval waited put it, a place the page never draws. Returns the first reading and the one with the rail clear
   of the bar, or the last one after `ms`. */
async function railSettled(read, until, ms = RAIL_MS) {
  const first = await read();
  if (railClear(first)) return { first, settled: first };
  const settled = await until(async () => { const y = await read(); return railClear(y) ? y : null; }, ms, 100) || await read();
  return { first, settled };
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
  /* `cxTab`: the id in the Codex tab's resource path, which is its first conversation's; `cxId`: the conversation its
     page shows. */
  let cl = null, cxId = '', cxTab = '', ocId = '', narrowed = false;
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
    cxTab = cxId;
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

    /* A request waiting on the Codex page, 300 pixels wide: the card steps aside while it waits and is back once it is
       answered. First a command's approval in the log, then a question of Codex's own over the message box. */
    f = await front(cxId);
    await widthTo(t, f, NARROW, { most: 0.6 });
    narrowed = true;
    const yieldOf = async (x) => { try { return await x.evaluate(readYield); } catch (_) { return null; } };
    const whole = (y) => !!y && y.answers.length >= 2 && y.answers.every((a) => a.own) && y.headIn;
    await f.fill('#input', CX_APPROVE);
    await f.press('#input', 'Enter');
    const fa = await frameWith(page, 'body[data-agent="Codex"] #log > .permission:not(.settled) .perm-actions button[data-decision]', 30000);
    if (!check(!!fa, 'a message on the Codex page has the stand-in app-server ask to approve a command')) return;
    cxId = (await fa.evaluate(() => document.body.dataset.conversation || '').catch(() => '')) || cxId;
    const appr = await until(async () => { const y = await yieldOf(fa); return y && y.request && y.marked && y.card && y.cardRoom === 0 && whole(y) ? y : null; }, 10000);
    check(!!appr, `while the approval waits on the page ${NARROW}px wide, the card is out of the page and still asking, the approval whole with each answer its own to click, and the page's header in view`,
      appr || await yieldOf(fa));
    await shot('tka5-codex-approval-narrow', { features: ['token mode ask'], part: EDITOR,
      expect: `A Codex conversation in a tab about ${NARROW} pixels wide beside an empty editor group. Its header row shows the title. In the log the user's message "${CX_APPROVE}" and a card asking to approve the command "echo hi", with all its answers fully in view and no scroll bar inside the card. No card "${TITLE}" anywhere on the page. At the bottom, Work locally shows and there is no message box while the approval waits.` });
    await fa.click('#log > .permission:not(.settled) .perm-actions button[data-decision]');
    const back1 = await until(async () => { const y = await yieldOf(fa); return y && !y.request && !y.marked && y.cardRoom > 0 ? y : null; }, 20000);
    check(!!back1 && CARD(await fa.evaluate(readPage)), 'approved, the card is back over the message box as it was, still asking', back1 || await yieldOf(fa));
    /* Without a request, the card and the box in the bottom bar: the rail, which the bar stands over, ends 4px over the
       bar's top, out of its fading strip, as the page draws it (railSettled). */
    const { first: calmFirst, settled: calm } = await railSettled(() => yieldOf(fa), until);
    if (calmFirst !== calm) console.log(`  note  token-ask: right after the card came back, before the page placed the rail for it: ${JSON.stringify(calmFirst)}`);
    check(railClear(calm), 'with the card over the box and no request, the rail shows and ends 4px over the bottom bar\'s top, its last button whole', calm);
    await fa.fill('#input', CX_ASK);
    await fa.press('#input', 'Enter');
    const fq = await frameWith(page, 'body[data-agent="Codex"] #dock > .question:not(.settled) .q-option', 30000);
    if (!check(!!fq, 'the next message has it ask a question over the message box')) return;
    const asking = await until(async () => { const y = await yieldOf(fq); return y && y.request && y.request.kind === 'question' && y.marked && y.card && y.cardRoom === 0 && whole(y) ? y : null; }, 10000);
    check(!!asking, `while the question waits on the page ${NARROW}px wide, the card is out of the page and still asking, the question whole with each answer its own to click, and the page's header in view`,
      asking || await yieldOf(fq));
    await shot('tka6-codex-question-narrow', { features: ['token mode ask'], part: EDITOR,
      expect: `The same Codex conversation about ${NARROW} pixels wide. Its header row with the title at the top, the conversation above, and over the message box the question "Which colour?" with the answers "red" and "blue", whole. No card "${TITLE}" anywhere on the page.` });
    await fq.click('#dock > .question:not(.settled) .q-option');
    await sleep(300);
    const submit = await fq.$('#dock > .question:not(.settled) button.q-submit');
    if (submit && !(await submit.isDisabled().catch(() => true))) await submit.click().catch(() => {});
    const back2 = await until(async () => { const y = await yieldOf(fq); return y && !y.request && !y.marked && y.cardRoom > 0 ? y : null; }, 20000);
    check(!!back2 && CARD(await fq.evaluate(readPage)), 'answered, the card is back as it was, still asking', back2 || await yieldOf(fq));

    /* A command's approval on the Claude Code page does the same. */
    f = await front(cl.id);
    await cl.send(CL_ASK, f);
    const clAsk = await until(async () => { const y = await yieldOf(f); return y && y.request && y.marked && y.card && y.cardRoom === 0 && whole(y) ? y : null; }, 30000);
    check(!!clAsk, 'while a command\'s approval waits on the Claude Code page, the card is out of the page and still asking, the approval whole', clAsk || await yieldOf(f));
    await f.click('.permission:not(.settled) .perm-actions > button[data-decision]').catch(() => {});
    const back3 = await until(async () => { const y = await yieldOf(f); return y && !y.request && !y.marked && y.cardRoom > 0 ? y : null; }, 20000);
    check(!!back3, 'allowed, the card is back', back3 || await yieldOf(f));
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    narrowed = false;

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

    /* The ask is owed again with no mode set: the Codex page's next message asks, and Not now on the OpenCode page
       answers it. */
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
    if (narrowed) await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await asked({ on: false, start: 'asked' }).catch(() => {});
    await setting('agentTower.tokenMode', null).catch(() => {});
    /* Closes the Codex tab by the id in its resource path as well as by its page's: closed by the page's id alone, it
       stays open, and a later step finds its page first. */
    const closing = [ocId, cxTab, cxId].filter(Boolean);
    if (closing.length) await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1]))); return true;', closing).catch(() => {});
    if (cl) await cl.close();
    const mine = [cl && cl.id, ...closing].filter(Boolean);
    if (mine.length) {
      const left = await call('return { tabs: vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom).map((x) => x.input.uri.path.split("/")[1]), groups: vscode.window.tabGroups.all.length };').catch(() => null);
      check(!!left && !left.tabs.some((id) => mine.includes(id)) && left.groups === 1, 'at its end no tab it opened is left open, the Codex tab included, and the editor area is one group again', { mine, ...(left || {}) });
    }
    await setting('agentTower.chat.codex.channels', wasChannels === undefined ? null : wasChannels).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readPage, readYield, railClear, railSettled, RAIL_MS };
