// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for how a Claude Code page draws the ends of work that ran in the background, and of a subagent's calls that
 * ended without failing, as the Claude Code panel's new look draws them from what Claude Code 2.1.351 sends and writes:
 *
 *   - a subagent's call the user stopped, declined or interrupted has the ring the panel draws for such a call for its
 *     dot, not the red dot of a failed one (media/claude-agent-steps.js step-halted, claude-agent-steps.css);
 *   - a command run in the background that failed says Failed at its row's right in a failed call's pill, and one whose
 *     end the transcript read back does not tell has a grey dot (media/chat.js bgFailed, backgroundEnd bg-unknown,
 *     claude-call-says.css), on a Claude Code page only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const AS = require('../../media/claude-agent-steps.js');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const STEPS_CSS = fs.readFileSync(path.join(MEDIA, 'claude-agent-steps.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
const SAYS_CSS = fs.readFileSync(path.join(MEDIA, 'claude-call-says.css'), 'utf8');

/* Just enough of a document for paintAll(): elements with classes, attributes, text and children. */
function fakeDoc() {
  const doc = { defaultView: null };
  doc.createElement = (tag) => {
    const n = {
      tagName: tag.toUpperCase(), ownerDocument: doc, kids: [], parentNode: null, attrs: new Map(), hidden: false, open: false, dataset: {}, title: '', _text: '',
      isConnected: false, offsetParent: null, style: { setProperty() {} }, classes: new Set(), listeners: {},
      get className() { return [...this.classes].join(' '); },
      set className(v) { this.classes = new Set(String(v).split(/\s+/).filter(Boolean)); },
      get classList() {
        const s = this;
        return { add: (...c) => c.forEach((x) => s.classes.add(x)), remove: (...c) => c.forEach((x) => s.classes.delete(x)), contains: (c) => s.classes.has(c),
          toggle: (c, on) => { const v = on === undefined ? !s.classes.has(c) : !!on; if (v) s.classes.add(c); else s.classes.delete(c); return v; } };
      },
      get children() { return this.kids; },
      get childNodes() { return this.kids; },
      get lastElementChild() { return this.kids[this.kids.length - 1] || null; },
      get textContent() { return this.kids.length ? this.kids.map((c) => (typeof c === 'string' ? c : c.textContent)).join('') : this._text; },
      set textContent(v) { this.kids = []; this._text = String(v); },
      setAttribute(k, v) { this.attrs.set(k, String(v)); },
      getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; },
      removeAttribute(k) { this.attrs.delete(k); },
      addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
      append(...xs) {
        for (const x of xs) {
          if (typeof x === 'string') { this.kids.push(x); continue; }
          if (x.parentNode) x.parentNode.kids.splice(x.parentNode.kids.indexOf(x), 1);
          x.parentNode = this;
          this.kids.push(x);
        }
      },
      replaceChildren(...xs) { this.kids = []; this.append(...xs); },
      querySelector(sel) { const cls = sel.replace(/^\./, ''); const walk = (n) => { for (const c of n.kids) { if (typeof c !== 'string' && c.classes.has(cls)) return c; const f = typeof c === 'string' ? null : walk(c); if (f) return f; } return null; }; return walk(this); },
    };
    return n;
  };
  doc.createElementNS = (ns, tag) => doc.createElement(tag);
  return doc;
}

/* The rows paintAll() draws for `steps` on a Claude Code page (with the panel's heads), `exit` how a command ended by
   its exit code. */
function rows(steps, exit = () => null) {
  const doc = fakeDoc();
  const entry = { el: doc.createElement('div') };
  AS.paintAll(entry, [{ child: { entries: steps, dropped: 0 } }], { doc, exit, head: (e) => ({ name: e.name, words: (e.head && e.head.description) || '' }) });
  return entry.el.lastElementChild.children;
}
const step = (id, end, result = '') => ({ kind: 'tool', id, name: 'Bash', state: 'error', end, result, head: { command: 'npm run build:index', description: 'Rebuild the index' } });

test('a subagent\'s call the user stopped, declined or interrupted is marked as one that ended without failing, and one that failed is not', () => {
  const drawn = rows([step('toolu_fake_s', 'Stopped'), step('toolu_fake_d', 'Declined'), step('toolu_fake_i', 'Interrupted'), step('toolu_fake_f', 'Failed'),
    { ...step('toolu_fake_ok', ''), state: 'done', result: 'ok' }]);
  assert.deepEqual(drawn.map((r) => r.classes.has('step-halted')), [true, true, true, false, false]);
  assert.ok(drawn.every((r, i) => r.classes.has(i < 4 ? 'state-error' : 'state-done')), 'each keeps the state it had');
});

test('a command whose exit code says it was stopped is marked so too, and one whose code is a failure\'s is not', () => {
  const killed = rows([step('toolu_fake_k', 'Failed', 'Exit code 137')], () => ({ word: 'Stopped', failed: false, out: '' }));
  const failed = rows([step('toolu_fake_x', 'Failed', 'Exit code 1')], () => ({ word: 'Exit code 1', failed: true, out: '' }));
  assert.deepEqual([killed[0].classes.has('step-halted'), failed[0].classes.has('step-halted')], [true, false]);
});

test('the dot of such a step is a ring in the quiet ink with nothing inside, as the main conversation\'s row of such a call, not red', () => {
  const rule = /body\[data-agent="Claude Code"\] #log \.agent-steps > \.step-call\.state-error\.step-halted::before \{([^}]*)\}/.exec(STEPS_CSS);
  assert.ok(rule, 'a rule for the dot of a step marked step-halted');
  assert.match(rule[1], /border: 1\.5px solid var\(--cc-quiet, var\(--at-ink-quiet\)\);/);
  assert.match(rule[1], /background: transparent;/);
  assert.doesNotMatch(rule[1], /error|fail/, 'no error colour');
  const rowLook = fs.readFileSync(path.join(MEDIA, 'claude-row-look.css'), 'utf8');
  assert.match(rowLook, /\.tool\.tl\.state-aborted::before \{\s*box-sizing: border-box;\s*border: 1\.5px solid var\(--cc-quiet, var\(--at-ink-quiet\)\);\s*background: transparent;/,
    'the same ring as the main conversation\'s rows of a call that ended so');
});

test('on a Claude Code page a command that failed in the background says Failed at its row\'s right, in a failed call\'s pill', () => {
  assert.match(PAGE, /const bgFailed = AGENT === 'Claude Code' && P\.isShell\(item\.name\) && item\.state === 'done' && item\.backgroundOutcome === 'failed';\n\s*if \(bgFailed\) entry\.state\.classList\.add\('ef-word'\);/,
    'a Claude Code page only, in the pill of a failed call (claude-edit-failure.css ef-word)');
  const fill = PAGE.slice(PAGE.indexOf("else if (bgStopped) entry.state.textContent = 'Stopped';"));
  assert.match(fill, /^else if \(bgStopped\) entry\.state\.textContent = 'Stopped';\n\s*else if \(bgFailed\) entry\.state\.textContent = 'Failed';/, 'its word is Failed, after a stopped one\'s Stopped');
});

test('on a Claude Code page a command whose end the transcript does not tell has a filled dot in the quiet ink', () => {
  assert.match(PAGE, /\|\| \(item\.backgroundOutcome === 'unknown' && AGENT === 'Claude Code'\)\) \? ` bg-\$\{item\.backgroundOutcome\}` : ''\);/, 'the row is marked bg-unknown on a Claude Code page alone');
  const m = /\n {2}const backgroundEnd = (\(item\) => [^\n]+);\n/.exec(PAGE);
  const end = m ? require('vm').runInNewContext(m[1], { AGENT: 'Claude Code' }) : null;
  const other = m ? require('vm').runInNewContext(m[1], { AGENT: 'OpenCode' }) : null;
  assert.deepEqual([end({ backgroundOutcome: 'unknown' }), other({ backgroundOutcome: 'unknown' }), end({ backgroundOutcome: 'completed' })], [' bg-unknown', '', ''],
    'on a Claude Code page only, and not for one that completed');
  const rule = /body\[data-agent="Claude Code"\] #log \.tool\.tl\.state-done\.bg-unknown:not\(\.bg-runs\)::before \{([^}]*)\}/.exec(SAYS_CSS);
  assert.ok(rule, 'a rule for its dot');
  assert.match(rule[1], /^\s*background: var\(--cc-quiet, var\(--at-ink-quiet\)\);\s*$/);
});
