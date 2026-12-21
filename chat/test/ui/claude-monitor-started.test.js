// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the line in a started Monitor's OUT box on a Claude Code page (media/claude-monitor-started.js, its styles in
 * media/claude-monitor-started.css, its wiring in media/chat.js and src/ui/chat-panel.js), as the Claude Code panel's new
 * look draws it: Show output at the right while the watch runs, named after its description, opening the agent map on
 * the task's details, and hidden in its room once the watch ends; "Started in the background", opening the call's input
 * and what the program said in an editor; the task's id in the editor's font. And the room a log 700px wide or wider
 * gives a row's Open diff (media/claude-row-look.css), which a declined Edit's row needs to draw it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const MST = require('../../media/claude-monitor-started.js');
const { at } = require('./page-order');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = chatText.script();
const CSS = fs.readFileSync(path.join(MEDIA, 'claude-monitor-started.css'), 'utf8');
const PANEL = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'ui', 'chat-panel.js'), 'utf8');
const BEGAN = Object.freeze({ taskId: 'q4wz81kd', note: '5m timeout' });

/* Just enough of a document for paint(): elements with attributes, children, a parent and listeners. */
function fakeDoc() {
  const doc = {
    selection: null,
    defaultView: { getSelection: () => doc.selection },
    createElement(tag) {
      const node = {
        tagName: tag.toUpperCase(), ownerDocument: doc, attrs: new Map(), children: [], parentNode: null, className: '', listeners: {},
        setAttribute(k, v) { this.attrs.set(k, String(v)); },
        getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; },
        hasAttribute(k) { return this.attrs.has(k); },
        removeAttribute(k) { this.attrs.delete(k); },
        addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
        fire(type, extra = {}) {
          let stopped = false;
          const e = { type, target: this, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { stopped = true; }, ...extra };
          for (let n = this; n && !stopped; n = n.parentNode) for (const fn of n.listeners[type] || []) fn(e);
          return e;
        },
        append(...kids) { for (const k of kids) { if (typeof k !== 'string') k.parentNode = this; this.children.push(k); } },
        replaceChildren(...kids) { for (const c of this.children) if (typeof c !== 'string') c.parentNode = null; this.children = []; this.append(...kids); },
        contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; },
        set textContent(v) { this.replaceChildren(String(v)); },
        get textContent() { return this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
      };
      return node;
    },
  };
  return doc;
}
const find = (node, test) => {
  if (typeof node === 'string') return null;
  if (test(node)) return node;
  for (const c of node.children) { const f = find(c, test); if (f) return f; }
  return null;
};
const byClass = (node, cls) => find(node, (n) => n.className === cls);
const link = (pre) => find(pre, (n) => n.hasAttribute('data-output-link'));

test('Show output is named after the watch\'s description, else its command, cut as the panel cuts it', () => {
  assert.equal(MST.label('Ping localhost twice', 'ping -c 2 127.0.0.1'), 'Show output: Ping localhost twice');
  assert.equal(MST.label('  ', 'ping -c 2 127.0.0.1'), 'Show output: ping -c 2 127.0.0.1', 'its command when the description is blank');
  assert.equal(MST.label(undefined, undefined), '');
  const long = `${'d'.repeat(MST.LABEL_MOST - 1)}\u{1F600}tail`;
  assert.equal(MST.label(long, ''), `Show output: ${'d'.repeat(MST.LABEL_MOST - 1)}`, 'not between the halves of a character');
  assert.equal(MST.label('e'.repeat(MST.LABEL_MOST + 5), '').length, 'Show output: '.length + MST.LABEL_MOST);
});

