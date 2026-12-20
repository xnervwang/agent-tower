// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply still being written is drawn a whole line at a time on every chat page (agentTower.chat.replyWholeLines, on
 * by default): the line it is writing waits for its end, or for a second, and is drawn at once when the reply stops
 * being written; a delta that leaves what is shown the same draws nothing. Off, each delta is drawn as it comes.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vmod = require('vm');
const P = require('../../media/chat.js');
const vm = require('../../src/ui/view-model');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const HOST = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const NLS = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.nls.json'), 'utf8'));
const NLS_ZH = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.nls.zh-cn.json'), 'utf8'));
const SETTINGS_DOC = fs.readFileSync(path.join(ROOT, '..', 'docs', 'settings.md'), 'utf8');

/* A clock and timers that move only when told: run(to) fires the timers due by `to` in order. */
function clock() {
  let now = 0;
  let seq = 0;
  const timers = new Map();
  const run = (to) => {
    const next = () => [...timers].sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
    for (let n = next(); n && n[1].at <= to; n = next()) {
      timers.delete(n[0]);
      now = Math.max(now, n[1].at);
      n[1].fn();
    }
    now = Math.max(now, to);
  };
  return {
    now: () => now,
    setTimeout: (fn, ms) => { timers.set(++seq, { fn, at: now + Math.max(0, ms) }); return seq; },
    clearTimeout: (id) => { timers.delete(id); },
    run,
    get pending() { return timers.size; },
  };
}

test('what a reply being written shows: its finished lines, the line it writes once it ends or has waited', () => {
  assert.equal(typeof P.replyShown, 'function');
  assert.equal(P.LINE_HOLD_MS, 1000, 'a line waits about a second');
  assert.equal(P.replyShown('Hello wor', undefined, false), '', 'the line still being written is not drawn');
  assert.equal(P.replyShown('Line one\nLine t', '', false), 'Line one', 'a newline draws the line it ends');
  assert.equal(P.replyShown('Line one\nLine t', 'Line one', true), 'Line one\nLine t', 'once it has waited, what it has is drawn');
  assert.equal(P.replyShown('Line one\nLine two goes', 'Line one\nLine t', false), 'Line one\nLine t', 'what was drawn is never taken back');
  assert.equal(P.replyShown('Line one\n\n', 'Line one', false), 'Line one', 'a blank line alone changes nothing drawn');
  assert.equal(P.replyShown('One\n\nTwo\n', 'One', false), 'One\n\nTwo');
});

test("the line being written is not drawn while it is only a table's start, list or rule marks, or a closing fence's first backticks", () => {
  assert.equal(P.replyShown('Intro\n| a | b |\n', '', false), 'Intro', "a table's first row waits for the row under it");
  assert.equal(P.replyShown('Intro\n| a | b |\n| - | - |\n', 'Intro', false), 'Intro\n| a | b |\n| - | - |', 'and is drawn with it');
  assert.equal(P.replyShown('Intro\n| a | b |\n| - | - |\n| 1 | 2', 'Intro\n| a | b |\n| - | - |', true), 'Intro\n| a | b |\n| - | - |',
    'a row being written that is only its start of a table is not drawn, even once it has waited');
  for (const tail of ['- ', '1.', '* ', '---', '  ', '|']) {
    assert.equal(P.replyShown(`Intro\n${tail}`, 'Intro', true), 'Intro', `a line of only ${JSON.stringify(tail)} waits for its words`);
  }
  assert.equal(P.replyShown('Intro\n- item', 'Intro', true), 'Intro\n- item', 'an item with words is drawn once it has waited');
  assert.equal(P.replyShown('```js\nconst a = 1;\nconst b', '', false), '```js\nconst a = 1;', "a code block's lines come one at a time, the block still open");
  assert.equal(P.replyShown('```js\nconst a = 1;\n``', '```js\nconst a = 1;', true), '```js\nconst a = 1;',
    "the first backticks of the fence that closes it are not drawn as code");
  assert.equal(P.replyShown('```js\nconst a = 1;\n```\n', '```js\nconst a = 1;', false), '```js\nconst a = 1;\n```', 'its closing fence closes it');
  assert.equal(P.replyShown('```\na\n\nb\n', '```\na', false), '```\na\n\nb', 'a blank line in a code block comes with the line after it');
});

/* A reply's key as the page keeps it, held while `live`. */
function holder(opts = {}) {
  const c = clock();
  const drawn = [];
  const due = [];
  let live = true;
  const key = { text: '', rendered: undefined };
  const draw = (k) => { const t = h.shown(k); drawn.push(`${c.now()}:${t}`); const grew = k.rendered !== t; k.rendered = t; h.drew(k, grew); };
  const h = P.lineHold({ holds: () => live && opts.on !== false, draw, due: (k) => { due.push(c.now()); draw(k); }, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout });
  /* The page's way with a delta: drawn when what it shows changed (here at once), else left. */
  const add = (s) => { key.text += s; if (h.changed(key)) draw(key); };
  return { c, h, key, drawn, due, add, draw, stop: () => { live = false; } };
}

