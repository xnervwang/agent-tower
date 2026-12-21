// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The icon of an agent whose program is not on this machine (src/host/logo.js MISSING, missingIconSets): the agent's
 * letter in white on a square filled with grey, the same for the four agents and in both themes. The grey is that
 * state's alone: none of the four agents' own colours is a grey. The source passes it on with its row icons as
 * `missing` (src/sources.js rowIconsOf), and the session list's New bar draws it for that agent's button and menu item
 * in place of the framed icon on the button and of the filled one in its menu (src/page/session-list-page.js newBarIcon,
 * newLogo).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const logo = require('../../src/host/logo');

const CHAT = path.join(__dirname, '..', '..');
const ROOT = path.join(CHAT, '..');
const GREY = '#808080';
const ENGINES = ['claude', 'codex', 'antigravity', 'opencode'];
const LETTER = { claude: 'C', codex: 'X', antigravity: 'A', opencode: 'O' };
const read = (f) => fs.readFileSync(f, 'utf8');

test("each agent's icon while its program is not found: its letter white on a grey square, no dot, in both themes", () => {
  assert.deepEqual(logo.MISSING, { state: 'missing', fill: GREY }, 'the grey of the letter of a source with no icon (src/page/session-row.js letterLogo)');
  const big = `<g transform="${logo.letterTransform()}">`;
  for (const engine of ENGINES) {
    const drawn = logo.missingDrawing(engine);
    assert.ok(drawn, engine);
    assert.deepEqual(Object.keys(drawn), logo.THEMES, `${engine}: a light and a dark one`);
    assert.equal(drawn.light, drawn.dark, `${engine}: the same in both`);
    const svg = drawn.dark;
    assert.ok(svg.includes(`<rect x="0" y="0" width="24" height="24" rx="4" fill="${GREY}"/>${big}<path d="${logo.LETTERS[LETTER[engine]]}" fill="none" stroke="#FFFFFF"`),
      `${engine}: the filled square in grey, its letter white and drawn large, as a started conversation's`);
    assert.doesNotMatch(svg, /<circle/, `${engine}: no dot`);
    assert.equal([...svg.matchAll(/(?:fill|stroke)="(#[0-9A-Fa-f]{6})"/g)].map((m) => m[1].toUpperCase()).filter((c) => c !== GREY && c !== '#FFFFFF').length, 0,
      `${engine}: no colour but the grey and the white`);
  }
  assert.equal(logo.missingDrawing('nobody'), null, 'an agent with no letter has none');
});

test("none of the four agents' own colours is a grey, in any of their icons", () => {
  /* A grey has its red, green and blue close together. */
  const greyish = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return Math.max(r, g, b) - Math.min(r, g, b) < 48; };
  for (const engine of ENGINES) {
    const drawn = logo.tabDrawings(CHAT, engine);
    assert.ok(drawn, engine);
    for (const [state, themes] of Object.entries(drawn)) {
      for (const theme of logo.THEMES) {
        const colours = [...themes[theme].matchAll(/(?:fill|stroke)="(#[0-9A-Fa-f]{6})"/g)].map((m) => m[1].toUpperCase())
          .filter((c) => c !== '#FFFFFF' && c !== '#000000' && c !== logo.TAB_STEWARD.gold.toUpperCase() && !Object.values(logo.DOTS).includes(c.toLowerCase()));
        assert.ok(colours.length > 0, `${engine}, ${state}, ${theme}: drawn in its colour`);
        for (const c of colours) assert.ok(!greyish(c) && c !== GREY, `${engine}, ${state}, ${theme}: ${c} is not a grey`);
      }
    }
  }
});

test('the grey icons are written once for each agent and given as Uris', () => {
  const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-missing-icons-'));
  try {
    const of = logo.missingIconSets({ storageDir: storage, uri: (f) => ({ fsPath: f }) });
    for (const engine of ENGINES) {
      const icon = of(engine);
      assert.ok(icon && icon.light && icon.dark, engine);
      assert.match(path.basename(icon.dark.fsPath), engine === 'opencode' ? /^tab-missing-dark-[0-9a-f]{10}\.svg$/ : new RegExp(`^${engine}-tab-missing-dark-[0-9a-f]{10}\\.svg$`));
      assert.equal(read(icon.dark.fsPath), logo.missingDrawing(engine).dark);
      assert.equal(of(engine), icon, `${engine}: made once`);
    }
    assert.equal(of('nobody'), null);
  } finally { fs.rmSync(storage, { recursive: true, force: true }); }
});

