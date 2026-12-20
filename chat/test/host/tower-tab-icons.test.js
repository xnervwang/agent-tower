// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The icons on Claude Code, Codex and OpenCode chat tabs. Each is the three blocks of Agent Tower's own icon
 * (images/icon.svg at the package's root, read from that file), all drawn in the colour of that agent's block: the top
 * block for Claude Code, the bottom left for Codex and the bottom right for OpenCode. Each is edged in the theme's
 * grey. A stopped conversation's icon is plain; otherwise a dot is cut into its top right corner, the same dot for all
 * three agents. No agent's official logo is drawn on a tab, and the icons are the same whether or not Claude Code's and
 * Codex's official extensions are installed (src/host/logo.js tabIcons and tabIconSets, index.js iconFor). An unread
 * reply is shown by the envelope after the tab's title, not by a mark on the icon.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const logo = require('../../src/host/logo');

const { tabIcons, tabDrawings, tabIconSets, towerBlocks, blocksOf, TAB_STATES, DOTS } = logo;
const ROOT = path.join(__dirname, '..', '..');
const ICON = path.join(ROOT, '..', 'images', 'icon.svg');
const LOGOS = path.join(ROOT, 'images', 'logos');
const read = (f) => fs.readFileSync(f, 'utf8');
const temp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `agent-tower-${name}-`));
const ENGINES = ['claude', 'codex', 'opencode'];
const THEMES = ['light', 'dark'];

/* The coloured figure of images/icon.svg as the icon draws it: the paths of the group under its mask, in the order it
   draws them, each { d, fill }. Read here from the group, not as logo.js finds them, so that the two ways agree. */
function iconFigure() {
  const svg = read(ICON);
  const group = /<g mask="url\(#m\)"><g transform="[^"]+">([\s\S]*?)<\/g><\/g>/.exec(svg);
  assert.ok(group, 'images/icon.svg draws its coloured blocks in a group under its mask');
  return [...group[1].matchAll(/<path d="([^"]+)" fill="(#[0-9A-Fa-f]{6})"/g)].map((m) => ({ d: m[1], fill: m[2] }));
}
/* The middle of path data `d`: where it has only M and L, its numbers are read as x and y in turn; otherwise its H and
   V are read too. */
const ys = (d) => [...d.matchAll(/(?:[ML]\s*[\d.]+\s+|V\s*)([\d.]+)/g)].map((m) => Number(m[1]));
const xs = (d) => [...d.matchAll(/(?:[ML]|H)\s*([\d.]+)/g)].map((m) => Number(m[1]));
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

/* What a tab icon must be: the three blocks, all filled with `fill` and edged in `line`, with no dot when `dot` is
   null, and otherwise cut round the dot or ring `dot`, a ring's line being `ring` wide. */
function expected(figure, fill, line, dot, ring) {
  const blocks = figure.map((b) => `<path d="${b.d}" fill="${fill}" stroke="${line}" stroke-width="1.125" stroke-linejoin="miter"/>`).join('');
  const open = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">';
  if (!dot) return `${open}${blocks}</svg>`;
  const mark = typeof dot === 'string' ? `<circle cx="20.5" cy="3.5" r="3.5" fill="${dot}"/>`
    : `<circle cx="20.5" cy="3.5" r="${3.5 - ring / 2}" fill="none" stroke="${dot.ring}" stroke-width="${ring}"/>`;
  return `${open}<defs><mask id="cut" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="white"/>`
    + `<circle cx="20.5" cy="3.5" r="4.5" fill="black"/></mask></defs><g mask="url(#cut)">${blocks}</g>${mark}</svg>`;
}

test("the tab icons take Agent Tower's icon's three blocks and their colours from images/icon.svg: the top block for Claude Code, the bottom left for Codex, the bottom right for OpenCode", () => {
  const figure = iconFigure();
  assert.strictEqual(figure.length, 3, 'three coloured blocks');
  const [top, ...low] = [...figure].sort((a, b) => mean(ys(a.d)) - mean(ys(b.d)));
  const [left, right] = low.sort((a, b) => mean(xs(a.d)) - mean(xs(b.d)));
  assert.deepStrictEqual(towerBlocks(ROOT), { top, left, right }, 'logo.js finds the same blocks in the same places');
  assert.strictEqual(new Set(figure.map((b) => b.fill.toLowerCase())).size, 3, 'three colours');
  const colour = { claude: top.fill, codex: left.fill, opencode: right.fill };
  for (const engine of ENGINES) {
    const drawn = tabDrawings(ROOT, engine);
    for (const state of TAB_STATES) {
      for (const theme of THEMES) {
        const fills = [...drawn[state][theme].matchAll(/<path [^>]*fill="([^"]+)"/g)].map((m) => m[1]);
        assert.deepStrictEqual(fills, [colour[engine], colour[engine], colour[engine]], `${engine}, ${state}, ${theme}: all three blocks in its block's colour`);
      }
    }
  }
});