test('a line is drawn when it ends; one still being written after a second is drawn as it is; the wait counts from its first undrawn character', () => {
  const r = holder();
  r.add('Hel');
  r.c.run(400); r.add('lo wo');
  r.c.run(800); r.add('rld');
  r.c.run(999);
  assert.deepEqual(r.drawn, [], 'nothing drawn while the line is written, and the deltas on it do not move its wait');
  r.c.run(1000);
  assert.deepEqual(r.drawn, ['1000:Hello world'], 'a second after its first character the line is drawn as it is');
  r.c.run(1200); r.add(' and more');
  r.c.run(2199);
  assert.equal(r.drawn.length, 1, 'what comes after on the same line waits again, from when it came');
  r.c.run(2200);
  assert.deepEqual(r.drawn.slice(1), ['2200:Hello world and more']);
  r.c.run(2300); r.add('.\nNext li');
  assert.deepEqual(r.drawn.slice(2), ['2300:Hello world and more.'], 'its end draws it at once, without the next line');
  r.c.run(3299);
  assert.equal(r.drawn.length, 3);
  r.c.run(3300);
  assert.deepEqual(r.drawn.slice(3), ['3300:Hello world and more.\nNext li'], 'the next line waits from the drawing that left it out');
});

test('a delta that leaves what is shown the same draws nothing', () => {
  const r = holder();
  r.add('One line\nTwo');
  assert.deepEqual(r.drawn, ['0:One line']);
  let asked = 0;
  for (const s of [' and', ' a', ' bit', ' more']) { r.key.text += s; if (r.h.changed(r.key)) asked++; }
  assert.equal(asked, 0, 'deltas on the held line ask for no drawing');
  r.key.text += '\n';
  assert.equal(r.h.changed(r.key), true, 'the newline does');
});

test('the line held back is drawn at once when the reply stops being written: it ends, a call or another row comes after it, or the turn stops', () => {
  const r = holder();
  r.add('Done.\nLet me look at the fi');
  r.c.run(100);
  r.stop();
  r.h.release();
  assert.deepEqual(r.drawn, ['0:Done.', '100:Done.\nLet me look at the fi'], 'drawn whole, without waiting out its second');
  assert.equal(r.h.waiting, 0);
  r.c.run(5000);
  assert.equal(r.drawn.length, 2, 'and its wait is gone');
  const t = holder();
  t.add('Intro\n| a | b |\n');
  t.stop();
  t.h.release();
  assert.deepEqual(t.drawn, ['0:Intro', '0:Intro\n| a | b |\n'], "a table's first row it held is drawn too");
});

test('with the setting off each delta is drawn as it comes, as before', () => {
  const r = holder({ on: false });
  for (const s of ['Hel', 'lo', ' wor', 'ld\n', 'Ne']) r.add(s);
  assert.deepEqual(r.drawn, ['0:Hel', '0:Hello', '0:Hello wor', '0:Hello world\n', '0:Hello world\nNe']);
  assert.equal(r.c.pending, 0, 'and nothing waits');
});

/* The page's part that paces and holds a streaming reply, run on its own on the page of `agent`, with stand-ins for
   the rest of the page: drawEntry draws the row's text, as the page's does. */
function pagePart(agent) {
  const cut = (from, to) => {
    const a = PAGE.indexOf(from), b = PAGE.indexOf(to, a);
    assert.ok(a >= 0 && b > a, `chat.js has the part from ${JSON.stringify(from)}`);
    return PAGE.slice(a, b);
  };
  const part = cut('  /* A streaming reply is drawn at the pace P.pacer sets', '  /* ---------- earlier messages ---------- */');
  const c = clock();
  const ctx = {
    P, AGENT: agent, head: { status: 'running' }, ordered: [], composerSet: { wholeLines: true }, stick: false, resetting: false, makingRows: false,
    performance: { now: c.now }, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout, drawn: [],
    plainOpen: new Set(), unlinked: new Set(), toRender: new Set(), staged: { contains: () => false }, marked: 0,
  };
  ctx.streaming = (e) => !!ctx.head && ctx.head.status !== 'idle' && ctx.ordered[ctx.ordered.length - 1] === e;
  ctx.scrollEnd = () => {};
  ctx.markLines = () => { ctx.marked++; };
  ctx.scheduleRender = (e) => { ctx.drawEntry(e); };
  ctx.drawEntry = (e) => { ctx.drawn.push(`${c.now()}:${e.text}`); e.rendered = e.text; };
  vmod.runInNewContext(`${part}\nthis.heldLines = heldLines; this.pace = pace; this.textGrew = textGrew; this.turnEnded = turnEnded;`, ctx);
  return { ctx, c };
}

