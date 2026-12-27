// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a reply still being written is drawn on every chat page (agentTower.chat.replyStreaming). `paragraphs`, the
 * default, is the Claude Code panel's new look: the first paragraph is drawn as it comes, each after it once the blank
 * line after it comes, a list's items a few at a time, a long first paragraph four times a second, and nothing is drawn
 * by time. `lines` holds the line being written until its end or for a second. `asItArrives` draws each delta as it
 * comes. What is held is drawn at once when the reply stops being written; a delta that leaves what is shown the same
 * draws nothing.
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
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const PAGE = chatText.script();
const HOST = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
const NLS = JSON.parse(fs.readFileSync(path.join(REPO, 'package.nls.json'), 'utf8'));
const NLS_ZH = JSON.parse(fs.readFileSync(path.join(REPO, 'package.nls.zh-cn.json'), 'utf8'));
const SETTINGS_DOC = fs.readFileSync(path.join(REPO, 'docs', 'settings.md'), 'utf8');
const CHAT_DOC = fs.readFileSync(path.join(REPO, 'docs', 'chat.md'), 'utf8');
const KEY = 'agentTower.chat.replyStreaming';
const MODES = ['paragraphs', 'lines', 'asItArrives'];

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

const para = (t) => P.paragraphShown(t, {});

test('by paragraphs a reply shows its first paragraph as it comes, then up to its last blank line, as the Claude Code panel', () => {
  assert.equal(typeof P.paragraphShown, 'function');
  assert.equal(para('Hello wor'), 'Hello wor', 'the first paragraph is drawn as it comes');
  assert.equal(para('One\n\nTwo is bei'), 'One', 'the next waits for the blank line after it');
  assert.equal(para('One\n\nTwo is done.\nAnd a second line'), 'One', 'its ended lines wait with it');
  assert.equal(para('One\n\nTwo is done.\n\nThr'), 'One\n\nTwo is done.', 'and come with that blank line');
  assert.equal(para('One\n\n\n\nTw'), 'One', 'the blank lines wait with the paragraph after them');
});

test('by paragraphs the first paragraph shows as it will look: an open ** or code span closed, a link being written as its words', () => {
  assert.equal(para('Some **bold'), 'Some **bold**', 'an open ** is closed');
  assert.equal(para('Some **bold** and *it'), 'Some **bold** and *it', 'a lone * is left as it is');
  assert.equal(para('Call `foo'), 'Call `foo`', 'an open code span is closed');
  assert.equal(para('See [the docs](https://exa'), 'See the docs', 'a link being written shows its words');
  assert.equal(para('Intro\n| a | b |'), 'Intro\n', "a table's first row waits for the row under it");
  assert.equal(para('```js\nconst a = 1;\n``'), '```js\nconst a = 1;\n', "the first backticks of the fence that closes a code block are not drawn as code");
});

test("by paragraphs a list's items come once a new item starts, at least 240 characters at a time, worked out once a line", () => {
  const item = (i) => `- item ${i} ${'word '.repeat(20)}`;
  const items = [0, 1, 2, 3, 4, 5].map(item).join('\n');
  assert.equal(para(`Intro\n\n${items}\n- next`), `Intro\n\n${items}\n`, 'the items before the one arriving');
  assert.equal(para(`Intro\n\n${item(0)}\n- next`), 'Intro', 'an item short of 240 characters waits for more');
  const memo = {};
  P.upToArrivingItem(`Intro\n\n${items}\n- next`, memo);
  const read = memo.read;
  P.upToArrivingItem(`Intro\n\n${items}\n- next one`, memo);
  assert.equal(memo.read, read, 'the same line is not worked out again');
});

test("by lines the line being written waits; it is not drawn while it is only a table's start, list or rule marks, or a closing fence's first backticks", () => {
  assert.equal(typeof P.replyShown, 'function');
  assert.equal(P.LINE_HOLD_MS, 1000, 'a line waits about a second');
  assert.equal(P.replyShown('Hello wor', undefined, false), '', 'the line still being written is not drawn');
  assert.equal(P.replyShown('Line one\nLine t', '', false), 'Line one', 'a newline draws the line it ends');
  assert.equal(P.replyShown('Line one\nLine t', 'Line one', true), 'Line one\nLine t', 'once it has waited, what it has is drawn');
  assert.equal(P.replyShown('Line one\nLine two goes', 'Line one\nLine t', false), 'Line one\nLine t', 'what was drawn is never taken back');
  assert.equal(P.replyShown('Line one\n\n', 'Line one', false), 'Line one', 'a blank line alone changes nothing drawn');
  assert.equal(P.replyShown('One\n\nTwo\n', 'One', false), 'One\n\nTwo');
  assert.equal(P.replyShown('Intro\n| a | b |\n', '', false), 'Intro', "a table's first row waits for the row under it");
  assert.equal(P.replyShown('Intro\n| a | b |\n| - | - |\n', 'Intro', false), 'Intro\n| a | b |\n| - | - |', 'and is drawn with it');
  for (const tail of ['- ', '1.', '* ', '---', '  ', '|']) {
    assert.equal(P.replyShown(`Intro\n${tail}`, 'Intro', true), 'Intro', `a line of only ${JSON.stringify(tail)} waits for its words`);
  }
  assert.equal(P.replyShown('```js\nconst a = 1;\nconst b', '', false), '```js\nconst a = 1;', "a code block's lines come one at a time");
  assert.equal(P.replyShown('```js\nconst a = 1;\n``', '```js\nconst a = 1;', true), '```js\nconst a = 1;', 'the first backticks of its closing fence are not drawn');
  assert.equal(P.replyShown('```\na\n\nb\n', '```\na', false), '```\na\n\nb', 'a blank line in a code block comes with the line after it');
});

/* A reply's key as the page keeps it, held the way `mode` says while `live`. */
function holder(mode) {
  const c = clock();
  const drawn = [];
  let live = true;
  const key = { text: '', rendered: undefined };
  const draw = (k) => { const t = h.shown(k); drawn.push(`${c.now()}:${t}`); const grew = k.rendered !== t; k.rendered = t; h.drew(k, grew); };
  const h = P.replyHold({ mode: () => (live ? mode : ''), draw, due: (k) => draw(k), setTimeout: c.setTimeout, clearTimeout: c.clearTimeout });
  /* The page's way with a delta: drawn when what it shows changed (here at once), else left. */
  const add = (s) => { key.text += s; if (h.changed(key)) draw(key); };
  return { c, h, key, drawn, add, draw, stop: () => { live = false; } };
}

