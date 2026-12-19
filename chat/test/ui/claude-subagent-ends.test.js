// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for how a Claude Code page draws the ends of a turn's subagents, as the Claude Code panel's new look draws them
 * from what the program sends:
 *
 *   - a subagent's command that failed with an exit code ends its step's row with that code in the error pill of the
 *     main conversation's command rows, its output without the line of the code (media/claude-agent-steps.js bodyOf
 *     `exit`, media/chat.js stepExit); a step that ended otherwise has the outcome pill, and its box leaves out the
 *     program's own sentence for a call the user stopped or declined (bodyOf `shown`);
 *   - the row of a subagent in the foreground has no subagent box when it is opened, unless the subagent filter shows
 *     that subagent alone (media/claude-running-rows.js agent-fore, paintAgent), and no OUT word before what came back
 *     (claude-sub-rows.css);
 *   - a background subagent that finished says at its row's right how long its program says it ran, not the time the
 *     page measured (src/ui/view-model.js childView `tookMs`, media/claude-running-rows.js agentEnd), and the line
 *     under its row that a screen reader hears says Finished (bgLine);
 *   - the notice of a background subagent's end that the engine marks noLine draws no rows, and only hides the line of
 *     the turn it began (src/ui/view-model.js originMessage).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const AS = require('../../media/claude-agent-steps.js');
const CR = require('../../media/claude-running-rows.js');
const EW = require('../../media/claude-end-words.js');
const P = require('../../media/chat.js');
const vm = require('../../src/ui/view-model');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
const ROWS_CSS = fs.readFileSync(path.join(MEDIA, 'claude-running-rows.css'), 'utf8');

/* Just enough of a document for paintAll() and paintAgent(): elements with classes, attributes, text and children. */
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
      get previousSibling() { const p = this.parentNode; if (!p) return null; const i = p.kids.indexOf(this); return i > 0 ? p.kids[i - 1] : null; },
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
      after(x) { const p = this.parentNode; if (x.parentNode) x.parentNode.kids.splice(x.parentNode.kids.indexOf(x), 1); x.parentNode = p; p.kids.splice(p.kids.indexOf(this) + 1, 0, x); },
      replaceChildren(...xs) { this.kids = []; this.append(...xs); },
      querySelector(sel) { const cls = sel.replace(/^\./, ''); const walk = (n) => { for (const c of n.kids) { if (typeof c !== 'string' && c.classes.has(cls)) return c; const f = typeof c === 'string' ? null : walk(c); if (f) return f; } return null; }; return walk(this); },
    };
    return n;
  };
  doc.createElementNS = (ns, tag) => doc.createElement(tag);
  return doc;
}

/* An Agent call row built the way chat.js builds one: its head with its name, its title and its state. */
function agentRow(doc) {
  const el = doc.createElement('div');
  el.className = 'tool tl';
  const head = doc.createElement('div');
  head.className = 'tool-head';
  const lead = doc.createElement('span');
  lead.className = 'tool-lead';
  const summary = doc.createElement('span');
  summary.className = 'tool-summary';
  summary.textContent = 'Check the changelog';
  const state = doc.createElement('span');
  state.className = 'tool-state';
  lead.append(summary);
  head.append(lead, state);
  el.append(head);
  return { el, head, summary, state };
}

/* A step of a subagent's: its command, which failed with exit code 1, as Claude Code 2.1.351 gives the result. */
const FAILED = { kind: 'tool', id: 'toolu_fake_lint', name: 'Bash', state: 'error', end: 'Failed', result: 'Exit code 1\ndocs/guide.md: 3 warnings',
  head: { command: 'npm run lint:docs', description: 'Lint the docs' } };
const EXIT = (e) => (e.state === 'error' && EW.leadCode(e.name, e.result) != null
  ? { word: `Exit code ${EW.leadCode(e.name, e.result)}`, failed: true, out: P.exitLess(e.name, e.result) } : null);

test('a subagent\'s command that failed with an exit code says that code at its row\'s right, its box the output without it', () => {
  assert.deepEqual(AS.bodyOf(FAILED, { exit: EXIT }), { end: '', exit: { word: 'Exit code 1', failed: true },
    box: { command: { sign: '$', text: 'npm run lint:docs' }, fields: null, out: 'docs/guide.md: 3 warnings' } });
  const plain = AS.bodyOf(FAILED, {});
  assert.deepEqual([plain.exit, plain.box.out], [undefined, FAILED.result], 'without the page\'s exit() the row keeps the whole output');
  const silent = AS.bodyOf({ ...FAILED, result: 'Exit code 2' }, { exit: EXIT });
  assert.deepEqual([silent.exit.word, silent.box.out], ['Exit code 2', ''], 'an output that was the line of the code alone leaves the command');
  assert.equal(AS.bodyOf({ ...FAILED, state: 'done', result: 'ok' }, { exit: EXIT }).exit, undefined, 'one that ran is not touched');
});

