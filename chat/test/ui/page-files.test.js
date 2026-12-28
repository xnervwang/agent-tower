// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The files a chat page loads (src/ui/page-files.js): run from the repository the page loads each one, in the list's
 * order; in the package it loads the two files build/pack-stage.js makes of them, which hold them in the same order and
 * run each script as it ran on its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const pageFiles = require('../../src/ui/page-files');
const bundle = require('../../../build/pack-stage.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const CHAT = path.join(__dirname, '..', '..');
const EXT = path.join(CHAT, '..');
const slash = (p) => p.split(path.sep).join('/');

/* The page of a new conversation of `engine` whose chat folder is `chatDir`: its HTML, the files its tags name (paths
   under `ext`), its inline scripts and its webview's folders. */
function pageOf(chatDir, ext, engine = 'opencode') {
  const panel = createFakePanel();
  const conversation = { id: 'ses_files', engine, on() { return () => {}; }, send() {}, abort() {}, setModel: async () => {}, setOption: async () => {} };
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(chatDir), conversation, listModels: async () => [], respond() {} });
  try {
    const { html, options } = panel.webview;
    const base = `https://fake.webview${slash(ext)}/`;
    const named = (u) => (u.startsWith(base) ? u.slice(base.length) : u);
    const files = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">|<script src="([^"]+)"[^>]*><\/script>/g)].map((m) => named(m[1] || m[2]));
    const inline = html.match(/<script(?! src=)[^>]*>/g) || [];
    return { html, files, inline, roots: options.localResourceRoots.map((u) => u.path) };
  } finally { chat.dispose(); }
}

/* The list's files the page loads here, by their paths in the extension: a library's only when it is installed. */
const listed = (entries, ext) => entries.map((e) => pageFiles.inExtension(e[0], e[1]))
  .filter((rel, i) => pageFiles.OWN.has(entries[i][0]) || fs.existsSync(path.join(ext, ...rel.split('/'))));

/* A package's chat folder in a fresh folder: the bundle made from this repository's files, and mermaid's build. */
function packaged() {
  const ext = fs.mkdtempSync(path.join(os.tmpdir(), 'page-files-'));
  const made = bundle.make(EXT);
  const dir = path.join(ext, 'chat', ...pageFiles.FOLDERS.bundle);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, pageFiles.BUNDLE.style), made.style);
  fs.writeFileSync(path.join(dir, pageFiles.BUNDLE.script), made.script);
  const mm = path.join(ext, 'chat', ...pageFiles.FOLDERS.mermaid);
  fs.mkdirSync(mm, { recursive: true });
  fs.writeFileSync(path.join(mm, 'mermaid.tiny.js'), '');
  return { ext, chat: path.join(ext, 'chat'), made };
}

/* Runs a bundle's script text in a context of its own, `reported` getting what it reports. */
function runBundle(text) {
  const reported = [];
  const ctx = vm.createContext({ reportError: (e) => reported.push(e && e.message) });
  vm.runInContext(text, ctx);
  return { ctx, reported, get: (expr) => vm.runInContext(expr, ctx) };
}

