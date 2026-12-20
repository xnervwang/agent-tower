// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a slash typed after words in the message box (media/composer.js slashToken, slashAround, slashLit,
 * slashEnter, codexDraft and slashItems; media/chat.js updateMenu and accept): Claude Code's and OpenCode's pages take
 * it as Claude Code's panel does, the menu opening with no row lit, Enter sending the words as typed and a command
 * picked going in the box after them; a Codex page takes it as Codex's composer does, without the commands that Codex
 * lists only in an empty box.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const X = require('../../media/page-extras.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
/* The page's function `name`, up to the closing brace at its own indent. */
const fnSrc = (name) => {
  const m = new RegExp(`\\n( *)function ${name}\\([^)]*\\) \\{\\n[\\s\\S]*?\\n\\1\\}\\n`).exec(PAGE);
  assert.ok(m, `function ${name} in chat.js`);
  return m[0];
};

const init = { name: 'init', description: 'Initialize a new CLAUDE.md file' };
const compact = { name: 'compact', description: 'Clear conversation history but keep a summary in context' };

test('Claude Code\'s and OpenCode\'s pages take a slash after a space anywhere in the box, the whole word up to its end, as Claude Code\'s panel does', () => {
  for (const agentName of ['Claude Code', 'OpenCode', undefined]) {
    const how = { agentName };
    assert.deepEqual(C.slashToken('Look at /ini', 12, how), { start: 8, end: 12, query: 'ini' }, `${agentName}: after words`);
    assert.deepEqual(C.slashToken('/ini', 4, how), { start: 0, end: 4, query: 'ini' }, 'at the start as before');
    assert.deepEqual(C.slashToken('Look at /init now', 11, how), { start: 8, end: 13, query: 'init' }, 'the caret inside the word takes all of it');
    assert.deepEqual(C.slashToken('Look at /init', 8, how), { start: 8, end: 13, query: 'init' }, 'the caret just before the slash too');
    assert.deepEqual(C.slashToken('first line\n/comp', 16, how), { start: 11, end: 16, query: 'comp' }, 'at the start of a line');
    assert.equal(C.slashToken('Look at/ini', 11, how), null, 'not straight after a word');
    assert.equal(C.slashToken('see /usr/bin', 12, how), null, 'a path past its first part is no command');
    assert.equal(C.slashToken('Look at /init now', 17, how), null, 'past the word');
  }
});

test('a Codex page takes a slash after a space too, as Codex\'s composer does: the letters and marks it allows, up to the caret', () => {
  const how = { agentName: 'Codex' };
  assert.deepEqual(C.slashToken('Look at /ini', 12, how), { start: 8, end: 12, query: 'ini' });
  assert.deepEqual(C.slashToken('/ini', 4, how), { start: 0, end: 4, query: 'ini' });
  assert.deepEqual(C.slashToken('Look at /init now', 11, how), { start: 8, end: 11, query: 'in' }, 'up to the caret');
  assert.deepEqual(C.slashToken('run /a/b.c_d-e', 14, how), { start: 4, end: 14, query: 'a/b.c_d-e' }, 'slashes, dots, underscores and dashes go on');
  assert.equal(C.slashToken('Look at/ini', 11, how), null, 'not straight after a word');
  assert.equal(C.slashToken('/ini,', 5, how), null, 'a comma ends it');
});

test('the box holds other words while the command is typed, by what is left without it', () => {
  const around = (text, caret) => C.slashAround(text, C.slashToken(text, caret));
  assert.equal(around('Look at /ini', 12), true, 'words before');
  assert.equal(around('/ini more', 4), true, 'words after');
  assert.equal(around('/ini', 4), false);
  assert.equal(around('  /ini ', 6), false, 'spaces alone are none');
  assert.equal(C.slashAround('Look at', null), false, 'no command, nothing to say');
});

test('with other words in the box Claude Code\'s and OpenCode\'s menus light no row until the user moves to one; Codex\'s lights its first', () => {
  const items = [{ name: 'init', description: init.description }];
  assert.equal(C.slashLit(items, 'ini', { agentName: 'Claude Code' }), true, 'a good match is lit in an empty box');
  assert.equal(C.slashLit(items, 'ini', { agentName: 'Claude Code', around: true }), false);
  assert.equal(C.slashLit(items, 'ini', { agentName: 'OpenCode', around: true }), false);
  assert.equal(C.slashLit(items, 'ini', { agentName: 'Codex', around: true }), true);
});

test('Enter with no row lit and other words in the box sends them as typed; a row the user lit is taken', () => {
  const items = [{ name: 'init' }, { name: 'export', page: true }];
  assert.deepEqual(C.slashEnter({ items, index: -1, query: 'ini', around: true }), { send: true });
  assert.deepEqual(C.slashEnter({ items, index: -1, query: 'export', around: true }), { send: true }, 'a page command typed in full does not run in place of the words');
  assert.deepEqual(C.slashEnter({ items, index: -1, query: '', around: true }), { send: true }, 'nor does a bare slash wait');
  assert.deepEqual(C.slashEnter({ items, index: 0, query: 'ini', around: true }), { pick: 0 });
  assert.deepEqual(C.slashEnter({ items, index: -1, query: 'export' }), { pick: 1 }, 'with the box holding the command alone, as before');
  assert.deepEqual(C.slashEnter({ items, index: -1, query: '' }), { stay: true });
});

test('a Codex page lists without the commands Codex keeps for an empty box while the box holds a message\'s words', () => {
  assert.equal(C.codexDraft('Look at /ini'), true);
  assert.equal(C.codexDraft('/ini'), false, 'a command alone');
  assert.equal(C.codexDraft('  /review main  '), false, 'a command and its words');
  assert.equal(C.codexDraft('/a/b'), true, 'a second slash makes it words');
  assert.equal(C.codexDraft('/ini\nmore'), true, 'so does a second line');
  assert.equal(C.codexDraft(''), false);
  const agent = [init, compact, { name: 'review', description: 'Review uncommitted changes' }, { name: 'memo', description: 'Keep a memo' }];
  const page = [{ name: 'fork', description: 'Branch this chat', page: true }, { name: 'new', description: 'Start a new chat', page: true },
    { name: 'status', description: 'Show the status', page: true }, { name: 'goal', description: 'Set a goal', page: true }];
  const names = (box) => C.slashItems(agent, page, '', { agentName: 'Codex', box }).map((c) => c.name).sort();
  const all = names('/');
  for (const n of C.CODEX_EMPTY_ONLY.filter((x) => x !== 'new')) assert.ok(all.includes(n), `${n} with the command alone`);
  const draft = names('Look at /');
  for (const n of C.CODEX_EMPTY_ONLY) assert.ok(!draft.includes(n), `no ${n} after words`);
  assert.ok(['goal', 'memo', 'status'].every((n) => draft.includes(n)), 'the others stay');
  assert.deepEqual(C.slashItems(agent, page, '', { agentName: 'Claude Code', box: 'Look at /' }).map((c) => c.name).filter((n) => n === 'init'), ['init'], 'a Claude Code page keeps them');
});

/* The page's updateMenu on a box holding `text` with the caret at its end: the menu it opens, or null. `items` are the
   commands the menu lists; on a Codex page `box` is what slashCommands gets. */
function menuFor(agent, text, items) {
  const env = { asked: [] };
  const make = new Function('AGENT', 'C', 'env', 'items', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n
    let menu = null;
    const input = { value: env.text, selectionStart: env.text.length };
    const NEW_LOOK = true, CX = null, caps = {}, api = { postMessage() {} };
    let fileTimer = 0, fileSeq = 0;
    const slashCommands = (query, box) => { env.asked.push({ query, box }); return items; };
    const closeMenu = () => { menu = null; };
    const renderMenu = () => {};
    const reviewItems = () => [];
    ${fnSrc('updateMenu')}
    updateMenu();
    return menu;`);
  env.text = text;
  return { menu: make(agent, C, env, items), asked: env.asked };
}

test('the page opens its menu for a slash after words, with no row lit on Claude Code\'s and OpenCode\'s pages, and tells slashCommands what the box holds', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    const { menu, asked } = menuFor(agent, 'Look at /ini', [init]);
    assert.ok(menu, `${agent}: the menu opens`);
    assert.deepEqual([menu.kind, menu.token, menu.index, menu.around], ['slash', { start: 8, end: 12, query: 'ini' }, -1, true]);
    assert.deepEqual(asked, [{ query: 'ini', box: 'Look at /ini' }]);
    const alone = menuFor(agent, '/ini', [init]).menu;
    assert.deepEqual([alone.index, alone.around], [0, false], 'alone in the box the good match is lit as before');
  }
  const cx = menuFor('Codex', 'Look at /ini', [{ name: 'init' }]).menu;
  assert.deepEqual([cx.token, cx.index], [{ start: 8, end: 12, query: 'ini' }, 0], 'Codex lights its first row');
  assert.equal(menuFor('Claude Code', 'Look at/ini', [init]).menu, null, 'no menu for a slash straight after a word');
});

test('Enter on the page\'s slash menu tells slashEnter whether the box holds other words', () => {
  assert.match(PAGE, /C\.slashEnter\(\{ items: menu\.items, index: menu\.index, query: menu\.token\.query, fills: CAPS\.has\('acpCommands'\), around: !!menu\.around \}\)/);
});

/* The page's accept on a box holding `box` with the slash menu open on its last slash and `item` its only row, picked
   with Tab when `tab`: { box, caret, sent, ran, goal, menu } once it is taken. */
function pickAfterWords(agent, { box, item, tab = false, caps = {}, exportRow = false }) {
  const token = C.slashToken(box, box.length, { agentName: agent });
  assert.ok(token, `a command in ${JSON.stringify(box)}`);
  const env = { log: [], sent: [], ran: 0, goal: false, caret: null };
  const input = { value: box, setSelectionRange(a) { env.caret = a; }, focus() {} };
  const run = () => { env.ran += 1; };
  const it = { ...item, ...(item.page ? { run } : {}) };
  const make = new Function('AGENT', 'C', 'X', 'env', 'input', 'theCaps', 'exportRow', 'start', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n
    let menu = start;
    let picked = [];
    let keepSlashOpen = false;
    const images = [], documents = [], selections = [];
    const CX = null, CH = null, CR = null, caps = theCaps, hostCommands = [];
    const EX = exportRow ? { opensAtOnce: (it) => it.name === 'export' } : null;
    const api = { postMessage: (m) => env.log.push(m.type) };
    const closeMenu = () => { menu = null; };
    const submit = () => { env.sent.push(input.value); input.value = ''; };
    const saveDraft = () => {}, paintSend = () => {}, renderAttachments = () => {};
    const acceptReview = () => {}, startMention = () => {}, openReviewMenu = () => {};
    const setGoalMode = (on) => { env.goal = on; };
    const effortShown = () => '', takeEffort = () => {};
    /* A stand-in for the page's putBox that sets the words and the caret directly. */
    const putBox = (next, caret) => { input.value = next; input.setSelectionRange(typeof caret === 'number' ? caret : next.length, typeof caret === 'number' ? caret : next.length); return false; };
    ${fnSrc('sendPicked')}
    let pickByTab = false;
    ${fnSrc('accept')}
    return { pick: (viaTab) => { pickByTab = viaTab; accept(0); return menu; } };`);
  const page = make(agent, C, X, env, input, caps, exportRow, { kind: 'slash', items: [it], index: 0, token, around: C.slashAround(box, token) });
  const menu = page.pick(tab);
  return { box: input.value, caret: env.caret, sent: env.sent, ran: env.ran, goal: env.goal, menu };
}

test('a program\'s command picked after words goes in the box after them, sending nothing, on Claude Code\'s and OpenCode\'s pages', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    const r = pickAfterWords(agent, { box: 'Look at /ini', item: init });
    assert.deepEqual([r.box, r.sent, r.menu], ['Look at /init ', [], null], agent);
    assert.equal(r.caret, 'Look at /init '.length, 'the caret after it');
    assert.equal(pickAfterWords(agent, { box: 'Look at /ini', item: init, tab: true }).box, 'Look at /init ', 'Tab too');
  }
});

