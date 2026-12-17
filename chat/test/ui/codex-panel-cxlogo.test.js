// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's mark is Agent Tower's own neutral one, braces with a dot between them, wherever Agent Tower draws Codex: the
 * wordmark of a Codex page's empty view in a tab and in the sidebar, its chat tabs, the editor title bar's Codex
 * buttons and the rows of its conversations. The repository holds no drawing of OpenAI's logo, and the wordmark's name
 * on a Codex page is in the page's own font, not the serif letters of the Claude Code panel's wordmark.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const IMAGES = path.join(ROOT, 'images');
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');

/* Braces with a dot in the 24-unit box: the left brace, the right one mirrored about the middle, the dot in the middle. */
const MARK = 'M9 3H7.5A2.5 2.5 0 0 0 5 5.5V10.2L3.2 12L5 13.8V18.5A2.5 2.5 0 0 0 7.5 21H9V19H7.5A.5 .5 0 0 1 7 18.5V13L6 12L7 11V5.5A.5 .5 0 0 1 7.5 5H9Z'
  + 'M15 3H16.5A2.5 2.5 0 0 1 19 5.5V10.2L20.8 12L19 13.8V18.5A2.5 2.5 0 0 1 16.5 21H15V19H16.5A.5 .5 0 0 0 17 18.5V13L18 12L17 11V5.5A.5 .5 0 0 0 16.5 5H15Z'
  + 'M10 12A2 2 0 1 0 14 12A2 2 0 1 0 10 12Z';

/* Pieces of the drawing of OpenAI's logo as its official extension has it: the start of its outline and two points
   inside it. */
const OPENAI_PIECES = [/M13\.795 23\.856/, /L9\.545 6\.292/, /\.238\.448v2\.025z/];

test("Codex's packed logo, its tabs' and its editor title buttons' files are braces with a dot, each in its theme's colour", () => {
  const packed = read(IMAGES, 'logos', 'codex.svg');
  assert.equal((/<path\s+d="([^"]+)"/.exec(packed) || [])[1], MARK, 'the packed logo');
  assert.match(packed, /fill="black"/, 'black, so a dark theme can have it white');
  assert.equal(read(IMAGES, 'tabs', 'codex-light.svg'), packed, "a light theme's tab file is the packed logo");
  assert.equal(read(IMAGES, 'tabs', 'codex-dark.svg'), packed.replace(/fill="black"/g, 'fill="white"'), "a dark theme's is it in white");
  for (const [theme, colour] of [['light', '#424242'], ['dark', '#c5c5c5']]) {
    assert.equal(read(IMAGES, `editor-title-codex-${theme}.svg`),
      `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="${MARK}" fill="${colour}"/></svg>\n`, theme);
  }
});

function pageHtml(engine, place) {
  const { ChatPanel } = require('../../src/ui/chat-panel');
  const uri = (p) => ({ fsPath: p });
  return ChatPanel.prototype.html.call({ vscode: { Uri: { joinPath: (b, ...q) => uri(path.join(b.fsPath, ...q)) } }, extensionUri: uri(ROOT),
    conversation: { engine, cwd: '' }, ...(place ? { place } : {}) }, { asWebviewUri: (u) => `x://${u.fsPath}`, cspSource: 'x:' }, uri('/none'), uri('/none'), uri('/none'));
}

test("a Codex page's empty view has the braces with a dot beside Codex's name, and no piece of OpenAI's logo", () => {
  const html = pageHtml('codex');
  const w = (/\n<div id="welcome">[^\n]*\n/.exec(html) || [''])[0];
  const mark = /<div class="wordmark"><svg class="wordmark-mark" aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none">([\s\S]*?)<\/svg><span class="wordmark-name">Codex<\/span>/.exec(w);
  assert.ok(mark, `the wordmark: ${w.slice(0, 200)}`);
  assert.ok(mark[1].includes(`d="${MARK}"`), 'the braces with a dot');
  for (const piece of OPENAI_PIECES) assert.doesNotMatch(html, piece, `the page has no ${piece}`);
});

test("the wordmark's name on a Codex page is in the page's own font, the Claude Code page's in its serif letters", () => {
  const codex = read(ROOT, 'media', 'codex-chrome.css');
  const rule = /\nbody\[data-agent="Codex"\] #welcome \.wordmark-name \{\n([^}]*)\}/.exec(codex);
  assert.ok(rule, 'a rule for the name on a Codex page');
  assert.match(rule[1], /^\s*font-family: inherit;\s*$/m, 'the font of the page');
  const chat = read(ROOT, 'media', 'chat.css');
  assert.match(chat, /\n#welcome \.wordmark-name \{\n\s*font-family: Georgia, "Times New Roman", Times, serif;/, "the other pages' serif name stays");
});

test("the Codex plugin's icon has the braces with a dot in its ring, where OpenAI's logo was", () => {
  const crypto = require('crypto');
  const file = path.join(ROOT, 'codex-plugin', 'agent-work-plan', 'assets', 'icon.png');
  const bytes = fs.readFileSync(file);
  assert.notEqual(crypto.createHash('sha256').update(bytes).digest('hex'), 'dc9bba9daec56bcee49f5e26e58bd104435aa641b21d8193dcd56f92f19e47b3',
    'not the icon with OpenAI\'s logo in its ring');
  const { decode } = require(path.join(REPO, 'test', 'vscode', 'lib', 'pixels.js'));
  const img = decode(bytes);
  const at = (x, y) => Array.from(img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));
  const light = (p) => p[0] + p[1] + p[2] > 600, dark = (p) => p[0] + p[1] + p[2] < 150;
  assert.equal(img.width, 64);
  assert.ok(light(at(15, 32)), `the dot in the middle of the ring: ${at(15, 32)}`);
  assert.ok(dark(at(12, 32)) && dark(at(18, 32)), 'dark either side of the dot');
  assert.ok(light(at(10, 32)) && light(at(20, 32)), 'a brace either side of it');
  assert.ok(dark(at(15, 27)) && dark(at(15, 37)), 'nothing over or under the dot, where the logo had its loops');
});

test('no file of the repository holds a piece of OpenAI\'s logo', () => {
  const files = execFileSync('git', ['-C', REPO, 'ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean)
    .filter((f) => /\.(svg|js|css|html|md|json|ts)$/.test(f) && f !== 'chat/test/ui/codex-panel-cxlogo.test.js');
  const hits = [];
  for (const f of files) {
    let text = '';
    try { text = fs.readFileSync(path.join(REPO, f), 'utf8'); } catch (_) { continue; }
    for (const piece of OPENAI_PIECES) if (piece.test(text)) hits.push(`${f}: ${piece}`);
  }
  assert.deepEqual(hits, []);
});