test('run from the repository, the page loads each file of the list once, in its order, and no other', () => {
  for (const engine of ['opencode', 'claude', 'codex']) {
    const page = pageOf(CHAT, EXT, engine);
    assert.deepEqual(page.files, [...listed(pageFiles.STYLES, EXT), ...listed(pageFiles.SCRIPTS, EXT)], `${engine}: the style sheets, then the scripts`);
    assert.deepEqual(page.roots, pageFiles.roots(false).map((k) => path.posix.join(slash(CHAT), ...pageFiles.FOLDERS[k])), `${engine}: and the folders they are in`);
  }
  const names = [...pageFiles.STYLES, ...pageFiles.SCRIPTS].map((e) => pageFiles.inExtension(e[0], e[1]));
  assert.equal(new Set(names).size, names.length, 'no file twice');
  assert.deepEqual([...pageFiles.STYLES, ...pageFiles.SCRIPTS].filter((e) => !(e[0] in pageFiles.FOLDERS) || ['bundle', 'mermaid'].includes(e[0])), [],
    'each in a folder of the page\'s own or a library\'s');
  assert.deepEqual(names.filter((rel, i) => pageFiles.OWN.has([...pageFiles.STYLES, ...pageFiles.SCRIPTS][i][0]) && !fs.existsSync(path.join(EXT, ...rel.split('/')))), [],
    'and each of the page\'s own files is there');
  const attrs = pageFiles.SCRIPTS.filter((e) => e[2]).map((e) => e[2]);
  assert.deepEqual(attrs, ['library', 'sketch'], 'two attributes, each read by one file: mermaid\'s address and the Sketch editor\'s files');
  assert.equal(pageFiles.bundled(CHAT), false, 'the repository has no bundle of them');
});

test('the bundle holds the scripts and the style sheets in the order the page loads them from the repository', () => {
  const made = bundle.make(EXT);
  const page = pageOf(CHAT, EXT);
  assert.deepEqual(bundle.listed(made.script), page.files.filter((f) => f.endsWith('.js')), 'the scripts');
  assert.deepEqual(bundle.listed(made.style), page.files.filter((f) => f.endsWith('.css')), 'the style sheets');
  assert.deepEqual([bundle.listed(made.script), bundle.listed(made.style)], [made.scripts, made.styles]);
  const parts = made.script.split(/^\/\*! page file: \S+ \*\/\n/m).slice(1);
  const own = (rel) => fs.readFileSync(path.join(EXT, ...rel.split('/')), 'utf8');
  for (const [i, rel] of made.scripts.entries()) {
    const text = own(rel).replace(/^\/\/# sourceMappingURL=.*$/gm, '');
    assert.ok(parts[i].includes(text), `${rel} is in it whole`);
    assert.equal(parts[i].startsWith('try { (function () {\n'), bundle.strictAtTop(text), `${rel} runs in a function of its own exactly when it starts with 'use strict'`);
  }
  assert.doesNotMatch(made.script, /sourceMappingURL/, 'no library\'s source map address, which would stand for the whole bundle');
  assert.doesNotThrow(() => new vm.Script(made.script), 'it compiles as one script');
});

test('in the package the page loads only the bundle\'s two files, and its webview loads only from their folder and the folders of the icons, mermaid, the pictures the page shows and the Sketch editor\'s library', () => {
  const pkg = packaged();
  for (const engine of ['opencode', 'claude', 'codex']) {
    const page = pageOf(pkg.chat, pkg.ext, engine);
    assert.deepEqual(page.files, ['chat/bundle/page.css', 'chat/bundle/page.js'], `${engine}: one style sheet and one script`);
    assert.match(page.html, /<script src="[^"]*\/chat\/bundle\/page\.js" data-library="https:\/\/fake\.webview[^"]*\/node_modules\/@mermaid-js\/tiny\/dist\/mermaid\.tiny\.js" data-sketch="[^"]+"><\/script>/,
      'the script\'s tag names where mermaid-view.js loads mermaid from, as that file\'s own tag does');
    assert.match(page.html, /data-sketch="https:\/\/fake\.webview[^" ]*\/chat\/bundle\/sketch\.css https:\/\/fake\.webview[^" ]*\/chat\/bundle\/sketch\.js"/,
      'and where sketch.js loads the Sketch editor from: the bundle\'s two files of it, the library left out where it is not installed');
    assert.doesNotMatch(page.html, /\/chat\/media\/|\/src\/page\/|markdown-it|highlight\.min|codicon\.css/, 'and no file of its own');
    assert.equal(page.inline.length, 1, 'the one inline script, which watches for files that do not arrive');
    assert.match(page.html, /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https:\/\/fake\.webview data:; style-src https:\/\/fake\.webview 'unsafe-inline'; font-src https:\/\/fake\.webview; script-src https:\/\/fake\.webview 'nonce-[^']+';">/,
      'the policy as before');
    assert.deepEqual(page.roots, [path.posix.join(slash(pkg.chat), 'bundle'), path.posix.join(slash(pkg.ext), 'node_modules/@vscode/codicons/dist'),
      path.posix.join(slash(pkg.ext), 'node_modules/@mermaid-js/tiny/dist'), path.posix.join(slash(pkg.chat), 'images'),
      path.posix.join(slash(pkg.ext), 'node_modules/polygon-clipping/dist')], `${engine}: the folders`);
  }
  assert.equal(pageFiles.bundled(pkg.chat), true);
});

