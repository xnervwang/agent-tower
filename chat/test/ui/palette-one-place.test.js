// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Each agent's colours are written in media/palette.css alone (palette.js reads them): no other style sheet of the
 * extension and no script that runs in or writes one of its pages has one of them, as #rrggbb or as its red, green and
 * blue figures, unless ALLOWED names the file with why, or it is the fallback of that colour's own variable,
 * var(--palette-<agent>-<name>, #rrggbb), which a script that draws on a page without palette.css gives it; every such
 * fallback is its variable's colour, and the plan bar draws a lead's label in its agent's icon colour that way; each
 * palette variable a sheet or a script takes is one palette.css has; every page that takes them has palette.css before
 * the sheets that do; and the colour each agent's
 * page is marked with is the colour of that agent's part of Agent Tower's icon, images/icon.svg, which the tabs' icons
 * take theirs from (src/host/logo.js), or for an agent whose colour no part has, the colour its tab icon is given.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const palette = require('./palette');
const pageFiles = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..', '..');
const rel = (f) => path.relative(ROOT, f).split(path.sep).join('/');

/* The files that may still have one of the colours, each with why: { 'chat/media/x.js': 'why' }. */
const ALLOWED = Object.freeze({
  'chat/src/host/logo.js': "Antigravity's tab icon colour, which no block of Agent Tower's icon has for it to be read from (TAB_BLOCKS colour); the last check here holds it to palette.css's",
});

/* The extension's own style sheets and the scripts of its pages and of the code that writes them. */
function sources() {
  const out = [];
  const walk = (dir, ext) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) walk(f, ext);
      else if (ext.test(e.name)) out.push(f);
    }
  };
  walk(path.join(ROOT, 'chat', 'media'), /\.(css|js)$/);
  walk(path.join(ROOT, 'chat', 'src'), /\.(css|js)$/);
  walk(path.join(ROOT, 'src'), /\.(css|js)$/);
  walk(path.join(ROOT, 'shared', 'page'), /\.(css|js)$/);
  return out.filter((f) => f !== palette.FILE);
}

/* Each colour of palette.css, as #rrggbb and as its three figures. */
const COLOURS = Object.entries(palette.PALETTE).flatMap(([agent, named]) => Object.entries(named).map(([name, hex]) => ({ agent, name, hex, rgb: palette.rgb(hex) })));

/* Each palette variable of `text` given a fallback, var(--palette-<agent>-<name>, <value>), as { at, end, agent, name,
   value }: `at` where it starts, `end` past its closing parenthesis. */
function fallbacks(text) {
  const out = [];
  for (const m of text.matchAll(/var\(--palette-(claude-code|codex|opencode|antigravity)-([a-z]+) *,/g)) {
    let depth = 1, i = m.index + m[0].length;
    for (; i < text.length && depth; i++) { if (text[i] === '(') depth++; else if (text[i] === ')') depth--; }
    if (depth) continue;
    out.push({ at: m.index, end: i, agent: m[1], name: m[2], value: text.slice(m.index + m[0].length, i - 1).trim() });
  }
  return out;
}
const ownColour = (f) => !!palette.PALETTE[f.agent] && palette.PALETTE[f.agent][f.name] === f.value;
/* `text` with each fallback that is its variable's own colour left out, on the same lines. */
const withoutOwnFallbacks = (text) => fallbacks(text).filter(ownColour).reverse()
  .reduce((t, f) => `${t.slice(0, f.at)}var(--palette-${f.agent}-${f.name})${t.slice(f.end)}`, text);

test('palette.css names each agent\'s colours, one block for each agent', () => {
  assert.deepEqual(Object.keys(palette.PALETTE).sort(), ['antigravity', 'claude-code', 'codex', 'opencode']);
  for (const [agent, named] of Object.entries(palette.PALETTE)) assert.ok(named.icon && named.deep, `${agent}: its icon colour and a deeper one`);
  const blocks = [...palette.CSS.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/:root \{([^}]*)\}/g)].map((m) => [...m[1].matchAll(/--palette-([a-z]+(?:-[a-z]+)*?)-[a-z]+:/g)].map((x) => x[1]));
  assert.deepEqual(blocks.map((b) => [...new Set(b)]), [['claude-code'], ['codex'], ['opencode'], ['antigravity']], 'a root block of its own for each agent, in which every colour is that agent\'s');
});

test('no other sheet or page script writes one of those colours', () => {
  const found = [];
  for (const f of sources()) {
    if (ALLOWED[rel(f)]) continue;
    const text = withoutOwnFallbacks(fs.readFileSync(f, 'utf8'));
    for (const c of COLOURS) {
      const hex = new RegExp(`#${c.hex.slice(1)}(?![0-9a-f])`, 'ig');
      const figures = new RegExp(`(?<![\\d.])${c.rgb.join('[\\s,]+')}(?![\\d.])`, 'g');
      for (const re of [hex, figures]) {
        for (const m of text.matchAll(re)) found.push(`${rel(f)}:${text.slice(0, m.index).split('\n').length}: ${m[0]} (palette.css --palette-${c.agent}-${c.name})`);
      }
    }
  }
  assert.deepEqual(found, [], `take these from palette.css's variables, or list the file in ALLOWED with why:\n${found.join('\n')}`);
  for (const [file, why] of Object.entries(ALLOWED)) {
    assert.ok(fs.existsSync(path.join(ROOT, file)) && typeof why === 'string' && why.trim(), `${file} is allowed with why`);
  }
});

