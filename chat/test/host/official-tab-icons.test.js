// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The icons on Claude Code, Codex and OpenCode chat tabs: the agents' official logos, packed with Agent Tower
 * (images/logos/), plain once stopped and with the same dot for each other state cut into them, for all three agents;
 * the same whether or not Claude Code's and Codex's official extensions are installed, which Agent Tower does not look
 * for (src/host/logo.js tabIcons, tabIconSets, index.js iconFor). A reply nobody has read is the envelope after the
 * tab's title, not a mark on its icon.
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

test("the packed logos are the official files: Claude Code 2.1.347's resources/claude-logo.svg, Codex 26.1212.32238's resources/blossom-black.svg, OpenCode's brand files opencode-logo-transparent-light.svg and -dark.svg", () => {
  assert.deepStrictEqual(fs.readdirSync(LOGOS).sort(), ['claude.svg', 'codex.svg', 'opencode-dark.svg', 'opencode-light.svg'],
    "one logo each for Claude Code and Codex, with no copy for a second theme and none of the Claude Code panel's badged copies; OpenCode has one for each theme");
  assert.strictEqual(sha(path.join(LOGOS, 'claude.svg')), 'a3101f3047a119aa11825ad9369510f0c472428c8c52d420e31bc62db44a8364');
  assert.strictEqual(sha(path.join(LOGOS, 'codex.svg')), '8652777b55544c572ba445dd230a90c2e248611e92eaa77de5805e8d0561fc30');
  assert.strictEqual(sha(path.join(LOGOS, 'opencode-light.svg')), '8fb1cffb7171c85d4c12a8219250f31a397e316b53e94ca14c171452eb3efed7');
  assert.strictEqual(sha(path.join(LOGOS, 'opencode-dark.svg')), '502ff18efbef0432d8a702481669767c0738d744d18c45d6c3bd3b776d2d6a8e');
  for (const f of ['claude.svg', 'codex.svg']) assert.match(read(path.join(LOGOS, f)), /<svg\b[^>]*viewBox="0 0 24 24"/);
  for (const f of ['opencode-light.svg', 'opencode-dark.svg']) assert.match(read(path.join(LOGOS, f)), /<svg\b[^>]*viewBox="0 0 240 300"/);
});

test("the dots are the same for every agent's tabs: filled green while a turn runs, a green ring while only background work runs, filled red while the conversation waits for the user", () => {
  assert.deepStrictEqual(DOTS, { working: '#22c55e', waiting: '#ef4444', background: { ring: '#22c55e' } });
  assert.deepStrictEqual(TAB_STATES, ['stopped', 'working', 'waiting', 'background'], 'four states, none of them a single agent\'s');
});

