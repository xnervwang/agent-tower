// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a row that throws while the page draws it. On a Codex page, as Codex's own page handles one: the turn shows
 * "This turn couldn't render" with Try again in its place, the other turns and the rest of the update are drawn, and
 * Try again draws the rows that threw anew where they were. On a Claude Code or OpenCode page, as the Claude Code
 * panel's new look handles a part it could not show: only that row is replaced, by Something went wrong, Couldn't show
 * this part. and the error, and it is drawn anew when it changes.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const PAGE = fs.readFileSync(path.join(__dirname, '../../media/chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(__dirname, '../../media/chat.css'), 'utf8');
const body = (name) => {
  const m = new RegExp(`function ${name}\\(([^)]*)\\) \\{([\\s\\S]*?)\\n  \\}\\n`).exec(PAGE);
  assert.ok(m, name);
  return m[2];
};

test('the rows of one turn go together, and a row in no turn on its own', () => {
  assert.equal(P.turnKey({ id: 'a', turn: 't1' }), P.turnKey({ id: 'b', turn: 't1' }));
  assert.notEqual(P.turnKey({ id: 'a', turn: 't1' }), P.turnKey({ id: 'a', turn: 't2' }));
  assert.notEqual(P.turnKey({ id: 'a', turn: null }), P.turnKey({ id: 'b', turn: null }));
  assert.equal(P.turnKey({ id: 'a', turn: 0 }), P.turnKey({ id: 'b', turn: 0 }), 'a turn numbered 0 is a turn');
});

test('a row that throws while drawn breaks only its turn, and the update goes on', () => {
  const up = body('upsert');
  assert.match(up, /try \{[\s\S]*entry = create\(item\);[\s\S]*fill\(entry, item\);\n\s*\} catch \(err\) \{\n\s*turnBroke\(item, err\);\n\s*return;\n\s*\}/,
    'creating or filling the row');
  assert.match(up, /if \(brokenTurns\.has\(brokenKey\(item\)\)\) hideTurn\(brokenKey\(item\)\);/, 'a later row of a broken turn is hidden too');
  const draw = body('drawEntry');
  assert.match(draw, /try \{[\s\S]*renderMarkdown\(e\.body, e\.text, open\);[\s\S]*\} catch \(err\) \{\n\s*turnBroke\(e\.item, err\);\n\s*return;\n\s*\} finally \{\n\s*convLinksHere = AGENT !== 'Codex';\n\s*filesSeen = null;\n\s*linksSeen = null;\n\s*\}/,
    'drawing a reply, which leaves the links it was gathering');
});

test('the card says This turn couldn\'t render, and Try again draws the rows that threw where they were', () => {
  const broke = body('turnBroke');
  assert.match(broke, /el\('button', 'error-act turn-broken-again', 'Try again'\)/);
  assert.match(broke, /again\.addEventListener\('click', \(\) => retryTurn\(key\)\);/);
  assert.match(broke, /card\.append\(el\('span', 'turn-broken-words', "This turn couldn't render"\), again\);/);
  assert.match(broke, /card\.setAttribute\('role', 'alert'\);/);
  assert.match(broke, /if \(item\) broken\.failed\.set\(item\.id, item\);\n\s*hideTurn\(key\);/);
  const hide = body('hideTurn');
  assert.match(hide, /for \(const e of rows\) e\.el\.classList\.add\('turn-hidden'\);/);
  assert.match(hide, /if \(first\) first\.el\.before\(broken\.card\);/, 'in the turn\'s place');
  const retry = body('retryTurn');
  assert.match(retry, /brokenTurns\.delete\(key\);\n\s*broken\.card\.remove\(\);/);
  assert.match(retry, /e\.el\.classList\.remove\('turn-hidden'\);/);
  assert.match(retry, /for \(const item of broken\.failed\.values\(\)\) redrawRow\(item\);/);
  assert.match(retry, /scheduleRender\(e\);/, 'its replies drawn again');
  const redraw = body('redrawRow');
  assert.match(redraw, /nodes\.delete\(item\.id\);[\s\S]*upsert\(item\);/, 'the row made anew');
  assert.match(redraw, /ordered\.splice\(index, 0, now\);/, 'at its place among the rows');
  assert.match(redraw, /place\.parent\.insertBefore\(now\.el, place\.next\);/, 'and on the page');
  assert.match(CSS, /\.turn-hidden \{\n\s*display: none !important;\n\}/);
  assert.match(CSS, /\.turn-broken \{\n\s*display: flex;/);
});

test('on a Claude Code or OpenCode page only the row that threw is replaced, as the Claude Code panel replaces a part, until it changes', () => {
  assert.match(PAGE, /const brokenKey = \(item\) => \(AGENT === 'Codex' \? P\.turnKey\(item\) : `row:\$\{item \? item\.id : ''\}`\);/,
    'a Codex page keeps the whole turn, the others the row');
  const broke = body('turnBroke');
  assert.match(broke, /const key = brokenKey\(item\);/);
  assert.match(broke, /if \(AGENT === 'Codex'\) \{\n\s*const again = el\('button', 'error-act turn-broken-again', 'Try again'\);/, 'Try again on a Codex page only');
  assert.match(broke, /card\.classList\.add\('part-broken'\);\n\s*card\.append\(icon\('error'\), el\('div', 'part-broken-head', 'Something went wrong'\), el\('div', 'part-broken-what', "Couldn't show this part\."\),\n\s*el\('div', 'part-broken-rule'\), el\('code', 'part-broken-why', `Error rendering content: \$\{\(err && err\.message\) \|\| 'Unknown'\}`\)\);/,
    "the Claude Code panel's words, with the error");
  assert.match(body('hideTurn'), /const rows = ordered\.filter\(\(e\) => e\.item && brokenKey\(e\.item\) === key\);/);
  const up = body('upsert');
  assert.match(up, /^\s*\/\*[\s\S]*?\*\/\n\s*if \(AGENT !== 'Codex' && brokenTurns\.has\(brokenKey\(item\)\)\) \{\n\s*brokenTurns\.get\(brokenKey\(item\)\)\.failed\.set\(item\.id, item\);\n\s*retryTurn\(brokenKey\(item\)\);\n\s*return;\n\s*\}/,
    'a change to the row draws it anew, from what it is now');
  assert.match(CSS, /\.turn-broken\.part-broken \{\n\s*display: block;\n\s*margin: 1em;\n\s*padding: 0;\n\s*border: none;/);
  assert.match(CSS, /\.part-broken > \.codicon \{\n\s*font-size: 3em;\n\s*color: var\(--vscode-errorForeground\);/);
});
