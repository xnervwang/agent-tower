// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * cx-approval-typed, for test/vscode/chat/run.js: what a command's approval does to the message box while the user
 * types in it, and what Enter, Tab and Esc do on it, on Codex's own page and on Agent Tower's Codex page. In the window
 * lib/cx-compare.js prepares (Codex's own extension beside Agent Tower, both on the codex program that extension
 * carries and on one CODEX_HOME, a stand-in for the model), the short conversation of test/vscode/chat/compare/jumps.js
 * is opened in each page, Codex's own first, and three turns (ROUNDS) are taken there. Each turn's message is sent from
 * the box with Enter while the model stand-in holds its answer back; words (TYPED) are then typed into the box and the
 * caret put BACK characters before their end; the model is let answer with the turn's commands, each asking to run
 * outside the sandbox, and for each approval that shows:
 *   what the page shows then is read: where the keyboard is, what the box holds and where its caret is, whether the
 *   box shows, the controls at the foot of the page, the approval's card and its place, the log's height;
 *   the turn's key for it is pressed (`tab` first presses Tab and Shift+Tab and reads where the keyboard went) with
 *   the model holding its next answer, and the page is read again while the turn goes on: whether the approval was
 *   allowed, declined (the model given the refusal) or the turn stopped, whether the box is back, where the keyboard
 *   and the caret are;
 * and once the turn has ended, what the box holds. The turns: `allow`, one command allowed with Enter; `escape`, one
 * command, Tab, Shift+Tab, then Esc; `chain`, two commands one after the other, each allowed with Enter, the page read
 * between them with the model holding its answer; `again`, one command allowed with Enter, then Enter pressed once
 * more as soon as the keyboard is back in the box, the model still holding its answer, after which the step reads
 * whether the box's words stayed and whether they reached the model as a message of their own once the turn was over;
 * `escape-again`, one command declined with Esc, then Esc pressed once more as soon as the keyboard is back in the box
 * and the page shows the decline (within five seconds) and, on Agent Tower's page, the host has said the request is over
 * (its card marked settled, within three seconds), the model still holding its answer; `escape-twice`, one command with Esc pressed twice in one go, the second
 * press coming before the page can give the keyboard back; `escape-thrice`, as escape-again but with two presses after
 * the decline. For those three the step reads what the second Esc (and the third) did: which element it went down and
 * came up on; whether a stop button shows "Esc", armed for a second press (looked for within one and a half of the two
 * seconds it stays armed, and only noted, since Codex's own page shows no stop button while words are in the box and
 * its arming shows only in what a further Esc does); whether the turn stopped (the codex program then drops the
 * request the model stand-in holds; waited for three seconds) or went on once the model answered; the keyboard, the
 * box's words and the caret; and whether anything new came up (an approval, an element with the role of a dialog, a
 * menu, a list, a tooltip or an alert, and lines of text new in the page). `escape-typing` presses Esc twice in one go
 * while the turn waits for the model with the words typed in the box, before any approval, and reads the same; if the
 * turn goes on, its command is allowed with Enter.
 * Each page is also read the moment the key that answers an approval has been handled (armAnswerRead), in the same
 * task as the answer, before any message from the host about the request, such as its end, can arrive.
 * Agent Tower's suggestion of Approve for me, which would take the box's place after the third approval allowed by
 * hand, is kept off for the step. Each page's readings go to <out>/cx-approval-typed/<side>.json and are logged as
 * notes, with pictures of each page as its first approval shows, after its Enter, after Esc, between the two approvals
 * of a turn and after the second Esc of escape-again and of escape-twice. The checks: each page showed the approval
 * with the words typed in its box, and Agent Tower's page does what Codex's own does with the keyboard, the box, its
 * words and the caret while an approval waits and once it is answered, on Enter and on Esc, and on an Esc pressed
 * again after a decline, including whether that Esc stops the turn and which cards it leaves. Agent Tower's page is
 * also checked on its own: its box and the row of buttons under it are out of the page while an approval waits, and
 * from the moment the approval is answered, before the host says the request is over, they are back with the card
 * gone and the keyboard, the words and the caret as they were; after a second Esc they are all still there and no
 * approval shows. After its turns, each page's row of buttons under the box is read while a turn runs and while none
 * does, and held to Codex's own, as lib/cx-busy-foot.js says. A run takes the step only when its steps name it, as it
 * installs Codex's own extension from the marketplace.
 */
const fs = require('fs');
const path = require('path');
const compare = require('./cx-compare');
const busyFoot = require('./cx-busy-foot');
const { callFor, escalated } = require('./cx-jumps-compare');

const STEP = 'cx-approval-typed';
const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = 'Approval check: run the command that asks first';
/* No digit, which would answer a request from the box on Agent Tower's page. */
const TYPED = 'and then tell me what it printed';
/* The caret goes this many characters before the end of TYPED. */
const BACK = 5;
const DONE = 'Approval check done.';
const COMMAND = 'echo approval-check';
/* The turns taken on each page, in order: the message that starts it, the commands the model asks to run one after
   the other, the key pressed on each approval, whether Tab and Shift+Tab are pressed first, and the model's last words. */
const ROUNDS = Object.freeze([
  { key: 'allow', message: MESSAGE, commands: [COMMAND], keys: ['Enter'], done: DONE },
  { key: 'escape', message: 'Approval check again: run the command that asks first', commands: ['echo approval-check-again'], keys: ['Escape'], tab: true, done: 'Escape check done.' },
  { key: 'chain', message: 'Approval check of two: run both commands that ask first', commands: ['echo approval-check-first', 'echo approval-check-second'], keys: ['Enter', 'Enter'], done: 'Chain check done.' },
  { key: 'again', message: 'Approval check once more: run the command that asks first', commands: ['echo approval-check-more'], keys: ['Enter'], again: true, done: 'Again check done.' },
  { key: 'escape-again', message: 'Approval check with Esc again: run the command that asks first', commands: ['echo approval-check-esc-again'], keys: ['Escape'], escAgain: 'after', done: 'Esc again check done.' },
  { key: 'escape-twice', message: 'Approval check with Esc twice: run the command that asks first', commands: ['echo approval-check-esc-twice'], keys: ['Escape'], escAgain: 'together', done: 'Esc twice check done.' },
  { key: 'escape-thrice', message: 'Approval check with Esc thrice: run the command that asks first', commands: ['echo approval-check-esc-thrice'], keys: ['Escape'], escAgain: 'after', presses: 2, done: 'Esc thrice check done.' },
  { key: 'escape-typing', message: 'Approval check with Esc while typing: run the command that asks first', commands: ['echo approval-check-esc-typing'], keys: ['Enter'], typingEsc: true, done: 'Esc typing check done.' },
]);
/* Each page's message box: Codex's own composer is an editable part, Agent Tower's a text box. */
const BOX = { official: '[contenteditable="true"], textarea', tower: '#input' };