test('by paragraphs nothing is drawn by time: the paragraph being written waits for its blank line however long that takes', () => {
  const r = holder('paragraphs');
  r.add('Hel');
  assert.deepEqual(r.drawn, ['0:Hel'], 'the first paragraph is drawn at once');
  r.c.run(10); r.add('lo.\n\nSecond par');
  assert.deepEqual(r.drawn.slice(1), ['10:Hello.']);
  let asked = 0;
  for (const s of ['agraph', ' goes', ' on']) { r.key.text += s; if (r.h.changed(r.key)) asked++; }
  assert.equal(asked, 0, 'deltas on the held paragraph ask for no drawing');
  r.c.run(10000);
  assert.equal(r.drawn.length, 2, 'ten seconds on, it still waits');
  assert.equal(r.c.pending, 0, 'nothing is timed');
  r.add('.\n\n');
  assert.deepEqual(r.drawn.slice(2), ['10000:Hello.\n\nSecond paragraph goes on.'], 'its blank line draws it');
  r.add('Third');
  r.stop();
  r.h.release();
  assert.deepEqual(r.drawn.slice(3), ['10000:Hello.\n\nSecond paragraph goes on.\n\nThird'], 'what it held is drawn at once when the reply stops being written');
  assert.equal(r.h.waiting, 0);
});

