// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * AskUserQuestion in a Claude Code conversation, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/t6-asks-questions.js), as Claude Code's panel's new look draws it. Two questions: the card
 * above the message box, no wider than the page and with no scroll bar across it, has their headers as its first row,
 * beside its fold and close buttons, each not yet answered after a small ring, the one shown underlined, and no title;
 * the question is in bold at 14px, its choices have no frames, and while none is picked Next question cannot be
 * pressed; the call's row in the log is named "2 questions". An answer picked on the first goes on to the second by
 * itself, and the main button says "Submit answers" with "1 of 2 answered" at its right end and no dot between them;
 * back on the first, its header has a tick and
 * the main button, Next question, holds "1 of 2 answered" at its right end. The second's last choice is Other, a choice
 * like the others whose box, "Type your answer…", shows once it is picked and counts once it has words. Answered, the
 * row in the log is still named "2 questions" and holds the form with the answers ticked, and the model's reply names
 * them. One question: its header heads the card, with no title. Closed with the card's ×, its row says Dismissed. After
 * a reload the conversation, read again from its transcript, shows both rows as they were: the answers ticked, the
 * other Dismissed, and no failed call in their place.
 */
const { open } = require('./t6-asks-claude');
const Q = require('../helper/stand-in-turns/t6-asks-questions');

const EDITOR = '#workbench\\.parts\\.editor';
const TURN = '[turn:t6-asks-questions]';

