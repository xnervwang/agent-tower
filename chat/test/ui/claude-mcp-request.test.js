// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for two things a Claude Code conversation's page draws as the Claude Code panel's new look does (media/chat.js,
 * media/chat.css): an MCP call's input folds under Request at the right of its row once the call has a result, and
 * shows nowhere before; and a reply's table box starts 0.6em under a paragraph and 0.45em under a heading.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { el, fire } = require('./codex-fake-page.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
/* The page's function `name`, up to the closing brace at its own indent. */
const fnSrc = (name) => {
  const m = new RegExp(`\\n( *)function ${name}\\([^)]*\\) \\{\\n[\\s\\S]*?\\n\\1\\}\\n`).exec(PAGE);
  assert.ok(m, `function ${name} in chat.js`);
  return m[0];
};
const line = (re) => { const m = re.exec(PAGE); assert.ok(m, String(re)); return m[0]; };

/* The page's Request, run on a fake row: requestFold builds it, paintRequest paints it, and `fill` draws the row again
   as the page does, keeping whether its input box shows (`inShows`) and how often it was drawn. */
function page() {
  const make = new Function('el', `
    const thoughtCaret = () => el('svg', 'thought-caret');
    const drawn = { fills: 0, inShows: null };
    let mcp = true;
    ${line(/\n {2}const foldsRequest = [^\n]*\n/)}${line(/\n {2}const REQUEST_SERVER_WORDS = [^\n]*\n/)}${fnSrc('requestLabel')}${fnSrc('requestFold')}${fnSrc('paintRequest')}
    function fill(entry, item) { drawn.fills++; drawn.inShows = paintRequest(entry, item, mcp); }
    return {
      requestLabel,
      row(item) {
        const entry = { el: el('div', 'tool tl'), item };
        entry.reqFold = requestFold(entry);
        fill(entry, item);
        return entry;
      },
      fill: (entry, item) => { entry.item = item; fill(entry, item); },
      setMcp: (on) => { mcp = on; },
      drawn,
    };`);
  return make(el);
}
const call = (over = {}) => ({ kind: 'tool', name: 'mcp__importer__import_details', input: '{\n  "statement": "oct"\n}', state: 'done', result: 'Imported 12 rows', ...over });

test('Request names the call for a screen reader as the Claude Code panel does: the tool\'s own name, then its server\'s in brackets', () => {
  const { requestLabel } = page();
  assert.equal(requestLabel('mcp__importer__import_details'), 'Request, import_details (Importer)');
  assert.equal(requestLabel('mcp__github__create_pull_request'), 'Request, create_pull_request (GitHub)');
  assert.equal(requestLabel('mcp__my_ai_tools__run'), 'Request, run (My AI Tools)', 'each part of the server\'s name capitalised');
  assert.equal(requestLabel('mcp__claude-in-chrome__navigate'), 'Request, navigate (Claude in Chrome)');
  assert.equal(requestLabel('mcp__claude_ai_Gmail__search_threads'), 'Request, search_threads (Claude AI Gmail)');
  assert.equal(requestLabel('mcp__docs__a__b'), 'Request, a__b (Docs)', 'a tool name with __ in it');
  assert.equal(requestLabel('mcp__lone'), 'Request, Lone', 'a server without a tool');
});

test('once an MCP call has its result its input is folded under Request, a button that says it is folded and names the call', () => {
  const p = page();
  const row = p.row(call());
  assert.equal(p.drawn.inShows, false, 'the input box does not show');
  assert.equal(row.reqFold.hidden, false);
  assert.equal(row.reqFold.getAttribute('role'), 'button');
  assert.equal(row.reqFold.tabIndex, 0, 'reached with Tab');
  assert.equal(row.reqFold.getAttribute('aria-expanded'), 'false');
  assert.equal(row.reqFold.getAttribute('aria-label'), 'Request, import_details (Importer)');
  assert.equal(row.reqFold.textContent, 'Request', 'the word, then the caret');
  assert.equal(row.reqFold.children[0].getAttribute('aria-hidden'), 'true', 'a screen reader hears its name, not the word twice');
  assert.equal(row.reqFold.children[0].children[0].className, 'thought-caret', 'the new look\'s caret');
  assert.equal(row.el.classList.contains('req-open'), false);
  assert.equal(row.el.classList.contains('mcp-bare'), false);
  const failed = p.row(call({ state: 'error', result: 'No such statement' }));
  assert.equal(failed.reqFold.hidden, false, 'a call that failed has its result too');
  assert.equal(p.drawn.inShows, false);
});

