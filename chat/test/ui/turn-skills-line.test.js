// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line after Copy and Bookmark under a turn's last reply that names the skills the turn read, "Skills: a · b", on
 * the four agents' pages: which calls read a skill on each page and the SKILL.md each names (media/agent-own.js
 * turnSkills), each skill once in the order the turn first read it; the SKILL.md of a Claude Code Skill call, from the
 * message the program adds after the call's result with the skill's folder, live and read back from a transcript
 * (src/engines/claude/mapper.js, history.js, the toolSkill event); a skill you load on a Claude Code page by typing its
 * slash command, named from the program's skills and with its SKILL.md from the record the program writes after the
 * command, live and read back (the userSkill event, the message's `skill`); that of an OpenCode skill call, from its result's
 * metadata (src/opencode/mapper.js skillOf); and the line the page draws (media/chat.js paintSkills) and how it is laid
 * out (chat-log.css). The ids, paths and sessions are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vmod = require('vm');
const vm = require('../../src/ui/view-model');
const O = require('../../media/agent-own.js');
const OC = require('../../src/opencode/mapper');
const { fakeEl, fakeDocument, fire } = require('./codex-fake-page');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..', '..');
const M = require(path.join(ROOT, 'src', 'engines', 'claude', 'mapper.js'));
const H = require(path.join(ROOT, 'src', 'engines', 'claude', 'history.js'));
const PAGE = chatText.script();
const T = Date.parse('2026-12-01T10:00:00Z');
const SID = '3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f';

const tool = (name, input, more = {}) => ({ kind: 'tool', state: 'done', name, input, ...more });

/* ---------- which calls read a skill ---------- */

test('a Claude Code page counts its Skill calls and its subagents\', each skill once in the order first read', () => {
  const items = [
    tool('Skill', { skill: '/release-notes' }, { skillFile: '/w/.claude/skills/release-notes/SKILL.md' }),
    tool('Read', { file_path: '/w/CHANGELOG.md' }),
    tool('Skill', { skill: 'deploy-check' }),
    tool('Skill', { skill: 'release-notes' }),
    tool('Agent', { prompt: 'Look around' }, { child: { entries: [
      { kind: 'tool', name: 'Skill', state: 'done', head: { skill: 'code-review-writing' } },
      { kind: 'tool', name: 'Skill', state: 'error', head: { skill: 'gone' } },
      { kind: 'tool', name: 'Read', state: 'done', head: { file_path: '/w/a.js' } }] } }),
    tool('Skill', { skill: 'missing' }, { state: 'error' }),
    tool('Skill', { skill: 'still-going' }, { state: 'running' }),
  ];
  assert.deepEqual(O.turnSkills(items, 'Claude Code'), [
    { name: 'release-notes', file: '/w/.claude/skills/release-notes/SKILL.md' },
    { name: 'deploy-check', file: '' },
    { name: 'code-review-writing', file: '' },
  ], 'a skill read again is not named again, and a call that failed or still runs read none');
  assert.deepEqual(O.turnSkills([tool('Skill', { skill: 'a' }), tool('Skill', { skill: 'a' }, { skillFile: '/s/a/SKILL.md' })], 'Claude Code'),
    [{ name: 'a', file: '/s/a/SKILL.md' }], 'the file of a later read of the same skill fills in one the first did not give');
  assert.deepEqual(O.turnSkills([tool('Read', { file_path: '/w/x.md' }), tool('Bash', { command: 'ls' })], 'Claude Code'), [], 'a turn that read none');
});

test('a Claude Code page counts a skill you loaded with its slash command and each Read of a skill\'s SKILL.md, with the Skill calls, each once in the order first read', () => {
  const typed = (text, skill, more = {}) => ({ kind: 'user', text, ...(skill ? { skill } : {}), ...more });
  const items = [
    typed('/release-notes for 2.4', { name: 'release-notes', file: '/w/.claude/skills/release-notes/SKILL.md' }),
    tool('Read', { file_path: '/h/.claude/skills/deploy-check/SKILL.md' }),
    tool('Skill', { skill: 'deploy-check' }, { skillFile: '/h/.claude/skills/deploy-check/SKILL.md' }),
    tool('Read', { file_path: '/w/.claude/skills/release-notes/SKILL.md', offset: 1, limit: 40 }),
    tool('Skill', { skill: 'tidy:fix' }, { skillFile: '/h/.claude/plugins/cache/m/tidy/1.0.0/skills/fix/SKILL.md' }),
    tool('Read', { file_path: '/h/.claude/plugins/cache/m/tidy/1.0.0/skills/fix/SKILL.md' }),
    tool('Read', { file_path: '/h/.aim/cc-plugins/tools/skills/pdf-tools/SKILL.md' }),
    tool('Agent', { prompt: 'Look around' }, { child: { entries: [
      { kind: 'tool', name: 'Read', state: 'done', path: '/w/.claude/skills/code-review-writing/SKILL.md', head: { file_path: '/w/.claude/skills/code-review-writing/SKILL.md' } },
      { kind: 'tool', name: 'Read', state: 'error', path: '/w/.claude/skills/gone/SKILL.md', head: { file_path: '/w/.claude/skills/gone/SKILL.md' } }] } }),
  ];
  assert.deepEqual(O.turnSkills(items, 'Claude Code'), [
    { name: 'release-notes', file: '/w/.claude/skills/release-notes/SKILL.md' },
    { name: 'deploy-check', file: '/h/.claude/skills/deploy-check/SKILL.md' },
    { name: 'tidy:fix', file: '/h/.claude/plugins/cache/m/tidy/1.0.0/skills/fix/SKILL.md' },
    { name: 'pdf-tools', file: '/h/.aim/cc-plugins/tools/skills/pdf-tools/SKILL.md' },
    { name: 'code-review-writing', file: '/w/.claude/skills/code-review-writing/SKILL.md' },
  ], 'the message first, then the reads and calls in order; a skill read again by name or by its SKILL.md is not named again; a subagent\'s read too');
  assert.deepEqual(O.turnSkills([
    typed('/compact'),
    typed('Use the release notes skill.'),
    tool('Read', { file_path: '/w/.claude/skills/release-notes/references/style.md' }),
    tool('Read', { file_path: '/w/.claude/skills/release-notes/scripts/SKILL.md' }),
    tool('Read', { file_path: '/w/docs/SKILL.md' }),
    tool('Read', { file_path: '/w/.claude/skills/SKILL.md' }),
    tool('Read', { file_path: '/w/.claude/skills/.hidden/SKILL.md' }),
    tool('Read', { file_path: '/w/README.md' }),
    tool('Read', { file_path: '/w/.claude/skills/broken/SKILL.md' }, { state: 'error' }),
    tool('Read', { file_path: '/w/.claude/skills/later/SKILL.md' }, { state: 'running' }),
    tool('Edit', { file_path: '/w/.claude/skills/release-notes/SKILL.md' }),
  ], 'Claude Code'), [], 'another command, a message, a file of a skill\'s folder other than its SKILL.md, a SKILL.md outside a skill\'s folder, a read that failed or still runs, an edit');
  assert.deepEqual(O.turnSkills([typed('/release-notes', { name: 'release-notes', file: '' }), tool('Read', { file_path: '/w/.claude/skills/release-notes/SKILL.md' })], 'Claude Code'),
    [{ name: 'release-notes', file: '/w/.claude/skills/release-notes/SKILL.md' }], 'a read of the SKILL.md gives the file a skill loaded without one lacked');
  assert.deepEqual(O.turnSkills([typed('/x', { name: 'x', file: '/s/x/SKILL.md' }), tool('Read', { path: '/w/.agents/skills/y/SKILL.md' }, { name: 'read' })], 'Codex'), [],
    'a message\'s skill and a Read call only on a Claude Code page');
});

test('a Codex page counts each read of a skill\'s own SKILL.md, by the skill\'s folder, with the path it read', () => {
  const read = (cwd, ...paths) => tool('shell', { command: 'sed -n 1,200p', cwd }, { actions: paths.map((p) => ({ type: 'read', name: path.posix.basename(p), path: p })) });
  const items = [
    read('/work/app', '/work/app/.agents/skills/release-notes/SKILL.md', '/work/app/CHANGELOG.md'),
    read('/work/app', '.agents/skills/deploy-check/SKILL.md'),
    read('/work/app', '/work/app/.agents/skills/release-notes/scripts/run.md'),
    read('/work/app', '/home/u/.codex/plugins/cache/market/tools/1.0.0/skills/pdf-tools/SKILL.md'),
    { ...read('/work/app', '/work/app/.agents/skills/broken/SKILL.md'), state: 'error' },
  ];
  assert.deepEqual(O.turnSkills(items, 'Codex'), [
    { name: 'release-notes', file: '/work/app/.agents/skills/release-notes/SKILL.md' },
    { name: 'deploy-check', file: '/work/app/.agents/skills/deploy-check/SKILL.md' },
    { name: 'pdf-tools', file: '/home/u/.codex/plugins/cache/market/tools/1.0.0/skills/pdf-tools/SKILL.md' },
  ], 'a relative path from the folder the command ran in; another file of a skill\'s folder is no read of the skill');
  const s = vm.reduceAll([{ type: 'ui.agent', engine: 'codex' }, { type: 'turnStart', turnId: 't1', at: T },
    { type: 'toolCall', id: 'c1', name: 'shell', input: { command: 'sed -n 1,200p SKILL.md', cwd: '/work/app', commandActions: [{ type: 'read', command: 'sed', name: 'SKILL.md', path: '.agents/skills/release-notes/SKILL.md' }] }, at: T + 1 },
    { type: 'toolResult', id: 'c1', content: '---', isError: false, display: { exitCode: 0 }, at: T + 2 }], vm.initialState(), T + 3);
  assert.deepEqual(O.turnSkills(s.items, 'Codex'), [{ name: 'release-notes', file: '/work/app/.agents/skills/release-notes/SKILL.md' }], 'as the page\'s rows have it');
});

test('an Antigravity page counts each read of a skill\'s SKILL.md, and an OpenCode page its skill tool\'s calls', () => {
  assert.deepEqual(O.turnSkills([
    tool('read', { path: '/w/.agents/skills/release-notes/SKILL.md' }),
    tool('view_file', { AbsolutePath: '/h/.gemini/config/skills/deploy-check/SKILL.md' }),
    tool('read', { path: '/w/README.md' }),
    tool('edit', { path: '/w/.agents/skills/release-notes/SKILL.md' }, { change: { kind: 'edit' } }),
  ], 'Antigravity'), [{ name: 'release-notes', file: '/w/.agents/skills/release-notes/SKILL.md' }, { name: 'deploy-check', file: '/h/.gemini/config/skills/deploy-check/SKILL.md' }]);
  assert.deepEqual(O.turnSkills([
    tool('skill', { name: 'release-notes' }, { display: { skill: { name: 'release-notes', file: '/w/.opencode/skills/release-notes/SKILL.md' } } }),
    tool('skill', { name: 'deploy-check' }),
    tool('Loaded skill: tidy', {}, { display: { skill: { name: 'tidy', file: '/h/.config/opencode/skills/tidy/SKILL.md' } } }),
    tool('read', { filePath: '/w/.opencode/skills/x/SKILL.md' }),
  ], 'OpenCode'), [
    { name: 'release-notes', file: '/w/.opencode/skills/release-notes/SKILL.md' },
    { name: 'deploy-check', file: '' },
    { name: 'tidy', file: '/h/.config/opencode/skills/tidy/SKILL.md' },
  ], 'a reading of a SKILL.md is no skill call on an OpenCode page');
  assert.deepEqual(O.turnSkills([tool('Skill', { skill: 'x' })], 'Codex'), [], 'a Skill call only on a Claude Code page');
});

/* ---------- the SKILL.md of a Claude Code Skill call ---------- */

const skillUse = (id, skill, parent = null) => ({ type: 'assistant', message: { id: `msg-${id}`, role: 'assistant', model: 'claude-x', content: [{ type: 'tool_use', id, name: 'Skill', input: { skill } }] },
  parent_tool_use_id: parent, session_id: SID });
const skillResult = (id, skill, parent = null) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: `Launching skill: ${skill}` }] },
  parent_tool_use_id: parent, session_id: SID, tool_use_result: { success: true, commandName: skill } });
