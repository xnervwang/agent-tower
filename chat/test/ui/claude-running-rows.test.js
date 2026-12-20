// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a background command's row, a subagent's call row and a background task's end on a Claude Code page
 * (media/claude-running-rows.js, its sheet, its wiring in media/chat.js), as the Claude Code panel's new look draws
 * them. The command's row shows Running at its right and "Started in the background" in its box. The subagent's call
 * sits on one line with what it is doing and its icon at the right, and its times under it; its box shows only once
 * it is opened, and its title is the row's button. The task's end is left in the column without its time. The call's
 * title is its task's description.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CR = require('../../media/claude-running-rows.js');
const MST = require('../../media/claude-monitor-started.js');
const vm = require('../../src/ui/view-model');
const { at } = require('./page-order');
const { page, resolve } = require('./palette');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const CSS = fs.readFileSync(path.join(MEDIA, 'claude-running-rows.css'), 'utf8');
const PAGE = chatText.script();
/* The body of the first rule whose selector list includes `sel`. */
const rule = (sel) => {
  const i = CSS.indexOf(`${sel} {`);
  assert.ok(i >= 0, `no rule for ${sel}`);
  return CSS.slice(CSS.indexOf('{', i) + 1, CSS.indexOf('}', i));
};

/* Just enough of a document for paintBg() and paintAgent(): elements with classes, attributes, children in order, a
   parent, siblings and listeners. */
function fakeDoc() {
  const doc = {};
  const make = (tag) => {
    const node = {
      tagName: tag.toUpperCase(), ownerDocument: doc, attrs: new Map(), childNodes: [], parentNode: null, listeners: {}, hidden: false, title: '', _text: '',
      classes: new Set(),
      get className() { return [...this.classes].join(' '); },
      set className(v) { this.classes = new Set(String(v).split(/\s+/).filter(Boolean)); },
      get classList() {
        const n = this;
        return {
          add: (...c) => c.forEach((x) => n.classes.add(x)), remove: (...c) => c.forEach((x) => n.classes.delete(x)),
          contains: (c) => n.classes.has(c), toggle: (c, on) => { const v = on === undefined ? !n.classes.has(c) : !!on; if (v) n.classes.add(c); else n.classes.delete(c); return v; },
        };
      },
      get textContent() { return this.childNodes.length ? this.childNodes.map((c) => c.textContent).join('') : this._text; },
      set textContent(v) { this.childNodes.forEach((c) => { c.parentNode = null; }); this.childNodes = []; this._text = String(v); },
      get previousSibling() { const p = this.parentNode; if (!p) return null; const i = p.childNodes.indexOf(this); return i > 0 ? p.childNodes[i - 1] : null; },
      setAttribute(k, v) { this.attrs.set(k, String(v)); },
      getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; },
      removeAttribute(k) { this.attrs.delete(k); if (k === 'title') this.title = ''; },
      addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
      fire(type) { let stopped = false; const e = { preventDefault() {}, stopPropagation() { stopped = true; } }; for (const fn of this.listeners[type] || []) fn(e); return stopped; },
      append(...kids) { for (const k of kids) { if (k.parentNode) k.parentNode.childNodes.splice(k.parentNode.childNodes.indexOf(k), 1); k.parentNode = this; this.childNodes.push(k); } },
      prepend(k) { if (k.parentNode) k.parentNode.childNodes.splice(k.parentNode.childNodes.indexOf(k), 1); k.parentNode = this; this.childNodes.unshift(k); },
      after(k) { const p = this.parentNode; if (k.parentNode) k.parentNode.childNodes.splice(k.parentNode.childNodes.indexOf(k), 1); k.parentNode = p; p.childNodes.splice(p.childNodes.indexOf(this) + 1, 0, k); },
      querySelector(sel) { const cls = sel.replace(/^\./, ''); const walk = (n) => { for (const c of n.childNodes) { if (c.classes && c.classes.has(cls)) return c; const f = walk(c); if (f) return f; } return null; }; return walk(this); },
    };
    return node;
  };
  doc.createElement = make;
  doc.createElementNS = (ns, tag) => make(tag);
  return doc;
}
/* A call row built the way chat.js builds one: the row, its head holding its name, words and state, and its box. */
function row() {
  const doc = fakeDoc();
  const el = doc.createElement('div');
  el.className = 'tool tl';
  const head = doc.createElement('div');
  head.className = 'tool-head';
  head.setAttribute('role', 'button');
  head.setAttribute('tabindex', '0');
  head.setAttribute('aria-expanded', 'false');
  const lead = doc.createElement('span');
  lead.className = 'tool-lead';
  const name = doc.createElement('span');
  name.className = 'tool-name';
  name.textContent = 'Agent';
  const summary = doc.createElement('span');
  summary.className = 'tool-summary';
  summary.textContent = 'Count expense files';
  const state = doc.createElement('span');
  state.className = 'tool-state';
  const chev = doc.createElement('span');
  chev.className = 'chev';
  lead.append(name, summary);
  head.append(lead, state, chev);
  const box = doc.createElement('div');
  box.className = 'tool-body';
  el.append(head, box);
  return { el, head, summary, state, name, lead };
}
const child = (over = {}) => ({ childId: 'toolu_fake_7', title: 'Count expense files', status: 'running', since: 1000, ended: 0,
  entries: [{ kind: 'text', text: 'Looking' }, { kind: 'tool', id: 't1', name: 'Bash', summary: 'Sleep for 300 seconds', state: 'running' }], dropped: 0, last: 'Bash Sleep for 300 seconds', ...over });

