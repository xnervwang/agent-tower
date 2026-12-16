// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The icons of chat tabs VS Code restored and has not shown since. Until a tab's page is made, VS Code draws it with the
 * icon it saved with the tab, or, for a tab saved without one (one never shown since it opened), with the file icon
 * theme's icon for the tab's resource, which goes by the language VS Code guesses from the resource's path. package.json
 * gives each agent's chat tab resources (agenttowerchat-session:/<session id>/<name>) a language of their own, named
 * nowhere, whose icon is that agent's logo as src/host/logo.js draws it (logoFiles): a pattern on the path that only the
 * session ids of that agent match, and no ordinary file's path.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const fake = require('./fake-vscode');

const { vscode } = fake.create();
fake.install(vscode);
const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
const { COLORS } = require('../../src/host/logo');
const { uriOf } = require('../../src/host/agenttower-source');

const DRAWINGS = { opencode: 'images/sidebar.svg', claude: 'images/marks/claude.svg', codex: 'images/marks/codex.svg' };
const IDS = { opencode: 'ses_d834d5360ffe3IYmUIyBQ6DRZm', claude: '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b', codex: '01a27c92-c10f-7393-a6d9-ab770e434c5f' };
const langOf = (engine) => (pkg.contributes.languages || []).find((l) => l.id === `agentTower.chatTab.${engine}`);
/* A VS Code glob of `?`, `*` and plain characters, matched as VS Code matches a language's file name pattern that has a
   slash in it: against the whole path, lower-cased, neither wildcard crossing a slash. */
const globRe = (glob) => new RegExp(`^${glob.toLowerCase().split('').map((c) => (c === '*' ? '[^/]*' : c === '?' ? '[^/]' : c.replace(/[.+^${}()|[\]\\]/g, '\\$&'))).join('')}$`);
const matches = (engine, p) => (langOf(engine).filenamePatterns || []).some((g) => globRe(g).test(p.toLowerCase()));

test('each agent\'s chat tabs have a language named nowhere, with that agent\'s logo as its icon', () => {
  for (const engine of Object.keys(DRAWINGS)) {
    const lang = langOf(engine);
    assert.ok(lang, `${engine} has its language`);
    assert.deepStrictEqual(lang.aliases, [], 'with no name, so that it is not offered in Change Language Mode');
    assert.deepStrictEqual(lang.extensions, undefined, 'and no file extension');
    const drawing = fs.readFileSync(path.join(ROOT, DRAWINGS[engine]), 'utf8');
    for (const theme of ['light', 'dark']) {
      const file = path.join(REPO, lang.icon[theme]);
      assert.strictEqual(fs.readFileSync(file, 'utf8'), drawing.replace(/currentColor/g, COLORS[theme]),
        `${lang.icon[theme]} is ${DRAWINGS[engine]} in logo.js's ${theme} colour; write it again from that drawing when the drawing changes`);
    }
  }
});

test('the patterns take each agent\'s chat tab resources and nothing else', () => {
  for (const [engine, id] of Object.entries(IDS)) {
    for (const title of ['', 'Fix the build', 'a/b\\c path', 'Port the lexer to Rust and keep its tests', 'Notes.md']) {
      const p = uriOf(id, title).path;
      assert.deepStrictEqual(Object.keys(IDS).filter((e) => matches(e, p)), [engine], `${p} is taken by ${engine}'s language alone`);
    }
  }
  const files = ['/home/u/ses_project/notes.txt', '/ses_x', '/ses_x/a/b.txt', `/home/u/.claude/file-history/${IDS.claude}/a.js`,
    `/${IDS.claude}/a/b`, `/home/u/.codex/sessions/${IDS.codex}/x.jsonl`, '/c:/Users/u/ses_x/a.txt', `/${IDS.codex.toUpperCase()}x/a`];
  assert.deepStrictEqual(files.filter((p) => Object.keys(IDS).some((e) => matches(e, p))), [], 'no ordinary file\'s path is taken');
});
