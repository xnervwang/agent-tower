// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's last reply leaves out a turn that ended with a quiet reply, a dash or [[quiet]] after its
 * last tool call (src/engines/claude/quiet-reply.js): in a transcript (sessions.js summarize) and in a conversation open
 * here (conversation.js lastReplyAt), as the turn's events come and as the turns another process added are given.
 * Against the stand-in program of 96b-engine-claude.js, with made-up ids, in a Claude Code folder of the check's own.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const Q = require(path.join(root, 'src', 'engines', 'claude', 'quiet-reply.js'));
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const ID = (n) => `${String(n).padStart(8, '0')}-6666-4777-8888-${String(n).padStart(12, '0')}`;
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);

  /* ---------- the end of a turn, told in order ---------- */
  {
    const of = (f) => { const t = Q.createReplyTail(); f(t); return t.quiet(); };
    eq([
      of((t) => { t.text('[[qui'); t.text('et]]'); }),
      of((t) => { t.text('-'); t.thinking(); t.text('-'); }),
      of((t) => { t.text('Looking.'); t.call(); t.text('-'); }),
      of((t) => { t.text(`${' '.repeat(100)}-\n`); }),
      of((t) => { t.thinking(); t.text('[[quiet]]'); t.thinking(); }),
      of((t) => { t.text('-'); t.text('-'); }),
      of((t) => { t.text('-'); t.call(); }),
      of((t) => { t.text('-'); t.other(); }),
      of((t) => { t.thinking(); }),
      of((t) => { t.text('x'.repeat(80)); }),
      of(() => {}),
    ], [true, true, true, true, true, false, false, false, false, false, false],
    'a turn ends quietly when its words after its last tool call are quiet, pieces of one text joined, with nothing but thinking besides');
    const may = (f) => { const t = Q.createReplyTail(); f(t); return t.mayBeQuiet(); };
    eq([
      may((t) => { t.text('[[qui'); }),
      may((t) => { t.text('  [['); }),
      may((t) => { t.text('-'); }),
      may((t) => { t.text('[[quiet]]'); t.thinking(); }),
      may((t) => { t.text('[[quiet]] for now'); }),
      may((t) => { t.text('[[qx'); }),
      may((t) => { t.text('Done.'); }),
      may((t) => { t.text('-'); t.call(); }),
      may(() => {}),
    ], [true, true, true, true, false, false, false, false, false],
    'words may still be a quiet reply while so far they are a quiet reply or the start of [[quiet]], and no longer once other words or a tool call come');
  }

  /* ---------- from a transcript ---------- */
  const SID = ID(99);
  let n = 0;
  const at = (s) => new Date(Date.UTC(2026, 11, 1, 0, 0, s)).toISOString();
  /* Records as Claude Code 2.1.346 writes them: each block a record of its own, with its message's stop_reason; a tool's
     result is a user record that does not open a turn. */
  const rec = (type, message, extra) => JSON.stringify(Object.assign({ parentUuid: null, isSidechain: false, type, uuid: ID(1000 + ++n), timestamp: at(n),
    sessionId: SID, version: '2.1.346', entrypoint: 'cli', message }, extra || {}));
  const ask = (t) => rec('user', { role: 'user', content: t }, { origin: { kind: 'human' } });
  const say = (b, stop = 'end_turn') => rec('assistant', { role: 'assistant', model: 'claude-fake-1', content: [b], stop_reason: stop });
  const text = (t) => ({ type: 'text', text: t });
  const tool = { type: 'tool_use', id: 'toolu_1', name: 'Bash', input: { command: 'echo ok' } };
  const result = () => rec('user', { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'ok' }] });
  const thinking = { type: 'thinking', thinking: '', signature: 'x' };
  const peer = () => rec('user', { role: 'user', content: 'Another Claude session sent a message:\nA command ended.' },
    { isMeta: true, origin: { kind: 'peer', from: 'agent-tower' }, turnOrigin: 'peer' });
  const timer = () => rec('user', { role: 'user', content: 'Check the build.' }, { isMeta: true, turnOrigin: 'scheduled' });
  const skill = () => rec('user', { role: 'user', content: [text('Base directory for this skill: /x')] }, { isMeta: true, sourceToolUseID: 'toolu_1' });
  const image = () => rec('user', { role: 'user', content: '[Image: original 2560x592, displayed at 2000x463.]' }, { isMeta: true });
  const timeOf = (line) => Date.parse(JSON.parse(line).timestamp);
  const before = [ask('Where is it set?'), say(text('In config/sync.yml.'))];
  const answered = timeOf(before[1]);
  const named = (shapes, want) => Object.fromEntries(Object.entries(shapes).map(([k, ls]) => [k, Q.lastShownReplyAt(ls) === want(ls)]));
  const allTrue = (shapes) => Object.fromEntries(Object.keys(shapes).map((k) => [k, true]));
  {
    const quiet = {
      '[[quiet]]': [...before, ask('A notice'), say(text('[[quiet]]'))],
      'a dash': [...before, ask('A notice'), say(text('-'))],
      'a dash of another kind, in spaces': [...before, ask('A notice'), say(text('  — \n'))],
      'an en dash, a middle dot, a bullet': [...before, ask('A'), say(text('–')), ask('B'), say(text('·')), ask('C'), say(text('•'))],
      'whitespace only': [...before, ask('A notice'), say(text(' \n'))],
      'empty': [...before, ask('A notice'), say(text(''))],
      'a command, then quiet': [...before, ask('A notice'), say(thinking, 'tool_use'), say(tool, 'tool_use'), result(), say(thinking), say(text('[[quiet]]'))],
      'a command, then a dash': [...before, ask('A notice'), say(tool, 'tool_use'), result(), say(text('-'))],
      'words, a command, then quiet': [...before, ask('A notice'), say(text('Looking.'), 'tool_use'), say(tool, 'tool_use'), result(), say(text('[[quiet]]'))],
      'two quiet turns': [...before, ask('A notice'), say(text('-')), ask('Another notice'), say(tool, 'tool_use'), result(), say(text('[[quiet]]'))],
      'another session\'s message, then quiet': [...before, peer(), say(text('-'))],
      'another session\'s message, a command, then quiet': [...before, peer(), say(tool, 'tool_use'), result(), say(text('[[quiet]]'))],
      'a timer\'s prompt, then quiet': [...before, timer(), say(text('[[quiet]]'))],
      'rows within a turn start none': [...before, ask('A notice'), say(tool, 'tool_use'), result(), skill(), image(), say(text('-'))],
      'a quiet turn, then one still at work': [...before, ask('A notice'), say(text('-')), ask('Build it'), say(text('Running it.'), 'tool_use'), say(tool, 'tool_use'), result()],
      'quiet, then a call still running': [...before, ask('A notice'), say(text('-'), 'tool_use'), say(tool, 'tool_use')],
    };
    eq(named(quiet, () => answered), allTrue(quiet),
      'from a transcript, a turn that ends with a quiet reply keeps the reply before it as the last one, whatever started the turn and whether it ran commands first');
    const loud = {
      'quiet before a command, then words': [...before, ask('A notice'), say(text('[[quiet]]'), 'tool_use'), say(tool, 'tool_use'), result(), say(text('Done: it is 5000.'))],
      'words beside [[quiet]]': [...before, ask('A notice'), say(text('[[quiet]] done'))],
      'words before [[quiet]]': [...before, ask('A notice'), say(text('Checked. [[quiet]]'))],
      'two dashes': [...before, ask('A notice'), say(text('- -'))],
      'a capitalised [[QUIET]]': [...before, ask('A notice'), say(text('[[QUIET]]'))],
      'words, then quiet, with no command between': [...before, ask('A notice'), say(text('Looking.')), say(text('[[quiet]]'))],
      'thinking only': [...before, ask('A notice'), say(thinking)],
      'words to another session': [...before, peer(), say(text('Done: it is 5000.'))],
    };
    eq(named(loud, (ls) => timeOf(ls[ls.length - 1])), allTrue(loud),
      'a turn whose words after its last tool call are more than a dash or [[quiet]], or that ends with no words, is the last reply');
    const never = {
      'one quiet turn': [ask('A notice'), say(text('-'))],
      'quiet turns only': [peer(), say(tool, 'tool_use'), result(), say(text('[[quiet]]')), ask('Another notice'), say(text('-'))],
    };
    eq(named(never, () => 0), allTrue(never), 'a transcript whose turns all ended quietly has no last reply');
  }

  /* summarize(): the row's lastReplyAt and saidAt, also when the quiet turns fill the part of the transcript read first. */
  {
    const dir = tmp('quiet-summary');
    const write = (name, lines) => { const f = path.join(dir, `${name}.jsonl`); fs.writeFileSync(f, lines.map((l) => `${l}\n`).join('')); return f; };
    const quietTurn = [ask('A notice'), say(tool, 'tool_use'), result(), say(text('[[quiet]]'))];
    const s1 = S.summarize(write(ID(1), [...before, ...quietTurn]));
    const only = [ask('A notice'), say(text('-'))];
    const s2 = S.summarize(write(ID(2), only));
    const long = [...before];
    for (let i = 0; i < 40; i++) long.push(ask(`A notice ${i}: ${'x'.repeat(8 * 1024)}`), say(text('-')));
    const f3 = write(ID(3), long);
    const s3 = S.summarize(f3);
    eq([s1.lastReplyAt === answered, s1.saidAt === timeOf(quietTurn[3]), s2.lastReplyAt, s2.saidAt === timeOf(only[1]), fs.statSync(f3).size > 256 * 1024, s3.lastReplyAt === answered],
      [true, true, 0, true, true, true],
      'a transcript\'s summary gives the reply before its quiet turns as the last one, and the last reply of any kind as saidAt; '
      + 'quiet turns that fill the tail it reads first are read past');
  }

  /* ---------- a conversation open here ---------- */
  const fakeDir = tmp('quiet-fake');
  const fake = path.join(fakeDir, 'fake-claude.js');
  /* The stand-in, which answers `say:<words>` with those words, and `stepsay:<words>` with them after running a command. */
  const source = fakeProgram.toString()
    .replace('streamText(msgId, 0, `echo: ${text}`);', 'streamText(msgId, 0, text.startsWith(\'say:\') ? text.slice(4) : `echo: ${text}`);')
    .replace("if (text === 'step') {", "if (text === 'step' || text.startsWith('stepsay:')) {")
    .replace('streamText(next, 0, `stepped${read(taken)}`);', 'streamText(next, 0, text.startsWith(\'stepsay:\') ? text.slice(8) : `stepped${read(taken)}`);');
  eq([source.includes("text.startsWith('say:') ? text.slice(4)"), source.includes("text.startsWith('stepsay:')) {"), source.includes("text.startsWith('stepsay:') ? text.slice(8)")],
    [true, true, true], 'the stand-in answers in the words it is given');
  fs.writeFileSync(fake, `'use strict';\n(${source})();\n`);
  const config = tmp('quiet-config');
  fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
  const cwd = tmp('quiet-cwd');
  const pdir = path.join(config, 'projects', S.projectName(cwd));
  fs.mkdirSync(pdir, { recursive: true });
  const line = (o) => `${JSON.stringify(o)}\n`;
  const user = (id, uuid, words, when) => line({ parentUuid: null, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'user',
    message: { role: 'user', content: words }, uuid, timestamp: when, origin: { kind: 'human' } });
  const reply = (id, uuid, parent, words, when) => line({ parentUuid: parent, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli',
    type: 'assistant', message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: words }], stop_reason: 'end_turn' }, uuid, timestamp: when });
  const transcript = (id, k, when) => {
    const file = path.join(pdir, `${id}.jsonl`);
    fs.writeFileSync(file, user(id, ID(500 + k), 'Open me', when) + reply(id, ID(600 + k), ID(500 + k), 'Yes.', when));
    return file;
  };
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const engine = createEngine({ env, storageDir: tmp('quiet-storage'), channels: () => [{ name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Fake' } }], log: () => {} });
  const row = async (id) => (await engine.listSessions({ folders: [cwd] })).find((r) => r.id === id) || {};
  try {
    /* Turns run here. */
    {
      const id = ID(11), opened = Date.parse('2026-12-05T10:00:02.000Z');
      transcript(id, 11, new Date(opened).toISOString());
      const c = await engine.session(id, { cwd });
      /* The last-reply time at each text of a turn, which the conversation host records as the turn goes. */
      const atText = [];
      const offText = c.on((ev) => { if (ev && ev.type === 'text') atText.push(c.lastReplyAt); });
      await withTimeout(c.send('say:[[quiet]]'), 20000, 'a quiet turn');
      eq([atText.length > 0, atText.every((x) => x === opened)], [true, true],
        'while a turn answers [[quiet]] its words do not move the last reply, so that nothing reads it as a reply before the turn ends');
      eq([c.status, c.lastReplyAt, (await row(id)).lastReplyAt, c.lastSaidAt > opened, c.lastActiveAt > opened], ['idle', opened, opened, true, true],
        'a turn run here that answers [[quiet]] leaves the conversation\'s last reply, and its row\'s, at the reply before it, and is activity all the same');
      await withTimeout(c.send('stepsay:-'), 20000, 'a command, then a dash');
      eq([c.lastReplyAt, (await row(id)).lastReplyAt], [opened, opened], 'so does a turn that runs a command and then answers with a dash');
      atText.length = 0;
      await withTimeout(c.send('say:Done.'), 20000, 'a turn in words');
      const done = c.lastReplyAt;
      offText();
      eq([atText.length > 0, atText.every((x) => x > opened)], [true, true], 'words meant to be read move the last reply as they come');
      eq([done > opened, (await row(id)).lastReplyAt], [true, done], 'a turn that answers in words is the last reply');
      await withTimeout(c.send('say: — '), 20000, 'a dash of another kind');
      eq([c.lastReplyAt, (await row(id)).lastReplyAt], [done, done], 'a quiet turn after it leaves the last reply at that one');
      await withTimeout(c.send('say:[[quiet]] for now'), 20000, 'words beside [[quiet]]');
      eq(c.lastReplyAt > done, true, 'words beside [[quiet]] are a reply');
      c.dispose();
    }

    /* Turns another process added, given once none has the conversation open. */
    {
      const id = ID(12), opened = Date.parse('2026-12-05T11:00:02.000Z');
      const file = transcript(id, 12, new Date(opened).toISOString());
      const c = await engine.session(id, { cwd });
      await c.history();
      eq(await c.catchUp(), 0, 'nothing to give while the transcript is as it was');
      fs.appendFileSync(file, user(id, ID(701), 'A notice', '2026-12-05T11:05:00.000Z') + reply(id, ID(702), ID(701), '[[quiet]]', '2026-12-05T11:05:02.000Z'));
      eq(await c.catchUp(), 1, 'the quiet turn is given');
      eq([c.lastReplyAt, (await row(id)).lastReplyAt, c.lastSaidAt >= Date.parse('2026-12-05T11:05:02.000Z')], [opened, opened, true],
        'a quiet turn another process added leaves the last reply at the one before it, in the conversation and in its row');
      fs.appendFileSync(file, user(id, ID(703), 'And now?', '2026-12-05T11:06:00.000Z') + reply(id, ID(704), ID(703), 'Here it is.', '2026-12-05T11:06:02.000Z'));
      eq(await c.catchUp(), 1, 'the next turn is given');
      const after = Date.parse('2026-12-05T11:06:02.000Z');
      eq([c.lastReplyAt >= after, (await row(id)).lastReplyAt >= after], [true, true], 'a turn in words another process added is the last reply');
      c.dispose();
    }

    /* Opened on a transcript whose replies are all quiet. */
    {
      const id = ID(13);
      const file = path.join(pdir, `${id}.jsonl`);
      fs.writeFileSync(file, user(id, ID(801), 'A notice', '2026-12-05T12:00:00.000Z') + reply(id, ID(802), ID(801), '-', '2026-12-05T12:00:02.000Z'));
      const c = await engine.session(id, { cwd });
      const listed = await row(id);
      eq([c.lastReplyAt, c.lastSaidAt, listed.id, listed.lastReplyAt || 0], [0, Date.parse('2026-12-05T12:00:02.000Z'), id, 0],
        'a conversation opened on a transcript whose replies are all quiet has no last reply, in it or in its row');
      c.dispose();
    }
  } finally {
    await engine.dispose();
  }
};