test('a command that went to the background says so in the panel\'s words, its id in their hover (claude-bg-started.js)', () => {
  const BGS = require('../../media/claude-bg-started.js');
  const text = 'Command running in background with ID: b4x9q2. Output is being written to: /made/up/tasks/b4x9q2.output. You will be notified when it completes.';
  const of = (name, result, state) => { const b = BGS.began(name, result, state); return b && { words: b.words, note: b.note, id: b.taskId, hidesId: b.hidesId }; };
  assert.deepEqual(of('Bash', text, 'done'), { words: 'Started in the background', note: '', id: 'b4x9q2', hidesId: true });
  assert.deepEqual(of('PowerShell', `\n${text}\n`, 'done'), { words: 'Started in the background', note: '', id: 'b4x9q2', hidesId: true });
  assert.deepEqual(of('Bash', 'Command was manually backgrounded by user with ID: bk7. Output is being written to: /made/up/bk7.output', 'done'),
    { words: 'Moved to the background', note: '', id: 'bk7', hidesId: true });
  assert.deepEqual(of('Bash', 'Command was moved to the background (ID: bm3). Output is being written to: /made/up/bm3.output', 'done'),
    { words: 'Moved to the background', note: '', id: 'bm3', hidesId: true });
  assert.deepEqual(of('Bash', 'Command did not complete within its 120s timeout and was moved to the background (ID: bt1).', 'done'),
    { words: 'Moved to the background', note: 'timed out after\u00a0120s', id: 'bt1', hidesId: true });
  /* None of these is such a sentence: another tool, a failed call, other words. */
  assert.equal(of('Read', text, 'done'), null);
  assert.equal(of('Bash', text, 'error'), null);
  assert.equal(of('Bash', 'hello', 'done'), null);
  assert.equal(of('Bash', null, 'done'), null);
});

test('a started command\'s line gets words of its own, while a started Monitor\'s line keeps its own', () => {
  assert.deepEqual(MST.parts({ taskId: '', note: '', words: 'Moved to the background' }), [['words', 'Moved to the background']]);
  assert.deepEqual(MST.parts({ taskId: 'q1', note: '' }), [['words', 'Started in the background'], ['id', 'q1']]);
});

test('a subagent is at its latest call, cut to the panel\'s length', () => {
  assert.equal(CR.activity(child()), 'Bash · Sleep for 300 seconds');
  assert.equal(CR.activity(child({ entries: [{ kind: 'tool', name: 'Read', summary: '' }, { kind: 'text', text: 'thinking' }] })), 'Read');
  assert.equal(CR.activity(child({ entries: [{ kind: 'text', text: 'thinking' }] })), '');
  const long = CR.activity(child({ entries: [{ kind: 'tool', name: 'Bash', summary: 'x'.repeat(300) }] }));
  assert.equal([...long].length, CR.ACTIVITY_MOST);
  assert.ok(long.endsWith('…'));
});