test('by paragraphs a delta only asks whether the text up to the last blank line changed; how the text will look is worked out once for each drawing, as the panel does', () => {
  let looks = 0;
  const look = (t) => { looks++; return P.asItWillLook(t); };
  const key = { text: '', rendered: undefined };
  const h = P.replyHold({ mode: () => 'paragraphs', look, draw() {}, due() {}, setTimeout: () => 0, clearTimeout() {} });
  let asked = 0;
  for (let i = 0; i < 200; i++) { key.text += i === 100 ? '**bold ' : 'word '; if (h.changed(key)) asked++; }
  assert.equal(asked, 200, 'each delta of the first paragraph asks for a drawing');
  assert.equal(looks, 0, 'and none works out how it will look');
  key.rendered = h.shown(key);
  assert.equal(looks, 1, 'the drawing does, once');
  assert.ok(key.rendered.endsWith('word**'), 'with the open ** closed');
  const page = PAGE.slice(PAGE.indexOf('  /* A streaming reply is drawn at the pace P.pacer sets'), PAGE.indexOf('  /* ---------- earlier messages ---------- */'));
  assert.match(page, /draw: \(e\) => \{ if \(heldAs\(e\) === 'paragraphs'\) e\.text = heldReply\.shown\(e\);/, "the page works out a paragraph reply's text when it draws it");
});

test('by paragraphs it draws what the panel draws, even where that takes back a character it drew; only what lines or as it arrives drew is kept until paragraphs catch up', () => {
  const r = holder('paragraphs');
  r.add('x `y (- `');
  r.add('`');
  assert.deepEqual(r.drawn, ['0:x `y (- `', '0:x `y (-`'], 'a second backtick takes the space before the first back, as on the panel');
});

test('by lines a line is drawn when it ends; one still being written after a second is drawn as it is; the wait counts from its first undrawn character', () => {
  const r = holder('lines');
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

test('by lines a delta that leaves what is shown the same draws nothing, and what is held is drawn when the reply stops being written', () => {
  const r = holder('lines');
  r.add('One line\nTwo');
  assert.deepEqual(r.drawn, ['0:One line']);
  let asked = 0;
  for (const s of [' and', ' a', ' bit', ' more']) { r.key.text += s; if (r.h.changed(r.key)) asked++; }
  assert.equal(asked, 0, 'deltas on the held line ask for no drawing');
  r.key.text += '\n';
  assert.equal(r.h.changed(r.key), true, 'the newline does');
  const s = holder('lines');
  s.add('Done.\nLet me look at the fi');
  s.c.run(100);
  s.stop();
  s.h.release();
  assert.deepEqual(s.drawn, ['0:Done.', '100:Done.\nLet me look at the fi'], 'drawn whole, without waiting out its second');
  s.c.run(5000);
  assert.equal(s.drawn.length, 2, 'and its wait is gone');
  const t = holder('lines');
  t.add('Intro\n| a | b |\n');
  t.stop();
  t.h.release();
  assert.deepEqual(t.drawn, ['0:Intro', '0:Intro\n| a | b |\n'], "a table's first row it held is drawn too");
});

test('as it arrives each delta is drawn as it comes, as before', () => {
  const r = holder('asItArrives');
  for (const s of ['Hel', 'lo', ' wor', 'ld\n', '\nNe']) r.add(s);
  assert.deepEqual(r.drawn, ['0:Hel', '0:Hello', '0:Hello wor', '0:Hello world\n', '0:Hello world\n\nNe']);
  assert.equal(r.c.pending, 0, 'and nothing waits');
});

/* The page's part that paces and holds a streaming reply, run on its own on the page of `agent`, with stand-ins for
   the rest of the page: drawEntry draws the row's text, as the page's does. */
function pagePart(agent, mode = 'paragraphs') {
  const cut = (from, to) => {
    const a = PAGE.indexOf(from), b = PAGE.indexOf(to, a);
    assert.ok(a >= 0 && b > a, `chat.js has the part from ${JSON.stringify(from)}`);
    return PAGE.slice(a, b);
  };
  const part = cut('  /* A streaming reply is drawn at the pace P.pacer sets', '  /* ---------- earlier messages ---------- */');
  const c = clock();
  const ctx = {
    P, AGENT: agent, head: { status: 'running' }, ordered: [], composerSet: { replyStreaming: mode }, stick: false, resetting: false, makingRows: false,
    performance: { now: c.now }, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout, drawn: [],
    plainOpen: new Set(), unlinked: new Set(), toRender: new Set(), staged: { contains: () => false }, marked: 0,
  };
  ctx.streaming = (e) => !!ctx.head && ctx.head.status !== 'idle' && ctx.ordered[ctx.ordered.length - 1] === e;
  ctx.scrollEnd = () => {};
  ctx.markLines = () => { ctx.marked++; };
  ctx.scheduleRender = (e) => { ctx.drawEntry(e); };
  ctx.drawEntry = (e) => { ctx.drawn.push(`${c.now()}:${e.text}`); e.rendered = e.text; };
  vmod.runInNewContext(`${part}\nthis.heldReply = heldReply; this.pace = pace; this.textGrew = textGrew; this.turnEnded = turnEnded;`, ctx);
  return { ctx, c };
}
const AGENTS = [['Claude Code', 'claude'], ['Codex', 'codex'], ['OpenCode', 'opencode']];
/* A reply's row on the page of `engine`, its deltas made by that engine's view model. */
function replyRow(ctx, engine) {
  let s = vm.reduceAll([{ type: 'ui.agent', engine }], vm.initialState(), 1000);
  const entry = { el: { hidden: false } };
  ctx.ordered.push(entry);
  const delta = (text) => {
    s = vm.reduce(s, { type: 'text', delta: text }, 1000);
    const item = vm.toView(s).items.filter((it) => it.kind === 'text').pop();
    entry.item = item;
    if (item.text !== entry.full) { entry.full = item.text; ctx.textGrew(entry); }
  };
  return { entry, delta };
}

test('by default every chat page draws the first paragraph as it comes, holds the next till its blank line with no timed fallback, and draws it at once when a row comes after the reply or the turn ends', () => {
  assert.match(PAGE, /let composerSet = \{[^}\n]*replyStreaming: 'paragraphs'[^}\n]*\};/, 'by paragraphs until the extension says otherwise');
  for (const [agent, engine] of AGENTS) {
    const { ctx, c } = pagePart(agent);
    const { entry, delta } = replyRow(ctx, engine);
    delta('Here is th');
    c.run(0);
    assert.deepEqual(ctx.drawn, ['0:Here is th'], `${agent}: the first paragraph is drawn as it comes`);
    assert.equal(entry.el.hidden, false, `${agent}: and its row shows`);
    c.run(30); delta('e plan.\n\nFirst, re');
    c.run(60);
    assert.deepEqual(ctx.drawn.slice(1), ['30:Here is the plan.'], `${agent}: the next paragraph waits`);
    c.run(100); delta('ad the file.\nThen look');
    c.run(10000);
    assert.equal(ctx.drawn.length, 2, `${agent}: ten seconds on, it still waits`);
    delta(' at it.\n\nLast');
    c.run(10100);
    assert.deepEqual(ctx.drawn.slice(2), ['10000:Here is the plan.\n\nFirst, read the file.\nThen look at it.'], `${agent}: its blank line draws it`);
    const call = { el: { hidden: false }, item: { kind: 'tool' } };
    ctx.ordered.push(call);
    ctx.heldReply.release();
    assert.deepEqual(ctx.drawn.slice(3), ['10100:Here is the plan.\n\nFirst, read the file.\nThen look at it.\n\nLast'], `${agent}: a call after it draws what it held at once`);
    ctx.ordered.pop();
    delta(' one.\n\nAnd mo');
    ctx.head = { status: 'idle' };
    ctx.turnEnded();
    assert.equal(ctx.drawn[ctx.drawn.length - 1], '10100:Here is the plan.\n\nFirst, read the file.\nThen look at it.\n\nLast one.\n\nAnd mo', `${agent}: the turn's end draws it at once`);
    c.run(20000);
    assert.equal(ctx.heldReply.waiting, 0, `${agent}: nothing waits after`);
  }
});

test('by paragraphs a first paragraph of 1000 characters or more is drawn again no sooner than 250 ms after the delta that waits, as the panel paces one', () => {
  assert.equal(P.LONG_BLOCK_CHARS, 1000);
  assert.equal(P.LONG_BLOCK_MS, 250);
  const h = P.replyHold({ mode: (k) => k.mode, textOf: (k) => k.text, draw() {}, due() {}, setTimeout: () => 0, clearTimeout() {} });
  const long = 'word '.repeat(200);
  assert.equal(h.delay({ mode: 'paragraphs', text: long }), 250);
  assert.equal(h.delay({ mode: 'paragraphs', text: long.slice(1) }), 0, 'under 1000 characters the next drawing is as soon as the page can');
  assert.equal(h.delay({ mode: 'paragraphs', text: `One\n\n${long}` }), 0, 'and once the reply has a blank line');
  assert.equal(h.delay({ mode: 'lines', text: long }), 0, 'by lines the pace is the page\'s own');
  assert.equal(h.delay({ mode: '', text: long }), 0);
  for (const [agent, engine] of AGENTS) {
    const { ctx, c } = pagePart(agent);
    const { delta } = replyRow(ctx, engine);
    for (let i = 0; i < 160; i++) { delta('words wor '); c.run(c.now() + 10); }
    c.run(c.now() + 1000);
    const at = ctx.drawn.map((d) => [Number(d.slice(0, d.indexOf(':'))), d.length - d.indexOf(':') - 1]);
    /* Each drawing's time since the one before, by the length of what it draws. */
    const gaps = (keep) => at.slice(1).map((d, i) => [d[0] - at[i][0], d[1]]).filter(([, len]) => keep(len)).map(([g]) => g);
    const short = gaps((len) => len < 1000), long2 = gaps((len) => len >= 1000);
    assert.ok(short.length > 20 && Math.max(...short) <= 30, `${agent}: under 1000 characters it is drawn again within a frame or two: ${short}`);
    /* The first drawing of 1000 characters or more was asked for while the text was shorter, as on the panel. */
    assert.ok(long2.length >= 3 && Math.min(...long2.slice(1)) >= 250, `${agent}: then no sooner than 250 ms: ${long2}`);
    assert.equal(at[at.length - 1][1], 1600, `${agent}: all of it is drawn in the end`);
  }
});

test('by lines every chat page holds the line, draws it when it ends or has waited a second, and at once when a row comes after the reply or the turn ends', () => {
  for (const [agent, engine] of AGENTS) {
    const { ctx, c } = pagePart(agent, 'lines');
    const { entry, delta } = replyRow(ctx, engine);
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
    ctx.heldReply.release();
    assert.deepEqual(ctx.drawn.slice(2), ['1100:Here is the plan.\nFirst, read the file'], `${agent}: a call after it draws its line at once`);
    ctx.ordered.pop();
    delta('.\nThen');
    ctx.head = { status: 'idle' };
    ctx.turnEnded();
    assert.equal(ctx.drawn[ctx.drawn.length - 1], '1100:Here is the plan.\nFirst, read the file.\nThen', `${agent}: the turn's end draws it at once`);
    c.run(9000);
    assert.equal(ctx.heldReply.waiting, 0, `${agent}: nothing waits after`);
  }
});

test('every page reads the one setting; changed mid-reply, the next delta is drawn the new way, and what was held is drawn at once on a switch to as it arrives', () => {
  for (const [agent] of AGENTS) {
    const { ctx, c } = pagePart(agent);
    const entry = { el: { hidden: false }, item: { kind: 'text' }, full: '' };
    ctx.ordered.push(entry);
    const delta = (s) => { entry.full += s; ctx.textGrew(entry); c.run(c.now()); };
    delta('One\n\nTw');
    assert.deepEqual(ctx.drawn, ['0:One'], agent);
    ctx.composerSet = { replyStreaming: 'asItArrives' };
    ctx.heldReply.release();
    assert.deepEqual(ctx.drawn, ['0:One', '0:One\n\nTw'], `${agent}: what it held is drawn on the switch to as it arrives`);
    c.run(20); delta('o');
    c.run(40); delta(' and');
    assert.deepEqual(ctx.drawn.slice(2), ['20:One\n\nTwo', '40:One\n\nTwo and'], `${agent}: then each delta is drawn as it comes`);
    ctx.composerSet = { replyStreaming: 'paragraphs' };
    c.run(60); delta(' three');
    c.run(80);
    assert.equal(ctx.drawn.length, 4, `${agent}: back by paragraphs, the next delta waits for its blank line, and what was drawn stays`);
    delta('\n\n');
    c.run(100);
    assert.deepEqual(ctx.drawn.slice(4), ['80:One\n\nTwo and three'], agent);
    ctx.composerSet = { replyStreaming: 'lines' };
    c.run(120); delta('Four\nFi');
    assert.deepEqual(ctx.drawn.slice(5), ['120:One\n\nTwo and three\n\nFour'], `${agent}: by lines, the next line is drawn when it ends`);
    c.run(1119);
    assert.equal(ctx.drawn.length, 6);
    c.run(1121);
    assert.deepEqual(ctx.drawn.slice(6), ['1120:One\n\nTwo and three\n\nFour\nFi'], `${agent}: and the line being written a second after`);
  }
  const part = PAGE.slice(PAGE.indexOf('  /* A streaming reply is drawn at the pace P.pacer sets'), PAGE.indexOf('  /* ---------- earlier messages ---------- */'));
  assert.doesNotMatch(part, /AGENT/, 'the part that holds a reply is the same on every page');
  assert.match(PAGE, /replyStreaming: P\.replyStreamingOf\(m\.replyStreaming\)/, "the page takes the setting from the extension's message box settings");
  assert.match(PAGE, /if \(was !== 'asItArrives' && composerSet\.replyStreaming === 'asItArrives'\) heldReply\.release\(\);/, 'switched to as it arrives, it draws what it held at once');
  assert.match(PAGE, /\n\s*markLines\(\);\n\s*\/\*[^\n]*\*\/\n\s*heldReply\.release\(\);\n\s*\} else if \(m\.type === 'adopt'\)/, 'an update that brings a row after the reply draws what it held');
  assert.match(PAGE, /pace\.clear\(\);\n\s*heldReply\.clear\(\);/, 'a reset drops the waits');
  assert.match(PAGE, /function drawEntry\(e\) \{\n\s*const open = streaming\(e\) && P\.openFence\(e\.text\);/, 'every drawing of a reply draws what its row is to show');
  assert.match(PAGE, /if \(item\.text !== entry\.full\) \{\n\s*entry\.full = item\.text;\n\s*textGrew\(entry\);\n\s*\}/, "a reply's and a thought's deltas go the one way");
  assert.deepEqual(MODES.map((m) => P.replyStreamingOf(m)), MODES);
  assert.equal(P.replyStreamingOf(undefined), 'paragraphs');
  assert.equal(P.replyStreamingOf('words'), 'paragraphs');
});

test('agentTower.chat.replyStreaming: three values, by paragraphs by default, described in English and Chinese, in both settings tables, sent to the pages, a change reaching them', () => {
  const props = Object.assign({}, ...[].concat(PKG.contributes.configuration).map((c) => c.properties || {}));
  const p = props[KEY];
  assert.ok(p, 'the setting is contributed');
  assert.deepEqual([p.type, p.enum, p.default, p.scope, p.description], ['string', MODES, 'paragraphs', 'application', `%${KEY}.description%`]);
  assert.deepEqual(p.enumDescriptions, MODES.map((m) => `%${KEY}.${m}%`));
  for (const k of ['description', ...MODES]) {
    assert.ok(String(NLS[`${KEY}.${k}`] || '').length > 20, `English for ${k}`);
    assert.ok(/[\u4e00-\u9fff]/.test(String(NLS_ZH[`${KEY}.${k}`] || '')), `Chinese for ${k}`);
  }
  assert.match(NLS[`${KEY}.paragraphs`], /blank line/);
  assert.match(NLS[`${KEY}.lines`], /second/);
  assert.match(NLS_ZH[`${KEY}.paragraphs`], /空行/);
  assert.match(NLS_ZH[`${KEY}.lines`], /1 秒|一秒/);
  assert.match(SETTINGS_DOC, /\| `agentTower\.chat\.replyStreaming` \| `paragraphs` \| User \| \[Chat pages\]\(chat\.md#settings\) \|/);
  assert.match(CHAT_DOC, /\| `agentTower\.chat\.replyStreaming` \| `paragraphs` \| [^\n]*`paragraphs`[^\n]*`lines`[^\n]*`asItArrives`[^\n]*\|/);
  assert.match(HOST, /replyStreaming: cfg\(\)\.get\('replyStreaming'\)/);
  assert.match(HOST, /'hideOnboarding', 'replyStreaming', 'codex\.followUpQueueMode'\]\.some/, 'a change reaches the open pages');
  for (const [composer, want] of [[() => ({}), 'paragraphs'], [() => ({ replyStreaming: 'lines' }), 'lines'], [() => ({ replyStreaming: 'asItArrives' }), 'asItArrives'], [() => ({ replyStreaming: 'words' }), 'paragraphs']]) {
    const panel = createFakePanel();
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }),
      listModels: async () => [], respond() {}, composer });
    try {
      chat.postComposer();
      assert.equal(panel.posted.filter((m) => m.type === 'composer').pop().replyStreaming, want);
    } finally { chat.dispose(); }
  }
});

