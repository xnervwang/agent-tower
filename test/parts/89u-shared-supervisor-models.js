// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The shared scripts that let a supervisor see and change the model of a conversation it looks after: the model record
 * beside a plan (plan_common.read_model) and what it rejects and cuts; the model at the end of each line of
 * steward.js's list, and a change of model or effort reported once; the lines peek() adds; request_model's checks and
 * the request it writes, and what describe() says of the result; and steward-relay.js --model.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const LEAD = S(1), OBS = S(2), M = S(4);
const CX = 'codex:019a-Thread1';
const OCM = 'opencode-plus:ses_Managed03';
const sorted = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));

module.exports = async ({ eq, tmp, root, claudeData }) => {
  /* A line break the script prints on Windows may be \r\n. */
  const lf = (s) => String(s).replace(/\r\n/g, '\n');
  const shared = path.join(root, 'shared', 'plugin');
  const hooks = path.join(tmp('models-hooks'), 'hooks');
  fs.mkdirSync(hooks, { recursive: true });
  for (const f of fs.readdirSync(path.join(shared, 'hooks')).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
  for (const f of fs.readdirSync(path.join(shared, 'claude')).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(shared, 'claude', f), path.join(hooks, f));
  fs.copyFileSync(path.join(root, 'shared', 'host', 'text-width.js'), path.join(hooks, 'text-width.js'));
  const config = tmp('models-config');
  /* A shared folder of its own: OpenCode's id in use is read from source-ids.json there (source_ids.js), and another
     part run before this one in the same process may have left one naming "opencode" in the run's shared folder. */
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config, AGENT_WORK_PLAN_HOME: tmp('models-shared') };
  /* Runs `body` with `need(n)` requiring the module n from the hooks folder and `out(v)` printing v as JSON. */
  const js = (body, args = [], more = {}) => {
    const r = cp.spawnSync(process.execPath, ['-e', `const need = (n) => require(require('path').join(${JSON.stringify(hooks)}, n + '.js'));\n`
      + `const out = (v) => process.stdout.write(JSON.stringify(v));\n${body}`, ...args],
    { encoding: 'utf8', env: { ...env, ...more }, timeout: 120000 });
    try { return JSON.parse(r.stdout); } catch (_) { return { status: r.status, err: (r.stderr || r.stdout || '').slice(-900) }; }
  };
  const record = (over = {}) => Object.assign({ format: 1, agent: 'opencode-plus', writtenAt: 1765555200000, model: 'bedrock/model-a', label: 'Model A',
    effort: 'high', choices: [{ model: 'bedrock/model-a', label: 'Model A', efforts: ['low', 'medium', 'high'] },
      { model: 'bedrock/model-b', label: 'Model B', efforts: ['low', 'high'] }, { model: 'bedrock/model-c', label: 'Model C', efforts: [] }] }, over);

  /* ── read_model ── */
  {
    const dir = tmp('models-read');
    const plan = path.join(dir, 'ses_Read01.json');
    const cases = [
      ['whole', record({ change: { by: CX, byTitle: 'Codex supervisor', at: 1765555100000, from: { model: 'bedrock/model-b', effort: 'low' } } })],
      ['noLabel', record({ label: undefined, choices: undefined })],
      ['emptyChoices', record({ choices: [] })],
      ['long', record({ label: 'L'.repeat(250), choices: [...Array(230)].map((_, i) => ({ model: `m${i}`, efforts: [...Array(14)].map((__, j) => `e${j}`) })) })],
      ['badChoice', record({ choices: [{ label: 'No id' }, 'text', { model: 'bedrock/model-a', efforts: ['low', 7, ''] }] })],
      ['format2', record({ format: 2 })],
      ['modelNumber', record({ model: 5 })],
      ['choicesText', record({ choices: 'all' })],
      ['changeText', record({ change: 'yes' })],
      ['fromText', record({ change: { by: CX, byTitle: 'C', at: 1, from: 'x' } })],
    ];
    /* The cases go in a file: as an argument they are longer than a command line on Windows may be (32767 characters). */
    const casesFile = path.join(tmp('models-read-cases'), 'cases.json');
    fs.writeFileSync(casesFile, JSON.stringify(cases.map(([n, b]) => [n, JSON.parse(JSON.stringify(b))])));
    const got = js(`
const fs = require('fs'), path = require('path');
const C = need('plan_common');
const plan = process.argv[1];
const cases = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const res = {};
for (const [name, body] of cases) {
  fs.writeFileSync(C.side_file(plan, C.MODEL_SUFFIX), JSON.stringify(body));
  res[name] = C.read_model(plan);
}
fs.writeFileSync(C.side_file(plan, C.MODEL_SUFFIX), '{ not json');
res.broken = C.read_model(plan);
fs.unlinkSync(C.side_file(plan, C.MODEL_SUFFIX));
res.missing = C.read_model(plan);
res.name = path.basename(C.side_file(plan, C.MODEL_SUFFIX));
res.planName = C.PLAN_NAME.test(res.name);
const suffixes = Object.keys(C).filter((k) => k.endsWith('_SUFFIX')).map((k) => C[k]);
res.unique = suffixes.length > 0 && suffixes.length === new Set(suffixes).size;
out(res);`, [plan, casesFile]);
    eq([got.name, got.planName, got.unique], ['ses_Read01.model.json', false, true],
      'the model record sits beside the plan as <session id>.model.json, a suffix of its own that is not taken for a plan');
    eq(got.whole, { format: 1, agent: 'opencode-plus', model: 'bedrock/model-a', label: 'Model A', effort: 'high', writtenAt: 1765555200000,
      choices: [{ model: 'bedrock/model-a', label: 'Model A', efforts: ['low', 'medium', 'high'] }, { model: 'bedrock/model-b', label: 'Model B', efforts: ['low', 'high'] },
        { model: 'bedrock/model-c', label: 'Model C', efforts: [] }],
      change: { by: CX, byTitle: 'Codex supervisor', at: 1765555100000, from: { model: 'bedrock/model-b', effort: 'low' } } },
    'read_model gives the record as written: the model, its label and effort, what it can switch to, and the latest change a supervisor asked for');
    eq([got.noLabel.label, got.noLabel.choices, got.noLabel.change, got.emptyChoices.choices], ['bedrock/model-a', null, null, null],
      'without a label the model id is its name, and with no choices, or an empty list, choices is null');
    eq([got.long.label.length, got.long.choices.length, got.long.choices[0].efforts.length, got.long.choices[0].label],
      [200, 200, 10, 'm0'], 'strings are cut to 200 characters, choices to 200 and each one\'s efforts to 10; a choice without a label is named by its id');
    eq(got.badChoice.choices, [{ model: 'bedrock/model-a', label: 'bedrock/model-a', efforts: ['low'] }],
      'a choice that is not an object or has no model id is left out, and so is an effort that is not a non-empty string');
    eq(['format2', 'modelNumber', 'choicesText', 'changeText', 'fromText', 'broken', 'missing'].map((k) => got[k]), [null, null, null, null, null, null, null],
      'another format, a field of the wrong type, a file that does not parse and no file all read as null');
  }

  /* ── The supervisor's list and peek() ── */
  /* Claude Code's plugin data folder, which the scripts are also told holds the supervisors' table. */
  const data = claudeData(config);
  env.AGENT_TOWER_SUPERVISORS = data;
  const plans = tmp('models-plans');
  const ocPlan = path.join(plans, 'ses_Managed03.json');
  /* The managed conversations joined the lists just now, so each is active and gets its line in a list (steward.js active_of). */
  const joined = Date.now();
  const table = (leads) => ({ version: 5,
    stewards: {
      [LEAD]: { manages: [M, OCM], at: 1, title: 'Release supervisor', names: { [M]: 'Fix the build', [OCM]: 'Docs pass' }, paths: { [OCM]: ocPlan },
        since: { [M]: joined, [OCM]: joined } },
      [OBS]: { manages: [M], at: 2, title: 'Night supervisor', names: { [M]: 'Fix the build' }, since: { [M]: joined } },
    },
    leads: Object.assign({ [M]: { lead: LEAD, term: 3, at: 1, why: 'first' }, [OCM]: { lead: LEAD, term: 1, at: 1, why: 'first' } }, leads || {}) });
  fs.writeFileSync(path.join(data, 'stewards.json'), JSON.stringify(table()));
  const writeModel = (plan, body) => fs.writeFileSync(plan.replace(/\.json$/, '.model.json'), JSON.stringify(body));
  writeModel(path.join(data, `${M}.json`), record({ agent: 'claude-code', model: 'opus', label: 'Opus', effort: 'high', choices: [
    { model: 'opus', label: 'Opus', efforts: ['low', 'medium', 'high', 'max'] }, { model: 'sonnet', label: 'Sonnet', efforts: ['low', 'high'] }] }));
  writeModel(ocPlan, record({ effort: '' }));
  {
    const turns = js(`
out([need('steward').turn_text(process.argv[2], process.argv[1])]);`, [data, LEAD]);
    const lines = turns[0].split('\n').filter((l) => l.startsWith('- '));
    eq(lines.map((l) => l.replace(/^- "[^"]*" \([^)]*\): /, '').replace(/^.*?(· model .*)?$/, '$1')),
      ['· model Opus high', '· model Model A'],
      'each line of the list ends with the model and its effort, or the model alone when it has no effort');
    writeModel(path.join(data, `${M}.json`), record({ agent: 'claude-code', model: 'sonnet', label: 'Sonnet', effort: 'low' }));
    writeModel(ocPlan, record({ effort: 'low' }));
    const next = js(`
const T = need('steward');
out([T.turn_text(process.argv[2], process.argv[1]), T.turn_text(process.argv[2], process.argv[1])]);`, [data, LEAD]);
    const changed = (t) => (t.split('\n').find((l) => l.startsWith('Changed since your previous turn:')) || '');
    eq([changed(next[0]), next[1].includes('Nothing has changed since your previous turn.')],
      ['Changed since your previous turn: "Fix the build": model Opus high -> Sonnet low; "Docs pass": model Model A -> Model A low.', true],
      'a change of model or effort since the previous turn is said once, and the turn after it has nothing new');
    /* A seen file of an older build, without models. */
    const seen = path.join(data, `${LEAD}.steward-seen`);
    const kept = JSON.parse(fs.readFileSync(seen, 'utf8'));
    eq([Object.keys(kept.models).sort(), kept.models[M]], [[M, OCM].sort(), ['sonnet', 'low', 'Sonnet low']],
      'the seen file keeps each conversation\'s model, effort and how its line names them');
    delete kept.models;
    kept.digest = 'older';
    fs.writeFileSync(seen, JSON.stringify(kept));
    writeModel(ocPlan, record({ effort: 'medium' }));
    const older = js(`
out(need('steward').turn_text(process.argv[2], process.argv[1]));`, [data, LEAD]);
    eq([typeof older, changed(older), JSON.parse(fs.readFileSync(seen, 'utf8')).models[OCM]], ['string', '', ['bedrock/model-a', 'medium', 'Model A medium']],
      'a seen file without models is read as before: no change of model is said that turn, and the models are kept from then on');
  }
  {
    writeModel(ocPlan, record({ change: { by: LEAD, byTitle: 'Release supervisor', at: Date.parse('2026-12-01T09:30:00Z'), from: { model: 'bedrock/model-b', effort: 'low' } } }));
    fs.writeFileSync(path.join(data, `${M}.model.json`), JSON.stringify(record({ agent: 'claude-code', model: '', label: '', effort: '', choices: [] })));
    const peeked = js(`
const P = need('peeking');
out([P.peek('', process.argv[1], { data: process.argv[3] }), P.peek('', process.argv[2], { data: process.argv[3] })]);`, [OCM, M, data]);
    const after = (text, head) => { const l = text.split('\n'); const i = l.findIndex((x) => x.startsWith('state:')); return l.slice(i + 1, l.indexOf(head)); };
    eq(after(peeked[0], 'plan:'), ['Model: Model A (bedrock/model-a), effort high',
      'It can switch to: Model A (bedrock/model-a; low/medium/high), Model B (bedrock/model-b; low/high), Model C (bedrock/model-c)',
      'Changed at a supervisor\'s request: by "Release supervisor" at 2026-12-01 09:30 UTC, from bedrock/model-b low.'],
    'peek() says, after the state, the model and effort, what the conversation can switch to, and the change a supervisor asked for');
    eq(after(peeked[1], 'plan:'), ['Model: the agent\'s default model'], 'peek() names the agent\'s default model for a conversation that follows it, and gives no list when there is none');
  }

  /* ── request_model ── */
  {
    writeModel(ocPlan, record());
    writeModel(path.join(data, `${M}.json`), record({ agent: 'claude-code', model: 'opus', label: 'Opus', effort: 'high', choices: [
      { model: 'opus', label: 'Opus', efforts: ['low', 'medium', 'high', 'max'] }, { model: 'sonnet', label: 'Sonnet', efforts: ['low', 'high'] }] }));
    /* A window, run on a thread of its own while request_model waits: it takes the first request, keeps it in
       `seenFile`, and answers with `answer`. */
    const windowFile = path.join(tmp('models-window'), 'window.js');
    fs.writeFileSync(windowFile, [
      "const fs = require('fs'), path = require('path');",
      "const { workerData: w } = require('worker_threads');",
      'const C = require(w.common);',
      'const nap = (s) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, s * 1000);',
      'const REQ = /^([0-9a-f-]{36})\\.v4\\.json$/;',
      'const seen = [];',
      'const end = Date.now() + 20000;',
      'outer: while (Date.now() < end) {',
      '  let names = [];',
      '  try { names = fs.readdirSync(w.relay); } catch (_) { names = []; }',
      '  for (const n of names) {',
      '    const m = REQ.exec(n);',
      '    if (!m) continue;',
      "    const taken = path.join(w.relay, m[1] + '.taken-123');",
      '    fs.renameSync(path.join(w.relay, n), taken);',
      "    seen.push(JSON.parse(fs.readFileSync(taken, 'utf8')));",
      "    C.write_atomic(path.join(w.relay, m[1] + '.result.json'), JSON.stringify(w.answer));",
      '    fs.unlinkSync(taken);',
      '    break outer;',
      '  }',
      '  nap(0.02);',
      '}',
      'fs.writeFileSync(w.seenFile, JSON.stringify(seen));',
    ].join('\n') + '\n');
    const got = js(`
(async () => {
const fs = require('fs'), path = require('path');
const { Worker } = require('worker_threads');
const S = need('supervising'), C = need('plan_common');
const [data, windowFile, common] = process.argv.slice(1);
const relay = path.join(data, 'relay');
const nul = (v) => (v === undefined ? null : v);
const listed = () => { try { return fs.readdirSync(relay).sort(); } catch (_) { return []; } };
const res = {};
let count = 0;
/* The call's options come last, with data added. */
const kase = async (name, answer, args, kw = {}) => {
  const seenFile = path.join(path.dirname(windowFile), 'seen-' + (++count) + '.json');
  const worker = answer === null ? null : new Worker(windowFile, { workerData: { relay, answer, seenFile, common } });
  const r = S.request_model(...args, Object.assign({ data }, kw));
  if (worker) await new Promise((done) => worker.on('exit', done));
  const seen = worker ? JSON.parse(fs.readFileSync(seenFile, 'utf8')) : [];
  res[name] = { outcome: nul(r.outcome), check: nul(r.local.check), request: seen.length ? seen[0] : null,
    said: S.describe(r, 'model'), ok: S.succeeded(r, 'model'), left: listed() };
};
const SET = { outcome: 'set', reason: '', model: 'bedrock/model-b', effort: 'low', label: 'Model B', from: { model: 'bedrock/model-a', effort: 'high' } };
await kase('set', SET, ['${LEAD}', '${OCM}', 'bedrock/model-b', 'low']);
await kase('command', { outcome: 'set', reason: '', model: 'sonnet', effort: 'high', label: 'Sonnet', from: { model: 'opus', effort: 'high' } },
  ['${LEAD}', '${M}', 'sonnet'], { via: 'command', said_at: 1765555000000 });
await kase('unchanged', { outcome: 'unchanged', reason: '', model: 'opus', effort: 'max', label: 'Opus', from: { model: 'opus', effort: 'max' } },
  ['${LEAD}', '${M}', '', 'max'], { via: 'command', said_at: 1765555000000 });
await kase('refusedThere', { outcome: 'refused', reason: "the user's request is more than 30 minutes old; change it once the user asks again." },
  ['${LEAD}', '${OCM}', 'bedrock/model-c']);
await kase('observer', null, ['${OBS}', '${M}', 'sonnet'], { via: 'command', said_at: 1765555000000 });
await kase('noSaid', null, ['${LEAD}', '${M}', 'sonnet'], { via: 'command' });
await kase('notOffered', null, ['${LEAD}', '${OCM}', 'bedrock/model-z']);
await kase('noEffort', { outcome: 'refused', reason: 'Model C takes no effort.' }, ['${LEAD}', '${OCM}', 'bedrock/model-c', 'high']);
await kase('effortOfNow', null, ['${LEAD}', '${OCM}', '', 'max']);
await kase('already', null, ['${LEAD}', '${OCM}', 'bedrock/model-a', 'high']);
await kase('alreadyEffort', null, ['${LEAD}', '${OCM}', '', 'high']);
await kase('nothing', null, ['${LEAD}', '${OCM}']);
await kase('control', null, ['${LEAD}', '${OCM}', 'bedrock/model-a\\n']);
await kase('tooLong', null, ['${LEAD}', '${OCM}', 'm'.repeat(201)]);
await kase('notText', null, ['${LEAD}', '${OCM}', 5]);
await kase('notKey', null, ['${LEAD}', 'Docs pass', 'bedrock/model-b']);
fs.unlinkSync(C.side_file(path.join(data, '${M}.json'), C.MODEL_SUFFIX));
await kase('noRecord', { outcome: 'refused', reason: 'Claude Code has no model named haiku-9.' }, ['${LEAD}', '${M}', 'haiku-9', ''],
  { via: 'command', said_at: 1765555000000 });
await kase('untaken', null, ['${LEAD}', '${OCM}', 'bedrock/model-b'], { wait: 0.5 });
/* The defaults request_model gives wait and claimed_wait, as its source names them. */
const d = /\\bwait: (\\w+), claimed_wait: (\\w+)/.exec(S.request_model.toString());
res.untaken.waits = d ? [d[1], d[2]].map((n) => (/^[0-9.]+$/.test(n) ? Number(n) : nul(S[n]))) : null;
out(res);
})();`, [data, windowFile, path.join(hooks, 'plan_common.js')]);
    const r = got.set.request || {};
    eq(sorted(Object.assign({}, r, { id: r.id && 'ID', at: typeof r.at, seq: r.seq })), sorted({ id: 'ID', action: 'model', to: OCM, text: '', model: 'bedrock/model-b',
      effort: 'low', at: 'number', seq: 1, steward: LEAD, term: 1, source: 'opencode-plus', caller: LEAD, via: 'tool',
      call: { tool: 'supervise_model', text: '', key: OCM, model: 'bedrock/model-b', effort: 'low' } }),
    'request_model writes <id>.v4.json with action model, the model and effort, the lead term, the source of another agent\'s conversation, and the call as the tool got it');
    eq([got.set.said, got.set.ok, got.set.left], ['Set: "Docs pass" uses Model B, effort low, from its next message (it used Model A, effort high). A turn running now keeps the old one.', true, []],
      'describe() says what it uses now and what it used, and a set counts as done');
    eq([got.command.request && [got.command.request.saidAt, got.command.request.via, got.command.request.source, got.command.request.effort, got.command.request.call],
      got.command.said, got.unchanged.said, got.unchanged.ok],
    [[1765555000000, 'command', undefined, '', { tool: 'supervise_model', text: '', key: M, model: 'sonnet', effort: '' }],
      'Set: "Fix the build" uses Sonnet, effort high, from its next message (it used Opus, effort high). A turn running now keeps the old one.',
      'Already: "Fix the build" uses Opus, effort max.', true],
    'a command carries saidAt, a Claude Code conversation no source, and an unchanged answer counts as done');
    eq([got.refusedThere.said, got.refusedThere.ok], ['Not done: the user\'s request is more than 30 minutes old; change it once the user asks again.', false],
      'a refusal from the window is passed on with its reason');
    const refused = (k) => [got[k].outcome, got[k].check, got[k].request, got[k].ok];
    eq(['observer', 'noSaid', 'notOffered', 'effortOfNow', 'nothing', 'control', 'tooLong', 'notText', 'notKey'].map(refused),
      [['refused', 'lead', null, false], ['refused', 'said', null, false], ['refused', 'choices', null, false],
        ['refused', 'choices', null, false], ['refused', 'model', null, false], ['refused', 'model', null, false], ['refused', 'model', null, false],
        ['refused', 'model', null, false], ['refused', 'key', null, false]],
      'refused before a request is written: an observer, a command without the user\'s time, a model or effort the record does not offer, nothing to change, a model that is not a short plain string, and a conversation not named by its key');
    eq([got.noSaid.said, got.notOffered.said, got.effortOfNow.said],
      ['Not done: change a conversation\'s model only once the user has asked for it: run it again with --said-at and the time of the user\'s message, as steward-peek.js --said <your session id> prints it.',
        'Not done: "Docs pass" cannot switch to bedrock/model-z; it can switch to: Model A (bedrock/model-a; low/medium/high), Model B (bedrock/model-b; low/high), Model C (bedrock/model-c).',
        'Not done: Model A takes low, medium, high, not max; it can switch to: Model A (bedrock/model-a; low/medium/high), Model B (bedrock/model-b; low/high), Model C (bedrock/model-c).'],
      'the refusals say what to do, and one for a model or effort not on offer lists what the conversation can switch to');
    eq([got.noEffort.request && [got.noEffort.request.model, got.noEffort.request.effort], got.noEffort.said],
      [['bedrock/model-c', 'high'], 'Not done: Model C takes no effort.'],
      'an effort for a model listed with no efforts goes to the window, since the extension may not know that model\'s efforts');
    eq([got.already.outcome, got.already.said, got.already.ok, got.alreadyEffort.outcome, got.already.request],
      ['already', 'Already: "Docs pass" uses Model A, effort high.', true, 'already', null],
      'a model and effort the conversation uses already give already, in the words a window\'s unchanged answer gets, and nothing is written');
    eq([got.noRecord.request && got.noRecord.request.model, got.noRecord.said], ['haiku-9', 'Not done: Claude Code has no model named haiku-9.'],
      'without a model record the request goes to the window, which judges the model');
    eq([got.untaken.outcome, got.untaken.left, got.untaken.waits], ['untaken', [], [15.0, 35.0]],
      'a request no window takes is withdrawn; a window that takes one has 35 seconds to answer, for its check of the caller and setModel()');
  }

  /* ── steward-relay.js --model ── */
  {
    writeModel(ocPlan, record());
    /* Runs steward-relay.js with `args` as the lead; with `answer`, a window takes the first request it writes and
       answers with it. Gives [exit code, what it printed, the request the window took]. */
    const relayDir = path.join(data, 'relay');
    const run = async (args, answer) => {
      const kid = cp.spawn(process.execPath, [path.join(hooks, 'steward-relay.js'), ...args, data],
        { env: { ...env, CLAUDE_CODE_SESSION_ID: LEAD }, stdio: ['pipe', 'pipe', 'pipe'] });
      kid.stdin.end();
      let printed = '';
      kid.stdout.on('data', (d) => { printed += d; });
      const seen = [];
      const timer = setInterval(() => {
        if (!answer || seen.length) return;
        let names = [];
        try { names = fs.readdirSync(relayDir); } catch (_) { return; }
        for (const n of names) {
          const m = /^([0-9a-f-]{36})\.v4\.json$/.exec(n);
          if (!m) continue;
          seen.push(JSON.parse(fs.readFileSync(path.join(relayDir, n), 'utf8')));
          const taken = path.join(relayDir, `${m[1]}.taken-1`);
          fs.renameSync(path.join(relayDir, n), taken);
          const result = path.join(relayDir, `${m[1]}.result.json`);
          fs.writeFileSync(`${result}.part`, JSON.stringify(answer));
          fs.renameSync(`${result}.part`, result);
          fs.unlinkSync(taken);
          return;
        }
      }, 20);
      const code = await new Promise((r) => kid.on('close', r));
      clearInterval(timer);
      return [code, lf(printed).trim(), seen.length ? seen[0] : null];
    };
    const SET = { outcome: 'set', reason: '', model: 'bedrock/model-b', effort: 'high', label: 'Model B', from: { model: 'bedrock/model-a', effort: 'high' } };
    const ran = await run(['--model', OCM, 'bedrock/model-b', '--effort', 'high', '--said-at', '2026-12-12 08:00:00 UTC'], SET);
    eq([ran[0], ran[1], ran[2] && [ran[2].action, ran[2].model, ran[2].effort, ran[2].saidAt, ran[2].via, ran[2].caller]],
      [0, 'Set: "Docs pass" uses Model B, effort high, from its next message (it used Model A, effort high). A turn running now keeps the old one.',
        ['model', 'bedrock/model-b', 'high', Date.parse('2026-12-12T08:00:00Z'), 'command', LEAD]],
      '--model with --said-at writes the request through request_model, the time read as steward-peek.js --said prints it, and prints what describe() says');
    const ms = await run(['--model', OCM, '', '--effort', 'low', '--said-at', '1765526400000'], Object.assign({}, SET, { model: 'bedrock/model-a', effort: 'low', label: 'Model A' }));
    eq([ms[0], ms[2] && [ms[2].model, ms[2].effort, ms[2].saidAt]], [0, ['', 'low', 1765526400000]],
      'an empty model changes the effort only, and --said-at also takes the time in epoch milliseconds');
    /* Windows PowerShell 5.1 drops an empty argument on its way to a program, so --effort alone, with no model, is the
       form that changes the effort only there. */
    const effortOnly = await run(['--model', OCM, '--effort', 'low', '--said-at', '1765526400000'], Object.assign({}, SET, { model: 'bedrock/model-a', effort: 'low', label: 'Model A' }));
    eq([effortOnly[0], effortOnly[2] && [effortOnly[2].model, effortOnly[2].effort, effortOnly[2].saidAt, effortOnly[2].call && effortOnly[2].call.model]],
      [0, ['', 'low', 1765526400000, '']], 'with no model given, --effort changes the effort only, as an empty model does');
    eq((await run(['--model', OCM, '--said-at', '1765526400000']))[0], 2, 'and with neither a model nor --effort it is a usage error');
    const unsaid = await run(['--model', OCM, 'bedrock/model-b']);
    eq(unsaid, [1, 'Not done: change a conversation\'s model only once the user has asked for it: run it again with --said-at and the time of the user\'s message, as steward-peek.js --said <your session id> prints it.', null],
      'without --said-at it is refused and nothing is written');
    eq([(await run(['--model', OCM]))[0], (await run(['--model', OCM, 'm', '--said-at', 'yesterday']))[0], (await run(['--model', OCM, 'm', '--close', '--said-at', '1']))[0]], [2, 2, 2],
      'a missing model, a time it cannot read and another action with it are usage errors');
  }
};
