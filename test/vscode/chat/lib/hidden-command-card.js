// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A request to run a command with characters in it that would not show as what they are (test/hidden-command.js: a
 * right-to-left override, a zero width space, an escape and a bell), on a Codex, an OpenCode and an Antigravity page,
 * for test/vscode/chat/run.js: the stand-in app-server's "approve hidden" (test/fake-codex-app-server.js), a turn the
 * OpenCode conversation plays on the fake backend (lib/opencode-turns.js) and the stand-in agy's `hidden`
 * (test/fake-agy.js). On each page the card's command box shows each of those characters as «U+XXXX», as a Claude Code
 * page's card does (chat/media/command-odd.js visible): the box's text is the command with them written so, holds none
 * of them as it is, and has each escape in a box of its own, the card saying for a screen reader that the command has
 * unusual characters. Allowing it ends the turn. Each page's settings and tab are put back.
 */
const path = require('path');
const HC = require('../../../hidden-command');
const opencode = require('./opencode-turns');
const agy = require('./agy');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const EDITOR = '#workbench\\.parts\\.editor';
const WORDS = 'The command has unusual characters.';
const LOOK = (name, question) => `A ${name} conversation with a request card "${question}" waiting. Its command box reads printf 'ab«U+202E»cd' && echo al«U+200B»pha && printf '«U+001B»[31mred«U+0007»', left to right as written, with no letters reversed and no part of it running right to left; each of the four «U+…» escapes has a thin yellow edge round it, and nothing else in the box has one.`;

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
const readIn = (f) => f.evaluate(readCard, HC.HIDDEN).catch(() => null);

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
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    await setting('agentTower.chat.codex.channels', was).catch(() => {});
    await sleep(500);
  }
}

/* t: { page, call, check, shot, until, sleep } */
async function openCode(t) {
  const { check, until } = t;
  const c = await opencode.open(t);
  if (!c) return;
  try {
    const done = 'Ran the command.';
    await c.play([
      { type: 'toolCall', id: 'hc-run', name: 'bash', input: { command: HC.COMMAND } },
      { type: 'permission', requestId: 'hc-perm-1', toolId: 'hc-run', request: { kind: 'command', tool: 'bash', summary: 'Run a command', command: HC.COMMAND } },
      { type: 'toolResult', id: 'hc-run', content: 'abdc', isError: false },
    ], done, 'Run the command with hidden characters.');
    const card = await checkCard(t, c.f, 'OpenCode');
    if (!card) return;
    await t.shot('hidden-command-card-02-opencode', lookOf(t, 'OpenCode', card));
    check(await allow(c.f), 'OpenCode: the card offers Yes');
    check(!!(await until(async () => (await idleWith(c.f, done)) || null, 30000, 300)), 'OpenCode: once allowed, the turn ends');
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
  } finally {
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { codex, openCode, antigravity, readCard };