/* The question card waiting above the message box, and the call's row in the log. */
function readCard() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
  const asking = [...document.querySelectorAll('#log .tool.asking')].filter(shown).pop();
  const row = asking ? text(asking.querySelector('.tool-name')) : '';
  const card = document.querySelector('.question.cc-ask.docked');
  if (!card) return { card: false, row };
  const style = (n, pseudo) => getComputedStyle(n, pseudo || null);
  /* Whether `n` draws a line at its bottom: a border, or the text's underline. */
  const underlined = (n) => {
    const s = style(n);
    return (s.borderBottomStyle !== 'none' && parseFloat(s.borderBottomWidth) >= 1 && !/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(s.borderBottomColor)) || /underline/.test(s.textDecorationLine);
  };
  /* What a header draws before or beside its name: a ring (a round outline, ○, or the codicon circle-outline or
     circle-large-outline), a tick (✓, or the codicon check or pass), in its words, its ::before or ::after, or an icon. */
  const marks = (t) => {
    const pseudo = ['::before', '::after'].map((p) => style(t, p)).filter((s) => s.content && s.content !== 'none' && s.display !== 'none');
    const words = `${t.textContent} ${pseudo.map((s) => s.content).join(' ')}`;
    const icons = (names) => [...t.querySelectorAll(names.map((n) => `.codicon-${n}`).join(', '))].some(shown);
    const ring = /[○\uEABC\uEBB5]/.test(words) || icons(['circle-outline', 'circle-large-outline'])
      || pseudo.some((s) => s.borderRadius === '50%' && s.borderTopStyle !== 'none' && parseFloat(s.width) > 0);
    const tick = /[✓✔\uEAB2\uEBA4]/.test(words) || icons(['check', 'pass']);
    return { ring, tick };
  };
  /* Whether an element draws a frame: a border of some width in a colour that shows. */
  const framed = (n) => { const s = style(n); return s.borderTopStyle !== 'none' && parseFloat(s.borderTopWidth) > 0 && !/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(s.borderTopColor); };
  const head = card.querySelector('.q-card-head');
  const first = head ? [...head.children].find(shown) : null;
  const tabs = [...card.querySelectorAll('.q-card-head .q-tab')].filter(shown).map((t) => ({ label: text(t.querySelector('.q-tab-label')),
    active: t.classList.contains('active'), answered: t.classList.contains('answered'), underlined: underlined(t), ...marks(t) }));
  const title = card.querySelector('.q-card-title');
  const field = [...card.querySelectorAll('.q-field')].find((b) => !b.hidden);
  const legend = field ? field.querySelector('legend') : null;
  const other = field ? field.querySelector('.q-other-row') : null;
  const box = other ? other.querySelector('input.q-other') : null;
  const submit = card.querySelector('.q-submit');
  const count = card.querySelector('.q-count');
  const input = document.getElementById('input');
  const page = document.scrollingElement || document.documentElement;
  /* The words the main button shows, those its parts draw before or after themselves included. */
  const drawn = submit ? [submit, ...submit.querySelectorAll('*')].flatMap((n) => ['::before', '::after'].map((p) => style(n, p).content))
    .filter((c) => c && c !== 'none' && c !== 'normal' && c !== '""').map((c) => c.replace(/^"|"$/g, '')).join(' ') : '';
  return {
    card: true, row, inDock: !!card.closest('#dock'), above: !!input && card.getBoundingClientRect().bottom <= input.getBoundingClientRect().top + 1,
    newLook: card.classList.contains('cc-tabs'),
    fits: card.getBoundingClientRect().right <= document.documentElement.clientWidth + 0.5 && page.scrollWidth <= page.clientWidth,
    width: { card: Math.round(card.getBoundingClientRect().right), page: document.documentElement.clientWidth, scroll: page.scrollWidth },
    firstIsTabs: !!first && first.classList.contains('q-tabs'), tabs, title: shown(title) ? text(title) : '',
    question: text(legend), questionSize: legend ? style(legend).fontSize : '', questionWeight: legend ? Number(style(legend).fontWeight) : 0,
    questionUnderlined: !!legend && underlined(legend),
    options: field ? [...field.querySelectorAll('label.q-option:not(.q-other-row)')].map((o) => ({ name: text(o.querySelector('span:not(.q-num):not(.q-hint)')),
      hint: shown(o.querySelector('.q-hint')) ? text(o.querySelector('.q-hint')) : '', picked: !!o.querySelector('input:checked'), framed: framed(o) })) : [],
    other: other ? { name: text(other.querySelector('.q-other-name')), radio: !!other.querySelector('input[type="radio"]'),
      picked: !!other.querySelector('input[type="radio"]:checked'), box: shown(box), placeholder: box ? box.placeholder : '', words: box ? box.value : '' } : null,
    submit: submit ? text(submit) : '', submitOff: !!submit && submit.disabled === true, dot: !!submit && /·/.test(`${submit.textContent} ${drawn}`),
    count: count && shown(count) ? text(count) : '', countInSubmit: !!count && !!submit && submit.contains(count),
    countAtRight: !!count && !!submit && submit.getBoundingClientRect().right - count.getBoundingClientRect().right <= 24,
  };
}

/* The question rows of the log, answered or not, with what each has ticked. */
function readAsked() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const shown = (n) => !!n && n.getClientRects().length > 0;
  const rows = [...document.querySelectorAll('#log .question')].filter((q) => !q.hidden && shown(q)).map((q) => ({
    decision: (q.className.match(/\bdecision-(\w+)/) || [])[1] || '', result: text(q.querySelector('.perm-result')),
    label: text(q.querySelector('.perm-title .perm-label')),
    questions: [...q.querySelectorAll('.q-field legend')].map(text),
    picked: [...q.querySelectorAll('.q-option input:checked')].map((i) => (i.dataset.other ? 'Other' : i.value)),
    own: [...q.querySelectorAll('input.q-other')].map((i) => i.value).filter(Boolean),
    shownPicks: [...q.querySelectorAll('label.q-option')].filter(shown).map((o) => text(o.querySelector('span:not(.q-num):not(.q-hint)')) || text(o.querySelector('.q-other-name'))),
  }));
  const failed = [...document.querySelectorAll('#log .tool')].filter((r) => shown(r) && !r.hidden).map((r) => ({ name: text(r.querySelector('.tool-name')),
    state: (r.className.match(/\bstate-(\w+)/) || [])[1] || '' }));
  return { rows, calls: failed, status: document.body.dataset.status || '', log: text(document.getElementById('log')), docked: !!document.querySelector('.question.cc-ask.docked') };
}