test('a click on Request shows the input under the row and a second click folds it, without opening or closing the row', () => {
  const p = page();
  const row = p.row(call());
  const fills = p.drawn.fills;
  const click = fire(row.reqFold, 'click');
  assert.equal(click.stopped, true, 'the row under it does not take the click');
  assert.equal(p.drawn.fills, fills + 1, 'the row is drawn again');
  assert.equal(p.drawn.inShows, true, 'the input box shows');
  assert.equal(row.reqFold.getAttribute('aria-expanded'), 'true');
  assert.equal(row.el.classList.contains('req-open'), true);
  fire(row.reqFold, 'click');
  assert.equal(p.drawn.inShows, false, 'folded again');
  assert.equal(row.reqFold.getAttribute('aria-expanded'), 'false');
  assert.equal(row.el.classList.contains('req-open'), false);
});

test('Enter or Space on Request shows or folds the input, a held key once, other keys left to the page', () => {
  const p = page();
  const row = p.row(call());
  const enter = fire(row.reqFold, 'keydown', { key: 'Enter' });
  assert.deepEqual([enter.prevented, enter.stopped, p.drawn.inShows], [true, true, true], 'Enter opens it and is not the row\'s Enter');
  const held = fire(row.reqFold, 'keydown', { key: 'Enter', repeat: true });
  assert.deepEqual([held.prevented, held.stopped, p.drawn.inShows], [true, true, true], 'a key held down does not fold it again');
  const space = fire(row.reqFold, 'keydown', { key: ' ' });
  assert.deepEqual([space.prevented, p.drawn.inShows], [true, false], 'Space folds it');
  const tab = fire(row.reqFold, 'keydown', { key: 'Tab' });
  assert.deepEqual([tab.prevented, tab.stopped, p.drawn.inShows], [false, false, false]);
  assert.equal(fire(row.reqFold, 'mousedown', { detail: 2 }).prevented, true, 'a double click selects nothing');
  assert.equal(fire(row.reqFold, 'mousedown', { detail: 1 }).prevented, false);
});

test('Request stays open while the call\'s input stays the same, and is folded for an input that changed', () => {
  const p = page();
  const row = p.row(call());
  fire(row.reqFold, 'click');
  p.fill(row, call({ result: 'Imported 12 rows.' }));
  assert.equal(p.drawn.inShows, true, 'drawn again with the same input');
  p.fill(row, call({ input: '{\n  "statement": "nov"\n}' }));
  assert.equal(p.drawn.inShows, false, 'another input starts folded');
  assert.equal(row.reqFold.getAttribute('aria-expanded'), 'false');
});

test('before its result an MCP call shows no input and its row does not open, unless it printed something', () => {
  const p = page();
  const running = p.row(call({ state: 'running', result: '' }));
  assert.equal(p.drawn.inShows, false, 'no input, as on the panel');
  assert.equal(running.reqFold.hidden, true, 'no Request yet');
  assert.equal(running.el.classList.contains('mcp-bare'), true, 'nothing under its row');
  const printed = p.row(call({ state: 'running', result: 'step 1 of 3' }));
  assert.equal(p.drawn.inShows, false);
  assert.equal(printed.el.classList.contains('mcp-bare'), false, 'what it printed shows under it');
  const stopped = p.row(call({ state: 'aborted', result: '' }));
  assert.equal(stopped.reqFold.hidden, true, 'a call stopped before its result has none');
  assert.equal(stopped.el.classList.contains('mcp-bare'), true);
  p.fill(running, call());
  assert.equal(running.el.classList.contains('mcp-bare'), false, 'its result comes');
  assert.equal(running.reqFold.hidden, false);
});

test('an MCP call whose input has no field has no Request and shows no input', () => {
  const p = page();
  for (const input of ['{}', '', '"just words"', '[\n  1\n]']) {
    const row = p.row(call({ input }));
    assert.equal(row.reqFold.hidden, true, JSON.stringify(input));
    assert.equal(p.drawn.inShows, false, JSON.stringify(input));
  }
  const cut = p.row(call({ input: '{\n  "rows": "' + 'x'.repeat(40) }));
  assert.equal(cut.reqFold.hidden, false, 'an input the view model cut short still has its fields');
});

test('the editor\'s own server\'s calls, a chart and any other call keep their input box as before, with no Request', () => {
  const p = page();
  for (const name of ['mcp__claude-vscode__executeCode', 'mcp__easel__chart']) {
    const row = p.row(call({ name }));
    assert.equal(p.drawn.inShows, true, name);
    assert.equal(row.reqFold.hidden, true, name);
    assert.equal(row.el.classList.contains('mcp-bare'), false, name);
    p.row(call({ name, state: 'running', result: '' }));
    assert.equal(p.drawn.inShows, true, `${name} while it runs`);
  }
  p.setMcp(false);
  const other = p.row(call({ name: 'Read', input: '{\n  "file_path": "/w/a.ts"\n}' }));
  assert.equal(p.drawn.inShows, true, 'not an MCP call\'s row');
  assert.equal(other.reqFold.hidden, true);
  assert.equal(other.el.classList.contains('req-open') || other.el.classList.contains('mcp-bare'), false);
});

