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
 * It also writes ext/build-id.json, which tells this package from any other of the same version (src/build-id.js): the
 * commit it was made from, whether files differed from that commit, and when it was made.
 *
 *   make(ext)              { script, style, scripts, styles, sketch }: the two files' text and the paths of the files
 *                          in each, and the same for the Sketch editor's two
 *   stage(root, ext, opts) writes build-id.json into ext, then the four into ext/chat/bundle/; opts.atCommit dates the
 *                          build id by the commit rather than now (the release, so that a rerun makes the same package)
 *
 * A file the bundle cannot keep as it was stops the build, naming it.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const pageFiles = require('../chat/src/ui/page-files.js');
const buildId = require('../src/build-id.js');

const SCRIPT_HEAD = "/* Agent Tower's chat page: its scripts, in the order chat/src/ui/page-files.js lists them, made into one file when the package was built (build/pack-stage.js). */\n;\n";
const STYLE_HEAD = "/* Agent Tower's chat page: its style sheets, in the order chat/src/ui/page-files.js lists them, made into one file when the package was built (build/pack-stage.js). */\n";
const SKETCH_SCRIPT_HEAD = "/* Agent Tower's Sketch editor: its scripts, in the order chat/src/ui/page-files.js lists them in SKETCH, made into one file when the package was built (build/pack-stage.js). */\n;\n";
const SKETCH_STYLE_HEAD = "/* Agent Tower's Sketch editor: its style sheets, in the order chat/src/ui/page-files.js lists them in SKETCH, made into one file when the package was built (build/pack-stage.js). */\n";
/* The line before each file's text in the bundle, naming it by its path in the package. */
const mark = (rel) => `/* page file: ${rel} */`;
const MARK = /^\/\* page file: (\S+) \*\/$/gm;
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

/* A script's part of the bundle. */
function scriptPart(rel, text) {
  const body = String(text).replace(/^﻿/, '').replace(/^\/\/# sourceMappingURL=.*$/gm, '');
  if (!strictAtTop(body)) return `${mark(rel)}\n${body}\n;\n`;
  const { lexical, declared } = topNames(body);
  if (lexical || declared) throw new Error(`${rel} starts with 'use strict' and declares ${lexical || declared} at its top, which the page bundle cannot keep as the page's`);
  return `${mark(rel)}\ntry { (function () {\n${body}\n}).call(this); } catch (e) { ${REPORT}; }\n;\n`;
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

/* The bundle's two files, made from the files under `ext`, the extension's folder. A library file that is not there is
   left out, as html() leaves out its tag. */
function make(ext) {
  const read = (rel) => fs.readFileSync(path.join(ext, ...rel.split('/')), 'utf8');
  const there = (rel) => fs.existsSync(path.join(ext, ...rel.split('/')));
  const take = (entries) => entries.map((e) => ({ e, rel: pageFiles.inExtension(e[0], e[1]) }))
    .filter(({ e, rel }) => pageFiles.OWN.has(e[0]) || there(rel)).map(({ rel }) => rel);
  const scripts = take(pageFiles.SCRIPTS);
  const styles = take(pageFiles.STYLES);
  const bundleDir = ['chat', ...pageFiles.FOLDERS.bundle].join('/');
  const script = SCRIPT_HEAD + scripts.map((rel) => scriptPart(rel, read(rel))).join('');
  const style = STYLE_HEAD + styles.map((rel) => stylePart(rel, read(rel), bundleDir)).join('');
  try { new vm.Script(script, { filename: 'page.js' }); } catch (e) { throw new Error(`the page bundle's script does not compile: ${e.message}`); }
  /* The Sketch editor's files are all the extension's own, so every one is in the package. */
  const own = (entries) => entries.map((e) => pageFiles.inExtension(e[0], e[1]));
  const sketch = { scripts: own(pageFiles.SKETCH.scripts), styles: own(pageFiles.SKETCH.styles) };
  sketch.script = SKETCH_SCRIPT_HEAD + sketch.scripts.map((rel) => scriptPart(rel, read(rel))).join('');
  sketch.style = SKETCH_STYLE_HEAD + sketch.styles.map((rel) => stylePart(rel, read(rel), bundleDir)).join('');
  try { new vm.Script(sketch.script, { filename: pageFiles.SKETCH.bundle.script }); } catch (e) { throw new Error(`the Sketch editor's bundled script does not compile: ${e.message}`); }
  return { script, style, scripts, styles, sketch };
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
  const made = make(ext);
  made.build = build;
  const dir = path.join(ext, 'chat', ...pageFiles.FOLDERS.bundle);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, pageFiles.BUNDLE.style), made.style);
  fs.writeFileSync(path.join(dir, pageFiles.BUNDLE.script), made.script);
  fs.writeFileSync(path.join(dir, pageFiles.SKETCH.bundle.style), made.sketch.style);
  fs.writeFileSync(path.join(dir, pageFiles.SKETCH.bundle.script), made.sketch.script);
  return made;
}

module.exports = { make, stage, listed, strictAtTop, topNames, scriptPart, stylePart, styleProblem };
