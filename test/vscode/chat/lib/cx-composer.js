// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The message box of a Codex conversation and what is drawn around it, for test/vscode/chat/run.js. The window has no
 * Codex program: Codex is test/fake-codex-app-server.js, given to the window as a channel of its own
 * (agentTower.chat.codex.channels) with the account, Show Status and approval answers of test/fake-codex/ and an empty
 * list of conversations (handle() below), so that a new Codex conversation's page is a Codex page with Codex's composer.
 * Each step sets the channel, opens its pages, closes them by the ids they are named by and takes the channel away
 * again.
 *
 *   cx-composer-menu   a new conversation's "/" menu, floating over the conversation as on every agent's page, the
 *                      bottom bar as high as before (lib/menu-float.js): Extension settings under Settings, found
 *                      by "ext" and by its other name "general"; "No commands" when nothing matches, the menu still open;
 *                      "/in" with Init first and /settings after it, as Codex orders its commands by score;
 *                      "/stat" lights Status and Enter takes it: Codex's Status card over the message box, with no
 *                      Session/Chat row before the first message, closed by Esc and by its Close; the menu's names
 *                      whole and its rows' words beside their names; Reasoning led by Codex's brain, whole, as large as
 *                      the other rows' icons and in their colour; each effort of the list it opens led by the brain
 *                      too, in the colour of its words.
 *   cx-composer-page   another new conversation: a 6000-character paste leaves the box empty for a card over it with
 *                      its first words and Show in text field, which puts the words back, and an × that takes the card
 *                      away; its parts inside the card and none over another (Codex's pasted-text mark in a filled
 *                      square, another shade under the pointer, the × only under the pointer and letting the pointer
 *                      through until then); the page's notes as toasts in one place, newest first, three at a time;
 *                      files dropped from the system, a PDF among them, as the squares of files picked with "+", once
 *                      each and with no toast, a picture's chip beside them in line; the button back to the end of a
 *                      long log, round and over the middle of the box, marked with a dot that stands out once rows come
 *                      in below.
 *   cx-composer-turn   a turn, in Codex's default mode, that asks to run three commands: Enter in the empty box answers
 *                      the first request with its first answer; a click on the second's card leaves the focus on its
 *                      Allow once, where Enter answers it; the third is answered by a click on its first button; then
 *                      Codex's suggestion of Approve for me in the message box's place with the draft kept under it, and
 *                      Keep manual approvals putting the box back; the Status card with the conversation's id and, as
 *                      the stand-in's model provider reports its own spend for the thread, Monthly spend in place of
 *                      the rate limits with the share left, what was spent of the limit and when it resets; "/re"
 *                      listing /rename in the Claude Code panel's words, which Enter takes to name the thread in Codex;
 *                      the model button's effort in the page's quiet ink, the colour of a call row's name, as the Claude
 *                      Code panel draws its own; once the spend passes 85% of the limit, Codex's warning over the
 *                      message box, which Dismiss puts away.
 */
const fs = require('fs');
const { readJsonLines } = require('../../../lib/jsonl');
const os = require('os');
const path = require('path');

const REPO = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(REPO, 'chat', 'src', 'ui', 'view-model.js'));
const { readFloat, checkFloat } = require('./menu-float');
const ICONS = require('./cx-icons');
const SP = require('./screen-px');
const { ownTabsClosed, closeChatTabs } = require('./own-tabs');

/* A computed colour's red, green, blue and alpha, whether it is written rgb() or color(srgb ...); null for none. */
function channels(c) {
  const s = String(c || '');
  let m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(s);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  m = /color\(srgb ([-\d.e]+) ([-\d.e]+) ([-\d.e]+)(?: \/ ([-\d.e]+))?\)/.exec(s);
  return m ? [...[m[1], m[2], m[3]].map((x) => Number(x) * 255), m[4] === undefined ? 1 : Number(m[4])] : null;
}
/* Whether colour `a` can be told from colour `b`, with `a` not fully transparent. */
function standsOut(a, b) {
  const x = channels(a), y = channels(b);
  return !!x && !!y && x[3] > 0 && x.some((v, i) => i < 3 && Math.abs(v - y[i]) > 1);
}
/* Whether boxes `a` and `b` ({ left, right, top, bottom }) share any area, `slack` pixels of touching allowed. */
const overlap = (a, b, slack = 0.5) => !!a && !!b && a.left < b.right - slack && b.left < a.right - slack && a.top < b.bottom - slack && b.top < a.bottom - slack;
const inside = (a, b, slack = 1) => !!a && !!b && a.left >= b.left - slack && a.right <= b.right + slack && a.top >= b.top - slack && a.bottom <= b.bottom + slack;
const FAKE = path.join(REPO, 'test', 'fake-codex-app-server.js');
/* This file is one of them too (handle() at its end). */
const EXTRA = [__filename, ...['account', 'status', 'approvals'].map((n) => path.join(REPO, 'test', 'fake-codex', `${n}.js`))];
const CHANNEL = 'Window test';
const EDITOR = '#workbench\\.parts\\.editor';
const NEW_TITLE = 'Parser fix plan';
const DRAFT = 'A draft kept in the box.';

/* The folder of the stand-in's Codex home, of its log of requests and of the files that let its "four" go on
   (test/fake-codex/approvals.js), made once for the run. */
let stand = null;
function standDir() {
  if (stand) return stand;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-composer-'));
  const home = path.join(dir, 'codex-home');
  fs.mkdirSync(home);
  stand = { home, log: path.join(dir, 'requests.jsonl'), go: path.join(dir, 'ask') };
  return stand;
}
/* Lets the stand-in's "four" ask for its `n`th approval, which it holds until then. */
function letAsk(n) {
  fs.writeFileSync(`${standDir().go}.${n}`, '');
}
/* What the stand-in's model provider reports of its spend for a thread from now on: `used` dollars of a $5.00 limit
   (spendFile(), which handle() below answers a thread's account/rateLimits/read with), or nothing again with null. */
const SPEND_LIMIT = 5;
const SPEND_RESET_SEC = 1798761600;
const spendFile = () => `${standDir().go}.spend`;
function setSpend(used) {
  if (used === null) { fs.rmSync(spendFile(), { force: true }); return; }
  const left = Math.round((1 - used / SPEND_LIMIT) * 100);
  fs.writeFileSync(spendFile(), JSON.stringify({ accountId: null, rateLimits: { limitId: 'window-gateway', limitName: 'Window gateway', normalModelSlug: null, primary: null,
    secondary: null, credits: null, individualLimit: { unit: 'usd', limit: SPEND_LIMIT.toFixed(2), used: used.toFixed(2), remainingPercent: left, resetsAt: SPEND_RESET_SEC },
    spendControlReached: false, planType: null, rateLimitReachedType: null }, rateLimitsByLimitId: null, ordinaryUsageAllowed: null, rateLimitResetCredits: null, rateLimitUpsell: null }));
}
/* The model provider's spend banner over the message box, or null. */
function readSpendBanner() {
  const b = document.querySelector('#dock .cx-spend');
  if (!b) return null;
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  return { title: text(b.querySelector('.cx-upsell-title')), desc: text(b.querySelector('.cx-upsell-desc')), buttons: [...b.querySelectorAll('button')].map(text),
    icon: !!b.querySelector('.codicon-dashboard'), beforeBox: !!(b.compareDocumentPosition(document.getElementById('composer')) & Node.DOCUMENT_POSITION_FOLLOWING) };
}

/* The requests the stand-in was sent, { method, params } each. */
function requests() {
  try { return readJsonLines(standDir().log); } catch (_) { return []; }
}
/* Codex for the window is the stand-in, from now until leave(): its conversations in Codex's Read only mode, or in the
   mode `mode` names (FAKE_CODEX_MODE), such as auto, Codex's default. In auto, Codex's panel counts approvals toward
   its suggestion of Approve for me. Its conversations run on the openai model provider, as a ChatGPT sign-in's do, or
   on the one `provider` names (FAKE_CODEX_THREAD_PROVIDER), such as a gateway that reports its own spend. */
async function standIn(t, { mode = '', provider = '' } = {}) {
  const s = standDir();
  const channel = { name: CHANNEL, program: process.execPath, args: [FAKE], env: { FAKE_CODEX_LOG: s.log, CODEX_HOME: s.home, FAKE_CODEX_EXTRA: EXTRA.join(path.delimiter), APPROVALS_GO: s.go,
    ...(mode ? { FAKE_CODEX_MODE: mode } : {}), ...(provider ? { FAKE_CODEX_THREAD_PROVIDER: provider } : {}) } };
  await t.call('await vscode.workspace.getConfiguration("agentTower.chat").update("codex.channels", arg, vscode.ConfigurationTarget.Global); return true;', [channel]);
}
/* Closes the tab of the new conversation `id`, by the id it is named by, and of the conversation its page `frame` now
   shows, which its first message started in its place; then gives the window its own Codex back. */
async function leave(t, id, frame) {
  const now = frame ? await frame.evaluate(() => document.body.dataset.conversation || '').catch(() => '') : '';
  await closeChatTabs(t.call, [id, now]);
  await t.call('await vscode.workspace.getConfiguration("agentTower.chat").update("codex.channels", undefined, vscode.ConfigurationTarget.Global); return true;').catch(() => {});
}
/* A new Codex conversation's tab: its id and its page's frame (null when it did not open). */
async function openCodex(t) {
  const { call, ext, page, until, frameWith } = t;
  const before = new Set((await ext('return api.test.chatPages();')) || []);
  await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
  const id = await until(async () => ((await ext('return api.test.chatPages();')) || []).find((x) => !before.has(x)) || null, 20000);
  const chat = id ? await frameWith(page, 'body[data-agent="Codex"] #input', 20000, id) : null;
  /* The page as it stays once it has opened: the model button named for the stand-in's list, its loading bar (which
     has no words) gone and the model's name drawn (codex-chrome.js paintModel); the row of buttons no longer held back
     (body data-opening "tools", chat.js opened()); the placeholder's words drawn over the empty box (paintHint). */
  if (chat) await until(() => chat.evaluate(() => {
    const m = document.getElementById('model');
    const name = m ? m.querySelector('.model-name') : null;
    const hint = document.querySelector('#input + .cx-input-hint');
    return m && !m.dataset.cxModelState && m.getAttribute('aria-label') === 'Switch model or effort' && name && name.textContent.trim()
      && !String(document.body.dataset.opening || '').split(' ').includes('tools') && hint && hint.textContent.trim() ? true : null;
  }).catch(() => null), 20000);
  return { id, chat };
}

/* ---- what the page shows, read in it ---- */

