// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat tab icons of Claude Code's, Codex's and OpenCode's conversations: their official logos, packed with Agent
 * Tower (images/logos/), plain once stopped and with a dot for each other state cut into them, as Claude Code Plus and
 * Codex Plus dot their tabs (Claude Code's tabs use the Claude Code panel's own badges); the same whether or not
 * Claude Code's and Codex's official extensions are installed, which Agent Tower does not look for (src/host/logo.js
 * tabIcons, tabIconSets, index.js iconFor).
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

test("the packed logos are the official files: Claude Code 2.1.347's resources/claude-logo.svg, claude-logo-pending.svg and claude-logo-done.svg, Codex 26.1212.32238's resources/blossom-black.svg, OpenCode's brand files opencode-logo-transparent-light.svg and -dark.svg", () => {
  assert.deepStrictEqual(fs.readdirSync(LOGOS).sort(), ['claude-done.svg', 'claude-pending.svg', 'claude.svg', 'codex.svg', 'opencode-dark.svg', 'opencode-light.svg'],
    "one logo each for Claude Code and Codex, plus Claude Code's own badged copies and no copy for a second theme; OpenCode has one for each theme");
  assert.strictEqual(sha(path.join(LOGOS, 'claude.svg')), 'a3101f3047a119aa11825ad9369510f0c472428c8c52d420e31bc62db44a8364');
  assert.strictEqual(sha(path.join(LOGOS, 'claude-pending.svg')), 'fb6480fed07b8a327bf4b014cd5ece350dbc6b929bced6e68106cd4ee0ccebe6');
  assert.strictEqual(sha(path.join(LOGOS, 'claude-done.svg')), '8a236c36a7cde9b369527b9b0cef4fefa643ad76fcf04d38d2bc939f2e49116d');
  assert.strictEqual(sha(path.join(LOGOS, 'codex.svg')), '8652777b55544c572ba445dd230a90c2e248611e92eaa77de5805e8d0561fc30');
  assert.strictEqual(sha(path.join(LOGOS, 'opencode-light.svg')), '8fb1cffb7171c85d4c12a8219250f31a397e316b53e94ca14c171452eb3efed7');
  assert.strictEqual(sha(path.join(LOGOS, 'opencode-dark.svg')), '502ff18efbef0432d8a702481669767c0738d744d18c45d6c3bd3b776d2d6a8e');
  for (const f of ['claude.svg', 'claude-pending.svg', 'claude-done.svg', 'codex.svg']) assert.match(read(path.join(LOGOS, f)), /<svg\b[^>]*viewBox="0 0 24 24"/);
  for (const f of ['opencode-light.svg', 'opencode-dark.svg']) assert.match(read(path.join(LOGOS, f)), /<svg\b[^>]*viewBox="0 0 240 300"/);
});