test('how long a subagent took is written as the panel writes it', () => {
  assert.equal(CR.took(45000), '45s');
  assert.equal(CR.took(999), '0s');
  assert.equal(CR.took(125000), '2m 5s');
  assert.equal(CR.took(72 * 60000 + 5000), '1h 12m');
});

test('the words at the row\'s right show what the subagent is doing', () => {
  assert.deepEqual(CR.agentEnd(child(), false, false), { words: 'Bash · Sleep for 300 seconds', pill: false, failed: false, tip: 'Bash · Sleep for 300 seconds' });
  assert.deepEqual(CR.agentEnd(child(), true, false), { words: 'Needs input', pill: true, failed: false, tip: '' });
  assert.deepEqual(CR.agentEnd(child(), false, true), { words: 'Waiting', pill: false, failed: false, tip: '' });
  assert.deepEqual(CR.agentEnd(child({ entries: [] }), false, false), { words: 'Working', pill: true, failed: false, tip: '' });
  assert.equal(CR.agentEnd(child({ status: 'done', ended: 51000 }), false, false).words, '50s');
  assert.equal(CR.agentEnd(child({ status: 'done', ended: 1500 }), false, false).words, 'Finished');
  assert.deepEqual(CR.agentEnd(child({ status: 'failed', ended: 9000 }), false, false), { words: 'Failed', pill: true, failed: true, tip: '' });
  assert.deepEqual(CR.agentEnd(child({ status: 'stopped', ended: 9000 }), false, false), { words: 'Stopped', pill: true, failed: false, tip: '' });
  assert.equal(CR.agentEnd(null, false, false), null);
});

test('a background command\'s row has its Running pill at the head of its name and words, once', () => {
  const r = row();
  CR.paintBg(r, { name: 'Bash' });
  CR.paintBg(r, { name: 'Bash' });
  const pills = r.lead.childNodes.filter((c) => c.classes.has(CR.BG_WORD));
  assert.equal(pills.length, 1);
  assert.equal(pills[0].textContent, 'Running');
  assert.equal(r.lead.childNodes[0], pills[0]);
  assert.equal(r.lead.childNodes[1], r.name);
  /* When the head has no element holding its name and words, the pill goes after its state. */
  const bare = row();
  bare.head.childNodes.splice(0, 1);
  bare.name.parentNode = bare.head;
  bare.head.childNodes.unshift(bare.name);
  CR.paintBg(bare, { name: 'PowerShell' });
  assert.equal(bare.head.querySelector('.bg-word').previousSibling, bare.state);
  const other = row();
  CR.paintBg(other, { name: 'Read' });
  assert.equal(other.head.querySelector('.bg-word'), null);
});

test('a subagent\'s call is on one line with what it is doing and its icon, its times under it, and its title as the button', () => {
  const r = row();
  let shown = 0;
  CR.paintAgent(r, { name: 'Agent', state: 'running', summary: 'Count expense files', child: child() }, { times: '09:12:03', show: () => { shown++; } });
  assert.ok(r.el.classList.contains(CR.ROW));
  assert.ok(r.el.classList.contains(CR.RUNS));
  const end = r.head.querySelector('.agent-end');
  const link = r.head.querySelector('.agent-report');
  assert.equal(end.previousSibling, r.state);
  assert.equal(link.previousSibling, end);
  assert.equal(end.textContent, 'Bash · Sleep for 300 seconds');
  assert.equal(end.title, 'Bash · Sleep for 300 seconds');
  assert.equal(end.getAttribute('aria-hidden'), 'true');
  assert.equal(link.hidden, false);
  assert.equal(link.title, 'Open transcript');
  assert.equal(link.getAttribute('aria-label'), 'Open transcript: Count expense files');
  assert.equal(link.fire('click'), true, 'the icon does not open the row');
  assert.equal(shown, 1);
  const times = r.el.childNodes[1];
  assert.ok(times.classes.has('agent-times'));
  assert.equal(times.textContent, '09:12:03');
  assert.equal(r.summary.querySelector('.agent-caret').getAttribute('aria-hidden'), 'true');
  /* The title is the row's button; the head is not one. */
  assert.equal(r.head.getAttribute('role'), null);
  assert.equal(r.head.getAttribute('tabindex'), null);
  assert.equal(r.head.getAttribute('aria-expanded'), null);
  assert.equal(r.summary.getAttribute('role'), 'button');
  assert.equal(r.summary.getAttribute('tabindex'), '0');
  assert.equal(r.summary.getAttribute('aria-expanded'), 'false');
  /* Drawn again after it has ended, while it is open and the map does not list it, the row shows how long it took,
     with no ring and no icon. */
  r.el.classList.add('open');
  r.head.setAttribute('aria-expanded', 'true');
  CR.paintAgent(r, { name: 'Agent', state: 'done', summary: 'Count expense files', child: child({ status: 'done', ended: 46000 }) }, { times: '09:12:03→09:12:48', show: null });
  assert.ok(!r.el.classList.contains(CR.RUNS));
  assert.equal(end.textContent, '45s');
  assert.equal(link.hidden, true);
  assert.equal(r.el.childNodes.filter((c) => c.classes.has('agent-times')).length, 1);
  assert.equal(times.textContent, '09:12:03→09:12:48');
  assert.equal(r.summary.childNodes.filter((c) => c.classes && c.classes.has('agent-caret')).length, 1);
  assert.equal(r.summary.getAttribute('aria-expanded'), 'true');
  assert.equal(r.head.getAttribute('aria-expanded'), null);
});

