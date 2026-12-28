// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Makes what the package holds besides the files build/pack.sh lists: shared/build/pack-vsix.js calls stage(root, ext)
 * once those files are copied into the package's folder `ext`. It makes the chat page's style sheets into one file and
 * its scripts into another, chat/bundle/page.css and chat/bundle/page.js, from the copied files and in the order
 * chat/src/ui/page-files.js lists them; chat/src/ui/chat-panel.js html() then loads those two in their place. The Sketch
 * editor's own files, which a page loads only the first time Sketch opens (page-files.js SKETCH), are made the same way
 * into chat/bundle/sketch.css and chat/bundle/sketch.js; the library it uses stays a file of its own.
 *
 * Each script runs as it did as a file of its own. One that starts with 'use strict' is put in a function of its own,
 * which keeps its mode its own, and a throw as it starts is reported as the page reports a script's and does not stop
 * the scripts after it; such a script may declare nothing at the top, since a declaration there would no longer be the
 * page's. One that does not start so is put in as it is, and stays in the bundle's mode, which is not strict either.
 * The style sheets are put one after another; an address in one (url()) is made relative to the bundle's folder.
 *
 * What the package holds is made smaller (packed()): each of the extension's own scripts goes through esbuild, which
 * leaves out its comments and white space, writes its syntax shorter and gives the names inside its functions short
 * ones, and each of its own style sheets loses its comments and the white space it does not need, its values as they
 * are. A library's file, which its makers have made small already, goes in as it is. A comment opened with /*! stays,
 * as the file marks are. Beside each of the two scripts is its source map (page.js.map, sketch.js.map), which names
 * each file the script holds and where in it each place came from; the page's script names it on its last line, and
 * chat/src/ui/page-files.js place() reads it to name a place in an error by its file.
 *
 * It also writes ext/build-id.json, which tells this package from any other of the same version (src/build-id.js): the
 * commit it was made from, whether files differed from that commit, and when it was made.
 *
 *   make(ext)              { script, style, scripts, styles, sketch }: the two files' text, the files joined as they
 *                          are, and the paths of the files in each, and the same for the Sketch editor's two
 *   packed(ext)            the same, made smaller as the package holds them, with each script's source map (map)
 *   packScripts(files, { head, name })
 *                          { text, map }: the script made of `files` ([path, text]) as packed() makes it, for a file
 *                          named `name`; a path under node_modules/ is a library's
 *   stage(root, ext, opts) writes build-id.json into ext, then the six into ext/chat/bundle/; opts.atCommit dates the
 *                          build id by the commit rather than now (the release, so that a rerun makes the same package)
 *
 * A file the bundle cannot keep as it was stops the build, naming it.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const pageFiles = require('../chat/src/ui/page-files.js');
const buildId = require('../src/build-id.js');

const SCRIPT_HEAD = "/*! Agent Tower's chat page: its scripts, in the order chat/src/ui/page-files.js lists them, made into one file when the package was built (build/pack-stage.js). */\n;\n";
const STYLE_HEAD = "/*! Agent Tower's chat page: its style sheets, in the order chat/src/ui/page-files.js lists them, made into one file when the package was built (build/pack-stage.js). */\n";
const SKETCH_SCRIPT_HEAD = "/*! Agent Tower's Sketch editor: its scripts, in the order chat/src/ui/page-files.js lists them in SKETCH, made into one file when the package was built (build/pack-stage.js). */\n;\n";
const SKETCH_STYLE_HEAD = "/*! Agent Tower's Sketch editor: its style sheets, in the order chat/src/ui/page-files.js lists them in SKETCH, made into one file when the package was built (build/pack-stage.js). */\n";
/* The line before each file's text in the bundle, naming it by its path in the package: a legal comment (/*!), the one
   kind the bundle the package holds keeps. */
const mark = (rel) => `/*! page file: ${rel} */`;
const MARK = /^\/\*! page file: (\S+) \*\/$/gm;
/* How a strict script's throw as it starts is reported: as the page reports any script's. */
const REPORT = "(typeof reportError === 'function' ? reportError : function (x) { setTimeout(function () { throw x; }); })(e)";

