// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat tab icons of Claude Code's and Codex's conversations: their official logos, packed with Agent Tower
 * (images/logos/), plain once stopped and with a dot for each other state cut into them, as Claude Code Plus and Codex
 * Plus dot their tabs; the same whether or not those agents' official extensions are installed, which Agent Tower does
 * not look for (src/host/logo.js tabIcons, tabIconSets, index.js iconFor).
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const logo = require('../../src/host/logo');

const { tabIcons, tabDrawings, tabIconSets, TAB_STATES, DOTS } = logo;
const ROOT = path.join(__dirname, '..', '..');
const LOGOS = path.join(ROOT, 'images', 'logos');
const read = (f) => fs.readFileSync(f, 'utf8');
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const temp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `agent-tower-${name}-`));
/* The logo inside the dotted icon: the packed file's drawing, inside the mask cut round the dot. */
const inner = (svg) => { const open = /<svg\b[^>]*>/.exec(svg); return svg.slice(open.index + open[0].length, svg.lastIndexOf('</svg>')); };

test('the packed logos are the official files: resources/claude-logo.svg of Claude Code 2.1.347 and resources/blossom-black.svg of Codex 26.1212.32238', () => {
  assert.deepStrictEqual(fs.readdirSync(LOGOS).sort(), ['claude.svg', 'codex.svg'], 'one logo for each agent, no badged or second-theme copy');
  assert.strictEqual(sha(path.join(LOGOS, 'claude.svg')), 'a3101f3047a119aa11825ad9369510f0c472428c8c52d420e31bc62db44a8364');
  assert.strictEqual(sha(path.join(LOGOS, 'codex.svg')), '8652777b55544c572ba445dd230a90c2e248611e92eaa77de5805e8d0561fc30');
  for (const f of ['claude.svg', 'codex.svg']) assert.match(read(path.join(LOGOS, f)), /<svg\b[^>]*viewBox="0 0 24 24"/);
});

test("Claude Code's tabs carry its packed logo: as it is once stopped, the same in both themes, cut round a green dot, a red dot or a green ring otherwise", () => {
  const store = temp('claude-tabs');
  try {
    const files = tabIcons(ROOT, store, 'claude');
    const plain = read(path.join(LOGOS, 'claude.svg'));
    assert.deepStrictEqual(Object.keys(files), TAB_STATES);
    for (const state of TAB_STATES) {
      for (const theme of ['light', 'dark']) assert.match(path.basename(files[state][theme]), new RegExp(`^claude-tab-${state}-${theme}-[0-9a-f]{10}\\.svg$`));
      assert.strictEqual(read(files[state].light), read(files[state].dark), `${state}: one drawing for both themes, as Claude Code's logo is`);
      assert.strictEqual(path.dirname(files[state].dark), store, "written into the extension's storage");
    }
    assert.strictEqual(new Set(TAB_STATES.map((s) => read(files[s].dark))).size, 4, 'four pictures, one for each state');
    assert.strictEqual(read(files.stopped.dark), plain, 'stopped: the packed logo as it is');
    /* The dot where Claude Code Plus draws it: radius 5.5 at the top right of the 24-unit box, the logo cut away a
       unit round it. */
    const cut = '<circle cx="18.5" cy="5.5" r="6.5" fill="black"/>';
    assert.ok(read(files.working.dark).includes(`<circle cx="18.5" cy="5.5" r="5.5" fill="${DOTS.working}"/>`) && read(files.working.dark).includes(cut), read(files.working.dark));
    assert.ok(read(files.waiting.dark).includes(`<circle cx="18.5" cy="5.5" r="5.5" fill="${DOTS.waiting}"/>`) && read(files.waiting.dark).includes(cut));
    assert.ok(read(files.background.dark).includes(`<circle cx="18.5" cy="5.5" r="4.4" fill="none" stroke="${DOTS.background.ring}" stroke-width="2.2"/>`), 'background: a green ring');
    for (const state of ['working', 'waiting', 'background']) {
      assert.ok(read(files[state].dark).includes(`<g mask="url(#cut)"><svg width="24" height="24" viewBox="0 0 24 24" fill="none">${inner(plain)}</svg></g>`),
        `${state}: the packed logo, masked round the dot`);
    }
    const before = fs.statSync(files.working.dark).mtimeMs;
    assert.deepStrictEqual(tabIcons(ROOT, store, 'claude'), files, 'the same files the next time');
    assert.strictEqual(fs.statSync(files.working.dark).mtimeMs, before, 'and not written again');
  } finally { fs.rmSync(store, { recursive: true, force: true }); }
});

