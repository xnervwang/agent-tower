// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for what a Codex turn shows beyond its rows: an image Codex generated as its result gives it, or why it could not,
 * redrawn once the page's settings come; the warning the turn's hooks gave and Hook stats; where the context window comes
 * from in the context box; and the notice of a conversation whose working folder is gone.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const O = require('../../media/agent-own.js');
const R = require('../../media/context-ring.js');
const { rowOf } = require('../../../src/engines/codex/missing-cwd.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();

const T = 1700000000000;
function codex(events) {
  const s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  return vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: T }, ...events], s, T);
}

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

test('an image Codex generated is the one its result gives, its data or its file, and one it could not make says why', () => {
  assert.equal(O.generatedImage('imageGeneration', 'done', 'Generated an image.', { image: { url: PNG } }), PNG);
  assert.equal(O.generatedImage('imageGeneration', 'done', '', { image: { path: '/w/images/chart.png' } }), '/w/images/chart.png');
  assert.equal(O.generatedImage('imageGeneration', 'done', '/w/other.png', { image: { url: PNG, path: '/w/chart.png' } }), PNG, 'its data first');
  assert.equal(O.generatedImage('imageGeneration', 'done', '/w/from-result.png', { image: { url: 'https://x/a.png' } }), '/w/from-result.png',
    'an address that is not inline data falls back to the result');
  assert.equal(O.generatedImage('imageGeneration', 'done', '', { image: { url: 'data:text/html,<b>' } }), '');
  assert.equal(O.generatedImage('imageGeneration', 'done', '', { image: { path: 'chart.png' } }), '', 'a relative path is not read');
  assert.equal(O.generatedImage('imageGeneration', 'error', '', { image: { url: PNG } }), '', 'not a failed one');
  assert.equal(O.generatedImage('read', 'done', '', { image: { url: PNG } }), '', 'only an image the call made');

  assert.equal(O.imageFailure('imageGeneration', 'error', '\nThe prompt was refused by the safety system.\nmore'), 'The prompt was refused by the safety system.');
  assert.equal(O.imageFailure('imageGeneration', 'error', '/w/images/chart.png\nImage generation timed out'), 'Image generation timed out', 'after the file it was to be saved to');
  assert.equal(O.imageFailure('imageGeneration', 'error', '/w/images/chart.png'), '/w/images/chart.png');
  assert.equal(O.imageFailure('imageGeneration', 'error', ''), 'Image generation failed');
  assert.equal(O.imageFailure('imageGeneration', 'done', 'x'), '');
  assert.equal(O.imageFailure('shell', 'error', 'x'), '');

  const s = codex([
    { type: 'toolCall', id: 'g1', name: 'imageGeneration', input: { prompt: 'a chart' }, at: T + 1 },
    { type: 'toolResult', id: 'g1', output: 'Generated an image.', display: { image: { path: '/w/images/chart.png' } }, at: T + 2 },
  ]);
  const call = s.items.find((i) => i.kind === 'tool');
  assert.deepEqual(call.display, { image: { path: '/w/images/chart.png' } }, 'the view model keeps what the result gives');

  assert.match(PAGE, /const made = O\.generatedImage\(item\.name, item\.state, result, item\.display\) \|\| viewed;/);
  assert.match(PAGE, /const failed = made \? '' : O\.imageFailure\(item\.name, item\.state, result\);/);
  assert.match(PAGE, /\} else if \(failed\) entry\.madeBox\.append\(el\('div', 'image-failed', failed\)\);/);
  assert.match(PAGE, /entry\.madeBox\.hidden = !made && !failed;/);
  assert.match(CSS, /\.tool-image \.image-failed \{[^}]*color: var\(--vscode-errorForeground\);/);
});

