// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The channel a Claude Code conversation runs on (src/engines/claude/channel-pin.js): a conversation started on no
 * channel of its own keeps the one its program started the session on, so that a channel added before it, or the
 * channels reordered, neither moves it nor stops its program, and it goes on there after a reload; a new conversation
 * takes the first channel as the list stands; a conversation whose channel is removed goes on on a channel that keeps
 * its conversations in the same Claude Code folder, and with none, the program's "No conversation found" is said as
 * Claude Code's panel says it.
 *
 * The stand-in program is 96b's fake program behind a script that writes the transcript where Claude Code writes it, in
 * the Claude Code folder its channel names, as a session starts, and that fails a resume whose transcript that folder
 * does not have the way claude 2.1.347 fails it: a result naming resume_target_not_found, the words on its error output,
 * exit code 1.
 */
const fs = require('fs');
const path = require('path');

function purePart({ eq, root }) {
  const pin = require(path.join(root, 'src', 'engines', 'claude', 'channel-pin.js'));
  const ch = (name, home) => ({ name, program: '', args: [], env: { HOME_OF: home } });
  const homeOf = (c) => c.env.HOME_OF;
  const work = ch('Work', '/a'), other = ch('Other', '/a'), empty = ch('Empty', '/b');
  eq([pin.given([work, empty], 'Empty'), pin.given([work, empty], 'Gone'), pin.given([work, empty], '')], ['Empty', '', ''],
    'a conversation keeps from the start only a channel the list has');
  eq([pin.current([empty, work], 'Work').name, pin.current([empty, work], '').name], ['Work', 'Empty'],
    'one that keeps a channel reads as it wherever the list puts it; one that keeps none reads as the first');
  eq([pin.current([empty, other], 'Work', { home: '/a', homeOf }).name, pin.current([empty], 'Work', { home: '/a', homeOf }).name], ['Other', 'Empty'],
    'one whose channel is gone reads as the first channel of the folder it last ran in, else as the first');
  const has = (c) => homeOf(c) === '/a';
  eq([pin.startOn([empty, work], 'Work', { filed: true, has }).name, pin.startOn([work, empty], 'Empty', { filed: true, has }).name,
    pin.startOn([work, empty], 'Empty', { filed: false, has }).name, pin.startOn([empty], 'Empty', { filed: true, has }).name],
  ['Work', 'Work', 'Empty', 'Empty'],
  'a start with a transcript runs on a channel whose folder has it, its own first; one with none stays on its own');
  eq([pin.openOn([empty, other, work], 'Work', ['Other', 'Work']), pin.openOn([empty, other], 'Work', ['Other']),
    pin.openOn([empty, work], 'Empty', ['Work'], () => false), pin.openOn([empty, work], '', ['Work'])],
  ['Work', 'Other', 'Work', 'Work'],
  'a conversation opens on the channel it last ran on while that one has its transcript, else on the first of the folder that has it');
  const said = 'No conversation found with session ID: 3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
  eq([pin.resumeFailure(said), pin.resumeFailure('other words', 'resume_target_not_found'), pin.resumeFailure('Claude Code exited with code 1.')],
    [pin.NOT_FOUND_TEXT, pin.NOT_FOUND_TEXT, 'Claude Code exited with code 1.'],
    'a resume that found no transcript is said as Claude Code\'s panel says it, by its words or its startup_failure_reason');
  eq(pin.NOT_FOUND_TEXT, 'Couldn’t load this session’s saved history, so it can’t be continued.', 'in the panel\'s own words');
}