/* t: { page, call, check, shot, until, sleep, folder, root, reload } */
async function run(t) {
  const { page, call, check, shot, until, sleep, reload } = t;
  const picture = async (name, opts) => { await page.mouse.move(2, 450); await shot(name, { part: EDITOR, ...opts }); };
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  const c = await open(t, 'claude-questions');
  if (!c) return;
  let f = c.page;
  const card = (want) => until(async () => { const r = await f.evaluate(readCard); return want(r) ? r : null; }, 10000, 200);
  const cardNow = () => f.evaluate(readCard);
  const ended = (reply) => until(async () => { const r = await f.evaluate(readAsked); return r.status === 'idle' && r.log.includes(reply) && !r.docked ? r : null; }, 30000, 300);
  try {
    // Q1. Two questions: the card's first row is their headers, and the call's row is named "2 questions".
    await c.send(`${TURN} two`);
    const first = await card((r) => r.card && r.tabs.length === 2);
    if (!check(!!first, 'the two questions come as a card above the message box', await cardNow())) return;
    check(first.inDock && first.above && first.firstIsTabs && first.tabs.map((x) => x.label).join(',') === 'Drink,Color' && !first.title,
      "the card's first row is the questions' headers, Drink and Color, with no title over them or beside them", first);
    check(first.tabs.every((x) => x.ring && !x.tick) && first.tabs[0].active && first.tabs[0].underlined && !first.tabs[1].underlined,
      'each header not yet answered has a small ring before it and no tick, and Drink, the one shown, is underlined', first.tabs);
    check(first.question === 'Which drink?' && first.questionSize === '14px' && first.questionWeight >= 600 && !first.questionUnderlined,
      'the question is in bold at 14px, with no line under it', { question: first.question, size: first.questionSize, weight: first.questionWeight, underlined: first.questionUnderlined });
    check(first.options.map((o) => `${o.name}/${o.hint}`).join(',') === 'Tea/Tea,Coffee/Hot and strong' && first.options.every((o) => !o.framed),
      "its choices have no frames, each description under its choice, Tea's too though it says what its name does", first.options);
    check(first.submit.startsWith('Next question') && first.submitOff, 'while no choice is picked, Next question cannot be pressed', { submit: first.submit, disabled: first.submitOff });
    check(first.fits, 'the card is no wider than the page, and the page has no scroll bar across it', first.width);
    check(first.row === '2 questions', 'the call\'s row in the log is named "2 questions"', first);

    // Q2. Tea answers the first and goes on to the second by itself; back on the first, Next question holds the count.
    await f.locator('.question.docked .q-field:not([hidden]) label.q-option', { hasText: 'Tea' }).first().click();
    const moved = await card((r) => r.question === 'Which color?');
    check(!!moved && moved.tabs[0].answered && moved.tabs[1].active, 'picking Tea answers Drink and goes on to Which color? by itself', moved || await cardNow());
    check(!!moved && moved.tabs[0].tick && !moved.tabs[0].ring && moved.tabs[1].ring && moved.tabs[1].underlined && !moved.tabs[0].underlined,
      'Drink now has a tick in place of its ring, and Color, the one shown, is underlined', moved && moved.tabs);
    check(!!moved && moved.submit.startsWith('Submit answers') && moved.count === '1 of 2 answered' && moved.countInSubmit && moved.countAtRight && !moved.dot,
      'the main button says "Submit answers" with "1 of 2 answered" at its right end, and no dot between them', moved && { submit: moved.submit, count: moved.count, inside: moved.countInSubmit, right: moved.countAtRight, dot: moved.dot });
    await f.locator('.question.docked .q-tab', { hasText: 'Drink' }).first().click();
    const back = await card((r) => r.question === 'Which drink?');
    check(!!back && back.submit.startsWith('Next question') && !back.submitOff && back.count === '1 of 2 answered' && back.countInSubmit,
      'back on Drink, the main button says Next question with "1 of 2 answered" inside it', back || await cardNow());
    await picture('claude-ask-01-card', { features: ['claude question card'],
      expect: 'A Claude Code chat tab. In the log the message "[turn:t6-asks-questions] two", the reply "A question first." and under it a row "2 questions". Right above the message box, a card no wider than the tab: its first row is the two headers, "✓ Drink" underlined as the one shown and "○ Color" with a small ring before it, with a fold arrow and an × at the right end of that row; no title anywhere on the card. Under them the question "Which drink?" in bold, not underlined, then the choices with no frames: "1 Tea" with "Tea" under it in grey, picked and on a shaded row, "2 Coffee" with "Hot and strong" under it, and "3 Other" with no text box. The main button reads "Next question" with "1 of 2 answered" in smaller words at its right end, inside the button. No scroll bar across the bottom of the tab.' });

    // Q3. Next question goes to Color, whose Other is a choice; its box shows once it is picked and counts once it has words.
    await f.locator('.question.docked .q-submit').first().click();
    const color = await card((r) => r.question === 'Which color?');
    check(!!color && !!color.other && color.other.name === 'Other' && color.other.radio && !color.other.box,
      'Next question goes to Which color?, whose last choice is Other, a choice like the others, with no box for words while it is not picked', color || await cardNow());
    await f.locator('.question.docked .q-field:not([hidden]) .q-other-name').first().click();
    const picked = await card((r) => !!r.other && r.other.picked && r.other.box);
    check(!!picked && picked.other.placeholder === 'Type your answer…' && !picked.tabs[1].answered,
      'picking Other opens its box, "Type your answer…", and with no words in it Color is not yet answered', picked || await cardNow());
    await f.fill('.question.docked .q-field:not([hidden]) input.q-other', 'Purple');
    const typed = await card((r) => r.tabs.length === 2 && r.tabs[1].answered);
    check(!!typed && typed.submit.startsWith('Submit answers'), 'with words in the box Color is answered and the main button says Submit answers', typed || await cardNow());
    await picture('claude-ask-02-other', { features: ['claude question card'],
      expect: 'The same card, now on the "Color" tab, which is underlined; both headers have a tick and no ring. The question "Which color?" in bold, the choices "1 Red" with "Like a stop sign" and "2 Blue" with "Like the sky" in grey under them, and "3 Other" picked, on a shaded row, with a text box under its name holding "Purple". The main button reads "Submit answers". The card sits right above the message box and is no wider than the tab.' });

    // Q4. Submitted: the model gets the answers, and the row in the log, still "2 questions", holds the form with them ticked.
    await f.locator('.question.docked .q-submit').first().click();
    const reply = Q.said({ 'Which drink?': 'Tea', 'Which color?': 'Purple' });
    const one = await ended(reply);
    check(!!one, `the answers go to the program and the model's reply names them: "${reply}"`, one || await f.evaluate(readAsked));
    const answered = one ? one.rows.find((r) => r.decision === 'answered') : null;
    check(!!answered && answered.picked.join(',') === 'Tea,Other' && answered.own.join(',') === 'Purple',
      "the question's row in the log holds the form with Tea and Other ticked and Purple in Other's box", one && one.rows);
    check(!!one && ((!!answered && answered.label === '2 questions') || one.calls.some((x) => x.name === '2 questions')) && !one.calls.some((x) => x.name === 'Question'),
      'answered, the row in the log is still named "2 questions"', one && { rows: one.rows, calls: one.calls });
    check(!!one && !one.calls.some((x) => x.name === 'AskUserQuestion' || x.state === 'error'), 'and no call of AskUserQuestion of its own, nor a failed one, shows', one && one.calls);
    await picture('claude-ask-03-answered', { features: ['claude question answered'],
      expect: `The log of the Claude Code tab: the message, "A question first.", then the answered questions' row named "2 questions" with "Answered" and an arrow at its right, under it a box with "Which drink?" and only the picked "Tea" ticked, and "Which color?" with only "Other" ticked and "Purple" beside or under it; the choices not picked are not shown. Then the reply "${reply}". No card above the message box.` });

    // Q5. One question: its header heads the card; closed with the card's ×, its row says Dismissed.
    await c.send(`${TURN} one`);
    const single = await card((r) => r.card && r.question === 'Ship it now?');
    if (!check(!!single, 'the one question comes as a card above the message box', await cardNow())) return;
    check(single.firstIsTabs && single.tabs.map((x) => x.label).join(',') === 'Ship' && !single.title && single.row === 'Question',
      "one question's card is headed by its header alone, with no title, and the call's row is named Question", single);
    check(single.fits, 'that card too is no wider than the page', single.width);
    await picture('claude-ask-04-one', { features: ['claude question card'],
      expect: 'The card above the message box now has one question: its first row is the header "Ship" in bold grey with the fold arrow and the × at the right of that row and no title, then "Ship it now?" in bold and the choices "1 Yes" with "Ship today" and "2 No" with "Wait for the review" in grey under them, and "3 Other". The main button reads "Submit answer". The row over it in the log is named "Question".' });
    await f.locator('.question.docked .q-card-close').first().click();
    const two = await ended(Q.UNANSWERED);
    const dismissed = two ? two.rows.find((r) => r.questions.includes('Ship it now?')) : null;
    check(!!dismissed && dismissed.decision === 'dismissed' && dismissed.result === 'Dismissed' && !dismissed.picked.length,
      "the card's × dismisses the question: its row in the log says Dismissed with nothing ticked, and the model is told there is no answer", two || await f.evaluate(readAsked));
    await picture('claude-ask-05-dismissed', { features: ['claude question answered'],
      expect: `At the end of the log: the message "[turn:t6-asks-questions] one", "A question first.", then a question row that says "Dismissed" in red, its box holding "Ship it now?" with nothing ticked, and the reply "${Q.UNANSWERED}". No card above the message box.` });

    // Q6. After a reload, read again from the transcript: the same two rows.
    const before = two ? two.rows.map((r) => ({ label: r.label, decision: r.decision, picked: r.picked, own: r.own })) : [];
    await reload();
    f = await until(c.pageOf, 60000);
    if (!check(!!f, 'after a reload the Claude Code tab has its page again')) return;
    const again = await until(async () => { const r = await f.evaluate(readAsked); return r.rows.length >= 2 && r.log.includes(Q.UNANSWERED) ? r : null; }, 30000, 500);
    const after = again ? again.rows.map((r) => ({ label: r.label, decision: r.decision, picked: r.picked, own: r.own })) : [];
    check(!!again && JSON.stringify(after) === JSON.stringify(before),
      'after a reload, the conversation read again shows the answered row with its name, Tea, Other and Purple ticked, and the other Dismissed, as before', { before, after: again || await f.evaluate(readAsked) });
    check(!!again && !again.calls.some((x) => x.name === 'AskUserQuestion' || x.state === 'error'), 'and no failed AskUserQuestion call in their place', again && again.calls);
    await f.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = 0; });
    await picture('claude-ask-06-reloaded', { features: ['claude question answered'],
      expect: `The Claude Code tab after the window reloaded, read again from its transcript: the first message and its answered questions' row, named "2 questions", with "Which drink?" and "Tea" ticked and "Which color?" with "Other" ticked and "Purple", the reply "${reply}"; then the second message and a question row saying "Dismissed" in red with nothing ticked; its reply "${Q.UNANSWERED}" may be below the bottom of the log. No failed AskUserQuestion row anywhere.` });
  } finally {
    await c.close();
  }
}

module.exports = { run, readCard, readAsked };
