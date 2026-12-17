// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Hooks, Permission rules, Memory and Plugins as wide as Claude Code's panel's dialogs, Permission rules with rules
 * saved, Memory's rows and switch, Add hook, Plugins' tabs and the Status dialog's names, where the page follows the
 * panel's new look (media/claude-extras.css, media/claude-extras.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const EX = fs.readFileSync(path.join(MEDIA, 'claude-extras.css'), 'utf8');
const JS = fs.readFileSync(path.join(MEDIA, 'claude-extras.js'), 'utf8');
const SCOPE = 'body:not([data-agent="Codex"]) ';
const COVER = `${SCOPE}.cl-cover > `;
const RULES = `${COVER}.cl-settings-box`;


/* Every rule of the sheet whose selector is exactly `sel`, outside any at-rule or inside the one whose head starts
   with `within`, their declarations merged in order as a map of property to value. */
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

test('Hooks, Permission rules and Memory reach 8px into the dialog at its right and keep their scroll bar\'s room', () => {
  const c = rule(`${COVER}.cl-dialog-box:is(.cl-settings-box, .cl-hooks-box) > .cl-dialog-content`);
  assert.equal(c['margin-right'], '-8px');
  assert.equal(c['scrollbar-gutter'], 'stable');
});

test('Plugins: what it holds right under the title, 13px into the dialog at its right, its tabs kept at the top', () => {
  assert.equal(rule(`${COVER}.cl-plugins-box > .cl-dialog-head + .cl-dialog-content`)['margin-top'], '0');
  const c = rule(`${COVER}.cl-dialog-box.cl-plugins-box > .cl-dialog-content`);
  assert.deepEqual([c['margin-right'], c['padding-right'], c['scrollbar-gutter']], ['-5px', '5px', 'stable']);
  const tabs = rule(`${COVER}.cl-plugins-box > .cl-dialog-content > .cl-tabs`);
  assert.deepEqual([tabs.position, tabs.top, tabs.background], ['sticky', '0', 'var(--at-raised)']);
});

test('Permission rules: a rule 8px over and under, the line saying where rules come from as the panel\'s, the first heading at the top', () => {
  assert.equal(rule(`${RULES} .cl-dialog-content > .cl-rule-section:first-child > .cl-rule-heading`)['margin-top'], '0');
  assert.equal(rule(`${RULES} .cl-rule-item`).padding, '8px 0');
  const src = rule(`${RULES} .cl-rule-item.source`);
  assert.deepEqual([src.gap, src['padding-bottom'], src['line-height']], ['0', '1px', '1.4']);
  assert.equal(rule(`${RULES} .cl-rule-item.source > .cl-rule-source`)['font-weight'], '500');
  assert.equal(rule(`${RULES} .cl-rule-item.source + .cl-rule-item`)['padding-top'], '5px');
  const again = rule('body:not([data-agent="Codex"], .vscode-high-contrast) .cl-cover > .cl-settings-box .cl-rule-item + .cl-rule-item.source', '@media (forced-colors: none)');
  assert.deepEqual([again['margin-top'], again['padding-top'], again['border-top']], ['2px', '10px', '1px solid var(--at-hairline)']);
});

test('Permission rules: a rule\'s words and Remove on its first line, what it does as wide as the row, Remove 24px high', () => {
  const item = rule(`${RULES} .cl-rule-item.rule`);
  assert.deepEqual([item['container-type'], item['flex-flow'], item['align-items'], item.gap], ['inline-size', 'wrap', 'baseline', '6px 12px']);
  assert.equal(rule(`${RULES} .cl-rule-item.rule > .cl-rule-main`).gap, '4px');
  const desc = rule(`${RULES} .cl-rule-item.rule .cl-rule-desc`);
  assert.deepEqual([desc.width, desc['margin-right']], ['100cqw', '-100cqw']);
  const strong = rule(`${RULES} .cl-rule-desc strong`);
  assert.deepEqual([strong.color, strong['font-weight']], ['var(--cc-primary)', '500']);
  const rm = rule(`${RULES} .cl-rule-item.rule > .cl-rule-remove`);
  assert.deepEqual([rm.margin, rm.padding, rm.border, rm['border-radius'], rm['font-weight'], rm['line-height']], ['-3px 0 -3px auto', '3px 8px', '0', '6px', '500', 'max(18px, 1.4em)']);
  assert.equal(rm['box-shadow'], 'inset 0 0 0 1px var(--at-quiet-button-border)');
  assert.equal(rule(`${RULES} .cl-rule-item.rule > .cl-rule-remove`, '@media (forced-colors: active)').border, '1px solid');
  /* A rule's row is told from the working folder's by its class. */
  assert.match(JS, /el\('div', `cl-rule-item rule\$\{line\.notInEffect \|\| line\.offIn \? ' off' : ''\}`\)/);
  assert.match(JS, /const item = el\('div', 'cl-rule-item'\);\n\s*const main = el\('span', 'cl-rule-main'\);\n\s*main\.append\(el\('span', 'cl-rule-text', row\.text\)/);
});

test('Memory: a row\'s chevron 6px from its edge and 4px after its words, the switch 32px by 18px with a 14px knob', () => {
  const row = rule(`${RULES} .cl-memory-row:has(> .codicon)`);
  assert.deepEqual([row.gap, row['padding-right']], ['4px', '5px']);
  const sw = rule(`${RULES} .cl-memory-row > .cl-switch`);
  assert.deepEqual([sw.width, sw.height, sw['border-radius']], ['32px', '18px', '9px']);
  const knob = rule(`${RULES} .cl-memory-row > .cl-switch::after`);
  assert.deepEqual([knob.width, knob.height], ['14px', '14px']);
});

test('Add hook in Hooks\' title bar is drawn by the rules of Add server', () => {
  const b = rule(`${SCOPE}:is(.cl-mcp-box, .cl-hooks-box) .cl-dialog-head-slot > .cl-hook-add`);
  assert.equal(b.padding, '3px 6px 3px 3px');
  assert.equal(rule(`${SCOPE}:is(.cl-mcp-box, .cl-hooks-box) .cl-dialog-head-slot`)['margin-right'], '2px');
  assert.match(JS, /const b = button\('cl-text-btn cl-hook-add', null, add\);/);
});

test('Status: a section\'s names as wide as their widest word, past 40% where it is wider', () => {
  assert.equal(rule(`${COVER}.cl-status-box:not(.cl-mcp-box) .cl-rows`)['grid-template-columns'], 'minmax(min-content, 40%) minmax(0, 1fr)');
});
