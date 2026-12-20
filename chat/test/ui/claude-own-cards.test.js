// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the request cards that Claude Code's panel words in its own way, and for what is left of a card once it is
 * answered, in the panel's new look:
 * - the cards for Grep, Glob, Search and Skill (media/claude-search-card.js, chat.js);
 * - the row that marks the end of the box of a request's fields (claude-box-cap.js, claude-input-box.js IB.endOf and
 *   .css);
 * - an answered request, which leaves no row on a Claude Code page (chat.js);
 * - an MCP server's form and link cards, whose answers sit side by side and which leave no row once answered
 *   (claude-extras.js and .css);
 * - a plan's second answer, 4px in from its right end (claude-look.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const SC = require(path.join(ROOT, 'media', 'claude-search-card.js'));
const IB = require(path.join(ROOT, 'media', 'claude-input-box.js'));
const M = require(path.join(REPO, 'src', 'engines', 'claude', 'mapper.js'));
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const PAGE = chatText.script();
const BOX_CAP = read('claude-box-cap.js');
const EXTRAS = read('claude-extras.js');
const EXTRAS_CSS = read('claude-extras.css');
const INPUT_CSS = read('claude-input-box.css');
const SEARCH_CSS = read('claude-search-card.css');
const LOOK = read('claude-look.css');

const ask = (tool, input, o, kind = 'other') => SC.ask({ kind, tool, input }, o);

test('the cards of a grep and a search are headed by the folder they search, and their box lists what they search with', () => {
  assert.deepEqual(ask('Grep', { pattern: '^root', path: '/etc', glob: 'passwd', type: 'txt', output_mode: 'content' }, {}, 'read-outside'),
    { label: 'Allow grep in', place: '/etc', inputs: { Pattern: '^root', Glob: 'passwd', Type: 'txt' }, note: '', about: '' });
  assert.deepEqual(ask('Grep', { pattern: 'x' }), { label: 'Allow this grep command', place: '', inputs: { Pattern: 'x', Glob: undefined, Type: undefined }, note: '', about: '' });
  assert.equal(ask('Search', { pattern: 'x', path: '/w/src' }).label, 'Allow searching in');
  assert.equal(ask('Search', { pattern: 'x' }).label, 'Allow this search');
  /* An invisible character is shown as its code point. */
  assert.equal(ask('Grep', { pattern: 'x', path: '/w/a\u2066b' }).place, '/w/a<U+2066>b');
});

test("a glob is headed by its absolute pattern's folder, else its path; its box shows the path where the title cannot", () => {
  const glob = (input, win = false) => ask('Glob', input, { win });
  assert.deepEqual(glob({ pattern: '/etc/*.conf' }), { label: 'Allow glob search in', place: '/etc', inputs: { Pattern: '/etc/*.conf', Path: undefined }, note: '', about: '' });
  assert.equal(glob({ pattern: '/etc/hosts' }).place, '/etc', 'a pattern with no wildcard names a file, and the title shows that file\'s folder');
  assert.equal(glob({ pattern: '/srv/a/../b/**/*.js' }).place, '/srv/b', '".." takes off the name before it');
  assert.equal(glob({ pattern: '/w/a/../b/**/*.js' }).place, '', 'one that climbs out of a one-letter root names no folder');
  assert.equal(glob({ pattern: '/*.txt' }).place, '/');
  assert.deepEqual([glob({ pattern: 'src/**/*.js', path: '/w/app' }).label, glob({ pattern: 'src/**/*.js', path: '/w/app' }).place], ['Allow glob search in', '/w/app']);
  assert.deepEqual(glob({ pattern: 'src/*.js' }), { label: 'Allow this glob command', place: '', inputs: { Pattern: 'src/*.js', Path: undefined }, note: '', about: '' });
  /* A Windows pattern on another system, or a pattern given with its own path, puts no folder in the title; the path
     goes in the box. */
  assert.deepEqual(glob({ pattern: 'C:\\x\\*.txt', path: '/w' }), { label: 'Allow this glob command', place: '', inputs: { Pattern: 'C:\\x\\*.txt', Path: '/w' }, note: '', about: '' });
  assert.equal(glob({ pattern: 'C:\\x\\*.txt' }, true).place, 'C:\\x');
  assert.equal(glob({ pattern: '\\\\srv\\share\\a\\*.txt' }, true).place, '\\\\srv\\share\\a');
  assert.equal(SC.globFolder({ pattern: '//x/*.txt' }, false), '', 'two slashes at the start name no folder');
  assert.equal(SC.globFolder({ pattern: 'a/*.txt' }, false), undefined);
});