test('the setting it replaces is gone from the repository, by every name it had', () => {
  const old = new RegExp(['reply' + 'WholeLines', 'whole' + 'Lines', 'reply-whole-' + 'lines'].join('|'));
  const skip = new Set(['node_modules', '.git', 'build', 'out', '.vscode-test', 'dist']);
  const hits = [];
  const walk = (dir) => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (skip.has(d.name)) continue;
      const p = path.join(dir, d.name);
      if (d.isDirectory()) walk(p);
      else if (old.test(d.name) || (/\.(js|json|md|css|html|py|ts|txt)$/.test(d.name) && old.test(fs.readFileSync(p, 'utf8')))) hits.push(path.relative(REPO, p));
    }
  };
  walk(REPO);
  assert.deepEqual(hits, []);
});

/* A long reply streamed as Claude Code streams one: 400 lines of 70 to 90 characters, a blank line after every
   `para` lines (none when 0), a delta of 3 to 12 characters every 15 ms; a drawing costs a millisecond for each 2000
   characters it draws. */
function longReply(mode, { lines = 400, para = 0 } = {}) {
  const c = clock();
  const ctx = { draws: 0, chars: 0, deltas: 0 };
  const key = { text: '', rendered: undefined };
  let live = true;
  let h = null;
  const pace = P.pacer({
    draw: (k) => { const t = h.shown(k); if (k.rendered === t) return; ctx.draws++; ctx.chars += t.length; c.run(c.now() + t.length / 2000); const grew = k.rendered !== t; k.rendered = t; h.drew(k, grew); },
    now: c.now, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout,
  });
  h = P.replyHold({ mode: () => (live ? mode : ''), draw: (k) => { pace.schedule(k); pace.flush(); }, due: (k) => pace.schedule(k, h.delay(k)), setTimeout: c.setTimeout, clearTimeout: c.clearTimeout });
  let seed = 7;
  const rand = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  let text = '';
  for (let i = 0; i < lines; i++) text += `${'word '.repeat(14 + rand(4)).trim()} ${i}\n${para && i % para === para - 1 ? '\n' : ''}`;
  let at = 0;
  const t0 = process.hrtime.bigint();
  let judged = 0n;
  for (let i = 0; i < text.length;) {
    const n = 3 + rand(10);
    key.text += text.slice(i, i + n);
    i += n;
    ctx.deltas++;
    const a = process.hrtime.bigint();
    const changed = h.changed(key);
    judged += process.hrtime.bigint() - a;
    if (changed) pace.schedule(key, h.delay(key));
    at += 15;
    c.run(at);
  }
  live = false;
  h.release();
  pace.flush();
  return { ...ctx, judgedMs: Number(judged) / 1e6, totalMs: Number(process.hrtime.bigint() - t0) / 1e6, text: key.text, rendered: key.rendered };
}