test("a source's row icons carry `missing` when it gives one, and only then", () => {
  const sources = require('../../../src/sources');
  const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-missing-rows-'));
  try {
    const sets = logo.tabIconSets({ extensionPath: CHAT, storageDir: storage, uri: (f) => ({ fsPath: f }) });
    const grey = logo.missingIconSets({ storageDir: storage, uri: (f) => ({ fsPath: f }) });
    assert.equal(sources.MISSING_ICON, logo.MISSING.state, "the core's name is the one the chat pages draw it under");
    const plain = sources.rowIconsOf({ rowIcons: sets('codex') });
    assert.equal(Object.prototype.hasOwnProperty.call(plain, 'missing'), false, 'none while the agent is installed');
    const given = sources.rowIconsOf({ rowIcons: { ...sets('codex'), missing: grey('codex') } });
    assert.deepEqual(given.missing, { light: grey('codex').light.fsPath, dark: grey('codex').dark.fsPath });
    assert.equal(given.closed.dark, plain.closed.dark, 'the other icons as before');
    assert.equal(sources.rowIconsOf({ rowIcons: { missing: grey('codex') } }), null, 'with no icon of its four started states it gives none, the grey one either');
  } finally { fs.rmSync(storage, { recursive: true, force: true }); }
});

test("the New bar's agent button and its menu draw the grey icon of an agent not installed, and the framed one otherwise", () => {
  const page = vm.createContext({ document: { getElementById: () => null } });
  vm.runInContext(read(path.join(ROOT, 'src', 'page', 'session-row.js')), page);
  vm.runInContext(read(path.join(ROOT, 'src', 'page', 'session-list-page.js')), page);
  const closed = { light: 'closed-l', dark: 'closed-d' };
  const missing = { light: 'missing-l', dark: 'missing-d' };
  const asIs = (x) => JSON.parse(JSON.stringify(x));
  assert.deepEqual([asIs(page.newBarIcon({ closed, missing })), asIs(page.newBarIcon({ closed })), page.newBarIcon(null), page.newBarIcon({})],
    [{ icon: missing, missing: true }, { icon: closed, missing: false }, null, null]);
  const stopped = { light: 'stopped-l', dark: 'stopped-d' };
  assert.deepEqual([asIs(page.newBarIcon({ closed, stopped, missing }, true)), asIs(page.newBarIcon({ closed, stopped }, true)), asIs(page.newBarIcon({ closed, stopped }))],
    [{ icon: missing, missing: true }, { icon: stopped, missing: false }, { icon: closed, missing: false }],
    'the menus that pick an agent draw the filled icon, the grey one for an agent not installed; the button keeps the framed one');
  const src = read(path.join(ROOT, 'src', 'page', 'session-list-page.js'));
  assert.deepEqual([/const agentItems = \(\) => [^\n]*logo: s\.id, solid: true \}\)\);/.test(src), /function openAgentMenu\([^)]*\) \{\n[^\n]*\n\s*const items = srcs\.map\(\(s\) => \(\{ [^\n]*logo: s\.id, solid: true,/.test(src),
    /function openSourceMenu\(\) \{\n\s*const items = [^\n]*solid/.test(src), /newLogo\(img, it\.logo, !!it\.solid\)/.test(src), /newLogo\(newAgentLogo, cur\.id\);/.test(src)],
  [true, true, false, true, true], "the New bar's agent menu and New Conversation in This Group's agents are filled; the filter's agents and the bar's button are not");
  assert.match(src, /newLogo\(newAgentLogo, cur\.id\);\n\s+nameButton\(newAgent, notInstalled\(cur\.id\) \? `New conversations start in \$\{cur\.label\}, which is not installed\. Click to choose another agent`/,
    "the button draws it, and its name says the agent is not installed");
  assert.match(src, /const items = srcs\.map\(\(s\) => \(\{ label: s\.label, pick: s\.id, logo: s\.id, solid: true, checked:/, "the menu's items name their agents");
  assert.match(src, /if \(it\.logo\) \{ const img = el\('img', 'sl-logo-img'\); newLogo\(img, it\.logo, !!it\.solid\);/, "and draw the New bar's icons, newLogo(), filled where the item says");
});
