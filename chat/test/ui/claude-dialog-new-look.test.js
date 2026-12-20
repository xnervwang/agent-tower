// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat page follows the current design of the Claude Code panel for the Context usage, Account and usage, Rewind
 * and MCP servers dialogs and the box over the context ring (media/context-usage.css, media/claude-look.css,
 * media/claude-extras.css, media/claude-composer-footer.css). The page uses media/claude-extras.js and media/chat.js
 * for the current row in the Rewind list and the position of the box over the ring.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');
const CU = read('context-usage.css');
const LOOK = read('claude-look.css');
const EX = read('claude-extras.css');
const FOOT = read('claude-composer-footer.css');
const SCOPE = 'body[data-look="panel"] ';

/* Every rule of `css` whose selector is exactly `sel`, outside any at-rule or inside one whose head starts with
   `within` (only outside when `within` is empty), with their declarations merged in order into a map from property to
   value. */
function rule(css, sel, within = '') {
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let body = flat;
  if (within) {
    const at = flat.indexOf(within);
    assert.ok(at >= 0, `an at-rule ${within}`);
    let depth = 0, i = flat.indexOf('{', at), start = i + 1;
    for (; i < flat.length; i++) {
      if (flat[i] === '{') depth++;
      else if (flat[i] === '}' && --depth === 0) break;
    }
    body = flat.slice(start, i);
  }
  const out = {};
  let found = false;
  for (const part of body.split('}')) {
    const p = part.split('{');
    if (p.length !== 2 || p[0].trim() !== sel) continue;
    found = true;
    for (const d of p[1].split(';')) {
      const [k, ...v] = d.split(':');
      if (v.length) out[k.trim()] = v.join(':').trim();
    }
  }
  assert.ok(found, `a rule for ${sel}${within ? ` in ${within}` : ''}`);
  return out;
}

test('Compact sits 4px under the top, 10px either side of its word, with corners of 4px and no fill under the pointer', () => {
  const c = rule(CU, `${SCOPE}.cu-compact`);
  assert.deepEqual([c.top, c.padding, c['border-radius']], ['4px', '0 10px', '4px']);
  assert.equal(rule(CU, `${SCOPE}.cu-compact:hover`).background, 'var(--at-quiet-button-fill)', 'on hover its fill stays as it is without hover');
});

test('the table starts 12px under the bar and its counts take the width of their words', () => {
  assert.equal(rule(CU, `${SCOPE}.cu-table`)['margin-top'], '12px');
  assert.equal(rule(CU, `${SCOPE}.cu-row`)['grid-template-columns'], '10px minmax(0, 1fr) auto auto');
  const pct = rule(CU, `${SCOPE}.cu-row > .cu-pct`);
  assert.equal(pct['min-width'], '3.4em');
  assert.equal(pct['font-size'], 'calc(var(--vscode-chat-font-size, 13px) - 1px)');
  assert.equal(rule(CU, `${SCOPE}.cu-row > .cu-pct`, '@media (min-width: 340px)')['margin-left'], '8px', '8px before the share in a view at least 340px wide');
  assert.equal(rule(CU, `${SCOPE}.cu-row:not(.cu-head) > .cu-tokens`, '@media (max-width: 339.98px)')['font-size'], 'calc(var(--vscode-chat-font-size, 13px) - 1px)', 'the counts a step smaller in a narrower one');
});

test('the space kept for compacting is in the dialog\'s quiet text colour, and the Free space swatch in the stronger hairline colour', () => {
  assert.equal(rule(CU, `${SCOPE}.cu-box .sw-buffer`).background, 'var(--at-ink-quiet)');
  assert.equal(rule(CU, 'body.vscode-high-contrast[data-look="panel"] .cu-box .sw-buffer').background, 'color-mix(in srgb, var(--vscode-foreground) 55%, var(--at-bg))');
  assert.equal(rule(CU, `${SCOPE}.cu-row:not(.cu-head) .cu-sw:not([class*="sw-"])`).background, 'var(--at-hairline-strong)');
});

test('a dialog\'s close button takes the panel\'s hover fill under the pointer', () => {
  assert.equal(rule(LOOK, `${SCOPE}.cl-cover .cl-dialog-head > .cl-icon-btn:hover`).background, 'var(--at-fill-hover)');
});

