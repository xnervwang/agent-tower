// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The cards and dialogs of a Codex conversation's page that follow Codex's own page, on the stand-in app-server
 * (test/fake-codex/cl-cards.js with lib/cx-timeline-rows.js's answers):
 *   a question      a question that Codex answers itself if nobody does says so, with no countdown when Codex gives
 *                   no time; it takes the message box's place and moves the focus from the box onto its card, and
 *                   Enter there answers with the first answer, after which the box is back with the focus in it. When
 *                   it comes in while no field has the focus and words are typed in the box, it takes the focus onto
 *                   its card; Down and Up there pick Production and then Staging again, as they do with the focus on
 *                   the log after a click on an empty part of it, and Enter answers with the picked answer, after
 *                   which the box is back with those words and the caret where it was
 *   Review hooks    its dialog takes the focus inside it and keeps it there, Tab and Shift+Tab going round its
 *                   controls; Esc closes it with the focus outside it and gives the message box the focus back
 *   Full access     Shift+Tab in the message box, moving the approval mode on to Full access, asks in the page's own
 *                   dialog, as the approval menu's Full access does, not in VS Code's; Shift+Tab and Tab there go round
 *                   Learn more, Cancel and Confirm, the focus staying in the dialog and the mode unchanged; Esc with
 *                   the focus outside it leaves the mode as it was and gives the message box the focus back
 *   /status         a card over the message box, not a dialog over the page; Context the last call's whole count
 *   the menu        with the approval mode menu open, a command left running in a background terminal, every other
 *                   dialog laid out in the page either shows words or is in content the page skips, which a screen
 *                   reader does not reach: the agent map's, in the closed background pill; the menu then sets the mode
 *                   back to Ask for approval, which Shift+Tab moved on, for the steps after this one
 *   a subagent's    command request asks "Do you want <subagent> to run this command?", with no tag after it
 *   a file's row    the file's name stays whole before a long folder
 *   the plan card   its box to say what to do instead names Codex and is cut with an ellipsis in a narrow page
 *   the other       dialogs of the page, as Codex's dialogs take the keys: a reply's Auto-review stats, Chat memories
 *   dialogs         and the refusal of an Undo keep the focus among their controls, Tab and Shift+Tab going round them,
 *                   and Esc closes each with the focus outside it; Share feedback, which is not modal, goes round
 *                   its controls while the focus is in it and leaves Esc to the message box once the focus moves there;
 *                   the Auto-review stats button's hover goes away once the log is redrawn without that button
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const cx = require('./cx-timeline-rows');
const { ownTabsClosed } = require('./own-tabs');
const FA = require('./cx-cx101menu');
const { clickLog } = require('./focus-back');

const REPO = path.join(__dirname, '..', '..', '..', '..');
const EXTRA = [path.join(REPO, 'test', 'fake-codex', 'cl-cards.js'), require.resolve('./cx-timeline-rows'),
  ...['account', 'status', 'background'].map((n) => path.join(REPO, 'test', 'fake-codex', `${n}.js`))];
/* The turn of the stand-in (test/fake-codex/background.js) that leaves a command running in a background terminal,
   which ends by itself that long after the turn. */
const LEAVE = 'leave for 15000';
const CHANNEL = 'Cards stand-in';
const EDITOR = '#workbench\\.parts\\.editor';
const QUESTION = 'Which environment should I deploy to?';
const NO_WORDS = 'No, and tell Codex what to do differently';
const CHOICES = [{ id: 'accept', label: 'Allow once' }, { id: 'decline', label: 'Deny' }, { id: 'cancel', label: 'Deny and stop the turn' }];
/* A file so deep under the folder that the row for its change cannot show the whole path at any width of a window:
   its folder is about 3000 pixels wide in the page's type, wider than a screen, so that it is cut with the side bar
   closed and in the narrower type of Windows too. */
const KEPT = ['notes', 'kept', 'beside', 'the', 'project', 'for', 'the', 'release', 'that', 'goes', 'out', 'next', 'week', 'with', 'its', 'retry', 'delays', 'and', 'their', 'reasons'];
const DEEP = ['home', 'runner', 'work', '_temp', 'items-work', 'items', 'cards-check', 'tower', 'file', 'ws', ...KEPT, ...KEPT, ...KEPT].join('/');
const FILE = `/${DEEP}/outside-notes.txt`;
const PLAN = '# Import refunds\n\n1. Read the refunds file\n2. Write a row for each refund\n3. Check the totals';

/* In the page: the question over the message box, where the keyboard is, and how many replies named an answer. */
function readAsk() {
  const card = [...document.querySelectorAll('#dock .question.cc-ask.docked')].find((c) => !c.hidden && c.getBoundingClientRect().height > 0) || null;
  const a = document.activeElement;
  const radios = card ? [...card.querySelectorAll('.q-option input[type="radio"]')] : [];
  const labelOf = (i) => (i && i.nextElementSibling ? i.nextElementSibling.textContent.trim() : '');
  const self = card ? card.querySelector('.q-self') : null;
  const input = document.getElementById('input');
  const composer = document.getElementById('composer');
  return { card: card ? { text: (card.innerText || '').replace(/\s+/g, ' ').trim(), self: self && !self.hidden ? self.textContent.trim() : '',
    options: radios.map((r) => ({ label: labelOf(r), checked: r.checked })) } : null,
    /* The message box: whether it is on the page, and what it holds. */
    box: { shown: !!composer && composer.getClientRects().length > 0, text: input ? input.value : null, caret: input ? input.selectionStart : null },
  focus: { box: a === document.getElementById('input'), body: a === document.body, log: a === document.getElementById('log'), inCard: !!card && card.contains(a), onCard: !!card && a === card, tag: a ? a.tagName : '',
    type: a && a.type ? a.type : '', label: a && a.tagName === 'INPUT' ? labelOf(a) : '' },
  replies: ((document.getElementById('log').innerText || '').match(/You picked [A-Za-z ,]+\./g) || []) };
}
/* Picks `label` on the question's card and sends it from the page's script, so that a step can go on when Enter did not
   answer. */
function answerByHand(label) {
  const card = document.querySelector('#dock .question.cc-ask.docked');
  if (!card) return false;
  const r = [...card.querySelectorAll('.q-option input[type="radio"]')].find((i) => i.nextElementSibling && i.nextElementSibling.textContent.trim() === label);
  if (r) r.click();
  const b = card.querySelector('button.q-submit');
  if (b) b.click();
  return !!(r && b);
}
/* In the page: the Review hooks dialog and where the keyboard is. */
function readHooks() {
  const d = document.querySelector('.cx-hk[role="dialog"]');
  const a = document.activeElement;
  return { open: !!d, focusIn: !!d && d.contains(a), focus: a ? `${a.tagName}${a.className ? `.${String(a.className).split(' ').join('.')}` : ''}` : '',
    disabled: !!a && a.disabled === true, box: a === document.getElementById('input') };
}
/* In the page: the approval mode's button, the page's Full access dialog and where the keyboard is. */
function readMode() {
  const b = document.querySelector('#tools .cx-mode');
  const d = document.querySelector('.cx-fa[role="dialog"]');
  return { mode: b ? b.getAttribute('aria-label') : '', dialog: d ? (d.querySelector('.cx-fa-title') || d).textContent.trim() : '',
    box: document.activeElement === document.getElementById('input') };
}
/* In the page: the /status box, where it is and its rows. */
function readStatus() {
  const s = document.getElementById('codexStatus');
  if (!s) return null;
  const dock = document.getElementById('dock');
  const rows = [...s.querySelectorAll('.cx-status-label, .cl-label')].map((l) => [l.textContent.trim(), (l.nextElementSibling ? l.nextElementSibling.textContent : '').trim()]);
  return { inDock: !!dock && dock.contains(s), overPage: !!s.closest('.cl-cover'), role: s.getAttribute('role'), modal: s.getAttribute('aria-modal'),
    rows, box: document.activeElement === document.getElementById('input') };
}
/* In the page: every element that says it is a dialog and has a box laid out, but for those of the approval menu, with
   whether it is drawn (checkVisibility: false within content the page skips, such as a closed details element's,
   which is kept from screen readers too) and how many words it shows. */
function readDialogs() {
  const bg = document.getElementById('background');
  return { pill: !!bg && !bg.hidden && bg.getClientRects().length > 0, open: !!bg && bg.open,
    dialogs: [...document.querySelectorAll('[role="dialog"]')].filter((d) => d.getClientRects().length > 0 && !d.closest('.cx-pop'))
      .map((d) => { const r = d.getBoundingClientRect(); return { cls: String(d.className), id: d.id, label: d.getAttribute('aria-label') || '', box: [r.left, r.top, r.width, r.height].map(Math.round),
        words: (d.innerText || '').trim().length, seen: typeof d.checkVisibility === 'function' ? d.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : null }; }) };
}
/* In the page: the open request's question and whether it shows the tag that names the subagent. */
function readRequest() {
  const card = [...document.querySelectorAll('.permission:not(.settled)')].find((c) => !c.hidden && c.getBoundingClientRect().height > 0);
  if (!card) return null;
  const title = card.querySelector('.perm-title');
  const tag = title ? title.querySelector('.from-sub') : null;
  return { title: title ? (title.innerText || '').replace(/\s+/g, ' ').trim() : '', label: (card.querySelector('.perm-label') || {}).textContent || '',
    tag: !!tag && !tag.hidden && tag.getClientRects().length > 0 };
}
/* In the page: the row of the file's change in the log, with its name and folder and whether each is cut. */
function readFileRow() {
  const row = [...document.querySelectorAll('#log .tool')].find((r) => r.querySelector('.tool-dir:not([hidden])'));
  if (!row) return null;
  const part = (n) => (n ? { text: n.textContent.trim(), cut: n.scrollWidth > n.clientWidth + 1, width: Math.round(n.getBoundingClientRect().width) } : null);
  return { name: part(row.querySelector('.tool-summary')), dir: part(row.querySelector('.tool-dir')), width: Math.round(row.getBoundingClientRect().width) };
}
/* In the page: the text box of the Implement this plan? card, where the user says what to do instead. */
function readPlanBox() {
  const ask = document.getElementById('implementAsk');
  const w = document.querySelector('.cx-impl-words');
  if (!ask || ask.hidden || !w) return null;
  const cs = getComputedStyle(w);
  /* The width of the box's text in the box's own font, and the box's inner width. */
  const ink = document.createElement('canvas').getContext('2d');
  ink.font = cs.font;
  const words = ink.measureText(w.placeholder).width;
  const room = w.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
  return { page: innerWidth, placeholder: w.placeholder, overflow: cs.textOverflow, wrap: cs.whiteSpace, width: Math.round(w.getBoundingClientRect().width),
    right: Math.round(w.getBoundingClientRect().right), card: Math.round(ask.getBoundingClientRect().right), words: Math.round(words), room: Math.round(room) };
}

const focusOnBox = () => document.activeElement === document.getElementById('input');
/* The words typed in the message box before the second question comes. */
const DRAFT = 'and then the rollout notes';
/* Posts `m` to the page as its host would. */
const hear = (chat, m) => chat.evaluate((x) => window.postMessage(x, '*'), m);

/*
 * The other dialogs of a Codex page `chat`, Auto-review stats opened from its button and the others by the host's
 * message that opens them, with the keys Codex's dialogs take: a reply's Auto-review stats, Chat memories and an
 * Undo's refusal keep the focus among their controls (Tab and Shift+Tab four times each) and close on Esc with the
 * focus outside them. Share feedback is not modal: Tab moves round its controls while the focus is inside it, Esc
 * pressed there closes it, and once the focus is back in the message box Esc is the box's. `post` draws a made-up
 * conversation, `at` and `now` its times.
 */
async function otherDialogs(t, chat, post, at, now) {
  const { page, check, until } = t;
  const keys = async (sel) => ({ on: await FA.boxKeys({ page, until }, chat, sel, 'Tab', 4), back: await FA.boxKeys({ page, until }, chat, sel, 'Shift+Tab', 4) });
  const opened = (sel) => until(() => chat.evaluate((s) => { const d = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length > 0); return d ? true : null; }, sel), 8000);
  const gone = (sel) => until(() => chat.evaluate((s) => ([...document.querySelectorAll(s)].some((x) => x.getClientRects().length > 0) ? null : true), sel), 3000);
  const blurEsc = async () => {
    await chat.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
    await page.keyboard.press('Escape');
  };

  /* A turn in which auto-review rejected a command: its reply's Auto-review stats button opens the box. */
  const turn = [{ type: 'userMessage', text: 'Check the build.', at: at(1) }, { type: 'turnStart', turnId: 'rv1', at: at(1) },
    { type: 'text', delta: 'The build passes.', at: at(2) }, { type: 'turnEnd', turnId: 'rv1', reason: 'endTurn', at: at(3) }];
  await post(cx.viewOf(turn, now));
  await until(() => chat.evaluate(() => (document.querySelector('#log .reply-acts') ? true : null)), 8000);
  await hear(chat, { type: 'cxChromeTurnExtras', turns: [{ turnId: 'rv1', autoReview: { acceptedCount: 1, rejectedCount: 1,
    commands: [{ command: 'rm -rf build', decision: 'rejected', durationMs: 1200, rationale: 'It deletes the build folder.' }] } }] });
  const TURN = '.cx-turn-box[role="dialog"]';
  const reviewBtn = await until(() => chat.evaluate(() => { const b = document.querySelector('#log .cx-review-btn'); return b && b.getClientRects().length ? true : null; }), 8000);
  if (check(!!reviewBtn, 'a reply whose turn\'s auto-review rejected a command has its Auto-review stats button')) {
    await chat.click('#log .cx-review-btn', { timeout: 5000 }).catch(() => {});
    if (check(!!(await opened(TURN)), 'the button opens Auto-review stats over the page')) {
      const k = await keys(TURN);
      check(FA.wentRound(k.on) && FA.wentRound(k.back), 'in it Tab and Shift+Tab keep the focus on its controls, as in Codex\'s dialog', k);
      await blurEsc();
      const shut = await gone(TURN);
      const back = await chat.evaluate(() => { const a = document.activeElement; return !!a && a.classList.contains('cx-review-btn'); });
      check(!!shut && back, 'Esc closes it with the focus outside it and gives the focus back to the button', { shut, back });
      /* The button's hover is shown by giving the focus back to the button, or failing that by resting the pointer on
         it. It must go away once the log, and the button with it, is redrawn: no hover box may stay on the page unless
         a control there refers to it with aria-describedby (codex-chrome.js watchTip). */
      const tipUp = () => chat.evaluate(() => {
        const b = document.querySelector('#log .cx-review-btn');
        const ids = b ? String(b.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean) : [];
        return ids.some((id) => { const box = document.getElementById(id); return !!box && box.getClientRects().length > 0; }) || null;
      });
      let shown = await until(tipUp, 1500) ? 'focus' : '';
      if (!shown) { await chat.hover('#log .cx-review-btn', { timeout: 3000 }).catch(() => {}); shown = await until(tipUp, 3000) ? 'hover' : ''; }
      await chat.evaluate(() => { const b = document.querySelector('#log .cx-review-btn'); if (b) b.dataset.cxDrawnBefore = '1'; });
      await post(cx.viewOf(turn, now));
      /* `left`: the hover boxes showing that no control's aria-describedby (a list of ids) names; `tips`: the words of
         each hover box showing. */
      const orphans = () => chat.evaluate(() => {
        const described = new Set([...document.querySelectorAll('[aria-describedby]')].flatMap((e) => e.getAttribute('aria-describedby').split(/\s+/)));
        const showing = [...document.querySelectorAll('.cx-tip')].filter((x) => x.getClientRects().length);
        return { replaced: !document.querySelector('[data-cx-drawn-before]'), left: showing.filter((x) => !described.has(x.id)).map((x) => x.textContent), tips: showing.map((x) => x.textContent) };
      });
      const after = await until(async () => { const r = await orphans(); return r.replaced && !r.left.length ? r : null; }, 3000) || await orphans();
      check(!!shown && after.replaced && !after.left.length, 'its hover goes away once the log is redrawn without that button', { shown, ...after });
      /* The reply's … button is named only by its title: with the pointer on it the log draws that as its tip
         (codex-timeline.js showTip), which … refers to as well. After the redraw … is where the Auto-review stats button
         was, so a pointer left there can come onto it without a move. */
      await chat.hover('#log .reply-more', { timeout: 3000 }).catch(() => {});
      const more = await until(async () => { const r = await orphans(); return r.tips.includes('More actions') ? r : null; }, 3000) || await orphans();
      check(more.tips.includes('More actions') && !more.left.length, 'the pointer on the reply\'s … button shows its "More actions" tip, which the button refers to with aria-describedby', more);
      await cx.pointerAway(chat);
    }
  }

  /* Chat memories, as /memories opens it. */
  const MEM = '.cx-mem[role="dialog"]';
  await hear(chat, { type: 'codexMemoriesOpen', use: true, generate: false, started: false });
  if (check(!!(await opened(MEM)), 'Chat memories opens over the page')) {
    const k = await keys(MEM);
    check(FA.wentRound(k.on) && FA.wentRound(k.back), 'in it Tab and Shift+Tab go round its two switches and Done without leaving the dialog, as in Codex\'s dialog', k);
    await blurEsc();
    const shut = await gone(MEM);
    check(!!shut && await chat.evaluate(focusOnBox), 'Esc closes it with the focus outside it, and the message box has the focus', { shut });
  }

  /* An Undo Codex refused, as its host says it. */
  const UNDO = '.cx-undo-dialog[role="dialog"]';
  await hear(chat, { type: 'codexUndoOn', on: true });
  await hear(chat, { type: 'codexUndoDone', turnId: 'rv1', action: 'undo', ok: false, title: 'No changes reverted', detail: 'There were issues reverting some files',
    lists: [{ heading: 'Skipped (1)', paths: [{ label: 'a.txt', path: '/w/a.txt' }] }] });
  if (check(!!(await opened(UNDO)), 'an Undo Codex refused shows its dialog')) {
    const k = await keys(UNDO);
    check(FA.wentRound(k.on) && FA.wentRound(k.back), 'in it Tab and Shift+Tab go round ×, the file and Close without leaving the dialog, as in Codex\'s dialog', k);
    await blurEsc();
    check(!!(await gone(UNDO)), 'Esc closes it with the focus outside it');
  }

  /* Share feedback, which the host opens for /feedback. Like Codex's, it is not modal. */
  const FB = '.cx-fb[role="dialog"][aria-modal="false"]';
  await hear(chat, { type: 'codexFeedbackOpen', kinds: [{ id: 'bug', label: 'Bug' }, { id: 'other', label: 'Other' }] });
  if (check(!!(await opened(FB)), 'Share feedback opens over the page')) {
    const k = await keys(FB);
    check(FA.wentRound(k.on) && FA.wentRound(k.back), 'with the focus in it Tab and Shift+Tab go round its controls, as in Codex\'s dialog', k);
    await chat.evaluate(() => document.getElementById('input').focus());
    await page.keyboard.press('Escape');
    const stays = await chat.evaluate((s) => ({ open: !!document.querySelector(s), box: document.activeElement === document.getElementById('input') }), FB);
    check(stays.open && stays.box, 'the page under it stays usable: Esc pressed in the message box leaves it open and does not move the focus, as Codex\'s does', stays);
    await chat.evaluate(() => { const d = document.querySelector('.cx-fb-details'); if (d) d.focus(); });
    await page.keyboard.press('Escape');
    const shut = await gone(FB);
    check(!!shut && await chat.evaluate(focusOnBox), 'Esc pressed inside it closes it and gives the message box the focus', { shut });
  }
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, sleep } = t;
  const gateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-cards-'));
  const gate = path.join(gateDir, 'go');
  const env = { FAKE_CODEX_EXTRA: EXTRA.join(path.delimiter), CL_CARDS_GATE: gate };
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  try {
    const opened = await cx.codexPage(t, env, CHANNEL);
    if (!check(!!opened, 'a new Codex conversation on the stand-in app-server opens in a tab')) return;
    const { chat } = opened;
    const ask = () => chat.evaluate(readAsk);
    const answered = (n) => until(async () => { const r = await ask(); return r.replies.length >= n ? r : null; }, 10000);

    /* ── a question with nothing to count down, answered by Enter in the empty box ── */
    await chat.fill('#input', 'cl-ask');
    await chat.press('#input', 'Enter');
    const one = await until(async () => { const r = await ask(); return r.card && r.card.options.length >= 2 ? r : null; }, 30000) || await ask();
    if (check(!!one.card && one.card.text.includes(QUESTION), `Codex's question "${QUESTION}" waits over the message box with its answers`, one)) {
      check(/answers this itself/.test(one.card.self) && !/\d+\s*s\b/.test(one.card.self),
        'Codex gave no time for its own answer, so the card says Codex will answer it, with no countdown', one.card.self);
      const placed = await until(async () => { const r = await ask(); return r.focus.inCard && !r.box.shown ? r : null; }, 5000) || await ask();
      check(placed.focus.inCard && !placed.box.shown, 'the question takes the message box\'s place, the box and its row out of the page, and moves the focus from the box onto its card, as on Codex\'s page', { focus: placed.focus, box: placed.box });
      await cx.pointerAway(chat);
      await shot('cx-cards-ask', { features: ['codex-question-first-answer'], part: EDITOR,
        expect: `A Codex conversation with the message "cl-ask". At the foot of the page, in the message box's place, the question card "${QUESTION}" with its answers Staging and Production, each with a grey description, a box to write your own, Submit answer, and a line saying Codex answers this itself if you do not, with no number of seconds. Under the card only the Work locally strip, a bar of its own; not there: the message box and the row of buttons under it.` });
      await page.keyboard.press('Enter');
      const byEnter = await answered(1);
      check(!!byEnter && byEnter.replies[0] === 'You picked Staging.', 'Enter on the card answers with the first answer, Staging, as on Codex\'s card', byEnter || await ask());
      const back = await until(async () => { const r = await ask(); return r.box.shown && r.focus.box ? r : null; }, 5000) || await ask();
      check(back.box.shown && back.focus.box, 'once it is answered the message box is back, with the focus in it', { box: back.box, focus: back.focus });
      /* With no turn running and nothing open, Esc with the focus on the log moves the focus to the message box, as on
         Codex's own page (codex-chrome.js escToBox). */
      const idle = await until(() => chat.evaluate(() => (document.body.dataset.status === 'idle' ? true : null)), 15000);
      const onTheLog = await clickLog(t, chat);
      await page.keyboard.press('Escape');
      const boxAgain = await until(() => chat.evaluate(focusOnBox).then((x) => (x ? true : null)), 3000);
      check(!!idle && onTheLog.at === 'log' && !!boxAgain, 'with no turn running, Esc with the focus on the log moves the focus to the message box, as on Codex\'s page', { idle: !!idle, from: onTheLog, box: !!boxAgain });
      if (!byEnter) { await chat.evaluate(answerByHand, 'Staging'); await answered(1); }
    }

    /* ── the same question, asked while the keyboard is in no field ── */
    await chat.fill('#input', 'cl-ask hold');
    await chat.press('#input', 'Enter');
    /* Words typed while the turn runs, before the question comes, with the caret 5 characters from their end. */
    await chat.fill('#input', DRAFT);
    await chat.evaluate((n) => { const i = document.getElementById('input'); i.setSelectionRange(n, n); }, DRAFT.length - 5);
    await chat.evaluate(() => { const a = document.activeElement; if (a && typeof a.blur === 'function') a.blur(); });
    const away = await ask();
    check(away.focus.body, 'the step leaves the keyboard in no field before the question comes', away.focus);
    fs.writeFileSync(gate, 'go');
    const two = await until(async () => { const r = await ask(); return r.card && r.card.options.length >= 2 && r.replies.length === 1 ? r : null; }, 30000) || await ask();
    if (check(!!two.card, 'the second question waits over the message box', two)) {
      const hidden = await until(async () => { const r = await ask(); return !r.box.shown ? r : null; }, 5000) || await ask();
      check(!hidden.box.shown && hidden.box.text === DRAFT, 'while it waits the message box is out of the page, the words typed before it still in the box', hidden.box);
      const onFirst = await until(async () => { const r = await ask(); return r.focus.inCard ? r : null; }, 5000) || await ask();
      check(onFirst.focus.onCard,
        'asked while no field has the focus, the question puts the focus on its card, as Codex does with its question card', onFirst.focus);
      /* Up and Down on the card, as on Codex's: the card starts on Staging, Down picks Production and Up picks Staging
         again, without sending anything and with the focus left on the card. */
      const pickedOf = (r) => (r.card ? r.card.options.filter((o) => o.checked).map((o) => o.label).join(',') : '');
      await page.keyboard.press('ArrowDown');
      const downed = await until(async () => { const r = await ask(); return pickedOf(r) === 'Production' ? r : null; }, 5000) || await ask();
      check(pickedOf(downed) === 'Production' && downed.focus.onCard && downed.replies.length === 1,
        'Down on the card picks Production, the answer after Staging, without sending anything and with the focus left on the card', downed);
      await page.keyboard.press('ArrowUp');
      const upped = await until(async () => { const r = await ask(); return pickedOf(r) === 'Staging' ? r : null; }, 5000) || await ask();
      check(pickedOf(upped) === 'Staging' && upped.focus.onCard && upped.replies.length === 1, 'and Up picks Staging again', upped);
      /* The arrows work on the card from outside it too, since Codex's page handles them page-wide while its card
         waits: a click on an empty part of the log focuses the log, Down there picks Production on the card without
         sending anything and with the focus left on the log, and Up picks Staging again. */
      const onLog = await clickLog(t, chat);
      check(onLog.clicked && onLog.at === 'log', "a click on an empty part of the log while the question waits focuses the log", onLog);
      await page.keyboard.press('ArrowDown');
      const fromLog = await until(async () => { const r = await ask(); return pickedOf(r) === 'Production' ? r : null; }, 5000) || await ask();
      check(pickedOf(fromLog) === 'Production' && fromLog.focus.log && fromLog.replies.length === 1,
        "Down with the focus on the log picks Production on the waiting card, sends nothing and leaves the focus on the log, as Codex's page handles its card's arrows from anywhere but a text field", fromLog);
      await page.keyboard.press('ArrowUp');
      const backFromLog = await until(async () => { const r = await ask(); return pickedOf(r) === 'Staging' ? r : null; }, 5000) || await ask();
      check(pickedOf(backFromLog) === 'Staging' && backFromLog.focus.log && backFromLog.replies.length === 1, 'and Up there picks Staging again', backFromLog);
      await chat.evaluate(() => { const c = document.querySelector('#dock .question.cc-ask.docked'); if (c) c.focus(); });
      await until(async () => ((await ask()).focus.onCard ? true : null), 5000);
      await page.keyboard.press('Enter');
      const byCard = await answered(2);
      check(!!byCard && byCard.replies[1] === 'You picked Staging.', 'Enter there answers with the first answer, Staging', byCard || await ask());
      const kept = await until(async () => { const r = await ask(); return r.box.shown && r.focus.box ? r : null; }, 5000) || await ask();
      check(kept.box.shown && kept.focus.box && kept.box.text === DRAFT && kept.box.caret === DRAFT.length - 5,
        'once it is answered the message box is back with the focus in it, holding the words typed before the question, with the caret where it was', { box: kept.box, focus: kept.focus });
      await chat.fill('#input', '');
      if (!byCard) { await chat.evaluate(answerByHand, 'Staging'); await answered(2); }
    }

    /* ── Review hooks: the focus in its dialog, Esc closing it ── */
    const hooksBtn = await until(() => chat.evaluate(() => { const b = document.querySelector('#tools .cx-hooks-btn'); return b && b.getClientRects().length ? true : null; }), 15000);
    if (check(!!hooksBtn, 'a hook waiting for the user\'s trust shows the Review hooks button under the message box')) {
      await chat.click('#tools .cx-hooks-btn');
      const hk = await until(() => chat.evaluate(readHooks).then((r) => (r.open ? r : null)), 5000) || await chat.evaluate(readHooks);
      check(hk.open && hk.focusIn && !hk.disabled, 'its dialog opens with the focus inside it, on something that can take it', hk);
      await shot('cx-cards-hooks', { features: ['codex-hooks-dialog-focus'], part: EDITOR,
        expect: 'Over the dimmed Codex conversation a dialog "Review hooks" listing one hook, "1 - Check commands", with a New badge and a box to tick, the box with the keyboard\'s focus ring; at its foot "You can change this later in settings", Not now, Allow all and a dimmed Allow selected.' });
      const HK = '.cx-hk[role="dialog"]';
      const on = await FA.boxKeys({ page, until }, chat, HK, 'Tab', 4);
      const back = await FA.boxKeys({ page, until }, chat, HK, 'Shift+Tab', 4);
      check(FA.wentRound(on) && FA.wentRound(back), 'in it Tab and Shift+Tab go round its controls without leaving the dialog, as in Codex\'s dialog', { on, back });
      await chat.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
      await page.keyboard.press('Escape');
      const shut = await until(() => chat.evaluate(readHooks).then((r) => (!r.open ? r : null)), 3000) || await chat.evaluate(readHooks);
      check(!shut.open && shut.box, 'Esc closes it with the focus outside it, and the message box has the focus', shut);
      if (shut.open) await chat.evaluate(() => { const b = [...document.querySelectorAll('.cx-hk button')].find((x) => x.textContent === 'Not now'); if (b) b.click(); });
    }

    /* ── Shift+Tab on to Full access ── */
    await chat.evaluate(() => document.getElementById('input').focus());
    const vsDialog = () => page.evaluate(() => { const d = document.querySelector('.monaco-dialog-box'); return d ? (d.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 200) : ''; });
    let asked = null;
    for (let i = 0; i < 3 && !asked; i++) {
      const was = await chat.evaluate(readMode);
      await page.keyboard.press('Shift+Tab');
      asked = await until(async () => {
        const m = await chat.evaluate(readMode);
        const vs = await vsDialog();
        return m.dialog || vs ? { page: m.dialog, vs, mode: m.mode } : null;
      }, 1500, 100);
      if (!asked) await until(async () => ((await chat.evaluate(readMode)).mode !== was.mode ? true : null), 3000);
    }
    if (check(!!asked, 'Shift+Tab in the message box moves the approval mode on until it reaches Full access, which asks before it switches', asked)) {
      check(!!asked.page && !asked.vs && /Full Access/i.test(asked.page), 'it asks in the page\'s own dialog, as the approval menu\'s Full access does, not in VS Code\'s', asked);
      if (asked.page) {
        await shot('cx-cards-full-access', { features: ['codex-full-access-shift-tab'], part: EDITOR,
          expect: 'Over the dimmed Codex conversation the page\'s own dialog "Turn on Full Access?" with a warning mark, what Full access allows item by item (Files and folders, Terminal commands, Internet and connected apps), a line on its risks with Learn more, and Cancel and Confirm at its foot. No VS Code dialog is open.' });
        const round = await FA.faKeys({ page, until }, chat, 'Shift+Tab', 4);
        const onward = await FA.faKeys({ page, until }, chat, 'Tab', 4);
        const held = await chat.evaluate(readMode);
        check(FA.wentRound(round) && FA.wentRound(onward) && !!held.dialog && held.mode === asked.mode,
          'in it Shift+Tab and Tab go round Learn more, Cancel and Confirm without leaving the dialog, and the mode stays as it was', { round, onward, mode: held.mode, asked: asked.mode });
        /* Esc with the focus outside it, as after a click on its words. */
        await chat.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
        await page.keyboard.press('Escape');
        const back = await until(() => chat.evaluate(readMode).then((r) => (!r.dialog ? r : null)), 3000) || await chat.evaluate(readMode);
        check(!back.dialog && back.box && !/Full access/i.test(back.mode), 'with the focus outside it, Esc cancels it: the mode is not Full access and the message box has the focus again', back);
      } else if (asked.vs) await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Cancel$/ }).first().click({ timeout: 5000 }).catch(() => {});
    }

    /* ── /status after a turn that used the context ── */
    await chat.fill('#input', 'Run it.');
    await chat.press('#input', 'Enter');
    await until(() => chat.evaluate(() => (/Running it\./.test(document.getElementById('log').innerText || '') && document.getElementById('stop').hidden ? true : null)), 15000);
    await chat.fill('#input', '/status');
    await until(() => chat.evaluate(() => { const m = document.getElementById('menu'); const lit = m && !m.hidden ? m.querySelector('.menu-item.active') : null; return lit && /Status/.test(lit.textContent) ? true : null; }), 8000);
    await page.keyboard.press('Enter');
    const st = await until(() => chat.evaluate(readStatus), 10000);
    if (check(!!st, '"/status" and Enter show Codex\'s status', st)) {
      check(st.inDock && !st.overPage && st.modal !== 'true', 'it is a card over the message box, as Codex\'s /status, not a dialog over the page', st);
      const context = (st.rows.find((r) => /^Context/.test(r[0])) || [])[1] || '';
      check(/\(150 used \/ 400K\)/.test(context), 'its Context counts all 150 tokens of the last call, input and output, as Codex\'s /status does', st.rows);
      check(st.box, 'the message box keeps the focus while it shows', st);
      await cx.pointerAway(chat);
      await shot('cx-cards-status', { features: ['codex-status-card'], part: EDITOR,
        expect: 'A Codex conversation whose last reply is "Running it.". Right above the message box, not over the page, a card titled "Status" with Close at its right; under it rows in a monospaced font: "Session/Chat:" with a long id, "Context:" with "100% left (150 used / 400K)", and "Rate limit:" with its value. The page behind is not dimmed.' });
      await page.keyboard.press('Escape');
      const gone = await until(() => chat.evaluate((s) => (document.getElementById('codexStatus') ? null : { box: document.activeElement === document.getElementById(s) }), 'input'), 3000);
      check(!!gone && gone.box, 'Esc closes it and the message box has the focus', gone);
    }

    /* ── the dialogs a screen reader can reach while the approval mode menu is open ── */
    await chat.fill('#input', LEAVE);
    await chat.press('#input', 'Enter');
    const left = await until(() => chat.evaluate(readDialogs).then((r) => (r.pill ? r : null)), 15000) || await chat.evaluate(readDialogs);
    check(left.pill && !left.open, 'the turn leaves a command running: the background pill shows under the message box, closed', left);
    await chat.click('#tools .cx-mode');
    const menu = await until(() => chat.evaluate(() => (document.querySelector('.cx-pop.cx-modes') ? true : null)), 5000);
    if (check(!!menu, 'the approval mode button opens its menu')) {
      const seen = await chat.evaluate(readDialogs);
      console.log(`    dialogs laid out with the approval menu open: ${JSON.stringify(seen)}`);
      check(seen.dialogs.every((d) => d.seen === false || d.words > 0),
        'with the approval mode menu open, every other dialog laid out in the page either shows words or is in content the page skips, which a screen reader does not reach', seen);
      await chat.evaluate(() => { const b = [...document.querySelectorAll('.cx-pop.cx-modes .cx-pop-item')].find((x) => /^Ask for approval/.test((x.querySelector('.cx-pop-name') || x).textContent.trim())); if (b) b.click(); });
    }
    const reset = await until(() => chat.evaluate(readMode).then((r) => (/Ask for approval/.test(r.mode) ? r : null)), 5000) || await chat.evaluate(readMode);
    check(/Ask for approval/.test(reset.mode), 'the menu sets the approval mode back to Ask for approval', reset);
    await until(() => chat.evaluate(readDialogs).then((r) => (!r.pill ? true : null)), 30000);

    /* ── made-up turns on a second page: a subagent's request, a file's row, the plan card ── */
    const second = await cx.codexPage(t, env, CHANNEL);
    if (!check(!!second, 'a second Codex conversation opens in a tab')) return;
    const c2 = second.chat;
    const post = (v) => c2.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
    const now = Date.now();
    const at = (s) => now - 60000 + s * 1000;
    const start = [{ type: 'userMessage', text: 'Run the tests through the helper.', at: at(1) }, { type: 'turnStart', turnId: 'cc1', at: at(1) }];
    await post(cx.viewOf([...start,
      { type: 'permission', requestId: 'cc-sub-1', subagent: { childId: 'th-sub-1', title: 'Test runner' },
        request: { kind: 'command', tool: 'shell', heading: 'Terminal', title: 'Do you want Test runner to run this command?', summary: 'npm test', command: 'npm test', cwd: '/w', choices: CHOICES } },
    ], now));
    const sub = await until(() => c2.evaluate(readRequest), 8000) || await c2.evaluate(readRequest);
    check(!!sub && /^Do you want Test runner to run this command\?/.test(sub.title) && !sub.title.includes('#') && !sub.tag,
      'a subagent\'s command request asks "Do you want Test runner to run this command?", as Codex words it, with no "#from subagent" tag after it', sub);
    await cx.pointerAway(c2);
    await shot('cx-cards-subagent', { features: ['codex-subagent-ask-words'], part: EDITOR,
      expect: 'At the foot of the page, right above Work locally, the message box hidden while it waits, the request "Do you want Test runner to run this command?" in bold, with no "#" or "from subagent" after it, "$ npm test" under it and the numbered answers Allow once, Deny and Deny and stop the turn.' });

    await post(cx.viewOf([...start,
      { type: 'toolCall', id: 'cc-edit-1', name: 'apply_patch', input: { patchText: `*** Begin Patch\n*** Add File: ${FILE}\n+Notes kept beside the project.\n*** End Patch`, path: FILE }, at: at(2) },
      { type: 'permission', requestId: 'cc-edit-perm', toolId: 'cc-edit-1',
        request: { kind: 'edit', tool: 'apply_patch', heading: 'Edit files', title: 'Allow Codex to edit the following file?', summary: `Edit ${FILE}`, path: FILE, files: [{ path: FILE }], choices: CHOICES } },
    ], now));
    const row = await until(() => c2.evaluate(readFileRow), 8000) || await c2.evaluate(readFileRow);
    check(!!row && !!row.name && row.name.text === 'outside-notes.txt' && !row.name.cut && !!row.dir && row.dir.cut,
      'the row of the change shows the file name "outside-notes.txt" whole, and only its long folder is cut', row);
    await cx.pointerAway(c2);
    await shot('cx-cards-file-row', { features: ['codex-file-row-name'], part: EDITOR,
      expect: 'In the log a row "Edit outside-notes.txt" with the file\'s name whole, then its long folder in grey cut with an ellipsis at the row\'s end; at the foot of the page, over Work locally, the request "Make this edit to outside-notes.txt?", the message box not shown while it waits.' });

    await otherDialogs(t, c2, post, at, now);

    const toggle = await until(() => c2.evaluate(() => { const b = document.getElementById('planToggle'); return b && !b.hidden ? true : null; }), 15000);
    if (check(!!toggle, 'the Codex page offers plan mode')) {
      await c2.evaluate(() => document.getElementById('planToggle').click());
      await until(() => c2.evaluate(() => (document.getElementById('planToggle').getAttribute('aria-pressed') === 'true' ? true : null)), 10000);
      const working = [{ type: 'userMessage', text: 'Plan how refunds are imported.', at: at(1) }, { type: 'turnStart', turnId: 'pl1', at: at(1) },
        { type: 'text', delta: 'Here is how I would import them.', at: at(3) },
        { type: 'other', kind: 'plan', title: 'Proposed plan', id: 'plan:pl1', status: 'done', text: PLAN, at: at(4) }];
      await post(cx.viewOf(working, now));
      await until(() => c2.evaluate(() => (!document.getElementById('stop').hidden ? true : null)), 5000);
      await post(cx.viewOf([...working, { type: 'turnEnd', turnId: 'pl1', reason: 'endTurn', at: at(5) }], now));
      const box = await until(() => c2.evaluate(readPlanBox), 10000);
      if (check(!!box, 'Implement this plan? asks about the plan over the message box', box)) {
        check(box.placeholder === NO_WORDS, `the placeholder of its box is "${NO_WORDS}", as on Codex's plan card`, box);
        const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
        /* As narrow as the side bar Codex's plan card was seen in: there the words do not fit the box in any system's font. */
        const NARROW = 300;
        let share = area > 0 ? Math.min(0.85, Math.max(0.1, NARROW / area)) : 0.3;
        let got = null;
        for (let i = 0; i < 6; i++) {
          await layout(share);
          got = await until(async () => { const x = await c2.evaluate(readPlanBox); return x && Math.abs(x.page - share * area) < share * area * 0.2 ? x : null; }, 5000, 200) || await c2.evaluate(readPlanBox);
          if (got && Math.abs(got.page - NARROW) <= 3) break;
          share = Math.min(0.85, Math.max(0.08, share + (NARROW - (got ? got.page : 0)) / area));
        }
        check(!!got && got.page <= 340 && got.words > got.room && got.overflow === 'ellipsis' && got.wrap === 'nowrap' && got.right <= got.card,
          'in a narrow page the box stays inside the card, and words wider than it end in an ellipsis instead of being cut at its edge', got);
        await cx.pointerAway(c2);
        await shot('cx-cards-plan-narrow', { features: ['codex-plan-card-ellipsis'], part: EDITOR,
          expect: 'A narrow Codex conversation, about 300 pixels wide, at the left of the editor area. At the foot of the page, in the message box\'s place, the card "Implement this plan?" with only the Work locally strip under it and no message box, with the row "1 Yes, implement this plan" picked, as an answer of Codex\'s card: the row lit a little lighter than the card, not a filled button, its "1" in a small square filled in green, and at the row\'s right end two small faint arrows, one up and one down; under it "2" in a small outlined square and a box whose grey words "No, and tell Codex what to do differently" are cut with an ellipsis "…" at the box\'s right end, inside the card.' });
        await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
      }
    }
    await cx.closeTab(call, second.uri);
    await cx.closeTab(call, opened.uri);
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await cx.dropStandIn(call);
    await sleep(0);
  }
}

/* Its two tabs are closed however the step ends, by the ids they are named by (lib/own-tabs.js). */
module.exports = { run: ownTabsClosed(run) };