test("a skill's card is headed by its name, says what the skill may use, gives its own description and puts its arguments in a box", () => {
  const commands = [{ name: 'tidy', description: 'Tidies the notes folder by sorting its files. (project)' }];
  assert.deepEqual(ask('Skill', { skill: '/tidy', args: 'notes first' }, { commands }),
    { label: 'Use skill', place: '/tidy', inputs: { Arguments: 'notes first' }, note: SC.SKILL_NOTE, about: commands[0].description });
  assert.equal(SC.SKILL_NOTE, 'Claude may use instructions, code, or files from this skill.');
  assert.deepEqual([ask('Skill', { skill: 'other' }, { commands }).about, ask('Skill', { skill: 'other' }, { commands }).inputs], ['', null]);
  assert.equal(ask('Bash', { command: 'ls' }), null);
  assert.equal(SC.ask({ kind: 'command', tool: 'Grep', input: { pattern: 'x' } }), null);
});

test("the title's folder may wrap where a name on the card does; a skill's name is kept whole", () => {
  const doc = { createTextNode: (t) => ({ t }), createElement: (n) => ({ n, setAttribute() {} }) };
  const nodes = SC.placeNodes(doc, '/w/own-cards_outside');
  assert.ok(nodes.some((x) => x.n === 'wbr') && nodes.filter((x) => x.t).map((x) => x.t).join('') === '/w/own-cards_outside');
  assert.deepEqual(SC.placeNodes(doc, '/tidy', true).map((x) => x.t), ['/tidy']);
});