/* The script in front of the fake program. FAKE_PROJECT_NAME is the project folder of the conversation's folder. */
const WRAPPER = (fakeSource) => `'use strict';
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : ''; };
const dir = path.join(process.env.CLAUDE_CONFIG_DIR, 'projects', process.env.FAKE_PROJECT_NAME);
const resume = opt('--resume');
const started = opt('--session-id');
if (resume && !fs.existsSync(path.join(dir, resume + '.jsonl'))) {
  if (process.env.FAKE_CLAUDE_LOG) fs.appendFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify({ args, env: { FAKE_CHANNEL: process.env.FAKE_CHANNEL }, missing: true }) + '\\n');
  const said = 'No conversation found with session ID: ' + resume;
  process.stdout.write(JSON.stringify({ type: 'result', subtype: 'error_during_execution', is_error: true, num_turns: 0, session_id: resume, total_cost_usd: 0,
    usage: { input_tokens: 0, output_tokens: 0 }, modelUsage: {}, errors: [said], startup_failure_reason: 'resume_target_not_found', uuid: '00000000-0000-4000-8000-00000000f00d' }) + '\\n',
  () => process.stderr.write(said + '\\n', () => process.exit(1)));
} else {
  if (started) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, started + '.jsonl'), JSON.stringify({ parentUuid: null, isSidechain: false, cwd: process.cwd(), sessionId: started, version: '2.1.347',
      type: 'user', message: { role: 'user', content: 'hello' }, uuid: '00000000-0000-4000-8000-00000000beef', timestamp: new Date().toISOString() }) + '\\n');
  }
  (${fakeSource})();
}
`;