test('the line says the words, how long it watches and the task\'s id, in that order', () => {
  const pre = fakeDoc().createElement('pre');
  MST.paint(pre, BEGAN, {});
  assert.equal(pre.textContent, 'Started in the background · 5m timeout · q4wz81kd');
  const words = byClass(pre, 'opens-said');
  assert.equal(words.textContent, MST.WORDS);
  assert.ok(words.hasAttribute('data-open-words'));
  assert.equal(byClass(pre, 'notice-id').textContent, 'q4wz81kd', 'its id in a span of its own');
  assert.equal(link(pre), null, 'no Show output for a watch never seen running');
  assert.equal(pre.getAttribute('tabindex'), '0', 'the box takes the focus');
  assert.equal(pre.getAttribute('aria-description'), MST.OPEN_HINT);
  const bare = fakeDoc().createElement('pre');
  MST.paint(bare, { taskId: 'q4wz81kd', note: '' }, {});
  assert.equal(bare.textContent, 'Started in the background · q4wz81kd', 'a watch whose time is not said');
});

test('Show output comes while the watch runs, and stays hidden in its room once it ends', () => {
  const pre = fakeDoc().createElement('pre');
  let shown = 0;
  MST.paint(pre, BEGAN, { live: true, said: 'Show output: Ping localhost twice', show: () => { shown++; } });
  const l = link(pre);
  assert.ok(l, 'Show output while the watch runs');
  assert.equal(pre.children[0], l, 'before the words, which float it to the right');
  assert.equal(l.getAttribute('data-output-link'), '');
  assert.equal(l.getAttribute('data-words'), MST.SHOW);
  const a = l.children[0];
  assert.equal(a.tagName, 'A');
  assert.equal(a.textContent, MST.SHOW);
  assert.equal(a.getAttribute('aria-label'), 'Show output: Ping localhost twice');
  const e = a.fire('click');
  assert.equal(shown, 1, 'a click shows the task');
  assert.ok(e.defaultPrevented, 'and does not follow the link');
  const words = byClass(pre, 'opens-said');
  MST.paint(pre, BEGAN, { live: false, said: 'Show output: Ping localhost twice', show: () => { shown++; } });
  assert.equal(link(pre), l, 'the same parts');
  assert.equal(byClass(pre, 'opens-said'), words);
  assert.equal(l.getAttribute('data-output-link'), 'gone', 'hidden once it ends');
  assert.equal(a.getAttribute('aria-label'), null, 'and nameless');
  assert.equal(a.getAttribute('tabindex'), '-1');
  a.fire('click');
  assert.equal(shown, 1, 'a hidden one does nothing');
});

test('the words, and Enter in the box, open the call\'s whole text; a click that ends a selection does not', () => {
  const doc = fakeDoc();
  const pre = doc.createElement('pre');
  let opened = 0;
  MST.paint(pre, BEGAN, { open: () => { opened++; } });
  const words = byClass(pre, 'opens-said');
  words.fire('click');
  assert.equal(opened, 1);
  doc.selection = { isCollapsed: false, anchorNode: words };
  words.fire('click');
  assert.equal(opened, 1, 'not one that ends a selection in them');
  doc.selection = null;
  const enter = pre.fire('keydown', { key: 'Enter' });
  assert.equal(opened, 2);
  assert.ok(enter.defaultPrevented);
  pre.fire('keydown', { key: ' ' });
  assert.equal(opened, 3, 'Space too');
  pre.fire('keydown', { key: 'Enter', repeat: true });
  assert.equal(opened, 3, 'not again while the key is held');
  byClass(pre, 'notice-id').fire('keydown', { key: 'Enter' });
  assert.equal(opened, 3, 'only Enter on the box itself');
  MST.clear(pre);
  assert.equal(pre.getAttribute('tabindex'), null, 'a box that no longer shows the line gives up the focus');
  assert.equal(pre.getAttribute('aria-description'), null);
  pre.fire('keydown', { key: 'Enter' });
  assert.equal(opened, 3);
});

test('a box written over by other words, or showing another line, is drawn again', () => {
  const pre = fakeDoc().createElement('pre');
  MST.paint(pre, BEGAN, {});
  const words = byClass(pre, 'opens-said');
  pre.textContent = 'Started in the background · 5m timeout · q4wz81kd';
  MST.paint(pre, BEGAN, {});
  assert.notEqual(byClass(pre, 'opens-said'), words, 'its parts again after the page wrote its text');
  MST.paint(pre, { taskId: 'q4wz81kd', note: 'persistent' }, {});
  assert.equal(pre.textContent, 'Started in the background · persistent · q4wz81kd');
  const later = fakeDoc().createElement('pre');
  MST.paint(later, BEGAN, { live: false });
  assert.equal(link(later), null);
  MST.paint(later, BEGAN, { live: true, said: 'x' });
  assert.ok(link(later), 'Show output once the watch is seen running');
});

