// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks how the stand-in claude program (helper/claude-stand-in.js) takes a message that begins with the slash
   command of a skill of its working folder, as the window steps of the line of a turn's skills (lib/turn-skills-claude.js)
   rely on: its init lists the folder's skills, the message is replayed and recorded as the command under the message's
   uuid, and the transcript then has the record of the skill's folder, parented to the command's. The engine gives the
   message that skill with its SKILL.md from what the program printed (src/engines/claude/mapper.js) and from the
   transcript (history.js); a slash command of no skill of the folder is replayed as it was sent. Ids and words are made
   up. */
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