/* The "/" menu while it is open: its rows in order, each with the section it is under. */
function readMenu() {
  const m = document.getElementById('menu');
  if (!m || m.hidden) return null;
  /* A row's parts (its name, its words, what it shows at the right) with a space between each two. */
  const text = (n) => (n ? [...n.childNodes].map((c) => c.textContent).join(' ').replace(/\s+/g, ' ').trim() : '');
  const rows = [];
  let section = '';
  for (const n of m.querySelectorAll('.model-group-label, .menu-item, .menu-empty')) {
    if (n.classList.contains('model-group-label')) { section = text(n); continue; }
    rows.push({ section, text: text(n), lit: n.classList.contains('active'), empty: n.classList.contains('menu-empty') });
  }
  return { rows, input: document.getElementById('input').value };
}

/* The /status card, or null. */
function readStatus() {
  const d = document.getElementById('codexStatus');
  if (!d) return null;
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const dock = document.getElementById('dock');
  const form = document.getElementById('composer');
  const r = d.getBoundingClientRect();
  return { inDock: !!dock && dock.contains(d), overPage: !!d.closest('.cl-cover') || !!document.querySelector('.cl-cover'), role: d.getAttribute('role'), modal: d.getAttribute('aria-modal'),
    title: text(d.querySelector('.cx-status-title')), close: text(d.querySelector('.cx-status-close')),
    rows: [...d.querySelectorAll('.cx-status-label')].map((l) => [text(l), text(l.nextElementSibling)]),
    box: !!form && r.bottom <= form.getBoundingClientRect().top + 0.5, inputFocus: document.activeElement === document.getElementById('input'),
    conversation: document.body.dataset.conversation || '', input: document.getElementById('input').value,
    users: document.querySelectorAll('#log .msg.user').length };
}
/* Where the focus is once the card is gone, or null while it is open. */
function statusGone() {
  if (document.getElementById('codexStatus') || document.querySelector('.cl-cover')) return null;
  const a = document.activeElement;
  return { focus: a ? a.id || a.tagName : '' };
}

/* The toasts' place and its toasts, the newest first. */
function readToasts() {
  const places = [...document.querySelectorAll('.cx-toasts')];
  const p = places[0];
  const note = document.getElementById('note');
  return { places: places.length, inBody: !!p && p.parentElement === document.body, role: p ? p.getAttribute('role') : '', label: p ? p.getAttribute('aria-label') : '',
    toasts: p ? [...p.children].map((x) => ({ text: (x.querySelector('.cx-toast-text') || x).textContent.trim(), level: ['info', 'success', 'warning', 'danger'].find((l) => x.classList.contains(l)) || '',
      hidden: x.hidden, role: x.getAttribute('role') })) : [],
    oldNote: !!note && !note.hidden && !!note.textContent.trim() };
}

/* The button back to the end of the log: its size and shape, its background, and the dot that marks rows come in
   below. */
function readToBottom() {
  const b = document.getElementById('toBottom');
  const l = document.getElementById('log');
  const r = b.getBoundingClientRect();
  const cs = getComputedStyle(b);
  const after = getComputedStyle(b, '::after');
  const radius = cs.borderTopLeftRadius;
  const box = document.getElementById('composer');
  const br = box ? box.getBoundingClientRect() : null;
  const arrow = b.querySelector('.codicon, svg');
  const ar = arrow ? arrow.getBoundingClientRect() : null;
  return { shown: !b.hidden && r.width > 0, width: Math.round(r.width * 10) / 10, height: Math.round(r.height * 10) / 10,
    round: /%$/.test(radius) ? parseFloat(radius) >= 50 : parseFloat(radius) >= r.height / 2 - 0.5,
    mid: r.left + r.width / 2, boxMid: br ? br.left + br.width / 2 : null,
    arrowOff: ar && ar.width > 0 ? [ar.left + ar.width / 2 - (r.left + r.width / 2), ar.top + ar.height / 2 - (r.top + r.height / 2)] : null,
    ground: cs.backgroundImage !== 'none' ? (/(?:rgba?|color)\([^)]*\)/.exec(cs.backgroundImage) || [cs.backgroundColor])[0] : cs.backgroundColor,
    news: b.classList.contains('has-new'), title: b.title, dot: after.width, dotHigh: after.height, dotColour: after.backgroundColor, ring: after.boxShadow,
    atEnd: l.scrollHeight - l.scrollTop - l.clientHeight < 4, overflow: l.scrollHeight > l.clientHeight * 1.5 };
}

/* The request cards in the log, the user's messages, the box and where the focus is. */
function readCards() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const cards = [...document.querySelectorAll('#log .permission')].filter((c) => !c.hidden && c.getBoundingClientRect().height > 0);
  const a = document.activeElement;
  return { cards: cards.map((c) => {
    const answers = [...c.querySelectorAll('button[data-decision]')].filter((b) => !b.hidden);
    const live = answers.filter((b) => !b.disabled);
    return { text: text(c).slice(0, 240), open: live.length > 0, first: live.length ? `${live[0].dataset.decision}|${text(live[0])}` : '' };
  }), users: document.querySelectorAll('#log .msg.user').length, input: document.getElementById('input').value,
  focus: !a || a === document.body ? 'body' : a.classList.contains('permission') ? 'card' : a.id || a.tagName,
  focusText: a && a.tagName === 'BUTTON' ? text(a) : '', boxShown: document.getElementById('input').getClientRects().length > 0,
  reply: (/The commands were [^.]*\./.exec(document.getElementById('log').textContent) || [''])[0] };
}
/* Marks a part of the waiting card for command `cmd` that is no control, for a click on its words. */
function markCardWords(cmd) {
  const card = [...document.querySelectorAll('#log .permission')].find((c) => !c.hidden && c.textContent.includes(cmd)
    && [...c.querySelectorAll('button[data-decision]')].some((b) => !b.disabled && !b.hidden));
  if (!card) return false;
  const words = [...card.querySelectorAll('*')].find((n) => n.childElementCount === 0 && n.textContent.trim() && n.getBoundingClientRect().width > 0
    && !n.closest('button, a, input, textarea, select, [contenteditable]'));
  if (!words) return false;
  for (const n of document.querySelectorAll('[data-cx-words]')) n.removeAttribute('data-cx-words');
  words.setAttribute('data-cx-words', '1');
  return true;
}
/* Presses the first answer of the waiting card for command `cmd`. */
function pressFirst(cmd) {
  const card = [...document.querySelectorAll('#log .permission')].find((c) => !c.hidden && c.textContent.includes(cmd));
  const b = card ? [...card.querySelectorAll('button[data-decision]')].find((x) => !x.disabled && !x.hidden) : null;
  if (b) b.click();
  return !!b;
}

/* The suggestion's card in the dock, the message box, the draft, and the focus. */
function readNudge() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const dock = document.getElementById('dock');
  const form = document.getElementById('composer');
  const card = dock ? dock.querySelector('.cx-nudge-card') : null;
  const a = document.activeElement;
  return { card: card ? { title: text(card.querySelector('.cx-nudge-title')), text: text(card.querySelector('.cx-nudge-text')),
    buttons: [...card.querySelectorAll('button')].map((b) => text(b)), beforeBox: card.nextElementSibling === form } : null,
  boxHidden: !!form && form.hidden, draft: document.getElementById('input').value,
  inLog: [...document.querySelectorAll('#log *')].some((e) => e.childElementCount === 0 && e.getBoundingClientRect().height > 0 && /Want fewer approval prompts/.test(e.textContent)),
  focus: !a || a === document.body ? 'body' : a.id || text(a) };
}

/* The colour of the model button's effort and of the name of the first call row shown in the log, which takes the
   page's quiet ink (chat.css .tool-head .tool-name), with the words of each. */
function readEffortInk() {
  const effort = document.querySelector('#tools .model-pill #model .model-effort');
  const name = [...document.querySelectorAll('#log .tool-head > .tool-name')].find((n) => n.getClientRects().length > 0 && n.textContent.trim());
  return { effort: effort ? getComputedStyle(effort).color : '', effortText: effort ? effort.textContent.trim() : '',
    quiet: name ? getComputedStyle(name).color : '', nameText: name ? name.textContent.trim() : '',
    words: getComputedStyle(document.getElementById('model')).color };
}

/* Types "/<q>" into the empty box, as the user does, and reads the menu it opens. */
async function slash(t, chat, q) {
  await chat.fill('#input', '');
  await chat.click('#input');
  await t.page.keyboard.type(`/${q}`, { delay: 30 });
  await t.sleep(500);
  return t.until(() => chat.evaluate(readMenu), 5000);
}

/* A finished Codex turn of one command, as the view model gives it to a page. */
function commandView(now) {
  const events = [{ type: 'userMessage', text: 'List the files.', at: now - 5000 }, { type: 'turnStart', turnId: 'q1', at: now - 5000 },
    { type: 'toolCall', id: 'q1-0', name: 'exec_command', input: { command: 'ls' }, at: now - 4000 },
    { type: 'toolResult', id: 'q1-0', content: 'budget.py', isError: false, at: now - 3000 },
    { type: 'text', delta: 'One file.', at: now - 2000 }, { type: 'turnEnd', turnId: 'q1', reason: 'endTurn', at: now - 1000 }];
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  s = vm.reduceAll(events, s, now);
  return vm.toView(s);
}
/* A Codex conversation of `turns` questions and answers, as the view model gives it to a page. */
function longView(now, turns) {
  const events = [];
  for (let i = 1; i <= turns; i++) {
    const at = now - (turns - i + 2) * 60000;
    events.push({ type: 'userMessage', text: `What does part ${i} of the parser do?`, at },
      { type: 'turnStart', turnId: `t${i}`, at },
      { type: 'text', delta: `Part ${i} reads the tokens of one line.\n\nIt keeps where each token starts.\n\nThen it hands them on to part ${i + 1}.`, at: at + 1000 },
      { type: 'turnEnd', turnId: `t${i}`, reason: 'endTurn', at: at + 2000 });
  }
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  s = vm.reduceAll(events, s, now);
  return vm.toView(s);
}
/* Words of `n` characters for the paste, line by line. */
function filler(n) {
  let s = 'Reply with exactly: PASTED. The lines below are filler.\n';
  for (let i = 0; s.length < n; i++) s += `line ${String(i).padStart(4, '0')} of a long paste`.padEnd(49, '.') + '\n';
  return s.slice(0, n);
}

/* ---- the steps; t: { page, call, ext, check, shot, until, sleep, frameWith } ---- */