const PAGES = { official: 'Codex\'s own page', tower: 'Agent Tower\'s Codex page' };

const wanted = (picked) => !!picked && picked.has(STEP);

/* The words of the last user message in request `body`, or ''. */
function lastUserOf(body) {
  try {
    const input = JSON.parse(body).input || [];
    for (let i = input.length - 1; i >= 0; i--) {
      const it = input[i];
      if (!it || it.type !== 'message' || it.role !== 'user') continue;
      return (Array.isArray(it.content) ? it.content : [it.content]).map((c) => (c && typeof c === 'object' ? c.text || '' : String(c || ''))).join(' ');
    }
  } catch (_) { /* not JSON */ }
  return '';
}
/* The outputs of the calls in request `body` after its last user message, as text. */
function outputsOf(body) {
  try {
    const input = JSON.parse(body).input || [];
    let got = [];
    for (const it of input) {
      if (it && it.type === 'message' && it.role === 'user') got = [];
      else if (it && /_call_output$/.test(it.type || '')) got.push(typeof it.output === 'string' ? it.output : JSON.stringify(it.output));
    }
    return got;
  } catch (_) { return []; }
}

/* In the page: where the keyboard is, what the box holds (shown, or hidden while the approval takes its place) and
   where its caret is, whether an approval waits with its Allow once shown, and how many times the words typed show in
   the page but the box. With `layout`, also what the foot of the page shows: the box's place, the controls in the
   lower part of the page, the approval card's place (Allow once and the elements it is in), Work locally's place, the
   log's height and how far it is from its end, and Agent Tower's bar at the foot; and what shows over the page: each
   element with the role of a dialog, a menu, a list, a tooltip or an alert that shows words. */
function readSide({ box, typed, layout = false }) {
  const shown = (n) => !!n && n.getClientRects().length > 0;
  const all = [...document.querySelectorAll(box)];
  const b = all.find(shown) || all[0] || null;
  const field = !!b && (b.tagName === 'TEXTAREA' || b.tagName === 'INPUT');
  const textOf = (n) => (!n ? '' : n.tagName === 'TEXTAREA' || n.tagName === 'INPUT' ? n.value : n.textContent).replace(/\s+/g, ' ').trim();
  const a = document.activeElement;
  const allow = [...document.querySelectorAll('button')].filter((x) => shown(x) && /^Allow once\b/.test(x.innerText.trim()));
  const describe = (n) => (!n || n === document.body ? (n ? { tag: 'BODY' } : null) : { tag: n.tagName, role: n.getAttribute('role') || '',
    label: n.getAttribute('aria-label') || '', text: (n.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 80),
    editable: n.isContentEditable === true || n.tagName === 'TEXTAREA' || n.tagName === 'INPUT' });
  const page = (document.body ? document.body.innerText : '').replace(/\s+/g, ' ');
  const inBox = textOf(b);
  /* innerText skips a text box's words but includes a contenteditable element's while it is shown. */
  const elsewhere = page.split(typed).length - 1 - (!field && shown(b) && inBox.includes(typed) ? 1 : 0);
  /* The caret: the text box's selection, or the page's selection where it is in the editable part. */
  let caret = null;
  if (b && field) caret = { start: b.selectionStart, end: b.selectionEnd };
  else if (b) {
    const s = window.getSelection();
    if (s && s.rangeCount && b.contains(s.anchorNode) && b.contains(s.focusNode)) {
      const offset = (node, off) => { const r = document.createRange(); r.selectNodeContents(b); r.setEnd(node, off); return r.toString().length; };
      const x = offset(s.anchorNode, s.anchorOffset), y = offset(s.focusNode, s.focusOffset);
      caret = { start: Math.min(x, y), end: Math.max(x, y) };
    }
  }
  const out = { has: document.hasFocus(), focus: describe(a), onAllow: allow.some((x) => x === a || x.contains(a)),
    inBox: !!b && (a === b || b.contains(a)), boxShown: shown(b), boxText: inBox, asking: allow.length > 0, elsewhere, caret };
  if (!layout) return out;
  const vh = window.innerHeight;
  const rect = (n) => { const x = n.getBoundingClientRect(); return { top: Math.round(x.top), bottom: Math.round(x.bottom), left: Math.round(x.left), right: Math.round(x.right) }; };
  const words = (n) => (n.getAttribute('aria-label') || n.getAttribute('title') || (n.innerText || '').trim() || n.value || n.getAttribute('placeholder') || '')
    .replace(/\s+/g, ' ').trim().slice(0, 40);
  out.view = { width: window.innerWidth, height: vh };
  out.box = b && shown(b) ? rect(b) : null;
  out.controls = [...document.querySelectorAll('button, [role="button"], [contenteditable="true"], textarea, input:not([type="hidden"]), select')]
    .filter((n) => shown(n) && n.getBoundingClientRect().top >= vh * 0.45).map((n) => ({ tag: n.tagName, words: words(n), ...rect(n) }));
  out.card = [];
  for (let n = allow[0]; n && n !== document.body && out.card.length < 8; n = n.parentElement) {
    out.card.push({ tag: n.tagName, id: n.id || '', cls: String(n.className && n.className.baseVal !== undefined ? n.className.baseVal : n.className || '').slice(0, 60), ...rect(n) });
  }
  const strips = [...document.querySelectorAll('body *')].filter((n) => shown(n) && n.textContent.trim() === 'Work locally');
  out.workLocally = strips.length ? rect(strips[0]) : null;
  const scrollers = [...document.querySelectorAll('body *')].filter((n) => n.clientHeight > 100 && n.scrollHeight > n.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(n).overflowY));
  const log = scrollers.sort((x, y) => y.clientHeight - x.clientHeight)[0];
  out.log = log ? { ...rect(log), height: log.clientHeight, scrolled: log.scrollHeight, fromEnd: Math.round(log.scrollHeight - log.scrollTop - log.clientHeight) } : null;
  const bar = document.getElementById('bottom');
  out.bar = bar && shown(bar) ? rect(bar) : null;
  out.popups = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="tooltip"], [role="alert"]')]
    .filter((n) => shown(n) && (n.innerText || '').trim()).slice(0, 12).map((n) => ({ role: n.getAttribute('role'), text: n.innerText.replace(/\s+/g, ' ').trim().slice(0, 80) }));
  return out;
}