/* Whether `text` begins, after comments and white space, with the 'use strict' directive. */
function strictAtTop(text) {
  let s = String(text).replace(/^﻿/, '');
  for (;;) {
    const m = /^(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)/.exec(s);
    if (!m) break;
    s = s.slice(m[0].length);
  }
  return /^(['"])use strict\1/.test(s);
}

/*
 * The names a script declares at its top: { lexical, declared }, the first let, const or class there and the first var
 * or function, '' for none. It is run twice in a context of its own, with no page: a second run of a script with a
 * lexical declaration stops at once on the name; and the names the first run left on the global object are each made a
 * let binding of a fresh context, which a var or function of the same name then stops on. A run that throws has made
 * its declarations already.
 */
function topNames(text) {
  const run = (ctx) => { try { vm.runInContext(text, ctx, { timeout: 5000 }); return null; } catch (e) { return e; } };
  const clash = (e) => {
    const m = e && e.name === 'SyntaxError' ? /Identifier '(.+)' has already been declared/.exec(e.message) : null;
    return m ? m[1] : '';
  };
  const first = vm.createContext({});
  const before = new Set(vm.runInContext('Object.getOwnPropertyNames(globalThis)', first));
  run(first);
  const left = vm.runInContext('Object.getOwnPropertyNames(globalThis)', first).filter((n) => !before.has(n));
  const lexical = clash(run(first));
  const fresh = vm.createContext({});
  for (const n of left) if (/^[A-Za-z_$][\w$]*$/.test(n)) vm.runInContext(`let ${n};`, fresh);
  return { lexical, declared: clash(run(fresh)) };
}

/* A script's text as the bundle holds it: { body, wrapped, code }, `code` being `body` put in a function of its own
   when it starts with 'use strict' (wrapped), its first line then the function's head. */
function scriptCode(rel, text) {
  const body = String(text).replace(/^﻿/, '').replace(/^\/\/# sourceMappingURL=.*$/gm, '');
  if (!strictAtTop(body)) return { body, wrapped: false, code: body };
  const { lexical, declared } = topNames(body);
  if (lexical || declared) throw new Error(`${rel} starts with 'use strict' and declares ${lexical || declared} at its top, which the page bundle cannot keep as the page's`);
  return { body, wrapped: true, code: `try { (function () {\n${body}\n}).call(this); } catch (e) { ${REPORT}; }` };
}

/* A script's part of the bundle. */
function scriptPart(rel, text) {
  return `${mark(rel)}\n${scriptCode(rel, text).code}\n;\n`;
}

/* Where a style sheet's own text stops being a style sheet of its own: a comment or a string left open, or a { without
   its }, would take in the next file's rules; and @charset and @import hold only at the start of a sheet. */
function styleProblem(text) {
  if (/@(?:charset|import|namespace)\b/i.test(text.replace(/\/\*[\s\S]*?\*\//g, ''))) return 'an @charset, @import or @namespace rule, which holds only at the start of a style sheet';
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      if (end < 0) return 'a comment left open';
      i = end + 1;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== c && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
      if (text[j] !== c) return 'a string left open';
      i = j;
    } else if (c === '{') depth += 1;
    else if (c === '}') { depth -= 1; if (depth < 0) return 'a } with no { before it'; }
  }
  return depth ? 'a { without its }' : '';
}

/* A style sheet's part of the bundle: its url()s, relative to its own folder `relDir`, made relative to the bundle's. */
function stylePart(rel, text, bundleDir) {
  const body = String(text).replace(/^﻿/, '');
  const problem = styleProblem(body);
  if (problem) throw new Error(`${rel} has ${problem}, so the page bundle cannot hold it`);
  const relDir = path.posix.dirname(rel);
  const moved = body.replace(/url\(\s*(['"]?)([^'")\s]+)\1\s*\)/g, (all, q, ref) => {
    if (/^(?:[a-z][\w+.-]*:|\/|#)/i.test(ref)) return all;
    const [, file, rest] = /^([^?#]*)(.*)$/.exec(ref);
    const to = path.posix.relative(bundleDir, path.posix.normalize(path.posix.join(relDir, file)));
    return `url(${q}${to}${rest}${q})`;
  });
  return `${mark(rel)}\n${moved}\n`;
}

/*
 * A style sheet's text without its comments and the white space it does not need. A comment goes, but one opened with
 * /*! stays; one between two words leaves a space, which keeps them two. White space becomes one space, and none is
 * left next to { } ; , after a colon or an opening bracket, or before a closing one; but in a custom property's value
 * (--name: value) and in a var(), which the page keeps as they are written, and in an at-rule's head (@container ...),
 * each stretch of white space stays one space, and only that at the end goes. Strings, url()s and escapes stay as they
 * are, and no value is written another way.
 */
const WORD = /[\w\u0080-\uffff-]/;
function bareStyle(text) {
  /* What is written so far, in pieces, and its last characters, enough to read the name before a colon or a bracket:
     reading a character of one string grown piece by piece would make V8 copy it whole each time. */
  const pieces = [];
  let tail = '';
  let space = false, apart = false;
  /* In a custom property's value, and how deep in its brackets; and the brackets open, each whether it is a var()'s or
     inside one, with how many of those are open. */
  let custom = false, nest = 0;
  const brackets = [];
  let inVar = 0;
  /* In an at-rule's head, up to its { or ;. */
  let head = false;
  const tight = (c) => c === '{' || c === '}' || c === ';' || c === ',';
  const put = (piece) => {
    const last = tail[tail.length - 1], first = piece[0];
    const kept = custom ? !(nest === 0 && (first === ';' || first === '}'))
      : head ? first !== '{' && first !== ';'
        : inVar > 0 || (!tight(last) && last !== ':' && last !== '(' && !tight(first) && first !== ')');
    const gap = (space && pieces.length && kept) || (apart && WORD.test(last || '') && WORD.test(first)) ? ' ' : '';
    space = false; apart = false;
    pieces.push(gap + piece);
    tail += gap + piece;
    if (tail.length > 512) tail = tail.slice(-256);
  };
  const sign = (c) => {
    if (c === '@' && !custom) head = true;
    else if ((c === '{' || c === ';') && head) { put(c); head = false; return; }
    if (c === ':' && !custom && !head) {
      const name = tail.slice(Math.max(tail.lastIndexOf('{'), tail.lastIndexOf('}'), tail.lastIndexOf(';')) + 1).trim();
      put(c);
      if (/^--[\w-]*$/.test(name)) { custom = true; nest = 0; }
      return;
    }
    if (c === '(') {
      const of = inVar > 0 || /(?:^|[^\w-])var$/i.test(tail.slice(-4));
      put(c);
      brackets.push(of);
      if (of) inVar += 1;
    } else if (c === ')') {
      put(c);
      if (brackets.pop()) inVar -= 1;
    } else put(c);
    if (!custom) return;
    if (c === '(' || c === '[' || c === '{') nest += 1;
    else if (c === ')' || c === ']') nest -= 1;
    else if (c === '}') { if (nest > 0) nest -= 1; else custom = false; }
    else if (c === ';' && nest === 0) custom = false;
  };
  for (let i = 0; i < text.length;) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '*') {
      const close = text.indexOf('*/', i + 2);
      const end = close < 0 ? text.length : close + 2;
      if (text[i + 2] === '!') put(text.slice(i, end)); else apart = true;
      i = end;
    } else if (/\s/.test(c)) { space = true; i += 1; }
    else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== c && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
      put(text.slice(i, j + 1));
      i = j + 1;
    } else if (c === '\\') {
      const hex = /^\\[0-9a-fA-F]{1,6}\s?/.exec(text.slice(i, i + 8));
      const piece = hex ? hex[0].replace(/\s$/, ' ') : text.slice(i, i + 2);
      put(piece);
      i += hex ? hex[0].length : 2;
    } else if (/^url\(\s*[^\s'")]/i.test(text.slice(i, i + 6)) && !WORD.test(text[i - 1] || '')) {
      const close = text.indexOf(')', i);
      const end = close < 0 ? text.length : close + 1;
      put(text.slice(i, end));
      i = end;
    } else { sign(c); i += 1; }
  }
  return pieces.join('');
}

/* Source map mappings: each segment's numbers as base-64 VLQs (https://sourcemaps.info/spec.html). */
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_OF = new Map([...B64].map((c, i) => [c, i]));
function vlq(n) {
  let v = n < 0 ? ((-n) << 1) | 1 : n << 1;
  let out = '';
  do {
    let digit = v & 31;
    v >>>= 5;
    if (v) digit |= 32;
    out += B64[digit];
  } while (v);
  return out;
}
function unvlq(text) {
  const out = [];
  let v = 0, shift = 0;
  for (const c of text) {
    const digit = B64_OF.get(c);
    if (digit === undefined) throw new Error(`a source map's mappings have ${JSON.stringify(c)}`);
    v += (digit & 31) << shift;
    if (digit & 32) shift += 5;
    else { out.push(v & 1 ? -(v >>> 1) : v >>> 1); v = 0; shift = 0; }
  }
  return out;
}

/* The mappings of `mappings` line by line, each segment's numbers counted from 0 rather than from the segment before:
   [[[column, source, line, column, name?]]]. */
function readMappings(mappings) {
  let source = 0, line = 0, column = 0, name = 0;
  return String(mappings).split(';').map((text) => {
    let at = 0;
    return text.split(',').filter(Boolean).map((seg) => {
      const f = unvlq(seg);
      at += f[0];
      if (f.length < 4) return [at];
      source += f[1]; line += f[2]; column += f[3];
      if (f.length < 5) return [at, source, line, column];
      name += f[4];
      return [at, source, line, column, name];
    });
  });
}

/* Writes a source map's mappings line by line, from segments counted from 0 (readMappings). */
function mappingsWriter() {
  const lines = [];
  let source = 0, line = 0, column = 0, name = 0;
  return {
    line(segments) {
      let at = 0;
      lines.push(segments.map((s) => {
        let out = vlq(s[0] - at);
        at = s[0];
        if (s.length >= 4) {
          out += vlq(s[1] - source) + vlq(s[2] - line) + vlq(s[3] - column);
          source = s[1]; line = s[2]; column = s[3];
          if (s.length >= 5) { out += vlq(s[4] - name); name = s[4]; }
        }
        return out;
      }).join(','));
    },
    text: () => lines.join(';'),
  };
}

/* What esbuild is asked for, for each of the extension's own scripts. The names a script without 'use strict' declares
   at its top are the page's, which the scripts after it use: esbuild gives short names only to a function's own
   names, and keeps the names at a script's top when no output format is set. The target is the oldest Chromium the
   VS Code versions in package.json's engines run, so that what it writes shorter runs there. */
const SHRINK = Object.freeze({
  loader: 'js',
  minifyWhitespace: true,
  minifySyntax: true,
  minifyIdentifiers: true,
  treeShaking: false,
  legalComments: 'inline',
  charset: 'utf8',
  target: 'chrome128',
  sourcemap: 'external',
  sourcesContent: false,
  logLevel: 'silent',
});
let esbuild = null;
const shrinker = () => {
  if (!esbuild) {
    try { esbuild = require('esbuild'); } catch (e) { throw new Error(`esbuild, which makes the page bundle smaller, is not installed (npm ci): ${e.message}`); }
  }
  return esbuild;
};

/* The script made of `files` [[path, text]], made smaller, and its source map: { text, map }. The source map names
   each file by its path from the bundle's folder; a place in a file put in a function of its own counts from the
   file's own first line, and a place in that function's head or end is the file's first or last line. A library's
   file goes in as it is: each of its lines is one segment, at the line's start, and the map's x_asIs lists those
   files, whose columns are then the file's own. */
function packScripts(files, { head, name }) {
  const bundleDir = ['chat', ...pageFiles.FOLDERS.bundle].join('/');
  const writer = mappingsWriter();
  const names = [];
  const blank = (n) => { for (let i = 0; i < n; i++) writer.line([]); };
  let text = head;
  blank(head.split('\n').length - 1);
  files.forEach(([rel, source], index) => {
    const own = !rel.startsWith('node_modules/');
    const { body, wrapped, code } = scriptCode(rel, source);
    text += `${mark(rel)}\n`;
    blank(1);
    if (!own) {
      const lines = body.split('\n');
      lines.forEach((_, i) => writer.line([[0, index, i, 0]]));
      text += `${body}\n;\n`;
      blank(1);
      return;
    }
    let out;
    try { out = shrinker().transformSync(code, { ...SHRINK, sourcefile: rel }); } catch (e) {
      throw new Error(`${rel} could not be made smaller for the page bundle: ${(e.errors && e.errors[0] && e.errors[0].text) || e.message}`);
    }
    const small = out.code.endsWith('\n') ? out.code : `${out.code}\n`;
    const map = JSON.parse(out.map);
    const last = body.split('\n').length - 1;
    const read = readMappings(map.mappings);
    const count = small.split('\n').length - 1;
    for (let i = 0; i < count; i++) {
      writer.line((read[i] || []).map((seg) => {
        if (seg.length < 4) return seg;
        let line = seg[2], column = seg[3];
        if (wrapped) {
          if (line === 0) column = 0;
          else if (line > last + 1) { line = last + 1; column = 0; }
          line = Math.max(0, line - 1);
        }
        const kept = [seg[0], index, line, column];
        if (seg.length >= 5) kept.push(names.length + seg[4]);
        return kept;
      }));
    }
    names.push(...(map.names || []));
    text += `${small};\n`;
    blank(1);
  });
  text += `//# sourceMappingURL=${name}.map\n`;
  const sources = files.map(([rel]) => path.posix.relative(bundleDir, rel));
  const asIs = files.map(([rel], i) => (rel.startsWith('node_modules/') ? i : -1)).filter((i) => i >= 0);
  return { text, map: JSON.stringify({ version: 3, file: name, sources, names, mappings: writer.text(), x_asIs: asIs }) };
}

/* The files the bundle's two files hold, read from the files under `ext`, the extension's folder: { scripts, styles,
   sketch: { scripts, styles }, read }, each a list of paths. A library file that is not there is left out, as html()
   leaves out its tag. */
function filesOf(ext) {
  const read = (rel) => fs.readFileSync(path.join(ext, ...rel.split('/')), 'utf8');
  const there = (rel) => fs.existsSync(path.join(ext, ...rel.split('/')));
  const take = (entries) => entries.map((e) => ({ e, rel: pageFiles.inExtension(e[0], e[1]) }))
    .filter(({ e, rel }) => pageFiles.OWN.has(e[0]) || there(rel)).map(({ rel }) => rel);
  /* The Sketch editor's files are all the extension's own, so every one is in the package. */
  const own = (entries) => entries.map((e) => pageFiles.inExtension(e[0], e[1]));
  return { scripts: take(pageFiles.SCRIPTS), styles: take(pageFiles.STYLES), sketch: { scripts: own(pageFiles.SKETCH.scripts), styles: own(pageFiles.SKETCH.styles) }, read };
}

const compiles = (text, filename, what) => {
  try { new vm.Script(text, { filename }); } catch (e) { throw new Error(`${what} does not compile: ${e.message}`); }
};

/* The bundle's two files, the files under `ext` joined as they are. */
function make(ext) {
  const { scripts, styles, sketch: files, read } = filesOf(ext);
  const bundleDir = ['chat', ...pageFiles.FOLDERS.bundle].join('/');
  const script = SCRIPT_HEAD + scripts.map((rel) => scriptPart(rel, read(rel))).join('');
  const style = STYLE_HEAD + styles.map((rel) => stylePart(rel, read(rel), bundleDir)).join('');
  compiles(script, pageFiles.BUNDLE.script, 'the page bundle\'s script');
  const sketch = { ...files };
  sketch.script = SKETCH_SCRIPT_HEAD + sketch.scripts.map((rel) => scriptPart(rel, read(rel))).join('');
  sketch.style = SKETCH_STYLE_HEAD + sketch.styles.map((rel) => stylePart(rel, read(rel), bundleDir)).join('');
  compiles(sketch.script, pageFiles.SKETCH.bundle.script, 'the Sketch editor\'s bundled script');
  return { script, style, scripts, styles, sketch };
}

/* The bundle's files as the package holds them: those of make(), made smaller, with each script's source map. */
function packed(ext) {
  const { scripts, styles, sketch: files, read } = filesOf(ext);
  const bundleDir = ['chat', ...pageFiles.FOLDERS.bundle].join('/');
  const style = (head, list) => head + list.map((rel) => {
    const part = stylePart(rel, read(rel), bundleDir);
    if (rel.startsWith('node_modules/')) return part;
    const text = part.slice(mark(rel).length + 1, -1);
    return `${mark(rel)}\n${bareStyle(text)}\n`;
  }).join('');
  const page = packScripts(scripts.map((rel) => [rel, read(rel)]), { head: SCRIPT_HEAD, name: pageFiles.BUNDLE.script });
  compiles(page.text, pageFiles.BUNDLE.script, 'the page bundle\'s script');
  const sketch = packScripts(files.scripts.map((rel) => [rel, read(rel)]), { head: SKETCH_SCRIPT_HEAD, name: pageFiles.SKETCH.bundle.script });
  compiles(sketch.text, pageFiles.SKETCH.bundle.script, 'the Sketch editor\'s bundled script');
  return {
    script: page.text, map: page.map, style: style(STYLE_HEAD, styles), scripts, styles,
    sketch: { ...files, script: sketch.text, map: sketch.map, style: style(SKETCH_STYLE_HEAD, files.styles) },
  };
}

/* The paths of the files in a bundle's text, in their order. */
function listed(text) {
  return [...String(text).matchAll(MARK)].map((m) => m[1]);
}

/* Whether the package holds the repository's file `rel`: one under a path build/pack.sh lists that .vscodeignore does
   not leave out, as vsce packs the release with the same files. */
function holdsOf(root) {
  const pack = require('../shared/build/pack-vsix.js');
  const rules = pack.ignoreRules(root);
  const listed = pack.listedIn(root).map((p) => p.replace(/\\/g, '/').replace(/\/+$/, ''));
  return (rel) => listed.some((l) => rel === l || rel.startsWith(`${l}/`)) && !pack.ignored(rules, rel);
}

function stage(root, ext, opts = {}) {
  /* Before the bundle: in the release `ext` is the checkout, and the bundle's files are not files of the commit. */
  const build = buildId.write(root, ext, { atCommit: !!(opts && opts.atCommit), holds: holdsOf(root) });
  const made = packed(ext);
  made.build = build;
  const dir = path.join(ext, 'chat', ...pageFiles.FOLDERS.bundle);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, pageFiles.BUNDLE.style), made.style);
  fs.writeFileSync(path.join(dir, pageFiles.BUNDLE.script), made.script);
  fs.writeFileSync(path.join(dir, `${pageFiles.BUNDLE.script}.map`), made.map);
  fs.writeFileSync(path.join(dir, pageFiles.SKETCH.bundle.style), made.sketch.style);
  fs.writeFileSync(path.join(dir, pageFiles.SKETCH.bundle.script), made.sketch.script);
  fs.writeFileSync(path.join(dir, `${pageFiles.SKETCH.bundle.script}.map`), made.sketch.map);
  return made;
}

module.exports = { make, packed, packScripts, stage, listed, strictAtTop, topNames, scriptPart, stylePart, styleProblem, bareStyle, readMappings };