test('once the page\'s settings come, the images of the calls a replay drew before them are drawn again', () => {
  assert.match(PAGE, /const imagesWere = caps\.replyImages;/);
  assert.match(PAGE, /if \(imagesWere !== caps\.replyImages\) for \(const e of nodes\.values\(\)\) if \(e\.madeBox && e\.item && e\.made\) \{ e\.made = null; fill\(e, e\.item\); \}/);
  /* Before the settings, an image of a call is drawn as the words for it (imageOff); fill() draws it again once
     entry.made no longer matches. */
  assert.match(PAGE, /if \(!caps\.replyImages && C\.imageKind\(src, true\) !== 'link'\) \{ img\.replaceWith\(imageOff\(src, img\.alt\)\); continue; \}/);
  assert.match(PAGE, /if \(made !== \(entry\.made \|\| ''\) \|\| failed !== \(entry\.madeFailed \|\| ''\)\) \{/);
});

const RUNS = [
  { id: 'h1', eventName: 'preToolUse', source: 'project', status: 'blocked', statusMessage: 'Checking the command',
    entries: [{ kind: 'feedback', text: 'rm is not allowed here' }], durationMs: 12 },
  { id: 'h2', eventName: 'stop', source: 'user', status: 'completed', statusMessage: null,
    entries: [{ kind: 'warning', text: 'Tests were not run\nbefore stopping' }, { kind: 'context', text: 'ran 0 tests' }], durationMs: 30 },
];

test('the hook runs a turn ended with go with its figures, and a hook run is not a row of the conversation', () => {
  const s = codex([
    { type: 'other', kind: 'hook/completed', id: 'hook:h1', status: 'done', title: 'PreToolUse hook', at: T + 1 },
    { type: 'text', id: 'a1', text: 'Done.', at: T + 2 },
    { type: 'turnEnd', turnId: 't1', reason: 'end', at: T + 3, hookRuns: [...RUNS, null, { id: 'h3', status: 'odd', entries: [{ kind: 'nope', text: 'x' }, { text: 4 }] }] },
  ]);
  assert.equal(s.items.some((i) => i.kind === 'other'), false, 'hook/completed is left out');
  const fig = s.items.find((i) => i.kind === 'figures');
  assert.equal(fig.hookRuns.length, 3);
  assert.deepEqual(fig.hookRuns[0], RUNS[0]);
  assert.deepEqual(fig.hookRuns[2], { id: 'h3', eventName: '', source: '', status: 'completed', statusMessage: null, entries: [{ kind: 'context', text: 'x' }], durationMs: 0 },
    'a run of an unknown shape is read as far as it goes');
  const plain = codex([{ type: 'turnEnd', turnId: 't1', reason: 'end', at: T + 3 }]).items.find((i) => i.kind === 'figures');
  assert.equal(plain.hookRuns, undefined, 'a turn without hook runs has none');
});

test('the warnings the latest turn\'s hooks gave are a banner above the message box until the next turn, with Hook stats and Dismiss hook warning', () => {
  assert.deepEqual(O.hookWarnings(RUNS), ['Tests were not run\nbefore stopping'], 'as the hook wrote it');
  assert.deepEqual(O.hookWarnings([RUNS[0]]), [], 'feedback is not a warning');
  assert.deepEqual(O.hookWarnings([RUNS[1], { ...RUNS[1], id: 'h4', entries: [{ kind: 'warning', text: ' Tests were not run\nbefore stopping ' }, { kind: 'warning', text: 'Lint is slow' }, { kind: 'warning', text: ' ' }] }]),
    ['Tests were not run\nbefore stopping', 'Lint is slow'], 'each different one once');
  assert.deepEqual(O.hookWarnings([{ status: 'running', entries: [{ kind: 'warning', text: 'not yet' }] }]), []);
  assert.deepEqual(O.hookWarnings(undefined), []);
  assert.match(PAGE, /if \(it\.kind === 'user' && it\.turn == null\) break;\n\s*if \(it\.turn != null\) \{ latest = it\.turn; break; \}/, 'the latest turn, or none once a message of yours waits for the next');
  assert.match(PAGE, /const ended = latest != null && ordered\.some\(\(e\) => e\.item && e\.item\.kind === 'figures' && e\.item\.turn === latest\);\n\s*const turn = ended && !hookDismissed\.has\(latest\) \? latest : null;/,
    'once it has ended, until it is dismissed');
  assert.match(PAGE, /drawnOnce = true;\n\s*paintHookWarning\(\);/, 'drawn as a conversation opens');
  assert.match(PAGE, /if \(\(m\.items \|\| \[\]\)\.some\(\(it\) => it && \(it\.kind === 'figures' \|\| it\.kind === 'user'\)\)\) paintHookWarning\(\);/, 'and as a turn ends or the next begins');
  assert.match(PAGE, /hookBanner\.querySelector\('\.hook-text'\)\.replaceChildren\(\.\.\.warnings\.map\(\(w\) => el\('p', 'hook-line', w\)\)\);/);
  assert.match(PAGE, /stats\.title = 'Hook stats';/);
  assert.match(PAGE, /stats\.addEventListener\('click', \(\) => openHookStats\(turnHookRuns\(hookBanner\.dataset\.turn\)\)\);/, "its Hook stats are the turn's");
  assert.match(PAGE, /\.classList\.toggle\('hook-bad', st\.blocked > 0 \|\| st\.failed > 0\);/);
  assert.match(PAGE, /dismiss\.title = 'Dismiss hook warning';/);
  assert.match(PAGE, /\$\('queued'\)\.before\(hookBanner\);/);
  assert.match(CSS, /\.hook-banner \{[^}]*border: 1px solid var\(--vscode-inputValidation-warningBorder/);
  assert.match(CSS, /\.hook-line \{[^}]*white-space: pre-wrap;/);
});

test("a turn's Hook stats count its runs, the blocked and the failed, and list each run in order with what it said", () => {
  const failed = { id: 'h4', eventName: 'postToolUse', source: 'mdm', status: 'failed', statusMessage: '  ', entries: [{ kind: 'error', text: 'exit 2' }, { kind: 'context', text: 'x' }] };
  const st = O.hookStats([...RUNS, failed, { id: 'h5', eventName: 'sessionStart', source: 'odd', status: 'stopped', entries: [] }, { id: 'h6', status: 'running', entries: [] }]);
  assert.equal(st.runs, 4, 'a run still running is not counted');
  assert.equal(st.blocked, 1);
  assert.equal(st.failed, 1);
  assert.deepEqual(st.rows.map((r) => [r.status, r.eventName, r.source]), [['Blocked', 'PreToolUse', 'Project'], ['Completed', 'Stop', 'User'], ['Failed', 'PostToolUse', 'Admin'], ['Stopped', 'SessionStart', 'Unknown']]);
  assert.equal(st.rows[0].statusMessage, 'Checking the command');
  assert.deepEqual(st.rows[0].said, [{ kind: 'Feedback', text: 'rm is not allowed here', error: false }]);
  assert.deepEqual(st.rows[1].said, [{ kind: 'Message', text: 'Tests were not run\nbefore stopping', error: false }], 'the context it gave the model is left out');
  assert.deepEqual(st.rows[2].said, [{ kind: 'Error', text: 'exit 2', error: true }]);
  assert.equal(st.rows[2].statusMessage, '');
  assert.equal(st.rows[3].silent, 'The hook did not provide a stop reason', 'one that stopped without a word says so');
  assert.equal(O.hookStats([{ id: 'b', status: 'blocked', entries: [] }]).rows[0].silent, 'The hook did not provide a reason');
  assert.equal(O.hookStats([{ id: 'f', status: 'failed', entries: [] }]).rows[0].silent, 'The hook did not provide error details');
  assert.equal(st.rows[1].silent, '');
  assert.equal(O.hookStats([]), null);
  assert.equal(O.hookStats([{ status: 'running' }]), null);
  assert.match(PAGE, /box\.setAttribute\('aria-label', 'Hook stats'\);/);
  assert.match(PAGE, /\[\['Runs', st\.runs\], \['Blocked', st\.blocked\], \['Failed', st\.failed\]\]/);
  assert.match(PAGE, /el\('div', 'hook-history', 'Run history'\)/);
  assert.match(PAGE, /window\.addEventListener\('keydown', \(e\) => \{ if \(!cover\.hidden && e\.key === 'Escape'\) \{ e\.preventDefault\(\); e\.stopImmediatePropagation\(\); shut\(\); \} \}, true\);/, 'Esc closes it');
  assert.match(PAGE, /cover\.addEventListener\('mousedown', \(e\) => \{ if \(e\.target === cover\) shut\(\); \}\);/, 'and so does a click outside it');
  /* A reply's More actions has its turn's Hook stats once a hook has run in that turn. */
  assert.match(PAGE, /\.\.\.\(hasHooks \? \[\{ id: 'hooks', label: 'Hook stats', title: '[^']+', icon: 'pulse' \}\] : \[\]\),/);
  assert.match(PAGE, /const hooked = !!O\.hookStats\(turnHookRuns\(host\.item && host\.item\.turn\)\);/);
  assert.match(PAGE, /if \(what === 'hooks'\) \{ openHookStats\(turnHookRuns\(item\.turn\)\); return; \}/);
});

test('the context box says where the window comes from, under its row', () => {
  assert.equal(R.windowNote({ kind: 'setting', value: 400000, asked: 500000 }, 'gpt-5.5'), "95% of 400.0k, Codex's maximum · agentTower.chat.codex.contextWindow for gpt-5.5, 500.0k", 'Codex works with less than asked');
  assert.equal(R.windowNote({ kind: 'setting', value: 400000 }, ''), '95% of 400.0k · agentTower.chat.codex.contextWindow');
  assert.equal(R.windowNote({ kind: 'config', value: 272000, file: '/w/.codex/config.toml' }, 'gpt-5.5'), '95% of 272.0k · model_context_window in /w/.codex/config.toml');
  assert.equal(R.windowNote({ kind: 'config', value: 272000 }, ''), '95% of 272.0k · model_context_window in config.toml');
  assert.equal(R.windowNote({ kind: 'default', value: 272000 }, 'gpt-5.5'), "95% of 272.0k · Codex's default for gpt-5.5");
  assert.equal(R.windowNote({ kind: 'other' }, 'gpt-5.5'), '');
  assert.equal(R.windowNote(null, 'gpt-5.5'), '');
  const h = { compactAt: 245000, contextWindow: 258400, contextUsed: 50000, compactSource: 'window', model: { short: 'gpt-5.5' }, totals: null,
    windowFrom: { kind: 'default', value: 272000 } };
  const lines = R.meterLines(h, 'medium');
  assert.equal(lines[lines.indexOf('Context window: 258.4k') + 1], "95% of 272.0k · Codex's default for gpt-5.5");
  assert.equal(R.meterLines({ ...h, windowFrom: null }, 'medium').some((l) => /95% of/.test(l)), false, 'no line without it');

  const s = codex([
    { type: 'usage', input: 1000, output: 10, contextWindow: 258400, compactAt: 245000, compactSource: 'window', contextWindowFrom: { kind: 'config', value: 272000, file: '/w/config.toml', bad: 1 }, at: T + 1 },
    { type: 'usage', input: 2000, output: 10, compactAt: 245000, at: T + 2 },
  ]);
  assert.deepEqual(vm.head(s).windowFrom, { kind: 'config', value: 272000, file: '/w/config.toml' }, 'kept through a usage event without one');
  assert.equal(vm.head(codex([{ type: 'usage', input: 1, output: 1, contextWindowFrom: { kind: 'guess', value: 1 }, at: T + 1 }])).windowFrom, null);
});

test('a conversation whose working folder is gone shows a notice, not a row with its detail, its folders a click copies', () => {
  const moved = rowOf({ from: '/w/old-app', to: '/w/app' }, 1, T + 1);
  const stuck = rowOf({ from: '/w/old-app' }, 2, T + 2);
  const s = codex([moved, stuck]);
  const [a, b] = s.items.filter((i) => i.kind === 'other');
  assert.equal(O.otherStyle(a), 'cwd');
  const n = O.cwdNotice(a);
  assert.equal(n.title, 'Working folder changed');
  assert.equal(n.warn, false, 'one Codex moved on from is said plainly');
  assert.deepEqual(n.parts, [{ path: '/w/old-app' }, { text: ' is no longer there, so Codex works in ' }, { path: '/w/app' }, { text: ' from now on.' }]);
  const m = O.cwdNotice(b);
  assert.equal(m.title, 'Working folder missing');
  assert.equal(m.warn, true, 'one it could not move on from is a warning');
  assert.deepEqual(m.parts[0], { path: '/w/old-app' });
  assert.equal(m.parts.filter((p) => p.path).length, 1);
  assert.deepEqual(O.cwdNotice({ otherKind: 'cwdMissing', text: 'The folder is gone.', detail: 'not json' }).parts, [{ text: 'The folder is gone.' }]);
  assert.deepEqual(O.cwdNotice({ text: '/w/a/b moved', detail: { from: '/w/a', to: '/w/a/b' } }).parts, [{ path: '/w/a/b' }, { text: ' moved' }], 'the longer folder where both start');
  assert.match(PAGE, /if \(style === 'cwd'\) \{ createCwd\(entry\); return; \}/);
  assert.match(PAGE, /if \(entry\.cwd\) \{ fillCwd\(entry, item\); return; \}/);
  assert.match(PAGE, /entry\.el\.className = `cwd-notice\$\{n\.warn \? ' cwd-warning' : ''\}`;/);
  assert.match(CSS, /\.cwd-notice\.cwd-warning \{\s*color: var\(--vscode-editorWarning-foreground\);/, 'one Codex could not move on from in the warning colour');
  assert.match(PAGE, /api\.postMessage\(\{ type: 'copy', text: p\.path \}\);/);
  assert.match(CSS, /button\.cwd-path \{/);
});

test("a folder too long for its line breaks inside its button with each line starting at the button's left edge", () => {
  const pageFiles = require('../../src/ui/page-files');
  const { rulesOf, el, cascade } = require('./css-cascade');
  const media = path.join(ROOT, 'media');
  const rules = pageFiles.STYLES.filter((s) => s[0] === 'media')
    .flatMap(([, file]) => rulesOf(fs.readFileSync(path.join(media, file), 'utf8'), file));
  const { computed } = cascade(rules);
  const folder = el('button', { classes: ['cwd-path'] });
  el('body', { attrs: { 'data-agent': 'Codex' } }, [el('main', { id: 'log' }, [
    el('div', { classes: ['cwd-notice'] }, [el('span', { classes: ['cwd-text'] }, [folder])])])]);
  assert.match(String(computed(folder, 'text-align')), /^(start|left)$/,
    "a button centres its text unless told otherwise, which would centre the folder's second line");
});