test("Claude Code's tabs carry its packed logo with the dots every agent's tabs have: none once stopped, green while a turn runs, a green ring while only background work runs, red while it waits, and none of the Claude Code panel's own badges", () => {
  const store = temp('claude-tabs');
  try {
    const files = tabIcons(ROOT, store, 'claude');
    const plain = read(path.join(LOGOS, 'claude.svg'));
    assert.deepStrictEqual(Object.keys(files), TAB_STATES);
    for (const state of TAB_STATES) {
      for (const theme of ['light', 'dark']) assert.match(path.basename(files[state][theme]), new RegExp(`^claude-tab-${state}-${theme}-[0-9a-f]{10}\\.svg$`));
      assert.strictEqual(path.dirname(files[state].dark), store, "written into the extension's storage");
    }
    for (const theme of ['light', 'dark']) {
      assert.strictEqual(read(files.stopped[theme]), plain, `stopped, ${theme}: the packed claude-logo.svg as it is, with no mark`);
      for (const state of ['working', 'waiting', 'background']) {
        assert.ok(read(files[state][theme]).includes(`<g mask="url(#cut)"><svg width="24" height="24" viewBox="0 0 24 24" fill="none">${inner(plain)}</svg></g>`), `${state}, ${theme}: the packed logo, inside the mask`);
        assert.ok(read(files[state][theme]).includes('<circle cx="18.5" cy="5.5" r="6.5" fill="black"/>'), `${state}, ${theme}: the logo is cut away round the dot`);
      }
      assert.ok(read(files.working[theme]).includes(`<circle cx="18.5" cy="5.5" r="5.5" fill="${DOTS.working}"/>`), `working, ${theme}: a green dot`);
      assert.ok(read(files.waiting[theme]).includes(`<circle cx="18.5" cy="5.5" r="5.5" fill="${DOTS.waiting}"/>`), `waiting, ${theme}: a red dot`);
      assert.ok(read(files.background[theme]).includes(`<circle cx="18.5" cy="5.5" r="4.4" fill="none" stroke="${DOTS.background.ring}" stroke-width="2.2"/>`), `background, ${theme}: a green ring`);
      assert.strictEqual(read(files.working[theme]), read(files.working[theme === 'light' ? 'dark' : 'light']), 'the same in both themes, as the logo is');
    }
    const all = TAB_STATES.map((s) => read(files[s].dark) + read(files[s].light)).join('');
    assert.doesNotMatch(all, /<circle[^>]*(#3b82f6|#d97757|#c6613f)/i, "no blue or orange dot or ring: none of the panel's pending, done or running badges");
    assert.strictEqual(new Set(TAB_STATES.map((s) => read(files[s].dark))).size, 4, 'four pictures, one for each state');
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
    /* Radius 5.5 in the 24-unit box, a gap of 1 cut round it. */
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
  assert.doesNotMatch(SRC, /claude-pending|claude-done|badges|CLAUDE_RING|claudeRunning/, "no agent's tabs have marks of their own");
});

test("an agent's set is made the first time it is asked for and kept the same after that", () => {
  const store = temp('tab-sets');
  try {
    const setOf = tabIconSets({ extensionPath: ROOT, storageDir: store, uri: (f) => ({ fsPath: f }) });
    const claude = setOf('claude');
    assert.deepStrictEqual(Object.keys(claude), TAB_STATES);
    assert.deepStrictEqual(Object.keys(setOf('codex')), TAB_STATES, 'every agent has the same four states');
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
  assert.match(INDEX, /const set = iconSetOf\(\(id && \(tabsDrawnAs\.get\(id\) \|\| backend\.engineOf\(id\)\)\) \|\| 'opencode'\);\n\s*if \(!set\) return undefined;\n/);
  /* Every conversation's tab takes its state's icon; an unread reply or a conversation marked unread changes only its
     title, whose envelope the window adds for every agent alike (label). */
  assert.match(INDEX, /if \(!set\) return undefined;\n(?:\s*\/\*[\s\S]*?\*\/\n)?\s*return set\[dotOf\(activity, planAsks\.asks\(s\)\)\];\n\s*\};/);
  assert.doesNotMatch(INDEX, /set\.done|\? 'done'/);
  const label = /\n {4}label: \(s\) => \{\n([\s\S]*?)\n {4}\},\n/.exec(INDEX);
  assert.ok(label, 'the window gives the editor its tabs\' titles');
  assert.match(label[1], /marks\.withMarks\(s\.title, \{ steward: crowns\.has\(s\.sessionId\), unseen: s\.unseen \|\| unreadMarks\.has\(s\.sessionId\), envelope: envelope\.envelope\(vscode\) \}\)/);
  assert.doesNotMatch(label[1], /engine/i, "the envelope after a title is the same whichever agent's the conversation is");
  assert.doesNotMatch(INDEX, /extensionFolder|vscode\.extensions\.onDidChange/);
  /* The window tests' tab drawn as another agent's is filled only through the test handle, which only they get. */
  assert.deepStrictEqual([...INDEX.matchAll(/tabsDrawnAs\.(set|delete)\(/g)].length, 2);
  assert.match(INDEX, /drawTabAs: \(id, engine\) => \{ if \(engine === 'claude' \|\| engine === 'codex'\) tabsDrawnAs\.set/);
});