test('a long reply is drawn far fewer times, and with fewer characters, by paragraphs or lines than as it arrives', () => {
  for (const shape of [{ para: 0 }, { para: 4 }]) {
    const before = longReply('asItArrives', shape);
    for (const mode of ['paragraphs', 'lines']) {
      const after = longReply(mode, shape);
      assert.equal(after.rendered, after.text, `${mode}: all of it is drawn in the end`);
      assert.ok(after.draws * 2 < before.draws, `${mode}, ${JSON.stringify(shape)}: drawings ${after.draws}, as it arrives ${before.draws}`);
      assert.ok(after.chars * 2 < before.chars, `${mode}, ${JSON.stringify(shape)}: characters drawn ${after.chars}, as it arrives ${before.chars}`);
    }
    assert.equal(before.rendered, before.text);
  }
  assert.ok(longReply('lines').draws <= 402, 'by lines, at most a drawing for each line, and the end');
});

module.exports = { longReply };

/* The end of a reply's text block (src/engines/contract.js textEnd), as the Claude Code panel draws the block whole at
   its content_block_stop: the reply's row is marked written whole, and every page draws it all at once, by paragraphs
   and by lines, with nothing left waiting. */
test('a textEnd marks the reply row being written as written whole; with none being written it changes nothing; words after it go on the same row', () => {
  for (const [, engine] of AGENTS) {
    let s = vm.reduceAll([{ type: 'ui.agent', engine }, { type: 'turnStart', turnId: 'turn-1', at: 1000 }, { type: 'userMessage', text: 'Write the notes.', at: 1000 }], vm.initialState(), 1000);
    const row = () => s.items.filter((it) => it.kind === 'text').pop();
    let was = s;
    s = vm.reduce(s, { type: 'textEnd' }, 1000);
    assert.equal(s, was, `${engine}: with no reply row being written it changes nothing`);
    s = vm.reduce(s, { type: 'text', delta: 'Here is the plan.\n\nFirst, ', replyId: 'msg_a' }, 1000);
    assert.notEqual(row().ended, true, `${engine}: a row being written is not written whole`);
    was = s;
    s = vm.reduce(s, { type: 'textEnd', replyId: 'msg_a' }, 1000);
    assert.equal(row().ended, true, `${engine}: the textEnd marks it written whole`);
    assert.deepEqual(s.items.map((it, i) => it === was.items[i] || it.kind === 'text'), s.items.map(() => true), `${engine}: and no other row`);
    was = s;
    assert.equal(vm.reduce(s, { type: 'textEnd', replyId: 'msg_a' }, 1000), was, `${engine}: a second one changes nothing`);
    assert.equal(vm.reduce(s, { type: 'textEnd', replyId: 'msg_b' }, 1000), was, `${engine}: nor one of another reply`);
    s = vm.reduce(s, { type: 'text', delta: 'I write the notes.', replyId: 'msg_a' }, 1000);
    assert.equal(s.items.filter((it) => it.kind === 'text').length, 1, `${engine}: words after it go on the same row`);
    assert.equal(row().text, 'Here is the plan.\n\nFirst, I write the notes.', engine);
    assert.notEqual(row().ended, true, `${engine}: which is being written again`);
    s = vm.reduce(s, { type: 'textEnd' }, 1000);
    assert.equal(row().ended, true, `${engine}: until its next end`);
    s = vm.reduce(s, { type: 'toolCall', id: 'call-1', name: 'Write', input: { file_path: '/w/notes.txt', content: 'x' }, at: 1000, replyId: 'msg_a' }, 1000);
    was = s;
    assert.equal(vm.reduce(s, { type: 'textEnd' }, 1000), was, `${engine}: once a row came after the reply, a textEnd changes nothing`);
  }
});