test('the row of that step ends with the exit code in the pill of the main conversation\'s command rows, in place of Failed', () => {
  const doc = fakeDoc();
  const entry = { el: doc.createElement('div') };
  const d = { doc, exit: EXIT, head: (e) => ({ name: e.name, words: e.head.description }) };
  AS.paintAll(entry, [{ child: { entries: [FAILED], dropped: 0 } }], d);
  const row = entry.el.lastElementChild.children[0];
  const head = row.querySelector('.step-head');
  const pill = head.querySelector('.step-exit');
  assert.ok(pill && pill.classes.has('exit-code'), 'the exit code is in the error pill (chat.css .exit-code)');
  assert.equal(pill.textContent, 'Exit code 1');
  assert.equal(head.querySelector('.step-end'), null, 'and no Failed');
  assert.equal(row.querySelector('.step-out').textContent, 'docs/guide.md: 3 warnings', 'the box holds the output without the line of the code');
  const killed = fakeDoc();
  const other = { el: killed.createElement('div') };
  AS.paintAll(other, [{ child: { entries: [{ ...FAILED, id: 'toolu_fake_k', result: 'Exit code 137' }], dropped: 0 } }],
    { ...d, doc: killed, exit: () => ({ word: 'Stopped', failed: false, out: '' }) });
  const said = other.el.lastElementChild.children[0].querySelector('.step-said');
  assert.equal(said && said.textContent, 'Stopped', 'a word for how it ended by its code that is no failure is written in the quiet ink');
});

test('a step that ended otherwise has the outcome pill, a failure\'s in the error ink, and its box leaves out the program\'s sentence for a stop', () => {
  const doc = fakeDoc();
  const entry = { el: doc.createElement('div') };
  const DECLINED = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.';
  const stopped = { kind: 'tool', id: 'toolu_fake_rb', name: 'Bash', state: 'error', end: 'Stopped', result: DECLINED, head: { command: 'npm run build:index', description: 'Rebuild the index' } };
  const failed = { kind: 'tool', id: 'toolu_fake_ws', name: 'WebSearch', state: 'error', end: 'Failed', result: 'The search failed.', head: { query: 'docs' } };
  const shown = (e) => P.resultShown('Claude Code', e, P.outcomeOf('Claude Code', e));
  AS.paintAll(entry, [{ child: { entries: [stopped, failed], dropped: 0 } }], { doc, exit: EXIT, shown, head: (e) => ({ name: e.name, words: e.head.description || e.head.query }) });
  const [one, two] = entry.el.lastElementChild.children;
  const end = (r) => r.querySelector('.step-head').querySelector('.step-end');
  assert.deepEqual([end(one).textContent, end(one).classes.has('failed')], ['Stopped', false], 'Stopped, in the pill\'s quiet ink');
  assert.deepEqual([end(two).textContent, end(two).classes.has('failed')], ['Failed', true], 'Failed, in the error ink');
  assert.equal(one.querySelector('.step-out'), null, 'the box of the stopped command holds the command alone, as the panel\'s');
  assert.equal(two.querySelector('.step-out').textContent, 'The search failed.', 'what came back of a call that failed of itself shows');
  assert.equal(AS.bodyOf(stopped, {}).box.out, DECLINED, 'without the page\'s shown() the box keeps the result');
});

test('a Claude Code page gives the steps\' rows how a failed command ends by its exit code, as its own command rows end', () => {
  assert.match(PAGE, /exit: CEW \? stepExit : null,/);
  assert.match(PAGE, /shown: \(step\) => P\.resultShown\(AGENT, step, P\.outcomeOf\(AGENT, step\)\) \};/, 'and what a failed step\'s box shows of its result');
  const body = PAGE.slice(PAGE.indexOf('function stepExit(step) {'), PAGE.indexOf('function refillChildCalls('));
  assert.match(body, /CEW\.leadCode\(name, result\)/, 'the code its result\'s first line names');
  assert.match(body, /CEW\.exitWord\(\{ name, result, state: 'error' \}, code,/, 'or the word for how it ended by it');
  assert.match(body, /out: P\.exitLess\(name, result\)/, 'its output without that line');
  assert.equal(EW.leadCode('Bash', FAILED.result), 1);
  assert.equal(P.exitLess('Bash', FAILED.result), 'docs/guide.md: 3 warnings');
});