test("Claude Code's tabs use the Claude Code panel's own badges: its logo when stopped, claude-logo-pending.svg while waiting, claude-logo-done.svg when done, and the running badge for the theme while running", () => {
  const store = temp('claude-tabs');
  try {
    const files = tabIcons(ROOT, store, 'claude');
    const plain = read(path.join(LOGOS, 'claude.svg'));
    const STATES = [...TAB_STATES, 'done'];
    assert.deepStrictEqual(Object.keys(files), STATES);
    for (const state of STATES) {
      for (const theme of ['light', 'dark']) assert.match(path.basename(files[state][theme]), new RegExp(`^claude-tab-${state}-${theme}-[0-9a-f]{10}\\.svg$`));
      assert.strictEqual(path.dirname(files[state].dark), store, "written into the extension's storage");
    }
    for (const theme of ['light', 'dark']) {
      assert.strictEqual(read(files.stopped[theme]), plain, `stopped, ${theme}: the panel's claude-logo.svg as it is`);
      assert.strictEqual(read(files.waiting[theme]), read(path.join(LOGOS, 'claude-pending.svg')), `waiting, ${theme}: its claude-logo-pending.svg as it is`);
      assert.strictEqual(read(files.done[theme]), read(path.join(LOGOS, 'claude-done.svg')), `done, ${theme}: its claude-logo-done.svg as it is`);
    }
    /* The running badge exactly as the Claude Code panel's extension.js writes it: the logo's own path, and a ring in
       the panel's orange for the theme. */
    const d = / d="([^"]+)"/.exec(plain)[1];
    const running = (stroke) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="1em" height="1em"><mask id="gap"><rect width="24" height="24" fill="white"/>'
      + `<circle cx="19.5" cy="4.5" r="6.5"/></mask><path mask="url(#gap)" fill="#d97757" d="${d}"/><circle cx="19.5" cy="4.5" r="3.5" fill="none" stroke="${stroke}" stroke-width="2"/></svg>`;
    assert.strictEqual(read(files.working.light), running('#c6613f'), 'working, light theme: the darker orange ring');
    assert.strictEqual(read(files.working.dark), running('#d97757'), 'working, dark theme: the lighter one');
    for (const theme of ['light', 'dark']) assert.strictEqual(read(files.background[theme]), read(files.working[theme]), `background, ${theme}: the running badge too, since the panel counts background work alone as running`);
    assert.ok(read(files.waiting.dark).includes('<circle cx="19.5" cy="4.5" r="4.5" fill="#3B82F6"/>'), 'waiting: the panel\'s blue pending dot');
    assert.ok(read(files.done.dark).includes('<circle cx="19.5" cy="4.5" r="4.5" fill="#D97757"/>'), 'done: the panel\'s orange done dot');
    assert.ok(!/#22c55e|#ef4444/.test(STATES.map((s) => read(files[s].dark) + read(files[s].light)).join('')), 'no green or red of Claude Code Plus');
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

test("OpenCode's tabs carry its packed logo, the light theme's file in a light theme and the dark one's in a dark one: in the 24-unit box once stopped, cut round a dot otherwise", () => {
  const store = temp('opencode-tabs');
  try {
    const files = tabIcons(ROOT, store, 'opencode');
    const logo = { light: read(path.join(LOGOS, 'opencode-light.svg')), dark: read(path.join(LOGOS, 'opencode-dark.svg')) };
    assert.deepStrictEqual(Object.keys(files), TAB_STATES);
    for (const theme of ['light', 'dark']) {
      /* Taller than it is wide, the logo is set in the box in every state, so a stopped tab's icon is the size a dotted
         one's is and the other agents' are. */
      const placed = `<svg width="24" height="24" viewBox="0 0 240 300" fill="none">${inner(logo[theme])}</svg>`;
      assert.strictEqual(read(files.stopped[theme]), `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">${placed}</svg>`,
        `stopped, ${theme} theme: the packed logo in the 24-unit box`);
      for (const state of ['working', 'waiting', 'background']) assert.ok(read(files[state][theme]).includes(`<g mask="url(#cut)">${placed}</g>`), `${state}: placed as when stopped`);
      assert.strictEqual(new Set(TAB_STATES.map((s) => read(files[s][theme]))).size, 4, `${theme}: four pictures, one for each state`);
      for (const state of TAB_STATES) assert.match(path.basename(files[state][theme]), new RegExp(`^tab-${state}-${theme}-[0-9a-f]{10}\\.svg$`));
      assert.ok(read(files.working[theme]).includes(`<g mask="url(#cut)"><svg width="24" height="24" viewBox="0 0 240 300" fill="none">${inner(logo[theme])}</svg></g>`),
        `${theme}: the packed logo, inside the mask`);
    }
    const working = read(files.working.light);
    assert.ok(working.includes(`<circle cx="18.5" cy="5.5" r="5.5" fill="${DOTS.working}"/>`) && working.includes('<circle cx="18.5" cy="5.5" r="6.5" fill="black"/>'), working);
    assert.ok(read(files.waiting.dark).includes(`<circle cx="18.5" cy="5.5" r="5.5" fill="${DOTS.waiting}"/>`));
    assert.ok(read(files.background.dark).includes(`<circle cx="18.5" cy="5.5" r="4.5" fill="none" stroke="${DOTS.background.ring}" stroke-width="2"/>`), 'background: a green ring');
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
  for (const f of ['claude.svg', 'codex.svg', 'opencode-light.svg', 'opencode-dark.svg']) assert.ok(opened.includes(path.join(LOGOS, f)), f);
  assert.ok(!opened.some((f) => f.includes(`${path.sep}marks${path.sep}`) || f === path.join(ROOT, 'images', 'sidebar.svg')), 'no tab falls back to a mark Agent Tower draws');
  const SRC = read(path.join(ROOT, 'src', 'host', 'logo.js'));
  assert.doesNotMatch(SRC, /vscode|getExtension|anthropic\.claude-code|openai\.chatgpt/, 'logo.js asks VS Code for no extension');
});

test("an agent's set is made the first time it is asked for and kept the same after that", () => {
  const store = temp('tab-sets');
  try {
    const setOf = tabIconSets({ extensionPath: ROOT, storageDir: store, uri: (f) => ({ fsPath: f }) });
    const claude = setOf('claude');
    assert.deepStrictEqual(Object.keys(claude), [...TAB_STATES, 'done']);
    assert.deepStrictEqual(Object.keys(setOf('codex')), TAB_STATES, 'only Claude Code has a done badge');
    assert.match(path.basename(claude.working.dark.fsPath), /^claude-tab-working-dark-/);
    assert.strictEqual(setOf('claude'), claude, 'the same objects, so a tab is not given a new icon for the same state');
    assert.match(path.basename(setOf('codex').waiting.light.fsPath), /^codex-tab-waiting-light-/);
    assert.match(path.basename(setOf().stopped.light.fsPath), /^tab-stopped-light-/, 'OpenCode by default');
    assert.ok(tabDrawings(ROOT, 'opencode').stopped.dark.includes(inner(read(path.join(LOGOS, 'opencode-dark.svg')))), "OpenCode's dark theme logo");
    assert.strictEqual(tabIconSets({ extensionPath: '/no/such/extension', storageDir: store, uri: (f) => f })('claude'), null);
  } finally { fs.rmSync(store, { recursive: true, force: true }); }
});

test("index.js gives each tab its agent's set, with no folder of an official extension and no redraw when extensions change", () => {
  const INDEX = read(path.join(ROOT, 'index.js'));
  assert.match(INDEX, /const iconSetOf = tabIconSets\(\{ extensionPath: context\.extensionPath, storageDir: context\.globalStorageUri\.fsPath, uri: \(f\) => vscode\.Uri\.file\(f\) \}\);/);
  assert.match(INDEX, /const set = iconSetOf\(\(id && \(tabsDrawnAs\.get\(id\) \|\| backend\.engineOf\(id\)\)\) \|\| 'opencode'\);\n\s*if \(!set\) return undefined;\n\s*const dot = dotOf\(activity, planAsks\.asks\(s\)\);\n/);
  /* A stopped conversation that has an unread reply or is marked unread takes the done badge if its agent's set has
     one (only Claude Code's does); any other conversation keeps its state's icon. */
  assert.match(INDEX, /return set\[dot === 'stopped' && set\.done && id && \(s\.unseen \|\| unreadMarks\.has\(id\)\) \? 'done' : dot\];/);
  assert.doesNotMatch(INDEX, /extensionFolder|vscode\.extensions\.onDidChange/);
  /* The window tests' tab drawn as another agent's is filled only through the test handle, which only they get. */
  assert.deepStrictEqual([...INDEX.matchAll(/tabsDrawnAs\.(set|delete)\(/g)].length, 2);
  assert.match(INDEX, /drawTabAs: \(id, engine\) => \{ if \(engine === 'claude' \|\| engine === 'codex'\) tabsDrawnAs\.set/);
});
