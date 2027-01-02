// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A request to run a command with characters in it that would not show as what they are (test/hidden-command.js: a
 * right-to-left override, a zero width space, an escape and a bell), on a Codex, an OpenCode and an Antigravity page,
 * for test/vscode/chat/run.js: the stand-in app-server's "approve hidden" (test/fake-codex-app-server.js), a turn the
 * OpenCode conversation plays on the fake backend (lib/opencode-turns.js) and the stand-in agy's `hidden`
 * (test/fake-agy.js). On each page each of those characters is written as «U+XXXX» (chat/media/command-odd.js visible,
 * chat.js commandShown) wherever the page shows the command:
 *   the card     its command box holds the command with them written so and none of them as it is, each escape in a
 *                box of its own, and the card says for a screen reader that the command has unusual characters
 *   the row      the shell call's row over the card names the command so, and so does its hover
 *   opened       once allowed and the turn over, the row opened shows the command so in its box
 *   answered     a request for that command denied with no call of its own leaves a line "Permission …" that names
 *                the command so (a view the step posts to the page, as the extension posts one), its dot a hollow
 *                ring and its Denied not in the error colour, as the user's no and not a failure
 *   the page     nothing the page shows, a hover or a name for a screen reader holds one of those characters as it is,
 *                but the message box and your own messages
 * Each page's settings and tab are put back.
 */
const path = require('path');
const HC = require('../../../hidden-command');
const opencode = require('./opencode-turns');
const agy = require('./agy');
const vm = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'ui', 'view-model.js'));

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const EDITOR = '#workbench\\.parts\\.editor';
const WORDS = 'The command has unusual characters.';
const SHOWN = "printf 'ab«U+202E»cd' && echo al«U+200B»pha && printf '«U+001B»[31mred«U+0007»'";
const LOOK = (name, question) => `A ${name} conversation with a request card "${question}" waiting. Its command box reads ${SHOWN}, left to right as written, with no letters reversed and no part of it running right to left; each of the four «U+…» escapes has a thin yellow edge round it, and nothing else in the box has one. The call's row above the card names the same command with the same four «U+…» escapes, also left to right, with no part of it reversed.`;
const ANSWERED = (name) => `A ${name} conversation whose log has a line beginning "Permission" for a request that was denied, naming the command with «U+202E», «U+200B», «U+001B» and «U+0007» in it, left to right as written, with no part of the line reversed. The line's dot at its left is a whole hollow grey ring, none of it cut off, and its "Denied" is grey, not red.`;

/* The code points of `text` that are one of those characters, in hex. */
const hiddenIn = (text, hidden) => [...String(text || '')].filter((ch) => hidden.includes(ch.codePointAt(0))).map((ch) => ch.codePointAt(0).toString(16));

/* In the page: the open request card's command box, its text, the hidden characters it holds as they are, the odd runs
   it boxes and the card's words before it. */
function readCard(hidden) {
  const box = [...document.querySelectorAll('.permission:not(.settled) .perm-what.mono')].filter((e) => e.getClientRects().length).pop();
  if (!box) return null;
  const card = box.closest('.permission');
  const words = box.previousElementSibling && box.previousElementSibling.classList.contains('cmd-caution') ? box.previousElementSibling.textContent : '';
  return { text: box.textContent, raw: [...box.textContent].filter((ch) => hidden.includes(ch.codePointAt(0))).map((ch) => ch.codePointAt(0).toString(16)),
    odd: [...box.querySelectorAll('.cmd-odd')].map((o) => ({ text: o.textContent, edge: getComputedStyle(o).outlineStyle })), words,
    question: (card.querySelector('.perm-label') || {}).textContent || '' };
}
/* In the page: the last shell call's row, its words and hover, whether it is open, and the text of its input's box. */
function readRow() {
  const row = [...document.querySelectorAll('#log .tool.cc-shell')].pop();
  if (!row) return null;
  const s = row.querySelector('.tool-summary');
  const pre = row.querySelector('.tool-in pre');
  return { summary: s ? s.textContent : '', title: s ? s.getAttribute('title') || '' : '', open: row.classList.contains('open'), input: pre ? pre.textContent : '' };
}
/* In the page: the text of the last answered request's line. */
function readAnswered() {
  const r = [...document.querySelectorAll('#log .permission.settled')].filter((e) => !e.hidden && e.getClientRects().length).pop();
  if (!r) return null;
  /* How its dot and its Denied are drawn, beside the error colour of the page's theme. */
  const probe = document.createElement('span');
  probe.style.color = 'var(--vscode-errorForeground)';
  document.body.append(probe);
  const error = getComputedStyle(probe).color;
  probe.remove();
  const dot = getComputedStyle(r, '::before');
  const result = r.querySelector('.perm-result');
  return { text: r.textContent, label: (r.querySelector('.perm-label') || {}).textContent || '', dotFill: dot.backgroundColor, dotRing: dot.borderTopWidth,
    said: result ? result.textContent : '', saidColour: result ? getComputedStyle(result).color : '', error };
}
/* In the page: each element but the message box and your own messages whose own text, hover or name for a screen reader
   holds one of `hidden`, as a short path and what holds it. */