test('Account and usage is 426px wide, the sign-in value read from its start, and the rows have 3px above and below with no gap', () => {
  assert.equal(rule(LOOK, `${SCOPE}.cl-cover > .cl-dialog-box.cl-usage-box`).width, 'min(426px, calc(100vw - 32px))');
  assert.equal(rule(LOOK, `${SCOPE}.cl-usage-box .cl-usage-account > .cl-value`)['text-align'], 'start');
  assert.equal(rule(LOOK, `${SCOPE}.cl-usage-box .cl-rows`)['row-gap'], '0');
  assert.equal(rule(LOOK, `${SCOPE}.cl-usage-box .cl-rows > *`)['padding-block'], '3px');
  assert.equal(rule(LOOK, `${SCOPE}.cl-usage-box .cl-rows.cl-usage-session`)['grid-template-columns'], 'max-content minmax(0, 1fr)', 'the session\'s names each on one line');
  assert.equal(rule(LOOK, `${SCOPE}.cl-usage-box .cl-usage-models-title`).color, 'var(--at-ink-read)');
  const part = rule(LOOK, `${SCOPE}.cl-usage-box .cl-section:not(:last-child)`);
  assert.deepEqual([part['margin-bottom'], part['padding-bottom']], ['16px', '16px']);
});

test('Rewind\'s rows reach into the box\'s padding, at least 28px high, the current one on the 10% fill', () => {
  const row = rule(EX, '.cl-rewind-row');
  assert.deepEqual([row.margin, row['min-height'], row.width, row.border], ['0 -8px', '28px', 'calc(100% + 16px)', '0']);
  assert.equal(rule(EX, '.cl-rewind-row:hover, .cl-rewind-row.cl-current').background, 'var(--at-fill-control)');
  assert.equal(rule(EX, '.cl-rewind-ago')['font-size'], 'calc(var(--vscode-chat-font-size, 13px) - 1px)');
  assert.equal(rule(EX, '.cl-rewind-row:focus').outline, 'none', 'no edge where the focus only came from a click');
});

