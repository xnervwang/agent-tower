// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours a colour theme gives the kinds of code in Claude Code's request card (chat/src/host/claude-code-colors.js):
 * the theme found among the themes extensions contribute, its file read with the files it includes, the user's
 * customizations after them, what is read kept to the theme's extension, and the answer the page is sent.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../../src/host/claude-code-colors');

/* An extension folder contributing theme `id` from `files` ({ name: text }), its theme file the first of them. */
function themeExtension(id, files, label = '') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'code-colors-'));
  const ext = path.join(dir, 'ext');
  fs.mkdirSync(path.join(ext, 'themes'), { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(ext, name)), { recursive: true });
    fs.writeFileSync(path.join(ext, name), text);
  }
  const first = Object.keys(files)[0];
  return { dir, ext: { extensionPath: ext, packageJSON: { contributes: { themes: [{ id: id || undefined, label: label || id, path: `./${first}` }] } } } };
}
const config = (value) => ({ inspect: (k) => (k === 'tokenColorCustomizations' ? { globalValue: value } : undefined) });

test("a theme's colours come from its file and the files it includes, the theme's own rules over those it includes", async () => {
  const { ext } = themeExtension('Test Dark', {
    'themes/test.json': `{
      // the theme's own rules
      "include": "./base.json",
      "tokenColors": [
        { "scope": ["string", "comment"], "settings": { "foreground": "#aa0000" } },
        { "scope": "keyword.control, keyword", "settings": { "foreground": "#00aa00", }, },
      ],
    }`,
    'themes/base.json': `{
      "tokenColors": [
        { "scope": "string", "settings": { "foreground": "#111111" } },
        { "scope": "entity.name.function", "settings": { "foreground": "#222222" } },
        { "scope": "storage.modifier", "settings": { "fontStyle": "italic bold" } },
        { "scope": "constant.numeric", "settings": { "foreground": "not a colour" } },
        { "name": "a \\"quoted // not a comment, ]\\" name", "scope": "variable", "settings": { "foreground": "#333333" } }
      ]
    }`,
  });
  const r = await C.codeColors('Test Dark', [{ packageJSON: {} }, ext], config(undefined));
  assert.equal(r.colors.string, '#aa0000', 'the theme over what it includes');
  assert.equal(r.colors.comment, '#aa0000', 'comment.line takes the colour of comment');
  assert.equal(r.colors.control, '#00aa00');
  assert.equal(r.colors.keyword, '#00aa00', 'keyword.other takes the colour of keyword');
  assert.equal(r.colors.function, '#222222', 'and what only the included file colours');
  assert.equal(r.colors.variable, '#333333', 'a string with a comment mark and a bracket in it is read as it is');
  assert.equal(r.colors.number, null, 'a setting that is not a colour gives none');
  assert.equal(r.colors.type, null, 'a kind the theme does not colour is named, with no colour');
  assert.deepEqual(Object.keys(r.colors).sort(), Object.keys(C.KIND_SCOPES).sort(), 'every kind is named once the theme is found');
  assert.equal(r.boldKeywords, true, 'its modifiers are bold');
});

test("a theme is found by its id, else by its label; one not found gives only what the user's customizations colour", async () => {
  const { ext } = themeExtension('', { 'themes/t.json': '{ "tokenColors": [{ "scope": "string", "settings": { "foreground": "#123456" } }] }' }, 'Only A Label');
  assert.equal((await C.codeColors('Only A Label', [ext], null)).colors.string, '#123456');
  const none = await C.codeColors('Not Installed', [ext], config({ strings: '#abcdef', comments: { foreground: '#fedcba' } }));
  assert.deepEqual(none, { colors: { string: '#abcdef', regexp: '#abcdef', comment: '#fedcba' }, boldKeywords: false },
    'a regular expression, a kind of string, takes the colour of strings');
  assert.deepEqual(await C.codeColors('', [ext], null), { colors: {}, boldKeywords: false });
});

