// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An empty page on a page too short for it, as the Claude Code panel's new look lays its own out: the room over the
 * words goes first, then the words (the wordmark keeps its place, the line or Recent sessions under it is cut away
 * whole), then the room kept at the foot for the panel's pixel figure.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

function pageHtml(engine) {
  const { ChatPanel } = require('../../src/ui/chat-panel');
  const uri = (p) => ({ fsPath: p });
  return ChatPanel.prototype.html.call({ vscode: { Uri: { joinPath: (b, ...q) => uri(path.join(b.fsPath, ...q)) } }, extensionUri: uri(ROOT),
    conversation: { engine, cwd: '' } }, { asWebviewUri: (u) => `x://${u.fsPath}`, cspSource: 'x:' }, uri('/none'), uri('/none'), uri('/none'));
}

/* The declarations of the rules of chat.css whose selector is `sel` exactly, a later rule's over an earlier one's, each
   value with its runs of white space made one space. */
function declsOf(sel) {
  const out = {};
  const open = `\n${sel} {\n`;
  for (let i = CSS.indexOf(open); i >= 0; i = CSS.indexOf(open, i + 1)) {
    const body = CSS.slice(i + open.length, CSS.indexOf('\n}', i)).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const part of body.split(';')) {
      const m = /^\s*([-\w]+)\s*:\s*([\s\S]+?)\s*$/.exec(part);
      if (m) out[m[1]] = m[2].replace(/\s+/g, ' ');
    }
  }
  return out;
}

test("every agent's empty page holds its wordmark and the line or Recent sessions under it in one block, Learn Claude Code after it", () => {
  for (const engine of ['claude', 'codex', 'opencode']) {
    const html = pageHtml(engine);
    const w = (/\n<div id="welcome">[^\n]*\n/.exec(html) || [''])[0];
    assert.match(w, /^\n<div id="welcome"><div class="welcome-words"><div class="wordmark">[\s\S]*?<\/div><p>[^<]*<\/p><div id="recent" hidden><\/div><\/div><div id="learn" hidden><\/div><template id="agentMarks">/,
      `${engine}: ${w.slice(0, 120)}`);
  }
});

test('the words give way after the room over them, in columns as wide as the page, so that a list with no room goes off the page\'s side whole; the wordmark stands in the middle of what is left', () => {
  assert.deepEqual(declsOf('#welcome > .welcome-words'), {
    flex: '0 100000000 auto', 'min-height': '0', 'align-self': 'stretch', display: 'flex', 'flex-direction': 'column', 'flex-wrap': 'wrap',
    'justify-content': 'center', 'align-content': 'flex-start', 'align-items': 'center', gap: '0', overflow: 'clip',
  });
  assert.deepEqual(declsOf('#welcome > .welcome-words::before'), { content: '""', width: '100%' }, 'the first column as wide as the page');
  assert.deepEqual(declsOf('#welcome > .welcome-words::after'), { content: '""', height: '1px' }, 'a 1px end that goes before the list');
  assert.deepEqual(declsOf('#welcome > .welcome-words:focus-within'), { 'flex-shrink': '0' }, 'whole while a row has the focus');
  /* The room over the words is the first to give way, as before. */
  assert.match(declsOf('#welcome::before').flex, /^0 1000000000000 /);
  assert.deepEqual(declsOf('#welcome .welcome-words.has-recent > p'), { display: 'none' });
  /* The wordmark's row takes the room of the panel's wordmark and the 14px under it; the list is 10px under that. */
  assert.deepEqual(declsOf('#welcome .welcome-words > .wordmark'), { 'margin-bottom': 'calc(min(var(--vscode-chat-font-size, 13px) * 1.6, 11vw) + 14px - var(--wordmark))' });
  assert.deepEqual(declsOf('#welcome:has(> #learn:not([hidden])) .welcome-words > .wordmark'), { 'margin-bottom': '6px' }, 'Learn Claude Code keeps its own');
  assert.deepEqual(declsOf('#welcome .welcome-words > #recent'), { 'margin-top': '10px' });
  assert.equal(declsOf('#welcome .wordmark')['--wordmark'], '24px');
  /* At the chat's 13px: 20.8px and 14px for the wordmark, 10px, the three rows' 109.6px and the 1px end, as the panel's. */
  assert.equal(Math.round((Math.min(13 * 1.6, 0.11 * 393) + 14 + 10 + 109.6 + 1) * 10) / 10, 155.4);
  assert.deepEqual(declsOf('#welcome:has(> #learn:not([hidden])) .welcome-words > :is(p, #recent)'), { display: 'none' });
});

