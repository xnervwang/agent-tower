// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Outside the chat tabs Agent Tower draws each agent with the official logo it packs, whether or not Claude Code's and
 * Codex's official extensions are installed: beside each conversation in the session list, its New bar and menus, the
 * Conversations view and the chat pages' history list (src/host/logo.js logoFiles, and each source's logo), and in an
 * empty page's wordmark and the rows of its latest conversations (src/ui/chat-panel.js AGENT_MARKS). On a Claude Code
 * page the wordmark is Claude Code's official one, packed beside the logos (images/claude-code-wordmark.svg,
 * chat-panel.js wordmarkOf). The editor title bar's Codex buttons draw Codex's logo in a single colour for each theme,
 * as the title bar's icons are drawn, the one that starts a conversation in a tab with a plus cut into its lower right
 * corner, so that it is told apart from the Codex extension's own button beside it; its Agent Tower: Open button draws
 * the figure in the middle of Agent Tower's Marketplace icon, and Open the Chat Sidebar the views' icon.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const IMAGES = path.join(ROOT, 'images');
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const { logoFiles, tabDrawings } = require('../../src/host/logo');
const { createEngineSource, AGENTS } = require('../../src/host/engine-source');
const chatText = require('../ui/page-text');

/* Codex's packed logo is black; a dark theme has it in white, as Codex's own dark logo is. */
const CODEX = read(IMAGES, 'logos', 'codex.svg');
const CODEX_WHITE = CODEX.replace(/fill="black"/g, 'fill="white"');
const CODEX_PATH = /<path\s+d="([^"]+)"/.exec(CODEX)[1];
const CLAUDE = read(IMAGES, 'logos', 'claude.svg');
const CLAUDE_PATH = /<path d="([^"]+)"/.exec(CLAUDE)[1];
const PACKED = {
  claude: { light: path.join(IMAGES, 'logos', 'claude.svg'), dark: path.join(IMAGES, 'logos', 'claude.svg') },
  codex: { light: path.join(IMAGES, 'logos', 'codex.svg'), dark: path.join(IMAGES, 'logos', 'codex-dark.svg') },
  opencode: { light: path.join(IMAGES, 'logos', 'opencode-light.svg'), dark: path.join(IMAGES, 'logos', 'opencode-dark.svg') },
  antigravity: { light: path.join(IMAGES, 'logos', 'antigravity.svg'), dark: path.join(IMAGES, 'logos', 'antigravity.svg') },
};