/* Arms page `f` of `side` to run readSide on itself the moment the key `key` that answers an approval has been
   handled: by listeners the window gets last, in the bubbling phase after every handler of the page's own, for the
   key's keydown and for a click it brings (Enter on a focused button answers through the button's own click, which
   comes after the keydown), each reading taking the place of the one before, until the key comes up. The last reading
   is in the same task as the answer, so it comes before any message from the host about the request, such as its end
   (each of the host's messages is a task of its own). With `presses` above one, the key is pressed that many times
   and the reading is the first press's. Where each press landed is kept too, as it went down and as it came up (a
   page that takes the key in a listener of its own before this one's sees no keydown here, the keyup still): the
   element the key went to, whether it is the box or Allow once. The readings are kept on the page until answerRead
   takes them ({ now, landed, up }; now null when the key never came). readSide is passed in as source, since the
   page's own scripts do not have it. */
function armAnswerRead(f, side, key, presses = 1) {
  const src = `(() => {
    const readSide = ${readSide.toString()};
    const arg = ${JSON.stringify({ box: BOX[side], typed: TYPED })};
    const key = ${JSON.stringify(key)};
    const presses = ${JSON.stringify(presses)};
    window.__cxAnswerRead = null;
    window.__cxKeysLanded = [];
    window.__cxKeysUp = [];
    let down = 0, up = 0;
    const take = () => { if (down === 1) window.__cxAnswerRead = readSide(arg); };
    const where = (e) => {
      const n = e.target && e.target.nodeType === 1 ? e.target : null;
      const button = n && n.closest ? n.closest('button') : null;
      return { tag: n ? n.tagName : '', text: n && n !== document.body ? String(n.innerText || n.value || '').replace(/\\s+/g, ' ').trim().slice(0, 40) : '',
        inBox: !!n && [...document.querySelectorAll(arg.box)].some((b) => b === n || b.contains(n)), onAllow: !!button && /^Allow once\\b/.test(button.innerText.trim()) };
    };
    const land = (e) => { if (e.key === key) window.__cxKeysLanded.push(where(e)); };
    const onDown = (e) => { if (e.key !== key) return; down++; take(); };
    const onClick = () => { if (down) take(); };
    const onUp = (e) => {
      if (e.key !== key) return;
      window.__cxKeysUp.push(where(e));
      if (++up < presses) return;
      window.removeEventListener('keydown', land, true);
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('click', onClick);
      window.removeEventListener('keyup', onUp, true);
    };
    window.addEventListener('keydown', land, true);
    window.addEventListener('keydown', onDown);
    window.addEventListener('click', onClick);
    window.addEventListener('keyup', onUp, true);
    return true;
  })()`;
  return f.evaluate(src).catch(() => false);
}
const answerRead = (f) => f.evaluate(() => {
  const x = { now: window.__cxAnswerRead || null, landed: window.__cxKeysLanded || [], up: window.__cxKeysUp || [] };
  window.__cxAnswerRead = null;
  window.__cxKeysLanded = [];
  window.__cxKeysUp = [];
  return x;
}).catch(() => ({ now: null, landed: [], up: [] }));
/* In the page: a button in the page's lower part that shows "Esc" in place of its words or mark (as its words or drawn
   over it), as a stop button armed by a first Esc on a running turn does. Returns what the button is, or null. */
function escMarkOf() {
  const vh = window.innerHeight;
  for (const n of document.querySelectorAll('button, [role="button"]')) {
    if (!n.getClientRects().length || n.getBoundingClientRect().top < vh * 0.45) continue;
    const own = (n.innerText || '').replace(/\s+/g, ' ').trim();
    const drawn = /"Esc"/.test(`${getComputedStyle(n, '::before').content} ${getComputedStyle(n, '::after').content}`);
    if (own === 'Esc' || (!own && drawn)) return { tag: n.tagName, id: n.id || '', label: n.getAttribute('aria-label') || n.getAttribute('title') || '', own, drawn };
  }
  return null;
}
/* The page's text, and the lines of `now` that `was` did not have, each once; how many times the page says declined. */
const declinedIn = (f) => f.evaluate(() => ((document.body ? document.body.innerText : '').match(/declined/gi) || []).length).catch(() => 0);
const pageText = (f) => f.evaluate(() => (document.body ? document.body.innerText : '')).catch(() => '');
const newLines = (was, now) => {
  const old = new Set(String(was).split('\n').map((x) => x.trim()));
  return [...new Set(String(now).split('\n').map((x) => x.trim()).filter((x) => x && !old.has(x)))].slice(0, 20).map((x) => x.slice(0, 120));
};

