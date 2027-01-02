// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that some Claude Code window steps of test/vscode/chat/run.js, and what features/ says of them, hold as
 * the page and the stand-in claude program are now:
 *   the pointer taken away   lib/pointer-away.js moves the pointer onto the page's left margin, on a point with only
 *                            the log or the body under it, and waits until the page has it there; no Claude Code step
 *                            takes the pointer away by moving it to a corner of the window, which leaves the page's
 *                            last hover standing, but to end a step
 *   untrusting a folder      lib/t1-menu.js kit().untrust() writes Claude Code's record when the run's home has none
 *                            yet, as when t1-menu-session runs alone, and keeps what a record has
 *   a long chain's card      the stand-in turn of claude-command-end asks for a chain of 6 commands or more with no
 *                            permission_suggestions, as the program does, and for a shorter command with them
 *   the long lines cut       claude-long-lines cuts its lines on a page narrowed until the change's box is 258px wide,
 *                            as the panel cuts by the box's width, and clicks the words after a cut only where there
 *                            is one
 *   four features' words     the count's button, the folds of a waiting row, Open in editor on a declined Write and a
 *                            stopped request opened again are told as the steps check them
 *   the side fork's rename   the stand-in turn of claude-side-fork writes the custom-title record of its /rename, as
 *                            Claude Code does, so that the conversation and its copy go by the new name
 *   the focus given back     claude-deny-box-lit reads the card after the focus comes back only once the page holds
 *                            the focus, so that a page VS Code left without it is not judged for where the focus is
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PA = require('./lib/pointer-away');
const { kit } = require('./lib/t1-menu');
const turn = require('./helper/stand-in-turns/claude-command-end');

const ROOT = path.join(__dirname, '..', '..', '..');
const LIB = path.join(__dirname, 'lib');
const FEATURES = require('./lib/features').load();
const feature = (id) => FEATURES.find((f) => f.id === id) || {};
const source = (name) => fs.readFileSync(path.join(LIB, name), 'utf8');
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

/* A page whose element at each point is `at(x, y)` and whose hovered elements end in `under()`, as globals for the
   page's functions of pointer-away.js; and those globals taken away again. */
function fakePage(at, under) {
  const body = { id: '' };
  const html = { id: '' };
  global.document = { body, documentElement: html, elementFromPoint: (x, y) => at(x, y, { body, html }), querySelectorAll: () => under({ body, html }) };
  return { body, html, done: () => { delete global.document; } };
}

test('the pointer goes to the first point of the page\'s left margin with only the log or the body under it', () => {
  const log = { id: 'log' };
  const row = { id: '' };
  const page = fakePage((x, y) => (y < 200 ? row : log), () => []);
  try {
    const at = PA.HEIGHTS.map((h) => [PA.MARGIN_X, Math.round(1000 * h)]);
    assert.deepEqual(PA.quietPoint(at), [PA.MARGIN_X, 300], 'a row at the first point: the next point with the log under it');
  } finally { page.done(); }
  const none = fakePage(() => row, () => []);
  try {
    assert.deepEqual(PA.quietPoint([[3, 10], [3, 20]]), [3, 10], 'none quiet: the first point');
  } finally { none.done(); }
});

test('the page has the pointer there once the last element it has under the pointer is the one at the point', () => {
  const log = { id: 'log' };
  const card = { id: '' };
  let under = [card];
  const page = fakePage(() => log, ({ body, html }) => [html, body, ...under]);
  try {
    assert.equal(PA.seenAt([3, 300]), false, 'the card still under the pointer');
    under = [log];
    assert.equal(PA.seenAt([3, 300]), true);
  } finally { page.done(); }
});

test('pointerAway moves the window\'s pointer to that point of the page, scaled to the frame\'s box, and waits for the page to have it', async () => {
  const moves = [];
  let seen = 0;
  const frame = {
    frameElement: async () => ({ boundingBox: async () => ({ x: 100, y: 50, width: 800, height: 600 }) }),
    evaluate: async (fn, arg) => {
      if (fn === PA.seenAt) return ++seen >= 3;
      if (fn === PA.quietPoint) return arg[1];
      return [400, 300];
    },
  };
  const page = { mouse: { move: async (x, y) => { moves.push([x, y]); } } };
  const until = async (fn, ms) => { for (let i = 0; i < 10; i++) { const v = await fn(); if (v) return v; } return null; };
  assert.equal(await PA.pointerAway(page, frame, until), true);
  assert.deepEqual(moves, [[100 + PA.MARGIN_X * 2, 50 + Math.round(300 * PA.HEIGHTS[1]) * 2]], 'one move, onto the page\'s point at twice the page\'s scale');
  assert.equal(seen, 3, 'waited until the page had it');
  assert.equal(await PA.pointerAway(page, null, until), null, 'no page, no move');
  assert.equal(moves.length, 1);
});