test('a foreground subagent\'s row has nothing at its right and no icon, and its dot is a plain call\'s dot', () => {
  const r = row();
  CR.paintAgent(r, { name: 'Agent', state: 'running', summary: 'Look over the docs', child: child() }, { show: () => {}, step: { verb: 'Reading ', words: 'a.js', tip: 'Reading a.js' }, fore: true });
  const end = r.head.querySelector('.agent-end');
  const link = r.head.querySelector('.agent-report');
  assert.ok(r.el.classList.contains(CR.ROW), 'still a subagent\'s row, its title the button');
  assert.ok(!r.el.classList.contains(CR.RUNS), 'no ring for its dot while it runs');
  assert.equal(end.hidden, true, 'no words at its right');
  assert.equal(link.hidden, true, 'no icon either, though the map lists it');
  CR.paintAgent(r, { name: 'Agent', state: 'done', summary: 'Look over the docs', child: child({ status: 'done', ended: 46000 }) }, { show: () => {}, fore: true });
  assert.deepEqual([end.hidden, link.hidden], [true, true], 'after it ends, still nothing at its right, not even how long it took');
  CR.paintAgent(r, { name: 'Agent', state: 'done', summary: 'Look over the docs', child: child() }, { show: () => {}, fore: false });
  assert.ok(r.el.classList.contains(CR.RUNS), 'a background subagent has the ring while it runs');
  assert.deepEqual([end.hidden, end.textContent, link.hidden], [false, 'Bash · Sleep for 300 seconds', false], 'its step text and its icon show');
});

test('a foreground subagent whose call ended in an error has no icon, as the Claude Code panel draws it', () => {
  const r = row();
  CR.paintAgent(r, { name: 'Agent', state: 'error', summary: 'Lint the docs', child: child({ status: 'failed', ended: 5000 }) }, { show: () => {}, fore: true });
  const end = r.head.querySelector('.agent-end');
  const link = r.head.querySelector('.agent-report');
  assert.deepEqual([end.hidden, end.textContent, end.classes.has('failed'), link.hidden], [false, 'Failed', true, true], 'a subagent that failed on its own shows Failed and no icon');
  CR.paintAgent(r, { name: 'Agent', state: 'error', summary: 'Rebuild the index', child: child({ status: 'stopped', ended: 5000 }) }, { show: () => {}, ended: true, fore: true });
  assert.deepEqual([end.hidden, link.hidden], [true, true], 'one the user stopped, whose result is only the stop line: nothing at its right, no icon');
  CR.paintAgent(r, { name: 'Agent', state: 'error', summary: 'Lint the docs', child: child({ status: 'failed', ended: 5000 }) }, { show: () => {}, fore: false });
  assert.equal(link.hidden, false, 'one in the background keeps its icon');
});