test("the packed logos are the official files: Claude Code 2.1.347's resources/claude-logo.svg, Codex 26.1212.32238's resources/blossom-black.svg and a white copy of it, Codex 26.1215.41732's resources/blossom-white.svg, OpenCode's brand files opencode-logo-transparent-light.svg and -dark.svg, OpenCode's extension 1.0.1's images/button-dark.svg and button-light.svg, and Antigravity's extension 1.14.0's img/logo.svg in its magenta", () => {
  const LOGOS = path.join(IMAGES, 'logos');
  const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(LOGOS, f))).digest('hex');
  assert.deepEqual(fs.readdirSync(LOGOS).sort(), ['antigravity.svg', 'claude.svg', 'codex-dark.svg', 'codex-white.svg', 'codex.svg', 'opencode-button-dark.svg', 'opencode-button-light.svg',
    'opencode-dark.svg', 'opencode-light.svg'],
  "one logo for Claude Code, Codex's in black and in white, Codex's own white one and OpenCode's extension's two for the terminals they open, one for each theme for OpenCode, one for Antigravity, and none of the Claude Code panel's badged copies");
  /* Antigravity's: the official file's path, on which its colour is written in place of the root's currentColor
     (ThirdPartyNotices.txt). */
  assert.equal(sha('antigravity.svg'), 'de4a2c40f20d7056f5e9a791530ab68e9f8d7f7f2821b6f45beb8d85a61cc96a');
  assert.equal(sha('claude.svg'), 'a3101f3047a119aa11825ad9369510f0c472428c8c52d420e31bc62db44a8364');
  assert.equal(sha('codex.svg'), '8652777b55544c572ba445dd230a90c2e248611e92eaa77de5805e8d0561fc30');
  assert.equal(read(LOGOS, 'codex-dark.svg'), CODEX_WHITE);
  assert.equal(sha('opencode-light.svg'), '8fb1cffb7171c85d4c12a8219250f31a397e316b53e94ca14c171452eb3efed7');
  assert.equal(sha('opencode-dark.svg'), '502ff18efbef0432d8a702481669767c0738d744d18c45d6c3bd3b776d2d6a8e');
  assert.equal(sha('codex-white.svg'), 'c6d12166686ed8c6b5b86f7eb7b5315c0b1b2fc7494e401b67ebb91f6c89dd95');
  assert.equal(sha('opencode-button-dark.svg'), 'e29bbe33380ad1c1ada9134b52f229d30e9776d60481512c9d81f2bb6f37def9');
  assert.equal(sha('opencode-button-light.svg'), 'db072128d0083dc590003042f59e4a8dca9eb62ce399c92380780242cd54db97');
  for (const f of ['claude.svg', 'codex.svg', 'codex-dark.svg', 'codex-white.svg']) assert.match(read(LOGOS, f), /<svg\b[^>]*viewBox="0 0 24 24"/);
  for (const f of ['opencode-button-dark.svg', 'opencode-button-light.svg']) assert.match(read(LOGOS, f), /<svg\b[^>]*viewBox="0 0 512 512"/);
  for (const f of ['opencode-light.svg', 'opencode-dark.svg']) assert.match(read(LOGOS, f), /<svg\b[^>]*viewBox="0 0 240 300"/);
  assert.match(read(LOGOS, 'antigravity.svg'), /<svg\b[^>]*viewBox="0 0 113 113"/);
});

/* Runs `fn` with every fs write recorded; gives [what fn gave, the paths written]. */
function writes(fn) {
  const seen = [];
  const names = ['writeFileSync', 'renameSync', 'mkdirSync', 'copyFileSync'];
  const was = Object.fromEntries(names.map((n) => [n, fs[n]]));
  for (const n of names) fs[n] = (p, ...rest) => { seen.push(String(p)); return was[n].call(fs, p, ...rest); };
  try { return [fn(), seen]; } finally { for (const n of names) fs[n] = was[n]; }
}

test("logoFiles gives each agent's official logo packed with Agent Tower, by theme, and writes nothing", () => {
  const [got, written] = writes(() => ['claude', 'codex', 'opencode', 'antigravity'].map((e) => logoFiles(ROOT, e)));
  assert.deepEqual(got, [PACKED.claude, PACKED.codex, PACKED.opencode, PACKED.antigravity]);
  assert.deepEqual(written, [], 'no copy in the extension\'s storage');
  assert.deepEqual(logoFiles(ROOT), PACKED.opencode, 'OpenCode\'s when no agent is named');
  assert.equal(read(PACKED.codex.dark), CODEX_WHITE, "Codex's in a dark theme is its packed logo in white");
  assert.equal(logoFiles(ROOT, 'nobody'), null);
  assert.equal(logoFiles(path.join(os.tmpdir(), 'no-such-extension-folder'), 'claude'), null);
});

/* A Claude Code or Codex source made with only what its logo needs; `installed` holds the official extensions VS Code
   knows of, by id, each a folder with logos of its own. Gives { logo, asked }: the source's logo as file paths, and
   the extension ids it asked VS Code for. */
function sourceLogo(engine, installed) {
  const asked = [];
  const vscode = {
    Uri: { file: (p) => ({ fsPath: p }) },
    extensions: { getExtension: (id) => { asked.push(id); return installed[id] ? { id, extensionPath: installed[id] } : undefined; } },
    workspace: { isTrusted: true },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } },
  };
  const s = createEngineSource(AGENTS.find((a) => a.engine === engine), {
    vscode, log: () => {}, isChatTab: () => false, sessionOfUri: () => '', folders: () => [],
    backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => '' },
    manager: { has: () => false, snapshot: () => null, list: () => [], onDidChange: () => ({ dispose() {} }) },
    logo: (e) => { const f = logoFiles(ROOT, e); return f ? { light: vscode.Uri.file(f.light), dark: vscode.Uri.file(f.dark) } : null; },
  });
  try {
    const l = s.source.logo;
    return { logo: l ? { light: l.light.fsPath, dark: l.dark.fsPath } : null, asked };
  } finally { s.dispose(); }
}

