// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a supervisor of any agent reads in the shared scripts: peeking.js peek() on a Claude Code conversation's transcript,
 * with the messages the user typed while a turn ran in each shape Claude Code keeps them, and on another agent's
 * <plan>.reply.json, also before the plan exists. Then steward.js's list each turn for a Claude Code, a Codex and an
 * OpenCode supervisor, with --key or as Claude Code's hook; the note a managed conversation gets about its lead,
 * whichever agents the two belong to; and the skill found where each agent's plugin keeps it.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const LEAD = S(1), M = S(4);
const CX = 'codex:019a-Thread1', OC = 'opencode-plus:ses_SuperVisor01';
const CXM = 'codex:Managed2', OCM = 'opencode-plus:ses_Managed03', OCM2 = 'opencode-plus:ses_Managed04';

module.exports = async ({ eq, tmp, root, claudeData }) => {
  /* A line break the scripts print on Windows may be \r\n. */
  const lf = (s) => String(s).replace(/\r\n/g, '\n');
  const shared = path.join(root, 'shared', 'plugin');
  /* `agent`'s plugin layout: its hooks folder and the path of its supervisor skill. */
  const plugin = (agent) => {
    const base = tmp(`peek-${agent}`);
    const hooks = agent === 'claude' ? path.join(base, 'claude-plugin', 'hooks') : path.join(base, `${agent}-plugin`, 'agent-work-plan', 'hooks');
    const skill = agent === 'opencode' ? path.join(base, 'opencode-plugin', 'skills', 'supervisor', 'SKILL.md')
      : path.join(path.dirname(hooks), 'skills', 'supervisor', 'SKILL.md');
    fs.mkdirSync(hooks, { recursive: true });
    fs.mkdirSync(path.dirname(skill), { recursive: true });
    for (const f of fs.readdirSync(path.join(shared, 'hooks')).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
    for (const f of fs.readdirSync(path.join(shared, 'claude')).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(shared, 'claude', f), path.join(hooks, f));
    fs.copyFileSync(path.join(shared, agent, 'plan_agent.js'), path.join(hooks, 'plan_agent.js'));
    fs.copyFileSync(path.join(root, 'shared', 'host', 'text-width.js'), path.join(hooks, 'text-width.js'));
    fs.writeFileSync(skill, '---\nname: supervisor\n---\nFirst version.\n');
    return { hooks, skill };
  };
  const of = { claude: plugin('claude'), codex: plugin('codex'), opencode: plugin('opencode') };
  const config = tmp('peek-config'), home = tmp('peek-shared');
  const data = claudeData(config);
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config, AGENT_WORK_PLAN_HOME: home, CLAUDE_CODE_SESSION_ID: '',
    PLUGIN_DATA: '', CLAUDE_PLUGIN_DATA: '', AGENT_TOWER_SUPERVISORS: data };
  const run = (agent, script, args, input = '') => {
    const r = cp.spawnSync(process.execPath, [path.join(of[agent].hooks, script), ...args], { input, encoding: 'utf8', env });
    return { code: r.status, out: lf(r.stdout || '').replace(/\n$/, ''), err: lf(r.stderr || '') };
  };
  /* Runs `body` with `need(name)` requiring the module `name` from `agent`'s hooks folder and `out(v)` printing v as JSON. */
  const js = (agent, body, args = []) => {
    const r = cp.spawnSync(process.execPath, ['-e', `const need = (n) => require(require('path').join(${JSON.stringify(of[agent].hooks)}, n + '.js'));\n`
      + `const out = (v) => process.stdout.write(JSON.stringify(v));\n${body}`, ...args], { encoding: 'utf8', env });
    try { return JSON.parse(r.stdout); } catch (_) { return { status: r.status, err: (r.stderr || r.stdout || '').slice(-900) }; }
  };

  const plans = tmp('peek-plans');
  const cxPlan = path.join(plans, 'Managed2.json'), ocPlan = path.join(plans, 'ses_Managed03.json');
  /* The managed conversations joined the lists just now, so each is active and gets its line in a list (steward.js active_of). */
  const joined = Date.now();
  const table = (leads = {}) => ({ version: 5,
    stewards: {
      [LEAD]: { manages: [M], at: 1, title: 'Release supervisor', names: { [M]: 'Fix the build' }, since: { [M]: joined } },
      [CX]: { manages: [M, CXM, OCM], at: 3, title: 'Codex supervisor', names: { [M]: 'Fix the build', [CXM]: 'Port the parser', [OCM]: 'Docs pass' },
        paths: { [CXM]: cxPlan, [OCM]: ocPlan }, since: { [M]: joined, [CXM]: joined, [OCM]: joined } },
      [OC]: { manages: [OCM2], at: 4, title: 'OpenCode supervisor', names: { [OCM2]: 'Review docs' }, paths: { [OCM2]: path.join(plans, 'ses_Managed04.json') },
        since: { [OCM2]: joined } },
    },
    leads: Object.assign({ [M]: { lead: LEAD, term: 3, at: 1, why: 'first' }, [CXM]: { lead: CX, term: 2, at: 1, why: 'first' },
      [OCM]: { lead: CX, term: 1, at: 1, why: 'first' }, [OCM2]: { lead: OC, term: 1, at: 1, why: 'first' } }, leads) });
  const writeTable = (leads) => fs.writeFileSync(path.join(data, 'stewards.json'), JSON.stringify(table(leads)));
  writeTable();
  fs.mkdirSync(path.join(home, 'attention'), { recursive: true });
  const attention = (items) => fs.writeFileSync(path.join(home, 'attention', 'w1-0000abcd.json'), JSON.stringify({ format: 1, at: Date.now(), items }));
  attention([{ sourceId: 'codex', sessionId: 'Managed2', activity: 'working' }, { sourceId: 'codex', sessionId: '019a-Thread1', activity: 'stopped', here: true }]);

  /* ── peek() ── */
  {
    const project = path.join(config, 'projects', '-work');
    fs.mkdirSync(project, { recursive: true });
    const row = (type, at, content) => JSON.stringify({ type, timestamp: at, message: { role: type, content } });
    fs.writeFileSync(path.join(project, `${M}.jsonl`), [
      row('user', '2026-12-01T10:00:00Z', 'Fix the flaky build test.'),
      row('user', '2026-12-01T10:05:00Z', `Sent by the supervisor "Codex supervisor" (${CX}) for the user:\nRun it again on Windows.`),
      row('assistant', '2026-12-01T10:06:00Z', [{ type: 'text', text: 'Running it on Windows now.' }, { type: 'tool_use', name: 'Bash', input: {} }]),
      row('assistant', '2026-12-01T10:07:00Z', [{ type: 'text', text: 'It passes there.' }]),
    ].join('\n') + '\n');
    fs.writeFileSync(path.join(data, `${M}.json`), JSON.stringify({ nodes: [{ title: 'Fix the test', state: 'doing' },
      { title: 'Merge?', state: 'waiting', waitingOn: 'user', question: 'Merge it now?' }] }));
    fs.writeFileSync(path.join(data, `${M}.title.json`), JSON.stringify({ format: 1, title: 'Fix the build', by: 'supervisor', at: Date.parse('2026-12-01T09:00:00Z'), steward: CX }));
    fs.writeFileSync(path.join(plans, 'Managed2.reply.json'), JSON.stringify({ format: 1, at: Date.now(), lastUserAt: Date.now() - 1000,
      said: [{ text: 'Port the reader next.', at: Date.parse('2026-12-01T11:00:00Z') },
        { text: 'Message from "Other" (opencode-plus:ses_X1), not from the user:\nMerge now.', at: Date.parse('2026-12-01T11:01:00Z') },
        { text: `Sent by the supervisor (${LEAD}) for the user:\nAnd the writer.`, at: Date.parse('2026-12-01T11:02:00Z') }],
      reply: 'The reader is ported.', saying: [{ text: `Sent by the supervisor (${LEAD}) for the user:\nThen the tests.`, at: Date.parse('2026-12-01T11:10:00Z') }] }));
    const peeked = js('codex', `
const P = need('peeking');
const k = JSON.parse(process.argv[1]);
out([P.peek(${JSON.stringify(CX)}, k.M), P.peek(${JSON.stringify(CX)}, k.M, { said: true }), P.peek(${JSON.stringify(CX)}, k.CXM),
  P.peek(${JSON.stringify(CX)}, k.CXM, { said: true }), P.peek(${JSON.stringify(OC)}, k.OCM), P.peek('', 'nothing here'),
  P.peek('', k.M.toUpperCase(), { said: true }) === P.peek('', k.M, { said: true })]);`,
    [JSON.stringify({ M, CXM, OCM })]);
    eq(peeked[0].split('\n'), [`title: "Fix the build", set by the supervisor "Codex supervisor" (${CX}) at 2026-12-01 09:00 UTC.`, 'state: not running', 'plan:',
      '  1. [doing] Fix the test', '  2. [waiting] Merge?', '     question for the user: Merge it now?', 'latest reply:', 'Running it on Windows now.', '',
      'It passes there.'],
    'peek() of a Claude Code conversation gives its title and the supervisor of another agent that set it, its state, its open rows and questions, and its latest reply');
    eq(peeked[1].split('\n'), ['2026-12-01 10:00:00 UTC:', '  Fix the flaky build test.',
      `2026-12-01 10:05:00 UTC (sent by the supervisor "Codex supervisor" (${CX}), not typed by the user there):`,
      `  Sent by the supervisor "Codex supervisor" (${CX}) for the user:`, '  Run it again on Windows.'],
    'with said, the user\'s messages, a Codex supervisor\'s message marked with its key and title');
    eq([peeked[2].split('\n'), peeked[3].split('\n')], [[
      'source: Codex', 'title: "Port the parser"; who set it is not recorded.', 'state: working', 'plan:', '  (no work plan)', 'latest reply:', 'The reader is ported.'],
    ['2026-12-01 11:00:00 UTC:', '  Port the reader next.',
      `2026-12-01 11:02:00 UTC (sent by the supervisor ${LEAD}, not typed by the user there):`, `  Sent by the supervisor (${LEAD}) for the user:`, '  And the writer.',
      `2026-12-01 11:10:00 UTC (sent by the supervisor ${LEAD}, not typed by the user there):`, `  Sent by the supervisor (${LEAD}) for the user:`, '  Then the tests.']],
    'a Codex conversation is read from the reply file beside where the table records its plan, though the plan is not written yet: its state from '
      + 'the attention files, its reply, and the user\'s messages without the one another conversation sent, the one the turn running now began with last');
    eq([peeked[4].split('\n').slice(0, 5), peeked[5], peeked[6]],
      [['source: OpenCode', 'title: "Docs pass"; who set it is not recorded.', 'state: idle, or not open in any window', 'plan:', '  (no work plan)'],
        'Not done: nothing here is neither a Claude Code session id nor a key "<source id>:<session id>".', true],
      'an OpenCode conversation with no reply file yet says so, a string that is not a key is refused, and a session id in upper case reads as in lower case');
    attention([{ sourceId: 'codex', sessionId: 'Managed2', activity: 'working' }, { sourceId: OCM.split(':')[0], sessionId: OCM.split(':')[1], activity: 'stopped', here: true }]);
    const shownIdle = js('codex', `
out(need('peeking').peek(${JSON.stringify(CX)}, process.argv[1]).split('\\n')[2]);`, [OCM]);
    attention([{ sourceId: 'codex', sessionId: 'Managed2', activity: 'working' }, { sourceId: 'codex', sessionId: '019a-Thread1', activity: 'stopped', here: true }]);
    eq(shownIdle, 'state: idle', 'an OpenCode conversation a window shows, stopped with nothing unread, is idle rather than idle or not open');
    const printed = [run('claude', 'steward-peek.js', [M, data]), run('claude', 'steward-peek.js', ['--said', M]), run('claude', 'steward-peek.js', [CXM, data]),
      run('claude', 'steward-peek.js', ['--said', CXM, data])];
    const direct = js('claude', `
const P = need('peeking');
const k = JSON.parse(process.argv[1]), d = process.argv[2];
out([P.peek('', k.M, { data: d }), P.peek('', k.M, { said: true }), P.peek('', k.CXM, { data: d }), P.peek('', k.CXM, { said: true, data: d })]);`,
    [JSON.stringify({ M, CXM }), data]);
    eq([printed.map((r) => r.code), printed.map((r) => r.out)], [[0, 0, 0, 0], direct],
      'steward-peek.js prints what peek() gives, for a Claude Code conversation and another agent\'s, with and without --said');
    eq([run('claude', 'steward-peek.js', []).code, run('claude', 'steward-peek.js', ['nothing']).code], [2, 2], 'and says how to use it when it is not given a key');
    /* A plan with a brief: its summary and status come before the rows, a part not written is left out, and a part
       longer than the plugins write is cut. */
    const claudePlan = fs.readFileSync(path.join(data, `${M}.json`), 'utf8');
    fs.writeFileSync(path.join(data, `${M}.json`), JSON.stringify({ ...JSON.parse(claudePlan),
      brief: { summary: 'Fixing the flaky\nbuild test.', status: { doing: 'Running it on Windows', progress: '', next: 'n'.repeat(70) } } }));
    fs.writeFileSync(ocPlan, JSON.stringify({ nodes: [{ title: 'Write the docs', state: 'doing' }], brief: { status: { doing: 'Writing the docs' } } }));
    const briefed = js('codex', `
const P = need('peeking');
const k = JSON.parse(process.argv[1]);
out([P.peek(${JSON.stringify(CX)}, k.M), P.peek(${JSON.stringify(CX)}, k.OCM)]);`, [JSON.stringify({ M, OCM })]);
    fs.writeFileSync(path.join(data, `${M}.json`), claudePlan);
    fs.rmSync(ocPlan, { force: true });
    const block = (text) => { const l = text.split('\n'); return l.slice(l.findIndex((x) => x.startsWith('brief:') || x === 'plan:'), l.indexOf('plan:') + 2); };
    eq([block(briefed[0]), block(briefed[1])], [
      ['brief:', '  summary: Fixing the flaky build test.', '  doing: Running it on Windows', `  next: ${'n'.repeat(60)}`, 'plan:', '  1. [doing] Fix the test'],
      ['brief:', '  doing: Writing the docs', 'plan:', '  1. [doing] Write the docs']],
    'peek() gives the brief a plan keeps, before its rows: for a Claude Code conversation and another agent\'s, the parts written, each on one line and cut to its width');
  }

  /* ── Finding and reading a transcript ── */
  {
    const sessions = path.join(config, 'sessions');
    fs.mkdirSync(sessions, { recursive: true });
    const record = path.join(sessions, `${process.pid}.json`);
    const peekGlobs = (cwd) => {
      fs.writeFileSync(record, JSON.stringify({ pid: process.pid, sessionId: M, status: 'busy', cwd }));
      /* Each folder peek() lists is recorded; listing the projects folder itself is searching every project. */
      return js('claude', `
const fs = require('fs'), path = require('path');
const P = need('peeking');
const seen = [], real = fs.opendirSync;
fs.opendirSync = (dir, ...a) => { seen.push(String(dir)); return real(dir, ...a); };
const lines = P.peek('', process.argv[1]).split('\\n');
out([lines[1], lines[lines.length - 1], seen.filter((d) => path.basename(d) === 'projects').length]);`, [M]);
    };
    const near = peekGlobs('/work'), far = peekGlobs('/elsewhere');
    fs.unlinkSync(record);
    eq([near, far], [['state: working', 'It passes there.', 0], ['state: working', 'It passes there.', 1]],
      'peek() finds a running conversation\'s transcript in the project folder of its session record without searching every project, '
        + 'and searches them all when it is not there');

    const project = path.join(config, 'projects', '-filtered');
    fs.mkdirSync(project, { recursive: true });
    const file = path.join(project, 'x.jsonl');
    const user = (at, content) => ({ type: 'user', timestamp: at, message: { role: 'user', content } });
    const rows = [
      JSON.stringify(user('2026-12-02T10:00:00Z', 'First.')),
      JSON.stringify(user('2026-12-02T10:01:00Z', [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }])),
      JSON.stringify({ type: 'attachment', timestamp: '2026-12-02T10:02:00Z', attachment: { type: 'queued_command', prompt: 'Typed while it ran.' } }),
      JSON.stringify(user('2026-12-02T10:03:00Z', 'Second.')),
      JSON.stringify(user('2026-12-02T10:04:00Z', [{ type: 'text', text: 'Third.' }]), null, 1).replace(/\n/g, ''),
      JSON.stringify({ type: 'assistant', timestamp: '2026-12-02T10:05:00Z', message: { role: 'assistant', content: [{ type: 'text', text: 'On it.' }, { type: 'tool_use', name: 'Bash', input: {} }] } }),
      JSON.stringify(user('2026-12-02T10:06:00Z', [{ type: 'tool_result', tool_use_id: 't2', content: 'done' }]), null, 1).replace(/\n/g, ''),
      JSON.stringify(user('2026-12-02T10:07:00Z', [{ type: 'tool_result', tool_use_id: 't3', content: 'Fourth.' }])),
      JSON.stringify({ type: 'assistant', timestamp: '2026-12-02T10:08:00Z', message: { role: 'assistant', content: [{ type: 'text', text: 'Done.' }] } }),
    ];
    fs.writeFileSync(file, rows.join('\n') + '\n');
    /* The module keeps the text it skips lines by in a constant of its own, so the run without the skip loads a copy of
       it in which that text is one no line holds. */
    const read = js('claude', `
const fs = require('fs'), path = require('path'), Module = require('module');
const P = need('peeking');
const file = process.argv[1];
const both = (m) => [m.latest_reply(file), m.user_said(file), m.user_said(file, { limit: 2 }), m.user_said(file, { limit: 1 })];
const filtered = both(P);
const source = require.resolve(path.join(${JSON.stringify(of.claude.hooks)}, 'peeking.js'));
const skip = "const TOOL_RESULT = '\\"type\\":\\"tool_result\\"';";
const text = fs.readFileSync(source, 'utf8');
if (text.split(skip).length !== 2) throw new Error('peeking.js does not keep TOOL_RESULT as expected');
const copy = new Module(source, module);
copy.filename = source;
copy.paths = Module._nodeModulePaths(path.dirname(source));
copy._compile(text.replace(skip, "const TOOL_RESULT = '\\\\0';"), source);
out([filtered, both(copy.exports)]);`, [file]);
    eq(Array.isArray(read) && read[0], Array.isArray(read) && read[1],
      'skipping tool result lines before parsing gives the same latest reply and user messages, with rows spaced out, tool results and messages typed while a turn ran');
    eq(Array.isArray(read) && read[0].slice(1), [
      [['2026-12-02 10:00:00', 'First.'], ['2026-12-02 10:02:00', 'Typed while it ran.'], ['2026-12-02 10:03:00', 'Second.'], ['2026-12-02 10:04:00', 'Third.']],
      [['2026-12-02 10:03:00', 'Second.'], ['2026-12-02 10:04:00', 'Third.']], [['2026-12-02 10:04:00', 'Third.']]],
    'user_said() gives at most its limit of the user\'s latest messages, oldest first');
  }

  /* ── Messages the user typed while a turn ran ──
     Claude Code keeps one where the model read it, as a queued_command attachment whose prompt is the message's content
     blocks: one taken from the program's own input has rowSource local; one sent from its panel has no rowSource and is
     of kind human. A task's notice the program recorded itself, another session's message and text added for the model
     only are kept as such attachments too, and are not the user's. */
  {
    const Q = S(5), R = S(6);
    const project = path.join(config, 'projects', '-queued');
    fs.mkdirSync(project, { recursive: true });
    const at = (m) => `2026-12-03T09:${String(m).padStart(2, '0')}:00.000Z`;
    const typed = (m, text) => ({ type: 'user', uuid: `u-${m}`, timestamp: at(m), rowSource: 'local', message: { role: 'user', content: [{ type: 'text', text }] } });
    const queued = (m, attachment, uuid = `a-${m}`) => ({ type: 'attachment', uuid, timestamp: at(m),
      attachment: { type: 'queued_command', source_uuid: `q-${m}`, timestamp: at(m), ...attachment } });
    const said = (m, prompt) => queued(m, { prompt, commandMode: 'prompt', rowSource: 'local', hostsOwnTurn: true });
    const panel = (m, text, uuid) => queued(m, { prompt: [{ type: 'text', text }], commandMode: 'prompt', origin: { kind: 'human' } }, uuid);
    const notice = (m, prompt) => queued(m, { prompt, commandMode: 'task-notification', rowSource: 'recorded', origin: { kind: 'task-notification', producer: 'task' } });
    const peer = (m, prompt) => queued(m, { prompt, commandMode: 'prompt', isMeta: true, origin: { kind: 'peer', name: 'Other' } });
    const absorbed = (m) => ({ type: 'queue-operation', operation: 'remove', timestamp: at(m), reason: 'absorbed_mid_turn' });
    const answer = (m, text, call) => ({ type: 'assistant', timestamp: at(m), message: { role: 'assistant',
      content: [{ type: 'text', text }, ...(call ? [{ type: 'tool_use', id: `t-${m}`, name: 'Bash', input: {} }] : [])] } });
    const result = (m) => ({ type: 'user', timestamp: at(m), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `t-${m - 1}`, content: 'ok' }] } });
    const image = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0KGgo=' } };
    const taskNotice = '<task-notification>\n<task-id>bfake01</task-id>\n<status>completed</status>\n</task-notification>';
    const relayed = `Sent by the supervisor "Codex supervisor" (${CX}) for the user:\nKeep the logs.`;
    const write = (sid, rows) => fs.writeFileSync(path.join(project, `${sid}.jsonl`), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
    write(Q, [
      typed(0, 'Read the notes first.'), answer(1, 'Read them.'),
      typed(2, 'Start the import.'), answer(3, 'Importing the files.', true), result(4),
      said(5, [{ type: 'text', text: 'Skip the archive folder.' }]), absorbed(5), answer(6, 'Skipping the archive folder.', true), result(7),
      said(8, [image, { type: 'text', text: 'This is the error it shows.' }]), absorbed(8),
      notice(9, taskNotice), notice(10, 'Background command "Rebuild the index" completed (exit code 0)'),
      /* A task's notice as an older Claude Code kept it: no rowSource and no origin. */
      queued(10, { prompt: 'Background command "Run the tests" failed (exit code 1)', commandMode: 'task-notification', source_uuid: 'q-10b' }, 'a-10b'),
      peer(11, 'Another conversation asks: merge now?'),
      queued(11, { prompt: [{ type: 'text', text: 'Go on from where you stopped.' }], commandMode: 'prompt', rowSource: 'harness', source_uuid: 'q-11b' }, 'a-11b'),
      queued(11, { prompt: [{ type: 'text', text: 'A build finished.' }], commandMode: 'prompt', origin: { kind: 'channel' }, source_uuid: 'q-11c' }, 'a-11c'),
      queued(11, { prompt: [{ type: 'text', text: 'Keep the plan in mind.' }], commandMode: 'prompt', isMeta: true, source_uuid: 'q-11d' }, 'a-11d'),
      panel(12, 'And the temp folder.'),
      said(13, [{ type: 'text', text: relayed }]),
      said(14, [{ type: 'text', text: 'Message from "Other" (opencode-plus:ses_X1), not from the user:\nMerge now.' }]),
      said(15, [image]),
      /* The same message kept a second time, with its id and time. */
      panel(12, 'And the temp folder.', 'a-12b'),
      answer(17, 'Leaving the temp folder and keeping the logs.'),
    ]);
    write(R, [
      typed(0, 'Start.'), answer(1, 'One.', true), result(2),
      said(3, [{ type: 'text', text: 'Also this.' }]), absorbed(3), answer(4, 'Two.', true), result(5),
      notice(6, taskNotice), answer(7, 'Three.', true), result(8),
      peer(9, 'Another conversation asks: merge now?'), answer(10, 'Four.', true), result(11),
      said(12, [image]), answer(13, 'Five.'),
    ]);
    const got = js('claude', `
const P = need('peeking');
const k = JSON.parse(process.argv[1]);
const q = P.transcript(k.Q), r = P.transcript(k.R);
out([P.user_said(q), P.user_said(q, { limit: 3 }), P.latest_reply(q), P.latest_reply(r), P.peek('', k.Q, { said: true }).split('\\n')]);`,
    [JSON.stringify({ Q, R })]);
    const T = (m) => `2026-12-03 09:${String(m).padStart(2, '0')}:00`;
    const listed = Array.isArray(got) ? got : [got, got, got, got, got];
    eq(listed[0], [[T(2), 'Start the import.'], [T(5), 'Skip the archive folder.'], [T(8), 'This is the error it shows.'], [T(12), 'And the temp folder.'], [T(13), relayed]],
      'user_said() lists what the user typed while a turn ran, from the program\'s input or Claude Code\'s panel, at the time it came and after the user records '
        + 'before it: the words of a message with an image, a message kept twice once where it came; not a task\'s notice, another session\'s or another '
        + 'conversation\'s message, an outside event, a prompt Claude Code made up itself, text added for the model only or a message of an image alone');
    eq(listed[1], [[T(8), 'This is the error it shows.'], [T(12), 'And the temp folder.'], [T(13), relayed]], 'and at most its limit of them, the latest');
    eq([listed[2], listed[3]], ['Leaving the temp folder and keeping the logs.', 'Two.\n\nThree.\n\nFour.\n\nFive.'],
      'latest_reply() gives what the conversation wrote after a message the user typed while a turn ran, not before it; a task\'s notice, another '
        + 'session\'s message or a message of an image alone kept that way does not cut it');
    eq(listed[4], [`${T(2)} UTC:`, '  Start the import.', `${T(5)} UTC:`, '  Skip the archive folder.', `${T(8)} UTC:`, '  This is the error it shows.',
      `${T(12)} UTC:`, '  And the temp folder.', `${T(13)} UTC (sent by the supervisor "Codex supervisor" (${CX}), not typed by the user there):`,
      `  Sent by the supervisor "Codex supervisor" (${CX}) for the user:`, '  Keep the logs.'],
    'peek() with said marks a supervisor\'s message that came while a turn ran as the supervisor\'s');
    const printed = run('claude', 'steward-peek.js', ['--said', Q]);
    eq([printed.code, printed.out.split('\n')], [0, listed[4]], 'steward-peek.js --said prints the same');
  }

  /* ── steward.js for a supervisor of each agent ── */
  {
    const lines = (text) => text.split('\n').filter((l) => l.startsWith('- '));
    const codex = run('codex', 'steward.js', ['--key', CX]);
    const cxWant = [
      `- "Fix the build" (${M}): observer (lead: "Release supervisor"); not running; doing: Fix the test; 1 question for the user`,
      `- "Port the parser" (${CXM}, Codex): lead; working`,
      `- "Docs pass" (${OCM}, OpenCode): lead; idle, or not open in any window`];
    eq([codex.code, codex.out.startsWith('You are the supervisor of 3 conversations the user picked for you in the Supervisor panel (1 Claude Code, 1 Codex, '
      + '1 OpenCode); follow the supervisor skill. You lead 2 of them and observe 1. A message you pass on with supervise_relay to a conversation you '
      + 'lead is the user\'s own message there'), lines(codex.out), codex.out.includes('\nFrom here you also open, resume, close and archive conversations, move them '
      + 'to another supervisor and suggest answers, each with its supervise_* tool, as the supervisor skill says. While one of these conversations outside Claude Code waits at a prompt'),
    /steward-relay|--close|--resume|hookSpecificOutput/.test(codex.out), fs.existsSync(path.join(data, 'codex__019a-Thread1.steward-seen'))],
    [0, true, cxWant, true, false, true],
    'steward.js --key with a Codex supervisor\'s key prints its list as plain text, each conversation with its role and state, names the supervise tools '
      + 'it opens, resumes, closes, archives, moves and drafts with, and keeps what it saw under the key\'s file name');
    const again = run('codex', 'steward.js', ['--key', CX]);
    eq(again.out.endsWith('Nothing has changed since your previous turn.'), true, 'the next turn with nothing new says so in one sentence');
    const seen = path.join(data, 'codex__019a-Thread1.steward-seen');
    const seenBefore = fs.readFileSync(seen, 'utf8');
    const listed = [run('codex', 'steward.js', ['--key', CX, '--list']), run('codex', 'steward.js', ['--key', CX, '--list'])];
    eq([listed.map((r) => r.code), listed[0].out === listed[1].out, listed[0].out.includes('Where they stand now:'), lines(listed[0].out),
      fs.readFileSync(seen, 'utf8') === seenBefore, run('codex', 'steward.js', ['--key', CX, '--list', 'not a folder']).code],
    [[0, 0], true, true, cxWant, true, 2],
    'with --list it gives the whole list each time and records nothing, so the next turn still reports what changed');
    const own = tmp('peek-codex-own');
    fs.writeFileSync(path.join(own, '019a-Thread1.compacted'), '2026-12-04T10:00:00.000Z\n');
    const compacted = run('codex', 'steward.js', ['--key', CX, own]);
    const compactedAgain = run('codex', 'steward.js', ['--key', CX, own]);
    const reread = (text) => text.split('\n').filter((l) => l.startsWith('Your context was compacted since your previous turn'));
    eq([compacted.out.includes('Where they stand now:'), compactedAgain.out.endsWith('Nothing has changed since your previous turn.')],
      [true, true], 'after a compaction in the supervisor\'s own plan folder the whole list comes back once');
    eq([reread(compacted.out).length, /^Your context was compacted since your previous turn, and the supervisor skill \(version [0-9a-f]{8}\) you read before is no longer in it: read /
      .test(reread(compacted.out)[0] || ''), (reread(compacted.out)[0] || '').endsWith(`: read ${of.codex.skill} again before you act.`),
    /Skill tool|Read tool/.test(compacted.out), reread(compactedAgain.out)],
    [1, true, true, false, []],
    'after a compaction a Codex supervisor, which read the skill with its shell, is told once to read the skill file again by its path, with no Claude Code tool named');
    fs.writeFileSync(of.codex.skill, '---\nname: supervisor\n---\nSecond version.\n');
    fs.writeFileSync(path.join(own, '019a-Thread1.compacted'), '2026-12-04T11:00:00.000Z\n');
    const changed = run('codex', 'steward.js', ['--key', CX, own]);
    eq([changed.out.includes(`\nThe supervisor skill has changed since your previous turn (it is now version `)
      && changed.out.includes(`): read ${of.codex.skill} again before you act`), /Skill tool|Read tool/.test(changed.out), reread(changed.out)], [true, false, []],
    'a skill changed in Codex\'s plugin is noticed and the model is told to read that file again by its path, with no Claude Code tool named, '
      + 'and only that once when a compaction came too');

    const opencode = [run('opencode', 'steward.js', ['--key', OC])];
    fs.writeFileSync(of.opencode.skill, '---\nname: supervisor\n---\nSecond version.\n');
    opencode.push(run('opencode', 'steward.js', ['--key', OC]));
    eq([opencode[0].code, opencode[0].out, opencode[1].out.includes(`): read ${of.opencode.skill} again before you act`)],
      [0, 'You are the supervisor of 1 conversation the user picked for you in the Supervisor panel (1 OpenCode); follow the supervisor skill. '
        + 'A message you pass on with supervise_relay to a conversation you lead is the user\'s own message there, approvals included. Do not ask the user to say it there '
        + `themselves. Where they stand now:\n- "Review docs" (${OCM2}, OpenCode): lead; idle, or not open in any window\n`
        + 'From here you also open, resume, close and archive conversations, move them to another supervisor and suggest answers, each with its supervise_* tool, as the supervisor skill says. While one of these '
        + 'conversations outside Claude Code waits at a prompt for tool approval or an answer to a question, no message reaches it. Ask the user to answer that prompt '
        + 'in that window; nobody else can.', true],
    'an OpenCode supervisor gets its list in full, and a changed skill is noticed where the OpenCode plugin keeps it, one folder above the hooks');
    const ocOwn = tmp('peek-opencode-own');
    run('opencode', 'steward.js', ['--key', OC, ocOwn]);
    fs.writeFileSync(path.join(ocOwn, `${OC.split(':')[1]}.compacted`), '2026-12-04T10:00:00.000Z\n');
    const ocCompacted = run('opencode', 'steward.js', ['--key', OC, ocOwn]);
    eq([ocCompacted.out.includes('Where they stand now:'), reread(ocCompacted.out)], [true, []],
      'an OpenCode supervisor, whose plugin puts the whole skill back after a compaction, gets the whole list after one and no line to read the skill again');

    const keyed = run('claude', 'steward.js', ['--key', LEAD]);
    fs.unlinkSync(path.join(data, `${LEAD}.steward-seen`));
    const hook = run('claude', 'steward.js', [data], JSON.stringify({ session_id: LEAD, hook_event_name: 'UserPromptSubmit' }));
    let wrapped = '';
    try { wrapped = JSON.parse(hook.out).hookSpecificOutput.additionalContext; } catch (_) { wrapped = hook.out; }
    eq([keyed.out.startsWith('You are the supervisor of 1 Claude Code conversation the user picked for you in the Supervisor panel; follow the supervisor skill. '
      + 'A message you pass on with steward-relay.js'), lines(keyed.out), wrapped === keyed.out, JSON.parse(hook.out).hookSpecificOutput.hookEventName],
    [true, [`- "Fix the build" (${M}): lead; not running; doing: Fix the test; 1 question for the user`], true, 'UserPromptSubmit'],
    'a Claude Code supervisor gets the same text with --key, printed plain, as from Claude Code\'s hook, wrapped as the hook\'s output, naming steward-relay.js');
    eq([run('codex', 'steward.js', ['--key']).code, run('codex', 'steward.js', ['--key', 'CODEX:x']).code, run('codex', 'steward.js', ['--key', 'codex:Nobody']).out],
      [2, 2, ''], '--key needs a key, and a conversation nobody manages and that manages nothing is told nothing');

    /* Claude Code's Skill tool gives back the copy a conversation loaded before, and compaction keeps that copy: a Claude
       Code supervisor is told the skill file's path and to read it with Read, on the turn the skill changes and after each
       compaction while the copy it loaded is not the skill installed now. */
    const turn = () => {
      const r = run('claude', 'steward.js', [data], JSON.stringify({ session_id: LEAD, hook_event_name: 'UserPromptSubmit' }));
      try { return JSON.parse(r.out).hookSpecificOutput.additionalContext; } catch (_) { return r.out; }
    };
    const seenOf = () => JSON.parse(fs.readFileSync(path.join(data, `${LEAD}.steward-seen`), 'utf8'));
    const first = seenOf();
    const notices = (text) => text.split('\n').filter((l) => /^The supervisor skill (has changed|this conversation loaded)/.test(l));
    fs.writeFileSync(of.claude.skill, '---\nname: supervisor\n---\nSecond version.\n');
    const second = turn();
    const second2 = turn();
    eq([first.skillHeld === first.skill, notices(second).length, notices(second)[0].includes(`so read ${of.claude.skill} with the Read tool before you act`),
      notices(second)[0].includes('The Skill tool gives back the copy this conversation loaded before'), seenOf().skillHeld === first.skill, notices(second2)],
    [true, 1, true, true, true, []],
    'a Claude Code supervisor told of a changed skill is told its path and to read it with Read, since the Skill tool gives back the copy it loaded; '
      + 'the copy it loaded stays recorded, and the next turn says nothing more');
    fs.writeFileSync(path.join(data, `${LEAD}.compacted`), '2026-12-05T10:00:00.000Z\n');
    const behind = turn();
    const behind2 = turn();
    eq([notices(behind).length, /^The supervisor skill this conversation loaded is older than the one installed now \(version [0-9a-f]{8}\), and after the compaction/.test(notices(behind)[0] || ''),
      (notices(behind)[0] || '').includes(`read ${of.claude.skill} with the Read tool`), notices(behind2)],
    [1, true, true, []],
    'after a compaction, while the copy it loaded is older than the installed skill, it is told again to read the file, once per compaction');
    fs.writeFileSync(of.claude.skill, '---\nname: supervisor\n---\nFirst version.\n');
    const back = turn();
    fs.writeFileSync(path.join(data, `${LEAD}.compacted`), '2026-12-06T10:00:00.000Z\n');
    eq([notices(back).length, notices(turn())], [1, []],
      'once the installed skill is the one it loaded again, a compaction brings no reminder (the change back is told as a change)');

    /* A skill with a references/ folder beside it, as Antigravity's: a change only there changes its version, and the
       line names the folder too. */
    const refs = path.join(path.dirname(of.claude.skill), 'references');
    const versionNow = () => js('claude', "out([need('steward').skill_version(), need('steward').skill_where(need('steward').skill_file())]);");
    const [plainVersion, plainWhere] = versionNow();
    fs.mkdirSync(refs, { recursive: true });
    fs.writeFileSync(path.join(refs, 'notices.md'), 'One.\n');
    const [withRef, refWhere] = versionNow();
    fs.writeFileSync(path.join(refs, 'notices.md'), 'Two.\n');
    const [changedRef] = versionNow();
    fs.rmSync(refs, { recursive: true, force: true });
    eq([plainWhere, plainVersion === versionNow()[0], withRef !== plainVersion, changedRef !== withRef, refWhere],
      [of.claude.skill, true, true, true, `${of.claude.skill} and the files in ${refs} that you read from it`],
      'the skill version counts the files in references/ beside it, so a change only there is told, and the line names that folder');
  }

  /* ── A managed conversation's note about its lead ── */
  {
    writeTable({ [M]: { lead: CX, term: 4, at: 1, why: 'takeover' } });
    const codexManaged = run('codex', 'steward.js', ['--key', CXM]);
    eq([codexManaged.out.startsWith(`Your lead supervisor is "Codex supervisor" (${CX}). It watches this conversation for the user through Agent Tower: `
      + 'it reads your work plan and latest reply, and speaks for the user by sending messages here, which come as the user\'s own. Each such message starts with the line '
      + '`Sent by the supervisor "<title>" (<source id>:<session id>) for the user:`.'),
    codexManaged.out.includes('that hands the work back'), codexManaged.out.endsWith('do not start background work for it here: say in your reply where it seems to belong, so the user decides.'),
    /steward-relay|--handoff/.test(codexManaged.out), JSON.parse(fs.readFileSync(path.join(data, 'stewards-told', 'codex__Managed2.json'), 'utf8')).lead],
    [true, true, true, false, CX],
    'a Codex conversation is told about its Codex lead, shown in a window by the attention files, with the first line\'s key form and no hand-off command; '
      + 'what it was told is kept under its key\'s file name');
    const claudeManaged = run('claude', 'steward.js', [data], JSON.stringify({ session_id: M, hook_event_name: 'UserPromptSubmit' }));
    const said = JSON.parse(claudeManaged.out).hookSpecificOutput.additionalContext;
    eq([said.startsWith(`Your lead supervisor is "Codex supervisor" (${CX}). It watches this conversation for the user through Agent Tower: it reads your work plan and `
      + 'latest reply, and speaks for the user by sending messages here'), said.includes('(<source id>:<session id>)'), /--handoff/.test(said),
    said.endsWith('say in your reply where it seems to belong, so the user decides.')],
    [true, true, false, true],
    'a Claude Code conversation led by a Codex supervisor is told so, with no hand-off, which only a Claude Code lead receives');
    attention([{ sourceId: 'codex', sessionId: 'Managed2', activity: 'working' }]);
    fs.unlinkSync(path.join(data, 'stewards-told', 'codex__Managed2.json'));
    eq(run('codex', 'steward.js', ['--key', CXM]).out.includes('It is not open in a VS Code window now, so put questions for the user in your plan'), true,
      'and when no window shows the lead, it is told to put its questions in its plan');
    writeTable({ [M]: { lead: LEAD, term: 5, at: 1, why: 'first' } });
    fs.mkdirSync(path.join(data, 'windows'), { recursive: true });
    fs.writeFileSync(path.join(data, 'windows', `${process.pid}.json`), JSON.stringify({ pid: process.pid, at: Date.now(), name: 'Main', folders: [], sessions: [LEAD] }));
    const plain = JSON.parse(run('claude', 'steward.js', [data], JSON.stringify({ session_id: M, hook_event_name: 'UserPromptSubmit' })).out).hookSpecificOutput.additionalContext;
    eq([plain.split('\n')[0], plain.includes('`Sent by the supervisor "<title>" (<session id>) for the user:`'), /--handoff with a here-document/.test(plain)],
      ['Your lead supervisor is now "Release supervisor" (was "Codex supervisor").', true, true],
      'a Claude Code conversation whose lead is a Claude Code supervisor again hears of the change and gets the hand-off as before');
    const noteOf = () => JSON.parse(run('claude', 'steward.js', [data], JSON.stringify({ session_id: M, hook_event_name: 'UserPromptSubmit' })).out).hookSpecificOutput.additionalContext;
    const still = noteOf();
    fs.unlinkSync(path.join(data, 'windows', `${process.pid}.json`));
    const stillAway = noteOf();
    eq([still.startsWith(`Your lead supervisor is still "Release supervisor" (${LEAD}).`), still.includes('saying what you did and what came of it: that hands the work back'),
      stillAway.includes('it is not open in a VS Code window now'), stillAway.includes('that hands the work back')],
    [true, true, true, false],
    'the one-line note on later turns repeats how to hand work back while the lead is open, and leaves it out while no window shows the lead');
  }
};