/* t: { page, call, ext, check, shot, until, sleep, out, prepared, user } */
async function run(t) {
  const { page, check, shot, until, out, prepared } = t;
  if (!prepared) {
    console.log(`  note  ${STEP} is taken only when AGENT_TOWER_CHAT_UI_STEPS names it, since it installs ${compare.official()} from the marketplace`);
    return;
  }
  const model = prepared.model;
  const keep = path.join(out, STEP);
  fs.mkdirSync(keep, { recursive: true });
  const short = prepared.cases.find((c) => c.key === 'jumps/short');
  if (!check(!!short, `${STEP}: the short conversation of compare/jumps.js is written for both pages`, prepared.cases.map((c) => c.key))) return;
  const installed = await t.call('const e = vscode.extensions.getExtension("openai.chatgpt"); return e ? e.packageJSON.version : "";').catch(() => '');
  if (!check(!!installed, `${STEP}: Codex's own extension is installed beside Agent Tower (${compare.official()})`, installed)) return;
  console.log(`  note  ${STEP}: Codex's own extension ${installed}`);
  /* The model's answers, and a record of each request it is sent during a turn: the turn the step is in (t.round),
     the user's last message, the calls' outputs. A turn's request asks for its next command until each has an output,
     then gets the turn's last words. */
  const asked = [];
  const replyWas = model.state.reply;
  model.state.reply = (body) => {
    let tools = false;
    try { tools = (JSON.parse(body).tools || []).length > 0; } catch (_) { tools = false; }
    const r = t.round || null;
    const outs = outputsOf(body);
    const last = lastUserOf(body);
    asked.push({ side: t.side, round: r ? r.key : '', tools, last: last.slice(0, 120), outputs: outs.length, outs: outs.map((s) => s.slice(0, 200)), typed: body.includes(TYPED) });
    /* Words typed that reached the model as a message of their own are answered, not asked about again. */
    if (!tools || !r || last.includes(TYPED)) return 'Done.';
    if (outs.length < r.commands.length) return { items: [{ type: 'function_call', call_id: `call_${asked.length}`, ...escalated(callFor(body, r.commands[outs.length])) }] };
    return r.done;
  };
  /* Pictures of `side`'s page: as its first approval shows (`asked`), after its Enter (`enter`), after Esc
     (`escape`), between the two approvals of a turn (`between`), after the second Esc of escape-again and of
     escape-twice (`escape-again`, `escape-twice`). */
  const snap = (side, when, expect) => {
    const o = { features: ['codex-approval-focus'], part: EDITOR, expect };
    if (side === 'official') {
      if (when === 'asked') return shot('cx-approval-typed-official-asked', o);
      if (when === 'enter') return shot('cx-approval-typed-official-enter', o);
      if (when === 'escape') return shot('cx-approval-typed-official-escape', o);
      if (when === 'escape-again') return shot('cx-approval-typed-official-escape-again', o);
      if (when === 'escape-twice') return shot('cx-approval-typed-official-escape-twice', o);
      return shot('cx-approval-typed-official-between', o);
    }
    if (when === 'asked') return shot('cx-approval-typed-tower-asked', o);
    if (when === 'enter') return shot('cx-approval-typed-tower-enter', o);
    if (when === 'escape') return shot('cx-approval-typed-tower-escape', o);
    if (when === 'escape-again') return shot('cx-approval-typed-tower-escape-again', o);
    if (when === 'escape-twice') return shot('cx-approval-typed-tower-escape-twice', o);
    return shot('cx-approval-typed-tower-between', o);
  };
  /* Agent Tower's suggestion of Approve for me, which comes after the third approval allowed by hand and takes the
     box's place, is kept off for the step and put back as it was; Codex's own page is read as it comes. */
  const manualWas = typeof t.ext === 'function' ? await t.ext('return api.test.keepManualApprovals();').catch(() => null) : null;
  const got = {};
  try {
    if (typeof manualWas === 'boolean' && !manualWas) await t.ext('return api.test.keepManualApprovals(true);').catch(() => null);
    for (const side of ['official', 'tower']) {
      t.side = side;
      const f = side === 'official' ? await compare.openOfficial(t, short.officialId, short.ready) : await compare.openTower(t, short.towerId, short.ready);
      if (!check(!!f, `${STEP}: ${side}: the short conversation opens`)) continue;
      const read = (layout = false) => f.evaluate(readSide, { box: BOX[side], typed: TYPED, layout }).catch((e) => ({ error: String(e.message) }));
      got[side] = {};
      for (const r of ROUNDS) {
        t.round = r;
        const result = await turn(t, { f, read, side, r, asked, snap });
        t.round = null;
        if (!result) break;
        got[side][r.key] = result;
      }
      const reopen = (ready) => (side === 'official' ? compare.openOfficial(t, short.officialId, ready) : compare.openTower(t, short.towerId, ready));
      got[side].foot = (await busyFoot.run(t, { f, side, box: BOX[side], typed: TYPED, asked, reopen })).readings;
      busyFoot.notes(side, got[side].foot);
      fs.writeFileSync(path.join(keep, `${side}.json`), JSON.stringify(got[side], null, 2));
      await compare.close(t);
    }
    compareSides(check, got.official, got.tower);
    busyFoot.compare(check, got.official && got.official.foot, got.tower && got.tower.foot);
  } finally {
    model.release();
    model.state.reply = replyWas;
    t.round = null;
    await compare.close(t);
    if (typeof manualWas === 'boolean') await t.ext('return api.test.keepManualApprovals(arg);', manualWas).catch(() => null);
  }
}

