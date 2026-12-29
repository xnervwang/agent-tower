// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks how the stand-in claude program (helper/claude-stand-in.js) takes a message that begins with the slash
   command of a skill of its working folder, as the window steps of the line of a turn's skills (lib/turn-skills-claude.js)
   rely on: its init lists the folder's skills, the message is replayed and recorded as the command under the message's
   uuid, and the transcript then has the record of the skill's folder, parented to the command's. The engine gives the
   message that skill with its SKILL.md from what the program printed (src/engines/claude/mapper.js) and from the
   transcript (history.js); a slash command of no skill of the folder is replayed as it was sent. A skill's slash command
   sent while a turn runs is not taken into that turn with the messages the turn takes up after a call's result: the
   program keeps it queued until the turn has ended and then plays it as a turn of its own, as it plays one sent between
   turns, and the engine gives that turn the skill. Ids and words are made up. */
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const STAND_IN = path.join(__dirname, 'helper', 'claude-stand-in.js');
const { transcriptOf } = require(STAND_IN);
const { createMapper } = require(path.join(ROOT, 'src', 'engines', 'claude', 'mapper.js'));
const { historyOf } = require(path.join(ROOT, 'src', 'engines', 'claude', 'history.js'));
const { createEngine } = require(path.join(ROOT, 'src', 'engines', 'claude', 'index.js'));
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const O = require(path.join(ROOT, 'chat', 'media', 'agent-own.js'));
const SESSION = '0c5a1e00-0000-4000-8000-0000000051c1';

const tmp = (name) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `claude-stand-in-${name}-`)));

/* Runs one stand-in process in `cwd` and sends it the messages `sent` ({ uuid, text }) one after the other, each once
   the turn before has its result; resolves with what it printed once it exits. */
