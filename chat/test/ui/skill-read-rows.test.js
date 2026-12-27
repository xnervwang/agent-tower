// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows that say which skill a turn loaded where the agent loads one by reading its SKILL.md: on a Codex page a
 * command Codex read as reading a skill's SKILL.md is "Read <skill> skill", "Reading <skill> skill" on its Focus view
 * line while it runs, as Codex's panel words it (media/agent-own.js codexSkillOf, codexSkillName, codexSkillRead,
 * callHead; media/codex-timeline.js focusWords); on an Antigravity page agy's read of a skill's SKILL.md is the skill's
 * row, "Skill" and its name, as a Claude Code page heads a call of its Skill tool (agySkillOf, agySkillRow; an
 * Antigravity page's ownCallRow, media/claude-chat.js skillCallRow, which media/chat.js asks for each call's row).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const O = require('../../media/agent-own.js');
const CT = require('../../media/codex-timeline.js');
const chatText = require('./page-text');

const PAGE = chatText.script();
const PANEL = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'claude-chat.js'), 'utf8');
const T = 1700000000000;
const HOME = '/home/someone';

test('a file of a skill Codex reads is found by where Codex keeps skills, as Codex\'s panel finds it', () => {
  const of = (p, cwd) => O.codexSkillOf(p, cwd);
  assert.deepEqual(of(`${HOME}/.agents/skills/release-notes/SKILL.md`), { id: 'release-notes', plugin: null, system: false, definition: true });
  assert.deepEqual(of(`${HOME}/.codex/skills/release-notes/SKILL.md`), { id: 'release-notes', plugin: null, system: false, definition: true });
  assert.deepEqual(of(`${HOME}/.codex/skills/.system/internal-knowledge/SKILL.md`), { id: 'internal-knowledge', plugin: null, system: true, definition: true });
  assert.deepEqual(of(`${HOME}/.codex/skills/_import/pdf-tools/SKILL.md`), { id: 'pdf-tools', plugin: null, system: false, definition: true });
  assert.deepEqual(of(`${HOME}/.codex/skills/pdf-tools/scripts/fill.py`), { id: 'pdf-tools', plugin: null, system: false, definition: false },
    'another file of the skill is the skill\'s but not its SKILL.md');
  assert.deepEqual(of('.agents/skills/group/deploy-check/SKILL.md', '/work/app'), { id: 'deploy-check', plugin: null, system: false, definition: true },
    'a relative path is read from the folder the command ran in, and a skill in a folder of skills is named by its own folder');
  assert.deepEqual(of(`${HOME}/.codex/plugins/cache/curated/github/1.2.0/skills/fix-ci/SKILL.md`), { id: 'fix-ci', plugin: 'github', system: false, definition: true });
  assert.deepEqual(of(`${HOME}/.codex/plugins/notes-kit/SKILL.md`), { id: 'notes-kit', plugin: 'notes-kit', system: false, definition: true },
    'a plugin with its SKILL.md right in its folder is a skill named for the plugin');
  assert.deepEqual(of('C:\\Users\\someone\\.agents\\skills\\pdf_tools\\SKILL.md'), { id: 'pdf_tools', plugin: null, system: false, definition: true });
  assert.equal(of(`${HOME}/notes/SKILL.md`), null, 'a SKILL.md outside a skills folder is no skill');
  assert.equal(of(`${HOME}/repo/skills/release-notes/SKILL.md`), null, 'nor one in a skills folder Codex does not read');
  assert.equal(of(`${HOME}/.codex/plugins/notes-kit/README.md`), null);
});

test('a skill is named in Codex\'s words for it', () => {
  assert.equal(O.codexSkillName('release-notes'), 'Release Notes');
  assert.equal(O.codexSkillName('gh_cli_tools'), 'GH CLI Tools', 'short forms in capitals');
  assert.equal(O.codexSkillName('github:review-prs-and-apis'), 'GitHub: Review PRs and APIs', 'names as their makers write them, small words in lower case');
  assert.deepEqual(O.codexSkillRead({ type: 'read', path: `${HOME}/.codex/skills/.system/internal-knowledge/SKILL.md` }),
    { live: 'Reading Internal Knowledge', done: 'Read Internal Knowledge skill', name: 'Internal Knowledge' });
  assert.equal(O.codexSkillRead({ type: 'read', path: `${HOME}/.codex/skills/pdf-tools/scripts/fill.py` }), null);
  assert.equal(O.codexSkillRead({ type: 'search', path: `${HOME}/.agents/skills/release-notes/SKILL.md` }), null);
});