test("Codex's tabs carry its packed logo, black in a light theme and white in a dark one: as it is once stopped, cut round a dot otherwise", () => {
  const store = temp('codex-tabs');
  try {
    const files = tabIcons(ROOT, store, 'codex');
    const black = read(path.join(LOGOS, 'codex.svg'));
    const white = black.replace(/fill="black"/g, 'fill="white"');
    assert.notStrictEqual(white, black);
    assert.deepStrictEqual(Object.keys(files), TAB_STATES);
    assert.strictEqual(read(files.stopped.light), black, "stopped, light theme: the packed logo as it is");
    assert.strictEqual(read(files.stopped.dark), white, 'dark theme: the same logo in white');
    for (const state of TAB_STATES) {
      for (const theme of ['light', 'dark']) assert.match(path.basename(files[state][theme]), new RegExp(`^codex-tab-${state}-${theme}-[0-9a-f]{10}\\.svg$`));
      assert.notStrictEqual(read(files[state].light), read(files[state].dark), `${state}: a drawing for each theme`);
    }
    for (const theme of ['light', 'dark']) assert.strictEqual(new Set(TAB_STATES.map((s) => read(files[s][theme]))).size, 4, `${theme}: four pictures, one for each state`);
    /* At Codex Plus's size: radius 5.5 in the 24-unit box, a gap of 1 cut round it. */
    const working = read(files.working.light);
    assert.ok(working.includes(`<circle cx="18.5" cy="5.5" r="5.5" fill="${DOTS.working}"/>`), working);
    assert.ok(working.includes('<circle cx="18.5" cy="5.5" r="6.5" fill="black"/>'), 'the logo is cut away round the dot');
    assert.ok(working.includes(`<g mask="url(#cut)"><svg width="24" height="24" viewBox="0 0 24 24" fill="none">${inner(black)}</svg></g>`), 'the packed logo, inside the mask');
    assert.ok(read(files.working.dark).includes(`fill="none">${inner(white)}</svg></g>`), "the dark theme's in white");
    assert.ok(read(files.waiting.dark).includes(`<circle cx="18.5" cy="5.5" r="5.5" fill="${DOTS.waiting}"/>`));
    assert.ok(read(files.background.light).includes(`<circle cx="18.5" cy="5.5" r="4.5" fill="none" stroke="${DOTS.background.ring}" stroke-width="2"/>`), 'background: a green ring');
  } finally { fs.rmSync(store, { recursive: true, force: true }); }
});

test('the tab icons read only files packed with Agent Tower, so whether the official extensions are installed changes nothing', () => {
  const store = temp('tabs-read');
  const opened = [];
  const was = fs.readFileSync;
  fs.readFileSync = function readFileSync(f, ...rest) { opened.push(path.resolve(String(f))); return was.call(this, f, ...rest); };
  let drawn;
  try {
    drawn = ['claude', 'codex', 'opencode'].map((e) => tabIcons(ROOT, store, e));
  } finally {
    fs.readFileSync = was;
    fs.rmSync(store, { recursive: true, force: true });
  }
  assert.ok(drawn.every(Boolean));
  const outside = opened.filter((f) => !f.startsWith(path.join(ROOT, 'images') + path.sep) && !f.startsWith(store + path.sep));
  assert.deepStrictEqual(outside, [], 'nothing read from outside images/ and the storage it writes');
  assert.ok(opened.includes(path.join(LOGOS, 'claude.svg')) && opened.includes(path.join(LOGOS, 'codex.svg')));
  assert.ok(!opened.some((f) => f.includes(`${path.sep}marks${path.sep}`)), "Claude Code's and Codex's tabs do not fall back to Agent Tower's marks");
  const SRC = read(path.join(ROOT, 'src', 'host', 'logo.js'));
  assert.doesNotMatch(SRC, /vscode|getExtension|anthropic\.claude-code|openai\.chatgpt/, 'logo.js asks VS Code for no extension');
});

test("an agent's set is made the first time it is asked for and kept the same after that; OpenCode's tabs keep the OpenCode mark", () => {
  const store = temp('tab-sets');
  try {
    const setOf = tabIconSets({ extensionPath: ROOT, storageDir: store, uri: (f) => ({ fsPath: f }) });
    const claude = setOf('claude');
    assert.deepStrictEqual(Object.keys(claude), TAB_STATES);
    assert.match(path.basename(claude.working.dark.fsPath), /^claude-tab-working-dark-/);
    assert.strictEqual(setOf('claude'), claude, 'the same objects, so a tab is not given a new icon for the same state');
    assert.match(path.basename(setOf('codex').waiting.light.fsPath), /^codex-tab-waiting-light-/);
    assert.match(path.basename(setOf().stopped.light.fsPath), /^tab-stopped-light-/, 'OpenCode by default');
    const oc = tabDrawings(ROOT, 'opencode');
    assert.strictEqual(oc.stopped.dark, read(path.join(ROOT, 'images', 'sidebar.svg')).replace(/currentColor/g, logo.COLORS.dark), 'the OpenCode mark in the theme colour');
    assert.strictEqual(tabIconSets({ extensionPath: '/no/such/extension', storageDir: store, uri: (f) => f })('claude'), null);
  } finally { fs.rmSync(store, { recursive: true, force: true }); }
});

test("index.js gives each tab its agent's set, with no folder of an official extension and no redraw when extensions change", () => {
  const INDEX = read(path.join(ROOT, 'index.js'));
  assert.match(INDEX, /const iconSetOf = tabIconSets\(\{ extensionPath: context\.extensionPath, storageDir: context\.globalStorageUri\.fsPath, uri: \(f\) => vscode\.Uri\.file\(f\) \}\);/);
  assert.match(INDEX, /const set = iconSetOf\(\(id && \(tabsDrawnAs\.get\(id\) \|\| backend\.engineOf\(id\)\)\) \|\| 'opencode'\);\n\s*return set \? set\[dotOf\(activity, planAsks\.asks\(s\)\)\] : undefined;/);
  assert.doesNotMatch(INDEX, /extensionFolder|vscode\.extensions\.onDidChange/);
  /* The window tests' tab drawn as another agent's is filled only through the test handle, which only they get. */
  assert.deepStrictEqual([...INDEX.matchAll(/tabsDrawnAs\.(set|delete)\(/g)].length, 2);
  assert.match(INDEX, /drawTabAs: \(id, engine\) => \{ if \(engine === 'claude' \|\| engine === 'codex'\) tabsDrawnAs\.set/);
});
