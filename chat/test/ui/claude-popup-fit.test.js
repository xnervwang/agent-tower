// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for how menus and dialogs over Claude Code and OpenCode pages are fitted, as the Claude Code panel's new look
 * fits its own (media/claude-popup-fit.css, media/claude-context-hues.css):
 * - the / and @ lists and the model menu take a share of the view that the page measures under its header (floatH in
 *   chat.js), within the room above the box;
 * - the @ list's rows run up to its scroll bar while it scrolls;
 * - Status's label column;
 * - a dialog's add button in the title bar, and the MCP servers dialog's link;
 * - the context's categories, coloured by the ids Claude Code gives them, from the host's event to the page's swatches.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const U = require('../../media/context-usage.js');
const vm = require('../../src/ui/view-model');
const { contextEventOf } = require('../../src/ui/chat-panel');
const { at } = require('./page-order');
const { colour, resolve } = require('./palette');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');
const FIT = read('claude-popup-fit.css');
const HUES = read('claude-context-hues.css');
const PAGE = chatText.script();
const EXTRAS = read('claude-extras.js');
const SCOPE = 'body[data-look="panel"] ';
const flat = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');

/* The declarations of the top-level rule whose selector is exactly `sel`, as a map of property to value. */
function rule(css, sel) {
  const blocks = [];
  let depth = 0, start = 0, head = '';
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '{') { if (depth === 0) { head = text.slice(start, i).trim(); start = i + 1; } depth++; }
    else if (text[i] === '}') { depth--; if (depth === 0) { blocks.push([head, text.slice(start, i)]); start = i + 1; } }
  }
  const got = blocks.find(([h]) => h === sel);
  assert.ok(got, `a rule for ${sel}`);
  return Object.fromEntries(got[1].split(';').map((d) => d.split(':')).filter((d) => d.length >= 2).map(([k, ...v]) => [k.trim(), v.join(':').trim()]));
}

test('the sheets come after those whose rules they replace, the fitting before the last sheet', () => {
  for (const before of ['chat.css', 'claude-extras.css', 'claude-look.css', 'claude-file-rows.css']) assert.ok(at(before) < at('claude-popup-fit.css'), before);
  assert.ok(at('claude-popup-fit.css') < at('claude-view-under.css'), 'claude-view-under.css stays last');
  assert.equal(at('claude-context-hues.css'), at('context-usage.css') + 1, 'the hues right after the dialog\'s sheet');
});

test('the menus take a share of the view the page measures, within the room left above the box', () => {
  assert.equal(rule(FIT, `${SCOPE}:is(#menu, #modelMenu)`)['--menu-room'],
    'max(3em, min(120px, var(--menu-view, 100vh) - var(--menu-lift, 110px) - 64px), var(--menu-view, 100vh) - var(--menu-lift, 110px) - 70px)');
  assert.equal(rule(FIT, `${SCOPE}#menu:is([data-kind="slash"], [data-kind="at"])`)['max-height'], 'min(max(24em, var(--menu-view, 100vh) / 2), 32em, var(--menu-room))');
  assert.equal(rule(FIT, `${SCOPE}#modelMenu`)['max-height'], 'min(max(34em, var(--menu-view, 100vh) * .6), 44em, var(--menu-room))');
  /* On a page other than Codex's, chat.js sets two variables on the dock the menus sit in: --menu-view, the height
     from the top of #middle (the part of the page under its header) to the bottom of the box plus 51px, and
     --menu-lift, the box's padding box. */
  const block = /if \(f\.height && LOOK === 'panel'\) \{([\s\S]*?)\n    \}/.exec(PAGE);
  assert.ok(block, "floatH's block for a page other than Codex's");
  assert.match(block[1], /putVar\(dock, '--menu-view', `\$\{Math\.round\(f\.bottom - \(mid \? mid\.getBoundingClientRect\(\)\.top : 0\)\) \+ 51\}px`\);/);
  assert.match(block[1], /putVar\(dock, '--menu-lift', `\$\{padded\}px`\);/);
});

