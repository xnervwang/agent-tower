// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for rows a Codex conversation draws as Codex's own page does: a command left running past a replayed turn,
 * the phases of a reply's text, a finished command's end, a proposed plan and a code review, an image Codex generated,
 * and the context box's work plan line.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const O = require('../../media/agent-own.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

const codex = () => vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
const run = (events, s = codex()) => vm.reduceAll(events, s, 1000);
const ofKind = (s, kind) => s.items.filter((it) => it.kind === kind);

test('a command a replayed turn ended runs again once the engine says it still runs, and ends with its result', () => {
  const replay = run([
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'toolCall', id: 'c1', name: 'shell', input: { command: 'sleep 60' }, at: 2 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 3 },
  ]);
  assert.equal(ofKind(replay, 'tool')[0].state, 'aborted');
  const left = run([{ type: 'background', id: 'c1', kind: 'shell', title: 'sleep 60', status: 'running', at: 2 }], replay);
  assert.equal(ofKind(left, 'tool')[0].state, 'running');
  assert.equal(ofKind(left, 'tool')[0].doneAt, null);
  assert.equal(vm.head(left).background.length, 1);
  const ended = run([
    { type: 'toolResult', id: 'c1', content: 'imported', isError: false, at: 9 },
    { type: 'background', id: 'c1', kind: 'shell', title: 'sleep 60', status: 'done', at: 9 },
  ], left);
  assert.equal(ofKind(ended, 'tool')[0].state, 'done');
  assert.equal(ofKind(ended, 'tool')[0].result, 'imported');
});

test('a command left running that ends with no result is drawn as ended; a stopped one with output stays stopped', () => {
  const s = run([
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'toolCall', id: 'c1', name: 'shell', input: { command: 'sleep 60' }, at: 2 },
    { type: 'background', id: 'c1', kind: 'shell', title: 'sleep 60', status: 'running', at: 3 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 4 },
    { type: 'background', id: 'c1', kind: 'shell', title: 'sleep 60', status: 'done', at: 7 },
  ]);
  assert.equal(ofKind(s, 'tool')[0].state, 'done');
  assert.equal(ofKind(s, 'tool')[0].doneAt, 7);
  const stopped = run([
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'toolCall', id: 'c2', name: 'shell', input: { command: 'yes' }, at: 2 },
    { type: 'toolResult', id: 'c2', content: 'y', isError: true, at: 3 },
    { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 4 },
    { type: 'background', id: 'c2', kind: 'shell', title: 'yes', status: 'running', at: 5 },
  ]);
  assert.equal(ofKind(stopped, 'tool')[0].state, 'error', 'a row with its result keeps it');
});

test("a reply's texts keep the phase Codex gives them, and texts of two phases are two rows", () => {
  const s = run([
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'text', delta: 'Looking at the ', phase: 'commentary', at: 2 },
    { type: 'text', delta: 'tests.', phase: 'commentary' },
    { type: 'text', delta: 'All green.', phase: 'final_answer', at: 3 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 4 },
  ]);
  const texts = ofKind(s, 'text');
  assert.deepEqual(texts.map((t) => [t.text, t.phase]), [['Looking at the tests.', 'commentary'], ['All green.', 'final_answer']]);
  const plain = run([{ type: 'turnStart', turnId: 't1', at: 1 }, { type: 'text', delta: 'a', at: 2 }, { type: 'text', delta: 'b', phase: 'sideways' }]);
  assert.deepEqual(ofKind(plain, 'text').map((t) => [t.text, t.phase]), [['ab', undefined]], 'no phase, or one Codex does not name, is no phase');
});