function run(cwd, env, sent) {
  return new Promise((resolve, reject) => {
    const c = cp.spawn(process.execPath, [STAND_IN, '--output-format', 'stream-json', '--verbose', '--input-format', 'stream-json', '--session-id', SESSION],
      { cwd, env, stdio: ['pipe', 'pipe', 'ignore'] });
    const timer = setTimeout(() => { c.kill(); reject(new Error('no result in 20 s')); }, 20000);
    const printed = [];
    const left = sent.slice();
    const next = () => {
      const m = left.shift();
      if (!m) { c.stdin.end(); return; }
      c.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: m.text }] }, parent_tool_use_id: null, session_id: SESSION, uuid: m.uuid })}\n`);
    };
    let buf = '';
    c.stdout.setEncoding('utf8');
    c.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        let m = null;
        try { m = JSON.parse(line); } catch (_) { m = null; }
        if (!m) continue;
        printed.push(m);
        if (m.type === 'result') next();
      }
    });
    c.on('exit', () => { clearTimeout(timer); resolve(printed); });
    next();
  });
}

test('a skill\'s slash command is replayed and recorded as the command, and the transcript gives the skill\'s folder after it', async () => {
  const cwd = tmp('typed-skill');
  const config = tmp('typed-skill-config');
  const dir = path.join(cwd, '.claude', 'skills', 'release-notes');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'SKILL.md'), '---\nname: release-notes\ndescription: The release notes steps.\n---\n\nFollow the steps.\n');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config, CLAUDE_STAND_IN_TRANSCRIPT: '1' };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_STAND_IN_CHAIN', 'CLAUDE_STAND_IN_LOG']) delete env[k];
  const typed = '0c5a1e00-0000-4000-8000-00000000a001';
  const other = '0c5a1e00-0000-4000-8000-00000000a002';
  try {
    const printed = await run(cwd, env, [{ uuid: typed, text: '/release-notes Reply with the single word DONE' }, { uuid: other, text: '/deploy-check Reply with the single word OK' }]);
    const inits = printed.filter((m) => m.type === 'system' && m.subtype === 'init');
    assert.deepEqual(inits.map((m) => m.skills), [['release-notes'], ['release-notes']], 'each turn\'s init lists the folder\'s skills');
    const replays = printed.filter((m) => m.type === 'user' && m.isReplay);
    assert.deepEqual(replays.map((m) => [m.uuid, m.message.content]), [
      [typed, '<command-message>release-notes</command-message>\n<command-name>/release-notes</command-name>\n<command-args>Reply with the single word DONE</command-args>'],
      [other, [{ type: 'text', text: '/deploy-check Reply with the single word OK' }]],
    ], 'the skill\'s command as the program records it; another as sent');
    assert.deepEqual(printed.filter((m) => m.type === 'result').map((m) => m.result), ['DONE', 'OK'], 'the words after the command are the turn\'s');
    const file = transcriptOf(SESSION, cwd, env);
    const recs = fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => r.type === 'user');
    const command = recs.find((r) => r.uuid === typed);
    assert.ok(command, 'the command is recorded under the message\'s uuid');
    const folder = recs.find((r) => r.isMeta === true && r.parentUuid === typed);
    assert.ok(folder && folder.message.content[0].text.startsWith(`Base directory for this skill: ${dir}\n\n---\nname: release-notes`), 'the record of the skill\'s folder follows it');

    /* What the engine makes of it. */
    const m = createMapper({ now: () => Date.now(), jobs: null, durable: () => [], transcript: (sid) => (sid === SESSION ? file : '') });
    m.startTurn('turn-1');
    const live = printed.filter((x) => x.type !== 'stream_event').flatMap((x) => m.feed(x)).filter((e) => e.type === 'userSkill');
    assert.deepEqual(live.map((e) => [e.messageId, e.name, e.file]), [[typed, 'release-notes', path.join(dir, 'SKILL.md')]], 'live, with its SKILL.md');
    const replayed = (await historyOf(file)).filter((e) => e.type === 'userSkill');
    assert.deepEqual(replayed.map((e) => [e.messageId, e.name, e.file]), [[typed, 'release-notes', path.join(dir, 'SKILL.md')]], 'read back from the transcript');
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
    fs.rmSync(config, { recursive: true, force: true });
  }
});

test('a skill\'s slash command sent while a turn runs waits for a turn of its own, and that turn has the skill, live and read back', async (t) => {
  const cwd = tmp('queued-skill');
  const config = tmp('queued-skill-config');
  const gates = tmp('queued-skill-gates');
  const dir = path.join(cwd, '.claude', 'skills', 'release-notes');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'SKILL.md'), '---\nname: release-notes\ndescription: The release notes steps.\n---\n\nFollow the steps.\n');
  const channels = () => [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN],
    env: { CLAUDE_STAND_IN_PROFILE: 'claude-midturn', CLAUDE_STAND_IN_TRANSCRIPT: '1', T7_BG_GATES: gates } }];
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_STAND_IN_CHAIN', 'CLAUDE_STAND_IN_LOG']) delete env[k];
  const engine = createEngine({ env, storageDir: tmp('queued-skill-storage'), channels, log: () => {}, claudeSettings: () => ({}) });
  t.after(() => { engine.dispose(); for (const d of [cwd, config, gates]) fs.rmSync(d, { recursive: true, force: true }); });
  const c = await engine.createSession(cwd, {});
  const events = [];
  c.on((ev) => events.push(ev));
  const until = async (ok, what) => {
    for (const end = Date.now() + 20000; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) if (ok()) return;
    throw new Error(`${what} in 20 s`);
  };
  const within = (p) => Promise.race([p, new Promise((_, reject) => { const x = setTimeout(() => reject(new Error('a turn did not end in 30 s')), 30000); x.unref(); })]);
  const TYPED = '/release-notes [turn:echo] Notes written.';

  /* The turn waits at its gate after its first call's result; the command is sent then, and kept queued. */
  const first = c.send('[turn:claude-midturn] gate=queued-skill');
  await until(() => events.some((e) => e.type === 'toolResult'), 'the first call\'s result did not come');
  const second = c.send(TYPED);
  await until(() => events.some((e) => e.type === 'queue' && Array.isArray(e.messageIds) && e.messageIds.length), 'the command was not queued');
  fs.writeFileSync(path.join(gates, 'queued-skill'), 'go');
  await within(first);
  await within(second);

  const typed = events.find((e) => e.type === 'userMessage' && e.text === TYPED && !e.held);
  assert.ok(typed && typed.messageId, 'the command is taken up as a message of its own');
  const file = path.join(dir, 'SKILL.md');
  assert.deepStrictEqual(events.filter((e) => e.type === 'userSkill').map((e) => [e.messageId, e.name, e.file]).slice(-1), [[typed.messageId, 'release-notes', file]],
    'the message loaded the skill, with its SKILL.md');
  const lines = (evs) => {
    const s = vm.reduceAll(evs, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' }), Date.now());
    return s.items.filter((it) => it.kind === 'user').map((u) => [u.text, O.turnSkills(s.items.filter((it) => it.turn === u.turn), 'Claude Code')]);
  };
  const want = [['[turn:claude-midturn] gate=queued-skill', []], [TYPED, [{ name: 'release-notes', file }]]];
  assert.deepStrictEqual(lines(events), want, 'a turn of its own after the turn that ran, which names the skill');

  const recs = fs.readFileSync(transcriptOf(c.id, cwd, env), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(!recs.some((r) => r.type === 'attachment' && r.attachment && r.attachment.type === 'queued_command' && r.attachment.source_uuid === typed.messageId),
    'not taken into the turn that ran');
  const command = recs.find((r) => r.type === 'user' && r.uuid === typed.messageId);
  assert.ok(command && /<command-name>\/release-notes<\/command-name>/.test(String(command.message.content)), 'recorded as the command under the message\'s uuid');
  assert.ok(recs.some((r) => r.isMeta === true && r.parentUuid === typed.messageId), 'the record of the skill\'s folder follows it');
  const replayed = await historyOf(transcriptOf(c.id, cwd, env));
  assert.deepStrictEqual(replayed.filter((e) => e.type === 'userSkill').map((e) => [e.messageId, e.name, e.file]), [[typed.messageId, 'release-notes', file]], 'read back');
  assert.deepStrictEqual(lines(replayed).map(([text, skills]) => [text.replace(/^\/release-notes .*/, TYPED), skills]), want, 'read back, the same turns');
});
