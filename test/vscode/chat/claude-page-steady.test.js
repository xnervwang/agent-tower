// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests the parts of the page-steady window steps (lib/claude-page-steady.js) that run outside a window:
 *   the stand-in's turn   helper/stand-in-turns/claude-page-steady.js waits for the step's lines: it streams an answer
 *                         word by word, announces a retry as the program does, and ends with the last answer's words
 *   the judging           a turn whose edges stay within a pixel and whose page never scrolls passes; one whose box's
 *                         left edge moves or whose page scrolls sideways fails, and says by how much; a turn whose log's
 *                         last row moves against the bar under it and comes back within 800ms fails, one that moves it
 *                         once as the turn starts and once as it ends passes
 *   the page's own room   chat.css, which every agent's page loads, hides the root's overflow and clips the body's, so
 *                         that nothing past the page's frame gives the page room to scroll, by hand or by a script
 *   the turn's end        the last rows of a log scrolled to its end stay where they were as the working line goes, or
 *                         fail by how far they moved; a log that could not scroll or was not at its end is not judged
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const TURN = require('./helper/stand-in-turns/claude-page-steady');
const PS = require('./lib/claude-page-steady');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'chat', 'media', 'chat.css'), 'utf8');
/* The declarations of the first rule whose selector is `sel` alone, by property. */
const rule = (sel) => {
  const m = new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(CSS);
  return m ? Object.fromEntries(m[1].split(';').map((d) => d.split(':').map((x) => x.trim())).filter(([k, v]) => k && v)) : null;
};

test('the stand-in turn streams an answer word by word, announces a retry and ends once the step says so', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-steady-test-'));
  const ctl = path.join(dir, 'turn.txt');
  fs.writeFileSync(ctl, 'end\n');
  const was = process.env.CLAUDE_PAGE_STEADY;
  process.env.CLAUDE_PAGE_STEADY = ctl;
  const out = [];
  let ended = null, n = 0;
  const ctx = { out: (m) => out.push(m), id: (p) => `${p}_${++n}`, base: () => ({ session_id: 's', uuid: `u${++n}` }), usage: {}, model: 'm',
    end: (text) => { ended = text; } };
  try {
    const done = TURN.play(ctx);
    fs.appendFileSync(ctl, 'stream a 5\nretry 1000\nend\n');
    await done;
  } finally {
    if (was === undefined) delete process.env.CLAUDE_PAGE_STEADY; else process.env.CLAUDE_PAGE_STEADY = was;
  }
  const deltas = out.filter((m) => m.type === 'stream_event' && m.event.type === 'content_block_delta').map((m) => m.event.delta.text);
  assert.deepEqual(deltas, ['word0 ', 'word1 ', 'word2 ', 'word3 ', 'done-a.'], 'the line already in the file is an earlier turn\'s; the answer comes a word at a time');
  const whole = out.find((m) => m.type === 'assistant');
  assert.equal(whole.message.content[0].text, deltas.join(''), 'then whole');
  const retry = out.find((m) => m.type === 'system');
  assert.equal(retry.subtype, 'api_retry');
  assert.equal(retry.retry_delay_ms, 1000);
  assert.equal(retry.error, 'overloaded');
  assert.ok(out.indexOf(whole) < out.indexOf(retry), 'in the order the step wrote them');
  assert.equal(ended, deltas.join(''), 'the turn ends with the answer\'s words');
});

/* Readings of a page 393 wide whose edges and scroll offsets `f(i)` changes from the first. */
const readings = (count, f = () => ({})) => ({ tol: 1.01, kept: [], samples: Array.from({ length: count }, (_, i) => ({ at: i * 16, phase: 'p', status: 'idle',
  logL: 0, logR: 393, boxL: 16, boxR: 377, sl: 0, st: 0, sw: 393, sh: 800, cw: 393, ch: 800, iw: 393, dw: 393, bsl: 0, bst: 0, sb: '10px', mid: 393, side: '16px', ...f(i) })) });

test('a turn whose edges stay within a pixel and whose page never scrolls passes', () => {
  const got = readings(40, (i) => (i % 2 ? { boxL: 16.5, logR: 392.6 } : {}));
  const said = [];
  const sm = PS.judge((ok, what) => { said.push([ok, what]); return ok; }, 'page', got);
  assert.deepEqual(said.map(([ok]) => ok), [true, true]);
  assert.equal(sm.moved.boxL, 0.5);
  assert.equal(sm.moved.logR, 0.4);
});

test('a box whose left edge moves, or a page that scrolls sideways, fails and says by how much', () => {
  const moved = readings(40, (i) => (i > 20 ? { logR: 383, boxL: 11, boxR: 367, dw: 383 } : {}));
  const said = [];
  PS.judge((ok, what) => { said.push([ok, what]); return ok; }, 'page', moved);
  assert.equal(said[0][0], false);
  assert.match(said[0][1], /the most one moved: 10px/);
  assert.equal(said[1][0], true, 'it moved without scrolling: the page grew narrower');
  const scrolled = readings(40, (i) => (i > 20 ? { logL: -6, logR: 387, boxL: 10, boxR: 371, sl: 6, sw: 399 } : {}));
  const again = [];
  PS.judge((ok, what) => { again.push([ok, what]); return ok; }, 'page', scrolled);
  assert.deepEqual(again.map(([ok]) => ok), [false, false]);
  assert.match(again[1][1], /it scrolled 6px sideways, 0px down/);
});