/* A reply's row on the page of `engine`, as replyRow, which can also be given the reply's textEnd: the update that
   brings its row drawn as the page draws an update, its rows upserted and then what is held released. */
function endingRow(ctx, engine) {
  let s = vm.reduceAll([{ type: 'ui.agent', engine }, { type: 'turnStart', turnId: 'turn-1', at: 1000 }], vm.initialState(), 1000);
  const entry = { el: { hidden: false } };
  ctx.ordered.push(entry);
  const upsert = () => {
    const item = vm.toView(s).items.filter((it) => it.kind === 'text').pop();
    entry.item = item;
    if (item.text !== entry.full) { entry.full = item.text; ctx.textGrew(entry); }
  };
  const delta = (text) => { s = vm.reduce(s, { type: 'text', delta: text }, 1000); upsert(); };
  const end = () => { s = vm.reduce(s, { type: 'textEnd' }, 1000); upsert(); ctx.heldReply.release(); };
  return { entry, delta, end };
}

test('by paragraphs every chat page draws the paragraph it holds at once when the reply\'s text block ends, with no new row and no turn end, and nothing waits after', () => {
  for (const [agent, engine] of AGENTS) {
    const { ctx, c } = pagePart(agent);
    const { delta, end } = endingRow(ctx, engine);
    delta('Here is the plan.\n\nFirst, I wri');
    c.run(0);
    assert.deepEqual(ctx.drawn, ['0:Here is the plan.'], `${agent}: the second paragraph waits`);
    c.run(30); delta('te the notes.');
    c.run(10000);
    assert.equal(ctx.drawn.length, 1, `${agent}: still, ten seconds on`);
    end();
    assert.deepEqual(ctx.drawn.slice(1), ['10000:Here is the plan.\n\nFirst, I write the notes.'], `${agent}: its text block's end draws it at once`);
    assert.equal(c.pending, 0, `${agent}: and leaves no drawing waiting`);
    assert.equal(ctx.heldReply.waiting, 0, agent);
    c.run(10100); delta('\n\nMore wor');
    c.run(10200);
    assert.equal(ctx.drawn.length, 2, `${agent}: words after it are held again, and what was drawn stays`);
    end();
    assert.deepEqual(ctx.drawn.slice(2), ['10200:Here is the plan.\n\nFirst, I write the notes.\n\nMore wor'], `${agent}: until the next end`);
    c.run(20000);
    assert.equal(ctx.drawn.length, 3, agent);
  }
});

test('by paragraphs a long first paragraph waiting for its 250 ms is drawn at once at its text block\'s end, the drawing that waited dropped', () => {
  for (const [agent, engine] of AGENTS) {
    const { ctx, c } = pagePart(agent);
    const { delta, end } = endingRow(ctx, engine);
    for (let i = 0; i < 120; i++) { delta('words wor '); c.run(c.now() + 10); }
    const drawings = ctx.drawn.length;
    delta('the end.');
    assert.ok(c.pending > 0, `${agent}: a drawing waits`);
    end();
    assert.equal(ctx.drawn.length, drawings + 1, `${agent}: the end draws it at once`);
    assert.equal(ctx.drawn[ctx.drawn.length - 1], `${c.now()}:${'words wor '.repeat(120)}the end.`, agent);
    assert.equal(c.pending, 0, `${agent}: and the drawing that waited is gone`);
    c.run(c.now() + 1000);
    assert.equal(ctx.drawn.length, drawings + 1, `${agent}: nothing is drawn after`);
  }
});

test('by lines every chat page draws the line it holds at once when the reply\'s text block ends, the second\'s wait dropped', () => {
  for (const [agent, engine] of AGENTS) {
    const { ctx, c } = pagePart(agent, 'lines');
    const { delta, end } = endingRow(ctx, engine);
    delta('Here is the plan.\nFirst, I wri');
    c.run(0);
    assert.deepEqual(ctx.drawn, ['0:Here is the plan.'], `${agent}: the line being written waits`);
    c.run(30); delta('te the notes.');
    c.run(100);
    assert.equal(ctx.drawn.length, 1, agent);
    end();
    assert.deepEqual(ctx.drawn.slice(1), ['100:Here is the plan.\nFirst, I write the notes.'], `${agent}: its text block's end draws it at once`);
    assert.equal(c.pending, 0, `${agent}: and leaves nothing waiting`);
    c.run(5000);
    assert.equal(ctx.drawn.length, 2, agent);
  }
});

