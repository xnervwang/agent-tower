// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Open diff on an edit's or a write's row of a Claude Code or OpenCode page as the Claude Code panel's new look draws it
 * (chat.js P.opensDiff, media/claude-open-diff.css): none while the call's permission request waits, and then no arrow
 * on the row either; once answered, the panel's own ChangesPlusMinus icon, a rounded square with a plus over a minus in
 * it, drawn in lines the panel's icon size, stroked 1.25 of its 16 units with round ends, in the quiet ink, its right
 * edge 6px before the counts (2px before the box the panel gives them, which reaches 4px before them); none while the
 * row's change is folded away.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const P = require('../../media/chat.js');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-open-diff.css'), 'utf8');
const PAGE = 'body:not([data-agent="Codex"])';
const T = 1700000000000;

/* Each rule of a sheet: its selectors, one string each, and its declarations as a map; the rules inside an @media or
   an @container are listed with the others, `media` naming the condition. */
function rules(css) {
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  let media = '';
  for (const m of flat.matchAll(/(@[^{}]+)\{|([^{}]+)\{([^{}]*)\}|\}/g)) {
    if (m[1]) { media = m[1].trim(); continue; }
    if (!m[2]) { media = ''; continue; }
    const decls = {};
    for (const d of m[3].split(';')) {
      const i = d.indexOf(':');
      if (i > 0) decls[d.slice(0, i).trim()] = d.slice(i + 1).trim();
    }
    out.push({ selectors: splitList(m[2].trim()), decls, media });
  }
  return out;
}
/* A selector list split at its top-level commas (not those inside :is(), :not() or :has()). */
function splitList(s) {
  const out = [];
  let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')') depth--;
    else if (s[i] === ',' && depth === 0) { out.push(s.slice(from, i).trim()); from = i + 1; }
  }
  out.push(s.slice(from).trim());
  return out;
}
const RULES = rules(SHEET);
/* The declarations of the rule with `selector` among its selectors, outside any @media unless `media` names one. */
function decls(selector, media = '') {
  const r = RULES.find((x) => x.media === media && x.selectors.includes(selector));
  assert.ok(r, `a rule for ${selector}${media ? ` in ${media}` : ''}`);
  return r.decls;
}

/* A Claude Code or OpenCode turn of one Edit whose permission request is asked, then answered, then the call's result:
   the call's item after each step. */
function editSteps(engine) {
  const input = { file_path: '/w/rates.py', old_string: 'RATE = 1', new_string: 'RATE = 10' };
  const events = [
    { type: 'ui.agent', engine },
    { type: 'turnStart', turnId: 't1', at: T },
    { type: 'toolCall', id: 'c1', name: engine === 'opencode' ? 'edit' : 'Edit', input, at: T + 1 },
    { type: 'permission', requestId: 'r1', toolId: 'c1', request: { kind: 'edit', tool: 'Edit', title: 'Allow Edit?', path: '/w/rates.py' }, at: T + 2 },
    { type: 'permissionSettled', requestId: 'r1', decision: 'allow', at: T + 3 },
    { type: 'toolResult', id: 'c1', content: 'The file /w/rates.py has been updated successfully.', at: T + 4 },
  ];
  const after = (n) => vm.reduceAll(events.slice(0, n), vm.initialState(), T + 10).items.find((i) => i.kind === 'tool');
  return { asked: after(4), answered: after(5), done: after(6) };
}

for (const [engine, agent] of [['claude', 'Claude Code'], ['opencode', 'OpenCode']]) {
  test(`on ${agent === 'OpenCode' ? 'an' : 'a'} ${agent} page an edit's row has no Open diff while its request waits, and has it once answered`, () => {
    const { asked, answered, done } = editSteps(engine);
    assert.ok(asked && asked.permissionItem && asked.state === 'running', 'the call waits on its request');
    assert.ok(asked.change && asked.change.kind === 'edit', 'and already has the change its input makes');
    assert.equal(P.opensDiff(asked, agent), false, 'no Open diff while the request waits');
    assert.equal(P.opensDiff(answered, agent), true, 'Open diff once the request is answered, before the result');
    assert.equal(P.opensDiff(done, agent), true, 'and with the result');
    assert.equal(P.opensDiff(done, 'Codex'), false, "Codex's page has none");
  });
}

/* A Claude Code turn of one Edit whose request is answered with `decision`, then the call's result `result`: the call's
   item at the end. */
function editEnded(decision, result) {
  const input = { file_path: '/w/rates.py', old_string: 'RATE = 1', new_string: 'RATE = 10' };
  const events = [
    { type: 'ui.agent', engine: 'claude' },
    { type: 'turnStart', turnId: 't1', at: T },
    { type: 'toolCall', id: 'c1', name: 'Edit', input, at: T + 1 },
    { type: 'permission', requestId: 'r1', toolId: 'c1', request: { kind: 'edit', tool: 'Edit', title: 'Allow Edit?', path: '/w/rates.py' }, at: T + 2 },
    { type: 'permissionSettled', requestId: 'r1', decision, at: T + 3 },
    { type: 'toolResult', id: 'c1', at: T + 4, ...result },
  ];
  return vm.reduceAll(events, vm.initialState(), T + 10).items.find((i) => i.kind === 'tool');
}
const DECLINED_TEXT = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

