// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The package's chat page: build/pack.sh's package, staged as shared/build/pack-vsix.js stages it, holds the bundle
 * build/pack-stage.js makes of the page's files (chat/bundle/page.css and page.js) with every file
 * chat/src/ui/page-files.js lists in it, in that order; and a page made from the package loads those two files and none
 * of the files they hold. The Sketch editor's files are made the same way into chat/bundle/sketch.css and sketch.js,
 * which the page names on its script's tag for media/sketch.js to load, with the library they use.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ ok, bad, eq, tmp, root }) => {
  const pack = require(path.join(root, 'shared', 'build', 'pack-vsix.js'));
  const bundle = require(path.join(root, 'build', 'pack-stage.js'));
  const pageFiles = require(path.join(root, 'chat', 'src', 'ui', 'page-files.js'));
  const stage = tmp('page-bundle');
  try { pack.stage(root, stage, pack.listedIn(root)); } catch (e) { bad(`the package could not be staged: ${e.message}`); return; }
  const ext = path.join(stage, 'extension');
  const inPackage = (rel) => fs.existsSync(path.join(ext, ...rel.split('/')));
  const dir = path.join(ext, 'chat', ...pageFiles.FOLDERS.bundle);
  const script = path.join(dir, pageFiles.BUNDLE.script);
  const style = path.join(dir, pageFiles.BUNDLE.style);
  if (!fs.existsSync(script) || !fs.existsSync(style)) { bad('the package has no chat/bundle/page.js and page.css'); return; }
  ok('the package holds the chat page\'s bundle, chat/bundle/page.css and chat/bundle/page.js');

  const scriptText = fs.readFileSync(script, 'utf8');
  const styleText = fs.readFileSync(style, 'utf8');
  const all = (entries) => entries.map((e) => pageFiles.inExtension(e[0], e[1]));
  eq([bundle.listed(scriptText), bundle.listed(styleText)], [all(pageFiles.SCRIPTS), all(pageFiles.STYLES)],
    'with every script and style sheet page-files.js lists, libraries too, in its order');
  eq([...all(pageFiles.SCRIPTS), ...all(pageFiles.STYLES)].filter((rel) => !inPackage(rel)), [],
    'and each of those files is in the package too, for the pages that load one of them on its own');
  const made = bundle.make(ext);
  eq([made.script === scriptText, made.style === styleText], [true, true], 'the bundle is what the package\'s own files make');
  const sketchScript = path.join(dir, pageFiles.SKETCH.bundle.script);
  const sketchStyle = path.join(dir, pageFiles.SKETCH.bundle.style);
  const sketchText = fs.existsSync(sketchScript) ? fs.readFileSync(sketchScript, 'utf8') : '';
  const sketchStyles = fs.existsSync(sketchStyle) ? fs.readFileSync(sketchStyle, 'utf8') : '';
  eq([bundle.listed(sketchText), bundle.listed(sketchStyles), made.sketch.script === sketchText, made.sketch.style === sketchStyles],
    [all(pageFiles.SKETCH.scripts), all(pageFiles.SKETCH.styles), true, true],
    'the Sketch editor\'s own files are made into chat/bundle/sketch.js and sketch.css, in the order page-files.js lists them');
  eq([pageFiles.inExtension(...pageFiles.SKETCH.library), 'node_modules/polygon-clipping/package.json'].filter((rel) => !inPackage(rel)), [],
    'and the library it erases with is in the package, with its package.json');
  const fonts = [...styleText.matchAll(/url\(\s*(['"]?)([^'")\s]+)\1\s*\)/g)].map((m) => m[2]).filter((u) => !/^(?:[a-z][\w+.-]*:|#)/i.test(u))
    .map((u) => path.posix.join('chat', ...pageFiles.FOLDERS.bundle, u.replace(/[?#].*$/, '')));
  eq([fonts.length > 0, fonts.filter((rel) => !inPackage(rel))], [true, []], 'each address in its style sheet, the icon font\'s, is a file of the package');

  const { ChatPanel } = require(path.join(root, 'chat', 'src', 'ui', 'chat-panel.js'));
  const { createFakeVscode, createFakePanel, Uri } = require(path.join(root, 'chat', 'test', 'ui', 'fake-vscode.js'));
  const panel = createFakePanel();
  const conversation = { id: 'ses_package', engine: 'claude', on() { return () => {}; }, send() {}, abort() {}, setModel: async () => {}, setOption: async () => {} };
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(path.join(ext, 'chat')), conversation, listModels: async () => [], respond() {} });
  try {
    const html = panel.webview.html;
    const base = `https://fake.webview${ext.split(path.sep).join('/')}/`;
    const files = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">|<script src="([^"]+)"[^>]*><\/script>/g)].map((m) => (m[1] || m[2]).replace(base, ''));
    eq(files, ['chat/bundle/page.css', 'chat/bundle/page.js'], 'a page of the package loads the bundle\'s two files');
    const single = [...all(pageFiles.SCRIPTS), ...all(pageFiles.STYLES)].filter((rel) => html.includes(rel));
    eq(single, [], 'and none of the files they hold');
    const extPath = `${ext.split(path.sep).join('/')}/`;
    eq(panel.webview.options.localResourceRoots.map((u) => u.path.replace(extPath, '')),
      ['chat/bundle', 'node_modules/@vscode/codicons/dist', 'node_modules/@mermaid-js/tiny/dist', 'chat/images', 'node_modules/polygon-clipping/dist'],
      'its webview loads only from the folders of the bundle, the icon font, mermaid, the pictures the page shows by address and the Sketch editor\'s library');
    eq(/<script src="[^"]*\/chat\/bundle\/page\.js"[^>]* data-sketch="[^"]*\/chat\/bundle\/sketch\.css [^"]*\/node_modules\/polygon-clipping\/dist\/polygon-clipping\.umd\.min\.js [^"]*\/chat\/bundle\/sketch\.js"/.test(html), true,
      'and its script\'s tag names the Sketch editor\'s bundle and library, in the order sketch.js loads them');
  } finally { chat.dispose(); }
  /* The release is packed by vsce from the checkout (.github/workflows/release.yml), which makes the bundle there first. */
  const release = fs.readFileSync(path.join(root, '.github', 'workflows', 'release.yml'), 'utf8');
  const madeAt = release.indexOf("require('./build/pack-stage.js').stage("), packedAt = release.indexOf('"$VSCE" package');
  eq([madeAt >= 0, packedAt >= 0, madeAt < packedAt], [true, true, true], 'the release makes the bundle in its checkout before vsce packs it');
};