test('a Claude Code reply followed by a tool call whose input streams for half a minute is drawn whole when its text block ends, before the call\'s row comes', () => {
  const M = require('../../../src/engines/claude/mapper.js');
  const SID = '2b3c4d5e-6f70-4a81-9b2c-3d4e5f607182';
  let clockAt = 1000;
  let n = 0;
  const m = M.createMapper({ now: () => clockAt, durable: () => [], newTurnId: () => `own-${++n}`, claudeDir: () => '' });
  const stream = (event) => ({ type: 'stream_event', event, parent_tool_use_id: null, session_id: SID, uuid: `se-${++n}`, api_message_id: 'msg_fake_e1' });
  const assistant = (content, stop = null) => ({ type: 'assistant', message: { model: 'claude-fake-1', id: 'msg_fake_e1', type: 'message', role: 'assistant', content, stop_reason: stop,
    usage: { input_tokens: 2, output_tokens: 5 } }, parent_tool_use_id: null, session_id: SID, uuid: `as-${++n}` });
  const WRITE = { file_path: '/w/notes.txt', content: 'line\n'.repeat(600) };
  const json = JSON.stringify(WRITE);
  const TEXT = 'Here is the plan.\n\nFirst, I write the notes.';
  const steps = [
    stream({ type: 'message_start', message: { model: 'claude-fake-1', id: 'msg_fake_e1', type: 'message', role: 'assistant', content: [], usage: { input_tokens: 2, output_tokens: 1 } } }),
    stream({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }),
    stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Here is the plan.\n\nFirst, ' } }),
    stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'I write the notes.' } }),
    assistant([{ type: 'text', text: TEXT }]),
    stream({ type: 'content_block_stop', index: 0 }),
    stream({ type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'toolu_fake_write', name: 'Write', input: {} } }),
    ...Array.from({ length: 30 }, (_, i) => stream({ type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: json.slice(i * 100, i * 100 + 100) } })),
    stream({ type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: json.slice(3000) } }),
    stream({ type: 'content_block_stop', index: 1 }),
    assistant([{ type: 'tool_use', id: 'toolu_fake_write', name: 'Write', input: WRITE }], 'tool_use'),
  ];
  const stopAt = 5;
  const callAt = steps.length - 1;
  for (const [agent, engine] of [['Claude Code', 'claude']]) {
    const { ctx, c } = pagePart(agent);
    let s = vm.reduceAll([{ type: 'ui.agent', engine }, { type: 'turnStart', turnId: 'turn-1', at: 1000 }, { type: 'userMessage', text: 'Write the notes.', at: 1000 }], vm.initialState(), 1000);
    m.startTurn('turn-1');
    const entries = new Map();
    let posted = s;
    const seen = [];
    steps.forEach((msg, i) => {
      clockAt = 1000 + i * 1000;
      c.run(i * 1000);
      for (const ev of m.feed(msg)) s = vm.reduce(s, ev, clockAt);
      /* The panel's update, and the page's: each row that changed upserted, then what is held released. */
      for (const item of vm.changedItems(posted, s)) {
        if (item.kind !== 'text' && item.kind !== 'tool') continue;
        let e = entries.get(item.id);
        if (!e) { e = { el: { hidden: false } }; entries.set(item.id, e); ctx.ordered.push(e); }
        e.item = item;
        if (item.kind === 'text' && item.text !== e.full) { e.full = item.text; ctx.textGrew(e); }
      }
      posted = s;
      ctx.heldReply.release();
      c.run(i * 1000 + 500);
      seen.push([ctx.drawn.length ? ctx.drawn[ctx.drawn.length - 1].replace(/^\d+:/, '') : '', s.items.some((it) => it.kind === 'tool')]);
    });
    assert.deepEqual(seen[stopAt - 1], ['Here is the plan.', false], `${agent}: before its text block ends, the second paragraph waits`);
    assert.deepEqual(seen[stopAt], [TEXT, false], `${agent}: once it ends, the reply is drawn whole, before the call's row`);
    assert.deepEqual(seen.slice(stopAt, callAt).map(([d]) => d), Array(callAt - stopAt).fill(TEXT), `${agent}: all the while the call's input streams`);
    assert.deepEqual(seen[callAt], [TEXT, true], `${agent}: then the call's row comes`);
    assert.equal(c.pending, 0, `${agent}: nothing waits`);
  }
});

test('the last words of a reply and its text block\'s end in one update are drawn at once, by paragraphs and by lines, with nothing left waiting', () => {
  for (const mode of ['paragraphs', 'lines']) {
    for (const [agent, engine] of AGENTS) {
      const { ctx, c } = pagePart(agent, mode);
      let s = vm.reduceAll([{ type: 'ui.agent', engine }, { type: 'turnStart', turnId: 'turn-1', at: 1000 }], vm.initialState(), 1000);
      const entry = { el: { hidden: false } };
      ctx.ordered.push(entry);
      const update = (...evs) => {
        for (const ev of evs) s = vm.reduce(s, ev, 1000);
        const item = vm.toView(s).items.filter((it) => it.kind === 'text').pop();
        entry.item = item;
        if (item.text !== entry.full) { entry.full = item.text; ctx.textGrew(entry); }
        ctx.heldReply.release();
      };
      update({ type: 'text', delta: 'Here is the plan.\n\nFirst, I wri' });
      c.run(0);
      assert.deepEqual(ctx.drawn, ['0:Here is the plan.'], `${agent}, ${mode}: what it holds waits`);
      c.run(5);
      update({ type: 'text', delta: 'te the notes.' }, { type: 'textEnd' });
      assert.deepEqual(ctx.drawn.slice(1), ['5:Here is the plan.\n\nFirst, I write the notes.'], `${agent}, ${mode}: the update that ends it draws it at once`);
      assert.equal(c.pending, 0, `${agent}, ${mode}: and leaves nothing waiting`);
      assert.equal(ctx.heldReply.waiting, 0, `${agent}, ${mode}`);
    }
  }
});

test('a reset that comes while the page shows a running turn shows the reply its view ends, drawn whole once its rows go into the log', () => {
  for (const mode of ['paragraphs', 'lines']) {
    for (const [agent, engine] of AGENTS) {
      const { ctx, c } = pagePart(agent, mode);
      /* The page shows a turn waiting on a request when a reset comes with a view whose turn has ended: its rows are
         made as staged rows (makeRows) under the head the page had, and the new head comes once they all are made. */
      const staged = new Set();
      ctx.staged = { contains: (el) => staged.has(el) };
      ctx.scheduleRender = (e) => { ctx.toRender.add(e); };
      ctx.head = { status: 'waiting' };
      ctx.resetting = true;
      ctx.makingRows = true;
      const s = vm.reduceAll([{ type: 'ui.agent', engine }, { type: 'userMessage', text: 'Check the build.', at: 1000 }, { type: 'turnStart', turnId: 'rv1', at: 1000 },
        { type: 'text', delta: 'The build passes.', at: 2000 }, { type: 'turnEnd', turnId: 'rv1', reason: 'endTurn', at: 3000 }], vm.initialState(), 4000);
      const item = vm.toView(s).items.find((it) => it.kind === 'text');
      const entry = { el: { hidden: false }, item };
      staged.add(entry.el);
      ctx.ordered.push(entry);
      entry.full = item.text;
      ctx.textGrew(entry);
      /* The turn's figures come after it. */
      ctx.ordered.push({ el: { hidden: false }, item: { kind: 'figures' } });
      ctx.resetting = false;
      ctx.makingRows = false;
      ctx.head = { status: 'idle' };
      ctx.turnEnded();
      /* The staged rows go into the log, each drawn as it goes in (showStaged). */
      staged.clear();
      for (const e of [...ctx.toRender]) { ctx.drawEntry(e); ctx.toRender.delete(e); }
      c.run(10000);
      assert.equal(entry.rendered, 'The build passes.', `${agent}, ${mode}: the reply is drawn whole`);
      assert.equal(entry.el.hidden, false, `${agent}, ${mode}: and its row shows`);
      assert.equal(ctx.heldReply.waiting, 0, `${agent}, ${mode}: nothing waits after`);
    }
  }
});