test('every chat page holds the line, draws it when it ends or has waited, and at once when a row comes after the reply or the turn ends', () => {
  for (const [agent, engine] of [['Claude Code', 'claude'], ['Codex', 'codex'], ['OpenCode', 'opencode']]) {
    const { ctx, c } = pagePart(agent);
    let s = vm.reduceAll([{ type: 'ui.agent', engine }], vm.initialState(), 1000);
    const entry = { el: { hidden: false } };
    ctx.ordered.push(entry);
    const delta = (text) => {
      s = vm.reduce(s, { type: 'text', delta: text }, 1000);
      const item = vm.toView(s).items.filter((it) => it.kind === 'text').pop();
      entry.item = item;
      if (item.text !== entry.full) { entry.full = item.text; ctx.textGrew(entry); }
    };
    delta('Here is th');
    assert.deepEqual(ctx.drawn, [], `${agent}: the line being written is not drawn`);
    assert.equal(entry.el.hidden, true, `${agent}: nor is its empty row shown`);
    c.run(30); delta('e plan.\nFirst, re');
    c.run(60);
    assert.deepEqual(ctx.drawn, ['30:Here is the plan.'], `${agent}: drawn once its line ends`);
    assert.equal(entry.el.hidden, false, `${agent}: and its row shows`);
    c.run(1029);
    assert.equal(ctx.drawn.length, 1, `${agent}: the next line waits`);
    c.run(1031);
    assert.deepEqual(ctx.drawn.slice(1), ['1030:Here is the plan.\nFirst, re'], `${agent}: a second after the drawing that left it out`);
    c.run(1100); delta('ad the file');
    const call = { el: { hidden: false }, item: { kind: 'tool' } };
    ctx.ordered.push(call);
    ctx.heldLines.release();
    assert.deepEqual(ctx.drawn.slice(2), ['1100:Here is the plan.\nFirst, read the file'], `${agent}: a call after it draws its line at once`);
    ctx.ordered.pop();
    delta('.\nThen');
    ctx.head = { status: 'idle' };
    ctx.turnEnded();
    assert.equal(ctx.drawn[ctx.drawn.length - 1], '1100:Here is the plan.\nFirst, read the file.\nThen', `${agent}: the turn's end draws it at once`);
    c.run(9000);
    assert.equal(ctx.heldLines.waiting, 0, `${agent}: nothing waits after`);
  }
});

test('every page reads the one setting; switched off mid-reply, the held half line is drawn at once and each next delta as it comes, and back on, the next delta waits for its line', () => {
  for (const agent of ['Claude Code', 'Codex', 'OpenCode']) {
    const { ctx, c } = pagePart(agent);
    const entry = { el: { hidden: false }, item: { kind: 'text' }, full: '' };
    ctx.ordered.push(entry);
    const delta = (s) => { entry.full += s; ctx.textGrew(entry); c.run(c.now()); };
    delta('One\nTw');
    assert.deepEqual(ctx.drawn, ['0:One'], agent);
    ctx.composerSet = { wholeLines: false };
    ctx.heldLines.release();
    assert.deepEqual(ctx.drawn, ['0:One', '0:One\nTw'], `${agent}: the half line it held is drawn when the setting goes off`);
    c.run(20); delta('o');
    c.run(40); delta(' and');
    assert.deepEqual(ctx.drawn.slice(2), ['20:One\nTwo', '40:One\nTwo and'], `${agent}: then each delta is drawn as it comes`);
    ctx.composerSet = { wholeLines: true };
    c.run(60); delta(' three');
    c.run(80);
    assert.equal(ctx.drawn.length, 4, `${agent}: back on, the next delta waits for its line`);
    delta('\n');
    c.run(100);
    assert.deepEqual(ctx.drawn.slice(4), ['80:One\nTwo and three'], agent);
  }
  assert.doesNotMatch(PAGE.slice(PAGE.indexOf('  /* A streaming reply is drawn at the pace P.pacer sets'), PAGE.indexOf('  /* ---------- earlier messages ---------- */')), /AGENT/,
    'the part that holds lines is the same on every page');
  assert.match(PAGE, /let composerSet = \{[^}\n]*wholeLines: true[^}\n]*\};/, 'whole lines until the extension says otherwise');
  assert.match(PAGE, /wholeLines: m\.wholeLines !== false/, "the page takes the setting from the extension's message box settings");
  assert.match(PAGE, /if \(wasWhole && !composerSet\.wholeLines\) heldLines\.release\(\);/, 'switched off, it draws what it held at once');
  assert.match(PAGE, /\n\s*markLines\(\);\n\s*\/\*[^\n]*\*\/\n\s*heldLines\.release\(\);\n\s*\} else if \(m\.type === 'adopt'\)/, 'an update that brings a row after the reply draws its line');
  assert.match(PAGE, /pace\.clear\(\);\n\s*heldLines\.clear\(\);/, 'a reset drops the waits');
  assert.match(PAGE, /function drawEntry\(e\) \{\n\s*const open = streaming\(e\) && P\.openFence\(e\.text\);/, 'every drawing of a reply draws what its row is to show');
  assert.match(PAGE, /if \(item\.text !== entry\.full\) \{\n\s*entry\.full = item\.text;\n\s*textGrew\(entry\);\n\s*\}/, "a reply's and a thought's deltas go the one way");
});