test('the page puts Request after the row\'s state on a Claude Code page and lets it decide whether an MCP call\'s input shows', () => {
  assert.match(PAGE, /entry\.head\.append\(entry\.name, entry\.summary, entry\.dir, entry\.from, entry\.state, el\('span', 'chev'\)[^\n]*\n(?:\s*\/\*[^\n]*\*\/\n)?\s*if \(NEW_LOOK && AGENT === 'Claude Code'\) \{\n\s*entry\.reqFold = requestFold\(entry\);\n\s*entry\.state\.after\(entry\.reqFold\);\n\s*\}/,
    'built with the row, only on a Claude Code page');
  assert.match(PAGE, /entry\.inBox\.hidden = prompt != null \? !prompt : [^\n]*\n(?:\s*\/\*[^\n]*\*\/\n)?\s*if \(!paintRequest\(entry, item, mcp\)\) entry\.inBox\.hidden = true;/,
    'after the input box is otherwise decided, for the row ownRow marks an MCP call\'s');
  assert.match(PAGE, /if \(entry\.reqFold\) \{\n\s*entry\.head\.addEventListener\('click', \(e\) => \{\n\s*if \(entry\.el\.classList\.contains\('mcp-bare'\) && !\(e\.target\.closest && e\.target\.closest\('a\[href\], \.file-link'\)\)\) e\.stopPropagation\(\);/,
    'a row with nothing under it does not open, its links still work');
  assert.match(PAGE, /if \(oneLine\) \{ entry\.head\.title = ''; entry\.head\.removeAttribute\('aria-expanded'\); \}\n(?:[^\n]*\n){0,2}?\s*if \(entry\.el\.classList\.contains\('mcp-bare'\)\) \{ entry\.head\.title = ''; entry\.head\.removeAttribute\('aria-expanded'\); \}\n\s*else if \(entry\.reqFold && !entry\.reqFold\.hidden\) entry\.head\.title = entry\.open \? 'Hide the result' : 'Show the result';/,
    'such a row says nothing of opening; one with Request opens only its result');
});

test('Request is small and quiet after the state, shows with the row\'s box, its caret turning down while the input shows', () => {
  assert.match(CSS, /body \.tool-head > \.tool-request \{\n\s*flex: none;\n\s*order: 5;\n\s*font-size: var\(--small\);[\s\S]*?color: var\(--at-ink-quiet, var\(--muted\)\);\n\s*cursor: pointer;\n\s*user-select: none;/);
  assert.match(CSS, /body \.tool:not\(\.open\) > \.tool-head > \.tool-request \{\n\s*display: none;/, 'not on a closed row');
  assert.match(CSS, /body \.tool-head > \.tool-request:hover > \.tool-request-words \{\n\s*text-decoration: underline;/);
  assert.match(CSS, /body \.tool-head > \.tool-request:focus-visible \{\n\s*outline: var\(--at-focus-outline, 1px solid var\(--vscode-focusBorder\)\);/);
  assert.match(CSS, /body \.tool-head > \.tool-request\[aria-expanded="true"\] \.thought-caret \{\n\s*transform: rotate\(90deg\);/);
  assert.match(CSS, /body \.tool\.mcp-bare > \.tool-head \.chev,\nbody \.tool\.mcp-bare > \.tool-body,\nbody \.tool\.mcp-row > \.tool-body:not\(:has\(> :not\(\[hidden\]\)\)\) \{\n\s*display: none;/,
    'no arrow and no box before the result, no empty box after it');
  assert.match(CSS, /body \.tool\.mcp-bare > \.tool-head \{\n\s*cursor: default;/);
});

test('on a Claude Code or OpenCode page a reply\'s table box starts 0.6em under a paragraph and 0.45em under a heading, as the panel\'s does', () => {
  assert.match(CSS, /body \.md :is\(p, h1, h2, h3, h4, h5, h6\):has\(\+ \.md-table\.boxed\) \{\n\s*margin-bottom: 0;/, 'the line above keeps no room of its own under it');
  assert.match(CSS, /body \.md p \+ \.md-table\.boxed \{\n\s*margin-top: 0\.6em;/);
  assert.match(CSS, /body \.md :is\(h1, h2, h3, h4, h5, h6\) \+ \.md-table\.boxed \{\n\s*margin-top: 0\.45em;/);
  assert.match(CSS, /body \.md \.md-table\.boxed \{[^}]*margin: 0\.85em 0 4px;/, 'after anything else as before');
  assert.match(PAGE, /const box = el\('div', AGENT !== 'Codex' \? 'md-table boxed' : 'md-table'\);/, 'a Claude Code or OpenCode page\'s table is in that box, not a Codex one\'s');
});