test("Claude Code's and Codex's sources give their packed logos whether or not the official extensions are installed, and never look for them", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-official-'));
  try {
    for (const [id, files] of [['anthropic.claude-code', ['claude-logo.svg']], ['openai.chatgpt', ['blossom-black.svg', 'blossom-white.svg']]]) {
      fs.mkdirSync(path.join(dir, id, 'resources'), { recursive: true });
      for (const f of files) fs.writeFileSync(path.join(dir, id, 'resources', f), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" fill="#D946EF"/></svg>');
    }
    const installed = { 'anthropic.claude-code': path.join(dir, 'anthropic.claude-code'), 'openai.chatgpt': path.join(dir, 'openai.chatgpt') };
    for (const engine of ['claude', 'codex']) {
      const none = sourceLogo(engine, {});
      const both = sourceLogo(engine, installed);
      assert.deepEqual(none.logo, PACKED[engine], `${engine}: without the official extensions`);
      assert.deepEqual(both.logo, PACKED[engine], `${engine}: with them installed`);
      assert.deepEqual([...none.asked, ...both.asked], [], `${engine}: VS Code is asked for no extension`);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  const SRC = read(ROOT, 'src', 'host', 'engine-source.js');
  assert.doesNotMatch(SRC, /getExtension|anthropic\.claude-code|resources\/claude-logo|blossom/, 'engine-source.js looks for no official extension nor a file in one');
  const INDEX = read(ROOT, 'index.js');
  assert.match(INDEX, /\n {8}logo: \(engine\) => \{\n {10}const files = logoFiles\(context\.extensionPath, engine\);/, 'index.js gives the sources the packed logos');
  assert.doesNotMatch(INDEX, /logoFiles\(context\.extensionPath, context\.globalStorageUri/, 'and keeps no copy of them in its storage');
});

test('the session list, the Conversations view and the history list draw the packed files', () => {
  const { logoUri } = require('../../../src/session-list-view');
  const { iconsFor } = require('../../../src/sourceicons');
  for (const engine of ['claude', 'codex']) {
    const files = logoFiles(ROOT, engine);
    for (const theme of ['light', 'dark']) {
      const uri = logoUri(files[theme]);
      assert.equal(Buffer.from(uri.replace(/^data:image\/svg\+xml;base64,/, ''), 'base64').toString('utf8'), read(PACKED[engine][theme]), `${engine} ${theme}: a row's image in the session list and the history list`);
    }
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-row-icons-'));
  try {
    const claude = iconsFor(logoFiles(ROOT, 'claude'), 'green', dir, null);
    const codex = iconsFor(logoFiles(ROOT, 'codex'), 'red', dir, null);
    assert.ok(read(claude.light).includes(CLAUDE_PATH) && read(claude.dark).includes(CLAUDE_PATH), "Claude Code's rows in the Conversations view");
    assert.ok(read(codex.light).includes(`d="${CODEX_PATH}"`) && /fill="black"/.test(read(codex.light)) && /fill="white"/.test(read(codex.dark)),
      "Codex's, black in a light theme and white in a dark one");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

function pageHtml(engine) {
  const { ChatPanel } = require('../../src/ui/chat-panel');
  const uri = (p) => ({ fsPath: p });
  return ChatPanel.prototype.html.call({ vscode: { Uri: { joinPath: (b, ...q) => uri(path.join(b.fsPath, ...q)) } }, extensionUri: uri(ROOT),
    conversation: { engine, cwd: '' }, parentOf: () => null }, { asWebviewUri: (u) => `x://${u.fsPath}`, cspSource: 'x:' }, uri('/none'), uri('/none'), uri('/none'));
}
const wordmarkOf = (html) => /<div id="welcome"><div class="welcome-words"><div class="wordmark">([\s\S]*?)<\/div><p>/.exec(html)[1];
const markOf = (wordmark) => (/^<svg class="wordmark-mark" aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none">([\s\S]*?)<\/svg><span class="wordmark-name">/.exec(wordmark) || [])[1];
/* An agent's letter icon as the session list draws it beside a conversation with no tab (logo.js tabDrawings, closed),
   inside an <svg> of the 24-unit box, one for each theme where the two differ. */
const letterIcon = (engine) => {
  const closed = tabDrawings(ROOT, engine).closed;
  const one = (svg, cls) => svg.replace(/^<svg\b[^>]*>/, `<svg${cls ? ` class="${cls}"` : ''} width="24" height="24" viewBox="0 0 24 24" fill="none">`);
  return closed.light === closed.dark ? one(closed.light, '') : one(closed.light, 'mark-light') + one(closed.dark, 'mark-dark');
};
const rowMarkOf = (html, agent) => new RegExp(`<svg data-agent="${agent}" class="recent-mark" aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none">([\\s\\S]*?)</svg>(?=<svg data-agent=|</template>)`).exec(html)[1];
/* A packed file's drawing as the page holds it: inside an <svg> of the 24-unit box, on one line (the page's empty view
   is one line of its HTML), without its title. */
const inside = (file) => { const t = read(file); const open = /<svg\b[^>]*>/.exec(t); return t.slice(open.index + open[0].length, t.lastIndexOf('</svg>')).replace(/<title\b[\s\S]*?<\/title>/g, '').replace(/\s*\n\s*/g, ' ').replace(/>\s+</g, '><').trim(); };

test("an empty page's wordmark is the agent's packed logo, and its latest conversations' rows start with the session list's letter icons, on a Codex page with the packed logos", () => {
  const want = {
    claude: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none">${inside(PACKED.claude.light)}</svg>`,
    codex: `<svg class="mark-light" width="24" height="24" viewBox="0 0 24 24" fill="none">${inside(PACKED.codex.light)}</svg>`
      + `<svg class="mark-dark" width="24" height="24" viewBox="0 0 24 24" fill="none">${inside(PACKED.codex.dark)}</svg>`,
    opencode: `<svg class="mark-light" width="24" height="24" viewBox="0 0 240 300" fill="none">${inside(PACKED.opencode.light)}</svg>`
      + `<svg class="mark-dark" width="24" height="24" viewBox="0 0 240 300" fill="none">${inside(PACKED.opencode.dark)}</svg>`,
    antigravity: `<svg width="24" height="24" viewBox="0 0 113 113" fill="none">${inside(PACKED.antigravity.light)}</svg>`,
  };
  assert.ok(want.claude.includes('fill="#D97757"') && !want.claude.includes('<title'), "Claude Code's in Claude's orange, with no title of its own to show on hover");
  assert.ok(want.codex.includes('fill="black"') && want.codex.includes('fill="white"'));
  assert.ok(want.antigravity.includes('fill="#E25FCF"'), "Antigravity's in its magenta, written on its path, which the page keeps");
  const names = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode', antigravity: 'Antigravity' };
  for (const engine of Object.keys(want)) {
    const html = pageHtml(engine);
    assert.ok(!/\n/.test(want[engine]), `${engine}: the mark on one line`);
    assert.match(html, /\n<div id="welcome">[^\n]*<template id="agentMarks">[^\n]*<\/template><\/div>\n/, `${engine}: the empty view on one line`);
    if (engine === 'claude') {
      assert.equal(wordmarkOf(html), `<svg class="wordmark-graphic" role="img" aria-label="Claude Code" width="172" height="24" viewBox="0 0 172 24" fill="none">${inside(path.join(IMAGES, 'claude-code-wordmark.svg'))}</svg>`,
        "claude: Claude Code's official wordmark packed with Agent Tower");
    } else assert.equal(markOf(wordmarkOf(html)), want[engine], `${engine}: the wordmark's mark`);
    for (const [other, name] of Object.entries(names)) {
      assert.equal(rowMarkOf(html, name), engine === 'codex' ? want[other] : letterIcon(other), `${engine} page: the mark of a row of ${name}'s`);
    }
  }
  assert.equal(markOf(wordmarkOf(pageHtml('nobody'))), want.opencode, "an unknown agent gets OpenCode's, as its name");
  const PANEL = read(ROOT, 'src', 'ui', 'chat-panel.js');
  assert.doesNotMatch(PANEL, /M8 3\.5 C5\.8 3\.5|rect x="2" y="3\.5"/, 'no drawing of Agent Tower\'s own for Claude Code or Codex');
  const CSS = chatText.style();
  assert.match(CSS, /\nbody\.vscode-dark \.mark-light, body\.vscode-high-contrast:not\(\.vscode-high-contrast-light\) \.mark-light,\nbody:not\(\.vscode-dark\):not\(\.vscode-high-contrast\) \.mark-dark, body\.vscode-high-contrast-light \.mark-dark \{\n {2}display: none;\n\}/,
    'a logo with a file for each theme shows the one of the theme');
});

test("the editor title bar's Codex buttons draw Codex's packed logo in a single colour for each theme, the new tab's with a plus", () => {
  const pkg = JSON.parse(read(REPO, 'package.json'));
  const cmd = (id) => pkg.contributes.commands.find((c) => c.command === id);
  assert.deepEqual(cmd('agentTower.chat.tabBarOpenCodexSidebar').icon, { light: 'chat/images/editor-title-codex-light.svg', dark: 'chat/images/editor-title-codex-dark.svg' });
  assert.deepEqual(cmd('agentTower.chat.newCodexConversation').icon, { light: 'chat/images/editor-title-codex-new-light.svg', dark: 'chat/images/editor-title-codex-new-dark.svg' },
    'New Codex Conversation in a Tab has the logo with a plus, beside the Codex extension\'s own button with the plain logo');
  for (const [theme, colour] of [['light', '#424242'], ['dark', '#c5c5c5']]) {
    assert.equal(read(IMAGES, `editor-title-codex-${theme}.svg`),
      `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="${CODEX_PATH}" fill="${colour}"/></svg>\n`, theme);
    /* The same logo, with a round hole at its lower right corner and a plus inside the hole, in the logo's colour. */
    const svg = read(IMAGES, `editor-title-codex-new-${theme}.svg`);
    const hole = /<mask id="cut"[^>]*><rect width="24" height="24" fill="#fff"\/><circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)" fill="#000"\/><\/mask>/.exec(svg);
    const logo = /<path mask="url\(#cut\)" d="([^"]+)" fill="([^"]+)"\/>/.exec(svg);
    const plus = /<path d="M([\d.]+) ([\d.]+)v([\d.]+)M([\d.]+) ([\d.]+)h([\d.]+)" stroke="([^"]+)" stroke-width="([\d.]+)" stroke-linecap="round"\/>/.exec(svg);
    assert.ok(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="16" height="16" viewBox="0 0 24 24" fill="none">/.test(svg) && hole && logo && plus, `${theme}: ${svg.slice(0, 200)}`);
    assert.deepEqual([logo[1] === CODEX_PATH, logo[2], plus[7]], [true, colour, colour], `${theme}: the packed logo and the plus in the theme's colour`);
    const [cx, cy, r] = hole.slice(1, 4).map(Number);
    const [vx, vy, vl, hx, hy, hl, , width] = plus.slice(1).map(Number);
    /* The plus is centred on the hole, a pixel of the 16 (1.5 of the 24) inside it at each end, and inside the icon. */
    const reach = vl / 2 + width / 2;
    assert.deepEqual([vx, vy + vl / 2, hx + hl / 2, hy, vl, hl], [cx, cy, cx, cy, hl, vl], `${theme}: the plus is centred on the hole`);
    assert.ok(r - reach >= 1.5 && cx + reach <= 24 && cy + reach <= 24 && width === 1.5, `${theme}: the plus is whole inside the hole and the icon, as thick as Agent Tower's outline icons`);
  }
});

/* The figure of images/icon.svg, the Marketplace icon: the outline under its mask, as the session list's icon in the
   activity bar (images/sessions.svg) draws it, with the same path, stroke width, joins and ends, only scaled. */
const FIGURE = /<mask\b[^>]*>[\s\S]*?<path d="([^"]+)"/.exec(read(REPO, 'images', 'icon.svg'))[1];

test('Agent Tower: Open draws the figure of Agent Tower\'s Marketplace icon only scaled, in a single colour for each theme, not the views\' icon', () => {
  const pkg = JSON.parse(read(REPO, 'package.json'));
  const cmd = pkg.contributes.commands.find((c) => c.command === 'agentTower.chat.openLastConversation');
  assert.deepEqual(cmd.icon, { light: 'chat/images/open-light.svg', dark: 'chat/images/open-dark.svg' });
  const views = read(REPO, 'images', 'sessions.svg');
  assert.ok(views.includes(`<path d="${FIGURE}"/>`), 'images/sessions.svg draws the figure');
  for (const [theme, colour] of [['light', '#424242'], ['dark', '#c5c5c5']]) {
    assert.equal(read(IMAGES, `open-${theme}.svg`), views.replace('width="24" height="24"', 'width="16" height="16"').replace('stroke="#C5C5C5"', `stroke="${colour}"`), theme);
  }
  assert.ok(!pkg.contributes.viewsContainers.activitybar.some((c) => c.icon === cmd.icon.light || c.icon === cmd.icon.dark), 'no view uses the button\'s files');
});

test('Open the Chat Sidebar draws the icon of Agent Tower\'s views, in a single colour for each theme', () => {
  const pkg = JSON.parse(read(REPO, 'package.json'));
  const cmd = (id) => pkg.contributes.commands.find((c) => c.command === id);
  assert.deepEqual(cmd('agentTower.chat.openSidebar').icon, { light: 'chat/images/editor-title-light.svg', dark: 'chat/images/editor-title-dark.svg' });
  const own = read(REPO, 'images', 'sidebar.svg');
  assert.ok(pkg.contributes.viewsContainers.activitybar.some((c) => c.icon === 'images/sidebar.svg'), 'images/sidebar.svg is the views\' icon');
  const drawing = /<svg\b[^>]*>([\s\S]*)<\/svg>/.exec(own)[1];
  for (const [theme, colour] of [['light', '#424242'], ['dark', '#c5c5c5']]) {
    assert.equal(read(IMAGES, `editor-title-${theme}.svg`),
      `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${colour}" stroke-width="1.6">${drawing}</svg>\n`, theme);
  }
});

test("no drawing of Agent Tower's own for an agent is left among the chat pages' images, and each image there is used", () => {
  for (const gone of ['marks', 'icon.svg', 'icon.png']) assert.ok(!fs.existsSync(path.join(IMAGES, gone)), `chat/images/${gone}`);
  const files = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else files.push(p); } };
  walk(IMAGES);
  const code = [read(REPO, 'package.json'), read(ROOT, 'index.js')];
  const scan = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) scan(p); else if (e.name.endsWith('.js')) code.push(read(p)); } };
  scan(path.join(ROOT, 'src'));
  const all = code.join('\n');
  for (const f of files) assert.ok(all.includes(path.basename(f)), `${path.relative(ROOT, f)} is named by package.json or the chat pages' code`);
  const NOTICES = read(REPO, 'ThirdPartyNotices.txt');
  assert.doesNotMatch(NOTICES, /chat\/images\/(icon|editor-title-(?:light|dark)\.svg|marks)|packages\/identity/, 'the notices name no image that is gone or is Agent Tower\'s own');
  /* The editor title icons drawn from Codex's packed logo are under its notice. */
  for (const f of ['editor-title-codex-light.svg', 'editor-title-codex-dark.svg', 'editor-title-codex-new-light.svg', 'editor-title-codex-new-dark.svg']) {
    assert.ok(NOTICES.includes(`chat/images/${f}`), `the notices name chat/images/${f}, drawn from Codex's logo`);
  }
});