const skillFolder = (dir, parent = null, more = {}) => ({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: `Base directory for this skill: ${dir}\n\nFollow these steps.` }] },
  parent_tool_use_id: parent, session_id: SID, isSynthetic: true, ...more });

test('the program\'s message after a Skill call\'s result gives the call its SKILL.md, live', () => {
  const m = M.createMapper({ now: () => T, jobs: null, durable: () => [] });
  m.startTurn('turn-1');
  const evs = [{ type: 'turnStart', turnId: 'turn-1', at: T },
    ...m.feed(skillUse('toolu_s1', 'release-notes')), ...m.feed(skillResult('toolu_s1', 'release-notes')), ...m.feed(skillFolder('/w/.claude/skills/release-notes')),
    ...m.feed(skillUse('toolu_s2', 'deploy-check')), ...m.feed(skillResult('toolu_s2', 'deploy-check')),
    ...m.feed(skillUse('toolu_s3', 'tidy')), ...m.feed(skillResult('toolu_s3', 'tidy')),
    ...m.feed(skillFolder('/h/.claude/plugins/cache/m/p/1.0.0/skills/tidy', null, { sourceToolUseID: 'toolu_s3' })),
    ...m.feed(skillFolder('/h/.claude/skills/deploy-check')),
    ...m.feed(skillFolder('/sub/skills/inner', 'toolu_agent'))];
  assert.deepEqual(evs.filter((e) => e.type === 'toolSkill').map((e) => [e.id, e.file]), [
    ['toolu_s1', '/w/.claude/skills/release-notes/SKILL.md'],
    ['toolu_s3', '/h/.claude/plugins/cache/m/p/1.0.0/skills/tidy/SKILL.md'],
    ['toolu_s2', '/h/.claude/skills/deploy-check/SKILL.md'],
  ], 'for the call it names, else the earliest still without one; none from a subagent\'s message');
  assert.equal(evs.some((e) => e.type === 'userMessage'), false, 'the message is no message of the conversation');
  const s = vm.reduceAll(evs, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' }), T + 1);
  assert.deepEqual(O.turnSkills(s.items, 'Claude Code'), [
    { name: 'release-notes', file: '/w/.claude/skills/release-notes/SKILL.md' },
    { name: 'deploy-check', file: '/h/.claude/skills/deploy-check/SKILL.md' },
    { name: 'tidy', file: '/h/.claude/plugins/cache/m/p/1.0.0/skills/tidy/SKILL.md' },
  ]);
  assert.equal(M.skillFileOf([{ type: 'text', text: 'Base directory for this skill: none\n\nx' }]), '', 'a skill with no folder has none');
  assert.equal(M.skillFileOf([{ type: 'text', text: 'Base directory for this skill: C:\\u\\skills\\x\n\n' }]), 'C:\\u\\skills\\x\\SKILL.md', 'with the folder\'s own separator');
});

test('a transcript read back gives the Skill call the same SKILL.md, from the record that names the call', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'turn-skills-'));
  const file = path.join(dir, `${SID}.jsonl`);
  let n = 0;
  const rec = (ms, o) => JSON.stringify({ sessionId: SID, cwd: '/w', uuid: `u-${++n}`, timestamp: new Date(T + ms).toISOString(), ...o });
  const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  fs.writeFileSync(file, [
    rec(0, { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Write the release notes.' }] }, origin: { kind: 'human' } }),
    rec(100, { type: 'assistant', message: { ...skillUse('toolu_h1', 'release-notes').message, stop_reason: 'tool_use', usage } }),
    rec(200, { type: 'user', message: skillResult('toolu_h1', 'release-notes').message, toolUseResult: { success: true, commandName: 'release-notes' } }),
    rec(201, { type: 'user', message: skillFolder('/w/.claude/skills/release-notes').message, isMeta: true, sourceToolUseID: 'toolu_h1' }),
    rec(300, { type: 'assistant', message: { id: 'msg-end', role: 'assistant', model: 'claude-x', content: [{ type: 'text', text: 'Release notes written.' }], stop_reason: 'end_turn', usage } }),
  ].join('\n') + '\n');
  try {
    const evs = await H.historyOf(file);
    assert.deepEqual(evs.filter((e) => e.type === 'toolSkill').map((e) => [e.id, e.file]), [['toolu_h1', '/w/.claude/skills/release-notes/SKILL.md']]);
    assert.equal(evs.filter((e) => e.type === 'userMessage').length, 1, 'the record is no message of the conversation');
    const s = vm.reduceAll(evs, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' }), T + 400);
    assert.deepEqual(O.turnSkills(s.items, 'Claude Code'), [{ name: 'release-notes', file: '/w/.claude/skills/release-notes/SKILL.md' }], 'as the turn had it live');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/* ---------- a skill loaded with its slash command on a Claude Code page ---------- */

/* What the program writes for a message you sent: the slash command as it records one, and after it, for a skill, the
   record that gives the skill's folder; for a command of a commands folder, one with the command's words. */
const commandText = (name, args = '') => `<command-message>${name}</command-message>\n<command-name>/${name}</command-name>${args ? `\n<command-args>${args}</command-args>` : ''}`;
const replayOf = (uuid, name, args = '') => ({ type: 'user', message: { role: 'user', content: commandText(name, args) }, parent_tool_use_id: null, session_id: SID, uuid, timestamp: new Date(T).toISOString(), isReplay: true });
const initOf = (skills) => ({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-x', permissionMode: 'default', tools: ['Read', 'Skill'], ...(skills ? { skills } : {}) });
const kept = (o) => JSON.stringify({ sessionId: SID, cwd: '/w', isSidechain: false, timestamp: new Date(T).toISOString(), ...o });
const commandRecord = (uuid, name, args = '') => kept({ type: 'user', uuid, parentUuid: null, message: { role: 'user', content: commandText(name, args) }, promptId: 'p-1' });
const bodyRecord = (uuid, parent, text) => kept({ type: 'user', uuid, parentUuid: parent, isMeta: true, message: { role: 'user', content: [{ type: 'text', text }] }, promptId: 'p-1' });
const folderRecord = (uuid, parent, dir) => bodyRecord(uuid, parent, `Base directory for this skill: ${dir}\n\nFollow these steps.\n\nARGUMENTS: for 2.4`);
const reply = (text) => ({ type: 'assistant', message: { id: `msg-${text.length}`, role: 'assistant', model: 'claude-x', content: [{ type: 'text', text }] }, parent_tool_use_id: null, session_id: SID });
const resultMsg = { type: 'result', subtype: 'success', is_error: false, result: 'Done.', session_id: SID, usage: { input_tokens: 1, output_tokens: 1 } };

test('a skill you load by typing its slash command is the message\'s: its name from the program\'s skills, its SKILL.md from the record after the command, live', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'turn-skills-typed-'));
  const file = path.join(dir, `${SID}.jsonl`);
  const write = (...lines) => fs.appendFileSync(file, `${lines.join('\n')}\n`);
  try {
    const m = M.createMapper({ now: () => T, jobs: null, durable: () => [], transcript: (sid) => (sid === SID ? file : '') });
    write(commandRecord('u-typed-1', 'release-notes', 'for 2.4'), folderRecord('u-meta-1', 'u-typed-1', '/w/.claude/skills/release-notes'));
    m.startTurn('turn-1');
    const first = [...m.feed(initOf(['release-notes', 'deploy-check'])), ...m.feed(replayOf('u-typed-1', 'release-notes', 'for 2.4'))];
    assert.deepEqual(first.filter((e) => e.type === 'userSkill').map(({ messageId, name, file: f }) => ({ messageId, name, file: f })),
      [{ messageId: 'u-typed-1', name: 'release-notes', file: '/w/.claude/skills/release-notes/SKILL.md' }], 'the record is there as the message is replayed');

    /* The record written after the replay: the name at once, the file once the transcript has it. */
    const second = m.feed(replayOf('u-typed-2', 'deploy-check'));
    assert.deepEqual(second.filter((e) => e.type === 'userSkill').map((e) => [e.messageId, e.name, e.file]), [['u-typed-2', 'deploy-check', '']], 'named by the program\'s skills before its record is written');
    write(commandRecord('u-typed-2', 'deploy-check'), folderRecord('u-meta-2', 'u-typed-2', '/h/.claude/skills/deploy-check'));
    const later = [...m.feed(reply('Checking.')), ...m.feed(reply('Checked.'))];
    assert.deepEqual(later.filter((e) => e.type === 'userSkill').map((e) => [e.messageId, e.name, e.file]), [['u-typed-2', 'deploy-check', '/h/.claude/skills/deploy-check/SKILL.md']],
      'its file once a later message finds the transcript grown, and only once');

    /* A skill the program does not list (a plugin's, a program with no list): known by its record. */
    const third = m.feed(replayOf('u-typed-3', 'tidy:fix'));
    assert.equal(third.some((e) => e.type === 'userSkill'), false, 'not before its record says it is a skill');
    write(commandRecord('u-typed-3', 'tidy:fix'), folderRecord('u-meta-3', 'u-typed-3', '/h/.claude/plugins/cache/m/tidy/1.0.0/skills/fix'));
    const ended = m.feed(resultMsg);
    assert.deepEqual(ended.filter((e) => e.type === 'userSkill').map((e) => [e.messageId, e.name, e.file]), [['u-typed-3', 'tidy:fix', '/h/.claude/plugins/cache/m/tidy/1.0.0/skills/fix/SKILL.md']],
      'at the turn\'s end at the latest');

    /* Not a skill: a command of a commands folder, whose record holds its words; one the program runs itself; a message. */
    m.startTurn('turn-2');
    write(commandRecord('u-cmd', 'tiny-cmd'), bodyRecord('u-cmd-body', 'u-cmd', 'Reply with exactly the word HI.'));
    const none = [...m.feed(replayOf('u-cmd', 'tiny-cmd')), ...m.feed(replayOf('u-local', 'compact')),
      ...m.feed({ type: 'user', message: { role: 'user', content: 'Use /release-notes for this.' }, parent_tool_use_id: null, session_id: SID, uuid: 'u-said', isReplay: true }),
      ...m.feed({ ...replayOf('u-sub', 'release-notes'), parent_tool_use_id: 'toolu_agent' }),
      ...m.feed(reply('Hi.')), ...m.feed(resultMsg)];
    assert.equal(none.some((e) => e.type === 'userSkill'), false, 'none for a command that is not a skill, a message that names one, or a subagent\'s');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a transcript read back gives a skill you loaded with its slash command to your message, with its SKILL.md', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'turn-skills-typed-h-'));
  const file = path.join(dir, `${SID}.jsonl`);
  const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  let n = 0;
  const at = (ms) => new Date(T + ms).toISOString();
  const said = (ms, text) => kept({ type: 'assistant', uuid: `a-${++n}`, timestamp: at(ms), message: { id: `msg-${n}`, role: 'assistant', model: 'claude-x', content: [{ type: 'text', text }], stop_reason: 'end_turn', usage } });
  fs.writeFileSync(file, [
    commandRecord('u-1', 'release-notes', 'for 2.4'), folderRecord('u-2', 'u-1', '/w/.claude/skills/release-notes'),
    kept({ type: 'assistant', uuid: 'a-read', timestamp: at(50), message: { id: 'msg-read', role: 'assistant', model: 'claude-x', content: [{ type: 'tool_use', id: 'toolu_r1', name: 'Read', input: { file_path: '/h/.claude/skills/deploy-check/SKILL.md' } }], stop_reason: 'tool_use', usage } }),
    kept({ type: 'user', uuid: 'u-read', timestamp: at(60), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_r1', content: '1\t---' }] } }),
    said(100, 'Release notes written.'),
    kept({ type: 'user', uuid: 'u-3', timestamp: at(200), message: { role: 'user', content: commandText('tiny-cmd') } }),
    bodyRecord('u-4', 'u-3', 'Reply with exactly the word HI.'),
    said(300, 'HI'),
    kept({ type: 'user', uuid: 'u-5', timestamp: at(400), message: { role: 'user', content: '<command-name>/context</command-name>\n            <command-message>context</command-message>\n            <command-args></command-args>' } }),
    kept({ type: 'user', uuid: 'u-6', timestamp: at(500), message: { role: 'user', content: commandText('bundled') } }),
    bodyRecord('u-7', 'u-6', 'Base directory for this skill: none\n\nDo the bundled steps.'),
    said(600, 'Bundled steps done.'),
  ].join('\n') + '\n');
  try {
    const evs = await H.historyOf(file);
    assert.deepEqual(evs.filter((e) => e.type === 'userSkill').map(({ messageId, name, file: f }) => ({ messageId, name, file: f })), [
      { messageId: 'u-1', name: 'release-notes', file: '/w/.claude/skills/release-notes/SKILL.md' },
      { messageId: 'u-6', name: 'bundled', file: '' },
    ], 'a skill\'s, one with no folder without a file; none for a command of a commands folder or one the program runs itself');
    assert.equal(evs.filter((e) => e.type === 'userMessage' && /Base directory|Reply with exactly/.test(e.text)).length, 0, 'the records after the commands are no messages of the conversation');
    const s = vm.reduceAll(evs, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' }), T + 700);
    const lines = Object.fromEntries(s.items.filter((it) => it.kind === 'user').map((u) => [u.text, O.turnSkills(s.items.filter((it) => it.turn === u.turn), 'Claude Code')]));
    assert.deepEqual(lines, {
      '/release-notes for 2.4': [{ name: 'release-notes', file: '/w/.claude/skills/release-notes/SKILL.md' }, { name: 'deploy-check', file: '/h/.claude/skills/deploy-check/SKILL.md' }],
      '/tiny-cmd': [],
      '/context': [],
      '/bundled': [{ name: 'bundled', file: '' }],
    }, 'each turn\'s line by the message that began it, the typed skill before the one the model read');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the message\'s item takes the skill it loaded, its file filled in by a later event and not lost to one without; another page\'s does not', () => {
  const base = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  const evs = [{ type: 'turnStart', turnId: 't1', at: T }, { type: 'userMessage', text: '/release-notes for 2.4', at: T, messageId: 'u-1' },
    { type: 'userSkill', messageId: 'u-1', name: 'release-notes', file: '', at: T + 1 },
    { type: 'userSkill', messageId: 'u-1', name: 'release-notes', file: '/w/.claude/skills/release-notes/SKILL.md', at: T + 2 },
    { type: 'userSkill', messageId: 'u-1', name: 'release-notes', file: '', at: T + 3 },
    { type: 'userSkill', messageId: 'u-gone', name: 'deploy-check', file: '/x/SKILL.md', at: T + 4 }];
  const s = vm.reduceAll(evs, base, T + 5);
  const user = s.items.find((it) => it.kind === 'user');
  assert.deepEqual(user.skill, { name: 'release-notes', file: '/w/.claude/skills/release-notes/SKILL.md' });
  assert.equal(s.items.filter((it) => it.skill).length, 1, 'none for a message the page does not have');
  const cx = vm.reduceAll(evs, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), T + 5);
  assert.equal(cx.items.some((it) => it.skill), false, 'a Claude Code page\'s alone');
});

/* ---------- the SKILL.md of an OpenCode skill call ---------- */

test('an OpenCode skill call\'s result names its skill and the folder of its SKILL.md, live and replayed', () => {
  const at = (ms) => T + ms;
  const run = (replaying, meta) => {
    let t = T;
    const m = OC.createMapper({ now: () => t });
    let s = vm.reduce(null, { type: 'ui.agent', engine: 'opencode' });
    if (replaying) m.replayStart();
    for (const ev of m.begin('t1', 'Write the release notes.', T)) s = vm.reduce(s, ev, t);
    const title = replaying ? 'Loaded skill: release-notes' : 'skill';
    for (const u of [
      { sessionUpdate: 'tool_call', toolCallId: 'oc1', title, kind: 'other', status: 'pending', rawInput: { name: 'release-notes' } },
      { sessionUpdate: 'tool_call_update', toolCallId: 'oc1', status: 'completed', title, rawOutput: { output: '<skill_content name="release-notes">', metadata: meta } },
    ]) { t = at(1000); for (const ev of m.update(u)) s = vm.reduce(s, ev, t); }
    return s;
  };
  const live = run(false, { name: 'release-notes', dir: '/w/.opencode/skills/release-notes' });
  assert.deepEqual(O.turnSkills(live.items, 'OpenCode'), [{ name: 'release-notes', file: '/w/.opencode/skills/release-notes/SKILL.md' }]);
  const replayed = run(true, { name: 'release-notes', directory: '/w/.opencode/skills/release-notes' });
  assert.deepEqual(O.turnSkills(replayed.items, 'OpenCode'), [{ name: 'release-notes', file: '/w/.opencode/skills/release-notes/SKILL.md' }],
    'replayed under its title, and with the folder as OpenCode\'s newer tool names it');
  assert.deepEqual(OC.skillOf({ name: 'skill', input: { name: 'y' } }, null, 'x\nBase directory for this skill: /p/skills/y\nRelative paths'), { name: 'y', file: '/p/skills/y/SKILL.md' },
    'from its words where its result has no metadata');
  assert.equal(OC.skillOf({ name: 'read', input: { filePath: '/w/a' } }, { exists: true }, ''), null);
});

/* ---------- the page's line ---------- */

/* The page's paintSkills (chat.js), run with the turn's rows `items` under a reply whose row of buttons is `acts`. */
function page({ agent = 'Claude Code', items = [], ended = true, acts = true } = {}) {
  const from = PAGE.indexOf("  /* Each ended turn's line of the skills it read, by its turn.");
  const to = PAGE.indexOf('  /* "Goal achieved in <time>"', from);
  assert.ok(from > 0 && to > from, 'paintSkills is in the page');
  const doc = fakeDocument();
  const host = { el: fakeEl('div'), acts: acts ? fakeEl('div') : null };
  if (host.acts) host.acts.append(fakeEl('button'), fakeEl('button'));
  const ordered = [{ item: { kind: 'user', id: 'u0', turn: 't0', text: 'Earlier.' } }, { item: tool('Skill', { skill: 'earlier-turn' }, { id: 'e0', turn: 't0' }) },
    ...items.map((it, i) => ({ item: { ...it, id: `r${i}`, turn: 't1' } }))];
  const nodes = new Map(ordered.map((e) => [e.item.id, e]));
  const posted = [];
  /* The line's words are what these checks read; that it is drawn in place, its links kept, is
     streaming-keeps-nodes.test.js's to check, on a DOM that keep-drawn.js can work on. */
  const ctx = { document: doc, O, AGENT: agent, ordered, endedTurns: new Set(ended ? ['t0', 't1'] : ['t0']), figuresHost: () => host,
    window: { KeepDrawn: { keep: (parent, next) => parent.replaceChildren(...next) } },
    el: (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; },
    api: { postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))) } };
  vmod.runInNewContext(`${PAGE.slice(from, to)}\nthis.paintSkills = paintSkills; this.paintSkillsOf = paintSkillsOf;`, ctx);
  ctx.paintSkills('t1');
  const line = () => (host.acts ? host.acts.children.find((c) => c.className === 'reply-skills') : null) || null;
  return { ctx, host, line, posted, nodes };
}
const READ = [tool('Skill', { skill: 'release-notes' }, { skillFile: '/w/.claude/skills/release-notes/SKILL.md' }), tool('Read', { file_path: '/w/CHANGELOG.md' }), tool('Skill', { skill: 'deploy-check' })];

test('the line follows Copy and Bookmark: Skills:, each name a link to its SKILL.md where known, a dot between', () => {
  const p = page({ items: READ });
  const line = p.line();
  assert.ok(line, 'drawn in the row of buttons');
  assert.equal(p.host.acts.children[p.host.acts.children.length - 1], line, 'after the buttons');
  assert.equal(line.textContent, 'Skills: release-notes\u00b7 deploy-check');
  const names = line.children.filter((c) => c.className === 'reply-skill').map((c) => c.children[0]);
  assert.deepEqual(names.map((n) => [n.tagName, n.className, n.textContent, n.dataset.path || '']), [
    ['A', 'reply-skill-name', 'release-notes', '/w/.claude/skills/release-notes/SKILL.md'],
    ['SPAN', 'reply-skill-name', 'deploy-check', ''],
  ], 'a skill whose SKILL.md the page does not know is named without a link');
  const ev = fire(line, 'click', { target: names[0] });
  assert.ok(ev.prevented);
  assert.deepEqual(p.posted, [{ type: 'openFile', path: '/w/.claude/skills/release-notes/SKILL.md', line: 0, col: 0 }], 'a name opens its SKILL.md');
  fire(line, 'click', { target: names[1] });
  assert.equal(p.posted.length, 1, 'one with no file opens nothing');
});

test('no line for a turn that read no skill, one not ended, or a reply with no row of buttons; drawn again as the turn changes', () => {
  assert.equal(page({ items: [tool('Read', { file_path: '/w/a.md' })] }).line(), null);
  assert.equal(page({ items: READ, ended: false }).line(), null, 'not until the turn has ended');
  assert.equal(page({ items: READ, acts: false }).line(), null);
  const p = page({ items: READ });
  p.nodes.get('r2').item = { ...p.nodes.get('r2').item, skillFile: '/h/.claude/skills/deploy-check/SKILL.md' };
  p.ctx.paintSkills('t1');
  assert.equal(p.host.acts.children.filter((c) => c.className === 'reply-skills').length, 1, 'one line, drawn again in place');
  assert.equal(p.line().children.filter((c) => c.className === 'reply-skill').map((c) => c.children[0].tagName).join(), 'A,A');
  p.nodes.get('r0').item = { ...p.nodes.get('r0').item, state: 'error' };
  p.nodes.get('r2').item = { ...p.nodes.get('r2').item, state: 'error' };
  p.ctx.paintSkillsOf([{ kind: 'tool', turn: 't1' }, { kind: 'text', turn: 't9' }]);
  assert.equal(p.line(), null, 'drawn again for an update of a call of an ended turn, and gone once the turn reads none');
  assert.ok(page({ agent: 'Codex', items: [tool('shell', { cwd: '/w' }, { actions: [{ type: 'read', path: '/w/.agents/skills/x/SKILL.md' }] })] }).line(), 'on each agent\'s page by its own reads');
});

test('the line names a skill you loaded with its slash command first, and is drawn again once your message of an ended turn takes its skill', () => {
  const p = page({ items: [{ kind: 'user', text: '/release-notes' }, ...READ.slice(1)] });
  assert.equal(p.line().textContent, 'Skills: deploy-check', 'before the message has its skill');
  p.nodes.get('r0').item = { ...p.nodes.get('r0').item, skill: { name: 'release-notes', file: '/w/.claude/skills/release-notes/SKILL.md' } };
  p.ctx.paintSkillsOf([{ kind: 'user', turn: 't1' }]);
  assert.equal(p.line().textContent, 'Skills: release-notes\u00b7 deploy-check');
  const first = p.line().children.filter((c) => c.className === 'reply-skill')[0].children[0];
  fire(p.line(), 'click', { target: first });
  assert.deepEqual(p.posted, [{ type: 'openFile', path: '/w/.claude/skills/release-notes/SKILL.md', line: 0, col: 0 }], 'its name opens its SKILL.md');
});

test('the page draws the line once a turn ends, again as an update changes a call of an ended turn, and forgets it with its rows', () => {
  const figures = PAGE.slice(PAGE.indexOf("      case 'figures': {"), PAGE.indexOf("      case 'other':", PAGE.indexOf("      case 'figures': {")));
  assert.match(figures, /endedTurns\.add\(item\.turn\);[\s\S]*paintInterrupted\(entry, item\);\s*paintSkills\(item\.turn\);/);
  assert.match(PAGE, /for \(const item of m\.items \|\| \[\]\) upsert\(item\);[\s\S]{0,800}?else if \(\(m\.items \|\| \[\]\)\.length\) noteBelow\(\);\s*paintSkillsOf\(m\.items\);/);
  assert.match(PAGE, /turnLast\.clear\(\);\s*skillLines\.clear\(\);/, 'a view drawn anew starts without them');
});

test('the line is in the small type on lines as high as the buttons, its names in the link colour, wrapping whole beside the buttons', () => {
  const media = (f) => fs.readFileSync(path.join(__dirname, '..', '..', 'media', f), 'utf8');
  const css = [chatText.style(), media('claude-reply-tail.css'), media('codex-timeline.css')].join('\n');
  const rule = (sel) => { const at = css.indexOf(`${sel} {`); assert.ok(at >= 0, sel); return css.slice(at, css.indexOf('}', at)); };
  assert.doesNotMatch(chatText.shared(), /data-look="(panel|codex)"[^{]*reply-skills/, 'what holds for one look alone is in that look\'s sheet');
  assert.match(rule('.reply-skills'), /flex: 0 1 auto;[\s\S]*min-width: 0;[\s\S]*font-size: var\(--small\);[\s\S]*line-height: 18px;[\s\S]*overflow-wrap: anywhere;/);
  assert.match(rule('.reply-skill'), /display: inline-block;\s*max-width: 100%;/, 'a name broken only where it alone is wider than the line');
  assert.match(rule('a.reply-skill-name'), /color: var\(--vscode-textLink-foreground\);\s*text-decoration: none;/);
  for (const sel of ['body[data-look="panel"] .msg.reply.tl.tl:not(.remark) > .reply-acts:has(> .reply-skills)', 'body[data-look="codex"] .msg.reply.tl:not(.remark) > .reply-acts:has(> .reply-skills)']) {
    assert.match(rule(sel), /width: fit-content;[\s\S]*max-width: [^;]+;[\s\S]*height: auto;[\s\S]*min-height: var\(--acts-height, 24px\);/, sel);
  }
  assert.doesNotMatch(css, /\.reply-skills[^{]*\{[^}]*opacity: 0/, 'it does not hide with the buttons');
});