test('a page built again in the package still asks for the bundle, also once its files cannot be read', () => {
  const pkg = packaged();
  assert.equal(pageFiles.bundled(pkg.chat), true);
  const away = path.join(pkg.chat, 'bundle', 'page.js');
  fs.renameSync(away, `${away}.away`);
  try {
    assert.equal(pageFiles.bundled(pkg.chat), true, 'once found it stays, as the webview\'s folders were set for it');
    assert.deepEqual(pageOf(pkg.chat, pkg.ext).files, ['chat/bundle/page.css', 'chat/bundle/page.js']);
  } finally { fs.renameSync(`${away}.away`, away); }
});

test('in the bundle each script keeps its own mode, and one that throws as it starts stops none after it', () => {
  const strict = "// head\n/* note */\n'use strict';\n(function (root) { root.strictThis = (function () { return this; })(); })(this);\n";
  const throws = "'use strict';\n(function (root) { root.before = 1; throw new Error('broke as it started'); })(this);\n";
  const sloppy = "var sloppyVar = (function () { return this === globalThis; })();\nfunction sloppyFn() { return 7; }\nlet sloppyLet = 3;\n";
  const later = "'use strict';\n(function (root) { root.after = [sloppyVar, sloppyFn(), sloppyLet, typeof root.strictThis]; })(this);\n";
  const text = ";\n" + [['a.js', strict], ['b.js', throws], ['c.js', sloppy], ['d.js', later]].map(([n, t]) => bundle.scriptPart(n, t)).join('');
  const run = runBundle(text);
  assert.equal(run.get('strictThis'), undefined, 'a strict script\'s function called plainly has no this');
  assert.equal(run.get('before'), 1);
  assert.deepEqual(run.reported, ['broke as it started'], 'the throw is reported, as a script\'s');
  assert.deepEqual(JSON.parse(JSON.stringify(run.get('after'))), [true, 7, 3, 'undefined'],
    'the scripts after it run; a script without the directive is not strict, and its declarations are the page\'s');
  assert.deepEqual(bundle.listed(text), ['a.js', 'b.js', 'c.js', 'd.js']);
});

test('a strict script that declares at its top stops the build, naming it, and so does a bundle that would not compile', () => {
  for (const top of ["const A = 1;", "let a;", "class K {}", "var v = 1;", "function f() {}"]) {
    assert.throws(() => bundle.scriptPart('media/x.js', `'use strict';\n${top}\n(function () {})();`), /media\/x\.js starts with 'use strict' and declares [AavKf] at its top/, top);
  }
  assert.doesNotThrow(() => bundle.scriptPart('media/y.js', "'use strict';\n(function (root) { root.Y = 1; const inner = 2; })(this);"), 'what its own function declares is its own');
  assert.equal(bundle.strictAtTop('"use strict"; x'), true);
  assert.equal(bundle.strictAtTop('/*a*/ // b\n  \'use strict\';'), true);
  assert.equal(bundle.strictAtTop('var a; "use strict";'), false);
  assert.equal(bundle.strictAtTop('(function () { "use strict"; })();'), false);
});