/* One turn `r` on `side`'s page `f` (see the top of this file); its readings, or null when the turn could not start. */
async function turn(t, { f, read, side, r, asked, snap }) {
  const { page, check, until, prepared } = t;
  const model = prepared.model;
  const name = `${STEP}: ${side}: ${r.key}`;
  const from = asked.length;
  const turnsWere = model.turns();
  /* The message goes with Enter while the model holds its answer back; the box may still hold the words typed in the
     turn before, which are taken out with End and Backspace first. Not with Ctrl+A: VS Code's window hears that key
     too, and the first few keys typed after it are lost. */
  model.hold();
  await f.click(BOX[side], { timeout: 10000 }).catch(() => {});
  await page.keyboard.press('End');
  for (let i = 0; i < TYPED.length + 20 && (await read()).boxText !== ''; i++) await page.keyboard.press('Backspace');
  await page.keyboard.type(r.message, { delay: 2 });
  const ready = await until(async () => { const x = await read(); return x.boxText === r.message ? x : null; }, 5000) || await read();
  check(ready.boxText === r.message, `${name}: the message is typed in the box`, ready);
  await page.keyboard.press('Enter');
  const went = await until(async () => { const x = await read(); return x.boxText === '' && model.turns() > turnsWere ? x : null; }, 30000) || await read();
  if (!check(went.boxText === '' && model.turns() > turnsWere, `${name}: Enter sends the message from the box and the model gets it`, { page: went, requests: model.turns() - turnsWere })) { model.release(); return null; }
  /* The user types the next words into the box while the turn waits, and puts the caret BACK characters before their
     end. */
  await f.click(BOX[side], { timeout: 10000 }).catch(() => {});
  await page.keyboard.type(TYPED, { delay: 2 });
  for (let i = 0; i < BACK; i++) await page.keyboard.press('ArrowLeft');
  const caretAt = TYPED.length - BACK;
  const typing = await until(async () => { const x = await read(); return x.inBox && x.boxText === TYPED && x.caret && x.caret.end === caretAt ? x : null; }, 10000) || await read();
  check(typing.inBox && typing.boxText === TYPED && !typing.asking, `${name}: before the approval comes, the words are typed in the box and the keyboard is still in it`, typing);
  const before = await read(true);
  const result = { before, approvals: [] };
  let stopped = false;
  /* escape-typing: Esc twice in one go now, the turn waiting for the model and the words typed, no approval yet; then
     the stop button it armed (within one and a half seconds), whether the codex program dropped the request the model
     stand-in holds (within three), and the page. A turn it stopped takes no approval. */
  if (r.typingEsc) {
    const cutWas = model.dropped();
    const was = await pageText(f);
    result.typingArmed = await armAnswerRead(f, side, 'Escape', 2);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    const got = await answerRead(f);
    result.typingLanded = got.landed;
    result.typingUp = got.up;
    result.typingMark = await until(() => f.evaluate(escMarkOf).catch(() => null), 1500);
    result.typingSoon = await read(true);
    result.typingCut = !!(await until(() => (model.dropped() > cutWas ? true : null), 3000));
    result.typingAfter = await read(true);
    result.typingText = newLines(was, await pageText(f));
    stopped = result.typingCut;
  }
  model.release();
  for (const [k, key] of (stopped ? [] : [...r.keys.entries()])) {
    /* The approval of this command: after the one before it, once the model was sent that one's output. */
    const came = await until(async () => { const x = await read(); return x.asking && (k === 0 || asked.slice(from).some((y) => y.outputs >= k)) ? x : null; }, 30000);
    if (!check(!!came, `${name}: approval ${k + 1}, of "${r.commands[k]}", shows with an Allow once button`, await read())) break;
    const moved = await until(async () => { const x = await read(); return x.onAllow ? x : null; }, 3000);
    void moved;
    const at = await read(true);
    const one = { command: r.commands[k], key, at };
    result.approvals.push(one);
    await compare.dismissDialogs(page);
    if (r.key === 'allow') await snap(side, 'asked', `${PAGES[side]} with the short conversation: the message "${MESSAGE}" sent, and the approval of the command "${COMMAND}" waiting with Allow once; the words "${TYPED}" typed after it, in the message box or held while the box is hidden.`);
    if (r.tab) {
      await page.keyboard.press('Tab');
      one.tab = await read();
      await page.keyboard.press('Shift+Tab');
      one.shiftTab = await read();
    }
    /* The key, with the model holding its next answer, so that the turn goes on; then whatever came of it within ten
       seconds: the card gone or the model sent a request. Then the box gets up to three seconds to come back. On
       escape-twice the key is pressed twice in one go, the page's text read first to tell what came of it. */
    const sent = model.turns();
    const cutWas = model.dropped();
    model.hold();
    let was = r.escAgain === 'together' ? await pageText(f) : '';
    const declinedWas = r.escAgain === 'after' ? await declinedIn(f) : 0;
    one.armed = await armAnswerRead(f, side, key, r.escAgain === 'together' ? 2 : 1);
    await page.keyboard.press(key);
    if (r.escAgain === 'together') await page.keyboard.press(key);
    Object.assign(one, await answerRead(f));
    await until(async () => { const x = await read(); return !x.asking || model.turns() > sent ? x : null; }, 10000);
    one.heard = !!(await until(() => (model.turns() > sent ? true : null), key === 'Escape' ? 5000 : 10000));
    await until(async () => { const x = await read(); return x.boxShown ? x : null; }, 3000);
    one.after = await read(true);
    if (r.key === 'allow') await snap(side, 'enter', `${PAGES[side]} with the short conversation, after Enter was pressed with the approval of "${COMMAND}" waiting and "${TYPED}" typed, the model holding its next answer: the approval answered, the turn going on, the message box back with the words or not yet.`);
    else if (r.key === 'escape') await snap(side, 'escape', `${PAGES[side]} with the short conversation, after Esc was pressed with the approval of "${r.commands[k]}" waiting and "${TYPED}" typed, the model holding its next answer: the approval declined or the turn stopped, the message box back with the words or not yet.`);
    else if (r.key === 'chain' && k === 0) await snap(side, 'between', `${PAGES[side]} with the short conversation, between the two approvals of one turn: the first, of "${r.commands[0]}", allowed with Enter and the model holding its next answer, which asks for "${r.commands[1]}"; the message box back with the words "${TYPED}" or not.`);
    /* Esc once more (twice on escape-thrice) as soon as the keyboard is back in the box and the page shows the
       decline, the model still holding its answer, or the second of the two pressed in one go (escape-twice). Then the
       step reads what came of it: a stop button showing "Esc", looked for within one and a half of the two seconds it
       stays armed and pictured then; whether the codex program dropped the request the model stand-in holds within
       three seconds, as it does when the turn is stopped; and the page, with the lines of text new in it. */
    if (r.escAgain === 'after' && one.heard) {
      one.declinedShown = !!(await until(async () => ((await declinedIn(f)) > declinedWas ? true : null), 5000));
      /* The count of "declined" in the page's text also moves as the rows of earlier turns fold and unfold, so on Agent
         Tower's page the presses wait for the host to say the request is over: its card (the last one) settled. Until
         then the page holds an Esc on purpose (codex-chrome.js escapeStep's `settling`), which is not what the step
         compares; Codex's own page has no such card. */
      one.settledFirst = !!(await until(() => f.evaluate(() => { const c = [...document.querySelectorAll('.permission')].pop(); return !c || c.classList.contains('settled') ? true : null; }).catch(() => null), 3000));
      await until(async () => { const x = await read(); return x.inBox ? x : null; }, 3000);
      one.escAt = await read(true);
      was = await pageText(f);
      one.escArmed = await armAnswerRead(f, side, key, r.presses || 1);
      for (let i = 0; i < (r.presses || 1); i++) await page.keyboard.press(key);
      const second = await answerRead(f);
      one.escNow = second.now;
      one.escLanded = second.landed;
      one.escUp = second.up;
    }
    if (r.escAgain === 'together' || (r.escAgain === 'after' && one.heard)) {
      one.escMark = await until(() => f.evaluate(escMarkOf).catch(() => null), 1500);
      one.escSoon = await read(true);
      one.soonText = newLines(was, await pageText(f));
      if (r.key === 'escape-thrice') { /* no picture of its own: escape-again's covers it */ } else if (r.key === 'escape-again') await snap(side, 'escape-again', `${PAGES[side]} with the short conversation, after Esc declined the approval of "${r.commands[k]}" with "${TYPED}" typed, then Esc again once the keyboard was back in the message box, the model holding its next answer; the picture shows whether the turn stopped and whether the words are still in the box.`);
      else await snap(side, 'escape-twice', `${PAGES[side]} with the short conversation, after Esc was pressed twice in one go with the approval of "${r.commands[k]}" waiting and "${TYPED}" typed, the model holding its next answer; the picture shows the approval declined, whether the turn stopped, and any card or notice that came.`);
      one.cut = !!(await until(() => (model.dropped() > cutWas ? true : null), 3000));
      one.escAfter = await read(true);
      one.newText = newLines(was, await pageText(f));
    }
    /* Enter once more, as soon as the keyboard is back in the box (within three seconds), the model still holding its
       answer; then what the box holds once its words change, or after three seconds when they do not. */
    if (r.again && one.heard) {
      await until(async () => { const x = await read(); return x.inBox ? x : null; }, 3000);
      one.againAt = await read();
      await page.keyboard.press('Enter');
      one.again = await until(async () => { const x = await read(); return x.boxText !== one.againAt.boxText ? x : null; }, 3000) || await read();
    }
    model.release();
    if (!one.heard) { stopped = true; break; }
    /* What the model was sent once the key was pressed: the command's output, or its refusal. */
    await until(() => (asked.slice(from).some((x) => x.outputs > k) ? true : null), 10000);
    const reply = asked.slice(from).find((x) => x.outputs > k);
    one.output = reply ? reply.outs[k] : null;
    one.ran = !!one.output && one.output.includes(r.commands[k].replace(/^echo /, ''));
    if (one.cut) { stopped = true; break; }
  }
  /* Allows a request still waiting from its card, and lets the turn end. */
  await f.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.getClientRects().length && /^Allow once\b/.test(x.innerText.trim())); if (b) b.click(); return !!b; }).catch(() => false);
  if (!stopped) result.done = !!(await until(() => f.evaluate((w) => (document.body.innerText.includes(w) ? true : null), r.done).catch(() => null), 30000));
  result.stopped = stopped;
  /* Words the second Enter took from the box go to the model as a message of their own once the turn is over, if
     they went at all; the step waits up to fifteen seconds for that. */
  const again = r.again ? result.approvals[0] : null;
  if (again && again.again && again.again.boxText === '') {
    await until(() => (asked.slice(from).some((x) => x.last.includes(TYPED)) ? true : null), 15000);
  }
  if (again) result.typedWent = asked.slice(from).some((x) => x.last.includes(TYPED));
  /* What the box holds once the turn has ended. */
  result.end = await until(async () => { const x = await read(); return x.boxShown ? x : null; }, 10000) || await read();
  result.model = asked.slice(from);
  const said = (x) => (x.onAllow ? 'on Allow once' : x.inBox ? 'in the box' : JSON.stringify(x.focus));
  const box = (x) => `${x.boxShown ? 'shown' : 'not shown'}, holding ${JSON.stringify(x.boxText)}${x.caret ? ` with the caret at ${x.caret.start}${x.caret.end !== x.caret.start ? `-${x.caret.end}` : ''}` : ''}`;
  const landed = (x) => (!x ? 'where it was not read' : x.onAllow ? 'on Allow once' : x.inBox ? 'in the box' : `on ${x.tag}${x.text ? ` "${x.text}"` : ''}`);
  const escaped = (one) => (!one.escAfter ? '' : `; Esc again${one.escAt ? ` with the keyboard ${said(one.escAt)}` : ' in the same go'} went down ${landed(one.escAt ? (one.escLanded || [])[0] : (one.landed || [])[1])}`
    + ` and came up ${landed(one.escAt ? (one.escUp || [])[0] : (one.up || [])[1])} (the first ${landed((one.landed || [])[0])}),`
    + ` ${one.escMark ? `a stop button then showing "Esc" (${JSON.stringify(one.escMark)})` : 'no stop button showing "Esc" within one and a half seconds'}${one.soonText && one.soonText.length ? `, new in the page then ${JSON.stringify(one.soonText)}` : ''}: the turn ${one.cut ? 'was stopped, the request the model held dropped' : 'was not stopped within three seconds'}, the keyboard ${said(one.escAfter)}, the box ${box(one.escAfter)}`
    + `${one.escAfter.asking ? ', an approval showing' : ''}${(one.escAfter.popups || []).length ? `, over the page ${JSON.stringify(one.escAfter.popups)}` : ''}${one.newText && one.newText.length ? `, new in the page ${JSON.stringify(one.newText)}` : ''}`);
  for (const [k, one] of result.approvals.entries()) {
    console.log(`  note  ${STEP} ${side} ${r.key} approval ${k + 1}: as it showed the keyboard was ${said(one.at)}, the box ${box(one.at)}`
      + `${one.tab ? `; Tab put the keyboard ${said(one.tab)}, Shift+Tab ${said(one.shiftTab)}` : ''}; after ${one.key} the model ${one.heard ? `was sent ${one.ran ? 'the output' : `"${String(one.output).slice(0, 60)}"`}` : 'was sent nothing'}, `
      + `the keyboard ${said(one.after)}, the box ${box(one.after)}${one.after.asking ? ', an approval still waiting' : ''}`
      + `; the moment ${one.key} was handled ${one.now ? `the keyboard was ${said(one.now)}, the box ${box(one.now)}${one.now.asking ? ', the card still showing its Allow once' : ''}` : 'nothing was read'}`
      + `${one.again ? `; Enter again with the keyboard ${said(one.againAt)} left the box ${box(one.again)}` : ''}${escaped(one)}`);
  }
  if (r.typingEsc) {
    console.log(`  note  ${STEP} ${side} ${r.key}: Esc twice while the turn waited, the words typed, went down ${(result.typingLanded || []).map(landed).join(' then ') || 'where it was not read'}`
      + ` and came up ${(result.typingUp || []).map(landed).join(' then ') || 'where it was not read'}, ${result.typingMark ? `a stop button then showing "Esc" (${JSON.stringify(result.typingMark)})` : 'no stop button showing "Esc" within one and a half seconds'}`
      + `: the turn ${result.typingCut ? 'was stopped, the request the model held dropped' : 'was not stopped within three seconds'}, the keyboard ${said(result.typingAfter)}, the box ${box(result.typingAfter)}`
      + `${(result.typingAfter.popups || []).length ? `, over the page ${JSON.stringify(result.typingAfter.popups)}` : ''}${result.typingText && result.typingText.length ? `, new in the page ${JSON.stringify(result.typingText)}` : ''}`);
  }
  console.log(`  note  ${STEP} ${side} ${r.key}: ${result.stopped ? 'the turn stopped' : result.done ? 'the turn ended' : 'the turn did not end'}; then the keyboard ${said(result.end)}, the box ${box(result.end)}`
    + `${typeof result.typedWent === 'boolean' ? `; the words typed ${result.typedWent ? 'reached' : 'did not reach'} the model as a message` : ''}`);
  return result;
}