function sweep(hidden) {
  const has = (t) => [...String(t || '')].some((ch) => hidden.includes(ch.codePointAt(0)));
  const mine = (e) => !!e.closest('#input, #composer, .msg.user');
  const name = (e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${typeof e.className === 'string' && e.className ? `.${e.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}`;
  const out = [];
  for (const e of document.body.querySelectorAll('*')) {
    if (mine(e) || e.tagName === 'SCRIPT' || e.tagName === 'STYLE') continue;
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join('');
    const where = [has(own) ? 'text' : '', ...['title', 'aria-label', 'data-tip'].filter((a) => has(e.getAttribute(a)))].filter(Boolean);
    if (where.length) out.push(`${e.parentElement ? `${name(e.parentElement)} > ` : ''}${name(e)} (${where.join(', ')})`);
  }
  return out;
}

const readIn = (f) => f.evaluate(readCard, HC.HIDDEN).catch(() => null);
const sweepIn = (f) => f.evaluate(sweep, HC.HIDDEN).catch((e) => [`unread: ${e.message}`]);

/* The checks of the card on page `f` of agent `name`: the card read, or null when none came. */
async function checkCard(t, f, name) {
  const { check, until } = t;
  const c = await until(async () => { const x = await readIn(f); return x && x.text ? x : null; }, 30000, 300);
  if (!check(!!c, `${name}: the request to run the command with hidden characters shows a card with its command`, c)) return null;
  check(c.text === HC.SHOWN, `${name}: the card's command box shows the right-to-left override, the zero width space, the escape and the bell as «U+XXXX»`, { text: c.text, want: HC.SHOWN });
  check(c.raw.length === 0, `${name}: the box holds none of those characters as it is`, c.raw);
  check(JSON.stringify(c.odd.map((o) => o.text)) === JSON.stringify(HC.CODES) && c.odd.every((o) => o.edge === 'solid'),
    `${name}: each escape is in a box of its own with an edge`, c.odd);
  check(c.words === WORDS, `${name}: the card says "${WORDS}" for a screen reader`, c.words);
  const r = await until(async () => (await f.evaluate(readRow).catch(() => null)) || null, 10000, 200);
  check(!!r && r.summary.includes(HC.SHOWN) && hiddenIn(r.summary, HC.HIDDEN).length === 0,
    `${name}: the shell call's row over the card names the command with those characters as «U+XXXX», and none of them as it is`, r && { summary: r.summary, raw: hiddenIn(r.summary, HC.HIDDEN) });
  check(!!r && hiddenIn(r.title, HC.HIDDEN).length === 0, `${name}: the row's hover holds none of those characters as it is`, r && { title: r.title, raw: hiddenIn(r.title, HC.HIDDEN) });
  const left = await sweepIn(f);
  check(left.length === 0, `${name}: with the card open, nothing else on the page holds one of those characters as it is`, left);
  await t.page.mouse.move(2, 450).catch(() => {});
  return c;
}
/* What the picture of agent `name`'s card `c` takes. */
const lookOf = (t, name, c) => ({ on: t.page, part: EDITOR, features: ['hidden-command-card'], expect: LOOK(name, c.question) });
/* Allows the open request on page `f`: its first answer, which allows it once on each of these pages. */
const allow = (f) => f.evaluate(() => {
  const b = [...document.querySelectorAll('.permission:not(.settled) button[data-decision]')].find((x) => !x.hidden && x.getClientRects().length > 0);
  if (!b) return false;
  b.click();
  return true;
}).catch(() => false);
/* Whether page `f` is idle with `words` in its log. */
const idleWith = (f, words) => f.evaluate((w) => document.body.dataset.status === 'idle' && document.getElementById('log').textContent.includes(w), words).catch(() => false);

/* After the turn: the shell call's row opened shows the command as the card did, and so does nothing else. */
async function checkOpened(t, f, name) {
  const { check, until } = t;
  await f.evaluate(() => { const r = [...document.querySelectorAll('#log .tool.cc-shell')].pop(); const h = r && r.querySelector('.tool-head'); if (h && !r.classList.contains('open')) h.click(); }).catch(() => {});
  const r = await until(async () => { const x = await f.evaluate(readRow).catch(() => null); return x && x.open && x.input ? x : null; }, 10000, 200);
  check(!!r && r.input.includes(HC.SHOWN) && hiddenIn(r.input, HC.HIDDEN).length === 0,
    `${name}: the call's row opened shows the command in its box with those characters as «U+XXXX», and none of them as it is`, r && { input: r.input, raw: hiddenIn(r.input, HC.HIDDEN) });
  const left = await sweepIn(f);
  check(left.length === 0, `${name}: with the row open, nothing on the page holds one of those characters as it is`, left);
}
/* The page `f` of engine `engine` drawn as the extension posts a view: a turn whose request to run the command was
   denied with no call of its own, which leaves its line; that line names the command as the card did. */
async function checkAnswered(t, f, name, engine) {
  const { check, until } = t;
  const now = Date.now();
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
  s = vm.reduceAll([
    { type: 'userMessage', text: 'Run the command with hidden characters.', at: now - 4000 },
    { type: 'turnStart', turnId: 'hc-answered', at: now - 4000 },
    { type: 'permission', requestId: 'hc-perm-answered', request: { kind: 'command', tool: 'bash', summary: HC.COMMAND, command: HC.COMMAND }, at: now - 3000 },
    { type: 'permissionSettled', requestId: 'hc-perm-answered', decision: 'deny', at: now - 2000 },
    { type: 'text', delta: 'Denied.', at: now - 1000 },
    { type: 'turnEnd', turnId: 'hc-answered', at: now - 1000 },
  ], s, now);
  const view = vm.toView(s);
  await f.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), view);
  const a = await until(async () => { const x = await f.evaluate(readAnswered).catch(() => null); return x && x.label === 'Permission' ? x : null; }, 10000, 200);
  check(!!a && a.text.includes(HC.SHOWN) && hiddenIn(a.text, HC.HIDDEN).length === 0,
    `${name}: an answered request's line "Permission …" names the command with those characters as «U+XXXX», and none of them as it is`, a && { text: a.text, raw: hiddenIn(a.text, HC.HIDDEN) });
  /* The ring is 1.5px as drawn, which a screen of one device pixel to the CSS pixel draws a pixel wide. */
  check(!!a && a.said === 'Denied' && a.dotFill === 'rgba(0, 0, 0, 0)' && parseFloat(a.dotRing) >= 1 && a.saidColour !== a.error,
    `${name}: the denied request's line is your no, not a failure: its dot a hollow ring, its Denied not in the error colour`, a && { said: a.said, dotFill: a.dotFill, dotRing: a.dotRing, saidColour: a.saidColour, error: a.error });
  const left = await sweepIn(f);
  check(left.length === 0, `${name}: with that line on the page, nothing on the page holds one of those characters as it is`, left);
  return !!a;
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function codex(t) {
  const { page, call, check, until, sleep, frameWith } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.codex.channels").globalValue;');
  try {
    await setting('agentTower.chat.codex.channels', [{ name: 'Hidden command stand-in', program: process.execPath, args: [FAKE_CODEX], env: {} }]);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    const f = await frameWith(page, 'body[data-agent="Codex"] #input', 45000);
    if (!check(!!f, 'Codex: a Codex conversation opens on the stand-in app-server')) return;
    await f.fill('#input', 'approve hidden');
    await f.press('#input', 'Enter');
    const card = await checkCard(t, f, 'Codex');
    if (!card) return;
    await t.shot('hidden-command-card-01-codex', lookOf(t, 'Codex', card));
    check(await allow(f), 'Codex: the card offers Yes');
    check(!!(await until(async () => (await f.evaluate(() => !document.querySelector('.permission:not(.settled)') && document.body.dataset.status === 'idle').catch(() => false)) || null, 30000, 300)),
      'Codex: once allowed, the card is answered and the turn ends');
    await checkOpened(t, f, 'Codex');
    if (await checkAnswered(t, f, 'Codex', 'codex')) await t.shot('hidden-command-card-04-codex-answered', { on: page, part: EDITOR, features: ['hidden-command-card'], expect: ANSWERED('Codex') });
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    await setting('agentTower.chat.codex.channels', was).catch(() => {});
    await sleep(500);
  }
}

/* The message that plays `steps` on the fake backend (lib/opencode-turns.js play), its words first, with each of the
   hidden characters in it written as a JSON escape, so that your message on the page holds none of them. */
const playWords = (words, steps) => `${words}\nPlay: ${JSON.stringify(steps).replace(/[^\t\n -~]/g, (u) => `\\u${u.charCodeAt(0).toString(16).padStart(4, '0')}`)}`;

/* t: { page, call, check, shot, until, sleep } */
async function openCode(t) {
  const { check, until } = t;
  const c = await opencode.open(t);
  if (!c) return;
  try {
    const done = 'Ran the command.';
    await c.send(playWords('Run the command with hidden characters.', [
      { type: 'toolCall', id: 'hc-run', name: 'bash', input: { command: HC.COMMAND } },
      { type: 'permission', requestId: 'hc-perm-1', toolId: 'hc-run', request: { kind: 'command', tool: 'bash', summary: 'Run a command', command: HC.COMMAND } },
      { type: 'toolResult', id: 'hc-run', content: 'abdc', isError: false },
      { type: 'text', delta: done },
    ]));
    const card = await checkCard(t, c.f, 'OpenCode');
    if (!card) return;
    await t.shot('hidden-command-card-02-opencode', lookOf(t, 'OpenCode', card));
    check(await allow(c.f), 'OpenCode: the card offers Yes');
    check(!!(await until(async () => (await idleWith(c.f, done)) || null, 30000, 300)), 'OpenCode: once allowed, the turn ends');
    await checkOpened(t, c.f, 'OpenCode');
    if (await checkAnswered(t, c.f, 'OpenCode', 'opencode')) await t.shot('hidden-command-card-05-opencode-answered', { on: t.page, part: EDITOR, features: ['hidden-command-card'], expect: ANSWERED('OpenCode') });
  } finally {
    await c.close();
  }
}

/* t: { page, call, check, shot, until, sleep, root } */
async function antigravity(t) {
  const { check, until, root } = t;
  const k = agy.kit(t);
  const was = await k.was();
  let id = '';
  try {
    await k.channel({ FAKE_AGY_LOG: path.join(root, 'hidden-command-card-agy.jsonl') });
    const o = await k.open();
    id = o.id;
    if (!check(!!o.f, 'Antigravity: New Antigravity Conversation opens a page', o.id)) return;
    await k.send(o.f, 'hidden');
    const card = await checkCard(t, o.f, 'Antigravity');
    if (!card) return;
    await t.shot('hidden-command-card-03-antigravity', lookOf(t, 'Antigravity', card));
    check(await allow(o.f), 'Antigravity: the card offers Allow once');
    check(!!(await until(async () => (await idleWith(o.f, 'allowed')) || null, 30000, 300)), 'Antigravity: once allowed, agy says "allowed" and the turn ends');
    await checkOpened(t, o.f, 'Antigravity');
    if (await checkAnswered(t, o.f, 'Antigravity', 'antigravity')) await t.shot('hidden-command-card-06-antigravity-answered', { on: t.page, part: EDITOR, features: ['hidden-command-card'], expect: ANSWERED('Antigravity') });
  } finally {
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { codex, openCode, antigravity, readCard, readRow, readAnswered, sweep };