async function menu(t) {
  const { page, check, shot, until, sleep } = t;
  await standIn(t);
  const { id, chat } = await openCodex(t);
  if (!check(!!chat, 'a new Codex conversation opens a Codex page on the stand-in app-server')) { await leave(t, id, chat); return; }

  /* Read with the menu shut once the log's room under the bottom bar matches the bar's current height (chat.js floatH:
     the bar's offsetHeight as the log's padding), which the page sets a moment after the bar changes. */
  await until(() => chat.evaluate(() => {
    const log = document.getElementById('log'), bar = document.getElementById('bottom');
    return log && bar && log.style.paddingBottom === `${bar.offsetHeight}px` ? true : null;
  }).catch(() => null), 10000);
  const shut = await chat.evaluate(readFloat, 'menu');
  const all = await slash(t, chat, '');
  if (all) checkFloat(check, shut, await chat.evaluate(readFloat, 'menu'), { name: 'the "/" menu', gap: 7, left: true });
  const under = (m, s) => (m ? m.rows.filter((r) => r.section === s).map((r) => r.text) : []);
  check(!!all && under(all, 'Settings').some((x) => /^Extension settings\b/.test(x)) && under(all, 'Codex').length > 0,
    'the "/" menu of a Codex page lists Extension settings under Settings, as every agent\'s page does, beside Codex\'s own section', all);
  const px = await SP.screenPx(chat);
  const words = await chat.evaluate(() => {
    const menu = document.getElementById('menu');
    const box = (n) => { const r = n.getBoundingClientRect(); return { left: r.left, right: r.right, mid: r.top + r.height / 2 }; };
    const cut = (n) => n.scrollWidth > n.clientWidth + 1;
    const heads = [...menu.querySelectorAll('.model-group-label')].filter((n) => n.textContent.trim()).map((n) => ({ text: n.textContent.trim(), cut: cut(n) }));
    let section = '';
    const rows = [];
    for (const r of menu.querySelectorAll('.model-group-label, .menu-item.slash')) {
      if (r.classList.contains('model-group-label')) { section = r.textContent.trim(); continue; }
      const name = r.querySelector('.menu-name'), desc = r.querySelector('.menu-desc');
      const lead = r.firstElementChild && r.firstElementChild !== name ? r.firstElementChild : null;
      rows.push({ section, text: name ? name.textContent.trim() : '', name: name ? { ...box(name), cut: cut(name) } : null, led: !!lead && lead.getBoundingClientRect().width > 0,
        icon: !!lead && lead.classList.contains('codicon'),
        desc: desc && desc.textContent.trim() ? { ...box(desc), cut: cut(desc), ellipsis: getComputedStyle(desc).textOverflow } : null });
    }
    const m = menu.getBoundingClientRect(), c = document.getElementById('composer').getBoundingClientRect();
    return { heads, rows, menu: { left: m.left, right: m.right }, box: { left: c.left, right: c.right }, page: innerWidth };
  });
  const named = words.rows.filter((r) => r.name);
  const column = named.filter((r) => r.led).map((r) => r.name.left);
  check(words.heads.length > 0 && words.heads.every((h) => !h.cut) && named.length > 0 && named.every((r) => !r.name.cut),
    'the "/" menu\'s section names and its rows\' names are whole, none cut at its edge', words.heads.concat(named.filter((r) => r.name.cut)));
  check(named.every((r) => !r.desc || (r.desc.left >= r.name.right - 0.5 && SP.near(r.desc.mid, r.name.mid, px, 1) && (!r.desc.cut || r.desc.ellipsis === 'ellipsis'))),
    'the words beside a row\'s name start after it, level with it, and are cut only with an ellipsis', named.filter((r) => r.desc).slice(0, 12));
  check(column.length > 1 && column.every((x) => SP.near(x, column[0], px, 1)),
    'the names of the rows led by an icon start at one left edge', column);
  /* The menu's Codex section, as Codex's own command list draws it: every row led by an icon, and the list as wide as
     the message box. */
  const own = named.filter((r) => r.section === 'Codex');
  const ownLeft = own.map((r) => r.name.left);
  check(own.length > 2 && own.every((r) => r.led) && own.filter((r) => /^(Compact|Init)$/.test(r.text)).every((r) => r.icon)
    && own.some((r) => /^Compact$/.test(r.text)) && ownLeft.every((x) => SP.near(x, ownLeft[0], px, 1)),
  'every row of the "/" menu\'s Codex section, Compact and Init included, starts with an icon',
    own.map((r) => ({ text: r.text, led: r.led, icon: r.icon, left: r.name.left })));
  check(!!words.menu && SP.near(words.menu.left, words.box.left, px, 1) && SP.near(words.menu.right, words.box.right, px, 1),
    `on a page ${words.page} pixels wide the "/" menu lines up with both edges of the message box`, { menu: words.menu, box: words.box });
  await shot('cx-composer-slash', { features: ['codex slash extension settings', 'codex-slash-sizes'], part: EDITOR,
    expect: 'A new Codex conversation, its "/" menu open over the message box, which holds "/". The menu has sections with their names over them: Settings among them with an "Extension settings" row, and a "Codex" section. The section names are small grey words in a slightly heavier weight, a little larger than the grey words at the right of the rows. The menu scrolls, with a scroll bar at its right, so its last row in view may be cut by its lower edge; no row is drawn twice and no words overlap.' });
  const ext = await slash(t, chat, 'ext');
  check(!!ext && !!ext.rows[0] && /^Extension settings\b/.test(ext.rows[0].text) && ext.rows[0].lit && ext.rows[0].section === 'Settings',
    '"/ext" puts Extension settings first, lit, under Settings', ext);
  const general = await slash(t, chat, 'general');
  check(!!general && general.rows.length === 1 && /^Extension settings\b/.test(general.rows[0].text),
    '"/general", the other name the Claude Code panel gives it, finds Extension settings alone', general);
  await shot('cx-composer-slash-general', { features: ['codex slash extension settings'], part: EDITOR,
    expect: 'The message box holds "/general" and the menu over it has one row, "Extension settings", lit, under the section name "Settings". No other row and no "No commands".' });

  const none = await slash(t, chat, 'zzqx');
  check(!!none && none.rows.length === 1 && none.rows[0].empty && none.rows[0].text === 'No commands',
    'with nothing matching, the "/" menu stays open and says "No commands", as Codex\'s composer does', none);
  await shot('cx-composer-slash-none', { features: ['codex slash no commands'], part: EDITOR,
    expect: 'The message box holds "/zzqx" and the menu stays open over it with the single grey line "No commands"; no rows of commands, and the menu is not empty or closed.' });

  /* "/in" as Codex's own menu orders it: one list of Codex's commands and the page's, by score and then by title, so
     Init (the words at its start) comes before /settings (the words inside it), its section first and lit. */
  const inWords = await slash(t, chat, 'in');
  const inCodex = under(inWords, 'Codex');
  check(!!inWords && inWords.rows[0] && inWords.rows[0].section === 'Codex' && /^Init\b/.test(inWords.rows[0].text) && inWords.rows[0].lit
    && inCodex.some((x) => /^\/settings\b/.test(x)) && inCodex.findIndex((x) => /^Init\b/.test(x)) < inCodex.findIndex((x) => /^\/settings\b/.test(x)),
  '"/in" lists Init first, lit, and /settings after it in the Codex section, as Codex orders its commands by how well they answer', inWords);
  await shot('cx-composer-slash-in', { features: ['codex slash fuzzy order'], part: EDITOR,
    expect: 'The message box holds "/in" and the menu over it starts with the section name "Codex": its first row "Init" with the words "Create an AGENTS.md file with instructions for Codex", lit, then a "/settings" row; under it other sections with rows such as "Instructions".' });

  const stat = await slash(t, chat, 'stat');
  const lit = stat ? stat.rows.find((r) => r.lit) : null;
  check(!!lit && /^Status\b/.test(lit.text), '"/stat" lights the Status row, with no arrow key pressed', stat);
  await shot('cx-composer-slash-stat', { features: ['codex slash lit enter'], part: EDITOR,
    expect: 'The message box holds "/stat" and the menu over it has its Status row lit (a highlighted background) as the first row.' });
  const users = await chat.evaluate(() => document.querySelectorAll('#log .msg.user').length);
  await page.keyboard.press('Enter');
  const d = await until(() => chat.evaluate(readStatus), 10000);
  check(!!d && d.inDock && !d.overPage && d.modal === null && d.role === 'region' && d.title === 'Status' && d.close === 'Close' && d.box && d.inputFocus,
    'Enter takes the lit row: Codex\'s Status card opens in the dock over the message box, not over the page, and the box keeps the focus', d);
  check(!!d && d.input === '' && d.users === users, 'the words typed go and nothing is sent', d);
  check(!!d && !d.rows.some((r) => r[0] === 'Session/Chat:') && d.rows.some((r) => r[0] === 'Rate limit:' && r[1] === 'Unavailable'),
    'before the first message the card names no conversation, as Codex\'s /status, and says the rate limit is unavailable', d);
  await shot('cx-composer-status-standby', { features: ['codex status dialog'], part: EDITOR,
    expect: 'Right above the empty message box, not over the page, a card titled "Status" with "Close" at its right, and under it the row "Rate limit:" with "Unavailable" in a monospaced font; no "Session/Chat:" row. The page behind it is not dimmed.' });
  await page.keyboard.press('Escape');
  const esc = await until(() => chat.evaluate(statusGone), 5000);
  check(!!esc && esc.focus === 'input', 'Esc closes it and the message box has the focus', esc);
  await slash(t, chat, 'status');
  await page.keyboard.press('Enter');
  if (check(!!(await until(() => chat.evaluate(readStatus), 10000)), '"/status" and Enter open the card again before its Close button is used')) {
    await chat.click('#codexStatus .cx-status-close');
    const gone = await until(() => chat.evaluate(statusGone), 5000);
    check(!!gone, 'the Close button closes the card');
    check(!!gone && gone.focus === 'input', 'after its Close button is clicked, the message box has the focus', gone);
  }
  await reasoningIcons(t, chat);
  await modelRing(t, chat);
  await sleep(200);
  await chat.fill('#input', '').catch(() => {});
  await leave(t, id, chat);
}

/* The model button under the message box, given the keyboard's focus: its focus ring shows, drawn inside the pill
   around it, whose overflow hides what is drawn outside it, as Codex's own model button shows a 2px ring. */
