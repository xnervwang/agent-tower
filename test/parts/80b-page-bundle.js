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
 *
 * The package's bundle is the extension's own files made smaller and the libraries' files as they are: a script with no
 * comment left but the legal kind, opened with /*!, which the file marks are, smaller than the files joined, still compiling
 * and running each file as it ran; a style sheet with no comment and no white space it does not need, each declaration
 * as in the files joined; and a source map beside each script, by which a place in it is named in its file.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

/* The comments in a script's text: a scan of its strings, templates, regular expressions and comments, which tells a
   regular expression from a division by the token before it. */
function jsComments(text) {
  const out = [];
  const WORDS = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
  const stack = [];
  let i = 0, prev = '', inTemplate = false;
  const regexMayStart = () => (prev === '' ? true : prev.startsWith('w:') ? WORDS.has(prev.slice(2)) : !['n', 's', 'r', 't', ')', ']', '++', '--'].includes(prev));
  while (i < text.length) {
    const c = text[i];
    if (inTemplate) {
      if (c === '\\') i += 2;
      else if (c === '`') { inTemplate = false; prev = 't'; i += 1; }
      else if (c === '$' && text[i + 1] === '{') { stack.push('t'); inTemplate = false; prev = '{'; i += 2; }
      else i += 1;
      continue;
    }
    if (/\s/.test(c)) { i += 1; continue; }
    if (c === '/' && (text[i + 1] === '/' || text[i + 1] === '*')) {
      const end = text[i + 1] === '/' ? (text.indexOf('\n', i) + 1 || text.length + 1) - 1 : (text.indexOf('*/', i + 2) + 1 || text.length - 1) + 1;
      out.push(text.slice(i, end));
      i = end;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== c) j += text[j] === '\\' ? 2 : 1;
      i = j + 1; prev = 's';
    } else if (c === '`') { inTemplate = true; i += 1; }
    else if (c === '{') { stack.push('b'); prev = '{'; i += 1; }
    else if (c === '}') { i += 1; if (stack.pop() === 't') inTemplate = true; else prev = '}'; }
    else if (c === '/' && regexMayStart()) {
      let j = i + 1, cls = false;
      while (j < text.length && text[j] !== '\n' && (cls || text[j] !== '/')) {
        if (text[j] === '\\') j += 1; else if (text[j] === '[') cls = true; else if (text[j] === ']') cls = false;
        j += 1;
      }
      i = j + 1;
      while (/[a-z]/.test(text[i] || '')) i += 1;
      prev = 'r';
    } else if (/[\w$\u0080-\uffff]/.test(c)) {
      const m = /^[\w$\u0080-\uffff]+/.exec(text.slice(i, i + 200));
      prev = /^\d/.test(m[0]) ? 'n' : `w:${m[0]}`;
      i += m[0].length;
    } else if ((c === '+' || c === '-') && text[i + 1] === c) { prev = c + c; i += 2; }
    else if (c === '.' && /\d/.test(text[i + 1] || '')) { const m = /^\.\d[\w.]*/.exec(text.slice(i, i + 50)); prev = 'n'; i += m[0].length; }
    else { prev = c; i += 1; }
  }
  return out;
}

/* The comments in a style sheet's text. */
function cssComments(text) {
  const out = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '*') { const end = text.indexOf('*/', i + 2); out.push(text.slice(i, end < 0 ? text.length : end + 2)); i = end < 0 ? text.length : end + 1; }
    else if (c === '"' || c === "'") { let j = i + 1; while (j < text.length && text[j] !== c) j += text[j] === '\\' ? 2 : 1; i = j; }
    else if (/^url\(\s*[^\s'")]/i.test(text.slice(i, i + 6))) i = text.indexOf(')', i);
  }
  return out;
}

/* A bundle's text cut at its file marks: [[path, the text after the mark up to the next one]], the last file's up to
   the line naming the script's source map. */
const partsOf = (text) => {
  const marks = [...String(text).matchAll(/^\/\*!? page file: (\S+) \*\/\n/gm)];
  const end = /^\/\/# sourceMappingURL=\S+\n?$/m.exec(text);
  return marks.map((m, i) => [m[1], text.slice(m.index + m[0].length, i + 1 < marks.length ? marks[i + 1].index : end ? end.index : text.length)]);
};