test('a page command named with its slash picked after words goes in the box too, as the panel puts /help there; an action runs and keeps the words', () => {
  const help = pickAfterWords('Claude Code', { box: 'Look at /hel', item: { name: 'help', page: true, filterOnly: true } });
  assert.deepEqual([help.box, help.ran], ['Look at /help ', 0], '/help is not opened');
  const history = pickAfterWords('Claude Code', { box: 'Look at /hist', item: { name: 'history', page: true, action: 'resume-conversation' } });
  assert.deepEqual([history.box, history.ran, history.caret], ['Look at ', 1, 8], 'Resume session runs, the words before the slash stay');
  const exp = pickAfterWords('Claude Code', { box: 'Look at /exp', item: { name: 'export', page: true, action: 'export-conversation' }, exportRow: true });
  assert.deepEqual([exp.box, exp.ran, exp.caret], ['Look at ', 1, 8], 'Export session opens at once, the words stay');
  const alone = pickAfterWords('Claude Code', { box: '/hel', item: { name: 'help', page: true, filterOnly: true } });
  assert.deepEqual([alone.box, alone.ran], ['', 1], 'alone in the box /help opens its dialog as before');
});

test('on a Codex page a command picked after words runs and leaves the words, as Codex\'s composer does', () => {
  const goal = pickAfterWords('Codex', { box: 'Look at /goa', item: { name: 'goal', page: true }, caps: { goal: true } });
  assert.deepEqual([goal.box, goal.goal], ['Look at ', true], 'goal mode, the words kept');
  const status = pickAfterWords('Codex', { box: 'Look at /stat', item: { name: 'status', page: true, action: 'status' } });
  assert.deepEqual([status.box, status.ran], ['Look at ', 1]);
  const help = pickAfterWords('Codex', { box: 'Look at /hel', item: { name: 'help', page: true } });
  assert.deepEqual([help.box, help.ran], ['Look at ', 1], 'a Codex page runs a slash-named one too');
});
