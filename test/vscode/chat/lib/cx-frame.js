// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation's page has around its log and message box, matched to Codex's own:
 *   the placeholder   the message box's words: "Ask Codex anything. @ to use plugins or mention files" in a new
 *                     conversation's tab, "Do anything" in a new one in the side bar, "Ask for follow-up changes" once
 *                     the conversation has a message, while a turn works too
 *   an approval       one that comes in with the keyboard on the log takes the focus on its first answer, Allow
 *                     once, so that Enter allows it; so does the next, coming once the page has put the focus back in
 *                     the empty message box after that answer, and Enter allows it too; with the keyboard in another
 *                     field (the Find in session bar) it stays there; one that comes in while the user types in the
 *                     message box gives the focus to its Allow once too, as on Codex's own page, and takes the
 *                     box's place: the box and its row of buttons leave the page while it waits, keeping the words
 *                     and the caret, and Enter allows it and brings the box back with them. On the stand-in
 *                     app-server's "four" (test/fake-codex/approvals.js), whose reply says how each of its four
 *                     commands was answered, and which asks for each command after the first only when the step
 *                     lets it (CC.letAsk), once the step has checked the one before.
 *                     Then, in a conversation of its own, the first approval of the stand-in's "three", typed in the
 *                     message box and sent with Enter, nothing typed since, takes the focus on Allow once too, and
 *                     Enter allows it
 *   the suggestion    Codex's suggestion of Approve for me, which comes in the message box's place after the third
 *                     request allowed by hand in Codex's default mode, which the stand-in reports for the conversation
 *                     of "four", takes the focus onto Approve for me as an approval does, but not from
 *                     the Find in session bar's field, where Enter would choose it; waited for before the fourth request
 *                     is released. Esc then closes the bar and puts the keyboard on Approve for me, in the hidden
 *                     message box's place, and Keep manual approvals puts the box back. If an earlier step left Keep
 *                     manual approvals on for every conversation, the step turns it off for its turns and back on when
 *                     it ends
 *   the scrollbar     scrolled to the end of a long conversation, the log's scrollbar thumb ends over the bottom bar,
 *                     with nothing of it beside the message box, read from the window's pixels
 *   the side bar      the header's title, cut to fit, ends in an ellipsis; the side bar is left shown or closed as the
 *                     step found it
 */
const pixels = require('../../lib/pixels');
const { sideLeftAsFound } = require('./editor-room');
const SP = require('./screen-px');
const CC = require('./cx-composer');
const CTR = require('./cx-timeline-rows');
const { ownTabsClosed, closeChatTabs } = require('./own-tabs');

const EDITOR = '#workbench\\.parts\\.editor';
const NEW_TAB = 'Ask Codex anything. @ to use plugins or mention files';
const NEW_SIDE = 'Do anything';
const FOLLOW_UP = 'Ask for follow-up changes';
const FIND_KEY = process.platform === 'darwin' ? 'Meta+F' : 'Control+F';
/* Typed in the message box while a request waits: no digit, which would answer the request from the box (P.keysAnswer). */
const TYPED = 'and then run the tests again';
/* The page looks for a request's answer to focus for up to ten frames once its card shows (chat.js ASK_FOCUS_FRAMES). */
const ASK_FRAMES = 12;
/* Too long for one line in the widest side bar, so the title is cut with an ellipsis. */
const LONG_TITLE = ['Ask me which config to change before the release goes out, and say why each of the others can stay as it is;',
  'then list the settings each of them reads, which of those the release changes, and what a user who set one by hand',
  'sees once the new defaults are in, with the files to look at for each'].join(' ');

/* In the page: where the keyboard is, the open request cards' commands and first answers, the box's placeholder,
   whether a turn works and whether the suggestion of Approve for me shows in the dock. */
