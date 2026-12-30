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
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const CSS = chatText.style();
const PAGE = chatText.script();

function pageHtml(engine) {
  const { ChatPanel } = require('../../src/ui/chat-panel');
  const uri = (p) => ({ fsPath: p });
  return ChatPanel.prototype.html.call({ vscode: { Uri: { joinPath: (b, ...q) => uri(path.join(b.fsPath, ...q)) } }, extensionUri: uri(ROOT),
    conversation: { engine, cwd: '' }, parentOf: () => null }, { asWebviewUri: (u) => `x://${u.fsPath}`, cspSource: 'x:' }, uri('/none'), uri('/none'), uri('/none'));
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
  assert.deepEqual(declsOf('#welcome:has(> #learn:not([hidden])) .welcome-words > .wordmark'), { 'margin-bottom': '20px' }, '20px over Learn Claude Code, as the panel leaves over its checklist');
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
    'body[data-look="panel"] #pageHead': { height: '31px' },
    'body[data-look="panel"] #bottom': { 'padding-bottom': '8px' },
    'body[data-look="panel"] #welcome': { bottom: 'calc(var(--box-h, calc(var(--float-h, var(--fade)) - var(--fade))) + 8px)' },
    'body[data-look="panel"] #composer :is(#input, .input-marks)': { 'padding-top': '6px', 'padding-bottom': '8px' },
    'body[data-look="panel"] #composer #input': { 'min-height': '0', 'max-height': 'calc(36vh + 14px)' },
    'body[data-look="panel"] #composer #input:placeholder-shown + .input-hint': { top: '6px' },
  });
  /* Over the rows' spacing, which comes later. */
  const rows = fs.readFileSync(path.join(ROOT, 'media', 'claude-composer-rows.css'), 'utf8');
  assert.match(rows, /\nbody\[data-look="panel"\] #input \{\n\s*padding-top: 12px;/);
  assert.equal(declsOf('#pageHead').height, '35px');
});

test("the window test's account of where the Claude Code panel puts its empty page's wordmark gives what the panel showed", () => {
  const { panelShortLayout } = require('../../../test/vscode/chat/lib/agent-logos.js');
  /* Measured on the Claude Code panel's new look, Dark 2026, its chat text 13px, three recent sessions (a list 109.6px
     high), with nothing over its column: the page's size, the column's top, the message box's top, then the wordmark's
     top and whether the list showed. The last has sixteen lines in the box. */
  const seen = [[393, 799, 35, 707.5, 305.0, true], [393, 467, 35, 375.5, 155.6, true], [393, 425, 35, 333.5, 136.8, true], [393, 384, 35, 292.5, 109.1, true],
    [393, 300, 31, 224.5, 96.3, false], [393, 217, 31, 141.5, 54.8, false], [541, 384, 35, 292.5, 109.1, true], [393, 799, 35, 439.4, 256.0, true]];
  for (const [vw, vh, top, boxTop, mark, list] of seen) {
    const got = panelShortLayout({ top, boxTop, vh, vw, chatFs: 13, above: 0, late: 0, cell: 3, list: 109.6 });
    assert.ok(Math.abs(got.top - mark) <= 0.1, `${vw}x${vh}, box at ${boxTop}: ${got.top}, the panel's ${mark}`);
    assert.equal(got.list, list, `${vw}x${vh}: the list`);
    assert.equal(got.mark, true, `${vw}x${vh}: the wordmark`);
  }
  /* A page so short that the wordmark's row has no room either: it goes too, as the panel's flex lines have it. */
  assert.deepEqual([34, 34.8, 36].map((h) => panelShortLayout({ top: 31, boxTop: 31 + 16 + 20 + h + 8, vh: 217, vw: 393, chatFs: 13, above: 0, late: 0, list: 109.6 }).mark), [false, true, true]);
});

test("the window test brings a short empty page within a pixel of each height from the groups' pixels, where scaling the share by the page's height goes back and forth past 300", () => {
  const { groupShare } = require('../../../test/vscode/chat/lib/agent-logos.js');
  /* A left column of editor groups 831px high, cut into whole pixels, as in a 1440 by 900 window on Linux; each page is
     its group less the header over it, the pages of these four groups as measured there. */
  const HIGH = 831;
  const MEASURED = { 277: 245, 339: 308, 330: 298, 333: 302 };
  const pageOf = (g) => MEASURED[g] ?? g - 32;
  /* The step's tries, each share from the last (next), until the page is within a pixel of `want`: the pages got. */
  const fit = (next, want) => {
    let part = Math.min(0.95, want / 900);
    const pages = [];
    for (let i = 0; i < 10; i++) {
      const g = Math.round(part * HIGH);
      pages.push(pageOf(g));
      if (Math.abs(pages[i] - want) <= 1) break;
      part = next(part, want, pages[i], [[53, 36, 393, g], [53, 36 + g, 393, HIGH - g], [446, 36, 989, HIGH]]);
    }
    return pages;
  };
  for (const want of [425, 384, 300, 217]) {
    const pages = fit(groupShare, want);
    assert.ok(pages.length <= 3 && Math.abs(pages[pages.length - 1] - want) <= 1, `${want}: ${pages}`);
  }
  assert.deepEqual(fit((part, want, page) => Math.min(0.98, Math.max(0.05, part * want / page)), 300), [245, 308, 298, 302, 298, 302, 298, 302, 298, 302],
    'the share scaled by the page\'s height, which scales the header over it too');
});