test('a reset made while a turn runs shows every reply its rows put a row after, and keeps the view\'s last one held while it is written', () => {
  for (const mode of ['paragraphs', 'lines']) {
    for (const [agent, engine] of AGENTS) {
      const { ctx, c } = pagePart(agent, mode);
      /* Show older messages while a message is being sent, or a turn runs: the reset's rows are made one after another
         under the head of the turn running (makeRows), so each reply is the last row for a moment as it is made. */
      ctx.resetting = true;
      ctx.makingRows = true;
      const s = vm.reduceAll([{ type: 'ui.agent', engine }, { type: 'userMessage', text: 'Check the build.', at: 1000 }, { type: 'turnStart', turnId: 'rr1', at: 1000 },
        { type: 'text', delta: 'The build passes.\n\nIt took a minute.', at: 2000 }, { type: 'turnEnd', turnId: 'rr1', reason: 'endTurn', at: 3000 }], vm.initialState(), 4000);
      const item = vm.toView(s).items.find((it) => it.kind === 'text');
      const old = { el: { hidden: false }, item };
      ctx.ordered.push(old);
      old.full = item.text;
      ctx.textGrew(old);
      /* The message being sent comes after it, then the running turn's reply, the view's last row, being written. */
      ctx.ordered.push({ el: { hidden: false }, item: { kind: 'user' } });
      const now = { el: { hidden: false }, item: { kind: 'text', id: 'i9', text: 'Looking at the log.\n\nThe first fail' } };
      ctx.ordered.push(now);
      now.full = now.item.text;
      ctx.textGrew(now);
      ctx.resetting = false;
      ctx.makingRows = false;
      /* The end of the reset branch, its head that of the turn running. */
      ctx.heldReply.release();
      c.run(500);
      assert.equal(old.rendered, 'The build passes.\n\nIt took a minute.', `${agent}, ${mode}: the earlier reply is drawn whole`);
      assert.equal(old.el.hidden, false, `${agent}, ${mode}: and its row shows`);
      assert.notEqual(now.rendered, now.full, `${agent}, ${mode}: the reply being written is still held`);
    }
  }
  /* The page's reset branch lets the held replies go once its rows are in and its head is drawn, as an update does. */
  const a = PAGE.indexOf("if (m.type === 'reset') {"), b = PAGE.indexOf("} else if (m.type === 'update') {", a);
  const branch = PAGE.slice(a, b);
  assert.match(branch, /if \(m\.head\) applyHead\(m\.head\);(?:\n\s*\/\*[\s\S]*?\*\/)?\n\s*heldReply\.release\(\);/, 'the reset branch calls heldReply.release() after it draws the head');
});

/* The page's own streaming() and 'update' branch, around the part pagePart() runs: an update's rows are put with
   upsert(), here a row of text taking its item's words as fill() does, and its head with applyHead(). */
function updatePart(agent, mode) {
  const cut = (from, to) => {
    const a = PAGE.indexOf(from), b = PAGE.indexOf(to, a);
    assert.ok(a >= 0 && b > a, `chat.js has the part from ${JSON.stringify(from)}`);
    return PAGE.slice(a, b);
  };
  const decl = cut('  /* The head the update being taken brings', '  /* A thinking row\'s words on a Claude Code');
  const part = cut('  /* A streaming reply is drawn at the pace P.pacer sets', '  /* ---------- earlier messages ---------- */');
  const branch = cut("} else if (m.type === 'update') {", "} else if (m.type === 'adopt') {");
  const c = clock();
  const ctx = {
    P, AGENT: agent, head: { status: 'idle' }, ordered: [], nodes: new Map(), composerSet: { replyStreaming: mode }, stick: false,
    resetting: false, makingRows: false, performance: { now: c.now }, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout,
    drawn: [], plainOpen: new Set(), unlinked: new Set(), toRender: new Set(), staged: { contains: () => false },
  };
  ctx.scrollEnd = () => {};
  ctx.markLines = () => {};
  ctx.scheduleRender = (e) => { ctx.drawEntry(e); };
  ctx.drawEntry = (e) => { ctx.drawn.push(`${c.now()}:${e.text}`); e.rendered = e.text; };
  ctx.upsert = (item) => {
    let e = ctx.nodes.get(item.id);
    if (!e) { e = { el: { hidden: false } }; ctx.nodes.set(item.id, e); ctx.ordered.push(e); }
    e.item = item;
    if (item.kind === 'text' && item.text !== e.full) { e.full = item.text; ctx.textGrew(e); }
  };
  ctx.applyHead = (h) => { ctx.head = h; if (h.status === 'idle') ctx.turnEnded(); };
  for (const k of ['takeMap', 'scheduleEnd', 'noteBelow', 'noteAsks', 'paintHookWarning', 'paintSkillsOf']) ctx[k] = () => {};
  vmod.runInNewContext(`${decl}\n${part}\nfunction take(m) { if (m.type === 'none') { ${branch}} }\nthis.heldReply = heldReply; this.textGrew = textGrew; this.turnEnded = turnEnded; this.take = take;`, ctx);
  return { ctx, c };
}

test('a reply whose first words come in the same update as its turn\'s start is held as one being written, by lines and by paragraphs, on every page', () => {
  for (const [mode, first, held] of [['lines', 'The plan has two ', []], ['paragraphs', 'The plan.\n\nFirst, re', ['0:The plan.']]]) {
    for (const [agent, engine] of AGENTS) {
      const { ctx, c } = updatePart(agent, mode);
      let s = vm.reduceAll([{ type: 'ui.agent', engine }, { type: 'userMessage', text: 'Plan it.', at: 900 }], vm.initialState(), 900);
      const update = (...evs) => {
        let next = s;
        for (const ev of evs) next = vm.reduce(next, ev, 1000);
        ctx.take({ type: 'update', items: vm.changedItems(s, next), head: vm.head(next) });
        s = next;
      };
      update({ type: 'turnStart', turnId: 'turn-1', at: 1000 }, { type: 'text', delta: first });
      c.run(0);
      assert.equal(ctx.head.status !== 'idle', true, `${agent}, ${mode}: the update starts the turn`);
      assert.deepEqual(ctx.drawn, held, `${agent}, ${mode}: what its first words hold waits, as in a later update`);
      c.run(10);
      update({ type: 'text', delta: 'ad it.' }, { type: 'usage', input: 10, output: 5 }, { type: 'turnEnd', turnId: 'turn-1', reason: 'endTurn', at: 2000 });
      assert.equal(ctx.drawn[ctx.drawn.length - 1], `10:${first}ad it.`, `${agent}, ${mode}: the update that ends the turn draws all of it`);
      c.run(5000);
      assert.equal(ctx.heldReply.waiting, 0, `${agent}, ${mode}: and nothing waits after`);
    }
  }
});