test('a failed subagent\'s words are a failure\'s pill; a call without a subagent is no subagent row', () => {
  const r = row();
  CR.paintAgent(r, { name: 'Agent', state: 'done', child: child({ status: 'failed', ended: 5000 }) }, {});
  const end = r.head.querySelector('.agent-end');
  assert.ok(end.classes.has('outcome-pill') && !end.classes.has('pill') && end.classes.has('failed'));
  assert.equal(end.textContent, 'Failed');
  assert.equal(r.el.childNodes.find((c) => c.classes.has('agent-times')).hidden, true, 'no times, no line');
  CR.paintAgent(r, { name: 'Agent', state: 'done', child: null }, {});
  assert.ok(!r.el.classList.contains(CR.ROW));
  assert.equal(end.hidden, true);
  const bash = row();
  assert.equal(CR.paintAgent(bash, { name: 'Bash', state: 'running', child: child() }, {}), false);
  assert.equal(bash.head.getAttribute('role'), 'button');
});

test('the call that starts a subagent is named by its task\'s description, whatever the order of its fields', () => {
  const input = { subagent_type: 'general-purpose', run_in_background: true, description: 'Sleep and report', prompt: 'Run sleep 300.' };
  assert.equal(vm.summarizeInput('Agent', input), 'Sleep and report');
  assert.equal(vm.summarizeInput('Task', input), 'Sleep and report');
  assert.equal(vm.summarizeInput('task', input), 'Sleep and report');
  assert.equal(vm.summarizeInput('Agent', { subagent_type: 'Explore', prompt: 'Look.' }), 'Explore');
  assert.equal(vm.summarizeInput('x', { subagent_type: 'Explore', description: 'Look' }), 'Explore');
});

test('the pill, the rings and the times are drawn as the panel draws them', () => {
  const pill = rule('body[data-agent="Claude Code"] #log .tool.bg-runs > .tool-head .bg-word');
  assert.match(pill, /display:\s*block;\s*float:\s*right;\s*margin:\s*3px 0 0 10px;/);
  assert.match(rule('body[data-agent="Claude Code"] #log .tool.bg-runs > .tool-head > .tool-lead'), /display:\s*flow-root;\s*flex:\s*1 1 auto;/);
  assert.match(rule('body[data-agent="Claude Code"] #log .tool.bg-runs > .tool-head > .tool-lead > .tool-summary'), /display:\s*inline;/);
  assert.match(pill, /border-radius:\s*1em;/);
  assert.match(pill, /background:\s*color-mix\(in srgb, var\(--cc-ink-read\) 17%, transparent\);/);
  assert.match(pill, /font-weight:\s*500;/);
  assert.match(pill, /font-size:\s*var\(--cc-row-small\);/);
  assert.match(rule('body[data-agent="Claude Code"] .tool-head .bg-word'), /display:\s*none;/);
  assert.match(rule('body.vscode-light[data-agent="Claude Code"] #log .tool.bg-runs > .tool-head .bg-word'), /15%/);
  assert.match(rule('body.vscode-high-contrast[data-agent="Claude Code"] #log .tool.bg-runs > .tool-head .bg-word'), /padding-block:\s*1px;\s*outline-color:\s*var\(--vscode-contrastBorder\);\s*background:\s*none;/);
  assert.match(CSS, /--cc-row-small: calc\(var\(--vscode-chat-font-size, 13px\) \* 12 \/ 13\);/);
  const mark = (sel) => resolve((/--cc-working-mark:\s*([^;]+);/.exec(rule(sel)) || [])[1]);
  assert.equal(mark('body.vscode-high-contrast[data-agent="Claude Code"]'), page('Claude Code', 'hc').mark);
  assert.equal(mark('body.vscode-high-contrast-light[data-agent="Claude Code"]'), page('Claude Code', 'hc-light').mark);
  assert.match(rule('body.vscode-high-contrast[data-agent="Claude Code"] #log .tool.tl.bg-runs::before'), /--bg-ring:\s*var\(--cc-working-mark\);/);
  assert.match(rule('body[data-agent="Claude Code"] #log .tool.tl.agent-runs:not(.waiting, .asking)::before'), /box-shadow:\s*inset 0 0 0 1\.5px var\(--cc-working-mark\);/);
  assert.match(rule('body[data-agent="Claude Code"]:not(.one-subagent) .tool.agent-row:not(.open) > .child'), /display:\s*none;/);
  assert.doesNotMatch(CSS, /body\[data-agent="Claude Code"\] \.tool\.agent-row:not\(\.open\) > \.child/, 'the subagent filter on one subagent shows its box, closed row or not');
  assert.match(rule('body[data-agent="Claude Code"] .tool.agent-row > .tool-head > .tool-lead'), /max-width:\s*calc\(100% - var\(--cc-row-small\) \* 7 - 28px\);/);
  const icon = rule('body[data-agent="Claude Code"] .tool.agent-row > .tool-head > .agent-report');
  assert.match(icon, /width:\s*24px;\s*height:\s*24px;/);
  assert.match(icon, /margin:\s*-2\.25px -4px -2\.25px 2px;/);
  assert.match(rule('body[data-agent="Claude Code"] .tool.agent-row > .tool-head .tool-summary:focus-visible'), /outline:\s*var\(--at-focus-outline\);/);
  assert.match(rule('body[data-agent="Claude Code"] .tool.agent-row > .tool-head .tool-summary'), /padding:\s*4\.2px 3px;\s*border-radius:\s*4px;\s*outline-offset:\s*-2px;/);
  assert.match(rule('body[data-agent="Claude Code"] .tool.cc-shell .tool-out.started-line pre'), /padding-block:\s*0;/);
});