test('a palette variable given a fallback falls back to the colour palette.css gives it', () => {
  const wrong = [];
  for (const f of sources()) {
    const text = fs.readFileSync(f, 'utf8');
    for (const x of fallbacks(text).filter((y) => !ownColour(y))) {
      const has = (palette.PALETTE[x.agent] || {})[x.name];
      wrong.push(`${rel(f)}:${text.slice(0, x.at).split('\n').length}: ${text.slice(x.at, x.end)} (palette.css has ${has || 'no such colour'})`);
    }
  }
  assert.deepEqual(wrong, [], `write each fallback as palette.css writes its variable's colour:\n${wrong.join('\n')}`);
});

test('the plan bar draws a lead\'s label in its agent\'s icon colour, which it falls back to on a page without palette.css', () => {
  /* Other extensions draw the bar in pages of their own (docs/protocol.md, The page fragment), which need not load
     palette.css; so does the window test's stand-in conversation. */
  const want = Object.fromEntries(Object.keys(palette.AGENTS).map((k) => [k, `var(--palette-${k}-icon, ${palette.colour(k, 'icon')})`]));
  for (const file of ['shared/page/plan-bar.js', 'chat/media/plan-bar.js']) {
    assert.deepEqual(require(path.join(ROOT, file)).LEAD_COLOR, want, file);
  }
});

test('in a light theme the plan bar draws a lead\'s label in its agent\'s deeper colour, which it falls back to on a page without palette.css', () => {
  const want = Object.fromEntries(Object.keys(palette.AGENTS).map((k) => [k, `var(--palette-${k}-deep, ${palette.colour(k, 'deep')})`]));
  for (const file of ['shared/page/plan-bar.js', 'chat/media/plan-bar.js']) {
    assert.deepEqual(require(path.join(ROOT, file)).LEAD_DEEP, want, file);
  }
});

test('every palette variable a sheet or a script takes is one palette.css gives', () => {
  const given = new Set(COLOURS.map((c) => `--palette-${c.agent}-${c.name}`));
  const missing = [];
  for (const f of [...sources(), palette.FILE]) {
    const text = fs.readFileSync(f, 'utf8');
    for (const m of text.matchAll(/--palette-[a-z]+(?:-[a-z]+)+/g)) if (!given.has(m[0])) missing.push(`${rel(f)}: ${m[0]}`);
  }
  assert.deepEqual(missing, []);
});

test('each page has palette.css before the sheets that take its colours', () => {
  const read = (e) => fs.readFileSync(path.join(ROOT, pageFiles.inExtension(e[0], e[1])), 'utf8');
  const own = pageFiles.STYLES.filter((e) => pageFiles.OWN.has(e[0]));
  const at = own.findIndex((e) => e[0] === 'media' && e[1] === 'palette.css');
  assert.ok(at >= 0, 'a conversation\'s page loads palette.css');
  const before = own.slice(0, at).filter((e) => /--palette-/.test(read(e))).map((e) => e[1]);
  assert.deepEqual(before, [], 'no sheet before it takes its colours');
  assert.equal(pageFiles.STYLES.findIndex((e) => e[1] === 'palette.css'), pageFiles.STYLES.findIndex((e) => e[1] === 'chat.css') - 1, 'right before chat.css');
  const sidebar = require('../../src/host/chat-sidebar');
  assert.equal(sidebar.HOME_STYLES[0], 'palette.css', 'the sidebar\'s home page embeds it first');
  const list = require('../../../src/session-list-view');
  assert.deepEqual(list.PALETTE, ['chat', 'media', 'palette.css'], 'the session list loads the chat pages\' palette.css');
  const html = list.pageHtml({ palette: 'P', js: 'J', css: 'C', rowJs: 'RJ', rowCss: 'RC', csp: 'x', nonce: 'n' });
  assert.ok(html.indexOf('href="P"') > 0 && html.indexOf('href="P"') < html.indexOf('href="C"') && html.indexOf('href="C"') < html.indexOf('href="RC"'),
    'the session list links it before its own style and the row\'s');
  const { PlanPreview } = require('../../src/host/plan-preview');
  const preview = PlanPreview.prototype.html.call({ vscode: { Uri: { joinPath: (...a) => ({ path: a.map((x) => x.path || x).join('/') }) } }, extensionUri: { path: '/x' }, dirs: {} },
    { cspSource: 'https://w', asWebviewUri: (u) => u.path });
  assert.ok(preview.indexOf('/media/palette.css"') > 0 && preview.indexOf('/media/palette.css"') < preview.indexOf('/media/chat.css"'), 'the plan preview links it before chat.css');
});

test('the colour each agent\'s page is marked with is that agent\'s part of the icon', () => {
  const logo = require('../../src/host/logo');
  const svg = fs.readFileSync(path.join(ROOT, 'images', 'icon.svg'), 'utf8');
  const blocks = logo.blocksOf(svg);
  assert.ok(blocks, 'images/icon.svg has its three blocks');
  const kind = { claude: 'claude-code', codex: 'codex', opencode: 'opencode', antigravity: 'antigravity' };
  for (const [agent, { block, colour }] of Object.entries(logo.TAB_BLOCKS)) {
    const icon = (colour || blocks[block].fill).toLowerCase();
    const mine = palette.colour(kind[agent], 'icon');
    assert.equal(mine, icon, colour ? `palette.css --palette-${kind[agent]}-icon is ${mine}, ${agent}'s tab icon is drawn in ${icon}`
      : `palette.css --palette-${kind[agent]}-icon is ${mine}, the ${block} block of images/icon.svg, ${agent}'s, is ${icon}`);
  }
  assert.ok(Object.values(logo.TAB_BLOCKS).some((b) => b.colour), 'an agent whose colour no block has is held to palette.css too');
});