test('agentTower.chat.replyWholeLines: on by default, described in English and Chinese, listed in the settings, sent to the pages, a change reaching them', () => {
  const props = Object.assign({}, ...[].concat(PKG.contributes.configuration).map((c) => c.properties || {}));
  const p = props['agentTower.chat.replyWholeLines'];
  assert.ok(p, 'the setting is contributed');
  assert.deepEqual([p.type, p.default, p.description], ['boolean', true, '%agentTower.chat.replyWholeLines.description%']);
  for (const nls of [NLS, NLS_ZH]) assert.ok(String(nls['agentTower.chat.replyWholeLines.description'] || '').length > 40);
  assert.match(NLS['agentTower.chat.replyWholeLines.description'], /When off/);
  assert.match(NLS_ZH['agentTower.chat.replyWholeLines.description'], /关闭/);
  assert.match(SETTINGS_DOC, /\| `agentTower\.chat\.replyWholeLines` \| `true` \| User \| \[Chat pages\]\(chat\.md#settings\) \|/);
  assert.match(HOST, /wholeLines: cfg\(\)\.get\('replyWholeLines'\) !== false/);
  assert.match(HOST, /'hideOnboarding', 'replyWholeLines', 'codex\.followUpQueueMode'\]\.some/, 'a change reaches the open pages');
  for (const [composer, want] of [[() => ({}), true], [() => ({ wholeLines: false }), false]]) {
    const panel = createFakePanel();
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }),
      listModels: async () => [], respond() {}, composer });
    try {
      chat.postComposer();
      assert.equal(panel.posted.filter((m) => m.type === 'composer').pop().wholeLines, want);
    } finally { chat.dispose(); }
  }
});

/* A long reply streamed as Claude Code streams one: 400 lines of 70 to 90 characters, a delta of 3 to 12 characters every
   15 ms; a drawing costs a millisecond for each 2000 characters it draws. */
function longReply(on) {
  const c = clock();
  const ctx = { draws: 0, chars: 0 };
  const key = { text: '', rendered: undefined };
  let live = true;
  let h = null;
  const pace = P.pacer({
    draw: (k) => { const t = h.shown(k); if (k.rendered === t) return; ctx.draws++; ctx.chars += t.length; c.run(c.now() + t.length / 2000); const grew = k.rendered !== t; k.rendered = t; h.drew(k, grew); },
    now: c.now, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout,
  });
  h = P.lineHold({ holds: () => live && on, draw: (k) => { pace.schedule(k); pace.flush(); }, due: (k) => pace.schedule(k), setTimeout: c.setTimeout, clearTimeout: c.clearTimeout });
  let seed = 7;
  const rand = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  let text = '';
  for (let i = 0; i < 400; i++) text += `${'word '.repeat(14 + rand(4)).trim()} ${i}\n`;
  let at = 0;
  for (let i = 0; i < text.length;) {
    const n = 3 + rand(10);
    key.text += text.slice(i, i + n);
    i += n;
    if (h.changed(key)) pace.schedule(key);
    at += 15;
    c.run(at);
  }
  live = false;
  h.release();
  pace.flush();
  return { ...ctx, text: key.text, rendered: key.rendered };
}

test('a long reply is drawn far fewer times, and with fewer characters, a line at a time than a delta at a time', () => {
  const before = longReply(false);
  const after = longReply(true);
  assert.equal(after.rendered, after.text, 'all of it is drawn in the end');
  assert.equal(before.rendered, before.text);
  assert.ok(after.draws * 2 < before.draws, `drawings: ${after.draws} a line at a time, ${before.draws} a delta at a time`);
  assert.ok(after.chars * 2 < before.chars, `characters drawn: ${after.chars} a line at a time, ${before.chars} a delta at a time`);
  assert.ok(after.draws <= 402, `at most a drawing for each line, and the end: ${after.draws}`);
});