test("a Codex command that ended well says Success, and one that printed nothing says No output; other agents' say neither", () => {
  assert.deepEqual(O.commandEnd('Codex', true, 'done', 'a\n'), { noOutput: false, success: true });
  assert.deepEqual(O.commandEnd('Codex', true, 'done', ''), { noOutput: true, success: true });
  assert.deepEqual(O.commandEnd('Codex', true, 'error', '  \n'), { noOutput: true, success: false });
  assert.deepEqual(O.commandEnd('Codex', true, 'running', ''), { noOutput: false, success: false }, 'not before it ends');
  assert.deepEqual(O.commandEnd('Codex', true, 'aborted', ''), { noOutput: false, success: false });
  assert.deepEqual(O.commandEnd('Codex', false, 'done', ''), { noOutput: false, success: false }, 'only a command');
  assert.deepEqual(O.commandEnd('Claude Code', true, 'done', ''), { noOutput: false, success: false });
  assert.deepEqual(O.commandEnd('OpenCode', true, 'done', ''), { noOutput: false, success: false });
  assert.match(PAGE, /entry\.endWords = el\('span', null, 'Success'\);\n\s*entry\.endLine\.append\(icon\('check'\), entry\.endWords\);/);
  assert.match(PAGE, /const ended = O\.commandEnd\(AGENT, P\.isShell\(item\.name\), item\.state, result\);/);
  assert.match(PAGE, /entry\.outBox\.hidden = !\(output \|\| feedback \|\| ended\.noOutput\)/, 'the OUT box shows for a command with no output');
  assert.match(PAGE, /const output = entry\.exitAtEnd \? P\.exitLess\(item\.name, result\) : result;/, 'on a Codex page the output is the result as it is');
  assert.match(PAGE, /const footer = O\.commandFooter\(AGENT, P\.isShell\(item\.name\), item\.state, item\.display\);\n\s*entry\.endLine\.hidden = !footer;/);
  assert.match(PAGE, /function showOutput\(entry, result\) \{[\s\S]{0,300}?if \(O\.commandEnd\(AGENT, P\.isShell\(it\.name\), it\.state, result\)\.noOutput\) result = 'No output';/);
  assert.match(CSS, /\.tool-out\.no-output pre \{[^}]*color: var\(--muted\);/);
  assert.match(CSS, /\.tool-end \{[^}]*justify-content: flex-end;/);
});

test("a plan Codex proposes is a card of its Markdown, and a review's start a line naming what it reviews", () => {
  assert.equal(O.otherStyle({ otherKind: 'plan' }), 'plan');
  assert.equal(O.otherStyle({ otherKind: 'enteredReviewMode' }), 'review');
  assert.equal(O.otherStyle({ otherKind: 'exitedReviewMode' }), 'review', 'its end replaces the start and keeps its drawing');
  assert.equal(O.otherStyle({ otherKind: 'reasoning' }), 'raw');
  assert.equal(O.otherStyle({ otherKind: 'turn/diff/updated' }), 'row');
  assert.deepEqual(O.planHead({ state: 'running' }), { title: 'Writing plan', state: '', writing: true }, 'Writing plan while Codex writes it, as Codex\'s page');
  assert.deepEqual(O.planHead({ state: 'done' }), { title: 'Plan', state: '', writing: false });
  assert.deepEqual(O.planHead({ state: 'aborted' }), { title: 'Plan', state: 'Stopped', writing: false });
  assert.deepEqual(O.reviewLine({ title: 'Code review: current changes', state: 'running' }), { label: 'Code review: current changes', prompt: '', promptLine: '' });
  assert.deepEqual(O.reviewLine({ title: 'Code review', state: 'done', text: ' Review the changes.\nGive findings. ' }),
    { label: 'Code review', prompt: 'Review the changes.\nGive findings.', promptLine: 'Review prompt: Review the changes.' });
  assert.equal(O.reviewLine({ title: 'Code review: main', state: 'aborted' }).label, 'Code review stopped: main');
  const s = run([
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'other', kind: 'enteredReviewMode', title: 'Code review: current changes', id: 'review:r1', status: 'running', at: 2 },
    { type: 'other', kind: 'exitedReviewMode', title: 'Code review: current changes', id: 'review:r1', status: 'done', at: 5 },
    { type: 'other', kind: 'plan', title: 'Proposed plan', id: 'plan:p1', status: 'done', text: '# Dry run\n\n1. Add a flag.', at: 6 },
  ]);
  const rows = ofKind(s, 'other');
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[0].otherKind, rows[0].state], ['exitedReviewMode', 'done']);
  assert.equal(rows[1].text, '# Dry run\n\n1. Add a flag.');
  assert.match(PAGE, /if \(style === 'plan'\) \{ createPlan\(entry\); return; \}\n\s+if \(style === 'review'\) \{ createReview\(entry\); return; \}/, "a Codex page, which has no new look, draws the plan's card");
  assert.match(PAGE, /if \(style === 'plan' && NEW_LOOK && AGENT === 'Claude Code'\) \{ entry\.planHidden = true; entry\.el = el\('div', 'plan-held'\);/,
    "only a Claude Code page leaves the plan to its call's row, and its stand-in is no plan card: a Codex plan is a card on any page, the new look's too");
  assert.doesNotMatch(PAGE, /entry\.planHidden = true; entry\.el = el\('div', 'plan-card/, 'the stand-in is not taken for a card');
  assert.match(PAGE, /entry\.label = el\('span', 'plan-title'\);/, 'the card has its title');
  assert.match(PAGE, /put\(entry\.label, AGENT === 'Claude Code' && NEW_LOOK \? `Claude’s plan\$\{heading \? ` \$\{heading\.replace\(\/\^Plan:\\s\*\/i, ''\)\.trim\(\)\}` : ''\}` : h\.title\);/,
    'which says Plan, O.planHead, on any page but a Claude Code one');
  assert.match(PAGE, /if \(entry\.plan\) \{ fillPlan\(entry, item\); return; \}\n\s+if \(entry\.review\) \{ fillReview\(entry, item\); return; \}/);
  assert.match(PAGE, /entry\.body = el\('div', 'md plan-md'\);/);
  assert.match(PAGE, /api\.postMessage\(\{ type: 'copy', text: \(entry\.item && entry\.item\.text\) \|\| '' \}\);/, 'the copy button copies the plan');
  assert.match(PAGE, /put\(entry\.moreBtn, entry\.planWhole \? 'Collapse plan' : 'Expand plan'\);/);
  assert.match(PAGE, /entry\.details = el\('details', 'compaction-summary review-prompt'\);/);
  assert.match(PAGE, /entry\.details\.hidden = !r\.prompt;/);
  assert.match(CSS, /\.plan-md \{[^}]*max-height: 360px;/);
  assert.match(CSS, /\.plan-card\.plan-whole \.plan-md \{\n\s+max-height: none;/);
  assert.match(CSS, /\.plan-box \{[^}]*border-radius: 8px;/);
});

const P = require('../../media/chat.js');

test('Focus view keeps a proposed plan, and folds narration away once the answer follows it', () => {
  const items = [
    { id: 'i1', kind: 'user', turn: 't1' },
    { id: 'i2', kind: 'text', turn: 't1', phase: 'commentary', text: 'Looking.' },
    { id: 'i3', kind: 'tool', turn: 't1', name: 'shell', state: 'done' },
    { id: 'i4', kind: 'text', turn: 't1', phase: 'final_answer', text: 'Done.' },
    { id: 'i5', kind: 'text', turn: 't1', phase: 'commentary', text: 'One more check.' },
    { id: 'i6', kind: 'other', turn: 't1', otherKind: 'plan', text: '1. a' },
    { id: 'i7', kind: 'other', turn: 't1', otherKind: 'turn/diff/updated' },
    { id: 'i8', kind: 'user', turn: 't2' },
    { id: 'i9', kind: 'text', turn: 't2', phase: 'commentary', text: 'Still working.' },
  ];
  assert.deepEqual([...P.focusHidden(items)], ['i2', 'i3', 'i5', 'i7'], 'the answer, the plan and a turn with narration alone keep their rows');
  const plain = [{ id: 'i1', kind: 'text', turn: 't1', text: 'a' }, { id: 'i2', kind: 'text', turn: 't1', text: 'b' }];
  assert.deepEqual([...P.focusHidden(plain)], ['i1'], 'without phases the last text is kept');
});

test('an image Codex generated shows under its row, by the path its result gives', () => {
  assert.equal(O.generatedImage('imageGeneration', 'done', '/w/images/chart.png'), '/w/images/chart.png');
  assert.equal(O.generatedImage('imageGeneration', 'done', 'C:\\w\\chart.webp\nsaved'), 'C:\\w\\chart.webp');
  assert.equal(O.generatedImage('imageGeneration', 'error', '/w/chart.png'), '', 'not a failed one');
  assert.equal(O.generatedImage('imageGeneration', 'done', 'The image was refused.'), '');
  assert.equal(O.generatedImage('imageGeneration', 'done', '/w/notes.txt'), '');
  assert.equal(O.generatedImage('read', 'done', '/w/chart.png'), '', 'only an image the call made');
  assert.match(PAGE, /entry\.madeBox = el\('div', 'md tool-image'\);/);
  assert.match(PAGE, /entry\.el\.append\(meta, entry\.head, entry\.madeBox, entry\.bodyBox\);/, 'outside the body, so it shows while the row is closed');
  assert.match(PAGE, /const made = O\.generatedImage\(item\.name, item\.state, result, item\.display\) \|\| viewed;/);
  assert.match(PAGE, /entry\.madeBox\.append\(img\);\n\s+placeImages\(entry\.madeBox\);/, 'loaded as a reply image is');
});

const R = require('../../media/context-ring.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

test("the context box ends with the work plan's line from the information box, and the panel reads it from there", async () => {
  const h = { compactAt: 450000, contextWindow: 475000, contextUsed: 50000, compactSource: 'window', model: { short: 'gpt-5.5' }, totals: null };
  const lines = R.meterLines(h, 'medium', 'added 3 times since the last compaction: 4,210 characters, about 1,053 tokens');
  assert.deepEqual(lines.slice(-2), ['', 'Work plan: added 3 times since the last compaction: 4,210 characters, about 1,053 tokens']);
  assert.equal(R.meterLines(h, 'medium', '').includes('Work plan: '), false);
  assert.deepEqual(R.meterLines(h, 'medium', ' '), R.meterLines(h, 'medium'), 'no line when the box says nothing');
  assert.match(PAGE, /R\.meterLines\(head, optionSels\.effort\.dataset\.current \|\| '', meterPlan\)/);
  assert.match(PAGE, /function openCtxBox\(pin\) \{\n\s+clearTimeout\(ctxTimer\);\n\s+if \(pin\) ctxPinned = true;\n\s+askMeterInfo\(\);/);
  assert.match(PAGE, /Date\.now\(\) - meterAsked < METER_INFO_MS\) return;/, 'asked at most once in a while');
  assert.match(PAGE, /m\.type === 'meterInfo'\) \{\n\s+meterPlan = typeof m\.plan === 'string' \? m\.plan\.slice\(0, 400\) : '';/);

  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  const rows = [{ label: 'Model', value: 'gpt-5.5 medium' }, { label: 'Work plan', value: 'added 2 times: 900 characters' }];
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], info: async () => rows });
  try {
    panel.fromPage({ type: 'meterInfo' });
    await new Promise((r) => setTimeout(r, 20));
    const said = panel.posted.filter((m) => m && m.type === 'meterInfo');
    assert.deepEqual(said.map((m) => m.plan), ['added 2 times: 900 characters']);
    rows.pop();
    panel.fromPage({ type: 'meterInfo' });
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(panel.posted.filter((m) => m && m.type === 'meterInfo').map((m) => m.plan), ['added 2 times: 900 characters', '']);
  } finally { chat.dispose(); }
});