function readPage() {
  const t = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const a = document.activeElement;
  const card = a && typeof a.closest === 'function' ? a.closest('.permission') : null;
  const bar = document.getElementById('claudeFind');
  const stop = document.getElementById('stop');
  const nudge = document.querySelector('#dock .cx-nudge-card');
  const box = document.getElementById('input');
  const tools = document.getElementById('tools');
  return { has: document.hasFocus(), suggest: !!nudge && nudge.getClientRects().length > 0, placeholder: box.placeholder, value: box.value,
    boxShown: box.getClientRects().length > 0, toolsShown: !!tools && tools.getClientRects().length > 0,
    caret: [box.selectionStart, box.selectionEnd],
    working: !!stop && !stop.hidden && stop.getClientRects().length > 0, log: t(document.getElementById('log')).slice(-400),
    focus: { box: a === document.getElementById('input'), answer: a && a.dataset ? a.dataset.decision || '' : '', text: t(a && a.tagName === 'BUTTON' ? a : null),
      card: card ? (/echo \d/.exec(t(card)) || [''])[0] : '', find: !!bar && !!a && bar.contains(a), tag: a ? a.tagName : '' },
    open: [...document.querySelectorAll('.permission')].filter((c) => !c.hidden && c.getBoundingClientRect().height > 0
      && [...c.querySelectorAll('button[data-decision]')].some((b) => !b.disabled && !b.hidden)).map((c) => (/echo \d/.exec(t(c)) || [''])[0]) };
}
/* Presses the first answer of the open card for `cmd` from the page's script, which leaves the keyboard where it is. */
function pressFirst(cmd) {
  const card = [...document.querySelectorAll('.permission')].find((c) => !c.hidden && c.textContent.includes(cmd));
  const b = card ? [...card.querySelectorAll('button[data-decision]')].find((x) => !x.disabled && !x.hidden) : null;
  if (b) b.click();
  return !!b;
}
/* In the page: resolves `n` animation frames later. */
function frames(n) {
  return new Promise((resolve) => { let i = 0; const f = () => (++i >= n ? resolve(true) : requestAnimationFrame(f)); requestAnimationFrame(f); });
}
/* In the page: resolves once a task queued now has run, and so every task the page queued before it, such as the one in
   which the suggestion of Approve for me, once drawn, takes the focus (media/codex-composer.js); then a frame and one
   more task later, for a timer of the page's the browser holds back a few milliseconds. */
function afterTask() {
  return new Promise((resolve) => setTimeout(() => requestAnimationFrame(() => setTimeout(() => resolve(true), 0)), 0));
}
/* In the page: the message sent from the box with the keyboard put on the log first, as after a click in the log; then,
   once the panel says it took the message ('sendTaken'), whether the keyboard is on the log and what the box holds.
   The box keeps a sent message's words until that reply comes, one round trip after the click (media/chat.js
   sendTaken), so they are read then: this listener, added after the page's own, runs once the page has let them go.
   `taken` is false when no reply came within `ms`. */
function sendFromLog(ms) {
  const log = document.getElementById('log');
  const box = document.getElementById('input');
  return new Promise((resolve) => {
    let timer = 0;
    const read = (taken) => ({ taken, onLog: document.activeElement === log, value: box.value });
    const heard = (e) => {
      if (!e.data || e.data.type !== 'sendTaken') return;
      window.removeEventListener('message', heard);
      clearTimeout(timer);
      resolve(read(true));
    };
    window.addEventListener('message', heard);
    timer = setTimeout(() => { window.removeEventListener('message', heard); resolve(read(false)); }, ms);
    log.focus({ preventScroll: true });
    document.getElementById('send').click();
  });
}
/* In the page: the log's scrollbar lane, the bottom bar's top and the log's box, in the page's pixels, and whether the
   log is long and scrolled to its end. */
