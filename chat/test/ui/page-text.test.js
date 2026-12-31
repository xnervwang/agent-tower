// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The checks read what chat.js and chat.css hold through test/ui/page-text.js, which joins the files those two are cut
 * into (src/ui/page-files.js chatParts) in the order the page loads them, so that a rule or a function moved into one
 * of them is still where a check looks. This pins that reading: what it joins, that the files it finds by their names
 * are the ones the page loads, that the chat.css family keeps chat.css's place in the order, that no check reads either
 * file by its name around it, and that the plan's tab loads the same style sheets.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');
const chatText = require('./page-text');

const CHAT = path.join(__dirname, '..', '..');
const ROOT = path.join(CHAT, '..');
const MEDIA = path.join(CHAT, 'media');
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');
const names = (list) => list.map((e) => `${e[0]}/${e[1]}`);

test('script() and style() are the chat.js and chat.css families joined in the order the page loads them', () => {
  for (const [kind, list, text] of [['script', pageFiles.SCRIPTS, chatText.script()], ['style', pageFiles.STYLES, chatText.style()]]) {
    const family = list.filter((e) => e[0] === 'media' && pageFiles.PARTS[kind].test(e[1])).map((e) => e[1]);
    assert.deepEqual(chatText.files(kind), family, `${kind}: the files named as its parts, in the order of the list`);
    assert.ok(family.includes(kind === 'script' ? 'chat.js' : 'chat.css'), `${kind}: chat.${kind === 'script' ? 'js' : 'css'} is one of them`);
    assert.equal(text, family.map(read).join(''), `${kind}: their text one after another`);
  }
});

test('the chat.css family is one run that starts at chat.css, and chat.js is the last of its family', () => {
  const styles = names(pageFiles.STYLES);
  const family = pageFiles.chatParts('style').map((e) => `media/${e[1]}`);
  const at = styles.indexOf('media/chat.css');
  assert.deepEqual(styles.slice(at, at + family.length), family, 'each sheet cut from chat.css right after it, so that its rules keep their place before every other sheet');
  const scripts = pageFiles.chatParts('script').map((e) => e[1]);
  assert.equal(scripts[scripts.length - 1], 'chat.js', 'what is cut from chat.js loads before it, which makes it');
});

test('shared() is chat.css and the sheets cut from it at its section heads, which sheet() reads as chat.css', () => {
  const shared = chatText.files('shared');
  const style = chatText.files('style');
  assert.equal(shared[0], 'chat.css');
  assert.deepEqual(shared, style.filter((f) => /^chat(?:-[a-z0-9]+)*\.css$/.test(f)), 'the part of the family every page shares');
  assert.deepEqual(style.slice(0, shared.length), shared, 'one after another from chat.css, before the sheets of one look or one page');
  assert.equal(chatText.shared(), shared.map(read).join(''), 'their text one after another');
  assert.equal(chatText.sheet('chat.css'), chatText.shared());
  for (const f of shared.slice(1)) assert.equal(chatText.sheet(f), '', `${f}: in chat.css's text`);
  for (const f of ['claude-chat.css', 'codex-accent.css', 'session-row.css']) assert.equal(chatText.sheet(f), null, `${f}: read as itself`);
});

test('every file of chat/media named as a part of chat.js or chat.css is one the page loads', () => {
  for (const f of fs.readdirSync(MEDIA)) {
    const kind = f.endsWith('.css') ? 'style' : f.endsWith('.js') ? 'script' : '';
    if (!kind || !pageFiles.PARTS[kind].test(f)) continue;
    assert.ok(pageFiles.chatParts(kind).some((e) => e[1] === f), `${f} is in ${kind === 'style' ? 'STYLES' : 'SCRIPTS'}, or no check would read it`);
  }
  for (const kind of ['style', 'script']) for (const e of pageFiles.chatParts(kind)) assert.ok(fs.existsSync(path.join(MEDIA, e[1])), `${e[1]} exists`);
});

/* The checks that read chat.js or chat.css itself, each with why. */
const OWN_FILE = new Map([
  ['chat/test/ui/page-files.test.js', 'the line of a function in chat.js itself, which the package names an error\'s place in'],
  ['chat/test/ui/chat-page-exports.test.js', 'the export list of the logic module, which is in chat.js itself'],
  ['test/parts/80b-page-bundle.js', 'the line and column of a string in chat.js itself, which the bundle\'s source map gives back for it'],
]);
const NAME = String.raw`['"](?:(?:[^'"]*/)?media/)?chat\.(?:js|css)['"]`;
const ARG = String.raw`(?:[^()'"]|'[^']*'|"[^"]*"|\((?:[^()]|\([^()]*\))*\))*?`;
const PATH = String.raw`(?:path|require\(\s*['"]path['"]\s*\))\.(?:join|resolve)`;
const DIRECT = new RegExp(String.raw`(?:readFileSync\(\s*(?:${PATH}\(${ARG}${NAME}\s*\)|${NAME})\s*,|(?<![\w.])read\(${ARG}${NAME}\s*\))`);
/* A file's own helpers that read a file they are given: a function or an arrow on one line whose body calls readFileSync. */
const HELPER = /(?:\bfunction\s+([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{|\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>)[^\n]*readFileSync/g;
const helpers = (src) => [...src.matchAll(HELPER)].map((m) => m[1] || m[2]).filter((n) => n !== 'read');
const byHelper = (names) => names.length && new RegExp(String.raw`(?<![\w.$])(?:${names.join('|')})\(${ARG}${NAME}\s*[,)]`);

test('no check reads chat.js or chat.css by its name but through page-text.js', () => {
  const found = [];
  const walk = (dir) => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, d.name);
      if (d.isDirectory()) { if (d.name !== 'node_modules') walk(p); continue; }
      if (!d.name.endsWith('.js')) continue;
      const rel = path.relative(ROOT, p).split(path.sep).join('/');
      if (OWN_FILE.has(rel)) continue;
      const src = fs.readFileSync(p, 'utf8');
      if (!/chat\.(?:js|css)/.test(src)) continue;
      const own = byHelper(helpers(src));
      for (const [n, line] of src.split('\n').entries()) if ((DIRECT.test(line) || (own && own.test(line))) && !/\bbundle\b/.test(line)) found.push(`${rel}:${n + 1}`);
    }
  };
  for (const d of ['chat/test', 'test/parts', 'test/vscode']) walk(path.join(ROOT, d));
  assert.deepEqual(found, [], 'read them with chatText.script() and chatText.style() (chat/test/ui/page-text.js)');
});

test('the plan\'s tab loads the chat.css family, in its order, and the page tip\'s sheet, between the colours and its own sheet', () => {
  const { PlanPreview } = require('../../src/host/plan-preview');
  const html = PlanPreview.prototype.html.call({ vscode: { Uri: { joinPath: (...a) => ({ path: a.map((x) => x.path || x).join('/') }) } }, extensionUri: { path: '/x' }, dirs: {} },
    { cspSource: 'https://w', asWebviewUri: (u) => u.path });
  const sheets = [...html.matchAll(/<link rel="stylesheet" href="[^"]*\/media\/([^"/?]+)/g)].map((m) => m[1]);
  assert.deepEqual(sheets, ['palette.css', ...pageFiles.chatParts('style').map((e) => e[1]), 'claude-page-tip.css', 'plan-preview.css']);
});
