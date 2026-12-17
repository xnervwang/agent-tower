// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's command menu filtered by words, against what Claude Code's panel lists for them: the
 * program's commands under Slash Commands beside the panel's actions that stand in for them, the actions found by
 * their own names and words only (a command's other names are for typing in full), the panel's words and sort
 * priorities; Report a problem under Support, out of a menu filtered after a slash; the shorter words the program
 * gives for a command's line in the menu (mapper.js commandsOf, media/chat.js panelRow); and the Slash commands dialog
 * that /skills opens with the skills first (media/claude-slash-dialog.js dialogGroups).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const SD = require('../../media/claude-slash-dialog.js');
const { commandsOf } = require('../../../src/engines/claude/mapper');

const ROOT = path.join(__dirname, '..', '..');
const PAGE_JS = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const EXTRAS_JS = fs.readFileSync(path.join(ROOT, 'media', 'claude-extras.js'), 'utf8');
const how = { agentName: 'Claude Code' };

/* The program's commands, as a Claude Code program lists some of them. */
const PROGRAM = [
  { name: 'compact', description: 'Free up context by summarizing the conversation so far' },
  { name: 'context', description: 'Show what fills the context window', menuDescription: 'Show current context usage' },
  { name: 'clear', description: 'Clear conversation history and free up context', aliases: ['reset'] },
  { name: 'model', description: 'Set the AI model for Claude Code' },
  { name: 'effort', description: "Set the model's effort level" },
  { name: 'status', description: 'Show version, account, model, MCP servers, and setup warnings' },
  { name: 'usage', description: "Show session cost, plan usage, and what's contributing to your limits", aliases: ['cost'] },
  { name: 'color', description: 'Set the prompt bar color for this session' },
  { name: 'code-review', description: 'Review the current diff, or a PR number/branch/path target, for correctness bugs', menuDescription: 'Review the current diff or a PR for bugs' },
  { name: 'config', description: 'Set a setting by key' },
  { name: 'rename', description: 'Rename the current conversation' },
  { name: 'recap', description: 'Generate a one-line session recap now' },
  { name: 'agents', description: 'Manage agent configurations' },
  { name: 'feedback', description: 'Send feedback to Anthropic or report a bug' },
];
/* The page's commands, as media/chat.js pageCommands and the host give them to a Claude Code page. */
const PAGE = [
  { name: 'new', description: 'Start a new Claude Code conversation' },
  { name: 'history', description: 'Open another conversation of this folder', aliases: ['resume', 'continue'] },
  { name: 'rewind', description: 'Go back to before one of your messages', aliases: ['checkpoint', 'undo'], over: true },
  { name: 'bookmarks', description: 'Show your bookmarked responses beside the session', over: true },
  { name: 'export', description: 'Save this conversation as Markdown', over: true, args: true },
  { name: 'clear', description: 'Start a new session', over: true, aliases: ['reset'] },
  { name: 'copy', description: 'Copy the last response to clipboard (/copy 2 for the one before)', over: true, args: true },
  { name: 'fork', description: 'Continue this session in a copy of it', args: true },
  { name: 'model', description: 'Choose the model', over: true, section: 'Model', trail: 'Opus 5.5' },
  { name: 'effort', description: 'Set how hard the model tries', over: true, section: 'Model' },
  { name: 'context', description: 'Show current context usage', over: true },
  { name: 'help', description: '', menuDescription: 'Browse slash commands', menuId: 'help-alias', sortPriority: 0, filterOnly: true, over: true },
  { name: 'status', description: 'Show version, account, model, MCP servers, and setup warnings', over: true },
  { name: 'usage', description: 'View account info and usage', over: true, bare: true },
  { name: 'mcp', description: 'Configure Model Context Protocol servers', over: true },
  { name: 'hooks', description: 'View and edit hooks', over: true },
  { name: 'memory', description: 'View and manage what Claude remembers about this project', over: true },
  { name: 'feedback', description: 'Send feedback to Anthropic or report a bug', over: true, aliases: ['bug'], args: true },
  { name: 'attach', description: 'Attach files or images' },
  { name: 'mention', description: 'Add a file from this project to your message' },
  { name: 'extension-settings', description: "Open Agent Tower's settings" },
  { name: 'docs', description: "Open Agent Tower's help" },
];
const rows = (q, o = {}) => C.slashItems(PROGRAM, PAGE, q, { ...how, afterSlash: true, ...o });
const sectionsOf = (list) => list.map((c) => c.section).filter((s, i, a) => a.indexOf(s) === i);
const named = (c) => (c.action ? c.label : `/${c.name}`);
const sectionRows = (list, section) => list.filter((c) => c.section === section).map(named);

test('/co: the slash commands first with /copy at their top, as the panel lists them, Session after them; Enter takes /copy', () => {
  const co = rows('co');
  assert.equal(named(co[0]), '/copy');
  assert.equal(sectionsOf(co)[0], 'Slash Commands');
  assert.ok(sectionsOf(co).indexOf('Session') > 0, 'Session comes after the slash commands: no other name of Resume session puts it first');
  assert.equal(C.slashLit(co, 'co', how), true);
  assert.deepEqual(C.slashEnter({ items: co, index: 0, query: 'co', fills: true }), { pick: 0 });
  assert.equal(co.some((c) => c.name === 'help'), false, "/help is not found by its line's words, which the panel does not search");
  assert.deepEqual(sectionRows(co, 'Session').slice(0, 1), ['Resume session'], 'the Session rows the panel lists for co, Resume session first');
});

test('/mo: the program\'s /model first, beside Switch model under Model', () => {
  const mo = rows('mo');
  assert.equal(named(mo[0]), '/model');
  assert.equal(sectionsOf(mo)[0], 'Slash Commands');
  assert.ok(sectionRows(mo, 'Model').includes('Switch model'));
  assert.ok(sectionRows(mo, 'Slash Commands').includes('/effort'), "the program's /effort beside Effort");
});

test('/re: Session first with Rewind, Resume session and Bookmarks in the panel\'s order, Mention file under Context by its words', () => {
  const re = rows('re');
  assert.equal(sectionsOf(re)[0], 'Session');
  assert.deepEqual(sectionRows(re, 'Session'), ['Rewind', 'Resume session', 'Bookmarks']);
  assert.deepEqual(sectionRows(re, 'Context'), ['Mention file from this project'], 'found by the panel\'s words, Reference a project file with @mention');
  assert.ok(sectionRows(re, 'Slash Commands').includes('/clear'), "the program's /clear, by its other name reset");
});

test('a command\'s other names are typed in full only: /resume and /continue still open Resume session, /undo is sent for the page to open Rewind', () => {
  for (const q of ['resume', 'continue']) {
    const items = rows(q);
    const at = items.findIndex((c) => c.label === 'Resume session');
    assert.ok(at >= 0, `/${q} lists Resume session`);
    assert.deepEqual(C.slashEnter({ items, index: -1, query: q, fills: true }), { pick: at });
  }
  assert.equal(rows('undo').some((c) => c.name === 'rewind'), false);
});

test('Report a problem is the last of Support with no words, as the panel lists it; filtered after a slash it is left out, in the menu\'s field without one it is found', () => {
  const all = C.slashItems(PROGRAM, PAGE, '', how);
  assert.deepEqual(sectionRows(all, 'Support'), ['Status', 'View help docs', 'Report a problem']);
  const rp = all.find((c) => c.label === 'Report a problem');
  assert.deepEqual([rp.action, rp.name, rp.page], ['report-problem', 'feedback', true], "it runs the host's /feedback");
  assert.equal(rows('rep').some((c) => c.label === 'Report a problem'), false, 'typed after the slash in the box');
  assert.equal(C.slashItems(PROGRAM, PAGE, 'rep', how).some((c) => c.label === 'Report a problem'), true, 'typed in the field of the menu the / button opens');
  assert.equal(C.slashItems(PROGRAM, PAGE, '', { agentName: 'OpenCode' }).some((c) => c.label === 'Report a problem'), false, "an OpenCode page's has none");
  assert.match(PAGE_JS, /const items = slashCommands\(slash\.query, text, true\);/, 'the box filters after a slash');
  assert.match(PAGE_JS, /slashCommands\(t\.query, input\.value, t\.slash === true\)/, 'the field after one typed there');
});

test("a command's line shows the program's words for the menu, else its description; the program's words go through the engine", () => {
  const ctx = rows('context').find((c) => c.name === 'context');
  assert.equal(ctx.description, 'Show current context usage', "the page's /context in the panel's words");
  const review = rows('code-review').find((c) => c.name === 'code-review');
  assert.equal(review.menuDescription, 'Review the current diff or a PR for bugs');
  assert.match(PAGE_JS, /matchDesc\(it\.name, it\.menuDescription \|\| it\.description, q\)/);
  assert.deepEqual(commandsOf([{ name: 'batch', description: 'Research and plan a large-scale change', menuDescription: ' Plan a large change ', aliases: ['b'] }, { name: 'plain', description: 'x', menuDescription: 3 }]),
    [{ name: 'batch', description: 'Research and plan a large-scale change', menuDescription: 'Plan a large change', aliases: ['b'] }, { name: 'plain', description: 'x' }]);
});

/* ---------- /skills ---------- */

const SKILLS = [
  { name: 'agent-work-plan:maintain', displayName: 'agent-work-plan:maintain', description: 'Keep the plan up to date', source: 'plugin', tokens: 196, state: 'on', lockedBy: 'plugin', advertised: true },
  { name: 'review', displayName: 'review', description: 'Review the diff', source: 'project', tokens: 812, state: 'name-only', advertised: true },
  { name: 'orphan', displayName: 'orphan', description: 'A skill no command stands for', source: 'user', tokens: 9, state: 'on', advertised: true },
];
const COMMANDS = [{ name: 'review', description: 'Review the current diff' }, { name: 'compact', description: 'Free up context', menuDescription: 'Summarize the conversation' },
  { name: 'agent-work-plan:maintain', description: '(agent-work-plan) Keep the plan up to date' }, { name: 'fork', description: 'Continue this session in a copy of it' }];

test('/skills: the skills under Skills, then the other commands under Other commands, each by name; one part with words typed or no skills', () => {
  const list = SD.dialogRows(COMMANDS, SKILLS, '');
  const parts = SD.dialogGroups(list, { skillsFirst: true });
  const name = (r) => (r.kind === 'command' ? `/${r.command.name}` : r.name);
  assert.deepEqual(parts.map((g) => [g.heading, g.rows.map(name)]), [
    ['Skills', ['/agent-work-plan:maintain', '/orphan', '/review']],
    ['Other commands', ['/compact', '/fork']]]);
  assert.deepEqual(SD.dialogGroups(list).map((g) => g.heading), [''], '/help and Customize open it as before');
  assert.deepEqual(SD.dialogGroups(SD.dialogRows(COMMANDS, SKILLS, 'rev'), { skillsFirst: true, query: 'rev' }).map((g) => g.heading), [''], 'words typed: one list');
  assert.deepEqual(SD.dialogGroups(SD.dialogRows(COMMANDS, [], ''), { skillsFirst: true }).map((g) => g.heading), [''], 'no skills: one list');
  assert.deepEqual(SD.dialogRows(COMMANDS, null, 'summarize').map(name), ['/compact'], "found by its line's words in the menu");
});

test('/skills opens the Slash commands dialog with the skills first, which asks for them as the Skills dialog did; that dialog is gone', () => {
  assert.match(EXTRAS_JS, /const OPENERS = Object\.freeze\(\{ tasks: 'openTasks', model: 'openModels', context: 'openContext', skills: 'openSkills' \}\);/);
  assert.match(PAGE_JS, /openSkills: \(\) => \{ if \(SD\) openAfterPick\(\(\) => SD\.open\(\{ skillsFirst: true \}\)\); \}/);
  assert.doesNotMatch(EXTRAS_JS, /function drawSkills\(/);
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'claude-slash-dialog.js'), 'utf8');
  assert.match(SRC, /if \(d\.skillsFirst\) post\(\{ type: 'claudeDialog', kind: 'skills', seq: d\.seq \}\);\n\s*else post\(\{ type: 'claudeDialog', kind: 'skills', seq: d\.seq, start: false \}\);/);
});
