// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The request cards of an Antigravity conversation, asked and answered as the Claude Code panel's are (the page's
 * acpRequests ability), for test/vscode/chat/run.js on the stand-in agy (lib/agy.js), whose `edit` and `write` turns ask
 * to change a.js in the conversation's folder and to make new.txt there, each a call of ACP kind edit with its diff:
 *
 *   edit    the card asks "Make this edit to a.js?", with the file's line under the question (its folder, and the
 *           lines added and removed); the focus moved to Allow in this project lights that answer and it stays lit
 *           once the focus goes back to the empty message box, where Enter gives it: agy is told "always" and says
 *           "edited"
 *   write   "Allow write to new.txt?", with its line, the call's row over it named write as the card names it; words typed
 *           in the card's box for other words and Enter deny the
 *           request with them: agy is told no, says "not written", and the words reach it as a message of the turn,
 *           which it takes into that turn ("noted: <words>"); the page draws them as your message once
 * The channel and the tab are put back.
 */
const path = require('path');
const agy = require('./agy');

const EDITOR = '#workbench\\.parts\\.editor';
const WORDS = 'Use notes.md instead';

/* In the page: the open request card, or the last one once answered. */
function readCard() {
  const cards = [...document.querySelectorAll('#log .permission')];
  const c = cards.filter((x) => !x.classList.contains('settled')).pop() || cards.pop();
  if (!c) return null;
  const text = (s) => { const e = c.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
  const line = c.querySelector('.cc-file-line');
  const dir = line && line.querySelector('.cc-file-dir');
  return {
    settled: c.classList.contains('settled'), label: text('.perm-label'), tool: text('.tool-name'), result: text('.perm-result'),
    line: line ? { shown: !line.hidden && line.getClientRects().length > 0, dir: dir ? dir.title : '', words: line.textContent.replace(/\s+/g, ' ').trim() } : null,
    answers: [...c.querySelectorAll('button[data-decision]')].map((b) => ({ decision: b.dataset.decision, lit: b.classList.contains('primary'), focused: document.activeElement === b })),
    caps: document.body.dataset.caps || '',
  };
}
/* In the page: your messages and agy's replies, in order; the chunks of one reply run together. */
function readLog() {
  return [...document.querySelectorAll('#log .msg.user .bubble, #log .msg.reply .md')].map((e) => (e.classList.contains('bubble') ? 'you: ' : 'agy: ') + e.textContent.replace(/\s+/g, ' ').trim());
}

/* t: { page, call, check, shot, until, sleep, root } */
async function run(t) {
  const { page, check, shot, until, sleep, root } = t;
  const k = agy.kit(t);
  const was = await k.was();
  const log = path.join(root, 'antigravity-request-card.jsonl');
  const permissionAnswers = () => agy.read(log).filter((m) => m.id >= 9000 && !m.method && m.result).map((m) => m.result.outcome);
  let id = '';
  try {
    await k.channel({ FAKE_AGY_LOG: log });
    const o = await k.open();
    id = o.id;
    if (!check(!!o.f, 'antigravity request card: New Antigravity Conversation opens a page', o.id)) return;
    const f = o.f;
    const waiting = () => until(async () => { const c = await f.evaluate(readCard).catch(() => null); return c && !c.settled && c.answers.length ? c : null; }, 30000, 300);

    // RC1. An edit: its question and its file's line.
    await k.send(f, 'edit a.js please');
    const e = await waiting();
    if (!check(!!e, 'antigravity request card: agy\'s request to edit a.js shows a card that waits', await f.evaluate(readCard).catch(() => null))) return;
    check(e.label === 'Make this edit to' && e.tool === 'a.js?', 'antigravity request card: the card asks "Make this edit to a.js?"', { label: e.label, tool: e.tool });
    check(!!e.line && e.line.shown && /a\.js$/.test(e.line.dir), 'antigravity request card: under the question, the file\'s line names its folder', e.line);
    await page.mouse.move(2, 450);
    await shot('antigravity-request-card-01-edit', { on: page, part: EDITOR, features: ['antigravity-request-card'],
      expect: 'An Antigravity conversation in a dark theme, at its foot a card asking "Make this edit to a.js?", under it a line with the file\'s folder and the lines changed, then a small diff of a.js (a = 1 to a = 2), and the answers Allow once, Allow in this project and Deny, with a box for other words after them. Not: "Allow bash?", a raw JSON of the call, or the question twice.' });

    // RC2. The focus lights an answer, and Enter in the empty box gives it.
    await f.focus('#log .permission:not(.settled) button[data-decision="allowSession"]');
    await sleep(300);
    const lit = await f.evaluate(readCard);
    const litOne = (c) => (c.answers.find((a) => a.lit) || {}).decision;
    check(litOne(lit) === 'allowSession' && lit.answers.filter((a) => a.lit).length === 1, 'antigravity request card: the focus on Allow in this project lights it, and it alone', lit);
    await f.focus('#input');
    await sleep(300);
    const kept = await f.evaluate(readCard);
    check(litOne(kept) === 'allowSession', 'antigravity request card: with the focus back in the message box, Allow in this project stays lit', kept);
    const before = permissionAnswers().length;
    await f.press('#input', 'Enter');
    const told = await until(() => { const a = permissionAnswers(); return a.length > before ? a[a.length - 1] : null; }, 15000, 200);
    check(!!told && told.outcome === 'selected' && told.optionId === 'always', 'antigravity request card: Enter in the empty box gives the lit answer, Allow in this project, which agy hears as its "always" option', told);
    const edited = await until(async () => { const l = await f.evaluate(readLog); return l.includes('agy: edited') ? l : null; }, 15000, 300);
    check(!!edited, 'antigravity request card: agy says "edited" and the turn ends', await f.evaluate(readLog));

    // RC3. A write, denied with words that reach agy as a message of the same turn.
    await k.send(f, 'write it');
    const w = await waiting();
    if (!check(!!w, 'antigravity request card: agy\'s request to make new.txt shows a card that waits', await f.evaluate(readCard).catch(() => null))) return;
    check(w.label === 'Allow write to' && w.tool === 'new.txt?', 'antigravity request card: the card asks "Allow write to new.txt?"', { label: w.label, tool: w.tool });
    check(!!w.line && w.line.shown && /new\.txt$/.test(w.line.dir), 'antigravity request card: under the question, the new file\'s line', w.line);
    const rowName = await f.evaluate(() => { const r = [...document.querySelectorAll('#log .tool')].find((e) => /new\.txt/.test(e.textContent || '')); return r ? r.dataset.tool || '' : null; }).catch(() => null);
    check(rowName === 'write', 'antigravity request card: the call\'s row over the card names it write, as the card asks to write the file, not edit', { rowName });
    await page.mouse.move(2, 450);
    await shot('antigravity-request-card-02-write', { on: page, part: EDITOR, features: ['antigravity-request-card'],
      expect: 'The same conversation, the edit answered ("edited" said under it), the row "write new.txt", and a new card at its foot asking "Allow write to new.txt?", with the new file\'s line under the question and the answers after it. Not: "Make this edit to", a row "edit new.txt", "Allow bash?", or a raw JSON of the call.' });
    const n0 = permissionAnswers().length;
    await f.fill('#log .permission:not(.settled) input.perm-deny', WORDS);
    await f.press('#log .permission:not(.settled) input.perm-deny', 'Enter');
    const no = await until(() => { const a = permissionAnswers(); return a.length > n0 ? a[a.length - 1] : null; }, 15000, 200);
    check(!!no && no.outcome === 'selected' && no.optionId === 'reject', 'antigravity request card: words typed in the card\'s box and Enter deny the request: agy hears its reject option', no);
    const heard = await until(() => (k.prompts(log).includes(WORDS) ? k.prompts(log) : null), 15000, 200);
    check(!!heard, `antigravity request card: the words "${WORDS}" reach agy as a message`, k.prompts(log));
    const turn = await until(async () => { const l = await f.evaluate(readLog); return l.some((x) => x.startsWith('agy: not written')) && l.some((x) => x.includes(`noted: ${WORDS}`)) ? l : null; }, 20000, 300);
    const l = turn || await f.evaluate(readLog);
    check(!!turn && !l.some((x) => x.includes(`you said ${WORDS}`)), 'antigravity request card: agy says "not written" and takes the words into the same turn ("noted: …"), not as a turn of their own', l);
    check(l.filter((x) => x === `you: ${WORDS}`).length === 1, 'antigravity request card: the page draws the words once, as your message', l);
  } finally {
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readCard, readLog };
