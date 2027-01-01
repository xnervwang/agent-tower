// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * No pressed with the pointer on the open request card of a chat page, for the steps of test/vscode/chat/run.js that
 * deny a card to get to the next one or to the end of the turn. The card takes the press once it dims its answers
 * (media/chat.js answer()) or is answered, and that is checked right after the click, where a press the page never
 * took would otherwise show only as a turn that does not end, 30 seconds later. When the card does not take it, the
 * check says what the page saw of the press: the pointer events that reached it and their targets, and whether the
 * card pressed is still in the page or was drawn again with its request still open. No is then pressed in the page
 * itself (a click event sent to the button), so that the checks after it still find the card answered.
 *
 * The failure's detail, and that of a step's check that the turn ends (turnEndsDetail), also carry the last lines of
 * the stand-in program's answers file (helper/claude-stand-in.js: its log's name with `.answers` after it), which say
 * whether the program got the answer: the file stays in the run's temporary folder, which a test machine taken down
 * after the run takes with it, while the check's detail is in the run's output.
 */
const fs = require('fs');
const path = require('path');

const DENY = '.permission:not(.settled) .perm-actions > button[data-decision="deny"]:not([disabled])';
/* The page's note of the press, under this name on its window. */
const NOTE = '__agentTowerTestPressNo';

/* In the page: marks the open card whose No is pressed next, and from now on notes the pointer events that reach the
   page. False while no open card has a No to press. */
function mark([sel, key]) {
  const b = document.querySelector(sel);
  const card = b && b.closest('.permission');
  if (!card || !b.getClientRects().length) return false;
  if (!window[key]) {
    const note = { ev: [], at: 0, card: null, id: '' };
    window[key] = note;
    const desc = (e) => {
      if (!e || !e.tagName) return String(e && e.nodeName);
      const c = typeof e.className === 'string' && e.className.trim() ? `.${e.className.trim().split(/\s+/).join('.')}` : '';
      return `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${c}${e.dataset && e.dataset.decision ? `[${e.dataset.decision}]` : ''}`;
    };
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'pointercancel']) {
      window.addEventListener(type, (e) => {
        if (note.ev.length < 40) note.ev.push({ type, ms: Math.round(performance.now() - note.at), target: desc(e.target), x: e.clientX, y: e.clientY, trusted: e.isTrusted });
      }, true);
    }
  }
  const note = window[key];
  note.ev = [];
  note.at = performance.now();
  note.card = card;
  note.id = card.dataset.id || '';
  const r = b.getBoundingClientRect();
  note.no = { left: r.left, top: r.top, width: r.width, height: r.height };
  return true;
}

/* In the page: whether the card marked took the press, and what the page saw of it. */
function read(key) {
  const note = window[key];
  const card = note && note.card;
  if (!card) return { taken: false, marked: false };
  const esc = (s) => (window.CSS && CSS.escape ? CSS.escape(s) : s);
  const again = note.id ? [...document.querySelectorAll(`.permission[data-id="${esc(note.id)}"]`)].find((e) => e !== card) || null : null;
  const open = (e) => !!e && !e.classList.contains('settled') && !e.hidden;
  const dimmed = [...card.querySelectorAll('.perm-actions > button[data-decision]')].some((b) => b.disabled);
  const inPage = card.isConnected;
  return {
    taken: inPage ? !open(card) || dimmed : !open(again),
    inPage, drawnAgain: !inPage && !!again, againOpen: open(again), dimmed, settled: card.classList.contains('settled'), hidden: card.hidden,
    no: note.no, events: note.ev, focused: document.hasFocus(), visible: document.visibilityState, status: document.body.dataset.status || '',
  };
}

/* The last `last` lines of the answers file of the stand-in whose log is `log`, each as it was written (JSON, or the
   line itself when it is not), or words saying there is no such file. */
function answersIn(log, last = 8) {
  if (!log) return 'no answers file: no stand-in log given';
  const file = `${log}.answers`;
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return `no answers file: ${path.basename(file)} (${e.code || e.message})`; }
  return text.split('\n').filter(Boolean).slice(-last).map((l) => { try { return JSON.parse(l); } catch (_) { return l; } });
}

/* The detail of a step's check that the turn of page `f` ends: the page's last words and the stand-in's last answers. */
async function turnEndsDetail(f, log) {
  return { page: await f.evaluate(() => document.body.innerText.slice(-300)), answers: answersIn(log) };
}

/*
 * Presses No on the first open card of page `f` that has one, waiting up to 30 seconds for such a card, and checks that
 * the card takes the press, `what` naming the card in the check, `log` the stand-in's log. t: { check, until }.
 * Resolves whether the press was taken; false too when no card came.
 */
async function pressNo(t, f, what, log) {
  const { check, until } = t;
  const marked = await until(async () => (await f.evaluate(mark, [DENY, NOTE])) || null, 30000, 100);
  if (!marked) { check(false, `${what}: an open card has No to press`, await turnEndsDetail(f, log)); return false; }
  await f.locator(DENY).first().click();
  const took = await until(async () => { const r = await f.evaluate(read, NOTE); return r.taken ? r : null; }, 5000, 100);
  if (check(!!took, `${what}: the card takes the press of No, dimming its answers or answered`, { ...(took || await f.evaluate(read, NOTE)), answers: answersIn(log) })) return true;
  await f.locator(DENY).first().dispatchEvent('click').catch(() => {});
  await until(async () => ((await f.evaluate(read, NOTE)).taken ? true : null), 5000, 100);
  return false;
}

module.exports = { pressNo, answersIn, turnEndsDetail, DENY };