test('every tab icon is exactly the three blocks edged in the theme\'s grey, with the dot of its state at the top right and the blocks cut away round it', () => {
  const figure = iconFigure();
  const blocks = towerBlocks(ROOT);
  const colour = { claude: blocks.top.fill, codex: blocks.left.fill, opencode: blocks.right.fill };
  const line = { light: '#3C424B', dark: '#C5C9CF' };
  const ring = { claude: 2.2, codex: 2, opencode: 2 };
  for (const engine of ENGINES) {
    const drawn = tabDrawings(ROOT, engine);
    assert.deepStrictEqual(Object.keys(drawn), TAB_STATES);
    for (const theme of THEMES) {
      for (const state of TAB_STATES) {
        assert.strictEqual(drawn[state][theme], expected(figure, colour[engine], line[theme], DOTS[state] || null, ring[engine]), `${engine}, ${state}, ${theme}`);
      }
      assert.strictEqual(new Set(TAB_STATES.map((s) => drawn[s][theme])).size, 4, `${engine}, ${theme}: four pictures, one for each state`);
    }
    for (const state of TAB_STATES) assert.notStrictEqual(drawn[state].light, drawn[state].dark, `${engine}, ${state}: the edge differs by theme`);
  }
  assert.deepStrictEqual(DOTS, { working: '#22c55e', waiting: '#ef4444', background: { ring: '#22c55e' } }, 'filled green while a turn runs, a green ring while only background work runs, filled red while it waits for the user');
  assert.deepStrictEqual(TAB_STATES, ['stopped', 'working', 'waiting', 'background'], 'four states, none of them a single agent\'s');
});

test("no tab icon draws an agent's official logo", () => {
  const official = fs.readdirSync(LOGOS).map((f) => read(path.join(LOGOS, f)));
  const paths = official.flatMap((svg) => [...svg.matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]));
  assert.ok(paths.length >= 4);
  const tower = Object.values(towerBlocks(ROOT)).map((b) => b.d);
  for (const engine of ENGINES) {
    const drawn = tabDrawings(ROOT, engine);
    for (const state of TAB_STATES) for (const theme of THEMES) {
      const svg = drawn[state][theme];
      assert.deepStrictEqual([...svg.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]), tower, `${engine}, ${state}, ${theme}: only the Tower icon's three blocks`);
      assert.ok(paths.every((d) => !svg.includes(d)), `${engine}, ${state}, ${theme}: no path of a packed official logo`);
      /* The mask that cuts the blocks round the dot is drawn in black and white; nothing else is. */
      const drawing = svg.replace(/<defs>[\s\S]*?<\/defs>/, '');
      assert.doesNotMatch(drawing, /viewBox="0 0 240 300"|<title>|fill="(black|white)"|#D97757|#1F1F1F|#EEEEEE/i, `${engine}, ${state}, ${theme}: no part of an official logo`);
    }
  }
});

test('the icons are written once into the extension\'s storage, under names that carry their drawing\'s hash, each agent\'s own', () => {
  const store = temp('tower-tabs');
  try {
    for (const engine of ENGINES) {
      const files = tabIcons(ROOT, store, engine);
      const drawn = tabDrawings(ROOT, engine);
      const prefix = engine === 'opencode' ? '' : `${engine}-`;
      assert.deepStrictEqual(Object.keys(files), TAB_STATES);
      for (const state of TAB_STATES) for (const theme of THEMES) {
        assert.match(path.basename(files[state][theme]), new RegExp(`^${prefix}tab-${state}-${theme}-[0-9a-f]{10}\\.svg$`));
        assert.strictEqual(path.dirname(files[state][theme]), store, "written into the extension's storage");
        assert.strictEqual(read(files[state][theme]), drawn[state][theme]);
      }
      const before = fs.statSync(files.working.dark).mtimeMs;
      assert.deepStrictEqual(tabIcons(ROOT, store, engine), files, `${engine}: the same files the next time`);
      assert.strictEqual(fs.statSync(files.working.dark).mtimeMs, before, 'and not written again');
    }
  } finally { fs.rmSync(store, { recursive: true, force: true }); }
});