/* The room at the foot, worked out as the rule has it: the page `vw` wide, the chat's text `fs` px, a cell `cell` px. */
const footRoom = (vw, fs = 13, cell = 3) => Math.min(Math.max(0, (fs * 52 - vw) * 999), cell * 8 - 4);

test("the empty page keeps room at its foot for the panel's pixel figure, 8 cells less 4px, the last to give way, none on a page 52 times the text size wide or with Learn Claude Code", () => {
  assert.deepEqual(declsOf('#welcome::after'), {
    content: '""', flex: '0 10000 clamp(0px, (var(--vscode-chat-font-size, 13px) * 52 - 100vw) * 999, calc(var(--cell, 3px) * 8 - 4px))', 'margin-top': '-12px',
  });
  assert.deepEqual(declsOf('#welcome:has(> #learn:not([hidden]))::after'), { 'flex-basis': '0px' });
  assert.deepEqual([393, 541, 675, 676, 900].map((w) => footRoom(w)), [20, 20, 20, 0, 0]);
  assert.equal(footRoom(393, 16), 20);
  assert.equal(footRoom(800, 16), 20, 'a larger text keeps it on a wider page');
  /* List bottom to box top on a page that fits it all: the 1px end, the room and the column's 8px padding. */
  assert.equal(1 + footRoom(393) + parseFloat(declsOf('#welcome').padding.split(' ')[0]), 29);
});

test("the page gives the empty page the figure's cell, 3px rounded to the screen's pixels as the panel rounds its own", () => {
  const m = /const dpr = window\.devicePixelRatio \|\| 1;\n\s*putVar\(welcomeEl, '--cell', `\$\{(Math\.max\(1, Math\.ceil\(3 \* dpr - 0\.5\)\) \/ dpr)\}px`\);/.exec(PAGE);
  assert.ok(m, 'floatH writes --cell');
  const cell = new Function('dpr', `return ${m[1]};`);
  assert.deepEqual([1, 1.25, 1.5, 2, 3].map((d) => Math.round(cell(d) * 1000) / 1000), [3, 3.2, 2.667, 3, 3]);
  const at = PAGE.indexOf('const floatH = () => {');
  assert.ok(at > 0 && PAGE.indexOf("putVar(welcomeEl, '--cell'", at) > at && PAGE.indexOf("putVar(welcomeEl, '--cell'", at) < PAGE.indexOf('\n  };\n', at), 'inside floatH, which runs as the page is resized');
});

/* The rules of chat.css's `@media (max-height: 350px)` block, by selector. */
function shortRules() {
  const at = CSS.indexOf('\n@media (max-height: 350px) {\n');
  assert.ok(at > 0, 'a block for a page at most 350px high');
  const body = CSS.slice(at, CSS.indexOf('\n}\n', CSS.indexOf('\n  }\n', at) + 1) + 2);
  const out = {};
  for (const m of body.matchAll(/\n {2}([^\n{]+) \{\n([\s\S]*?)\n {2}\}/g)) {
    out[m[1]] = Object.fromEntries(m[2].split(';').map((x) => /^\s*([-\w]+)\s*:\s*([\s\S]+?)\s*$/.exec(x)).filter(Boolean).map((x) => [x[1], x[2]]));
  }
  return out;
}

test("on a page at most 350px high a Claude Code or OpenCode page's header and message box take less room, as the panel's, and the empty page's words keep their room over the box", () => {
  assert.deepEqual(shortRules(), {
    'body:not([data-agent="Codex"]) #pageHead': { height: '31px' },
    'body:not([data-agent="Codex"]) #bottom': { 'padding-bottom': '8px' },
    'body:not([data-agent="Codex"]) #welcome': { bottom: 'calc(var(--box-h, calc(var(--float-h, var(--fade)) - var(--fade))) + 8px)' },
    'body:not([data-agent="Codex"]) #composer :is(#input, .input-marks)': { 'padding-top': '6px', 'padding-bottom': '8px' },
    'body:not([data-agent="Codex"]) #composer #input': { 'min-height': '0', 'max-height': 'calc(36vh + 14px)' },
    'body:not([data-agent="Codex"]) #composer #input:placeholder-shown + .input-hint': { top: '6px' },
  });
  /* Over the rows' spacing, which comes later. */
  const rows = fs.readFileSync(path.join(ROOT, 'media', 'claude-composer-rows.css'), 'utf8');
  assert.match(rows, /\nbody:not\(\[data-agent="Codex"\]\) #input \{\n\s*padding-top: 12px;/);
  assert.equal(declsOf('#pageHead').height, '35px');
});