test('the engine gives a search outside the folder its input, and the page draws its card', () => {
  const grep = M.permissionOf({ subtype: 'can_use_tool', tool_name: 'Grep', input: { pattern: 'x', path: '/etc' }, blocked_path: '/etc' });
  assert.deepEqual([grep.kind, grep.path, grep.input], ['read-outside', '/etc', { pattern: 'x', path: '/etc' }]);
  const glob = M.permissionOf({ subtype: 'can_use_tool', tool_name: 'Glob', input: { pattern: '/etc/*.conf' }, blocked_path: '/etc' });
  assert.deepEqual([glob.kind, glob.input], ['read-outside', { pattern: '/etc/*.conf' }]);
  const reading = M.permissionOf({ subtype: 'can_use_tool', tool_name: 'Read', input: { file_path: '/etc/hosts' }, blocked_path: '/etc' });
  assert.deepEqual([reading.kind, reading.input], ['read-outside', undefined], "a Read has its own card (readCard in claude-request-card.js)");
  const skill = M.permissionOf({ subtype: 'can_use_tool', tool_name: 'Skill', input: { skill: 'tidy', args: 'a' } });
  assert.deepEqual([skill.kind, skill.input], ['other', { skill: 'tidy', args: 'a' }]);
  assert.match(PAGE, /else if \(SC && \(searchAsk = SC\.ask\(req, \{ win: winCwds\.length > 0, commands \}\)\)\) \{\s*Object\.assign\(lines, \{ label: searchAsk\.label, tool: searchAsk\.place \? `\$\{searchAsk\.place\}\?` : '', file: searchAsk\.place, what: '', detail: '' \}\);\s*\}\s*else if \(mcpAsk\)/);
  assert.match(PAGE, /const ownInputs = !!IB && NEW_LOOK && !decided && !boxes && searchAsk \? searchAsk\.inputs : null;/);
  assert.match(PAGE, /if \(ownInputs\) IB\.paint\(document, entry\.detail, ownInputs, entry\.inputsCaution\);\s*else IB\.paint\(document, entry\.detail, req\.input, entry\.inputsCaution\);/);
  assert.match(PAGE, /entry\.path\.hidden = !req\.path \|\| \(req\.summary \|\| ''\)\.includes\(req\.path\) \|\| !!searchAsk;/);
  assert.match(PAGE, /entry\.detail\.before\(entry\.skillNote, entry\.skillAbout\);/);
  assert.ok(at('claude-search-card.js') > at('claude-name-breaks.js') && at('claude-search-card.js') > at('claude-grant-words.js') && at('claude-search-card.js') < at('chat.js'));
  assert.ok(at('claude-search-card.css') > at('claude-input-box.css'));
  assert.match(SEARCH_CSS, /> :is\(\.cc-skill-note, \.cc-skill-about\) \{\s*margin: 0 0 6px;\s*font-size: var\(--vscode-chat-font-size, 13px\);\s*line-height: 1\.45;\s*color: var\(--cc-quiet\);/);
  assert.match(SEARCH_CSS, /> \.cc-skill-about \{\s*min-height: 1\.5em;\s*margin-bottom: 4px;/);
});

test("the end row of a request's fields box shows the last value when that value has rows of its own", () => {
  assert.equal(IB.endOf({ title: 'Q3', text: 'a\nb\nc' }), 'a\nb\nc');
  assert.equal(IB.endOf({ title: 'Q3' }), undefined, 'a field of one row');
  assert.equal(IB.endOf({ items: Array.from({ length: 40 }, (_, i) => `item number ${i}`) }), undefined, "a value that is not a string");
  assert.equal(IB.endOf({ text: 'a\nb', command: 'ls' }), 'a\nb', 'command comes first, then the other fields');
  assert.equal(IB.endOf({}), undefined);
  /* The fields' box is capped the way a change's box is: each field's row counts as a line, and so does each line of a
     field that has rows of its own. */
  assert.match(BOX_CAP, /const INPUT_LINES = ':scope > \.cc-inputs-list > \.cc-input-row, :scope > \.cc-inputs-list > \.cc-input-rows \.cc-input-line';/);
  assert.match(BOX_CAP, /const END_WORDS = 'End of text';/);
  assert.match(BOX_CAP, /const fields = list \? null : card\.querySelector\(':scope > \.perm-detail\.cc-inputs:not\(\[hidden\]\)'\);/);
  assert.match(BOX_CAP, /s\.row = el\('div', s\.inputs \? 'box-row cc-inputs-row' : 'box-row'\);/);
  assert.match(BOX_CAP, /const pieces = text === null \? \[\] : C\.endLines\(text, width\);/);
  assert.match(PAGE, /window\.ClaudeBoxCap\.endOf\(entry\.el, inputs \|\| ownInputs \? IB\.endOf\(ownInputs \|\| req\.input\) : undefined\);\n {2}\}\n/, "the panel look's hook (fieldsBoxEnd)");
  assert.match(PAGE, /const boxEnd = hook\('fieldsBoxEnd'\);\n\s*if \(boxEnd\) boxEnd\(entry, inputs, ownInputs, req\);\n\s*if \(window\.ClaudeBoxCap\) window\.ClaudeBoxCap\.paint\(entry\.el, document\);/);
  assert.match(BOX_CAP, /s\.endText = s\.inputs && ends\.has\(card\) \? ends\.get\(card\) : null;/);
  assert.match(INPUT_CSS, /\.perm-detail\.cc-inputs:has\(\+ \.box-row:not\(\[hidden\]\)\) \{\s*margin-bottom: -1px;\s*border-bottom-left-radius: 0;\s*border-bottom-right-radius: 0;/);
  assert.doesNotMatch(INPUT_CSS, /\.box-row\.cc-inputs-row \{\s*border-color: transparent;/, "the row keeps the box edge's colour, as the panel's does");
  assert.match(INPUT_CSS, /> \.box-row\.cc-inputs-row:not\(\[hidden\]\) \{\s*display: grid;\s*grid-template-columns: fit-content\(100%\) minmax\(0, 1fr\);\s*align-items: last baseline;/);
  assert.match(INPUT_CSS, /> \.box-row\.cc-inputs-row > \.cmd-end \{\s*color: var\(--at-fg\);\s*font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* \.9\);/);
});

test('an answered request leaves no row on a Claude Code page; any other page keeps a row for a request whose call has none', () => {
  assert.match(PAGE, /const answeredGoes = hook\('answeredCardGoes'\);\n\s*if \(decided && answeredGoes\) answeredGoes\(entry\);/);
  assert.match(PAGE, /function answeredCardGoes\(entry\) \{\n\s*entry\.el\.hidden = true;/);
  assert.equal(pageHook({ AGENT: 'OpenCode' })('answeredCardGoes'), null, 'a Claude Code page\'s hook, not an OpenCode page\'s');
  assert.match(PAGE, /entry\.el\.hidden = decided && \(item\.decision === 'allowOnce' \|\| item\.decision === 'allowSession' \|\| \(!!item\.toolItem && nodes\.has\(item\.toolItem\)\)\);/);
});

test("an MCP server's form and link: their answers side by side, and the card gone once answered", () => {
  const fill = EXTRAS.slice(EXTRAS.indexOf('function fillMcp('), EXTRAS.indexOf('function fillMcp(') + 400);
  assert.match(fill, /entry\.el\.classList\.add\('cl-mcp-card'\);\s*entry\.el\.classList\.toggle\('settled', settled\);\s*entry\.el\.hidden = settled;/);
  const rule = (sel) => { const i = EXTRAS_CSS.indexOf(`${sel} {`); assert.ok(i >= 0, sel); return EXTRAS_CSS.slice(i, EXTRAS_CSS.indexOf('}', i)); };
  const row = rule('body[data-look="panel"] .permission.cl-mcp-card:not(.settled) > .perm-actions');
  for (const d of ['flex-direction: row;', 'flex-wrap: wrap;', 'gap: 8px;', 'margin-top: 2px;', 'padding: 6px 0 11px;']) assert.ok(row.includes(d), d);
  const button = rule('body[data-look="panel"] .permission.cl-mcp-card:not(.settled) > .perm-actions > button');
  for (const d of ['flex: none;', 'width: auto;', 'min-width: 7em;', 'min-height: 28px;', 'padding: 4px 12px;', 'border: 1px solid var(--at-hairline-strong);', 'border-radius: 4px;',
    'background: var(--at-fill-control);', 'color: var(--at-fg);', 'line-height: normal;']) assert.ok(button.includes(d), d);
  const first = rule('body[data-look="panel"] .permission.cl-mcp-card:not(.settled) > .perm-actions > button:first-child');
  for (const d of ['border-color: var(--cc-main-button-border);', 'background: var(--at-main-button-fill);', 'color: var(--at-main-button-text);']) assert.ok(first.includes(d), d);
  assert.ok(rule('body.vscode-light[data-look="panel"] .permission.cl-mcp-card:not(.settled) > .perm-actions > button:not(:first-child)').includes('background: var(--at-raised);'),
    "in a light theme the other buttons sit on the card's raised ground");
  /* The card has a class of its own because ".cl-mcp" is the group of MCP servers in the list of what loaded. */
  assert.doesNotMatch(EXTRAS, /classList\.add\('cl-mcp'\)/);
});

test("a plan's second answer keeps 4px at its right end, as a request's second answer does", () => {
  assert.match(LOOK, /body\[data-agent="Claude Code"\]\[data-look="panel"\] \.permission:not\(\.settled\) \.perm-actions > button\[data-decision="acceptManual"\] \{\s*padding-right: 4px;/);
});

test('claude-search-card.js and .css hold no invisible or direction-changing characters', () => {
  for (const f of ['claude-search-card.js', 'claude-search-card.css']) {
    assert.doesNotMatch(read(f), /[\u061C\u200B-\u200F\u202A-\u202E\u2066-\u2069\u2028\u2029\uFEFF]/, f);
  }
});
