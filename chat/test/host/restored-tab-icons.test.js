// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The icons of chat tabs VS Code restored and has not shown since. Until a tab's page is made, VS Code draws it with the
 * icon it saved with the tab, or, for a tab saved without one (one never shown since it opened), with the file icon
 * theme's icon for the tab's resource, which goes by the language VS Code guesses from the resource's path. package.json
 * gives each agent's chat tab resources (agenttowerchat-session:/<session id>/<name>) a language of their own, named
 * nowhere, whose icon is the icon src/host/logo.js draws for that agent's stopped tab (tabDrawings), so that a tab looks
 * the same before its page is made as after: the agents' official logos packed with Agent Tower. Its file name pattern is one on the path that only the session ids of that agent match, and no
 * ordinary file's path.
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
const { tabDrawings } = require('../../src/host/logo');
const { uriOf } = require('../../src/host/agenttower-source');

const ENGINES = ['opencode', 'claude', 'codex'];
const IDS = { opencode: 'ses_d834d0000ffeFakeSession002', claude: '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b', codex: '01a2fa4e-0000-7000-8000-000000000002' };
const langOf = (engine) => (pkg.contributes.languages || []).find((l) => l.id === `agentTower.chatTab.${engine}`);
/* A VS Code glob of `?`, `*` and plain characters, matched as VS Code matches a language's file name pattern that has a
   slash in it: against the whole path, lower-cased, neither wildcard crossing a slash. */
const globRe = (glob) => new RegExp(`^${glob.toLowerCase().split('').map((c) => (c === '*' ? '[^/]*' : c === '?' ? '[^/]' : c.replace(/[.+^${}()|[\]\\]/g, '\\$&'))).join('')}$`);
const matches = (engine, p) => (langOf(engine).filenamePatterns || []).some((g) => globRe(g).test(p.toLowerCase()));

test('each agent\'s chat tabs have a language named nowhere, with the icon of that agent\'s stopped tab as its icon', () => {
  const read = (f) => fs.readFileSync(path.join(REPO, f), 'utf8');
  for (const engine of ENGINES) {
    const lang = langOf(engine);
    assert.ok(lang, `${engine} has its language`);
    assert.deepStrictEqual(lang.aliases, [], 'with no name, so that it is not offered in Change Language Mode');
    assert.deepStrictEqual(lang.extensions, undefined, 'and no file extension');
    const drawn = tabDrawings(ROOT, engine);
    for (const theme of ['light', 'dark']) {
      assert.strictEqual(read(lang.icon[theme]), drawn.stopped[theme],
        `${lang.icon[theme]} is what logo.js draws for a stopped ${engine} tab in a ${theme} theme; write it again from that drawing when the drawing changes`);
    }
  }
  /* They are the official logos packed with Agent Tower, with no dot: Claude Code's in both themes, Codex's as it is in a
     light theme and in white in a dark one, OpenCode's file of each theme set in the 24-unit box. */
  const logo = (engine) => read(`chat/images/logos/${engine}.svg`);
  const icon = (engine, theme) => read(langOf(engine).icon[theme]);
  assert.strictEqual(icon('claude', 'light'), logo('claude'));
  assert.strictEqual(icon('claude', 'dark'), logo('claude'));
  assert.strictEqual(icon('codex', 'light'), logo('codex'));
  assert.strictEqual(icon('codex', 'dark'), logo('codex').replace(/fill="black"/g, 'fill="white"'));
  for (const theme of ['light', 'dark']) {
    const file = logo(`opencode-${theme}`);
    const inside = file.slice(file.indexOf('>') + 1, file.lastIndexOf('</svg>'));
    assert.strictEqual(icon('opencode', theme), `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><svg width="24" height="24" viewBox="0 0 240 300" fill="none">${inside}</svg></svg>`);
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