function codex(events) {
  const s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  return vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: T }, ...events], s, T);
}
const readCall = (id, file, cwd, done = true) => [
  { type: 'toolCall', id, name: 'shell', input: { command: `sed -n 1,200p ${file}`, cwd, commandActions: [{ type: 'read', command: `sed -n 1,200p ${file}`, name: 'SKILL.md', path: file }] }, at: T + 1 },
  ...(done ? [{ type: 'toolResult', id, content: '---\nname: release-notes\n---\n', isError: false, at: T + 2 }] : []),
];

test('on a Codex page the row of a command that reads a skill\'s SKILL.md names the skill', () => {
  const s = codex([...readCall('c1', `${HOME}/.agents/skills/release-notes/SKILL.md`, '/work/app'),
    ...readCall('c2', '.agents/skills/deploy-check/SKILL.md', '/work/app'),
    ...readCall('c3', '/work/app/src/notes.md', '/work/app')]);
  const [skill, relative, plain] = s.items.filter((i) => i.kind === 'tool');
  assert.deepEqual(O.callHead(skill), { name: 'Read', summary: 'Release Notes skill' });
  assert.deepEqual(O.callHead(relative), { name: 'Read', summary: 'Deploy Check skill' }, 'a relative path, from the folder the command ran in');
  assert.deepEqual(O.callHead(plain), { name: 'Read', summary: '/work/app/src/notes.md' }, 'any other file keeps its path');
  assert.deepEqual(skill.file, { path: `${HOME}/.agents/skills/release-notes/SKILL.md` }, 'the row still links the file it read');
  assert.deepEqual(O.callHead({ input: JSON.stringify({ cwd: '/work/app' }), actions: [{ type: 'read', path: '.codex/skills/pdf-tools/SKILL.md' }, { type: 'search', query: 'fill', path: 'src' }] }),
    { name: 'Explored', summary: 'read PDF Tools skill, searched for fill in src' });
});

test('on a Codex page Focus view says which skill a step reads, while it runs and once done', () => {
  const s = codex(readCall('c1', `${HOME}/.agents/skills/release-notes/SKILL.md`, '/work/app'));
  const [done] = s.items.filter((i) => i.kind === 'tool');
  assert.equal(CT.focusWords('k', [done]).text, 'Read Release Notes skill');
  const running = codex(readCall('c2', `${HOME}/.agents/skills/release-notes/SKILL.md`, '/work/app', false)).items.filter((i) => i.kind === 'tool');
  assert.equal(CT.focusWords('k', running).text, 'Reading Release Notes skill');
  const knowledge = codex(readCall('c3', `${HOME}/.codex/skills/.system/internal-knowledge/SKILL.md`, '/work/app', false)).items.filter((i) => i.kind === 'tool');
  assert.equal(CT.focusWords('k', knowledge).text, 'Reading Internal Knowledge');
  const other = codex(readCall('c4', '/work/app/src/notes.md', '/work/app')).items.filter((i) => i.kind === 'tool');
  assert.equal(CT.focusWords('k', other).text, 'Read /work/app/src/notes.md', 'a read of any other file keeps its words');
});

test('a SKILL.md agy reads is a skill by the folders Antigravity reads skills from', () => {
  for (const at of [`${HOME}/.agents/skills`, '/work/app/.agents/skills', '/work/app/.agent/skills', `${HOME}/.gemini/config/skills`,
    `${HOME}/.gemini/config/plugins/notes-kit/skills`, `${HOME}/.gemini/antigravity-cli/skills`, `${HOME}/.gemini/skills`]) {
    assert.equal(O.agySkillOf(`${at}/release-notes/SKILL.md`), 'release-notes', at);
  }
  assert.equal(O.agySkillOf(`${HOME}/.gemini/skills/release-notes/1.0.0/SKILL.md`), 'release-notes', 'a version folder of a skill');
  assert.equal(O.agySkillOf('C:\\Users\\someone\\.gemini\\config\\skills\\Release-Notes\\SKILL.md'), 'Release-Notes', 'the folder\'s own name');
  assert.equal(O.agySkillOf(`${HOME}/repo/skills/release-notes/SKILL.md`), '', 'a skills folder agy does not read');
  assert.equal(O.agySkillOf(`${HOME}/.agents/skills/release-notes/notes.md`), '', 'another file of a skill');
  assert.equal(O.agySkillOf(`${HOME}/.agents/skills/SKILL.md`), '');
});