function readTrack() {
  const log = document.getElementById('log');
  const bar = document.getElementById('bottom');
  const l = log.getBoundingClientRect();
  const b = bar.getBoundingClientRect();
  return { sb: log.offsetWidth - log.clientWidth, left: l.left, top: l.top, width: l.width, height: l.height, barTop: b.top,
    long: log.scrollHeight > log.clientHeight * 2, atEnd: log.scrollTop + log.clientHeight >= log.scrollHeight - 2 };
}
/* In the page: the side bar header's title, its text box and whether the text is cut, and the box's placeholder. */
function readSideHead() {
  const head = document.getElementById('cxHead');
  const title = head ? head.querySelector('.cx-head-title') : null;
  const words = title ? title.querySelector('.cx-head-words') : null;
  const acts = head ? head.querySelector('.cx-head-acts') : null;
  const cs = words ? getComputedStyle(words) : null;
  return { place: document.documentElement.dataset.place || '', shown: !!head && !head.hidden && head.getClientRects().length > 0,
    text: title ? title.textContent : '', bare: !!title && [...title.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()),
    words: words ? { cut: words.scrollWidth > words.clientWidth + 1, overflow: cs.overflow, ellipsis: cs.textOverflow, wrap: cs.whiteSpace } : null,
    clear: !!title && !!acts && title.getBoundingClientRect().right <= acts.getBoundingClientRect().left + 0.5,
    placeholder: document.getElementById('input').placeholder };
}

/* Closes the tab of the new conversation `id`, by the id it is named by, and of the conversation its page `frame` now
   shows, which its first message started in its place; then gives the window its own Codex back. */
