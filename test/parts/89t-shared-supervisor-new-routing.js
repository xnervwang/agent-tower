// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Conversations that a supervisor's "New conversations" switch added ("byNew" in stewards.json): steward_table.js
 * reads them; steward.js marks them and names each once;
 * steward-relay.js --transfer --auto moves one of them without the user's request.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const SUP = S(1), PE = S(2), N1 = S(4), N2 = S(5), T1 = S(6), N3 = S(7), NOBODY = S(9), CODEX = 'codex:thr-docs';
const JOINED = 'The New conversations switch added these to your list since your previous turn:';

module.exports = async ({ eq, tmp, root, claudeData }) => {
  /* A line break the script prints on Windows may be \r\n. */
  const lf = (s) => String(s).replace(/\r\n/g, '\n');
  const shared = path.join(root, 'shared', 'plugin');
  const hooks = path.join(tmp('route-plugin'), 'hooks');
  fs.mkdirSync(hooks, { recursive: true });
  for (const f of fs.readdirSync(path.join(shared, 'hooks')).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
  for (const f of fs.readdirSync(path.join(shared, 'claude')).filter((x) => x.endsWith('.js'))) {
    fs.copyFileSync(path.join(shared, 'claude', f), path.join(hooks, f));
  }
  fs.copyFileSync(path.join(root, 'shared', 'host', 'text-width.js'), path.join(hooks, 'text-width.js'));
  const config = tmp('route-config');
  fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
  /* A running claude process for N1, so that its folder is known. */
  fs.writeFileSync(path.join(config, 'sessions', `${process.pid}.json`),
    JSON.stringify({ pid: process.pid, sessionId: N1, cwd: '/work/pe-engine', status: 'idle' }));
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  /* Runs `body` with `need(n)` requiring the module n from the hooks folder and `out(v)` printing v as JSON. */
  const js = (body, more = {}) => {
    const r = cp.spawnSync(process.execPath, ['-e', `const need = (n) => require(require('path').join(${JSON.stringify(hooks)}, n + '.js'));\n`
      + `const out = (v) => process.stdout.write(JSON.stringify(v));\n${body}`], { encoding: 'utf8', env: { ...env, ...more } });
    try { return JSON.parse(r.stdout); } catch (_) { return { status: r.status, err: (r.stderr || '').slice(-600) }; }
  };
  const names = { [N1]: 'Engine export test', [N2]: 'Lunch menu', [T1]: 'Ticked by the user', [N3]: 'Another new one' };
  /* The managed conversations joined the lists just now, so each is active and gets its line in a list (steward.js active_of). */
  const joined = Date.now();
  const write = (d, byNew, { others = true, manages = [N1, N2, T1], more = {} } = {}) => {
    const stewards = { [SUP]: { manages, at: 1, title: 'Default supervisor', newSince: 1000, names, byNew, since: Object.fromEntries(manages.map((m) => [m, joined])) } };
    if (others) {
      stewards[PE] = { manages: [S(8)], at: 2, title: 'PE supervisor', names: { [S(8)]: 'PE work' } };
      stewards[CODEX] = { manages: [S(3)], at: 3, title: 'Docs helper', names: { [S(3)]: 'Docs' } };
    }
    Object.assign(stewards, more);
    const leads = Object.fromEntries(manages.map((m) => [m, { lead: SUP, term: 1, at: 1, why: 'new' }]));
    fs.writeFileSync(path.join(d, 'stewards.json'), JSON.stringify({ version: 5, stewards, leads }));
  };
  /* A world's folder is Claude Code's plugin data folder in a configuration folder of its own, where Claude Code's plans
     are, and the scripts are told it holds the supervisors' table too (envOf). */
  const envOf = (d) => ({ CLAUDE_CONFIG_DIR: path.dirname(path.dirname(path.dirname(d))), AGENT_TOWER_SUPERVISORS: d });
  const world = (byNew, opts) => {
    const own = tmp('route-config');
    fs.mkdirSync(path.join(own, 'sessions'), { recursive: true });
    fs.copyFileSync(path.join(config, 'sessions', `${process.pid}.json`), path.join(own, 'sessions', `${process.pid}.json`));
    const d = claudeData(own);
    write(d, byNew, opts);
    fs.writeFileSync(path.join(d, `${PE}.json`), JSON.stringify({ nodes: [],
      brief: { summary: 'Parallel export: engine changes, export tests and benchmarks.', summaryAt: '2026-01-01T00:00:00+00:00' } }));
    fs.mkdirSync(path.join(d, 'relay'), { recursive: true });
    return d;
  };
  const turn = (d, record = true) => js(`out(need('steward').turn_text(${JSON.stringify(SUP)}, ${JSON.stringify(d)}, { record: ${record} }));`, envOf(d));
  const lineOf = (text, id) => (String(text).split('\n').find((l) => l.includes(`(${id})`) && l.startsWith('- "')) || '');

  /* Reading the table. */
  {
    const d = world([N1, N2, NOBODY, SUP]);
    eq(js(`const t = need('steward_table');\nconst table = t.read(${JSON.stringify(d)});\nout([t.by_new(table, ${JSON.stringify(SUP)}), t.by_new(table, ${JSON.stringify(PE)}), t.by_new(table, 'nobody')]);`),
      [[N1, N2], [], []], 'byNew keeps only conversations on the supervisor\'s own list, and is empty for a supervisor without one');
  }

  /* The list and the note at the start of a turn. */
  {
    const d = world([N1, N2]);
    const first = turn(d);
    const second = turn(d);
    write(d, [N1, N2, N3], { manages: [N1, N2, T1, N3] });
    const third = turn(d);
    write(d, [N2, N3], { manages: [N1, N2, T1, N3] });
    const fourth = turn(d);
    const listed = turn(d, false);
    const note = (t) => String(t).split('\n').filter((l) => l.startsWith(JOINED) || /^- "(PE supervisor|Docs helper)"/.test(l));
    eq([lineOf(first, N1).includes('joined through New conversations'), lineOf(first, N2).includes('joined through New conversations'),
      lineOf(first, T1).includes('joined through New conversations'), note(first)],
    [true, true, false, [
      `${JOINED} "Engine export test" (${N1}, in /work/pe-engine); "Lunch menu" (${N2}). Check whether each belongs to one of the other `
        + 'supervisors below, as the supervisor skill\'s "Conversations added by the New conversations switch" says.',
      `- "PE supervisor" (${PE}): Parallel export: engine changes, export tests and benchmarks.`,
      `- "Docs helper" (${CODEX}): its plan has no summary`]],
    'lines of conversations the switch added are marked; the first turn\'s note names them with any known folder, then each '
      + 'other supervisor with its plan\'s summary');
    eq([note(second), note(third).slice(0, 1), lineOf(fourth, N1).includes('joined through New conversations'), note(fourth), note(listed)],
      [[], [`${JOINED} "Another new one" (${N3}). Check whether each belongs to one of the other supervisors below, as the supervisor `
        + 'skill\'s "Conversations added by the New conversations switch" says.'], false, [], []],
      'the note names a conversation only on the first turn after it joins, not once the user ticked it, and not in the '
        + 'list a tool asks for');
  }
  {
    const d = world([N1], { others: false });
    const text = String(turn(d));
    eq(text.split('\n').filter((l) => l.startsWith(JOINED)).map((l) => l.endsWith('No other supervisor is in the Supervisor panel, so these stay with you.')),
      [true], 'with no other supervisor, the note says the conversation stays with this one');
  }

  /* Other agents' supervisors: their plans and folders. */
  {
    const WRITER = 'opencode-plus:ses_Writer0001', CHILD = 'opencode-plus:ses_Child00001', SLIDES = 'antigravity:aaaaaaaa-0000-4000-8000-aaaaaaaaaaaa';
    const base = tmp('route-others');
    const at = (...p) => path.join(base, ...p);
    const put = (file, v) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(v)); };
    const brief = (summary) => ({ nodes: [], brief: { summary, summaryAt: '2026-01-01T00:00:00+00:00' } });
    /* Codex's plan in its own plan folder, and a window that shows it in /work/docs. */
    put(at('codexhome', 'plugins', 'data', 'agent-work-plan-agent-tower', 'thr-docs.json'), brief('Docs: guides and the site.'));
    put(at('shared', 'attention', 'w1-0000abcd.json'), { format: 1, at: Date.now(), items: [
      { sourceId: 'codex', sessionId: 'thr-docs', activity: 'stopped', here: true, cwd: '/work/docs', title: 'Docs helper' }] });
    /* OpenCode's in a folder only the table's plan of another OpenCode conversation names; the conversation host runs it in
       /work/notes. */
    put(at('elsewhere', 'ses_Writer0001.json'), brief('Release notes and the changelog.'));
    const hostName = (require('os').hostname() || 'localhost').split('.')[0].replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64) || 'localhost';
    put(at('host', 'run', hostName, 'instances', 'i1', 'state.json'), { pid: process.pid, startedAt: 1, conversations: {
      'opencode:ses_Writer0001': { engine: 'opencode', id: 'ses_Writer0001', state: 'stopped', cwd: '/work/notes', title: 'Writer' } } });
    const more = {
      [WRITER]: { manages: [CHILD], at: 4, title: 'Writer', names: { [CHILD]: 'Notes' }, paths: { [CHILD]: at('elsewhere', 'ses_Child00001.json') } },
      [SLIDES]: { manages: [S(8)], at: 5, title: 'Slides', names: { [S(8)]: 'Deck' } },
    };
    const d = world([N1]);
    write(d, [N1], { more });
    const homes = { HOME: at('home'), CODEX_HOME: at('codexhome'), AGENT_TOWER_CHAT_HOME: at('chat'), AGENT_WORK_PLAN_HOME: at('shared'),
      AGENT_TOWER_HOST_HOME: at('host'), AGENT_TOWER_OPENCODE_ID: '' };
    const text = js(`out(need('steward').turn_text(${JSON.stringify(SUP)}, ${JSON.stringify(d)}));`, { ...envOf(d), ...homes });
    eq(String(text).split('\n').filter((l) => /^- "(PE supervisor|Docs helper|Writer|Slides)"/.test(l)), [
      `- "PE supervisor" (${PE}): Parallel export: engine changes, export tests and benchmarks.`,
      `- "Docs helper" (${CODEX}, in /work/docs): Docs: guides and the site.`,
      `- "Writer" (${WRITER}, in /work/notes): Release notes and the changelog.`,
      `- "Slides" (${SLIDES}): its plan has no summary`],
    'another agent\'s supervisor comes with the summary of its plan, found in that agent\'s plan folder or in a folder the table records '
      + 'plans of that agent\'s conversations in, and with the folder a window or the conversation host gives; one with no plan found '
      + 'has no summary');

    /* A Codex supervisor's own turn: another Codex supervisor's plan is in its own plan folder, which it is given. */
    const own = tmp('route-codex-own');
    put(path.join(own, 'codexdata', 'SupY.json'), brief('Codex docs work.'));
    put(path.join(own, 'sup', 'stewards.json'), { version: 5,
      stewards: { 'codex:SupX': { manages: [N1], at: 1, title: 'Codex lead', newSince: 1000, names, byNew: [N1], since: { [N1]: joined } },
        'codex:SupY': { manages: [S(3)], at: 2, title: 'Codex docs', names: { [S(3)]: 'Docs' } } },
      leads: { [N1]: { lead: 'codex:SupX', term: 1, at: 1, why: 'new' } } });
    const r = cp.spawnSync(process.execPath, [path.join(root, 'chat', 'codex-plugin', 'agent-work-plan', 'hooks', 'steward.js'), '--key', 'codex:SupX',
      path.join(own, 'codexdata')], { encoding: 'utf8', env: { ...env, ...homes, CODEX_HOME: path.join(own, 'nothing'), AGENT_TOWER_SUPERVISORS: path.join(own, 'sup'),
      PLUGIN_DATA: '', CLAUDE_PLUGIN_DATA: '' } });
    eq(lf(r.stdout).split('\n').filter((l) => l.startsWith('- "Codex docs"')), ['- "Codex docs" (codex:SupY): Codex docs work.'],
      'a supervisor finds the plan of another supervisor of its own agent in its own plan folder');
  }

  /* --transfer --auto. */
  const fromFile = (input) => {
    const f = path.join(tmp('route-input'), 'input.txt');
    fs.writeFileSync(f, input);
    return fs.openSync(f, 'r');
  };
  const relay = async (data, args, { input = '', answer } = {}) => {
    const dir = path.join(data, 'relay');
    const fd = fromFile(input);
    const kid = cp.spawn(process.execPath, [path.join(hooks, 'steward-relay.js'), ...args, data],
      { env: { ...env, ...envOf(data), CLAUDE_CODE_SESSION_ID: SUP }, stdio: [fd, 'pipe', 'pipe'] });
    fs.closeSync(fd);
    let out = '';
    kid.stdout.on('data', (x) => { out += x; });
    const asked = [];
    const timer = setInterval(() => {
      let found = [];
      try { found = fs.readdirSync(dir); } catch (_) { return; }
      for (const n of found) {
        const m = /^([0-9a-f-]{36})(\.v4)?\.json$/.exec(n);
        if (!m) continue;
        let req;
        try { req = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); } catch (_) { continue; }
        fs.unlinkSync(path.join(dir, n));
        asked.push(req);
        fs.writeFileSync(path.join(dir, m[1] + '.result.json'), JSON.stringify(answer ? answer(req) : { outcome: 'submitted' }));
      }
    }, 40);
    const code = await new Promise((r) => kid.on('close', r));
    clearInterval(timer);
    return { code, out: lf(out).trim().split('\n'), asked };
  };
  {
    const d = world([N1, N2]);
    const answer = (req) => ({ outcome: 'submitted', results: req.ids.map((k) => ({ key: k, title: names[k], outcome: 'moved' })),
      targetLine: `"PE supervisor" (${PE}) leads them now; it was sent one notice listing them.` });
    const why = 'Its first message asks for an export test of the engine.';
    const moved = await relay(d, ['--transfer', PE, '--auto', N1], { input: `${why}\n`, answer });
    const r = moved.asked[0] || {};
    eq([moved.code, moved.out, moved.asked.length, r.action, r.to, r.ids, r.auto, r.text, r.saidAt],
      [0, [`Moved: "Engine export test" (${N1}).`, `"PE supervisor" (${PE}) leads them now; it was sent one notice listing them.`],
        1, 'transfer', PE, [N1], true, why, 0],
      '--transfer --auto writes a single request');
    const runs = await Promise.all([
      relay(d, ['--transfer', PE, '--auto', T1], { input: 'It looks like PE work.\n' }),
      relay(d, ['--transfer', PE, '--auto', N1, N2], { input: 'Both.\n' }),
      relay(d, ['--transfer', PE, '--auto', N1, '--said-at', '2026-01-15 09:30:00 UTC'], { input: 'x\n' }),
      relay(d, ['--transfer', PE, '--auto', N1], { input: '' }),
      relay(d, ['--transfer', NOBODY, '--auto', N1], { input: 'x\n' })]);
    eq(runs.map((x) => [x.code, x.out[0], x.asked.length]), [
      [1, `Not moved: "Ticked by the user" (${T1}): it did not join your list through New conversations, or the user ticked, unticked `
        + 'or moved it since; move it only at the user\'s request.', 0],
      [2, 'Not done: --auto takes exactly one conversation and no --said-at.', 0],
      [2, 'Not done: --auto takes exactly one conversation and no --said-at.', 0],
      [1, 'Not done: --auto needs a reason, in a here-document.', 0],
      [1, `Not done: ${NOBODY} is not a supervisor.`, 0]],
    '--auto writes no request in any of these cases');
  }

  /* The skill section for each kind of supervisor. */
  {
    const { render } = require(path.join(root, 'shared', 'build', 'sync-shared.js'));
    const skill = (agent) => render(fs.readFileSync(path.join(shared, 'skills', 'supervisor', 'SKILL.md'), 'utf8'),
      fs.readFileSync(path.join(shared, agent, 'supervisor-skill.txt'), 'utf8'));
    eq(['claude', 'codex', 'opencode'].map((a) => { const s = skill(a); return [s.includes('## Conversations added by the New conversations switch'),
      s.includes('--transfer <target session id or key> --auto'), s.includes('when a conversation joins your list through New conversations')]; }),
    [[true, true, true], [true, false, true], [true, false, true]],
    'every supervisor skill has the New conversations section; only Claude Code\'s moves a conversation itself, with --transfer --auto');
  }
};