test('a background task\'s end is left in the column, a short line in front, its end at the right, no time', () => {
  const line = rule('body[data-agent="Claude Code"] #log .notice.sys-line:has(> .sys-fold > .sys-words > .task-line)');
  assert.match(line, /margin:\s*0;\s*padding:\s*3px 0 10px 20px;\s*text-align:\s*left;/);
  assert.match(line, /line-height:\s*18px;\s*color:\s*var\(--cc-quiet\);/);
  const dash = rule('body[data-agent="Claude Code"] #log .notice.sys-line:has(> .sys-fold > .sys-words > .task-line)::before');
  assert.match(dash, /left:\s*3px;\s*top:\s*11\.25px;\s*width:\s*7px;\s*height:\s*0;\s*border-top:\s*1px solid var\(--cc-quiet\);/);
  assert.match(rule('body[data-agent="Claude Code"] #log .notice.sys-line .sys-words:has(> .task-line) > :is(.time, .elapsed)'), /display:\s*none;/);
  assert.match(rule('body[data-agent="Claude Code"] #log .notice.sys-line .sys-words > .task-line > .task-kind'), /margin-right:\s*2px;\s*color:\s*var\(--cc-quiet\);\s*font-weight:\s*500;/);
  assert.match(rule('body[data-agent="Claude Code"] #log .notice.sys-line .sys-words > .task-line > .task-name'), /color:\s*var\(--cc-primary\);/);
  assert.match(rule('body[data-agent="Claude Code"] #log .notice.sys-line .sys-words > .task-line > .task-end'), /float:\s*right;\s*margin-left:\s*3px;/);
});

test('the page draws these rows with the file, which loads after the sheets whose rules it replaces', () => {
  assert.ok(at('claude-running-rows.js') >= 0 && at('claude-running-rows.js') < at('chat.js'));
  assert.ok(at('claude-running-rows.css') > at('claude-row-look.css'));
  assert.ok(at('claude-running-rows.css') > at('claude-look.css'));
  assert.ok(at('claude-running-rows.css') > at('chat.css'));
  assert.match(PAGE, /const CLR = AGENT === 'Claude Code' && window\.ClaudeRunningRows \? window\.ClaudeRunningRows : null;/);
  assert.match(PAGE, /if \(!began && typeof BGS !== 'undefined' && BGS && backgroundLine\(entry, it, result\)\) return;/);
  assert.doesNotMatch(PAGE, /showBgStarted/, 'a command in the background gets one line, the one from claude-bg-started.js');
  assert.match(PAGE, /if \(CLR && NEW_LOOK\) \{ CLR\.paintBg\(entry, item\); paintAgentRow\(entry, item\); \}/);
  assert.match(PAGE, /CLR\.paintAgent\(entry, item, \{/);
  assert.match(PAGE, /if \(CLR && NEW_LOOK\) for \(const n of nodes\.values\(\)\) if \(n\.item && n\.item\.kind === 'tool' && n\.item\.child && n\.head\) paintAgentRow\(n, n\.item\);/);
});