function antigravity(events) {
  const s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'antigravity' });
  return vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: T }, ...events], s, T);
}

test('on an Antigravity page agy\'s read of a skill\'s SKILL.md is the skill\'s row, as a Claude Code page heads a Skill call', () => {
  const s = antigravity([
    { type: 'toolCall', id: 'a1', name: 'read', input: { path: `${HOME}/.agents/skills/release-notes/SKILL.md` }, at: T + 1 },
    { type: 'toolResult', id: 'a1', content: '---\nname: release-notes\n---\n', isError: false, display: { title: 'Read SKILL.md', kind: 'read' }, at: T + 2 },
    { type: 'toolCall', id: 'a2', name: 'view_file', input: { AbsolutePath: `${HOME}/.gemini/config/skills/deploy-check/SKILL.md` }, at: T + 3 },
    { type: 'toolCall', id: 'a3', name: 'read', input: { path: '/work/app/README.md' }, at: T + 4 },
    { type: 'toolCall', id: 'a4', name: 'edit', input: { path: `${HOME}/.agents/skills/release-notes/SKILL.md`, oldString: 'a', newString: 'b' }, at: T + 5 },
  ]);
  const [read, viewed, plain, edit] = s.items.filter((i) => i.kind === 'tool');
  assert.deepEqual(O.agySkillRow(read), { name: 'Skill', summary: 'release-notes', skill: 'release-notes' });
  assert.deepEqual(O.agySkillRow(viewed), { name: 'Skill', summary: 'deploy-check', skill: 'deploy-check' }, 'agy\'s own read call, its path in the input');
  assert.equal(O.agySkillRow(plain), null, 'a read of any other file keeps its row');
  assert.equal(O.agySkillRow(edit), null, 'an edit of a SKILL.md is no use of the skill');
  assert.equal(O.agySkillRow({ kind: 'tool', name: 'tool', display: { kind: 'read' }, file: { path: `${HOME}/.agents/skills/release-notes/SKILL.md` } }).summary, 'release-notes',
    'a call the protocol calls a read, whatever its name');
});

test('an Antigravity page names a call\'s row by the skill it loads, and no other page does', () => {
  const at = PANEL.indexOf('function skillCallRow(item) {');
  assert.ok(at > 0, 'claude-chat.js has the row');
  assert.match(PANEL.slice(at, PANEL.indexOf('\n  }\n', at)), /return O\.agySkillRow\(item\);/);
  assert.match(PANEL, /const ANTIGRAVITY_HOOKS = \{\s*ownCallRow: skillCallRow,\s*\};/, 'it is an Antigravity page\'s row of its own');
  assert.match(PANEL, /\.\.\.\(AGENT === 'Claude Code' \? CLAUDE_HOOKS : \{\}\),\s*\.\.\.\(AGENT === 'Antigravity' \? ANTIGRAVITY_HOOKS : \{\}\),/,
    'on that page alone, as a Claude Code page has the panel\'s rows');
  const look = PANEL.slice(PANEL.indexOf('const LOOK_HOOKS = {'), PANEL.indexOf('};', PANEL.indexOf('const LOOK_HOOKS = {')));
  assert.doesNotMatch(look, /ownCallRow/, 'not every page of the panel look: an OpenCode page has none');
  assert.match(PAGE, /const ownOf = hook\('ownCallRow'\);\s*const own = NEW_LOOK && ownOf \? ownOf\(item\) : null;/, 'chat.js asks for it on each call\'s row');
  assert.match(PAGE, /const named = own \|\| /, 'and names the row by it first');
});