test('Rewind keeps the focus on the dialog and marks its latest message current', () => {
  const extras = read('claude-extras.js');
  const own = extras.slice(extras.indexOf('function drawRewind()'), extras.indexOf('\n    }\n', extras.indexOf('function drawRewind()')));
  assert.match(own, /Rewind\.draw\(\{ el, content: dialog\.content, box: dialog\.box, list, time: at\(\), ids: `cl-rewind-\$\{dialog\.seq\}`,/,
    "a Claude Code page's dialog draws the list every page draws it with (rewind-list.js)");
  const src = read('rewind-list.js');
  const at = src.indexOf('function draw(');
  const body = src.slice(at, src.indexOf('\n  }\n', at));
  assert.ok(at > 0 && !/first\.focus\(\)/.test(body), 'no row takes the focus when it opens');
  assert.match(body, /classList\.toggle\('cl-current', j === now\)/);
  assert.match(body, /aria-activedescendant/);
  assert.match(body, /mark\(0\)/);
});

test('with no servers, MCP servers says so 24px below its line, and Add server looks as it does in the panel', () => {
  assert.equal(rule(EX, `${SCOPE}.cl-mcp-box .cl-mcp-none`)['padding-block'], '24px');
  assert.equal(rule(EX, `${SCOPE}.cl-mcp-box .cl-hook-foot > .cl-link`)['align-self'], 'flex-start', 'Learn more as wide as its words');
  assert.equal(rule(EX, `${SCOPE}:is(.cl-mcp-box, .cl-hooks-box) .cl-dialog-head-slot > .cl-hook-add`)['font-weight'], '500');
  const hover = rule(EX, `${SCOPE}:is(.cl-mcp-box, .cl-hooks-box) .cl-dialog-head-slot > .cl-hook-add:hover`);
  assert.deepEqual([hover.background, hover['text-decoration']], ['var(--at-fill-hover)', 'none']);
});

test('the look of the box over the ring and its breakdown', () => {
  const b = rule(FOOT, `${SCOPE}#ctxBox:not(.ctx-brief)`);
  assert.deepEqual([b.padding, b['border-radius'], b['box-shadow'], b['font-size']], ['8px 10px', '5px', '0 4px 14px rgba(0, 0, 0, 0.5)', 'calc(var(--vscode-chat-font-size, 13px) - 2px)']);
  assert.equal(b.border, '1px solid var(--vscode-editorHoverWidget-border, var(--at-float-border))');
  assert.equal(b.background, 'var(--vscode-editorHoverWidget-background, var(--at-raised))');
  assert.equal(rule(FOOT, `${SCOPE}#ctxBox:not(.ctx-brief) > .ctx-remaining`).display, 'inline', 'its two first lines one paragraph');
  assert.equal(rule(FOOT, `${SCOPE}#ctxBox:not(.ctx-brief) .ctx-name`)['white-space'], 'normal', 'no name cut short');
});

test('the box over the ring starts at the message box in a view under 520px and ends where the panel\'s box would', () => {
  const src = chatText.script();
  const at = src.indexOf('function placeCtxBox()');
  const body = src.slice(at, src.indexOf('\n  }\n', at));
  assert.match(body, /window\.innerWidth < 520 \? c\.left : r\.left/);
  assert.match(body, /Math\.max\(8, tip \+ Math\.min\(286, d\.width\) - ctxBox\.offsetWidth\)/);
  assert.match(body, /c\.top - \(window\.innerWidth < 340 \? 6 : 8\)/);
});

test('Status adds no MCP servers section when one of the program\'s sections already has an MCP servers row', () => {
  const X = require('../../media/claude-extras.js');
  const mcpServers = [{ name: 'ledger', status: 'connected', scope: 'user', tools: 2 }];
  const env = { title: 'Environment', rows: [{ label: 'Model', value: 'opus' }, { label: 'MCP servers', value: '1 connected · /mcp' }] };
  assert.deepEqual(X.statusSections({ sections: [env], mcpServers }).map((s) => s.title), ['Environment'], 'only the program\'s line, as the panel\'s Status has it');
  assert.deepEqual(X.statusSections({ sections: [{ title: 'Session', rows: [{ label: 'cwd', value: '/w' }] }], mcpServers }).map((s) => s.title), ['Session', 'MCP servers'], 'still added where the program says nothing of them');
});

test('MCP servers\' list: headings in the chat\'s size at 600, names from the same edge, a dot or a crossed circle, a "›"', () => {
  const head = rule(EX, `${SCOPE}.cl-mcp-box .cl-mcp-scope`);
  assert.deepEqual([head['font-size'], head['font-weight'], head.color], ['var(--vscode-chat-font-size, 13px)', '600', 'var(--at-ink-strong)']);
  assert.equal(rule(EX, `${SCOPE}.cl-mcp-box .cl-mcp-row`)['padding-inline'], '0');
  assert.equal(rule(EX, `${SCOPE}.cl-mcp-box .cl-mcp-row::after`).content, '"\\203A" / ""');
  const dot = rule(EX, `${SCOPE}.cl-mcp-box .cl-mcp-badge[data-state="connected"] > .cl-mcp-badge-mark`);
  assert.deepEqual([dot.width, dot.height, dot['border-radius']], ['6px', '6px', '50%']);
  assert.equal(rule(EX, `${SCOPE}.cl-mcp-box .cl-mcp-badge[data-state="failed"] > .cl-mcp-badge-mark`).mask, 'var(--cl-sign-error) center / contain no-repeat');
  assert.match(rule(EX, `${SCOPE}.cl-mcp-box`)['--cl-sign-error'], /^url\("data:image\/svg\+xml,/);
  assert.equal(rule(EX, `${SCOPE}.cl-mcp-box .cl-mcp-badge`)['font-size'], 'calc(var(--vscode-chat-font-size, 13px) - 1px)');
});

test('a server\'s page: the title 2px larger than the chat text, Scope\'s value beside its name, Remove at the right end, and its error below the buttons', () => {
  assert.equal(rule(EX, `${SCOPE}.cl-mcp-box .cl-step-title`)['font-size'], 'calc(var(--vscode-chat-font-size, 13px) + 2px)');
  assert.equal(rule(EX, `${SCOPE}.cl-mcp-box .cl-mcp-facts`)['grid-template-columns'], 'max-content minmax(0, 1fr)');
  const remove = rule(EX, `${SCOPE}.cl-mcp-box .cl-mcp-detail-actions > .cl-mcp-remove`);
  assert.deepEqual([remove['margin-left'], remove.color], ['auto', 'var(--at-quiet-button-text)']);
  assert.equal(rule(EX, `${SCOPE}.cl-mcp-box .cl-text-btn.cl-mcp-tools-toggle::after`).content, '" \\2304" / ""');
  assert.equal(rule(EX, `${SCOPE}.cl-mcp-box .cl-mcp-tool`)['line-height'], '1.6');
  const src = read('claude-extras.js');
  const at = src.indexOf('function drawMcpServer(');
  const body = src.slice(at, src.indexOf('\n    }\n', at));
  assert.ok(body.indexOf('if (error) out.push(error);') > body.indexOf('if (acts.childNodes.length) out.push(acts);'), 'the error comes after the buttons');
});

test('Customize\'s five dialogs share the secondary size, the title bar buttons at 500, and the 8px scroll bar', () => {
  const BOXES = 'body[data-look="panel"] .cl-cover > :is(.cl-hooks-box, .cl-settings-box, .cl-plugins-box, .cl-sandbox-box) ';
  assert.equal(rule(EX, `${BOXES}:is(.cl-help, .cl-option-desc, .cl-hook-event-summary, .cl-hook-badge, .cl-hook-disabled, .cl-memory-desc, .cl-rule-desc, .cl-plugin-from)`)['font-size'], 'calc(var(--vscode-chat-font-size, 13px) - 1px)');
  const btn = rule(EX, `${BOXES}:is(.cl-dialog-head-slot .cl-text-btn, .cl-text-btn.cl-rule-add)`);
  assert.deepEqual([btn['font-weight'], btn.color], ['500', 'var(--cc-primary)']);
  assert.equal(rule(EX, `${SCOPE}.cl-cover > :is(.cl-hooks-box, .cl-settings-box, .cl-plugins-box) > .cl-dialog-content::-webkit-scrollbar`).width, '8px');
  const cmd = rule(EX, `${SCOPE}.cl-cover > .cl-hooks-box .cl-hook-text`);
  assert.deepEqual([cmd['font-size'], cmd['line-height'], cmd.color], ['calc(var(--vscode-chat-font-size, 13px) * 0.9)', '1.45', 'var(--at-ink-strong)']);
  assert.equal(rule(EX, `${SCOPE}.cl-cover > .cl-settings-box .cl-rule-empty`)['text-align'], 'center');
  assert.equal(rule(EX, `${SCOPE}.cl-cover > .cl-plugins-box .cl-plugin-name`)['font-weight'], '400');
  assert.equal(rule(EX, `${SCOPE}.cl-cover > .cl-sandbox-box .cl-options`)['margin-left'], '-8px');
  assert.equal(rule(EX, `${SCOPE}.cl-cover > .cl-sandbox-box .cl-option-label`)['font-weight'], '500');
});

test('in a view under 340px MCP servers keeps its title on one line and Add server shows its plus alone', () => {
  const words = rule(EX, `${SCOPE}.cl-mcp-box .cl-dialog-head-slot > .cl-hook-add > .cl-hook-add-words`, '@media (max-width: 339.98px)');
  assert.deepEqual([words.position, words['clip-path'], words.width], ['absolute', 'inset(50%)', '1px'], 'its words for a screen reader alone');
  assert.equal(rule(EX, `${SCOPE}.cl-mcp-box > .cl-dialog-head > .cl-dialog-title`, '@media (max-width: 339.98px)')['white-space'], 'nowrap');
  assert.match(read('claude-extras.js'), /b\.append\(icon\('add'\), el\('span', 'cl-hook-add-words', 'Add server'\)\);/);
});

test('the Add MCP server form: a back button 28px square, the fields\' names a step smaller at 500 in the primary ink', () => {
  const back = rule(EX, `${SCOPE}.cl-mcp-box .cl-dialog-head .cl-step-back`);
  assert.deepEqual([back.width, back.height, back['border-radius']], ['28px', '28px', '6px']);
  const label = rule(EX, `${SCOPE}.cl-mcp-box .cl-hook-label`);
  assert.deepEqual([label['font-size'], label['font-weight'], label.color], ['calc(var(--vscode-chat-font-size, 13px) - 1px)', '500', 'var(--cc-primary)']);
  assert.equal(rule(EX, `${SCOPE}.cl-mcp-box :is(.cl-hook-label-more, .cl-hook-note)`)['font-size'], 'calc(var(--vscode-chat-font-size, 13px) - 1px)');
});