test("on a Claude Code page an edit you declined or stopped keeps Open diff, as the panel's row of it does, and so does one that failed", () => {
  const declined = editEnded('deny', { isError: true, content: DECLINED_TEXT });
  assert.equal(declined.state, 'error', 'the call ended in an error');
  assert.equal(P.outcomeOf('Claude Code', declined).label, 'Declined');
  assert.equal(P.opensDiff(declined, 'Claude Code'), true, 'Open diff on the Declined row');
  assert.equal(P.opensDiff(declined, 'Codex'), false, "Codex's page has none");
  const stopped = editEnded('allow', { isError: true, content: 'Stopped', outcome: 'interrupted' });
  assert.equal(P.outcomeOf('Claude Code', stopped).label, 'Stopped');
  assert.equal(P.opensDiff(stopped, 'Claude Code'), true, 'Open diff on the Stopped row');
  const failed = editEnded('allow', { isError: true, content: 'String to replace not found in file.' });
  assert.equal(P.outcomeOf('Claude Code', failed), null);
  assert.equal(P.opensDiff(failed, 'Claude Code'), true, 'an edit that failed opens what it asked to change');
});

test('the sheet comes after claude-row-look.css, whose placing of the button it adds to, and is for a Claude Code or OpenCode page only', () => {
  assert.ok(at('claude-open-diff.css') > at('claude-row-look.css') && at('claude-row-look.css') >= 0);
  for (const r of RULES) for (const s of r.selectors) assert.ok(s.startsWith(PAGE), s);
});

test('the mark is drawn in lines on 16 units, stroked 1.25 with round ends and joins, as the panel\'s icons', () => {
  const v = decls(PAGE)['--cc-open-diff-sign'];
  const m = /^url\("data:image\/svg\+xml,(.*)"\)$/.exec(v || '');
  assert.ok(m, 'an SVG data URL');
  const svg = decodeURIComponent(m[1]);
  assert.match(svg, /^<svg xmlns='http:\/\/www\.w3\.org\/2000\/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1\.25' stroke-linecap='round' stroke-linejoin='round'>/);
  /* The panel's ChangesPlusMinus icon in its 16-unit box, with the panel's own paths: a rounded square, a plus whose
     bar is at y 6.625 and whose stem runs from 5.25 to 8, and a minus at y 10.375, both 2.75 units wide and centred. */
  const paths = [...svg.matchAll(/<path d='([^']+)'\/>/g)].map((x) => x[1]);
  assert.deepEqual(paths, [
    'M11.475 2.125L4.525 2.125C3.685 2.125 3.265 2.125 2.944 2.288C2.662 2.432 2.432 2.662 2.288 2.944C2.125 3.265 2.125 3.685 2.125 4.525L2.125 11.475C2.125 12.315 2.125 12.735 2.288 13.056C2.432 13.338 2.662 13.568 2.944 13.712C3.265 13.875 3.685 13.875 4.525 13.875L11.475 13.875C12.315 13.875 12.735 13.875 13.056 13.712C13.338 13.568 13.568 13.338 13.712 13.056C13.875 12.735 13.875 12.315 13.875 11.475L13.875 4.525C13.875 3.685 13.875 3.265 13.712 2.944C13.568 2.662 13.338 2.432 13.056 2.288C12.735 2.125 12.315 2.125 11.475 2.125Z',
    'M6.625 6.625L9.375 6.625M8 5.25L8 8M6.625 10.375L9.375 10.375',
  ], "the panel's square and its plus over its minus");
});

test('the mark replaces the icon font\'s glyph, the icon size in the quiet ink, in the text\'s colour in forced colours', () => {
  assert.equal(decls(`${PAGE} .tool-head > .tool-open-diff`).color, 'var(--cc-quiet, var(--muted))');
  const icon = decls(`${PAGE} .tool-head > .tool-open-diff > .codicon`);
  assert.deepEqual([icon.width, icon.height, icon.background, icon.mask],
    ['var(--cc-icon, 16px)', 'var(--cc-icon, 16px)', 'currentColor', 'var(--cc-open-diff-sign) center / 100% 100% no-repeat']);
  assert.equal(decls(`${PAGE} .tool-head > .tool-open-diff > .codicon::before`).content, 'none');
  const forced = decls(`${PAGE} .tool-head > .tool-open-diff > .codicon`, '@media (forced-colors: active)');
  assert.deepEqual([forced['forced-color-adjust'], forced.background], ['none', 'ButtonText']);
});

test('before a row\'s counts the button ends 6px before them, 2px before the box the panel gives them', () => {
  assert.equal(decls(`${PAGE} .tool-head:has(> .tool-state > :is(.n-add, .n-del)) > .tool-act.tool-open-diff:not([hidden])`)['margin-right'], '6px');
});

test('a row whose change is folded has no Open diff, and a waiting edit\'s row no arrow', () => {
  assert.equal(decls(`${PAGE} .tool:not(.open) > .tool-head > .tool-act.tool-open-diff`).display, 'none');
  assert.equal(decls(`${PAGE} .tool.waiting:has(> .tool-body > .tool-diff:not([hidden])) > .tool-head > :is(.chev, .tool-state)::before`).display, 'none');
});