async function modelRing(t, chat) {
  const { page, check, until } = t;
  await page.keyboard.press('Escape');
  await chat.focus('#input').catch(() => {});
  await page.keyboard.press('Shift');
  await chat.evaluate(() => document.getElementById('model').focus());
  const ring = await until(() => chat.evaluate(() => {
    const m = document.getElementById('model');
    if (!m || document.activeElement !== m || !m.matches(':focus-visible')) return null;
    const c = getComputedStyle(m), pill = m.closest('.model-pill');
    /* What a 2px outline computes to in this window: a window drawn smaller than its size (macOS's, zoomed out to fit)
       rounds an outline's width to its device pixels, so the ring is compared with a probe's 2px outline. */
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;width:4px;height:4px;outline:2px solid currentColor';
    document.body.append(probe);
    const two = parseFloat(getComputedStyle(probe).outlineWidth) || 2;
    probe.remove();
    const width = parseFloat(c.outlineWidth) || 0, offset = parseFloat(c.outlineOffset) || 0;
    const b = m.getBoundingClientRect(), p = pill ? pill.getBoundingClientRect() : b;
    const clip = pill ? getComputedStyle(pill).overflow !== 'visible' : false;
    /* How far the ring reaches past the button's edge; a negative offset draws it inside. */
    const out = offset + width;
    return { style: c.outlineStyle, width, offset, two, color: c.outlineColor, clip,
      inside: b.left - out >= p.left - 0.5 && b.right + out <= p.right + 0.5 && b.top - out >= p.top - 0.5 && b.bottom + out <= p.bottom + 0.5 };
  }), 5000);
  check(!!ring && ring.style !== 'none' && ring.width >= ring.two - 0.01 && (ring.inside || !ring.clip),
    'the model button under the message box, given the keyboard\'s focus, shows a focus ring 2px wide that the pill around it does not hide', ring);
  await t.shot('cx-composer-model-ring', { features: ['codex-model-focus-ring'], part: EDITOR,
    expect: 'A new Codex conversation\'s message box; under it the model button ("GPT Test" or the model\'s name with its effort) has a 2px ring in the theme\'s focus colour around its rounded box, fully visible, inside the row of buttons.' });
  await chat.evaluate(() => { const m = document.getElementById('model'); if (m) m.blur(); });
}

/* Reasoning's icon as Codex's slash menu draws it (media/codex-chrome.js BRAIN_MARK): the "/" menu's Reasoning row and
   the rows of the list it opens, each with its leading icon. */
function readReasoning() {
  const box = (n) => { const r = n.getBoundingClientRect(); return [Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10]; };
  const mid = (n) => { const r = n.getBoundingClientRect(); return r.top + r.height / 2; };
  const look = (n, words) => {
    if (!n) return null;
    const svg = n.querySelector('svg');
    const r = n.getBoundingClientRect(), s = svg ? svg.getBoundingClientRect() : null;
    return { cls: n.className, svg: svg ? svg.outerHTML : '', box: box(n), drawn: svg ? box(svg) : null,
      whole: !!s && s.left >= r.left - 0.5 && s.right <= r.right + 0.5 && s.top >= r.top - 0.5 && s.bottom <= r.bottom + 0.5,
      color: getComputedStyle(n).color, opacity: getComputedStyle(n).opacity, off: words ? Math.abs(mid(n) - mid(words)) : null };
  };
  const menu = document.getElementById('menu');
  const rows = menu && !menu.hidden ? [...menu.querySelectorAll('.menu-item.slash')] : [];
  const row = rows.find((r) => /^Reasoning\b/.test((r.querySelector('.menu-name') || r).textContent.trim()));
  const other = rows.find((r) => r !== row && r.classList.contains('page') && !r.classList.contains('active') && r.firstElementChild && r.firstElementChild.classList.contains('codicon'));
  const pop = document.querySelector('.cx-pop.cx-reasoning');
  return {
    row: row ? { lit: row.classList.contains('active'), color: getComputedStyle(row).color, lead: look(row.firstElementChild, row.querySelector('.menu-name')), codicons: [...row.querySelectorAll('.codicon')].map((c) => c.className) } : null,
    other: other ? { color: getComputedStyle(other.firstElementChild).color, box: box(other.firstElementChild) } : null,
    list: pop ? [...pop.querySelectorAll('.cx-pop-item')].map((b) => ({ words: getComputedStyle(b.querySelector('.cx-pop-name')).color, lead: look(b.firstElementChild, b.querySelector('.cx-pop-name')), codicons: b.querySelectorAll('.codicon').length })) : null,
  };
}
/* "/" lists Reasoning (the stand-in's account takes an OpenAI sign-in) led by Codex's brain in the place and the colour
   of the other rows' icons, the lit row's own colour once "/reasoning" lights it; Enter opens its list, each effort led
   by the brain in the colour of its words. Each brain is drawn whole inside its icon and level with its row's name. */
async function reasoningIcons(t, chat) {
  const { page, check, until } = t;
  const px = await SP.screenPx(chat);
  const brain = (l) => !!l && ICONS.against(l.svg, 'brain').same && l.whole && Number(l.opacity) > 0 && typeof l.off === 'number' && l.off <= Math.max(1, px);
  const sameSize = (a, b) => !!a && !!b && SP.near(a[0], b[0], px, 1) && SP.near(a[1], b[1], px, 1);
  await slash(t, chat, '');
  const all = await until(() => chat.evaluate(readReasoning).then((r) => (r.row ? r : null)), 5000);
  check(!!all && !all.row.lit && all.row.lead.cls === 'cx-slash-mark' && brain(all.row.lead) && all.row.codicons.every((c) => /\bcodicon-chevron-right\b/.test(c))
    && !!all.other && all.row.lead.color === all.other.color && sameSize(all.row.lead.box, all.other.box),
  'the "/" menu\'s Reasoning row is led by Codex\'s brain, whole and level with its name, as large as the other rows\' icons and in their colour, and has no light bulb', all);
  await slash(t, chat, 'reasoning');
  const lit = await until(() => chat.evaluate(readReasoning).then((r) => (r.row && r.row.lit ? r : null)), 5000);
  check(!!lit && lit.row.lead.cls === 'cx-slash-mark' && brain(lit.row.lead) && lit.row.lead.color === lit.row.color,
    'once "/reasoning" highlights the row, its brain takes the row\'s own colour', lit);
  await page.keyboard.press('Enter');
  const list = await until(() => chat.evaluate(readReasoning).then((r) => (r.list && r.list.length ? r : null)), 5000);
  check(!!list && list.list.length === 3 && list.list.every((x) => x.lead.cls === 'cx-pop-mark' && brain(x.lead) && x.lead.color === x.words && x.codicons === 0
    && sameSize(x.lead.box, list.list[0].lead.box)),
    'Enter opens Reasoning\'s list; each effort is led by Codex\'s brain, drawn whole, level with its words and in their colour, all the brains of one size, and no codicon in any row', list);
  await page.keyboard.press('Escape');
  await until(() => chat.evaluate(() => !document.querySelector('.cx-pop.cx-reasoning')), 3000);
}

