// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat tab icons of Claude Code's and Codex's conversations while their official extension is installed: that
 * extension's own logo, read from the folder it is installed in and dotted as Claude Code Plus and Codex Plus dot their
 * tabs, and Agent Tower's mark while it is not installed or its files cannot be drawn (src/host/logo.js
 * officialTabIcons, tabIconSets, index.js iconFor). The official files are stand-ins drawn here, laid out and badged as
 * the official extensions lay out and badge theirs.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { tabIcons, tabIconSets, extensionFolder, TAB_STATES, DOTS } = require('../../src/host/logo');
const { AGENTS } = require('../../src/host/engine-source');

const ROOT = path.join(__dirname, '..', '..');
const DRAWING = '<path d="M4 4 L20 20 M20 4 L4 20" stroke="#D97757" stroke-width="3"/>';
const CLAUDE_PLAIN = `<svg height="1em" viewBox="0 0 24 24" width="1em" xmlns="http://www.w3.org/2000/svg"><title>Stand-in</title>${DRAWING}</svg>`;
const CLAUDE_BADGED = '<svg height="1em" viewBox="0 0 24 24" width="1em" xmlns="http://www.w3.org/2000/svg"><title>Stand-in (Pending)</title>'
  + '<defs><mask id="badge-mask"><rect width="24" height="24" fill="white"/><circle cx="19.5" cy="4.5" r="6.5" fill="black"/></mask></defs>'
  + `<g mask="url(#badge-mask)">${DRAWING}</g><circle cx="19.5" cy="4.5" r="4.5" fill="#3B82F6"/></svg>`;
const codexLogo = (fill) => `<svg\n  xmlns="http://www.w3.org/2000/svg"\n  width="24"\n  height="24"\n  fill="none"\n  viewBox="0 0 24 24"\n>\n  <path d="M2 12 A10 10 0 1 0 22 12 A10 10 0 1 0 2 12 Z" fill="${fill}"/>\n</svg>\n`;