test('the whole text is the input as JSON, a blank line and what the program said, as the panel opens it', () => {
  const input = JSON.stringify({ command: 'ping -c 2 127.0.0.1', description: 'Ping localhost twice', timeout_ms: 300000 });
  assert.equal(MST.wholeText(input, 'Monitor started (task q4wz81kd, ...).'),
    '{\n  "command": "ping -c 2 127.0.0.1",\n  "description": "Ping localhost twice",\n  "timeout_ms": 300000\n}\n\nMonitor started (task q4wz81kd, ...).');
  assert.equal(MST.wholeText({ command: 'x' }, 'r'), '{\n  "command": "x"\n}\n\nr', 'an input already read');
  assert.equal(MST.wholeText('not JSON', 'r'), 'r', 'what the program said alone without an input');
});

test('its styles are the panel\'s', () => {
  const rule = (sel) => {
    const i = CSS.indexOf(`${sel} {`);
    assert.ok(i >= 0, sel);
    return CSS.slice(i, CSS.indexOf('}', i));
  };
  const box = 'body[data-agent="Claude Code"] .tool .tool-out.started-line pre';
  assert.match(rule(box), /display: flow-root;/, 'the box holds the link that floats');
  assert.match(rule(`${box} .opens-said`), /cursor: pointer;\n\s*text-decoration: underline color-mix\(in srgb, currentColor 75%, transparent\);\n\s*text-underline-offset: 2px;/);
  assert.match(rule(`${box} .opens-said:hover`), /color: var\(--cc-primary\);/);
  assert.match(rule(`body[data-agent="Claude Code"]:not(.vscode-high-contrast) .tool .tool-out.started-line pre:not(:focus-visible) > [data-output-link=""] + .opens-said:not(:hover)`), /text-decoration: none;/,
    'not underlined while Show output runs');
  assert.match(rule(`body.vscode-high-contrast[data-agent="Claude Code"] .tool .tool-out.started-line pre .opens-said`), /color: var\(--cc-primary\);\n\s*text-decoration-color: currentColor;/);
  assert.match(rule(`${box} > [data-output-link]`), /float: right;\n\s*white-space: nowrap;\n\s*user-select: none;\n\s*margin-left: 12px;/);
  assert.match(rule(`${box} > [data-output-link]::after`), /content: attr\(data-words\) \/ "";\n\s*visibility: hidden;/, 'its room from a hidden copy of its words');
  assert.match(rule(`${box} > [data-output-link] > a`), /position: absolute;\n\s*border-radius: 6px;\n\s*outline-offset: -2px;\n\s*color: var\(--cc-quiet\);\n\s*text-decoration: underline color-mix\(in srgb, currentColor 75%, transparent\);\n\s*text-underline-offset: 2px;\n\s*margin: -4px;\n\s*padding: 4px;/);
  assert.match(CSS, /> \[data-output-link\] > a:hover,\nbody\[data-agent="Claude Code"\] \.tool \.tool-out\.started-line pre > \[data-output-link\] > a:focus-visible \{\n\s*color: var\(--cc-primary\);/);
  assert.match(rule(`body.vscode-high-contrast[data-agent="Claude Code"] .tool .tool-out.started-line pre > [data-output-link] > a`), /color: var\(--cc-primary\);\n\s*text-decoration-color: currentColor;/);
  assert.match(rule(`${box} > [data-output-link="gone"]`), /visibility: hidden;/);
  assert.match(rule(`${box} .notice-id`), /font-family: var\(--vscode-editor-font-family, monospace\);\n\s*overflow-wrap: anywhere;/);
});

test('chat.js draws the line on a Claude Code page, and its links follow the background work', () => {
  assert.match(PAGE, /const MST = MR && window\.ClaudeMonitorStarted \? window\.ClaudeMonitorStarted : null;/, 'only where MR is, a Claude Code page');
  assert.match(PAGE, /setText\(entry, 'outShown', entry\.outPre, fold \? fold\.head : result\);\n\s*\}\n(?:\s*\/\*[^\n]*\*\/\n)?\s*if \(began && MST\) MST\.paint\(entry\.outPre, began, monitorLinks\(entry\)\);\n\s*else if \(MR && MST && entry\.outPre\) MST\.clear\(entry\.outPre\);/,
    'after showOutput wrote the line\'s words');
  assert.match(PAGE, /const taskOfRow = \(item\) => \(item && item\.id \? bgItems\.find\(\(b\) => b\.kind === 'shell' && b\.itemId === item\.id\) \|\| null : null\);/, 'a watch runs while the background work lists its row');
  assert.match(PAGE, /const live = !!taskOfRow\(it\);\n\s*if \(live\) liveMonitors\.add\(it\.id\); else liveMonitors\.delete\(it\.id\);\n\s*return \{\n\s*live, said,/);
  assert.match(PAGE, /open: \(\) => \{ if \(entry\.item\) api\.postMessage\(\{ type: 'openToolPart', itemId: entry\.item\.id, part: 'output', whole: true \}\); \},/);
  assert.match(PAGE, /function showTaskOf\(item\) \{\n\s*const b = taskOfRow\(item\);\n\s*if \(!b \|\| bgEl\.hidden\) return;\n\s*const task = agentMap \? listOf\(agentMap\.background\)\.find\(\(x\) => x\.kind === 'command' && x\.id === b\.id\) : null;\n\s*if \(MV\) \{ setMapView\(true\); paneMode = true; \}\n\s*bgEl\.open = true;\n\s*if \(task\) showDetail\(task\.key\);/,
    'Show output opens the map on the task\'s details');
  assert.match(PAGE, /\n\s*bgRows = rows;\n(?:\s*\/\*[\s\S]*?\*\/\n)?\s*if \(MST\) for \(const id of new Set\(\[\.\.\.liveMonitors, \.\.\.rows\]\)\) monitorLive\(nodes\.get\(id\)\);/, 'rows drawn running and rows that run now');
  assert.ok(at('claude-monitor-started.js') > at('claude-monitor-row.js') && at('claude-monitor-started.js') < at('chat.js'));
  assert.ok(at('claude-monitor-started.css') > at('claude-call-parts.css') && at('claude-call-parts.css') >= 0);
});

test('the extension opens the whole text of a started Monitor in an editor, wrapped, labelled as its output', () => {
  assert.match(PANEL, /const monitorStarted = require\('\.\.\/\.\.\/media\/claude-monitor-started\.js'\);/);
  assert.match(PANEL, /if \(text && msg\.whole === true && part === 'output'\) \{\n\s*openContent\(this\.vscode, \{ title: partTitle\(item\.name, 'output', engine\), text: monitorStarted\.wholeText\(item\.input, item\.result\), wraps: true,\n\s*named: true \}\)/,
    'in a tab titled just "Monitor output"');
});

test('on a log 700px wide or wider a row\'s Open diff has the button\'s height of room below the row, so that a row shorter than the button still draws it', () => {
  const css = fs.readFileSync(path.join(MEDIA, 'claude-row-look.css'), 'utf8');
  const at = css.indexOf('@container (min-width: 700px)');
  assert.ok(at > 0);
  const rule = 'body[data-look="panel"] .tool-head > .tool-act.tool-open-diff:not([hidden]) {';
  const i = css.indexOf(rule, at);
  assert.ok(i > at, 'the rule for a wide log');
  const body = css.slice(i, css.indexOf('}', i));
  assert.match(body, /bottom: -24px;/);
  assert.match(body, /position-visibility: no-overflow;/);
  assert.match(css.slice(0, at), /\.tool-head > \.tool-act:is\(\.tool-open-diff, \.tool-copy\):not\(\[hidden\]\) \{[^}]*height: 24px;/, 'the button\'s height');
});