test('the row of a subagent in the foreground is marked so, and its subagent box does not show unless the filter shows that subagent alone', () => {
  const doc = fakeDoc();
  doc.body = doc.createElement('body');
  const r = agentRow(doc);
  /* The box chat.js childBox makes, which says it finished and has its steps to open. */
  const box = doc.createElement('div');
  const details = doc.createElement('details');
  const endState = doc.createElement('span');
  endState.textContent = 'Finished';
  box.append(details);
  r.childC = { box, ended: true, details, last: { hidden: true }, endState };
  r.el.append(box);
  const child = { childId: 'toolu_fake_7', title: 'Read the tests', status: 'done', since: 1000, ended: 5000, entries: [{ kind: 'text', text: 'Read.' }], dropped: 0, last: '' };
  const paint = (fore) => { box.hidden = false; CR.paintAgent(r, { name: 'Agent', state: 'done', summary: 'Read the tests', child }, { show: () => {}, fore }); };
  paint(true);
  assert.deepEqual([r.el.classList.contains(CR.FORE), box.hidden], [true, true], 'in the foreground: marked, no box');
  doc.body.classList.add('one-subagent');
  paint(true);
  assert.equal(box.hidden, false, 'while the filter shows one subagent alone the box shows what it said');
  doc.body.classList.remove('one-subagent');
  paint(false);
  assert.deepEqual([r.el.classList.contains(CR.FORE), box.hidden], [false, false], 'one in the background is not marked and keeps its box');
  assert.equal(CR.FORE, 'agent-fore');
  assert.match(PAGE, /for \(const n of nodes\.values\(\)\) if \(n\.item && n\.item\.kind === 'tool' && n\.item\.child && n\.head\) paintAgentRow\(n, n\.item\);/,
    'the rows are drawn again as the filter goes to one subagent or back');
});

