// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The shared Python that lets a supervisor see and change the model of a conversation it looks after: the model record
 * beside a plan (plan_common.read_model) and what it rejects and cuts; the model at the end of each line of
 * steward.py's list, and a change of model or effort reported once; the lines peek() adds; request_model's checks and
 * the request it writes, and what describe() says of the result; and steward-relay.py --model.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const LEAD = S(1), OBS = S(2), M = S(4);
const CX = 'codex:019a-Thread1';
const OCM = 'opencode-plus:ses_Managed03';
const sorted = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));

module.exports = async ({ eq, note, tmp, root, claudeData }) => {
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) { note('no Python 3.7 or later here: the model checks were not run'); return; }
  const shared = path.join(root, 'shared', 'plugin');
  const hooks = path.join(tmp('models-hooks'), 'hooks');
  fs.mkdirSync(hooks, { recursive: true });
  for (const f of fs.readdirSync(path.join(shared, 'hooks'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
  for (const f of fs.readdirSync(path.join(shared, 'claude')).filter((x) => x.endsWith('.py'))) fs.copyFileSync(path.join(shared, 'claude', f), path.join(hooks, f));
  const config = tmp('models-config');
  /* A shared folder of its own: OpenCode's id in use is read from source-ids.json there (source_ids.py), and another
     part run before this one in the same process may have left one naming "opencode" in the run's shared folder. */
  const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1', CLAUDE_CONFIG_DIR: config, AGENT_WORK_PLAN_HOME: tmp('models-shared') };
  const py = (body, args = [], more = {}) => {
    const r = cp.spawnSync(python, ['-B', '-c', `import json, sys\nsys.path.insert(0, ${JSON.stringify(hooks)})\n${body}`, ...args],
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
    const got = py(`
import os, plan_common as C
plan = sys.argv[1]
with open(sys.argv[2], encoding="utf-8") as fh:
    cases = json.load(fh)
out = {}
for name, body in cases:
    with open(C.side_file(plan, C.MODEL_SUFFIX), "w") as fh:
        json.dump(body, fh)
    out[name] = C.read_model(plan)
with open(C.side_file(plan, C.MODEL_SUFFIX), "w") as fh:
    fh.write("{ not json")
out["broken"] = C.read_model(plan)
os.remove(C.side_file(plan, C.MODEL_SUFFIX))
out["missing"] = C.read_model(plan)
out["name"] = os.path.basename(C.side_file(plan, C.MODEL_SUFFIX))
out["planName"] = bool(C.PLAN_NAME.match(out["name"]))
out["unique"] = len([v for k, v in vars(C).items() if k.endswith("_SUFFIX")]) == len(set(v for k, v in vars(C).items() if k.endswith("_SUFFIX")))
print(json.dumps(out))`, [plan, casesFile]);
    eq([got.name, got.planName, got.unique], ['ses_Read01.model.json', false, true],
      'the model record sits beside the plan as <session id>.model.json, a suffix of its own that is not taken for a plan');
    eq(got.whole, { format: 1, agent: 'opencode-plus', model: 'bedrock/model-a', label: 'Model A', effort: 'high', writtenAt: 1765555200000,
      choices: [{ model: 'bedrock/model-a', label: 'Model A', efforts: ['low', 'medium', 'high'] }, { model: 'bedrock/model-b', label: 'Model B', efforts: ['low', 'high'] },
        { model: 'bedrock/model-c', label: 'Model C', efforts: [] }],
      change: { by: CX, byTitle: 'Codex supervisor', at: 1765555100000, from: { model: 'bedrock/model-b', effort: 'low' } } },
    'read_model gives the record as written: the model, its label and effort, what it can switch to, and the latest change a supervisor asked for');
    eq([got.noLabel.label, got.noLabel.choices, got.noLabel.change, got.emptyChoices.choices], ['bedrock/model-a', null, null, null],
      'without a label the model id is its name, and with no choices, or an empty list, choices is None');
    eq([got.long.label.length, got.long.choices.length, got.long.choices[0].efforts.length, got.long.choices[0].label],
      [200, 200, 10, 'm0'], 'strings are cut to 200 characters, choices to 200 and each one\'s efforts to 10; a choice without a label is named by its id');
    eq(got.badChoice.choices, [{ model: 'bedrock/model-a', label: 'bedrock/model-a', efforts: ['low'] }],
      'a choice that is not an object or has no model id is left out, and so is an effort that is not a non-empty string');
    eq(['format2', 'modelNumber', 'choicesText', 'changeText', 'fromText', 'broken', 'missing'].map((k) => got[k]), [null, null, null, null, null, null, null],
      'another format, a field of the wrong type, a file that does not parse and no file all read as None');
  }

  /* ── The supervisor's list and peek() ── */
  /* Claude Code's plugin data folder, which the scripts are also told holds the supervisors' table. */
  const data = claudeData(config);
  env.AGENT_TOWER_SUPERVISORS = data;
  const plans = tmp('models-plans');
  const ocPlan = path.join(plans, 'ses_Managed03.json');
  /* The managed conversations joined the lists just now, so each is active and gets its line in a list (steward.py active_of). */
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
    const turns = py(`
import steward as T
data = sys.argv[1]
out = [T.turn_text(sys.argv[2], data)]
print(json.dumps(out))`, [data, LEAD]);
    const lines = turns[0].split('\n').filter((l) => l.startsWith('- '));
    eq(lines.map((l) => l.replace(/^- "[^"]*" \([^)]*\): /, '').replace(/^.*?(· model .*)?$/, '$1')),
      ['· model Opus high', '· model Model A'],
      'each line of the list ends with the model and its effort, or the model alone when it has no effort');
    writeModel(path.join(data, `${M}.json`), record({ agent: 'claude-code', model: 'sonnet', label: 'Sonnet', effort: 'low' }));
    writeModel(ocPlan, record({ effort: 'low' }));
    const next = py(`
import steward as T
print(json.dumps([T.turn_text(sys.argv[2], sys.argv[1]), T.turn_text(sys.argv[2], sys.argv[1])]))`, [data, LEAD]);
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
    const older = py(`
import steward as T
print(json.dumps(T.turn_text(sys.argv[2], sys.argv[1])))`, [data, LEAD]);
    eq([typeof older, changed(older), JSON.parse(fs.readFileSync(seen, 'utf8')).models[OCM]], ['string', '', ['bedrock/model-a', 'medium', 'Model A medium']],
      'a seen file without models is read as before: no change of model is said that turn, and the models are kept from then on');
  }
  {
    writeModel(ocPlan, record({ change: { by: LEAD, byTitle: 'Release supervisor', at: Date.parse('2026-12-01T09:30:00Z'), from: { model: 'bedrock/model-b', effort: 'low' } } }));
    fs.writeFileSync(path.join(data, `${M}.model.json`), JSON.stringify(record({ agent: 'claude-code', model: '', label: '', effort: '', choices: [] })));
    const peeked = py(`
import peeking as P
print(json.dumps([P.peek("", sys.argv[1], data=sys.argv[3]), P.peek("", sys.argv[2], data=sys.argv[3])]))`, [OCM, M, data]);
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
    const got = py(`
import os, re, threading, time
import supervising as S, plan_common as C
data = sys.argv[1]
relay = os.path.join(data, "relay")
REQ = re.compile(r"^([0-9a-f-]{36})\\.v4\\.json$")

def window(answer, seen):
    end = time.time() + 20
    while time.time() < end:
        for n in (os.listdir(relay) if os.path.isdir(relay) else []):
            m = REQ.match(n)
            if not m:
                continue
            taken = os.path.join(relay, m.group(1) + ".taken-123")
            os.rename(os.path.join(relay, n), taken)
            with open(taken, encoding="utf-8") as fh:
                seen.append(json.load(fh))
            C.write_atomic(os.path.join(relay, m.group(1) + ".result.json"), json.dumps(answer))
            os.remove(taken)
            return
        time.sleep(0.02)

out = {}
def case(name, answer, *args, **kw):
    seen = []
    t = threading.Thread(target=window, args=(answer, seen))
    if answer is not None:
        t.start()
    got = S.request_model(*args, data=data, **kw)
    if answer is not None:
        t.join()
    left = sorted(os.listdir(relay)) if os.path.isdir(relay) else []
    out[name] = {"outcome": got["outcome"], "check": got["local"].get("check"), "request": seen[0] if seen else None,
                 "said": S.describe(got, "model"), "ok": S.succeeded(got, "model"), "left": left}

SET = {"outcome": "set", "reason": "", "model": "bedrock/model-b", "effort": "low", "label": "Model B", "from": {"model": "bedrock/model-a", "effort": "high"}}
case("set", SET, "${LEAD}", "${OCM}", "bedrock/model-b", "low")
case("command", {"outcome": "set", "reason": "", "model": "sonnet", "effort": "high", "label": "Sonnet", "from": {"model": "opus", "effort": "high"}},
     "${LEAD}", "${M}", "sonnet", via="command", said_at=1765555000000)
case("unchanged", {"outcome": "unchanged", "reason": "", "model": "opus", "effort": "max", "label": "Opus", "from": {"model": "opus", "effort": "max"}},
     "${LEAD}", "${M}", "", "max", via="command", said_at=1765555000000)
case("refusedThere", {"outcome": "refused", "reason": "the user's request is more than 30 minutes old; change it once the user asks again."},
     "${LEAD}", "${OCM}", "bedrock/model-c")
case("observer", None, "${OBS}", "${M}", "sonnet", via="command", said_at=1765555000000)
case("noSaid", None, "${LEAD}", "${M}", "sonnet", via="command")
case("notOffered", None, "${LEAD}", "${OCM}", "bedrock/model-z")
case("noEffort", {"outcome": "refused", "reason": "Model C takes no effort."}, "${LEAD}", "${OCM}", "bedrock/model-c", "high")
case("effortOfNow", None, "${LEAD}", "${OCM}", "", "max")
case("already", None, "${LEAD}", "${OCM}", "bedrock/model-a", "high")
case("alreadyEffort", None, "${LEAD}", "${OCM}", "", "high")
case("nothing", None, "${LEAD}", "${OCM}")
case("control", None, "${LEAD}", "${OCM}", "bedrock/model-a\\n")
case("tooLong", None, "${LEAD}", "${OCM}", "m" * 201)
case("notText", None, "${LEAD}", "${OCM}", 5)
case("notKey", None, "${LEAD}", "Docs pass", "bedrock/model-b")
os.remove(C.side_file(os.path.join(data, "${M}.json"), C.MODEL_SUFFIX))
case("noRecord", {"outcome": "refused", "reason": "Claude Code has no model named haiku-9."}, "${LEAD}", "${M}", "haiku-9", "", via="command", said_at=1765555000000)
case("untaken", None, "${LEAD}", "${OCM}", "bedrock/model-b", wait=0.5)
import inspect
sig = inspect.signature(S.request_model)
out["untaken"]["waits"] = [sig.parameters["wait"].default, sig.parameters["claimed_wait"].default]
print(json.dumps(out))`, [data]);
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
      ['Not done: change a conversation\'s model only once the user has asked for it: run it again with --said-at and the time of the user\'s message, as steward-peek.py --said <your session id> prints it.',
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

  /* ── steward-relay.py --model ── */
  {
    writeModel(ocPlan, record());
    const run = (args, answer) => py(`
import os, re, threading, time, io, contextlib, importlib.util
import plan_common as C
data = sys.argv[1]
relay = os.path.join(data, "relay")
seen = []
def window():
    end = time.time() + 20
    while time.time() < end:
        for n in (os.listdir(relay) if os.path.isdir(relay) else []):
            m = re.match(r"^([0-9a-f-]{36})\\.v4\\.json$", n)
            if m:
                with open(os.path.join(relay, n), encoding="utf-8") as fh:
                    seen.append(json.load(fh))
                os.rename(os.path.join(relay, n), os.path.join(relay, m.group(1) + ".taken-1"))
                C.write_atomic(os.path.join(relay, m.group(1) + ".result.json"), json.dumps(json.loads(sys.argv[3])))
                os.remove(os.path.join(relay, m.group(1) + ".taken-1"))
                return
        time.sleep(0.02)
spec = importlib.util.spec_from_file_location("relay_script", os.path.join(${JSON.stringify(hooks)}, "steward-relay.py"))
R = importlib.util.module_from_spec(spec)
spec.loader.exec_module(R)
answer = json.loads(sys.argv[3])
t = threading.Thread(target=window)
if answer:
    t.start()
buf = io.StringIO()
with contextlib.redirect_stdout(buf):
    code = R.main(["steward-relay.py"] + json.loads(sys.argv[2]) + [data])
if answer:
    t.join()
print(json.dumps([code, buf.getvalue().strip(), seen[0] if seen else None]))`, [data, JSON.stringify(args), JSON.stringify(answer || null)], { CLAUDE_CODE_SESSION_ID: LEAD });
    const SET = { outcome: 'set', reason: '', model: 'bedrock/model-b', effort: 'high', label: 'Model B', from: { model: 'bedrock/model-a', effort: 'high' } };
    const ran = run(['--model', OCM, 'bedrock/model-b', '--effort', 'high', '--said-at', '2026-12-12 08:00:00 UTC'], SET);
    eq([ran[0], ran[1], ran[2] && [ran[2].action, ran[2].model, ran[2].effort, ran[2].saidAt, ran[2].via, ran[2].caller]],
      [0, 'Set: "Docs pass" uses Model B, effort high, from its next message (it used Model A, effort high). A turn running now keeps the old one.',
        ['model', 'bedrock/model-b', 'high', Date.parse('2026-12-12T08:00:00Z'), 'command', LEAD]],
      '--model with --said-at writes the request through request_model, the time read as steward-peek.py --said prints it, and prints what describe() says');
    const ms = run(['--model', OCM, '', '--effort', 'low', '--said-at', '1765526400000'], Object.assign({}, SET, { model: 'bedrock/model-a', effort: 'low', label: 'Model A' }));
    eq([ms[0], ms[2] && [ms[2].model, ms[2].effort, ms[2].saidAt]], [0, ['', 'low', 1765526400000]],
      'an empty model changes the effort only, and --said-at also takes the time in epoch milliseconds');
    const unsaid = run(['--model', OCM, 'bedrock/model-b']);
    eq(unsaid, [1, 'Not done: change a conversation\'s model only once the user has asked for it: run it again with --said-at and the time of the user\'s message, as steward-peek.py --said <your session id> prints it.', null],
      'without --said-at it is refused and nothing is written');
    eq([run(['--model', OCM])[0], run(['--model', OCM, 'm', '--said-at', 'yesterday'])[0], run(['--model', OCM, 'm', '--close', '--said-at', '1'])[0]], [2, 2, 2],
      'a missing model, a time it cannot read and another action with it are usage errors');
  }
};