test("the user's editor.tokenColorCustomizations go over the theme, those for every theme and then those naming it", async () => {
  const { ext } = themeExtension('Monokai', { 'themes/m.json': '{ "tokenColors": [{ "scope": "string", "settings": { "foreground": "#e6db74" } }, { "scope": "comment", "settings": { "foreground": "#75715e" } }] }' });
  const value = {
    comments: '#010101',
    '[Monokai]': { comments: '#020202', textMateRules: [{ scope: 'entity.name.function', settings: { foreground: '#030303' } }] },
    '[Other]': { strings: '#040404' },
    '[Mono*]': { keywords: '#050505' },
  };
  const r = await C.codeColors('Monokai', [ext], config(value));
  assert.equal(r.colors.comment, '#020202', 'the section naming the theme goes last');
  assert.equal(r.colors.function, '#030303');
  assert.equal(r.colors.string, '#e6db74', 'a section naming another theme does nothing');
  assert.equal(r.colors.control, '#050505', 'a name with * at its end names the themes it starts');
  assert.equal(C.namesTheme('[*Dark*]', 'Solarized Dark Pro'), true);
  assert.equal(C.namesTheme('[*Light]', 'Solarized Light'), true);
  assert.equal(C.namesTheme('[One][Monokai]', 'Monokai'), true);
  assert.equal(C.namesTheme('Monokai', 'Monokai'), false);
});

test("what is read stays in the theme's extension, is not too large, and its includes end", async () => {
  const outside = themeExtension('Out', { 'themes/o.json': '{ "include": "../../evil.json", "tokenColors": [{ "scope": "string", "settings": { "foreground": "#123123" } }] }' });
  fs.writeFileSync(path.join(outside.dir, 'evil.json'), '{ "tokenColors": [] }');
  assert.equal((await C.codeColors('Out', [outside.ext], null)).colors.string, undefined, 'a file it includes from outside its folder: the theme is not read');
  const big = themeExtension('Big', { 'themes/b.json': `{ "tokenColors": [], "pad": "${'x'.repeat(C.FILE_MAX)}" }` });
  assert.deepEqual(await C.codeColors('Big', [big.ext], null), { colors: {}, boldKeywords: false }, 'a file over FILE_MAX bytes is not read');
  const loop = themeExtension('Loop', { 'themes/l.json': '{ "include": "./l.json", "tokenColors": [{ "scope": "string", "settings": { "foreground": "#456456" } }] }' });
  assert.deepEqual(await C.codeColors('Loop', [loop.ext], null), { colors: {}, boldKeywords: false }, `a file that includes itself stops after ${C.INCLUDES} files`);
  const broken = themeExtension('Broken', { 'themes/x.json': '{ not json' });
  const r = await C.codeColors('Broken', [broken.ext], null);
  assert.deepEqual(r, { colors: {}, boldKeywords: false }, 'a file that is not JSON gives no rules');
  const gone = { extensionPath: path.join(os.tmpdir(), 'no-such-extension-folder'), packageJSON: { contributes: { themes: [{ id: 'Gone', path: './t.json' }] } } };
  assert.deepEqual(await C.codeColors('Gone', [gone], null), { colors: {}, boldKeywords: false }, 'an extension folder that is not there never rejects');
});

test('JSON with comments and commas before closing brackets is read as the theme files have it', () => {
  assert.deepEqual(C.parseLoose('{ /* a */ "a": [1, 2, ], // b\n "b": "x // y, ]", }'), { a: [1, 2], b: 'x // y, ]' });
  assert.equal(C.parseLoose('{ "a": '), undefined);
  assert.equal(C.lookup(new Map([['string', 1]]), 'string.quoted.double'), 1);
  assert.equal(C.lookup(new Map([['string.quoted', 2], ['string', 1]]), 'string.quoted'), 2);
  assert.equal(C.lookup(new Map(), 'string'), undefined);
});

test("the page's ask is answered with its number, from the theme workbench.colorTheme names when the page names none", async () => {
  const { ext } = themeExtension('Picked', { 'themes/p.json': '{ "tokenColors": [{ "scope": "string", "settings": { "foreground": "#0a0a0a" } }] }' });
  const vscode = {
    extensions: { all: [ext] },
    workspace: { getConfiguration: (s) => (s === 'workbench' ? { get: (k) => (k === 'colorTheme' ? 'Picked' : undefined) } : config({})) },
  };
  const sent = [];
  await C.answer(vscode, { type: 'codeColors', themeId: '', ask: 3 }, (m) => sent.push(m));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].type, 'codeColors');
  assert.equal(sent[0].ask, 3);
  assert.equal(sent[0].colors.string, '#0a0a0a');
  const bare = [];
  await C.answer({}, { type: 'codeColors', themeId: 'Picked', ask: 'x' }, (m) => bare.push(m));
  assert.deepEqual(bare, [{ type: 'codeColors', ask: 0, colors: {}, boldKeywords: false }], 'without the editor to read, an answer with no colours');
});