test('the line under a background subagent\'s row says how it is, heard and not drawn, as the panel\'s', () => {
  const run = { childId: 'toolu_fake_bg', title: 'Check the changelog', status: 'running', since: 1000, ended: 0, entries: [], dropped: 0 };
  assert.equal(CR.bgLine(run, false, { verb: '', words: 'Comparing the changelog with the tags', tip: 'Comparing the changelog with the tags' }),
    'Working in the background: Comparing the changelog with the tags');
  assert.equal(CR.bgLine(run), 'Working in the background');
  assert.equal(CR.bgLine(run, true), 'Waiting for your permission');
  assert.deepEqual(['done', 'failed', 'stopped'].map((status) => CR.bgLine({ ...run, status })), ['Finished', 'Failed', 'Stopped']);
  assert.equal(CR.bgLine({ ...run, status: 'failed', error: 'ran out of turns' }), 'Failed: ran out of turns');
  const doc = fakeDoc();
  const r = agentRow(doc);
  CR.paintAgent(r, { name: 'Agent', state: 'done', summary: 'Check the changelog', child: { ...run, status: 'done', ended: 4000 } }, { show: () => {}, fore: false });
  const line = r.el.querySelector('.agent-line');
  assert.deepEqual([line.hidden, line.textContent], [false, 'Finished'], 'a finished one\'s line says Finished');
  CR.paintAgent(r, { name: 'Agent', state: 'done', summary: 'Check the changelog', child: { ...run, status: 'done', ended: 4000 } }, { show: () => {}, fore: true });
  assert.equal(line.hidden, true, 'one in the foreground has none');
  assert.match(ROWS_CSS, /body\[data-agent="Claude Code"\] \.tool\.agent-row > \.agent-line \{\n {2}position: absolute;\n {2}width: 1px;\n {2}height: 1px;\n {2}overflow: hidden;\n {2}clip-path: inset\(50%\);/,
    'the page does not draw it');
});

test('an opened subagent row writes no OUT before what came back, its label kept for a screen reader, as the panel writes no word there', () => {
  const css = fs.readFileSync(path.join(MEDIA, 'claude-sub-rows.css'), 'utf8');
  const sel = 'body[data-agent="Claude Code"] .tool.agent-prompt > .tool-body > .tool-out > .tool-row-label {';
  const at = css.indexOf(sel);
  assert.ok(at >= 0, 'a rule for the OUT label of an Agent row with its prompt');
  assert.match(css.slice(at, css.indexOf('}', at)), /position: absolute;\n {2}overflow: hidden;\n {2}clip-path: inset\(50%\);[\s\S]*width: 1px;[\s\S]*height: 1px;/);
});

test('a background subagent that finished says how long its program says it ran, else the time between its start and its end', () => {
  const done = { childId: 'toolu_fake_bg', title: 'Check the changelog', status: 'done', since: 1000, ended: 18000, entries: [], dropped: 0 };
  assert.equal(CR.agentEnd({ ...done, tookMs: 3400 }).words, '3s', 'the program\'s duration');
  assert.equal(CR.agentEnd(done).words, '17s', 'none given: the page\'s own');
  assert.equal(CR.agentEnd({ ...done, tookMs: 400, ended: 1000 }).words, 'Finished', 'under a second it says Finished');
  const doc = fakeDoc();
  const r = agentRow(doc);
  CR.paintAgent(r, { name: 'Agent', state: 'done', summary: 'Check the changelog', child: { ...done, tookMs: 3400 } }, { show: () => {}, fore: false });
  assert.equal(r.head.querySelector('.agent-end').textContent, '3s', 'at its row\'s right');
});

test('the view model keeps how long the program says a subagent ran from its latest progress', () => {
  let s = vm.initialState();
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1000 }, 1000);
  s = vm.reduce(s, { type: 'toolCall', id: 'toolu_fake_bg', name: 'Agent', input: '{"description":"Check the changelog","run_in_background":true}', at: 1000 }, 1000);
  s = vm.reduce(s, { type: 'subagent', childId: 'toolu_fake_bg', toolId: 'toolu_fake_bg', title: 'Check the changelog', status: 'running', progress: { step: 'Bash', durationMs: 2000 }, at: 1500 }, 1500);
  const child = () => s.items.find((it) => it.kind === 'tool' && it.toolId === 'toolu_fake_bg').child;
  assert.equal(child().tookMs, 2000);
  s = vm.reduce(s, { type: 'subagent', childId: 'toolu_fake_bg', toolId: 'toolu_fake_bg', title: 'Check the changelog', status: 'running',
    event: { type: 'text', text: 'Checking.' }, at: 1600 }, 1600);
  assert.equal(child().tookMs, 2000, 'a step of its own leaves it');
  s = vm.reduce(s, { type: 'subagent', childId: 'toolu_fake_bg', toolId: 'toolu_fake_bg', title: 'Check the changelog', status: 'done', progress: { step: 'Bash', durationMs: 3400 }, at: 9000 }, 9000);
  assert.deepEqual([child().status, child().tookMs], ['done', 3400], 'its end gives the notice\'s');
  s = vm.reduce(s, { type: 'subagent', childId: 'toolu_fake_bg', toolId: 'toolu_fake_bg', title: 'Check the changelog', status: 'done', progress: { step: 'Bash' }, at: 9100 }, 9100);
  assert.equal(child().tookMs, undefined, 'a progress that says no time leaves none, as the latest one given');
});

test('the notice of a background subagent\'s end marked noLine draws no rows and only hides the line of the turn it began', () => {
  const NOTICE = ['<task-notification>', '<task-id>a0fake1</task-id>', '<tool-use-id>toolu_fake_bg</tool-use-id>', '<status>completed</status>',
    '<summary>Agent "Check the changelog" finished</summary>', '<result>The changelog names every tag.</result>', '</task-notification>'].join('\n');
  const after = (noLine) => {
    let s = vm.initialState();
    s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1000 }, 1000);
    s = vm.reduce(s, { type: 'userMessage', text: 'Look the project over.', at: 1000 }, 1000);
    s = vm.reduce(s, { type: 'turnEnd', turnId: 't1', at: 2000 }, 2000);
    s = vm.reduce(s, { type: 'turnStart', turnId: 't2', at: 9000, unsolicited: true, origin: 'task-notification' }, 9000);
    s = vm.reduce(s, { type: 'userMessage', text: NOTICE, at: 9000, synthetic: true, origin: 'task-notification', ...(noLine ? { noLine: true } : {}) }, 9000);
    return s.items.filter((it) => it.turn === 't2' && !it.hidden).map((it) => [it.kind, it.text || '']);
  };
  assert.deepEqual(after(true), [], 'no line of its end, no report, and no line saying the agent started the turn');
  const drawn = after(false);
  assert.deepEqual(drawn.map((r) => r[0]), ['user', 'notice'], 'without the mark, the report and the line, as a transcript read back draws them');
});