/* Agent Tower's page held to Codex's own, turn by turn. */
function compareSides(check, o, w) {
  if (!check(!!o && !!w && ROUNDS.every((r) => o[r.key] && w[r.key]), `${STEP}: both pages took every turn`, { official: Object.keys(o || {}), tower: Object.keys(w || {}) })) return;
  const where = (x) => (x.onAllow ? 'allow' : x.inBox ? 'box' : 'other');
  const box = (x) => (x.boxShown ? 'shown' : 'hidden');
  const words = (x) => (x.elsewhere > 0 ? 'shown' : x.boxText === TYPED ? 'kept' : 'gone');
  const did = (one) => (!one.heard ? 'nothing' : one.ran ? 'allowed' : 'declined');
  for (const r of ROUNDS) {
    const oa = o[r.key].approvals, wa = w[r.key].approvals;
    /* escape-typing, Esc twice while typing: whether the turn stops and what the page shows afterwards, held to
       Codex's own page. A turn stopped there gets no approval. */
    if (r.typingEsc) {
      const x = o[r.key], y = w[r.key];
      const fate = (res) => (res.typingCut ? 'stops the turn' : 'leaves the turn going on');
      const seen = (res) => ({ cut: res.typingCut, mark: res.typingMark, landed: res.typingLanded, up: res.typingUp, text: res.typingText });
      const how = 'Esc pressed twice in one go while the turn waits for the model, the words typed in the box and no approval yet,';
      check(fate(y) === fate(x), `${STEP}: ${r.key}: ${how} ${fate(x)}, as on Codex's own page`, { official: seen(x), tower: seen(y) });
      /* The caret is only read here: on Codex's own page it was where it had been after a stop in one run and two
         characters on in another. */
      const p = x.typingAfter, q = y.typingAfter;
      if (p && q) {
        check(box(q) === box(p) && where(q) === where(p), `${STEP}: ${r.key}: and then the box is ${box(p)} with the keyboard ${where(p) === 'box' ? 'in it' : `at ${where(p)}`}, as on Codex's own page`, { official: p, tower: q });
        if (p.boxShown) check(words(q) === words(p), `${STEP}: ${r.key}: and the words typed are then ${words(p)}, as on Codex's own page`, { official: p.boxText, tower: q.boxText });
      }
    }
    const shows = r.typingEsc && o[r.key].typingCut ? 0 : r.keys.length;
    if (!check(oa.length === shows && wa.length === oa.length, `${STEP}: ${r.key}: each page showed its ${shows} approval(s)`, { official: oa.length, tower: wa.length })) continue;
    for (const [k, x] of oa.entries()) {
      const y = wa[k];
      const at = `${STEP}: ${r.key}: approval ${k + 1}`;
      check(where(y.at) === where(x.at), `${at}: as it comes in while the user types, Agent Tower's page gives the keyboard to the same place as Codex's own (${where(x.at)})`, { official: x.at.focus, tower: y.at.focus });
      check(box(y.at) === box(x.at), `${at}: and its message box is ${box(x.at)} while the approval waits, as on Codex's own page`, { official: x.at, tower: y.at });
      /* Two Esc presses in one go: whether the refusal reached the model before the turn stopped is a race between
         the page's two messages, so the check below compares whether the turn stopped instead. */
      if (r.escAgain !== 'together') check(did(y) === did(x), `${at}: ${x.key} then ${did(x) === 'allowed' ? 'allows' : did(x) === 'declined' ? 'declines' : 'does nothing to'} the command, as on Codex's own page`, { official: { heard: x.heard, output: x.output }, tower: { heard: y.heard, output: y.output } });
      check(box(y.after) === box(x.after) && where(y.after) === where(x.after), `${at}: once it is answered, the turn going on, the box is ${box(x.after)} with the keyboard ${where(x.after) === 'box' ? 'in it' : `at ${where(x.after)}`}, as on Codex's own page`,
        { official: x.after, tower: y.after });
      if (x.after.boxShown) check(words(y.after) === words(x.after), `${at}: and the words typed are then ${words(x.after)}, as on Codex's own page`, { official: x.after.boxText, tower: y.after.boxText });
      if (x.after.boxShown && x.after.caret && x.after.inBox) {
        check(!!y.after.caret && y.after.caret.start === x.after.caret.start && y.after.caret.end === x.after.caret.end,
          `${at}: and the caret is where Codex's own page has it (${x.after.caret.start})`, { official: x.after.caret, tower: y.after.caret });
      }
    }
    check(words(w[r.key].end) === words(o[r.key].end), `${STEP}: ${r.key}: once the turn has ended the words typed are ${words(o[r.key].end)}, as on Codex's own page`, { official: o[r.key].end, tower: w[r.key].end });
    /* Enter pressed again once the approval is answered: what it did with the words in the box, as on Codex's own
       page, and the command answered once. */
    if (r.again) {
      const x = oa[0], y = wa[0];
      const second = (one, res) => (!one.again ? 'not pressed' : one.again.boxText === TYPED ? 'the words kept in the box'
        : one.again.boxText === '' ? (res.typedWent ? 'the words sent as a message once the turn was over' : 'the words taken from the box, not sent') : 'the words changed');
      check(second(y, w[r.key]) === second(x, o[r.key]), `${STEP}: again: Enter pressed once more as soon as the approval is answered, with the keyboard back in the box, has the same result as on Codex's own page (${second(x, o[r.key])})`,
        { official: { at: x.againAt, after: x.again, went: o[r.key].typedWent }, tower: { at: y.againAt, after: y.again, went: w[r.key].typedWent } });
      const outs = (res) => Math.max(0, ...res.model.map((m) => m.outs.filter((t) => t.includes(r.commands[0].replace(/^echo /, ''))).length));
      check(outs(w[r.key]) === outs(o[r.key]), `${STEP}: again: and the command is answered no more often than on Codex's own page (${outs(o[r.key])})`, { official: outs(o[r.key]), tower: outs(w[r.key]) });
    }
    /* Esc pressed again once the approval is declined, or twice in one go: whether the turn stops, and where the
       keyboard, the words and the caret are then and whether an approval shows, as on Codex's own page. Whether a stop
       button shows "Esc" is not held to it: Codex's own page shows none while words are in the box, its Queue in its
       place, and its arming shows in what a further Esc does (escape-thrice, escape-typing). */
    if (r.escAgain) {
      const x = oa[0], y = wa[0];
      const how = r.escAgain === 'together' ? 'Esc pressed twice in one go on the approval'
        : `Esc pressed ${r.presses === 2 ? 'twice more in one go' : 'once more'} as soon as the approval is declined, the keyboard back in the box,`;
      const fate = (one, res) => (one.cut || (!one.heard && !one.after.asking) ? 'stops the turn' : !one.heard ? 'leaves the approval waiting'
        : res.done ? 'lets the turn run to its end' : 'leaves the turn unfinished');
      const seen = (one, res) => ({ heard: one.heard, cut: one.cut, output: one.output, done: res.done, stopped: res.stopped, landed: one.escLanded || one.landed, up: one.escUp || one.up });
      check(fate(y, w[r.key]) === fate(x, o[r.key]), `${STEP}: ${r.key}: ${how} ${fate(x, o[r.key])}, as on Codex's own page`, { official: seen(x, o[r.key]), tower: seen(y, w[r.key]) });
      if (check(!!x.escAfter === !!y.escAfter, `${STEP}: ${r.key}: the second Esc is pressed on both pages`, { official: !!x.escAfter, tower: !!y.escAfter }) && x.escAfter) {
        const p = x.escAfter, q = y.escAfter;
        check(box(q) === box(p) && where(q) === where(p), `${STEP}: ${r.key}: and then the box is ${box(p)} with the keyboard ${where(p) === 'box' ? 'in it' : `at ${where(p)}`}, as on Codex's own page`, { official: p, tower: q });
        if (p.boxShown) check(words(q) === words(p), `${STEP}: ${r.key}: and the words typed are then ${words(p)}, as on Codex's own page`, { official: p.boxText, tower: q.boxText });
        if (p.boxShown && p.caret && p.inBox) {
          check(!!q.caret && q.caret.start === p.caret.start && q.caret.end === p.caret.end, `${STEP}: ${r.key}: and the caret is where Codex's own page has it (${p.caret.start})`, { official: p.caret, tower: q.caret });
        }
        check(q.asking === p.asking, `${STEP}: ${r.key}: and ${p.asking ? 'an approval shows' : 'no approval shows'} then, as on Codex's own page`, { official: p, tower: q });
      }
    }
  }
  /* What Agent Tower's page does on its own, which the checks above hold to Codex's. */
  for (const r of ROUNDS) {
    for (const [k, y] of (w[r.key].approvals || []).entries()) {
      const at = `${STEP}: tower: ${r.key}: approval ${k + 1}`;
      check(!y.at.boxShown && !y.at.box && y.at.onAllow && y.at.boxText === TYPED,
        `${at}: while it waits the message box is out of the page, the keyboard on Allow once, the words typed kept in the box`, y.at);
      check(!y.at.controls || !y.at.controls.some((c) => /^(Add files and more|Switch model or effort|Stop|Send message)$/.test(c.words)),
        `${at}: and the row of buttons under the box is out of the page with it`, y.at.controls);
      check(y.after.boxShown && y.after.inBox && y.after.boxText === TYPED && !!y.after.caret && y.after.caret.start === TYPED.length - BACK && y.after.caret.end === TYPED.length - BACK,
        `${at}: once it is answered the box is back with the keyboard in it, the words typed and the caret ${BACK} characters before their end`, y.after);
      /* Read in the same task as the answer (armAnswerRead), before the host can say the request is over; Codex's
         own page is already in this state then. */
      const n = y.now;
      check(y.armed === true && !!n && n.boxShown && n.inBox && n.boxText === TYPED && !!n.caret && n.caret.start === TYPED.length - BACK && n.caret.end === TYPED.length - BACK && !n.asking,
        `${at}: and already the moment ${y.key} answers it, before the host says the request is over: the box back with the keyboard in it, the words and the caret as they were, the card put away`, { armed: y.armed, now: n });
      if (r.escAgain === 'after') check(!!y.escAt && y.escAt.inBox, `${at}: the keyboard is back in the box for the second Esc`, y.escAt || null);
      if (r.escAgain === 'after') check(y.settledFirst === true, `${at}: and the host has said the request is over by then, its card settled`, { settledFirst: y.settledFirst });
      const q = y.escAfter;
      if (r.escAgain) {
        check(!!q && q.boxShown && q.inBox && q.boxText === TYPED && !!q.caret && q.caret.start === TYPED.length - BACK && q.caret.end === TYPED.length - BACK && !q.asking,
          `${at}: and after the second Esc the box is still there with the keyboard in it, the words typed and the caret ${BACK} characters before their end, no approval showing`, q || null);
      }
    }
  }
}

module.exports = { run, wanted, readSide, lastUserOf, outputsOf, STEP, MESSAGE, TYPED, ROUNDS, BACK };