async function pageStep(t) {
  const { page, call, check, shot, until, sleep } = t;
  await standIn(t);
  const { id, chat } = await openCodex(t);
  if (!check(!!chat, 'a second new Codex conversation opens a Codex page')) { await leave(t, id, chat); return; }

  /* The parts of the empty message box that it shares with the Claude Code panel. */
  const px = await SP.screenPx(chat);
  const shared = await chat.evaluate(() => {
    const box = document.getElementById('input');
    const cs = getComputedStyle(box);
    const rect = (n) => { const r = n.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, mid: r.top + r.height / 2 }; };
    const b = rect(box);
    const hintEl = box.nextElementSibling && box.nextElementSibling.classList.contains('cx-input-hint') ? box.nextElementSibling : null;
    let hintText = null;
    if (hintEl && hintEl.textContent.trim()) {
      const range = document.createRange();
      range.selectNodeContents(hintEl);
      const lines = [...range.getClientRects()].filter((r) => r.width > 0);
      if (lines.length) hintText = { left: Math.min(...lines.map((r) => r.left)), right: Math.max(...lines.map((r) => r.right)), top: Math.min(...lines.map((r) => r.top)), bottom: Math.max(...lines.map((r) => r.bottom)) };
    }
    const tools = document.getElementById('tools');
    const pill = document.querySelector('#tools .model-pill');
    const modelBox = document.getElementById('model') ? rect(document.getElementById('model')) : null;
    const modelName = document.querySelector('#model .model-name');
    /* The other parts of the row on the model's line, each with its vertical offset from the model button. */
    const level = modelBox ? [...tools.children].filter((e) => e !== pill && !e.classList.contains('spacer') && e.getClientRects().length && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0)
      .map((e) => ({ what: e.id || e.className, off: rect(e).mid - modelBox.mid })).filter((x) => Math.abs(x.off) <= 6) : [];
    const probe = document.createElement('span');
    probe.style.color = 'var(--at-ink-quiet)';
    document.body.appendChild(probe);
    const quiet = getComputedStyle(probe).color;
    probe.remove();
    const focus = document.getElementById('focusBtn');
    const model = document.getElementById('model');
    return { empty: box.value === '', padding: cs.padding, room: ['Top', 'Right', 'Bottom', 'Left'].map((s) => parseFloat(cs[`padding${s}`])),
      wordsStart: b.left + box.clientLeft + parseFloat(cs.paddingLeft), box: b, hintText,
      placeholder: getComputedStyle(box, '::placeholder').color, quiet,
      /* The page's layer over the empty box that draws the placeholder (codex-chrome.js paintHint). */
      hint: box.nextElementSibling && box.nextElementSibling.classList.contains('cx-input-hint') ? getComputedStyle(box.nextElementSibling).color : '',
      /* The rule that colours the placeholder, from the page's own sheets, where the pseudo-element's computed style
         is the box's own. */
      placeholderRule: [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } })
        .filter((r) => { try { return /^[^,]*::placeholder$/.test(r.selectorText || '') && box.matches(r.selectorText.replace(/::placeholder$/, '')); } catch { return false; } })
        .map((r) => r.style.getPropertyValue('color').trim()).pop() || '',
      focusOpacity: focus && focus.getAttribute('aria-pressed') !== 'true' ? getComputedStyle(focus).opacity : '',
      infoOpacity: document.getElementById('infoBtn') ? getComputedStyle(document.getElementById('infoBtn')).opacity : '',
      modelCut: !!modelName && modelName.scrollWidth > modelName.clientWidth + 1, level,
      modelLabel: model ? model.getAttribute('aria-label') : '' };
  });
  check(shared.empty && shared.room.every((x) => x > 0) && !!shared.hintText && shared.hintText.top >= shared.box.top - 0.5 && shared.hintText.bottom <= shared.box.bottom + 0.5
    && shared.hintText.right <= shared.box.right + 0.5 && SP.near(shared.hintText.left, shared.wordsStart, px, 1),
    'the empty message box has room round its words on every side, and its placeholder fits inside the box and starts where typed words start', shared);
  check(!!shared.quiet && shared.hint === shared.quiet,
    'the placeholder in the quiet ink, as the Claude Code panel draws its own (the page\'s layer over the empty box, cx-cx101toolbar)', shared);
  check(!!shared.focusOpacity && Number(shared.focusOpacity) > 0 && Number(shared.focusOpacity) < Number(shared.infoOpacity || 1),
    'the Focus view button is dimmer than the information button beside it while Focus view is off', shared);
  check(!shared.modelCut && shared.level.length > 0 && shared.level.every((x) => Math.abs(x.off) <= Math.max(1, px)) && shared.modelLabel === 'Switch model or effort',
    'the model button\'s name is whole, the button is level with the other buttons on its line, and its label is Switch model or effort', shared);

  const inks = () => chat.evaluate(() => {
    const model = document.getElementById('model');
    const effort = model && model.querySelector('.model-effort');
    const name = model && model.querySelector('.model-name');
    return effort && name && effort.textContent.trim()
      ? { effort: getComputedStyle(effort).color, name: getComputedStyle(name).color, open: model.getAttribute('aria-expanded') === 'true', words: model.textContent.trim() } : null;
  }).catch(() => null);
  const offModel = () => chat.hover('#log', { position: { x: 4, y: 24 }, timeout: 5000 }).catch(() => {});
  await offModel();
  const rest = await until(inks, 8000);
  await chat.hover('#tools .model-pill #model', { timeout: 5000 }).catch(() => {});
  const hot = (await until(async () => { const x = await inks(); return x && x.effort === x.name ? x : null; }, 3000)) || await inks();
  await chat.click('#tools .model-pill #model', { timeout: 5000 }).catch(() => {});
  await offModel();
  const open = (await until(async () => { const x = await inks(); return x && x.open ? x : null; }, 5000)) || await inks();
  await page.keyboard.press('Escape');
  if (open && open.open && (await inks() || {}).open) await chat.click('#log', { position: { x: 4, y: 24 }, timeout: 5000 }).catch(() => {});
  const shut = (await until(async () => { const x = await inks(); return x && !x.open && x.effort !== x.name ? x : null; }, 5000)) || await inks();
  check(!!rest && rest.effort !== rest.name && !!hot && hot.effort === hot.name && !!open && open.open && open.effort === open.name && !!shut && !shut.open && shut.effort === rest.effort,
    "the model button's effort is in the quiet ink at rest, and takes the colour of the model's name under the pointer and while the model's menu is open, as on a Claude Code page", { rest, hot, open, shut });

  /* Narrows the page to a 262-pixel side bar. There the buttons stay on one line under the model's name, with IDE
     context moved up to the model's line (where the Claude Code panel puts its selection chip) and the context ring
     after the model's name when the buttons' line has no room for it. Each of this extension's own buttons the page has
     (information, Focus view and sound) is on the buttons' line or, where that line has no room for
     them, in the … button's menu with the … button in the row (composer-fit.js fold): none is left out of the row
     without a place in that menu. */
  const narrowRow = await until(() => chat.evaluate(async (w) => {
    const html = document.documentElement;
    html.style.width = `${w}px`;
    html.style.overflowX = 'hidden';
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const tools = document.getElementById('tools'), box = document.getElementById('composer');
    const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;
    const name = (e) => (e.classList.contains('model-pill') ? 'model' : e.classList.contains('send-group') ? 'send' : e.id || e.classList[0] || e.tagName);
    const lines = [];
    for (const e of [...tools.children].filter((x) => shown(x) && !x.classList.contains('spacer'))) {
      const r = e.getBoundingClientRect(), mid = r.top + r.height / 2;
      const line = lines.find((l) => Math.abs(l.mid - mid) <= 6);
      if (line) line.parts.push({ what: name(e), left: r.left }); else lines.push({ mid, parts: [{ what: name(e), left: r.left }] });
    }
    const b = box.getBoundingClientRect();
    const past = [...tools.children].filter((x) => shown(x) && (x.getBoundingClientRect().right > b.right + 1)).map(name);
    /* This extension's own buttons the page has, and those of them in the … button's menu. */
    const own = ['infoBtn', 'focusBtn', 'sound'].filter((id) => { const e = document.getElementById(id); return !!e && !e.hidden && e.parentElement === tools; });
    const folded = own.filter((id) => document.getElementById(id).hasAttribute('data-folded'));
    const out = { w, tools: Math.round(tools.clientWidth), lowered: tools.dataset.lowered || '', past, own, folded,
      lines: lines.sort((a, c) => a.mid - c.mid).map((l) => l.parts.sort((a, c) => a.left - c.left).map((x) => x.what)) };
    const [up, down] = out.lines;
    const more = out.lines.some((l) => l.includes('toolsMore'));
    return out.lines.length === 2 && up[0] === 'model' && up.every((x) => ['model', 'ring', 'ideCtx', 'toolsMore'].includes(x)) && down[0] === 'attach'
      && down[down.length - 1] === 'send' && own.length >= 3 && own.every((x) => down.includes(x) || (folded.includes(x) && more)) && !past.length ? out : null;
  }, 262).catch(() => null), 5000);
  check(!!narrowRow, 'on a page 262 pixels wide the buttons are on one line under the model\'s name, each of the information, Focus view and sound buttons on it or in the … button\'s menu with the … button in the row; IDE context and the context ring are on the model\'s line, and nothing runs past the box',
    narrowRow || await chat.evaluate(() => [...document.getElementById('tools').children].filter((e) => e.getClientRects().length).map((e) => `${e.id || e.className} ${Math.round(e.getBoundingClientRect().top)}${e.hasAttribute('data-folded') ? ' folded' : ''}`)));
  if (narrowRow) console.log(`  note  page ${narrowRow.w}px (row ${narrowRow.tools}px): lines ${JSON.stringify(narrowRow.lines)}, lowered "${narrowRow.lowered}", in the … menu ${JSON.stringify(narrowRow.folded)}`);
  await chat.evaluate(() => { document.documentElement.style.width = ''; document.documentElement.style.overflowX = ''; });

  /* A long paste, through the clipboard and the key that pastes. */
  const words = filler(6000);
  await call('await vscode.env.clipboard.writeText(arg); return true;', words);
  await chat.click('#input');
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
  const read = () => chat.evaluate((n) => {
    const box = document.getElementById('input');
    const shown = (c) => c.getBoundingClientRect().width > 0;
    const cards = [...document.querySelectorAll('#dock .att-paste, #composer .att-paste')].filter(shown);
    const card = cards[0];
    const show = card && card.querySelector('.cx-paste-show');
    const x = card && card.querySelector('.att-remove');
    return { chars: box.value.length, whole: box.value.length === n, cards: cards.length,
      name: card ? (card.querySelector('.att-name') || {}).textContent || '' : '', show: show && shown(show) ? show.textContent.trim() : '',
      sub: card ? ((card.querySelector('.cx-paste-sub') || {}).textContent || '') : '', remove: x ? x.getAttribute('aria-label') : '',
      above: card ? card.getBoundingClientRect().bottom <= box.getBoundingClientRect().top + 1 : false };
  }, words.length);
  const pasted = await until(() => read().then((r) => (r.cards && r.show ? r : null)), 8000);
  check(!!pasted && pasted.chars === 0 && pasted.cards === 1,
    'a 6000-character paste leaves the message box empty and becomes one card of its own, as on Codex\'s page', pasted || await read());
  check(!!pasted && pasted.name.startsWith('Reply with exactly: PASTED. The lines below are filler. line 0000') && pasted.name.endsWith('…')
    && pasted.show === 'Show in text field' && pasted.remove === 'Remove pasted text attachment' && pasted.above,
    'the card is over the box with the paste\'s first words on one line, Show in text field under them and Remove pasted text attachment', pasted);
  const pasteOff = () => chat.hover('#log', { position: { x: 4, y: 24 }, timeout: 5000 }).catch(() => {});
  const pasteLook = () => chat.evaluate(() => {
    const card = [...document.querySelectorAll('#dock .att-paste, #composer .att-paste')].find((c) => c.getBoundingClientRect().width > 0);
    if (!card) return null;
    const r = card.getBoundingClientRect();
    const icon = card.querySelector(':scope > .codicon');
    const ir = icon ? icon.getBoundingClientRect() : { width: 0, height: 0 };
    const mark = icon ? getComputedStyle(icon, '::before') : null;
    const name = card.querySelector('.att-name');
    const show = card.querySelector('.cx-paste-show');
    const x = card.querySelector('.att-remove');
    const R = (n) => { if (!n || !n.getClientRects().length) return null; const q = n.getBoundingClientRect(); return { left: q.left, right: q.right, top: q.top, bottom: q.bottom }; };
    const xr = R(x);
    const hit = xr ? document.elementFromPoint((xr.left + xr.right) / 2, (xr.top + xr.bottom) / 2) : null;
    const probe = document.createElement('span');
    probe.style.color = 'var(--vscode-foreground)';
    document.body.append(probe);
    const page = getComputedStyle(probe).color;
    probe.remove();
    const xs = x && x.querySelector('svg');
    /* The ×'s disc colour: the first colour in its background image if it has one, else its background colour. */
    const ground = x ? ((/(?:rgba?|color)\([^)]*\)/.exec(getComputedStyle(x).backgroundImage) || [])[0] || getComputedStyle(x).backgroundColor) : '';
    const cross = x ? { svg: xs ? xs.outerHTML : '', box: xs ? [Math.round(xs.getBoundingClientRect().width), Math.round(xs.getBoundingClientRect().height)] : null,
      text: x.textContent.trim(), color: getComputedStyle(x).color, ground, at: xr, hitSelf: !!hit && (hit === x || x.contains(hit)) } : null;
    return { cross, w: Math.round(r.width), h: Math.round(r.height), iconW: Math.round(ir.width), iconH: Math.round(ir.height),
      parts: { card: R(card), icon: R(icon), name: R(name), show: R(show) }, nameCut: !!name && name.scrollWidth > name.clientWidth + 1,
      nameEllipsis: name ? getComputedStyle(name).textOverflow : '', showCut: !!show && show.scrollWidth > show.clientWidth + 1,
      bg: getComputedStyle(card).backgroundColor, bodySize: getComputedStyle(document.body).fontSize,
      iconFill: icon ? getComputedStyle(icon).backgroundColor : '', nameSize: name ? getComputedStyle(name).fontSize : '',
      mark: mark ? mark.webkitMaskImage || mark.maskImage || '' : '', markBox: mark ? [Math.round(parseFloat(mark.width)), Math.round(parseFloat(mark.height))] : null,
      markContent: mark ? mark.content : '', shade: getComputedStyle(card).backgroundImage, opens: card.classList.contains('opens'),
      nameColor: name ? getComputedStyle(name).color : '', page, x: x ? getComputedStyle(x).opacity : '', xPointer: x ? getComputedStyle(x).pointerEvents : '' };
  });
  const brief = (l) => l && { ...l, mark: l.mark.slice(0, 60) };
  await pasteOff();
  const looks = await pasteLook();
  const part = looks && looks.parts;
  check(!!part && ['icon', 'name', 'show'].every((k) => inside(part[k], part.card)) && !overlap(part.icon, part.name) && !overlap(part.icon, part.show)
    && !overlap(part.name, part.show) && SP.near(part.name.left, part.show.left, px, 1)
    && SP.near(part.icon.top - part.card.top, part.card.bottom - part.icon.bottom, px, 1),
    'the paste card\'s square, first words and Show in text field are inside the card without overlapping, the first words and Show in text field start at one left edge, and the square is centred in the card\'s height', looks && { w: looks.w, h: looks.h, parts: part });
  check(!!looks && looks.iconW > 0 && looks.iconH > 0 && !/^rgba\(0, 0, 0, 0\)$|^transparent$/.test(looks.iconFill),
    'its icon sits in a filled square', brief(looks));
  const markOf = looks && ICONS.against(ICONS.maskSvg(looks.mark), 'pastedText');
  check(!!markOf && markOf.same && looks.markContent === '""' && looks.markBox && looks.markBox[0] <= looks.iconW && looks.markBox[1] <= looks.iconH,
    "the icon is Codex's pasted-text mark, four corners round two lines, inside its square in place of the codicon's glyph", { look: brief(looks), markOf });
  check(!!looks && looks.nameSize === looks.bodySize && looks.nameColor === looks.page && (!looks.nameCut || looks.nameEllipsis === 'ellipsis') && !looks.showCut,
    'its first words are in the page\'s own size and colour, cut only with an ellipsis, and Show in text field shows in full', looks);
  check(!!looks && looks.x === '0' && looks.xPointer === 'none', 'its × is out of sight while the pointer is off the card, and the pointer goes through it', brief(looks));
  await chat.hover('#dock .att-paste .att-name, #composer .att-paste .att-name', { timeout: 5000 }).catch(() => {});
  const hovered = await pasteLook();
  check(!!hovered && hovered.x === '1' && hovered.xPointer === 'auto', 'its × shows while the pointer is on the card, and responds to the pointer', brief(hovered));
  const cross = hovered && hovered.cross;
  const crossOf = cross && ICONS.against(cross.svg, 'remove');
  check(!!crossOf && crossOf.same && cross.text === '' && cross.hitSelf && standsOut(cross.color, cross.ground)
    && !overlap(cross.at, hovered.parts.name) && !overlap(cross.at, hovered.parts.show),
    "its × is Codex's cross, standing out from its disc, with nothing drawn over it, and clear of the card's words", { cross: cross && { ...cross, svg: cross.svg.slice(0, 60) }, crossOf, name: hovered && hovered.parts.name });
  check(!!looks && !!hovered && looks.opens && (looks.shade !== hovered.shade || standsOut(hovered.bg, looks.bg)),
    'the card can open its written file and takes another shade while the pointer is on it', { off: looks && [looks.shade, looks.bg], on: hovered && [hovered.shade.slice(0, 120), hovered.bg] });
  await pasteOff();
  await shot('cx-composer-paste', { features: ['codex long paste'], part: EDITOR,
    expect: 'A new Codex conversation whose message box is empty, with one card over it: in a rounded grey square centred in the card\'s height, a grey mark of four corner brackets round two short lines, the lower one longer, "Reply with exactly: PASTED. The li…" in the page\'s own size and colour on one line cut with "…", and under it "Show in text field ›" small, grey and underlined; no × on the card while the pointer is off it.' });
  await chat.click('#dock .att-paste .cx-paste-show, #composer .att-paste .cx-paste-show');
  const restored = await until(() => read().then((r) => (r.whole && !r.cards ? r : null)), 5000);
  check(!!restored, 'Show in text field puts the paste\'s words back in the box and takes the card away', restored || await read());
  await chat.fill('#input', '');
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
  const again = await until(() => read().then((r) => (r.cards && r.show ? r : null)), 8000);
  /* Hover the card first: its × takes clicks only while the pointer is on the card. */
  if (again) await chat.hover('#dock .att-paste .att-name, #composer .att-paste .att-name', { timeout: 5000 }).catch(() => {});
  if (again) await chat.click('#dock .att-paste .att-remove, #composer .att-paste .att-remove');
  const taken = await until(() => read().then((r) => (!r.cards ? r : null)), 5000);
  check(!!again && !!taken && taken.chars === 0, 'its × takes the card away and puts nothing in the box', taken || await read());
  await chat.fill('#input', '');

  /* The page's notes, as the host and the page give them: three by their words, one with its level. */
  const NOTES = [['Couldn’t copy to clipboard', null, 'danger'], ['Copied to clipboard', null, 'success'], ['Speed set to Standard', null, 'info'],
    ['Approaching the rate limit', 'warning', 'warning']];
  for (const [text, level] of NOTES) {
    await chat.evaluate((m) => window.postMessage({ type: 'note', text: m.text, ...(m.level ? { level: m.level } : {}) }, '*'), { text, level });
    await sleep(120);
  }
  /* The pointer on them holds them while they are read and pictured (all but the green one, which goes after its five
     seconds all the same). */
  await chat.hover('.cx-toasts').catch(() => {});
  const toasts = await chat.evaluate(readToasts);
  const mine = toasts.toasts.filter((x) => NOTES.some((n) => n[0] === x.text));
  check(toasts.places === 1 && toasts.inBody && toasts.role === 'region' && toasts.label === 'Notifications alt+T' && !toasts.oldNote,
    'the page\'s notes go into one place of toasts in its body, a region named "Notifications alt+T", and not into the note line under the box', toasts);
  check(mine.map((x) => `${x.text}:${x.level}`).join(', ') === [...NOTES].reverse().map((n) => `${n[0]}:${n[2]}`).join(', '),
    'the newest is first, each at its level: a failure in red, a copy in green, any other note neutral, and one given a level at that level', toasts);
  check(toasts.toasts.slice(0, 4).map((x) => x.hidden).join(',') === 'false,false,false,true' && mine.find((x) => x.level === 'danger').role === 'alert',
    'three show and the oldest waits under them; the red one is an alert', toasts);
  await shot('cx-composer-toasts', { features: ['codex toasts'], settle: 100,
    expect: 'At the top of the Codex page, toasts one under the other with the newest on top: an orange "Approaching the rate limit", a neutral grey "Speed set to Standard", a green "Copied to clipboard" with a tick, each with a close ×. "Couldn’t copy to clipboard" is not shown (the fourth waits under the three). The toasts do not cover each other and their words are whole.' });
  const left = (texts) => chat.evaluate(readToasts).then((r) => r.toasts.filter((x) => texts.includes(x.text)).map((x) => x.text));
  /* The pointer moved off them, a few pixels at a time, to the log below them in the same page. */
  const over = async (css) => { const b = await chat.locator(css).first().boundingBox(); return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : null; };
  const from = await over('.cx-toasts');
  const logBox = await chat.locator('#log').boundingBox();
  if (from) await page.mouse.move(from.x, from.y);
  if (logBox) await page.mouse.move(logBox.x + logBox.width / 2, logBox.y + logBox.height - 60, { steps: 15 });
  const gone = await until(() => left(NOTES.map((n) => n[0])).then((x) => (x.length ? null : true)), 12000);
  check(gone === true, 'once the pointer is off them, the toasts go by themselves', await chat.evaluate(readToasts));
  /* The pointer straight out of the page from over a toast, onto the workbench: said, not checked, since how a frame
     is told of a pointer that leaves it is the browser's. */
  const LAST = 'Couldn’t save the file';
  await chat.evaluate((text) => window.postMessage({ type: 'note', text }, '*'), LAST);
  const at = await until(() => over('.cx-toasts'), 3000);
  if (at) await page.mouse.move(at.x, at.y, { steps: 5 });
  await page.mouse.move(5, 5);
  await sleep(7000);
  console.log(`  note  7 s after the pointer left the page from over a toast, still shown: ${JSON.stringify(await left([LAST]))}`);
  if (logBox) await page.mouse.move(logBox.x + logBox.width / 2, logBox.y + logBox.height - 60, { steps: 15 });
  const after = await until(() => left([LAST]).then((x) => (x.length ? null : true)), 9000);
  console.log(`  note  back over the log, that toast ${after ? 'went' : 'was still shown 9 s later'}`);
  /* Any left are closed by their ×, so that they are not in the next picture. */
  await chat.evaluate(() => { for (const x of document.querySelectorAll('.cx-toasts .cx-toast-x')) x.click(); });

  /* Files dropped from the system are added like a file picked with "+" (chat.js addFiles, codex-messages.js
     fileTile): a PDF, which "+" takes by its path, is added without a toast and shown as the same square as the picked
     file, with both names, and the name of a picture's chip beside them, on one line. Dropping the picked file twice
     more adds nothing, as Codex's panel lists a file picked twice only once, and a file picked after a copy of it was
     dropped takes the copy's place. The extension compares the bytes ('sameFile'), and the page waits for all of its
     replies before each look. "+" > Files and folders hands the extension the paths it picked ('dropFiles',
     codex-chrome.js cxChromePicked), as the page does here. */
  const dropDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-composer-drop-'));
  const NOTE_WORDS = 'Export notes\nRows are joined with commas.\n';
  const OTHER_WORDS = 'Other notes\n';
  const notesPath = path.join(dropDir, 'notes.txt');
  const otherPath = path.join(dropDir, 'other.txt');
  fs.writeFileSync(notesPath, NOTE_WORDS);
  fs.writeFileSync(otherPath, OTHER_WORDS);
  const b64 = (b) => Buffer.from(b).toString('base64');
  /* A card's title is the path as VS Code gives it, which on Windows has its drive letter in lower case. */
  const samePath = (a, b) => (process.platform === 'win32' ? String(a).toLowerCase() === String(b).toLowerCase() : a === b);
  /* The start of a PDF: its second line holds the bytes that mark a PDF as binary, so the file does not read as text. */
  const PDF = b64([37, 80, 68, 70, 45, 49, 46, 55, 10, 37, 226, 227, 207, 211, 10]);
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==';
  await chat.evaluate(() => {
    window.cxSameAnswers = 0;
    window.addEventListener('message', (e) => { if (e.data && e.data.type === 'sameFile') window.cxSameAnswers++; });
  });
  const pick = (file) => chat.evaluate((p) => window.ChatVsCodeApi().postMessage({ type: 'dropFiles', paths: [p] }), file);
  const drop = (list) => chat.evaluate((given) => {
    const dt = new DataTransfer();
    for (const f of given) dt.items.add(new File([Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0))], f.name, { type: f.type }));
    const ev = new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true });
    document.getElementById('input').dispatchEvent(ev);
    return ev.defaultPrevented;
  }, list);
  const readRow = () => chat.evaluate(() => {
    const mid = (n) => { if (!n) return null; const r = n.getBoundingClientRect(); return r.top + r.height / 2; };
    const row = document.getElementById('attachments');
    const tiles = [...row.querySelectorAll(':scope > .cx-file-tile')].map((x) => {
      const r = x.getBoundingClientRect();
      return { name: (x.querySelector('.cx-tile-name') || {}).textContent || '', title: x.title, w: r.width, h: r.height, bottom: r.bottom, nameMid: mid(x.querySelector('.cx-tile-name')) };
    });
    const chips = [...row.querySelectorAll(':scope > .att-chip')].map((x) => ({ name: (x.querySelector('.att-name') || {}).textContent || '', nameMid: mid(x.querySelector('.att-name')) }));
    const others = [...row.children].filter((x) => !x.classList.contains('cx-file-tile') && !x.classList.contains('att-chip')).map((x) => x.className);
    return { tiles, chips, others, answers: window.cxSameAnswers };
  });
  const clearRow = () => chat.evaluate(() => {
    for (let i = 0; i < 20; i++) {
      const x = document.querySelector('#attachments .cx-res-remove, #attachments button[data-remove]');
      if (!x) break;
      x.click();
    }
  });
  const refusals = () => chat.evaluate(readToasts).then((r) => r.toasts.filter((x) => /^Couldn’t attach/.test(x.text)).map((x) => x.text));
  await pick(notesPath);
  const picked = await until(() => readRow().then((r) => (r.tiles.length === 1 ? r : null)), 10000);
  const before = picked ? picked.answers : 0;
  const took = await drop([{ name: 'notes.pdf', type: 'application/pdf', b64: PDF }, { name: 'notes.txt', type: 'text/plain', b64: b64(NOTE_WORDS) }]);
  await drop([{ name: 'notes.txt', type: 'text/plain', b64: b64(NOTE_WORDS) }]);
  const row = await until(() => readRow().then((r) => (r.answers >= before + 2 && r.tiles.length >= 2 ? r : null)), 10000);
  const said = await refusals();
  check(took && !!picked && !!row && row.tiles.map((x) => x.name).join(', ') === 'notes.txt, notes.pdf' && samePath(row.tiles[0].title, notesPath) && !said.length
    && !row.chips.length && !row.others.length,
  'a PDF dropped on a Codex page is added like a file picked with "+", with no toast, and dropping the picked file two more times adds nothing', { took, picked, row: row || await readRow(), said });
  check(!!row && row.tiles.length === 2 && SP.near(row.tiles[0].w, row.tiles[1].w, px, 1) && SP.near(row.tiles[0].h, row.tiles[1].h, px, 1)
    && SP.near(row.tiles[0].bottom, row.tiles[1].bottom, px, 1) && SP.near(row.tiles[0].nameMid, row.tiles[1].nameMid, px, 1),
  'the dropped file is the same square as the picked one, bottoms in line and the two names on one line', row);
  await drop([{ name: 'chart.png', type: 'image/png', b64: PNG }]);
  const withPicture = await until(() => readRow().then((r) => (r.chips.length === 1 ? r : null)), 10000);
  check(!!withPicture && withPicture.tiles.length === 2 && withPicture.chips[0].name === 'chart.png' && SP.near(withPicture.chips[0].nameMid, withPicture.tiles[0].nameMid, px, 1),
    'a picture dropped beside them shows as a chip with its name on the same line as the squares\' names', withPicture || await readRow());
  await shot('cx-composer-dropped-files', { features: ['codex-dropped-files'], settle: 100,
    expect: 'Over the Codex page\'s message box, one row: two squares of the same size, notes.txt and notes.pdf, each with a file\'s glyph and its name in a bar along its foot, and a small chip chart.png with its thumbnail, its name level with the squares\' names. No toast at the top of the page, and notes.txt only once.' });
  await clearRow();
  const cleared = await until(() => readRow().then((r) => (!r.tiles.length && !r.chips.length ? r : null)), 5000);
  const now2 = cleared ? cleared.answers : 0;
  await drop([{ name: 'other.txt', type: 'text/plain', b64: b64(OTHER_WORDS) }]);
  const copy = await until(() => readRow().then((r) => (r.tiles.length === 1 ? r : null)), 10000);
  await pick(otherPath);
  const swapped = await until(() => readRow().then((r) => (r.answers >= now2 + 1 && r.tiles.length === 1 && samePath(r.tiles[0].title, otherPath) ? r : null)), 10000);
  check(!!cleared && !!copy && copy.tiles[0].title === 'other.txt' && !!swapped,
    'a file picked after a copy of it was dropped takes the copy\'s place: one square, the picked file\'s', { cleared: !!cleared, copy, swapped: swapped || await readRow() });
  await clearRow();
  fs.rmSync(dropDir, { recursive: true, force: true });

  /* The button back to the end, on a log long enough to scroll. */
  const now = Date.now();
  const first = longView(now, 14);
  const more = longView(now, 15);
  await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), first);
  const long = await until(() => chat.evaluate(readToBottom).then((b) => (b.overflow ? b : null)), 8000);
  if (!check(!!long, 'a long Codex conversation drawn in the page scrolls', await chat.evaluate(readToBottom))) { await leave(t, id, chat); return; }
  await chat.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = 0; });
  const away = await until(() => chat.evaluate(readToBottom).then((b) => (b.shown ? b : null)), 5000);
  check(!!away && SP.near(away.width, away.height, px, 1) && away.round && typeof away.boxMid === 'number' && SP.near(away.mid, away.boxMid, px, 1)
    && !!away.arrowOff && away.arrowOff.every((d) => Math.abs(d) <= Math.max(1, px)) && !away.news && away.title === 'Jump to bottom',
    'away from the end of the log, the button back to it shows as a circle with its arrow in the middle, centred over the message box and titled "Jump to bottom"', away || await chat.evaluate(readToBottom));
  const seen = new Set(first.items.map((i) => i.id));
  await chat.evaluate((x) => window.postMessage({ type: 'update', items: x.items, head: x.head, now: Date.now() }, '*'), { items: more.items.filter((i) => !seen.has(i.id)), head: more.head });
  const news = await until(() => chat.evaluate(readToBottom).then((b) => (b.news ? b : null)), 5000);
  check(!!news && news.title === 'Jump to bottom: new messages' && parseFloat(news.dot) > 0 && SP.near(parseFloat(news.dot), parseFloat(news.dotHigh), px, 1)
    && standsOut(news.dotColour, news.ground) && !!news.ring && news.ring !== 'none',
    'rows that come in below mark it with a round dot that stands out from the button, and its title says there are new messages', news || await chat.evaluate(readToBottom));
  await shot('cx-composer-tobottom', { given: true, features: ['codex to bottom'], part: EDITOR,
    expect: 'A Codex conversation scrolled to its top ("What does part 1 of the parser do?" and its answer). Just above the bottom area, in the middle of the page, a small round button with a down arrow and a small orange dot on its top right corner. No three dots under it and no pill with words.' });
  await chat.click('#toBottom');
  const back = await until(() => chat.evaluate(readToBottom).then((b) => (!b.shown && b.atEnd ? b : null)), 5000);
  check(!!back && !back.news, 'a click on it goes to the end of the log, and the button goes with its dot', back || await chat.evaluate(readToBottom));
  await leave(t, id, chat);
}