/* What lib/jump-watch.js keeps of a turn whose log's last row is `gaps[i]` pixels over the bar on frame i + 1, 16ms
   apart, each frame in phase `phases[i]`. */
const watched = (gaps, phases) => {
  const moves = [];
  gaps.forEach((v, i) => { if (!i || v !== gaps[i - 1]) moves.push({ f: i + 1, k: 'log.lastGap', v }); });
  const marks = [];
  phases.forEach((p, i) => { if (!i || p !== phases[i - 1]) marks.push({ f: i + 1, name: p }); });
  return { frames: gaps.map((_, i) => i * 16), moves, changes: gaps.map((_, i) => ({ f: i + 1, kinds: ['log'], status: 'working' })), marks, sizes: [], t0: 0, px: 1 };
};

test('a turn whose log\'s last row moves against the bar under it and comes back fails; one that moves it as the turn starts and ends passes', () => {
  const phases = [...Array(10).fill('rest'), ...Array(10).fill('sending'), ...Array(100).fill('running'), ...Array(10).fill('ending'), ...Array(10).fill('after')];
  const once = [...Array(10).fill(16), ...Array(120).fill(0.4), ...Array(10).fill(16)];
  const said = [];
  PS.lastRowStill((ok, what) => { said.push([ok, what]); return ok; }, 'page', watched(once, phases));
  assert.deepEqual(said.map(([ok]) => ok), [true], 'the row moves once as the message comes and once as the turn ends');
  /* The message drawn at rest for a frame, its row's room under it, before the working line comes under it. */
  const late = [...Array(11).fill(0.4), 8.4, ...Array(128).fill(0.4)];
  const again = [];
  PS.lastRowStill((ok, what) => { again.push([ok, what]); return ok; }, 'page', watched(late, phases));
  assert.deepEqual(again.map(([ok]) => ok), [false]);
  const none = [];
  PS.lastRowStill((ok, what) => { none.push([ok, what]); return ok; }, 'page', null);
  assert.deepEqual(none.map(([ok]) => ok), [false], 'a page not read fails');
  assert.deepEqual(PS.TURN_PHASES, ['sending', 'running', 'streaming', 'status', 'ending', 'after']);
});

/* Readings of a turn's end: the working line shows in the log through frame 19, then goes; the log ends with a reply
   and the turn's user message, whose tops `move(i)` shifts from frame 20 on; the log 900 high in a view of 600,
   scrolled `scroll` from its top, and 12 less once the line goes. */
const ending = (move, scroll = 300) => readings(60, (i) => ({ phase: i < 20 ? 'ending' : 'after', stat: i < 20, lsc: i < 20 ? scroll : scroll - 12,
  lsh: i < 20 ? 900 : 888, lch: 600, tail: [['r2', 500 + (i < 20 ? 0 : move(i))], ['u2', 420 + (i < 20 ? 0 : move(i))], ['r1', 200]] }));

test("as a turn ends with its log scrolled to its end, its last rows stay where they were as the working line goes", () => {
  const still = PS.turnEnd(ending(() => 0.4));
  assert.deepEqual([still.seen, still.pinned, still.most], [true, true, 0.4]);
  assert.deepEqual(still.rows.map((r) => r.key), ['r2', 'u2', 'r1']);
  /* A page whose line takes 28px of the log where the log's end keeps 16px at rest moves its rows down 12px as the line
     goes. */
  const moved = PS.turnEnd(ending(() => 12));
  assert.deepEqual([moved.pinned, moved.most], [true, 12]);
  assert.deepEqual(moved.rows.find((r) => r.key === 'r2'), { key: 'r2', top: 500, moved: 12, read: 40 });
  /* Only the readings of a while after the line went count. */
  const late = PS.turnEnd(ending((i) => (i * 16 > 19 * 16 + PS.AFTER_END_MS + 16 ? 30 : 0)));
  assert.equal(late.most, 0);
  /* A log that does not reach its end, or could not scroll, is not where the rows move. */
  assert.equal(PS.turnEnd(ending(() => 12, 100)).pinned, false);
  const short = readings(40, (i) => ({ phase: i < 20 ? 'ending' : 'after', stat: i < 20, lsc: 0, lsh: 500, lch: 600, tail: [['r1', 200]] }));
  assert.equal(PS.turnEnd(short).pinned, false);
  /* Without the line shown, or never gone, the end was not read. */
  assert.equal(PS.turnEnd(readings(10, () => ({ phase: 'after', stat: false, tail: [] }))).seen, false);
  assert.equal(PS.turnEnd(readings(10, () => ({ phase: 'ending', stat: true, tail: [] }))).seen, false);
});

test('the page hides the root\'s overflow and clips the body\'s, so nothing past its frame lets it scroll', () => {
  assert.equal((rule('html') || {}).overflow, 'hidden', 'html: overflow hidden, which keeps the body\'s overflow its own');
  const body = rule('body') || {};
  assert.equal(body.overflow, 'clip', 'body: overflow clip, which no script can scroll either');
  assert.equal(body.position, 'relative', 'the body still holds what it places');
  assert.equal((rule('html, body') || {}).height, '100%', 'and the page is as high as its frame');
});