/* Where the `n`th match of `re` in `text` is, from `from` on: { line, column }, both counted from 1. */
const placeOf = (text, re, from = 0) => {
  const r = new RegExp(re.source, 'g');
  r.lastIndex = from;
  const m = r.exec(text);
  if (!m) return null;
  const before = text.slice(0, m.index).split('\n');
  return { line: before.length, column: before[before.length - 1].length + 1, index: m.index };
};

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
  const sketchScript = path.join(dir, pageFiles.SKETCH.bundle.script);
  const sketchStyle = path.join(dir, pageFiles.SKETCH.bundle.style);
  const sketchText = fs.existsSync(sketchScript) ? fs.readFileSync(sketchScript, 'utf8') : '';
  const sketchStyles = fs.existsSync(sketchStyle) ? fs.readFileSync(sketchStyle, 'utf8') : '';
  const mapOf = (file) => (fs.existsSync(`${file}.map`) ? fs.readFileSync(`${file}.map`, 'utf8') : '');
  const packed = typeof bundle.packed === 'function' ? bundle.packed(ext) : null;
  if (!packed) bad('build/pack-stage.js has no packed(ext), which makes the bundle the package holds of its files');
  else {
    eq([packed.script === scriptText, packed.style === styleText, packed.map === mapOf(script), packed.sketch.script === sketchText,
      packed.sketch.style === sketchStyles, packed.sketch.map === mapOf(sketchScript)], [true, true, true, true, true, true],
    'the bundle is what the package\'s own files make');
  }
  eq([bundle.listed(sketchText), bundle.listed(sketchStyles), bundle.listed(made.sketch.script), bundle.listed(made.sketch.style)],
    [all(pageFiles.SKETCH.scripts), all(pageFiles.SKETCH.styles), all(pageFiles.SKETCH.scripts), all(pageFiles.SKETCH.styles)],
    'the Sketch editor\'s own files are made into chat/bundle/sketch.js and sketch.css, in the order page-files.js lists them');

  /* The extension's own files made smaller; a library's file, already made small by its makers, as it is. */
  const own = (rel) => !rel.startsWith('node_modules/');
  const fileText = (rel) => fs.readFileSync(path.join(ext, ...rel.split('/')), 'utf8').replace(/^\uFEFF/, '');
  for (const [name, text, joined, css] of [['page.js', scriptText, made.script, false], ['sketch.js', sketchText, made.sketch.script, false],
    ['page.css', styleText, made.style, true], ['sketch.css', sketchStyles, made.sketch.style, true]]) {
    const parts = partsOf(text);
    const joinedParts = new Map(partsOf(joined));
    const comments = (t) => (css ? cssComments(t) : jsComments(t));
    const commented = parts.filter(([rel, t]) => own(rel) && comments(t).some((c) => !c.startsWith('/*!'))).map(([rel]) => rel);
    const changed = parts.filter(([rel, t]) => !own(rel) && t !== joinedParts.get(rel)).map(([rel]) => rel);
    const first = text.search(/^\/\*!? page file: /m);
    const before = comments(text.slice(0, first < 0 ? text.length : first)).filter((c) => !c.startsWith('/*!'));
    eq([commented, changed, before, Buffer.byteLength(text) < Buffer.byteLength(joined)], [[], [], [], true],
      `${name} keeps no comment of the extension's own files but legal /*! ... */ ones, a library's file as it is, and is smaller than the files joined`);
  }
  for (const [name, text] of [['page.js', scriptText], ['sketch.js', sketchText]]) {
    let error = '';
    try { new vm.Script(text, { filename: name }); } catch (e) { error = e.message; }
    eq(error, '', `the package's ${name} compiles`);
  }

  /* Each declaration of the style sheets is as in the files joined: both read by a CSS parser and compared rule by rule,
     declaration by declaration. A rule the parser prints on one line, as it does @property, is cut into its
     declarations here, each its name and its value. */
  let esbuild = null;
  try { esbuild = require(path.join(root, 'node_modules', 'esbuild')); } catch (_) { esbuild = null; }
  if (!esbuild) bad('esbuild is not installed (npm ci), which the package\'s bundle is made with');
  else {
    const declarations = (css) => {
      const printed = esbuild.transformSync(css, { loader: 'css', legalComments: 'none', logLevel: 'silent' }).code;
      const within = [];
      const out = [];
      for (const raw of printed.split('\n')) {
        const l = raw.trim();
        if (!l) continue;
        const whole = /^([^{]*)\{(.*)\}$/.exec(l);
        if (l.endsWith('{')) within.push(l.slice(0, -1).trim());
        else if (l === '}') within.pop();
        else if (whole) {
          for (const d of whole[2].split(';').map((x) => x.trim()).filter(Boolean)) {
            const colon = d.indexOf(':');
            out.push(`${[...within, whole[1].trim()].join(' > ')} { ${colon < 0 ? d : `${d.slice(0, colon).trim()}: ${d.slice(colon + 1).trim()}`}; }`);
          }
        } else out.push(`${within.join(' > ')} { ${l} }`);
      }
      return out;
    };
    for (const [name, text, joined] of [['page.css', styleText, made.style], ['sketch.css', sketchStyles, made.sketch.style]]) {
      const got = declarations(text), want = declarations(joined);
      const at = got.findIndex((d, i) => d !== want[i]);
      eq([got.length > 0, got.length === want.length, at < 0 && got.length === want.length ? null : [got[at], want[at]]], [true, true, null],
        `${name}: each of its ${want.length} declarations is as in the files joined, in its rule, in the same order`);
    }
  }

  /* A source map beside each script, which the page's script names and the package holds, by which a place in the
     bundle is named in the file it came from (pageFiles.place, as the panel writes a page's error to the log). */
  const chatDir = path.join(ext, 'chat');
  for (const [name, file, text, scripts] of [['page.js', script, scriptText, all(pageFiles.SCRIPTS)], ['sketch.js', sketchScript, sketchText, all(pageFiles.SKETCH.scripts)]]) {
    let map = null;
    try { map = JSON.parse(mapOf(file)); } catch (_) { map = null; }
    const last = text.trimEnd().split('\n').pop();
    eq([last, !!map && map.version, !!map && (map.sources || []).map((s) => path.posix.join('chat', ...pageFiles.FOLDERS.bundle, s))],
      [`//# sourceMappingURL=${name}.map`, 3, scripts], `${name} names its source map, ${name}.map, which names each of its files, in their order`);
    const lines = text.split('\n');
    const starts = partsOf(text).filter(([rel]) => own(rel)).map(([rel]) => [rel, lines.indexOf(`/*! page file: ${rel} */`) + 2]);
    const wrong = starts.filter(([rel, at]) => !new RegExp(`^${rel.split('/').pop().replace(/\./g, '\\.')}:\\d+:\\d+$`)
      .test(pageFiles.place(chatDir, `${name}:${at}:${Math.min(10, (lines[at - 1] || '').length) || 1}`)));
    eq([starts.length > 0, wrong.map(([rel]) => rel)], [true, []], `a place where each of the extension's own files starts in ${name} is named in that file`);
  }
  /* Made smaller, each script still runs as it ran on its own: its mode, a throw as it starts reported and the scripts
     after it run, and what a script without the directive declares at its top is the page's, under its own name. */
  if (typeof bundle.packScripts !== 'function') bad('build/pack-stage.js has no packScripts(files, opts), which makes a bundle\'s script smaller');
  else {
    const strict = "// head\n/* note */\n'use strict';\n(function (root) { root.strictThis = (function () { return this; })(); })(this);\n";
    const throws = "'use strict';\n(function (root) { root.before = 1; throw new Error('broke as it started'); })(this);\n";
    const sloppy = "var sloppyVar = (function () { return this === globalThis; })();\nfunction sloppyFn(longName) { var inner = longName || 7; return inner; }\nlet sloppyLet = 3;\nclass SloppyClass {}\n";
    const later = "'use strict';\n(function (root) { root.after = [sloppyVar, sloppyFn(), sloppyLet, typeof SloppyClass, typeof root.strictThis]; })(this);\n";
    const small = bundle.packScripts([['chat/media/a.js', strict], ['chat/media/b.js', throws], ['chat/media/c.js', sloppy], ['chat/media/d.js', later]], { head: ';\n', name: 'x.js' });
    const reported = [];
    const ctx = vm.createContext({ reportError: (e) => reported.push(e && e.message) });
    let error = '';
    try { vm.runInContext(small.text, ctx); } catch (e) { error = e.message; }
    eq([error, vm.runInContext('typeof strictThis', ctx), vm.runInContext('before', ctx), reported, JSON.parse(JSON.stringify(vm.runInContext('after', ctx) || null)),
      bundle.listed(small.text), /function sloppyFn\(/.test(small.text), /longName/.test(small.text)],
    ['', 'undefined', 1, ['broke as it started'], [true, 7, 3, 'function', 'undefined'], ['chat/media/a.js', 'chat/media/b.js', 'chat/media/c.js', 'chat/media/d.js'], true, false],
    'made smaller, each script keeps its mode, a throw as it starts stops none after it, and the page\'s names stay; only names inside a function are made shorter');
    /* The page's own scripts without the directive, whose names at the top are the page's: each, run on its own, leaves
       the same names on the global object made smaller as it is. */
    const globalsOf = (text) => {
      const ctx = vm.createContext({});
      const before = new Set(vm.runInContext('Object.getOwnPropertyNames(globalThis)', ctx));
      try { vm.runInContext(text, ctx, { timeout: 5000 }); } catch (_) { /* a page's script, run with no page */ }
      return vm.runInContext('Object.getOwnPropertyNames(globalThis)', ctx).filter((n) => !before.has(n)).sort();
    };
    const pageNames = [...made.scripts, ...made.sketch.scripts].filter((rel) => own(rel) && !bundle.strictAtTop(fileText(rel)));
    const renamed = pageNames.filter((rel) => JSON.stringify(globalsOf(fileText(rel)))
      !== JSON.stringify(globalsOf(bundle.packScripts([[rel, fileText(rel)]], { head: '', name: 'x.js' }).text)));
    eq([pageNames.length > 0, renamed], [true, []], `each of the ${pageNames.length} own scripts without 'use strict' leaves the same names on the page's global object, made smaller`);
  }
  const rules = pack.ignoreRules(root);
  const madeFiles = ['page.js', 'page.js.map', 'page.css', 'sketch.js', 'sketch.js.map', 'sketch.css'].map((f) => `chat/bundle/${f}`);
  eq([madeFiles.filter((rel) => !inPackage(rel)), madeFiles.filter((rel) => pack.ignored(rules, rel)), pack.listedIn(root).includes('chat')], [[], [], true],
    'the package holds the bundle\'s files and their source maps, which .vscodeignore leaves in, for vsce\'s release too');
  const chatJs = fileText('chat/media/chat.js');
  const sketchUi = fileText('chat/media/sketch-ui.js');
  const exact = [
    ['page.js', scriptText, 'chat/media/chat.js', chatJs, /type: 'partBroke'/, 6, /["']partBroke["']/],
    ['sketch.js', sketchText, 'chat/media/sketch-ui.js', sketchUi, /'sketch-form'/, 0, /["']sketch-form["']/],
  ].map(([name, text, rel, original, find, shift, inBundle]) => {
    const was = placeOf(original, find);
    const at = placeOf(text, inBundle, text.indexOf(`page file: ${rel} `));
    return [name, was && at ? pageFiles.place(chatDir, `${name}:${at.line}:${at.column}`) : null, was ? `${rel.split('/').pop()}:${was.line}:${was.column + shift}` : 'not found'];
  });
  eq(exact.map((e) => e[1]), exact.map((e) => e[2]), 'a string in the bundle\'s script is named at its line and column in the file it came from, in page.js and sketch.js');
  eq([pageFiles.inExtension(...pageFiles.SKETCH.library), 'node_modules/polygon-clipping/package.json'].filter((rel) => !inPackage(rel)), [],
    'and the library it erases with is in the package, with its package.json');
  const fonts = [...styleText.matchAll(/url\(\s*(['"]?)([^'")\s]+)\1\s*\)/g)].map((m) => m[2]).filter((u) => !/^(?:[a-z][\w+.-]*:|#)/i.test(u))
    .map((u) => path.posix.join('chat', ...pageFiles.FOLDERS.bundle, u.replace(/[?#].*$/, '')));
  eq([fonts.length > 0, fonts.filter((rel) => !inPackage(rel))], [true, []], 'each address in its style sheet, the icon font\'s, is a file of the package');

  const { ChatPanel } = require(path.join(root, 'chat', 'src', 'ui', 'chat-panel.js'));
  const { createFakeVscode, createFakePanel, Uri } = require(path.join(root, 'chat', 'test', 'ui', 'fake-vscode.js'));
  const panel = createFakePanel();
  const conversation = { id: 'ses_package', engine: 'claude', on() { return () => {}; }, send() {}, abort() {}, setModel: async () => {}, setOption: async () => {} };
  const logged = [];
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(path.join(ext, 'chat')), conversation, listModels: async () => [], respond() {}, log: (l) => logged.push(l) });
  try {
    const broke = placeOf(scriptText, /["']partBroke["']/, scriptText.indexOf('page file: chat/media/chat.js '));
    panel.fromPage({ type: 'partBroke', kind: 'text', what: 'TypeError: x', at: broke ? `page.js:${broke.line}:${broke.column}` : '' });
    eq(logged.filter((l) => /could not draw/.test(l)), [`the chat page of ses_package could not draw a text row: TypeError: x (${exact[0][2]})`],
      'the panel of the package writes a place in its script to the log as the place in the file it came from');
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