async function turn(t) {
  const { page, ext, check, shot, until, sleep, frameWith } = t;
  /* Its conversation runs on a gateway, whose spend the stand-in reports once setSpend() gives one. */
  await standIn(t, { mode: 'auto', provider: 'window-gateway' });
  /* Choosing Keep manual approvals below is remembered for every Codex conversation in this VS Code; the step sets it
     back as it found it, so that a later step (cx-frame) still sees Codex's suggestion of Approve for me. */
  const keptManual = typeof ext === 'function' ? await ext('return api.test.keepManualApprovals();').catch(() => null) : null;
  const { id: startId, chat: start } = await openCodex(t);
  if (!check(!!start, 'a third new Codex conversation opens a Codex page')) { await leave(t, startId, start); return; }
  /* "three" makes the stand-in ask to run echo 1, echo 2 and echo 3 one after the other and say what it was answered. */
  await start.fill('#input', 'three');
  await start.press('#input', 'Enter');
  const chat = await frameWith(page, 'body[data-agent="Codex"] #log .permission', 30000);
  if (!check(!!chat, 'the message starts a turn, and its first request shows in the page', requests().map((r) => r.method).slice(-20))) { await leave(t, startId, start); return; }
  const cards = () => chat.evaluate(readCards);
  const open = (r, n) => r.cards.some((c) => c.open && c.text.includes(`echo ${n}`));
  const waitFor = (n) => until(() => cards().then((r) => (open(r, n) && ![1, 2, 3].filter((x) => x !== n).some((x) => open(r, x)) ? r : null)), 15000);

  const one = await waitFor(1);
  if (!check(!!one, 'the request to run echo 1 shows with its answers', await cards())) { await leave(t, startId, chat); return; }
  /* The request takes the message box's place as on Codex's own page, the box and its row of buttons out of the page
     while it waits, with the keyboard on its first answer: Enter answers it with that answer. */
  const onOne = await until(() => cards().then((r) => (r.focusText === 'Allow once' && !r.boxShown ? r : null)), 5000) || await cards();
  check(onOne.focusText === 'Allow once' && !onOne.boxShown, 'the request card replaces the message box, and the focus is on its Allow once button', onOne);
  await page.keyboard.press('Enter');
  const two = await waitFor(2);
  check(!!two && two.users === one.users && two.input === '', 'Enter on it picks the waiting request\'s first answer and sends nothing', two || await cards());
  await shot('cx-composer-enter-card', { features: ['codex enter answers'], part: EDITOR,
    expect: 'A Codex conversation with the message "three". At the foot of the page, over Work locally, one request card, "Allow this command?" for "$ echo 2", with its numbered answers Allow once (highlighted, with the keyboard\'s focus), Deny and Deny and stop the turn. There is no card for "echo 1" any more, and the message box and its row of buttons are not shown while the request waits.' });
  /* A click on the second card's words leaves the keyboard on its Allow once, where the request put it, as a click on
     the official panels' card leaves the focus where it was. */
  const onTwo = await until(() => cards().then((r) => (r.focusText === 'Allow once' ? r : null)), 5000) || await cards();
  const marked = await chat.evaluate(markCardWords, 'echo 2');
  if (marked) await chat.click('[data-cx-words]');
  const focused = await cards();
  check(marked && onTwo.focusText === 'Allow once' && focused.focusText === 'Allow once' && !focused.boxShown,
    'a click on the words of a request\'s card leaves the keyboard on its Allow once, where the request put it', focused);
  await page.keyboard.press('Enter');
  const three = await waitFor(3);
  check(!!three && three.users === one.users && three.input === '', 'Enter on the third card answers it with Allow once and sends no message', three || await cards());
  /* While the third waits and the box is hidden, the page's script puts a draft in it, as words typed before the
     request came stay there. */
  await chat.evaluate((d) => { const i = document.getElementById('input'); i.value = d; i.dispatchEvent(new Event('input', { bubbles: true })); }, DRAFT);
  const pressed = await chat.evaluate(pressFirst, 'echo 3');
  check(pressed, 'the third request is answered by its first button');
  const nudge = await until(() => chat.evaluate(readNudge).then((n) => (n.card ? n : null)), 15000);
  check(!!nudge && nudge.card.title === 'Want fewer approval prompts?' && /^Codex can automatically approve eligible actions while it works\./.test(nudge.card.text)
    && nudge.card.buttons.join(' | ') === 'Keep manual approvals | Approve for me⏎' && nudge.card.beforeBox && nudge.boxHidden,
  'after three approvals by hand Codex\'s suggestion of Approve for me takes the message box\'s place, its two buttons at its foot', nudge || await chat.evaluate(readNudge));
  check(!!nudge && nudge.draft === DRAFT && !nudge.inLog && nudge.focus === 'Approve for me⏎',
    'the draft stays in the hidden box, the suggestion has no row in the log, and Approve for me has the focus for Enter', nudge);
  const reply = await until(() => cards().then((r) => (/^The commands were /.test(r.reply) ? r.reply : null)), 15000);
  check(reply === 'The commands were accept, accept, accept.', 'Codex was told Allow once for each of the three', reply);
  await shot('cx-composer-nudge', { features: ['codex approval suggestion'], part: EDITOR,
    expect: 'In the place of the message box at the foot of the page, a card with round corners: a shield and the grey question "Want fewer approval prompts?", under it "Codex can automatically approve eligible actions while it works. ..." and a "Learn more." link, then under a line two buttons at the right, "Keep manual approvals" with an outline and "Approve for me ⏎" filled in Codex\'s green with the focus. The message box itself is not shown, and the log above has no copy of the suggestion.' });
  await chat.evaluate(() => { const b = [...document.querySelectorAll('#dock .cx-nudge-card button')].find((x) => /Keep manual approvals/.test(x.textContent)); if (b) b.click(); });
  const kept = await until(() => chat.evaluate(readNudge).then((n) => (!n.card && !n.boxHidden ? n : null)), 5000);
  check(!!kept && kept.draft === DRAFT && kept.focus === 'input', 'Keep manual approvals puts the message box back with its draft and the focus in it', kept || await chat.evaluate(readNudge));
  if (typeof keptManual === 'boolean') {
    const left = await ext('return api.test.keepManualApprovals(arg);', keptManual).catch((e) => ({ error: e.message }));
    check(left === keptManual, 'Keep manual approvals is restored', { found: keptManual, left });
  }
  await shot('cx-composer-nudge-kept', { features: ['codex approval suggestion'], part: EDITOR,
    expect: `The message box is back at the foot of the page holding "${DRAFT}", with the focus in it; the suggestion's card is gone. The log above ends with Codex's reply "The commands were accept, accept, accept."` });


  /* The stand-in's provider reports $2.50 of $5.00 spent for the conversation's thread, as a gateway does. */
  setSpend(2.5);
  await slash(t, chat, 'status');
  await page.keyboard.press('Enter');
  const d = await until(() => chat.evaluate(readStatus), 10000);
  check(!!d && d.rows.some((r) => r[0] === 'Session/Chat:' && r[1] === d.conversation) && !!d.conversation,
    'once the first message has gone, the Status card\'s Session/Chat row names the conversation by its id', d);
  const resetWhen = await chat.evaluate((ms) => `${new Date(ms).toLocaleDateString('en-US', { dateStyle: 'medium' })} at ${new Date(ms).toLocaleTimeString('en-US', { timeStyle: 'short' })}`,
    SPEND_RESET_SEC * 1000);
  const spendAt = d ? d.rows.findIndex((r) => r[0] === 'Monthly spend:') : -1;
  check(spendAt > 0 && d.rows[spendAt][1] === '50% left$2.50 of $5.00 used' && JSON.stringify(d.rows[spendAt + 1]) === JSON.stringify(['', `Resets ${resetWhen}`])
    && !d.rows.some((r) => r[0] === 'Rate limit:') && requests().some((r) => r.method === 'account/rateLimits/read' && r.params && r.params.threadId === d.conversation),
  'with the thread\'s provider reporting its spend, the card has Monthly spend in place of the rate limits: the share left, what was spent of the limit, and when it resets under it, as Codex\'s /status', d);
  await shot('cx-composer-status-begun', { features: ['codex status dialog', 'codex provider spend'], part: EDITOR,
    expect: `Right above the message box a card titled "Status" with "Close" at its right; under it, in a monospaced font, "Session/Chat:" with a long id like 01a20000-…, then "Monthly spend:" with a short bar half filled, "50% left" and "$2.50 of $5.00 used" in grey, and on the line under it, in grey, "Resets ${resetWhen}". There is no "Rate limit:" row. The conversation behind it is not dimmed.` });
  await page.keyboard.press('Escape');
  await until(() => chat.evaluate(statusGone), 5000);

  /* /rename, as the Claude Code panel lists it, beside Resume session for "/re"; Enter takes it lit. */
  const re = await slash(t, chat, 're');
  check(!!re && re.rows.some((r) => r.section === 'Codex' && /^\/rename Rename the current conversation$/.test(r.text)) && re.rows.some((r) => /^Resume session\b/.test(r.text)),
    'the "/" menu of a conversation that has begun lists /rename, "Rename the current conversation", under Codex, and "/re" finds it beside Resume session', re);
  await shot('cx-composer-rename', { features: ['codex slash rename'], part: EDITOR,
    expect: 'The message box holds "/re" and the menu over it lists, among others, "Resume session" and, under the section name "Codex", the row "/rename" with "Rename the current conversation" beside it.' });
  const ren = await slash(t, chat, 'ren');
  const litRen = ren ? ren.rows.find((r) => r.lit) : null;
  check(!!litRen && /^\/rename\b/.test(litRen.text), '"/ren" lights /rename', ren);
  await page.keyboard.press('Enter');
  const asked = await page.waitForSelector('.quick-input-widget input', { state: 'visible', timeout: 10000 }).then(() => true).catch(() => false);
  const prompt = asked ? await page.evaluate(() => document.querySelector('.quick-input-widget').textContent.replace(/\s+/g, ' ')) : '';
  check(asked && prompt.includes('A new title for this Codex conversation'), 'Enter takes it: VS Code asks for a new title for this Codex conversation', prompt);
  if (asked) {
    await page.fill('.quick-input-widget input', NEW_TITLE);
    await page.keyboard.press('Enter');
    const id = await chat.evaluate(() => document.body.dataset.conversation);
    const named = await until(() => requests().find((r) => r.method === 'thread/name/set' && r.params && r.params.threadId === id && r.params.name === NEW_TITLE) || null, 10000);
    check(!!named, 'the title typed names the thread in Codex', requests().filter((r) => r.method === 'thread/name/set'));
  }

  /* The effort after the model's name in the quiet ink, as the Claude Code panel draws its model button: the colour of
     a call row's name, read on a turn of one command drawn in the page once the effort's own colour is read. */
  const before = await chat.evaluate(readEffortInk);
  await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), commandView(Date.now()));
  const after = (await until(() => chat.evaluate(readEffortInk).then((r) => (r.quiet ? r : null)), 8000)) || await chat.evaluate(readEffortInk);
  const inks = { effort: before.effort, effortText: before.effortText, words: before.words, quiet: after.quiet, nameText: after.nameText };
  check(!!inks.effortText && !!inks.quiet && inks.effort === inks.quiet && inks.effort !== inks.words,
    "the model button's effort is in the page's quiet ink, the colour of a call row's name, and not in the model's colour, as the Claude Code panel draws it", inks);
  await page.mouse.move(2, 450);
  await shot('cx-composer-effort-ink', { given: true, features: ['codex effort quiet ink'], part: EDITOR,
    expect: `A Codex conversation of one turn: your "List the files.", a row of the command "ls" and the reply "One file.". The model button under the message box names the model and after it the effort "${inks.effortText || 'Medium'}" in a quieter grey than the model's name, the same grey as the name at the start of the command's row.` });
  await sleep(300);
  await chat.fill('#input', '').catch(() => {});

  /* Past 85% of the limit, Codex's warning over the message box; the page reads the spend again as it gets the focus,
     and the thread's last reading lasts a few seconds. */
  setSpend(4.3);
  const warned = await until(() => chat.evaluate(() => { window.dispatchEvent(new Event('focus')); return null; }).then(() => chat.evaluate(readSpendBanner)), 30000, 1000);
  check(!!warned && warned.title === 'You\u2019re approaching the Window gateway spending limit'
    && warned.desc === `You\u2019ve used at least 85% of your monthly limit. It resets on ${resetWhen}.` && warned.buttons.join(' | ') === 'Dismiss' && warned.icon && warned.beforeBox,
  'once the spend passes 85% of the limit, Codex\'s warning is over the message box: the usage icon, the provider\'s name, the share used, when it resets, and Dismiss', warned);
  if (warned) {
    await shot('cx-composer-spend-warning', { features: ['codex provider spend'], part: EDITOR,
      expect: `Over the message box a banner with round corners: a gauge icon at the left, the bold line "You’re approaching the Window gateway spending limit" and under it in grey "You’ve used at least 85% of your monthly limit. It resets on ${resetWhen}.", and a "Dismiss" button at the right.` });
    await chat.click('#dock .cx-spend button');
    const away = await until(() => chat.evaluate(readSpendBanner).then((b) => (b ? null : true)), 5000);
    await chat.evaluate(() => window.dispatchEvent(new Event('focus')));
    await sleep(500);
    check(!!away && !(await chat.evaluate(readSpendBanner)), 'Dismiss puts the warning away, and it does not come back for the same limit and month', await chat.evaluate(readSpendBanner));
  }
  setSpend(null);
  await leave(t, startId, chat);
}

