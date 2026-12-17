// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page follows Claude Code's panel design for the Add MCP server form, the message shown when MCP servers change,
 * the magnifying glass icons in the MCP servers filter and Plugins search, and the Permission rules, Memory and Plugins
 * dialogs (media/claude-extras.css, media/claude-extras.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const EX = fs.readFileSync(path.join(MEDIA, 'claude-extras.css'), 'utf8');
const JS = fs.readFileSync(path.join(MEDIA, 'claude-extras.js'), 'utf8');
const SCOPE = 'body:not([data-agent="Codex"]) ';
const DARK = 'body.vscode-dark:not([data-agent="Codex"]) ';
const HC = 'body.vscode-high-contrast:not([data-agent="Codex"]) ';

/* Every rule of the sheet whose selector is exactly `sel`, outside any at-rule or inside the one whose head starts with
   `within`, with their declarations merged in order into a map from property to value. */
function rule(sel, within = '') {
  const flat = EX.replace(/\/\*[\s\S]*?\*\//g, '');
  let body = flat;
  if (within) {
    let at = -1, found = '';
    for (let from = 0; (at = flat.indexOf(within, from)) >= 0; from = at + 1) {
      let depth = 0, i = flat.indexOf('{', at);
      const start = i + 1;
      for (; i < flat.length; i++) {
        if (flat[i] === '{') depth++;
        else if (flat[i] === '}' && --depth === 0) break;
      }
      if (flat.slice(start, i).includes(sel)) { found = flat.slice(start, i); break; }
    }
    assert.ok(found, `an at-rule ${within} with ${sel}`);
    body = found;
  }
  const out = {};
  let hit = false;
  for (const part of body.split('}')) {
    const p = part.split('{');
    if (p.length !== 2 || p[0].trim() !== sel) continue;
    hit = true;
    for (const d of p[1].split(';')) {
      const [k, ...v] = d.split(':');
      if (v.length) out[k.trim()] = v.join(':').trim();
    }
  }
  assert.ok(hit, `a rule for ${sel}${within ? ` in ${within}` : ''}`);
  return out;
}

test('the form\'s boxes are 26px high with 3px over and under on lines 1.4 high, the well under them in a dark theme', () => {
  const box = rule(`${SCOPE}.cl-mcp-box :is(.cl-hook-input, .cl-hook-select)`);
  assert.deepEqual([box['min-height'], box.padding, box['line-height'], box.background, box.color],
    ['26px', '3px 8px', '1.4', 'var(--cl-field-fill)', 'var(--at-ink-strong)']);
  assert.equal(rule(`${SCOPE}.cl-mcp-box`)['--cl-field-fill'], 'transparent');
  assert.equal(rule(`${DARK}.cl-mcp-box`)['--cl-field-fill'], 'oklch(from var(--cc-scrim) l c h / .19)');
  assert.equal(rule(`${SCOPE}.cl-mcp-box .cl-hook-input`)['font-family'], 'var(--mono)', 'what is typed in the editor\'s font');
  const multi = rule(`${SCOPE}.cl-mcp-box .cl-hook-input.multi`);
  assert.deepEqual([multi['padding-block'], multi['min-height']], ['6px', 'calc(3lh + 14px)'], 'three lines high: 68.6px at 13px');
  assert.equal(rule(`${SCOPE}.cl-mcp-box .cl-hook-field`)['margin-bottom'], '12px');
  const note = rule(`${SCOPE}.cl-mcp-box .cl-hook-note`);
  assert.deepEqual([note['margin-top'], note['line-height']], ['1px', '1.4']);
});

test('the form\'s two choices draw the panel\'s corner 10px in from the right and keep 28px for it', () => {
  const s = rule(`${SCOPE}.cl-mcp-box .cl-hook-select`);
  assert.equal(s.appearance, 'none');
  assert.equal(s['padding-right'], '28px');
  assert.match(s.background, /^linear-gradient\(45deg, var\(--cl-stroke\)\) right 14px center \/ 5px 5px no-repeat, linear-gradient\(-45deg, var\(--cl-stroke\)\) right 10px center \/ 5px 5px no-repeat var\(--cl-field-fill\)$/);
  assert.equal(rule(`${SCOPE}.cl-mcp-box .cl-hook-select`, '@media (forced-colors: active)').appearance, 'auto');
  assert.match(JS, /\{ value: 'stdio', label: 'stdio', description: 'Runs a command on your machine' \}/);
  assert.match(JS, /\{ value: 'http', label: 'HTTP',/);
  assert.match(JS, /\{ value: 'sse', label: 'SSE',/);
});

test('the form\'s button sits 16px under the fields on lines 1.4 high, Learn more about MCP under it as on the list', () => {
  const acts = rule(`${SCOPE}.cl-mcp-box .cl-hook-actions`);
  assert.deepEqual([acts.position, acts['margin-top'], acts.padding], ['static', '16px', '0']);
  assert.equal(rule(`${SCOPE}.cl-mcp-box .cl-hook-actions > .cl-action`)['line-height'], '1.4');
  assert.match(JS, /out\.push\(acts, mcpFoot\(\)\);/, 'the form ends with the dialog\'s footer');
  const foot = rule(`${SCOPE}.cl-mcp-box .cl-hook-foot`);
  assert.deepEqual([foot.display, foot['margin-top'], foot['padding-top']], ['block', '12px', '12px']);
  const link = rule(`${SCOPE}.cl-mcp-box .cl-hook-foot > .cl-link`);
  assert.deepEqual([link.margin, link.padding], ['-4.5px -4px', '4.5px 4px']);
  const room = rule(`${SCOPE}.cl-mcp-box > .cl-dialog-content`);
  assert.deepEqual([room['padding-bottom'], room['margin-bottom']], ['4px', '-4px'], 'the link\'s padding does not make a dialog scroll when it fits');
  assert.equal(rule(`${DARK}.cl-dialog-box .cl-link`).color,
    'oklab(from color-mix(in srgb, var(--vscode-textLink-foreground), var(--cc-lift, transparent)) max(l, .76) a b / 1)');
});

test('the back button reaches 10px past the title bar\'s edge and 2px over and under it, with the panel\'s chevron', () => {
  assert.equal(rule(`${SCOPE}.cl-mcp-box .cl-dialog-head .cl-step-back`).margin, '-2px -1px -2px -10px');
  const c = rule(`${SCOPE}.cl-mcp-box .cl-dialog-head .cl-step-back > .codicon`);
  assert.deepEqual([c.width, c['font-size'], c.mask, c.transform], ['16px', '0', 'var(--cl-sign-back) center / contain no-repeat', 'scaleX(-1)']);
  assert.match(rule(`${SCOPE}.cl-dialog-box`)['--cl-sign-back'], /M6 4L10 8L6 12/);
});

test('Add server in the title bar: its plus 16px and 2px from its words, 3px 6px 3px 3px round them, 2px before the close', () => {
  const b = rule(`${SCOPE}:is(.cl-mcp-box, .cl-hooks-box) .cl-dialog-head-slot > .cl-hook-add`);
  assert.deepEqual([b.display, b.gap, b.padding, b['border-radius'], b['line-height'], b.color],
    ['inline-flex', '2px', '3px 6px 3px 3px', '6px', '1.4', 'var(--cc-primary)']);
  assert.equal(rule(`${SCOPE}:is(.cl-mcp-box, .cl-hooks-box) .cl-dialog-head-slot`)['margin-right'], '2px');
  const plus = rule(`${SCOPE}:is(.cl-mcp-box, .cl-hooks-box) .cl-dialog-head-slot > .cl-hook-add > .codicon`);
  assert.deepEqual([plus.width, plus.height, plus.mask], ['16px', '16px', 'var(--cl-sign-add) center / contain no-repeat']);
  assert.match(rule(`${SCOPE}.cl-dialog-box`)['--cl-sign-add'], /M8 2\.625L8 13\.375M2\.625 8L13\.375 8/);
});

test('a successful change is shown in a box with the success mark and the ticked circle, whole in high contrast', () => {
  const sel = `${SCOPE}.cl-mcp-box .cl-done:not(.warn):not(.quiet)`;
  const b = rule(sel);
  assert.deepEqual([b.padding, b.border, b['border-radius'], b.background, b.color, b['line-height'], b.margin],
    ['8px 10px 8px calc(var(--cc-icon, 16px) + 17px)', '1px solid color-mix(in srgb, var(--cc-success-mark, var(--ok)) 80%, transparent)', '8px',
      'color-mix(in srgb, var(--cc-success-mark, var(--ok)) 10%, transparent)', 'var(--at-ink-read)', '1.45', '0 0 12px']);
  const mark = rule(`${sel}::before`);
  assert.deepEqual([mark.left, mark.top, mark.background, mark.mask],
    ['10px', 'round(8px + .5lh - var(--cc-icon, 16px) / 2, 1px)', 'var(--cc-success-mark, var(--ok))', 'var(--cl-sign-done) center / contain no-repeat']);
  assert.match(rule(`${SCOPE}.cl-dialog-box`)['--cl-sign-done'], /circle cx='8' cy='8' r='6\.375'.*M5\.25 8\.25L7\.25 10\.5L10\.75 5\.75/);
  const hc = rule(`${HC}.cl-mcp-box .cl-done:not(.warn):not(.quiet)`);
  assert.deepEqual([hc['border-color'], hc.background], ['var(--cc-success-mark, var(--ok))', 'none']);
});

test('the MCP filter and the Plugins search are each in a box that draws the panel\'s magnifier 8px in', () => {
  assert.match(JS, /out\.push\(searchBox\(filter\)\);/);
  assert.match(JS, /\} else out\.push\(bar, searchBox\(search\)\);/);
  const box = rule('.cl-search-box');
  assert.deepEqual([box.display, box['margin-bottom']], ['grid', '10px'], 'the room under the search stays where it was');
  assert.equal(rule('.cl-search-box > .cl-search')['margin-bottom'], '0');
  const glass = rule(`${SCOPE}.cl-search-box::before`);
  assert.deepEqual([glass['grid-area'], glass['align-self'], glass['margin-left'], glass.background, glass['pointer-events']],
    ['1 / 1', 'center', '8px', 'var(--cc-dialog-quiet, var(--at-ink-quiet))', 'none']);
  assert.equal(rule(`${SCOPE}.cl-search-box > .cl-search`)['padding-left'], 'calc(var(--cc-icon, 16px) + 13px)');
  assert.match(rule(`${SCOPE}.cl-dialog-box`)['--cl-sign-search'], /M10\.361 10\.36L13\.375 13\.38/);
});

test('Permission rules: 24px above and below the empty state, each heading 12px below the previous one, Add rule as in the panel', () => {
  const B = `${SCOPE}.cl-cover > .cl-settings-box`;
  const empty = rule(`${B} .cl-rule-empty`);
  assert.deepEqual([empty.margin, empty.padding, empty['text-wrap']], ['0', '24px 0', 'balance']);
  const hint = rule(`${B} .cl-rule-empty > .cl-help`);
  assert.deepEqual([hint.padding, hint['font-size'], hint['line-height']], ['0 16px', 'var(--vscode-chat-font-size, 13px)', '1.4']);
  const head = rule(`${B} .cl-rule-heading`);
  assert.deepEqual([head.margin, head.padding, head['align-items']], ['12px -8px 0', '4px 8px 8px', 'center'], '43.5px from one heading to the next');
  const add = rule(`${B} .cl-text-btn.cl-rule-add`);
  assert.deepEqual([add.margin, add.padding, add.gap, add['line-height']], ['-3px -6px', '3px 6px', '2px', '1.4']);
  const plus = rule(`${B} .cl-text-btn.cl-rule-add > .codicon`);
  assert.deepEqual([plus.mask, plus['margin-left']], ['var(--cl-sign-add) center / contain no-repeat', '-3px'], '81.5px wide in all');
  assert.equal(rule(`${B} .cl-rule-heading + .cl-rule-item`)['padding-top'], '0');
  assert.equal(rule(`${B} .cl-rule-main`).gap, '2px');
  const text = rule(`${B} .cl-rule-text`);
  assert.deepEqual([text['font-size'], text['line-height'], text.color], ['0.9em', '1.5', 'var(--at-ink-strong)']);
});

test('Memory: the switch\'s row and the rows under it as high as the panel\'s, the switch and the folder at 400', () => {
  const B = `${SCOPE}.cl-cover > .cl-settings-box`;
  assert.equal(rule(`${B} .cl-memory-row`).padding, '4px 7px', '29.5px high with the row\'s 1px edge');
  assert.equal(rule(`${B} .cl-memory-row.toggle`)['padding-block'], '3px');
  assert.equal(rule(`${B} .cl-memory-row:is(.toggle, .folder) .cl-memory-label`)['font-weight'], '400');
  assert.equal(rule(`${B} .cl-memory-desc`)['line-height'], '1.4');
  assert.equal(rule(`${B} .cl-memory-meta`)['font-size'], 'calc(var(--vscode-chat-font-size, 13px) - 1px)');
  assert.equal(rule(`${B} .cl-memory-sep`)['margin-block'], '5.5px', '16px between the switches and the rows under them');
  const empty = rule(`${B} .cl-help.cl-memory-empty`);
  assert.deepEqual([empty.margin, empty['font-size']], ['22px 0', 'var(--vscode-chat-font-size, 13px)'], '24px with the list\'s 2px gap');
  assert.equal(rule(`${B} .cl-memory-list:last-child`)['margin-bottom'], '0');
});

test('Plugins: tabs 29px tall and 16px apart, the search 26px tall and 12px below them, no line under Installed, Install 24px', () => {
  const B = `${SCOPE}.cl-cover > .cl-plugins-box`;
  assert.deepEqual([rule(`${B} .cl-tabs`).gap, rule(`${B} .cl-tabs`)['margin-bottom']], ['16px', '12px']);
  const tab = rule(`${B} .cl-tab`);
  assert.deepEqual([tab.padding, tab['line-height'], tab['margin-bottom']], ['4px 0 8px', 'normal', '-1px']);
  const count = rule(`${B} .cl-tab-count`);
  assert.deepEqual([count.padding, count['font-weight']], ['2px 0.5em', '400']);
  assert.equal(rule(`${B} .cl-search-box`)['margin-bottom'], '12px');
  const search = rule(`${B} .cl-search-box > .cl-search`);
  assert.deepEqual([search['min-height'], search['padding-block'], search['line-height']], ['26px', '3px', '1.4']);
  assert.equal(rule(`${DARK}.cl-cover > .cl-plugins-box .cl-search-box > .cl-search`).background, 'oklch(from var(--cc-scrim) l c h / .19)');
  const sec = rule(`${B} .cl-section`);
  assert.deepEqual([sec['padding-bottom'], sec['border-bottom']], ['0', 'none']);
  const install = rule(`${B} .cl-plugin-side > .cl-action`);
  assert.deepEqual([install.height, install.padding, install['font-size']], ['24px', '0 8px', 'calc(var(--vscode-chat-font-size, 13px) - 1px)']);
  const from = rule(`${B} .cl-plugin-from`);
  assert.deepEqual([from['font-size'], from['line-height']], ['var(--small)', '1.5']);
  assert.equal(rule(`${B} .cl-plugin-desc + .cl-plugin-from`)['margin-top'], '4px');
});