test('the style sheets go in one after another, an address in one made relative to the bundle\'s folder', () => {
  const css = bundle.stylePart('node_modules/@vscode/codicons/dist/codicon.css', '@font-face { src: url("./codicon.ttf?abc") format("truetype"); }\n.a { background: url(data:image/png;base64,xx); }\n.b { background: url(#f); }',
    'chat/bundle');
  assert.match(css, /url\("\.\.\/\.\.\/node_modules\/@vscode\/codicons\/dist\/codicon\.ttf\?abc"\)/);
  assert.match(css, /url\(data:image\/png;base64,xx\)/, 'a data: address as it was');
  assert.match(css, /url\(#f\)/);
  assert.match(bundle.stylePart('chat/media/x.css', '.x { background: url(img/a.svg); }', 'chat/bundle'), /url\(\.\.\/media\/img\/a\.svg\)/);
  for (const [text, why] of [['@import "a.css";', /@import/], ['@charset "utf-8";', /@charset/], ['.a { color: red;', /a \{ without its \}/], ['/* open', /comment left open/],
    ['.a { content: "x; }', /string left open/], ['.a { } }', /a \} with no \{/]]) {
    assert.throws(() => bundle.stylePart('chat/media/z.css', text, 'chat/bundle'), why, text);
  }
  assert.equal(bundle.styleProblem('.a { content: "}"; } /* { */ .b { }'), '', 'braces in strings and comments do not count');
  const made = bundle.make(EXT);
  const fonts = [...made.style.matchAll(/url\("([^"?]+)\?[^"]*"\)/g)].map((m) => path.posix.join('chat/bundle', m[1]));
  if (fs.existsSync(path.join(EXT, 'node_modules', '@vscode', 'codicons', 'dist', 'codicon.css'))) {
    assert.deepEqual(fonts, ['node_modules/@vscode/codicons/dist/codicon.ttf'], 'the icon font, where the package has it');
  }
});

test('a place in the bundle\'s script, as a page\'s error names it, is named in the file it came from', () => {
  const made = bundle.make(EXT);
  const lines = made.script.split('\n');
  for (const [rel, words] of [['chat/media/chat.js', '  function tellBroke(item, err) {'], ['chat/media/kit.js', 'var agentTowerKit = (function () {'], ['src/page/session-row.js', '(function (root, factory) {']]) {
    const own = fs.readFileSync(path.join(EXT, ...rel.split('/')), 'utf8').split('\n').indexOf(words) + 1;
    const at = lines.indexOf(words, lines.indexOf(`/*! page file: ${rel} */`)) + 1;
    assert.ok(own > 0 && at > 0, rel);
    assert.equal(pageFiles.placeIn(made.script, `page.js:${at}:7`), `${rel.split('/').pop()}:${own}:7`, `${rel}, run in a function of its own or not`);
  }
  assert.equal(pageFiles.placeIn(made.script, 'chat.js:12:3'), 'chat.js:12:3', 'a place in another file as it is');
  assert.equal(pageFiles.placeIn(made.script, 'page.js:1:1'), 'page.js:1:1', 'and one before the first file');

  const pkg = packaged();
  const lines2 = pkg.made.script.split('\n');
  const at = lines2.indexOf('  function tellBroke(item, err) {') + 1;
  const own = fs.readFileSync(path.join(CHAT, 'media', 'chat.js'), 'utf8').split('\n').indexOf('  function tellBroke(item, err) {') + 1;
  const panel = createFakePanel();
  const logged = [];
  const conversation = { id: 'ses_place', on() { return () => {}; }, send() {}, abort() {}, setModel: async () => {}, setOption: async () => {} };
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(pkg.chat), conversation, listModels: async () => [], respond() {}, log: (l) => logged.push(l) });
  try {
    panel.fromPage({ type: 'partBroke', kind: 'text', what: 'TypeError: x', at: `page.js:${at}:22` });
    assert.deepEqual(logged.filter((l) => /could not draw/.test(l)), [`the chat page of ses_place could not draw a text row: TypeError: x (chat.js:${own}:22)`],
      'the panel of the package writes the place in chat.js to the log');
  } finally { chat.dispose(); }
});