async function leave(t, id, frame) {
  const now = frame ? await frame.evaluate(() => document.body.dataset.conversation || '').catch(() => '') : '';
  await closeChatTabs(t.call, [id, now]);
  await t.call('await vscode.workspace.getConfiguration("agentTower.chat").update("codex.channels", undefined, vscode.ConfigurationTarget.Global); return true;').catch(() => {});
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith } = t;
  await CC.standIn(t, { mode: 'auto' });
  /* While Keep manual approvals is on (src/host/codex-composer.js NUDGE_OFF_KEY), Codex does not suggest Approve for me. */
  const manualWas = await ext('return api.test.keepManualApprovals();').catch(() => null);
  try {
    if (manualWas === true) await ext('return api.test.keepManualApprovals(false);').catch(() => null);
    /* ── a new conversation in a tab, then its turn's four approvals ── */
    const { id: fourId, chat } = await CC.openCodex(t);
    if (!check(!!chat, 'a new Codex conversation opens a Codex page in a tab')) return;
    const fresh = await chat.evaluate(readPage);
    check(fresh.placeholder === NEW_TAB, `a new conversation's message box in a tab says "${NEW_TAB}", as Codex's composer does`, fresh.placeholder);
    await chat.fill('#input', 'four');
    const sentOff = await chat.evaluate(sendFromLog, 15000);
    check(sentOff.taken && sentOff.onLog && sentOff.value === '',
      'the message "four" is sent with the keyboard on the log, in no field that takes typed text: the panel takes it and the box lets go of its words', sentOff);
    const one = await until(() => chat.evaluate(readPage).then((r) => (r.open.join() === 'echo 1' ? r : null)), 30000) || await chat.evaluate(readPage);
    if (!check(one.open.join() === 'echo 1', 'the message starts a turn whose first request, to run echo 1, waits with its answers', one)) return;
    check(!one.boxShown && !one.toolsShown && one.placeholder === FOLLOW_UP,
      `the request takes the message box's place: the box and its row of buttons leave the page, and the box still says "${FOLLOW_UP}"`, one);
    const onOne = await until(() => chat.evaluate(readPage).then((r) => (r.focus.card === 'echo 1' && r.focus.answer ? r : null)), 5000) || await chat.evaluate(readPage);
    check(onOne.has && onOne.focus.card === 'echo 1' && onOne.focus.text === 'Allow once' && !onOne.focus.box,
      'with the keyboard on the log, the request takes the focus on its first answer, Allow once', onOne);
    await CTR.pointerAway(chat);
    await shot('cx-frame-allow-focus', { features: ['codex-approval-focus', 'codex-box-placeholder'], part: EDITOR,
      expect: `A Codex conversation with the message "four". At the foot of the page, right above Work locally, the request "Allow this command?" for "$ echo 1" with its numbered answers; its first answer, Allow once, has the keyboard's focus ring. The message box and its row of buttons are not shown while the request waits.` });
    /* Enter on it allows it. With no request left waiting the page puts the focus back in the message box 100 ms on, and
       the next request, let come only once that is seen, takes it from the empty box on its Allow once, as each of
       Codex's takes it: Enter allows one request after another. */
    await page.keyboard.press('Enter');
    const settled = (r) => (!r.open.length && r.focus.box && r.value === '' ? r : null);
    const back = await until(() => chat.evaluate(readPage).then(settled), 15000) || await chat.evaluate(readPage);
    if (!check(!!settled(back), 'Enter on Allow once answers the request, and with none left waiting the page puts the focus back in the empty message box', back)) return;
    check(back.boxShown && back.toolsShown && back.working && back.placeholder === FOLLOW_UP,
      `the box is back with its row of buttons, and while the turn works it says "${FOLLOW_UP}", not Queue another message…, and its send button is a stop button`, back);
    await CTR.pointerAway(chat);
    await shot('cx-frame-box-working', { features: ['codex-box-placeholder'], part: EDITOR,
      expect: `A Codex conversation with the message "four" while its turn works, the request to run echo 1 answered and no request card waiting. At the foot of the page Work locally and under it the empty message box with the keyboard's caret, saying "${FOLLOW_UP}", its row of buttons under it with a stop button in place of the send button.` });
    CC.letAsk(2);
    const two = await until(() => chat.evaluate(readPage).then((r) => (r.open.join() === 'echo 2' ? r : null)), 15000) || await chat.evaluate(readPage);
    if (!check(two.open.join() === 'echo 2', 'then the request to run echo 2 comes', two)) return;
    const onTwo = await until(() => chat.evaluate(readPage).then((r) => (r.focus.card === 'echo 2' && r.focus.answer ? r : null)), 5000) || await chat.evaluate(readPage);
    check(onTwo.focus.card === 'echo 2' && onTwo.focus.text === 'Allow once' && !onTwo.focus.box && onTwo.value === '',
      'once the page has put the focus back in the empty box and nothing is typed, the next request puts the focus on its Allow once button', onTwo);
    await page.keyboard.press('Enter');
    const again = await until(() => chat.evaluate(readPage).then(settled), 15000) || await chat.evaluate(readPage);
    if (!check(!!settled(again), 'Enter allows that one too, and the page puts the focus back in the empty message box again', again)) return;
    /* With the keyboard in the Find in session bar, the next request leaves it there; the step presses that request's
       answer from the page's script, which does not move the keyboard. */
    await page.keyboard.press(FIND_KEY);
    const finding = await until(() => chat.evaluate(readPage).then((r) => (r.focus.find ? r : null)), 5000) || await chat.evaluate(readPage);
    check(finding.focus.find, `${FIND_KEY} opens the page's Find in session bar with the keyboard in its field`, finding);
    CC.letAsk(3);
    const three = await until(() => chat.evaluate(readPage).then((r) => (r.open.join() === 'echo 3' ? r : null)), 15000) || await chat.evaluate(readPage);
    await chat.evaluate(frames, ASK_FRAMES);
    const kept = await chat.evaluate(readPage);
    check(three.open.join() === 'echo 3' && kept.focus.find && !kept.focus.answer,
      'the request to run echo 3 comes while the keyboard is in the Find in session bar\'s field, and the keyboard stays there', kept);
    await chat.evaluate(pressFirst, 'echo 3');
    /* That is the third request allowed by hand, after which Codex's suggestion of Approve for me comes in the message
       box's place (src/engines/codex/approvals.js NUDGE_AFTER). The step waits for it and for the task in which it would
       take the focus once drawn: the keyboard stays in the field, where the Enter that ends a search would otherwise
       choose Approve for me. */
    const suggested = await until(() => chat.evaluate(readPage).then((r) => (r.suggest ? r : null)), 15000);
    await chat.evaluate(afterTask);
    const stayed = await chat.evaluate(readPage);
    check(!!suggested && stayed.suggest && stayed.focus.find,
      'Codex\'s suggestion of Approve for me comes after the third request allowed, while the keyboard is in the Find in session bar, and leaves it in its field', stayed);
    /* Esc in the field closes the bar, which gives the keyboard back to the message box it came from; the suggestion's
       card hides the box, so the keyboard goes to the card's Approve for me, which takes the box's place, rather than
       to nothing. */
    await page.keyboard.press('Escape');
    const closed = await until(() => chat.evaluate(readPage).then((r) => (!r.focus.find ? r : null)), 5000) || await chat.evaluate(readPage);
    check(closed.suggest && closed.has && /^Approve for me/.test(closed.focus.text),
      'Esc closes the Find in session bar and puts the keyboard on Approve for me, which takes the hidden message box\'s place', closed);
    await chat.evaluate(() => { const b = [...document.querySelectorAll('#dock .cx-nudge-card button')].find((x) => /Keep manual approvals/.test(x.textContent)); if (b) b.click(); return !!b; });
    const boxBack = await until(() => chat.evaluate(readPage).then((r) => (!r.suggest && r.focus.box ? r : null)), 5000) || await chat.evaluate(readPage);
    check(!boxBack.suggest && boxBack.focus.box, 'Keep manual approvals puts the message box back with the keyboard in it', boxBack);
    /* With the user typing in the box, the next request moves the focus to its Allow once and replaces the box while
       it waits, as on Codex's own page (lib/cx-approval-typed.js reads that page). The typed words and the caret are
       kept: Enter allows the request and brings the box back unchanged, and the words go once Enter is pressed in the
       box. */
    await page.keyboard.type(TYPED);
    const typing = await until(() => chat.evaluate(readPage).then((r) => (r.focus.box && r.value === TYPED ? r : null)), 5000) || await chat.evaluate(readPage);
    check(typing.focus.box && typing.value === TYPED && !typing.open.length && typing.boxShown && typing.toolsShown, 'the user types in the message box before the next request comes', typing);
    CC.letAsk(4);
    const four = await until(() => chat.evaluate(readPage).then((r) => (r.focus.card === 'echo 4' && r.focus.answer ? r : null)), 15000) || await chat.evaluate(readPage);
    check(four.has && four.focus.card === 'echo 4' && four.focus.text === 'Allow once' && four.value === TYPED,
      'the request to run echo 4 comes while the user types in the message box and moves the focus to its Allow once, as on Codex\'s own page, while the words stay in the box', four);
    check(!four.boxShown && !four.toolsShown && four.caret[0] === TYPED.length && four.caret[1] === TYPED.length,
      'and takes the box\'s place while it waits, as on Codex\'s own page: the box and its row of buttons leave the page, and the caret stays at the end of the words', four);
    await page.keyboard.press('Enter');
    const reply = await until(() => chat.evaluate(() => (/The commands were [^.]*\./.exec(document.getElementById('log').textContent) || [''])[0] || null), 15000);
    check(reply === 'The commands were accept, accept, accept, accept.',
      'Codex was told Allow once for each of the four: the first two and the last by Enter on the answer that had the focus, the third pressed on its card', reply);
    const inBox = await until(() => chat.evaluate(readPage).then((r) => (r.focus.box && !r.open.length ? r : null)), 15000) || await chat.evaluate(readPage);
    check(inBox.focus.box && inBox.value === TYPED && inBox.boxShown && inBox.toolsShown && inBox.caret[0] === TYPED.length,
      'with no request left waiting, the message box and its row of buttons are back, and the box has the focus and still holds the typed words, with the caret at their end', inBox);
    await page.keyboard.press('Enter');
    const words = await until(() => CC.requests().find((r) => JSON.stringify(r.params || {}).includes(TYPED)) || null, 15000);
    check(!!words && ['turn/start', 'turn/steer', 'thread/queue/add'].includes(words.method), 'Enter then sends the words typed to Codex as a message',
      words ? words.method : CC.requests().map((r) => r.method).slice(-12));
    await until(() => chat.evaluate(readPage).then((r) => (!r.working && /Running it\./.test(r.log) ? true : null)), 15000);
    await leave(t, fourId, chat);
    await CC.standIn(t);

    /* ── a message typed in the box and sent with Enter, then its turn's first approval ── */
    const { id: typedId, chat: typedIn } = await CC.openCodex(t);
    if (!check(!!typedIn, 'another new Codex conversation opens a Codex page in a tab')) return;
    await typedIn.focus('#input');
    await page.keyboard.type('three');
    await page.keyboard.press('Enter');
    const first = await until(() => typedIn.evaluate(readPage).then((r) => (r.open.join() === 'echo 1' ? r : null)), 30000) || await typedIn.evaluate(readPage);
    if (check(first.open.join() === 'echo 1' && first.value === '',
      'the message "three", typed in the message box and sent with Enter, starts a turn whose first request, to run echo 1, waits', first)) {
      const onFirst = await until(() => typedIn.evaluate(readPage).then((r) => (r.focus.card === 'echo 1' && r.focus.answer ? r : null)), 5000) || await typedIn.evaluate(readPage);
      check(onFirst.has && onFirst.focus.card === 'echo 1' && onFirst.focus.text === 'Allow once' && !onFirst.focus.box && onFirst.value === '',
        'with the message sent from the box and nothing typed since, the request\'s Allow once takes the focus', onFirst);
      await page.keyboard.press('Enter');
      const next = await until(() => typedIn.evaluate(readPage).then((r) => (r.open.join() === 'echo 2' ? r : null)), 15000) || await typedIn.evaluate(readPage);
      check(next.open.join() === 'echo 2', 'Enter on it allows that request, after which the request to run echo 2 arrives', next);
      for (const cmd of ['echo 2', 'echo 3']) {
        await until(() => typedIn.evaluate(readPage).then((r) => (r.open.join() === cmd ? true : null)), 15000);
        await typedIn.evaluate(pressFirst, cmd);
      }
      const three = await until(() => typedIn.evaluate(() => (/The commands were [^.]*\./.exec(document.getElementById('log').textContent) || [''])[0] || null), 15000);
      check(three === 'The commands were accept, accept, accept.', 'Codex was told Allow once for each of the three, the first by Enter on the answer that had the focus', three);
    }
    await leave(t, typedId, typedIn);
    await CC.standIn(t);

    /* ── the scrollbar of a long conversation, scrolled to its end ── */
    const { id: longId, chat: long } = await CC.openCodex(t);
    if (!check(!!long, 'a second new Codex conversation opens a Codex page in a tab')) return;
    const v = CC.longView(Date.now(), 30);
    await long.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
    const drawn = await until(() => long.evaluate(readTrack).then((r) => (r.long ? r : null)), 10000);
    if (!check(!!drawn, 'the page draws a conversation of thirty turns, longer than twice its log', await long.evaluate(readTrack))) return;
    const ended = await until(async () => {
      await long.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; });
      await sleep(200);
      const r = await long.evaluate(readTrack);
      return r.atEnd ? r : null;
    }, 10000) || await long.evaluate(readTrack);
    check(ended.atEnd && ended.sb > 0, 'the log is scrolled to its end, with its scrollbar lane', ended);
    await CTR.pointerAway(long);
    await sleep(500);
    const box = await long.locator('#log').boundingBox();
    const lane = await long.evaluate(readTrack);
    if (check(!!box && lane.sb > 0, 'the log and its scrollbar lane are on the screen', { box, lane })) {
      const r = box.width / lane.width;
      const apart = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
      /* Reads one screenshot of the window: the lane's columns, a screen pixel in from each side; the ground is the lane
         at the top of its track, which the thumb does not reach once the log is scrolled to its end; each row of the
         lane whose pixel differs from the ground is a row the thumb is drawn on, over the bottom bar or beside it. */
      const read = async () => {
        /* A page pixel is devicePixelRatio of the picture's: less than one in a window zoomed out, as on macOS here, where
           the window takes only part of the picture (screen-px.js). */
        const img = pixels.decode(await page.screenshot());
        const s = 1 / (await SP.screenPx(page));
        const px = (x, y) => { const i = (Math.round(y * s) * img.width + Math.round(x * s)) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };
        const x0 = box.x + (lane.width - lane.sb) * r + 1 / s, x1 = box.x + lane.width * r - 1 / s;
        const barTop = box.y + (lane.barTop - lane.top) * r, foot = box.y + lane.height * r;
        const ground = px((x0 + x1) / 2, box.y + 4 * r);
        const drawn = (y) => { for (let x = x0; x <= x1; x += 1 / s) if (apart(px(x, y), ground) > 24) return true; return false; };
        const over = [], beside = [];
        for (let y = box.y + 8 * r; y < barTop; y += 1 / s) if (drawn(y)) over.push(Math.round(y));
        for (let y = barTop + 4 * r; y < foot - 4 * r; y += 1 / s) if (drawn(y)) beside.push(Math.round(y));
        return { ground, lane: [x0, x1].map((v) => Math.round(v * 10) / 10), sb: lane.sb, r: Math.round(r * 1000) / 1000, s: Math.round(s * 1000) / 1000,
          barTop: Math.round(barTop), foot: Math.round(foot), over, beside, lowest: over.length ? over[over.length - 1] : null, rawBarTop: barTop };
      };
      /* Where the system draws the thumb only a while after the log was scrolled, or only once the pointer is on the lane,
         the step waits for it, then brings it up with the pointer on the top of the lane, away from the thumb: ten more
         pictures at most, the first three with the pointer away. The checks read the first picture that shows the thumb. */
      let seen = await read();
      let tries = 0, pointed = false;
      while (seen.lowest === null && tries < 10) {
        tries++;
        if (tries > 3 && !pointed) { await page.mouse.move((seen.lane[0] + seen.lane[1]) / 2, box.y + 20 * r); pointed = true; }
        await sleep(300);
        seen = await read();
      }
      const where = { ground: seen.ground, lane: seen.lane, sb: seen.sb, r: seen.r, s: seen.s, barTop: seen.barTop, foot: seen.foot,
        thumb: seen.over.length ? [seen.over[0], seen.lowest] : null, tries, pointed };
      check(seen.lowest !== null && seen.lowest >= seen.rawBarTop - 8 * r, 'the scrollbar thumb reaches down to just above the bottom bar', where);
      check(seen.lowest !== null && seen.beside.length === 0, 'and none of it is beside the message box: the lane there is the page\'s plain background, as Codex\'s scrollbar stops over its message box',
        { ...where, beside: seen.beside.length ? [seen.beside[0], seen.beside[seen.beside.length - 1], seen.beside.length] : [] });
      await CTR.pointerAway(long);
    }
    await shot('cx-frame-track', { features: ['codex-log-scrollbar'], part: EDITOR,
      expect: 'A Codex conversation scrolled to its end: the last turns "What does part 30 of the parser do?" and their answers above the message box. At the right edge the scrollbar thumb ends just above the area of the message box; beside the message box the scrollbar\'s lane is empty, the page\'s plain background.' });
    await leave(t, longId, long);

    /* ── the side bar: a new conversation's box, then a long title in Codex's header ── */
    const where = await ext('return api.test.sidebar();');
    if (!check(!!where && !!where.viewId, 'the chat view is in a side bar', where)) return;
    const engineWas = await call('const i = vscode.workspace.getConfiguration("agentTower.chat").inspect("engine"); return i ? i.globalValue : undefined;');
    const setEngine = (x) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg, vscode.ConfigurationTarget.Global); return true;', x);
    await CC.standIn(t);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await setEngine('codex');
    try {
      await call(`await vscode.commands.executeCommand("${where.viewId}.focus"); return true;`).catch(() => {});
      const side = await until(async () => {
        for (const fr of page.frames()) {
          try {
            if (await fr.evaluate(() => document.documentElement.dataset.place === 'sidebar' && document.body.dataset.agent === 'Codex' && !!document.getElementById('input'))) return fr;
          } catch (_) { /* detached */ }
        }
        return null;
      }, 45000);
      if (!check(!!side, 'with Codex for new conversations, the side bar shows a new Codex conversation\'s page', where)) return;
      /* The host has drawn the page once its approval mode and model are in the row under the box: a conversation put in
         the page before that would give way to the host's own. */
      const ready = await until(() => side.evaluate(() => {
        const m = document.querySelector('#tools .cx-mode');
        const model = document.getElementById('model');
        return m && !m.hidden && model && !/Loading/.test(model.textContent) ? true : null;
      }), 20000);
      check(!!ready, 'its approval mode and model are drawn', await side.evaluate(readSideHead));
      const blank = await until(() => side.evaluate(readSideHead).then((h) => (h.placeholder === NEW_SIDE ? h : null)), 10000) || await side.evaluate(readSideHead);
      check(blank.placeholder === NEW_SIDE, `a new conversation's message box in the side bar says "${NEW_SIDE}", as Codex's home page there does`, blank);
      const begun = CTR.viewOf([{ type: 'userMessage', text: LONG_TITLE, at: Date.now() - 5000 }], Date.now());
      begun.head = { ...begun.head, title: LONG_TITLE };
      await side.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), begun);
      const titled = await until(() => side.evaluate(readSideHead).then((h) => (h.shown && h.text === LONG_TITLE && h.words ? h : null)), 10000) || await side.evaluate(readSideHead);
      check(titled.shown && titled.text === LONG_TITLE && !titled.bare && !!titled.words && titled.words.cut && titled.words.overflow === 'hidden'
        && titled.words.ellipsis === 'ellipsis' && titled.words.wrap === 'nowrap' && titled.clear,
        'the side bar\'s Codex header puts a long title in its own box, cut with an ellipsis short of the header\'s buttons', titled);
      check(titled.placeholder === FOLLOW_UP, `once the conversation has a message the side bar's box says "${FOLLOW_UP}"`, titled.placeholder);
      await CTR.pointerAway(side);
      await shot('cx-frame-side-title', { features: ['codex-side-title', 'codex-box-placeholder'], part: /secondary/i.test(where.viewId) ? '#workbench\\.parts\\.auxiliarybar' : '#workbench\\.parts\\.sidebar',
        expect: `The chat view in a side bar with a Codex conversation. Its header at the top: the title "${LONG_TITLE.slice(0, 20)}…" cut short with an ellipsis "…" before the header's four buttons, no letter cut in half. The message box at the bottom says "${FOLLOW_UP}".` });
    } finally {
      await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
      await setEngine(engineWas);
    }
  } finally {
    await call('await vscode.workspace.getConfiguration("agentTower.chat").update("codex.channels", undefined, vscode.ConfigurationTarget.Global); return true;').catch(() => {});
    if (typeof manualWas === 'boolean') await ext('return api.test.keepManualApprovals(arg);', manualWas).catch(() => {});
  }
}

/* The side bar the step opens for its page there is left as the step found it: a wide one left open would squeeze the
   editor area of the steps after this one. The tabs it opens are closed however it ends (lib/own-tabs.js). */
module.exports = { run: sideLeftAsFound(ownTabsClosed(run)), readPage, readTrack, readSideHead };