async function enginePart({ eq, tmp, wait, root }) {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const pin = require(path.join(root, 'src', 'engines', 'claude', 'channel-pin.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const wrapper = path.join(tmp('pin-fake'), 'claude-wrapper.js');
  fs.writeFileSync(wrapper, WRAPPER(fakeProgram.toString()));
  const cwd = tmp('pin-cwd');
  const log = path.join(tmp('pin-log'), 'starts.jsonl');
  const signed = tmp('pin-config-signed'), empty = tmp('pin-config-empty');
  const channel = (name, config, more = {}) => ({ name, program: process.execPath, args: [wrapper],
    env: { CLAUDE_CONFIG_DIR: config, FAKE_CHANNEL: name, FAKE_CLAUDE_LOG: log, FAKE_PROJECT_NAME: S.projectName(cwd), ...more } });
  /* Work signs in through Amazon Bedrock, as its settings say; Bare has an empty Claude Code folder and no sign-in. */
  const work = channel('Work', signed, { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2' }), other = channel('Other', signed), bare = channel('Bare', empty);
  const base = { ...process.env, PATH: '/nowhere' };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CONFIG_DIR']) delete base[k];
  const storageDir = tmp('pin-store');
  const made = [];
  const engineWith = (list) => {
    const box = { chans: list, subs: new Set() };
    box.engine = createEngine({ env: base, storageDir, log: () => {}, channels: () => box.chans,
      onDidChangeChannels: (fn) => { box.subs.add(fn); return { dispose: () => box.subs.delete(fn) }; } });
    box.set = (next) => { box.chans = next; for (const fn of box.subs) fn(); };
    made.push(box.engine);
    return box;
  };
  const records = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const starts = () => records().filter((r) => Array.isArray(r.args));
  const lastStart = () => starts().pop() || { args: [], env: {} };
  const resumed = (s, id) => s.args.includes('--resume') && s.args[s.args.indexOf('--resume') + 1] === id;
  const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await wait(20); return fn(); };
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  /* The Sign-in row's value and words, and whether Sign in is offered, which puts up the page's sign-in page. */
  const signIn = (engine, id) => {
    const info = engine.accountInfo(id) || {};
    const row = (info.rows || []).find((x) => /^Sign-in/.test(x.label)) || {};
    return { value: row.value, tooltip: row.tooltip, offered: (info.links || []).some((l) => l.label === 'Sign in') };
  };
  const kept = (id) => { try { return (JSON.parse(fs.readFileSync(path.join(storageDir, 'claude-choices.json'), 'utf8'))[id] || {}).channel || ''; } catch (_) { return ''; } };
  try {
    /* ---------- the channels reordered under a conversation that named none ---------- */
    const one = engineWith([work]);
    const c = await one.engine.createSession(cwd, {});
    const first = await withTimeout(c.send('hello'), 20000, 'the first message');
    eq([first.reason, lastStart().env.FAKE_CHANNEL, c.channel(), kept(c.id)], ['endTurn', 'Work', 'Work', 'Work'],
      'a conversation that names no channel starts on the first one, and keeps it once its program has the session');
    const before = { starts: starts().length, signIn: signIn(one.engine, c.id) };
    one.set([bare, work]);
    await wait(300);
    eq([c.running(), starts().length, c.channel(), signIn(one.engine, c.id)], [true, before.starts, 'Work', before.signIn],
      'a channel added before it leaves it on its channel: its program goes on, and Account & usage says the same sign-in as its process reported');
    const again = await withTimeout(c.send('again'), 20000, 'a message after the change');
    eq([again.reason, starts().length], ['endTurn', before.starts], 'the next message goes to the same program');
    c.stop('the check ends its process');
    await until(() => !c.running());
    /* With no process running, a change of the channels has Account & usage read the sign-in from the settings: those of
       the channel it runs on, not of the first one. */
    one.set([bare, work].map((x) => ({ ...x, env: { ...x.env } })));
    const files = signIn(one.engine, c.id);
    eq([files.value !== 'Not signed in', /Bedrock/i.test(`${files.value} ${files.tooltip}`), files.offered], [true, true, false],
      'with its process stopped, Account & usage reads how its own channel signs in, Amazon Bedrock, and offers no Sign in, so the page puts up no sign-in page');
    const third = await withTimeout(c.send('after a restart'), 20000, 'a message that starts the program again');
    eq([third.reason, lastStart().env.FAKE_CHANNEL, resumed(lastStart(), c.id)], ['endTurn', 'Work', true],
      'the next start of its program, after the change, is on the channel it started on and resumes it there');

    /* ---------- a new conversation takes the first channel as the list stands now ---------- */
    const fresh = await one.engine.createSession(cwd, {});
    const n = await withTimeout(fresh.send('new one'), 20000, 'a new conversation\'s first message');
    eq([n.reason, lastStart().env.FAKE_CHANNEL, fresh.channel()], ['endTurn', 'Bare', 'Bare'], 'a new conversation starts on the first channel of the list as it is now');
    fresh.dispose();

    /* ---------- a reload, two channels sharing its folder in another order ---------- */
    c.stop('the window closes');
    await until(() => !c.running());
    made.splice(made.indexOf(one.engine), 1);
    await one.engine.dispose();
    const two = engineWith([other, bare, work]);
    const back = await two.engine.session(c.id, { cwd });
    eq(back.channel(), 'Work', 'opened again where another channel of the same folder comes first, it is on the channel it ran on');
    const r = await withTimeout(back.send('after the reload'), 20000, 'a message after the reload');
    eq([r.reason, lastStart().env.FAKE_CHANNEL, resumed(lastStart(), c.id)], ['endTurn', 'Work', true], 'and its program starts there');

    /* ---------- its own channel removed ---------- */
    two.set([bare, other]);
    eq(await until(() => !back.running()), true, 'its channel removed, its program is let go, as one its channel would now start otherwise');
    eq(back.channel(), 'Other', 'it reads as the channel that keeps its conversations in the folder it ran in');
    const moved = await withTimeout(back.send('on another channel'), 20000, 'a message after its channel was removed');
    eq([moved.reason, lastStart().env.FAKE_CHANNEL, resumed(lastStart(), c.id), kept(c.id)], ['endTurn', 'Other', true, 'Other'],
      'the next message resumes it on that channel, which it keeps from then on');
    two.set([bare]);
    await until(() => !back.running());
    let failed = null;
    const lost = await withTimeout(back.send('with no channel of its folder').catch((e) => { failed = e; return null; }), 20000, 'a message with no channel of its folder');
    const words = failed ? failed.message : lost && lost.error ? lost.error.message : '';
    eq([records().filter((x) => x.missing).length > 0, words], [true, pin.NOT_FOUND_TEXT],
      'with no channel of its folder left, the program finds no transcript of it, which is said as Claude Code\'s panel says it');
  } finally {
    for (const e of made) await e.dispose();
  }
}

module.exports = async (h) => {
  purePart(h);
  await enginePart(h);
};