test('the tab icons read only Agent Tower\'s icon, packed with it, so whether the official extensions are installed changes nothing', () => {
  const store = temp('tabs-read');
  const opened = [];
  const was = fs.readFileSync;
  fs.readFileSync = function readFileSync(f, ...rest) { opened.push(path.resolve(String(f))); return was.call(this, f, ...rest); };
  let drawn;
  try {
    drawn = ENGINES.map((e) => tabIcons(ROOT, store, e));
  } finally {
    fs.readFileSync = was;
    fs.rmSync(store, { recursive: true, force: true });
  }
  assert.ok(drawn.every(Boolean));
  assert.deepStrictEqual([...new Set(opened.filter((f) => !f.startsWith(store + path.sep)))], [ICON], 'nothing read but images/icon.svg and the storage it writes');
  const SRC = read(path.join(ROOT, 'src', 'host', 'logo.js'));
  assert.doesNotMatch(SRC, /vscode|getExtension|anthropic\.claude-code|openai\.chatgpt/, 'logo.js asks VS Code for no extension');
  assert.doesNotMatch(SRC, /claude-pending|claude-done|badges|CLAUDE_RING|claudeRunning/, "logo.js keeps no badges of a single agent");
  assert.doesNotMatch(SRC, /#ff8a5b|#3dd68c|#5aa9ff/i, "logo.js keeps no copy of the icon's colours");
});

test("an icon.svg in which logo.js cannot find three blocks gives no tab icons", () => {
  const svg = read(ICON);
  assert.ok(blocksOf(svg));
  const figure = iconFigure();
  /* With one coloured block taken out, or a fourth added, or a block drawn with a curve. */
  const without = svg.replace(`<path d="${figure[2].d}" fill="${figure[2].fill}"`, `<path d="${figure[2].d}" fill="none"`);
  const fourth = svg.replace('</svg>', '<path d="M0 0 H1 V1 Z" fill="#123456"/></svg>');
  const curved = svg.replace(`d="${figure[0].d}" fill="${figure[0].fill}"`, `d="M6.6 2.7 C10 1 14 1 17.4 2.7 V8.5 Z" fill="${figure[0].fill}"`);
  for (const [why, text] of [['two blocks', without], ['four', fourth], ['a curve', curved], ['no file', '']]) assert.strictEqual(blocksOf(text), null, why);
  const dir = temp('no-icon');
  try {
    fs.mkdirSync(path.join(dir, 'chat'));
    assert.strictEqual(tabDrawings(path.join(dir, 'chat'), 'claude'), null, 'no images/icon.svg beside the chat pages');
    fs.mkdirSync(path.join(dir, 'images'));
    fs.writeFileSync(path.join(dir, 'images', 'icon.svg'), without);
    assert.strictEqual(tabIcons(path.join(dir, 'chat'), path.join(dir, 'store'), 'codex'), null);
    fs.writeFileSync(path.join(dir, 'images', 'icon.svg'), svg);
    assert.ok(tabIcons(path.join(dir, 'chat'), path.join(dir, 'store'), 'codex'), 'drawn once the icon has its three blocks');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  assert.strictEqual(tabDrawings(ROOT, 'nobody'), null, 'an agent with no block of its own');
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
    assert.strictEqual(tabIconSets({ extensionPath: '/no/such/extension', storageDir: store, uri: (f) => f })('claude'), null);
  } finally { fs.rmSync(store, { recursive: true, force: true }); }
});

test("index.js gives each tab its agent's set, with no folder of an official extension and no redraw when extensions change", () => {
  const INDEX = read(path.join(ROOT, 'index.js'));
  assert.match(INDEX, /const iconSetOf = tabIconSets\(\{ extensionPath: context\.extensionPath, storageDir: context\.globalStorageUri\.fsPath, uri: \(f\) => vscode\.Uri\.file\(f\) \}\);/);
  assert.match(INDEX, /const set = iconSetOf\(\(id && \(tabsDrawnAs\.get\(id\) \|\| backend\.engineOf\(id\)\)\) \|\| 'opencode'\);\n\s*if \(!set\) return undefined;\n/);
  /* Every conversation's tab takes its state's icon; an unread reply or a conversation marked unread changes only its
     title, where the window adds the envelope for every agent alike (label). */
  assert.match(INDEX, /if \(!set\) return undefined;\n(?:\s*\/\*[\s\S]*?\*\/\n)?\s*return set\[dotOf\(activity, planAsks\.asks\(s\)\)\];\n\s*\};/);
  assert.doesNotMatch(INDEX, /set\.done|\? 'done'/);
  const label = /\n {4}label: \(s\) => \{\n([\s\S]*?)\n {4}\},\n/.exec(INDEX);
  assert.ok(label, 'the window gives the editor its tabs\' titles');
  assert.match(label[1], /marks\.withMarks\(s\.title, \{ steward: crowns\.has\(s\.sessionId\), unseen: s\.unseen \|\| unreadMarks\.has\(s\.sessionId\), envelope: envelope\.envelope\(vscode\) \}\)/);
  assert.doesNotMatch(label[1], /engine/i, "the envelope after a title is the same for every agent");
  assert.doesNotMatch(INDEX, /extensionFolder|vscode\.extensions\.onDidChange/);
  /* tabsDrawnAs, the tabs drawn as another agent's, is filled only through the test handle the window tests get. */
  assert.deepStrictEqual([...INDEX.matchAll(/tabsDrawnAs\.(set|delete)\(/g)].length, 2);
  assert.match(INDEX, /drawTabAs: \(id, engine\) => \{ if \(engine === 'claude' \|\| engine === 'codex'\) tabsDrawnAs\.set/);
});