/* For the stand-in app-server, which loads this file with the others of FAKE_CODEX_EXTRA: the window's list of Codex
   conversations is empty. The stand-in's own list has one waiting for an approval, whose notice would sit over the
   pictures; asked for a folder or for a conversation's sub-agents, the stand-in answers as it does. A thread's rate
   limits are the model provider's spend setSpend() left, while it left one. */
function handle(method, params, fake) {
  if (method === 'account/rateLimits/read' && params && params.threadId && process.env.APPROVALS_GO) {
    let given = null;
    try { given = JSON.parse(fs.readFileSync(`${process.env.APPROVALS_GO}.spend`, 'utf8')); } catch (_) { given = null; }
    if (given) { fake.reply(given); return true; }
    return false;
  }
  if (method !== 'thread/list' || (params && (params.ancestorThreadId || params.cwd))) return false;
  fake.reply({ data: [], nextCursor: null });
  return true;
}

/* The turn step, which leaves the stand-in's provider reporting no spend however it ends, so that no later step that
   loads this file into its stand-in (standIn()) is given one. */
async function turnStep(t) {
  try { return await turn(t); } finally { setSpend(null); }
}

/* Each step's tab is closed however it ends, by the id it is named by (lib/own-tabs.js). */
module.exports = { menu: ownTabsClosed(menu), page: ownTabsClosed(pageStep), turn: ownTabsClosed(turnStep), handle, readMenu, readStatus, readToasts, readToBottom, readCards, readNudge, readEffortInk, longView, standIn, openCodex, leave, requests, letAsk };