test('no Claude Code step takes the pointer away by moving it to a corner of the window, but to end the step', () => {
  const corner = /mouse\.move\(\s*(?:2\s*,\s*2|5\s*,\s*5|2\s*,\s*450)\s*\)(\.catch\()?/;
  const found = [];
  for (const name of fs.readdirSync(LIB).filter((f) => /^(claude-|t3-|t4-)/.test(f) && f.endsWith('.js'))) {
    source(name).split('\n').forEach((l, i) => {
      const m = corner.exec(l);
      if (!m) return;
      /* Allowed where the step ends, its page gone or going (a move whose failure is let go), and right before a click,
         which moves the pointer itself. */
      if (m[1] || /move\([^)]*\);\s*await \w+(?:\.\w+)*\.click\(/.test(l)) return;
      found.push(`${name}:${i + 1}: ${l.trim()}`);
    });
  }
  assert.deepEqual(found, []);
  for (const name of ['claude-other-box.js', 'claude-hc-box-ring.js', 'claude-row-folds.js', 'claude-stopped-request.js']) {
    assert.match(source(name), /require\('\.\/pointer-away'\)/, `${name} takes the pointer away with lib/pointer-away.js`);
  }
});

test('untrust() writes Claude Code\'s record of the folder as not trusted when the run\'s home has none, and keeps what a record has', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'untrust-'));
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'untrust-folder-'));
  const was = { HOME: process.env.HOME, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR };
  process.env.HOME = home;
  delete process.env.CLAUDE_CONFIG_DIR;
  try {
    const vscode = { extensions: { getExtension: () => ({ extensionPath: ROOT }) } };
    const call = (body, arg) => new AsyncFunction('vscode', 'require', 'arg', body)(vscode, require, arg);
    const k = kit({ page: null, call, until: async () => null });
    const file = path.join(home, '.claude.json');
    assert.equal(fs.existsSync(file), false);
    assert.deepEqual(await k.untrust(folder), { trusted: false }, 'no record yet: the folder is not trusted');
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    /* The key Claude Code files the folder under: the repository root it finds above the folder, else the folder. On
       Windows the folder is read under more keys than that one (trust.js keysOf(), either case of the drive letter
       among them), and untrust() marks each of them; the others hold nothing but that answer. */
    const { key, keys } = require(path.join(ROOT, 'src', 'engines', 'claude', 'trust.js')).folderTrust(folder);
    const others = Object.fromEntries(keys.filter((k) => k !== key).map((k) => [k, { hasTrustDialogAccepted: false }]));
    assert.equal(data.projects[key].hasTrustDialogAccepted, false, 'the record written, the folder in it marked not trusted');
    fs.writeFileSync(file, JSON.stringify({ numStartups: 3, projects: { [key]: { hasTrustDialogAccepted: true, allowedTools: ['Read'] } } }));
    assert.deepEqual(await k.untrust(folder), { trusted: false });
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { numStartups: 3, projects: { [key]: { hasTrustDialogAccepted: false, allowedTools: ['Read'] }, ...others } },
      'a record kept but for the folder\'s answer');
    fs.writeFileSync(file, '{ not json');
    await assert.rejects(() => k.untrust(folder), /JSON/, 'a record that cannot be read is not written over');
  } finally {
    for (const [k, v] of Object.entries(was)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

/* The requests the stand-in turn of claude-command-end asks for `words`, each denied. */
async function asked(words) {
  const out = [];
  let n = 0;
  const ctx = { answer() {}, id: (p) => `${p}_${++n}`, ask: async (r) => { out.push(r); return { behavior: 'deny' }; }, result() {}, out() {}, base: () => ({}), end() {} };
  await turn.play(ctx, words);
  return out;
}

test('the stand-in asks for a chain of 6 commands or more with no permission_suggestions, as the program does, and for a shorter command with them', async () => {
  const [long, notes] = await asked('[turn:claude-command-end] long notes');
  assert.equal(long.input.command, turn.END.long);
  assert.equal('permission_suggestions' in long, false, 'two commands: the stand-in program gives its suggestion');
  assert.equal(notes.input.command, turn.END.notes);
  assert.equal(notes.permission_suggestions, null, 'thirty commands: none');
  for (const [n, pad] of [[6, 0], [8, 3], [23, 0]]) {
    const [chain] = await asked(`[turn:claude-command-end] steps=${n} pad=${pad}`);
    assert.equal(chain.input.command, turn.END.steps(n, pad, 0));
    assert.equal(chain.permission_suggestions, null, `a chain of ${n} steps: none`);
  }
  const [five] = await asked('[turn:claude-command-end] steps=5');
  assert.equal('permission_suggestions' in five, false, 'a chain of 5 steps: the stand-in program gives its suggestion');
  assert.equal(turn.commandsIn('a && b; c | d\n# note\ne || f'), 6, 'commands are counted across &&, ||, ;, | and lines, a comment line not counted');
});

test('claude-long-lines cuts its lines on a page narrowed until the change\'s box is 258px wide, and clicks the words after a cut only where there is one', () => {
  const s = source('claude-long-lines.js');
  assert.match(s, /^const CUT_BOX = 258;$/m);
  assert.match(s, /const narrow = Math\.round\(WIDE - \(\(e && e\.width\) \|\| WIDE\) \+ CUT_BOX\);\n\s*got = await sizeTo\(narrow\);/, 'the page narrowed by what the box is over 258px at 393px');
  assert.doesNotMatch(s, /\b(?:346|320)\b|NARROW/, 'no page width of its own for the cut');
  /* The panel's characters a row, (width - 98) / (.6 of 11.05px), at 24 or more; a line over 5 rows of them is cut. */
  const per = (box) => Math.max(24, (box - 98) / (11.05 * 0.6));
  assert.ok(5 * per(258) < 125 && 5 * per(258 + 8) >= 126, 'a 258px box cuts both lines of 125 and 126 characters, one 8px wider neither');
  const click = s.indexOf("await words.first().click()");
  assert.ok(click > 0 && s.lastIndexOf('if (await words.count() > 0) {', click) > 0, 'the click is made only when the words are there');
  const f = feature('claude-long-lines');
  assert.match(f.what, /on a page narrowed until the change's box is about 258 pixels wide, as the panel cuts its lines by its box's width, a line added or removed over 5 rows/);
  assert.deepEqual(f.looks, ['claude-long-lines-01-wrap-393', 'claude-long-lines-02-cut', 'claude-long-lines-03-cut-hc']);
  for (const look of f.looks) assert.ok(s.includes(`'${look}'`), `the step takes ${look}`);
});

test('the features of the count\'s button, the folds of a waiting row, Open in editor and a stopped request say what their steps check', () => {
  const count = feature('claude-count-label').what;
  assert.match(count, /the count and the caret after it are one button named "1 line added, 1 removed, diff"/);
  assert.doesNotMatch(count, /an image named/);
  assert.match(source('claude-count-label.js'), /r\.label === `\$\{w\.label\}, diff` && r\.folds && r\.carets === 1/);

  const folds = feature('claude-row-folds').what;
  assert.match(folds, /3px after it the new look's caret pointing down/);
  assert.match(folds, /the count and the caret one button named '1 line added, 1 removed, diff' \('2 lines, diff'\)/);
  assert.doesNotMatch(folds, /the row's arrow|read out as/);
  assert.match(source('claude-row-folds.js'), /open1\.spoken === '1 line added, 1 removed, diff'/);

  const open = feature('claude-write-open-editor').what;
  assert.match(open, /once it is declined, its text longer than the row shows, the words 'Open in editor' under its lines stand in for that button/);
  assert.match(open, /on the row of a file it made the button is named Open in editor and draws a square/);
  assert.match(source('claude-write-open-editor.js'), /under\.words\.text === 'Open in editor' && under\.words\.display !== 'none' && under\.button\.display === 'none'/);

  const stopped = feature('claude-stopped-request').what;
  assert.match(stopped, /once the conversation is opened again from its transcript both rows end in Declined and are named 'Not applied: \.\.\.', the transcript saying neither call ran/);
  assert.doesNotMatch(stopped, /and the same once/);
  const again = /const AGAIN = \[([\s\S]*?)\];/.exec(source('claude-stopped-request.js'));
  assert.ok(again && (again[1].match(/state: 'Declined'/g) || []).length === 2 && !/Interrupted/.test(again[1]), 'opened again the step wants both rows Declined');
});

test('the stand-in turn of claude-side-fork writes the custom-title record of its /rename after what the rename printed', async () => {
  const side = require('./helper/stand-in-turns/claude-side-fork');
  const done = [];
  const ctx = { answer: () => {}, end: () => {}, keep: (r) => done.push(['keep', r.type, r.subtype || '']), retitle: (t) => done.push(['retitle', t]) };
  await side.play(ctx, 'Say one word');
  assert.deepEqual(done.slice(-2), [['keep', 'system', 'local_command'], ['retitle', side.SIDE_FORK.name]],
    'the rename\'s custom-title record comes after what it printed, as Claude Code writes them');
});

test('claude-deny-box-lit judges where the focus lands only once the page holds the focus again', () => {
  const src = source('claude-deny-box-lit.js');
  const body = src.slice(src.indexOf('const comeBack = async (how) => {'), src.indexOf('const windowFocus = async'));
  assert.ok(body.length > 0, 'comeBack is there');
  assert.match(body, /return read\(\(r\) => r\.hasFocus,/, 'the card it hands on is read with the page holding the focus');
  assert.doesNotMatch(body, /return read\(\(\) => true\)/, 'not whatever the card is when the wait for the focus ends');
});