const temp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `agent-tower-${name}-`));
const read = (f) => fs.readFileSync(f, 'utf8');
/* An official extension's folder holding `files` ({ relative path: text }). */
function folder(files) {
  const dir = temp('official');
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.join(dir, path.dirname(rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  return dir;
}
const claudeFolder = (badged = CLAUDE_BADGED) => folder({ 'resources/claude-logo.svg': CLAUDE_PLAIN, 'resources/claude-logo-pending.svg': badged });
const codexFolder = (light = codexLogo('black'), dark = codexLogo('white')) => folder({ 'resources/blossom-black.svg': light, 'resources/blossom-white.svg': dark });

test("with Claude Code installed, its conversations' tabs carry its logo: plain once stopped, its badge redrawn in each state's dot", () => {
  const store = temp('store');
  const official = claudeFolder();
  try {
    const files = tabIcons(ROOT, store, 'claude', official);
    assert.deepStrictEqual(Object.keys(files), TAB_STATES);
    for (const state of TAB_STATES) {
      assert.strictEqual(files[state].light, files[state].dark, `${state}: one drawing for both themes, as Claude Code's logo is`);
      assert.match(path.basename(files[state].dark), new RegExp(`^claude-official-tab-${state}-[0-9a-f]{10}\\.svg$`));
      assert.strictEqual(path.dirname(files[state].dark), store, 'written into the extension\'s storage, not read from the official folder');
    }
    assert.strictEqual(read(files.stopped.dark), CLAUDE_PLAIN, 'stopped: the plain logo as it is');
    /* The badge one unit larger and moved in to stay inside the box, as Claude Code Plus draws it; the cut keeps its size. */
    const cut = '<circle cx="18.5" cy="5.5" r="6.5" fill="black"/>';
    assert.ok(read(files.working.dark).includes(`<circle cx="18.5" cy="5.5" r="5.5" fill="${DOTS.working}"/>`) && read(files.working.dark).includes(cut), read(files.working.dark));
    assert.ok(read(files.waiting.dark).includes(`<circle cx="18.5" cy="5.5" r="5.5" fill="${DOTS.waiting}"/>`) && read(files.waiting.dark).includes(cut));
    assert.ok(read(files.background.dark).includes(`<circle cx="18.5" cy="5.5" r="4.4" fill="none" stroke="${DOTS.background.ring}" stroke-width="2.2"/>`), 'background: a green ring');
    for (const state of ['working', 'waiting', 'background']) {
      assert.doesNotMatch(read(files[state].dark), /#3B82F6/i, `${state}: no blue badge left`);
      assert.ok(read(files[state].dark).includes(`<g mask="url(#badge-mask)">${DRAWING}</g>`), `${state}: the logo is the official one, masked round the dot`);
    }
    const before = fs.statSync(files.working.dark).mtimeMs;
    assert.deepStrictEqual(tabIcons(ROOT, store, 'claude', official), files, 'the same files the next time');
    assert.strictEqual(fs.statSync(files.working.dark).mtimeMs, before, 'and not written again');
  } finally {
    fs.rmSync(store, { recursive: true, force: true });
    fs.rmSync(official, { recursive: true, force: true });
  }
});

test("with Codex installed, its conversations' tabs carry its logo in each theme: plain once stopped, with a dot cut into it otherwise", () => {
  const store = temp('store');
  const official = codexFolder();
  try {
    const files = tabIcons(ROOT, store, 'codex', official);
    assert.deepStrictEqual(Object.keys(files), TAB_STATES);
    assert.strictEqual(read(files.stopped.light), codexLogo('black'), 'stopped: the light theme\'s logo as it is');
    assert.strictEqual(read(files.stopped.dark), codexLogo('white'), 'and the dark theme\'s');
    for (const state of TAB_STATES) {
      for (const theme of ['light', 'dark']) assert.match(path.basename(files[state][theme]), new RegExp(`^codex-official-tab-${state}-[0-9a-f]{10}\\.svg$`));
      assert.notStrictEqual(files[state].light, files[state].dark, `${state}: a drawing for each theme`);
    }
    /* At Codex Plus's size: radius 5.5 in the 24-unit box, a gap of 1 cut round it. */
    const working = read(files.working.light);
    assert.ok(working.includes(`<circle cx="18.5" cy="5.5" r="5.5" fill="${DOTS.working}"/>`), working);
    assert.ok(working.includes('<circle cx="18.5" cy="5.5" r="6.5" fill="black"/>'), 'the logo is cut away round the dot');
    assert.ok(working.includes('<svg width="24" height="24" viewBox="0 0 24 24" fill="none">') && working.includes('fill="black"/>\n</svg></g>'), 'the official logo, inside the mask');
    assert.ok(read(files.working.dark).includes('fill="white"'), 'the dark theme\'s logo in the dark icon');
    assert.ok(read(files.waiting.dark).includes(`<circle cx="18.5" cy="5.5" r="5.5" fill="${DOTS.waiting}"/>`));
    assert.ok(read(files.background.light).includes(`<circle cx="18.5" cy="5.5" r="4.5" fill="none" stroke="${DOTS.background.ring}" stroke-width="2"/>`), 'background: a green ring');
  } finally {
    fs.rmSync(store, { recursive: true, force: true });
    fs.rmSync(official, { recursive: true, force: true });
  }
});

test("Agent Tower's mark stays on the tabs where the official logo is not installed, not there, or not drawn as expected", () => {
  const store = temp('store');
  const made = [];
  const mark = (engine, official) => {
    const files = tabIcons(ROOT, store, engine, official);
    return files && Object.values(files).every((f) => /^(claude-|codex-)?tab-/.test(path.basename(f.light)) && /^(claude-|codex-)?tab-/.test(path.basename(f.dark)));
  };
  try {
    assert.ok(mark('claude', ''), 'Claude Code not installed');
    assert.ok(mark('codex', ''), 'Codex not installed');
    assert.ok(mark('claude', path.join(store, 'no-such-folder')), 'a folder that is gone');
    made.push(folder({ 'resources/claude-logo.svg': CLAUDE_PLAIN }));
    assert.ok(mark('claude', made[made.length - 1]), 'no badged logo');
    made.push(claudeFolder(CLAUDE_BADGED.replace('</svg>', '<circle cx="2" cy="2" r="1" fill="#3B82F6"/></svg>')));
    assert.ok(mark('claude', made[made.length - 1]), 'a badged logo with two badges');
    made.push(codexFolder(codexLogo('black').replace(' viewBox="0 0 24 24"', '')));
    assert.ok(mark('codex', made[made.length - 1]), 'a logo without a viewBox');
    made.push(codexFolder(codexLogo('black'), codexLogo('white').replace('<path', '<script>x()</script><path')));
    assert.ok(mark('codex', made[made.length - 1]), 'a logo with a script in it');
    made.push(claudeFolder());
    const oc = tabIcons(ROOT, store, 'opencode', made[made.length - 1]);
    assert.match(path.basename(oc.working.dark), /^tab-working-dark-/, "an OpenCode conversation's tab keeps the OpenCode mark");
  } finally {
    fs.rmSync(store, { recursive: true, force: true });
    for (const d of made) fs.rmSync(d, { recursive: true, force: true });
  }
});

test('the set of an agent is made again once its official extension is installed or removed, and kept the same until then', () => {
  const store = temp('store');
  const official = claudeFolder();
  let installed = '';
  const asked = [];
  const setOf = tabIconSets({ extensionPath: ROOT, storageDir: store, uri: (f) => ({ fsPath: f }), official: (engine) => { asked.push(engine); return engine === 'claude' ? installed : ''; } });
  try {
    const marks = setOf('claude');
    assert.match(path.basename(marks.working.dark.fsPath), /^claude-tab-working-dark-/);
    assert.strictEqual(setOf('claude'), marks, 'the same objects, so a tab is not given a new icon for the same state');
    installed = official;
    const own = setOf('claude');
    assert.match(path.basename(own.working.dark.fsPath), /^claude-official-tab-working-/, 'the official logo once Claude Code is installed');
    assert.strictEqual(setOf('claude'), own);
    installed = '';
    assert.match(path.basename(setOf('claude').working.dark.fsPath), /^claude-tab-working-dark-/, 'the mark again once it is removed');
    assert.match(path.basename(setOf().stopped.light.fsPath), /^tab-stopped-light-/, 'OpenCode by default');
    assert.ok(asked.includes('opencode') && asked.filter((e) => e === 'claude').length === 5, 'the folder is asked for each time');
  } finally {
    fs.rmSync(store, { recursive: true, force: true });
    fs.rmSync(official, { recursive: true, force: true });
  }
});

test("the official folder is the installed extension's, found by its id; Claude Code's and Codex's ids are their agents'", () => {
  const vscode = (ext) => ({ extensions: { getExtension: (id) => (id === 'pub.name' ? ext : undefined) } });
  assert.strictEqual(extensionFolder(vscode({ extensionPath: '/x/pub.name-2.0.0' }), 'pub.name'), '/x/pub.name-2.0.0');
  assert.strictEqual(extensionFolder(vscode({ extensionUri: { fsPath: '/x/pub.name-2.0.1' } }), 'pub.name'), '/x/pub.name-2.0.1');
  assert.strictEqual(extensionFolder(vscode(undefined), 'pub.name'), '');
  assert.strictEqual(extensionFolder({ extensions: { getExtension: () => { throw new Error('no'); } } }, 'pub.name'), '');
  assert.deepStrictEqual(AGENTS.map((a) => [a.engine, a.logo.extension]), [['claude', 'anthropic.claude-code'], ['codex', 'openai.chatgpt']]);
});

test("index.js gives each tab its agent's set with the official folder found now, and redraws the tab when extensions change", () => {
  const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(INDEX, /const iconSetOf = tabIconSets\(\{ extensionPath: context\.extensionPath, storageDir: context\.globalStorageUri\.fsPath, uri: \(f\) => vscode\.Uri\.file\(f\),\n\s*official: \(engine\) => \{ const agent = engineAgents\.AGENTS\.find\(\(a\) => a\.engine === engine\); return agent \? extensionFolder\(vscode, agent\.logo\.extension\) : ''; \} \}\);/);
  assert.match(INDEX, /const set = iconSetOf\(\(id && \(tabsDrawnAs\.get\(id\) \|\| backend\.engineOf\(id\)\)\) \|\| 'opencode'\);\n\s*return set \? set\[dotOf\(activity, planAsks\.asks\(s\)\)\] : undefined;/);
  /* The window tests' tab drawn as another agent's is filled only through the test handle, which only they get. */
  assert.deepStrictEqual([...INDEX.matchAll(/tabsDrawnAs\.(set|delete)\(/g)].length, 2);
  assert.match(INDEX, /drawTabAs: \(id, engine\) => \{ if \(engine === 'claude' \|\| engine === 'codex'\) tabsDrawnAs\.set/);
  assert.match(INDEX, /const exts = vscode\.extensions && typeof vscode\.extensions\.onDidChange === 'function' \? vscode\.extensions\.onDidChange\(\(\) => fn\(\)\) : \{ dispose\(\) \{\} \};/);
  assert.match(INDEX, /unread\.dispose\(\); exts\.dispose\(\); \} \};/);
});