test('a Codex plan card shimmers Writing plan while it is written, has no Copy then, and says Copy, Copied and Download plan', () => {
  assert.match(PAGE, /entry\.label\.classList\.toggle\('cx-shimmer', AGENT === 'Codex' && h\.writing\);/);
  assert.match(PAGE, /const PLAN_COPY = AGENT === 'Codex' \? 'Copy' : 'Copy the plan';/);
  assert.match(PAGE, /const PLAN_SAVE = AGENT === 'Codex' \? 'Download plan' : 'Download the plan as PLAN\.md';/);
  assert.match(PAGE, /entry\.copyBtn\.hidden = AGENT === 'Codex' && !!entry\.item && entry\.item\.state === 'running';/);
  assert.match(PAGE, /if \(AGENT === 'Codex'\) \{ entry\.copyBtn\.title = 'Copied'; entry\.copyBtn\.setAttribute\('aria-label', 'Copied'\); \}/);
  assert.match(PAGE, /entry\.copyBtn\.title = PLAN_COPY; entry\.copyBtn\.setAttribute\('aria-label', PLAN_COPY\);\n\s+\}, AGENT === 'Codex' \? 2000 : 1500\);/, 'back after two seconds');
  const CSS = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
  assert.match(CSS, /body:not\(\.vscode-reduce-motion\) \.plan-card \.plan-title\.cx-shimmer \{\n\s+color: transparent;/);
});
