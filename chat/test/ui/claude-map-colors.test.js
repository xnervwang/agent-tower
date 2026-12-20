// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours and marks of a Claude Code or OpenCode conversation's Agent map as the Claude Code panel's new look
 * draws them (media/chat.js meDot, media/agent-map-detail.css): this conversation's dot, on its row and before the
 * title of its details, is its tab's dot: on a Claude Code page the running mark while its turn runs, red while it
 * waits for you, and the quiet ink at .75 otherwise. While the work a row shows is running, its dot and the dots
 * before the title and before a count in its details are the running mark, three dots 12px across in the working
 * mark. A row's figures stop the mark's size plus 10px short of its edge, and its chevron sits in that gap, 7px from
 * the edge. The dialog has the raised surface, its border and its shadow. Its title and this conversation's row are in
 * the strong ink and the other rows in the read ink; ×, the back button and the chevrons are in the dialog's quiet
 * ink. A Codex page names its row without a title "This conversation".
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const { rulesOf, of } = require('./css-rules');
const { colour, resolve } = require('./palette');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
const MAP = rulesOf(fs.readFileSync(path.join(MEDIA, 'agent-map-detail.css'), 'utf8'));
const CHAT = rulesOf(fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8'));

/* The page's line that `re` matches, run with `ctx` for what it uses; the value of the constant `name` it declares. */
function constant(re, name, ctx) {
  const m = re.exec(PAGE);
  assert.ok(m, `chat.js declares ${name}`);
  const c = vm.createContext({ ...ctx });
  vm.runInContext(`${m[0]}\nthis.out = ${name};`, c);
  return c.out;
}
const NOT_CODEX = 'body[data-look="panel"]';
const at = (sel) => of(MAP, sel);

test("this conversation's dot is its tab's dot", () => {
  /* An OpenCode page (no ClaudeMapStates): the tab's dot, so red while a request waits on you and ringed while only work
     it started runs, as the tab and the conversation's row in the side bar draw it. */
  const meDot = constant(/\n {2}const meDot = [^\n]+\n/, 'meDot', { MS: null, entriesOf: () => [] });
  assert.deepEqual(['working', 'waiting', 'background', 'stopped', undefined, 'other'].map((dot) => meDot({ dot })),
    ['working', 'waiting', 'background', 'stopped', 'stopped', 'stopped']);
  /* A Claude Code page: the tab's dot, and the ring too while no turn runs and a row of the map does (claude-map-states.js meDot). */
  const S = require('../../media/claude-map-states.js');
  const ccDot = constant(/\n {2}const meDot = [^\n]+\n/, 'meDot', { MS: S, entriesOf: (m) => m.rows, listOf: (v) => (Array.isArray(v) ? v : []) });
  assert.deepEqual(['working', 'waiting', 'stopped'].map((dot) => ccDot({ dot }, { rows: [{ dot: 'working' }] })), ['working', 'waiting', 'background']);
  assert.equal(ccDot({ dot: 'stopped' }, { rows: [{ ended: true }] }), 'stopped');
  assert.match(PAGE, /const c = mapCard\('me', LOOK === 'panel' \? meDot\(me, m\) : me\.dot \|\| 'stopped', me\.title \|\| ME_NAME,/, 'on its row; a Codex page keeps its own');
  assert.match(PAGE, /if \(LOOK === 'panel' && mapDetail === ME_KEY\) \{[\s\S]{0,600}?el\('span', `map-dot dot-\$\{meDot\(me, m\)\}`\), el\('h3', 'map-title', me\.title \|\| ME_NAME\)/,
    'and before the title of its details');
  const idle = at(`${NOT_CODEX} .map-main .map-dot.dot-stopped`);
  assert.deepEqual([idle.background, idle.opacity], ['var(--cc-dialog-quiet)', '.75'], 'idle: the quiet ink at .75');
  assert.deepEqual(at(`${NOT_CODEX} .map-top > .map-dot.dot-stopped`), idle);
});

test('a row\'s dot, a title\'s in details and a count\'s, while it runs, is the running mark: three dots 12px across in the working mark', () => {
  for (const sel of [`${NOT_CODEX} :is(.map-tree, .map-tasks) .map-line > .map-dot.dot-working`, `${NOT_CODEX} .map-top > .map-dot.dot-working`,
    `${NOT_CODEX} .map-me-detail > .map-status > .map-dot.dot-working`]) {
    const d = at(sel);
    assert.equal(d.background, 'var(--map-working-mark)', sel);
    assert.equal(d.scale, '1.71429', `${sel}: the 7px dot at 12/7 of its size`);
    assert.deepEqual([d.border, d['border-radius']], ['0', '0']);
    assert.match(d.mask, /^url\("data:image\/svg\+xml,.*cx='1\.3' cy='6' r='1\.2'.*cx='6' cy='6' r='2\.5'.*cx='10\.7' cy='6' r='1\.2'.*"\) center \/ contain no-repeat$/,
      'three dots, the middle one the larger');
  }
  assert.equal(at(`${NOT_CODEX} .map-dialog`)['--map-working-mark'], 'var(--vscode-progressBar-background)', "an OpenCode page's: a running call's dot");
  assert.equal(at('body[data-agent="Claude Code"]:not(.vscode-high-contrast) .map-dialog')['--map-working-mark'],
    'rgb(from color-mix(in srgb, var(--cc-edge), var(--cc-lift)) r g b / 1)', "a Claude Code page's: its edge mixed with the faint light");
  assert.equal(resolve(at('body.vscode-high-contrast[data-agent="Claude Code"] .map-dialog')['--map-working-mark']), colour('claude-code', 'icon'), 'the icon\'s orange in high contrast');
  assert.equal(resolve(at('body.vscode-high-contrast-light[data-agent="Claude Code"] .map-dialog')['--map-working-mark']), colour('claude-code', 'deep'), 'its deeper orange in high contrast light');
  assert.deepEqual([of(CHAT, 'body[data-agent="Claude Code"]:not(.vscode-high-contrast)')['--cc-edge'], of(CHAT, 'body.vscode-light[data-agent="Claude Code"]')['--cc-edge']],
    ['var(--cc-mark)', 'var(--cc-clay)'], "the edge: the icon's orange, its deeper orange in a light theme");
  assert.deepEqual([of(CHAT, 'body[data-agent="Claude Code"]:not(.vscode-high-contrast)')['--cc-mark'], of(CHAT, 'body[data-agent="Claude Code"]:not(.vscode-high-contrast)')['--cc-clay']].map(resolve),
    [colour('claude-code', 'icon'), colour('claude-code', 'deep')]);
});

test("a row's figures end the mark's size and 10px from its edge, its chevron 7px from the edge in the dialog's quiet ink", () => {
  const ROOM = 'calc(var(--cc-icon, 16px) + 10px)';
  const row = at('.map-card.map-row');
  assert.equal(row['grid-template-columns'], 'minmax(0, 1fr) auto', 'two columns: the chevron is out of the grid');
  assert.equal(row.padding, `6px ${ROOM} 6px 8px`);
  assert.equal(row.position, 'relative');
  assert.equal(at(`${NOT_CODEX} :is(.map-tree, .map-tasks) .map-card`).padding, `5px ${ROOM} 5px 8px`, 'in the tree and among the tasks');
  for (const sel of ['.map-row > .map-go', `${NOT_CODEX} .map-main > .map-go`]) {
    const go = at(sel);
    assert.deepEqual([go.position, go.top, go.right, go.color], ['absolute', 'calc(50% - 8px)', '7px', 'var(--cc-dialog-quiet)'], sel);
  }
  assert.equal(at('.map-row:hover > .map-go').color, 'inherit', "the row's ink under the pointer");
  assert.equal(at(`${NOT_CODEX} .map-main:hover > .map-go`).color, 'inherit');
});

test('the dialog on the raised surface inside its edge with its shadow; its title and this conversation\'s row in the strong ink, the others in the read ink', () => {
  const dlg = at(`${NOT_CODEX} .map-dialog`);
  assert.deepEqual([dlg['background-color'], dlg['border-color'], dlg['box-shadow']], ['var(--at-raised)', 'var(--at-float-border)', 'var(--at-float-shadow)']);
  const root = of(CHAT, ':root');
  assert.equal(root['--at-float-border'], 'color-mix(in srgb, var(--at-fg) 16%, transparent)', 'the edge: the text colour at 16%');
  assert.equal(root['--at-float-shadow'], '0 0 0 1px rgb(0 0 0 / 0.28), 0 2px 6px rgb(0 0 0 / 0.24), 0 14px 36px rgb(0 0 0 / 0.44)');
  assert.equal(at(`${NOT_CODEX} .map-top > .map-title`).color, 'var(--cc-ink-strong)');
  assert.equal(at(`${NOT_CODEX} .map-tree > .map-card.map-main`).color, 'var(--cc-ink-strong)');
  assert.equal(at(`${NOT_CODEX} :is(.map-tree, .map-tasks) .map-card`).color, 'var(--cc-ink-read)');
  assert.equal(at(`${NOT_CODEX} .map-me-detail .map-state`).color, 'var(--cc-ink-strong)', 'Working or Idle in the details');
  assert.equal(at(`${NOT_CODEX} .map-me-detail > .map-counts`).color, 'var(--cc-ink-strong)', 'and the count of subagents');
  assert.equal(at(`${NOT_CODEX} .map-top > :is(.map-close, .map-back)`).color, 'var(--cc-dialog-quiet)', '× and the back button in the quiet ink');
  assert.equal(at(`${NOT_CODEX} .map-top > :is(.map-close, .map-back):hover`).color, 'var(--cc-primary)', 'and in the text colour under the pointer');
});

test('a Codex page names this conversation\'s row without a title its own way; the other two pages as the Claude Code panel does', () => {
  const re = /\n {2}const ME_NAME = [^\n]+\n/;
  assert.equal(constant(re, 'ME_NAME', { AGENT: 'Codex', LOOK: 'codex' }), 'This conversation');
  for (const agent of ['Claude Code', 'OpenCode']) assert.equal(constant(re, 'ME_NAME', { AGENT: agent, LOOK: agent === 'Codex' ? 'codex' : 'panel' }), 'This session', agent);
});