test("the @ list's rows run up to its bar while it scrolls", () => {
  assert.equal(rule(FIT, `${SCOPE}#menu[data-kind="at"]`)['container-type'], 'scroll-state');
  assert.match(flat(FIT), /@container scroll-state\(scrollable: y\) \{ body\[data-look="panel"\] #menu\[data-kind="at"\] \.menu-item \{ --row-end: 0px; \} \}/);
  assert.match(read('claude-file-rows.css'), /margin-inline: var\(--inset\) var\(--row-end, 0px\);/, 'the rows end where --row-end says');
});

test("Status's labels take the widest word among them, up to 40%", () => {
  assert.equal(rule(FIT, `${SCOPE}.cl-cover .cl-status-box:not(.cl-mcp-box) .cl-rows`)['grid-template-columns'], 'minmax(min-content, 40%) minmax(0, 1fr)');
});

test("a dialog's add button sits in the title bar and shows only its mark on a narrow page", () => {
  assert.equal(rule(FIT, `${SCOPE}.cl-cover:has(.cl-dialog-head-slot > .cl-hook-add)`)['container-type'], 'inline-size');
  const b = rule(FIT, `${SCOPE}.cl-dialog-head-slot > .cl-hook-add`);
  assert.deepEqual([b.gap, b.margin, b.padding, b['font-weight'], b['line-height'], b.color, b['border-radius']],
    ['2px', 'calc((max(24px, 1lh + 3px) - 1lh - 6px) / 2) 0 0 0', '3px 6px 3px 3px', '500', 'max(18px, 1.4em)', 'var(--cc-primary)', '6px']);
  assert.equal(rule(FIT, `${SCOPE}.cl-dialog-head-slot > .cl-hook-add:hover`).background, 'var(--at-fill-hover)');
  assert.equal(rule(FIT, 'body.vscode-high-contrast[data-look="panel"] .cl-dialog-head-slot > .cl-hook-add > span')['text-decoration'], 'underline');
  assert.equal(rule(FIT, 'body.vscode-high-contrast[data-look="panel"] .cl-dialog-head-slot > .cl-hook-add:hover:not(:focus-visible)').outline, '1px dashed var(--at-accent)');
  const narrow = /@container \(width <= 22em\) \{(.*?\}) \}/.exec(flat(FIT));
  assert.ok(narrow, 'a query for a page at most 22em wide');
  assert.match(narrow[1], /\.cl-hook-add \{ margin: calc\(\(max\(24px, 1lh \+ 3px\) - 28px\) \/ 2\) -3px -2px 0; padding: calc\(14px - var\(--cc-icon\) \/ 2\); \}/);
  assert.match(narrow[1], /\.cl-hook-add > span \{ position: absolute; overflow: hidden; clip-path: inset\(50%\); white-space: nowrap; width: 1px; height: 1px; \}/);
  /* For both Add server and Add hook, the words sit in a span of their own and the button has them as its title. */
  for (const words of ['Add server', 'Add hook']) {
    /* Add server's span also has a class name, for the MCP dialog's narrow view (claude-extras.css). */
    assert.match(EXTRAS, new RegExp(`b\\.append\\(icon\\('add'\\), el\\('span', (?:null|'cl-hook-add-words'), '${words}'\\)\\);\\s*(?:/\\*[^*]*\\*/\\s*)?b\\.title = '${words}';`), words);
  }
});

test('the add button ends 3px before the close button, and against it on a narrow page, without overlapping it', () => {
  const css = read('claude-extras.css');
  /* The right value of a margin shorthand whose top value is a calc(). */
  const right = (m) => parseFloat(/\) (\S+) \S+ \S+$/.exec(m)[1]);
  const slot = parseFloat(rule(css, `${SCOPE}:is(.cl-mcp-box, .cl-hooks-box) .cl-dialog-head-slot`)['margin-right']);
  const gap = parseFloat(rule(css, `${SCOPE}.cl-cover > .cl-dialog-box > .cl-dialog-head`).gap);
  const close = parseFloat(rule(css, `${SCOPE}.cl-cover .cl-dialog-head > .cl-icon-btn:last-child`).margin.split(' ')[3]);
  const between = (add) => add + slot + gap + close;
  assert.equal(between(right(rule(FIT, `${SCOPE}.cl-dialog-head-slot > .cl-hook-add`).margin)), 3);
  const narrow = /@container \(width <= 22em\) \{.*?\.cl-hook-add \{ margin: (calc\(.*?\) \S+ \S+ \S+);/.exec(flat(FIT));
  assert.ok(narrow, "the narrow page's margin");
  assert.equal(between(right(narrow[1])), 0);
});

test("the MCP servers dialog's link in the panel's link colour", () => {
  assert.equal(rule(FIT, 'body.vscode-dark[data-look="panel"] .cl-mcp-box .cl-link').color,
    'oklab(from rgb(from color-mix(in srgb, var(--vscode-textLink-foreground), var(--cc-lift)) r g b / calc(alpha * 2)) max(l, .76) a b / 1)');
  assert.equal(rule(FIT, 'body.vscode-light[data-look="panel"] .cl-mcp-box .cl-link').color, 'oklab(from var(--vscode-textLink-foreground) min(l, .52) a b / 1)');
  const hc = rule(FIT, 'body.vscode-high-contrast[data-look="panel"] .cl-mcp-box .cl-link');
  assert.deepEqual([hc['text-decoration'], hc['text-underline-offset']], ['underline color-mix(in srgb, currentColor 75%, transparent)', '2px']);
});

test("the categories' ids go from the agent's answer to the page's head", () => {
  const ev = contextEventOf({ totalTokens: 9, maxTokens: 100, categories: [{ id: 'system_prompt', name: 'System prompt', tokens: 5, kind: 'used' },
    { name: 'Odd one', tokens: 4, kind: 'used' }, { id: 'free_space', name: 'Free space', tokens: 91, kind: 'free' }] });
  assert.deepEqual(ev.categories, [{ label: 'System prompt', tokens: 5, id: 'system_prompt' }, { label: 'Odd one', tokens: 4 }, { label: 'Free space', tokens: 91, id: 'free_space', free: true }]);
  const h = vm.head(vm.reduce(vm.initialState(), { ...ev, categories: [...ev.categories, { label: 'Strange', tokens: 2, id: 'Not An Id!' }] }, 1));
  assert.deepEqual(h.contextDetail.categories.map((c) => c.id), ['system_prompt', undefined, 'free_space', undefined], 'an id the panel has no colour name for is dropped');
});

test('a category that Claude Code names takes its colour from its id, and any other the chart colour of its place in the table', () => {
  const cat = (label, id, extra) => ({ label, tokens: 10, ...(id ? { id } : {}), ...extra });
  const h = { contextDetail: { categories: [cat('System prompt', 'system_prompt'), cat('System tools', 'system_tools'), cat('MCP tools', 'mcp_tools'),
    cat('MCP server instructions', 'mcp_instructions'), cat('Custom agents', 'custom_agents'), cat('Memory files', 'memory_files'), cat('Skills', 'skills'),
    cat('Messages', 'messages'), cat('Autocompact buffer', 'autocompact_buffer'), cat('Plugins'), cat('Free space', 'free_space', { free: true })] } };
  const sw = U.swatches(h);
  const second = (label) => sw.get(label).split(' ')[1];
  assert.deepEqual(['System prompt', 'System tools', 'MCP tools', 'MCP server instructions', 'Custom agents', 'Memory files', 'Skills', 'Messages', 'Autocompact buffer'].map(second),
    ['cu-c-prompt', 'cu-c-tools', 'cu-c-servers', 'cu-c-server-text', 'cu-c-agents', 'cu-c-memory', 'cu-c-skills', 'cu-c-messages', 'cu-c-buffer']);
  /* Plugins is the ninth row of the table (the buffer comes last), so it takes the first of the eight chart colours
     again. */
  assert.equal(second('Plugins'), 'cu-chart-1');
  assert.equal(sw.get('Free space'), '', 'free space has no swatch class: the hairline');
  assert.equal(sw.get('System prompt').split(' ')[0], 'sw-0', "the agent's order stays first, for a Codex page");
  const none = U.swatches({ contextDetail: { categories: [cat('One'), cat('Two'), cat('Compact buffer')] } });
  assert.deepEqual([...none.values()], ['sw-0 cu-chart-1', 'sw-1 cu-chart-2', 'sw-buffer cu-c-buffer'], 'without ids: the chart colours in order, the buffer by its name');
});

test("the hues are the panel's: Claude's orange rotated, at one of three lightnesses for each kind of theme, and the buffer in the quiet ink", () => {
  const dark = rule(HUES, 'body[data-look="panel"]');
  assert.deepEqual([dark['--cu-deep'], dark['--cu-mid'], dark['--cu-pale'], resolve(dark['--cu-orange'])], ['.62', '.72', '.83', colour('claude-code', 'orange')]);
  const want = { messages: 'mid) .12 calc(h + 210', prompt: 'pale) .12 calc(h + 50', tools: 'deep) .15 calc(h + 260', servers: 'deep) .1 calc(h + 150',
    'server-text': 'pale) .08 calc(h + 135', agents: 'deep) .07 calc(h + 25', memory: 'mid) .14 calc(h + 95', skills: 'mid) .15 calc(h + 315' };
  for (const [k, v] of Object.entries(want)) {
    assert.equal(dark[`--context-${k}`], `oklch(from var(--cu-orange) var(--cu-${v}))`, k);
    assert.equal(rule(HUES, `${SCOPE}.cu-c-${k}`).background, `var(--context-${k})`, k);
  }
  assert.equal(dark['--context-buffer'], 'var(--cc-dialog-quiet)');
  assert.equal(rule(HUES, `${SCOPE}.cu-c-buffer`).background, 'var(--context-buffer)');
  const light = rule(HUES, 'body:is(.vscode-light, .vscode-high-contrast-light)[data-look="panel"]');
  assert.deepEqual([light['--cu-deep'], light['--cu-mid'], light['--cu-pale']], ['.44', '.56', '.65']);
  assert.equal(rule(HUES, 'body.vscode-high-contrast[data-look="panel"]')['--context-buffer'], 'color-mix(in srgb, var(--cc-primary) 55%, var(--at-bg))');
  const charts = ['rgb(from var(--vscode-charts-orange, #f97316) r g b / 1)', 'var(--vscode-charts-blue, #3b82f6)', 'var(--vscode-charts-green, #22c55e)',
    'var(--vscode-charts-yellow, #eab308)', 'var(--vscode-charts-purple, #a855f7)', 'var(--vscode-charts-red, #ef4444)', 'var(--vscode-terminal-ansiCyan)',
    'var(--vscode-charts-foreground, #888)'];
  charts.forEach((c, i) => assert.equal(rule(HUES, `${SCOPE}.cu-chart-${i + 1}`).background, c, `chart ${i + 1}`));
  assert.equal(rule(HUES, 'body[data-look="panel"]:not(.vscode-high-contrast) .cu-row:not(.cu-head) .cu-sw:not([class*="sw-"])').background, 'var(--at-hairline-strong)');
});


test("the MCP servers dialog with no server is laid out as the panel's empty state", () => {
  const none = rule(FIT, `${SCOPE}.cl-mcp-box .cl-mcp-none`);
  assert.deepEqual([none.margin, none.padding, none['border-bottom']], ['0', '24px 0', 'none'], '24px over and under its line, no edge of its own');
  const foot = rule(FIT, `${SCOPE}.cl-mcp-box .cl-mcp-none ~ .cl-hook-foot`);
  assert.deepEqual([foot.display, foot['margin-top'], foot['padding-top'], foot['border-top']], ['block', '12px', '12px', '1px solid var(--at-hairline)'], 'then 12px down a hairline and 12px under it the link');
  const link = rule(FIT, `${SCOPE}.cl-mcp-box .cl-mcp-none ~ .cl-hook-foot > .cl-link`);
  assert.deepEqual([link.display, link.margin, link.padding, link['border-radius'], link['white-space']], ['inline', '0 -4px', '4.5px 4px', '4px', 'normal'], 'the link is inline and wraps as its own words do');
  assert.equal(rule(FIT, `${SCOPE}.cl-mcp-box .cl-mcp-none ~ .cl-hook-foot > .cl-link:focus-visible`)['outline-offset'], '-2px');
  const content = rule(FIT, `${SCOPE}.cl-mcp-box > .cl-dialog-content:has(> .cl-mcp-none)`);
  assert.deepEqual([content['padding-bottom'], content['margin-bottom']], ['4px', '-4px'], "the link's padding inside the content, which does not scroll");
});
