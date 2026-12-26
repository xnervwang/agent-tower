// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The list a supervisor is given each turn (shared/plugin/claude/steward.js, as the Codex plugin runs
 * it with --key): only its active conversations get a line, in the list's order, and the others are counted in one
 * sentence that ends by saying how to see the whole list, supervise_list for a supervisor with the supervise_* tools.
 * Active as Agent Tower's src/supervisors/service.js has it, from what the plugin sees: a Claude Code conversation
 * whose running process last changed state in the last hour, whose transcript's last message is from the last hour
 * though no process runs it, or whose plan asks the user a question; another agent's that a window's attention file
 * shows, says is at work, or gives a last activity in the last hour; any conversation put on the list in the last hour.
 * A Claude Code conversation idle in its process for hours, one with no process and no transcript, one whose transcript
 * was written in the last hour but not with a message (a title) or only with a sidechain's, and another agent's last
 * active hours ago are not. For a Claude Code conversation no process runs, the list and Agent Tower's isActive(), given
 * the lastActiveAt its session list reads from the same transcript, agree. Past 30 active ones the rest are counted in
 * that sentence too.
 * With --list every conversation on the list gets its line, the active ones first and then the others, each marked
 * inactive, with no limit of 30 and no counting sentence. A Claude Code supervisor gets the same whole list from
 * steward-relay --list, and its sentence names that command.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const C = (n) => `44444444-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SUP = 'codex:SupA01';
const CC_SUP = '55555555-0000-4000-8000-000000000001';
const ELSEWHERE = 'linux:ffffffffffffffffffffffffffffffff:pid:[1]';
const INACTIVE = 'not open, with nothing running, no question for the user and no activity in the last hour';

module.exports = async ({ eq, tmp, root }) => {
  const hooksOf = (agent) => path.join(root, 'chat', `${agent}-plugin`, 'agent-work-plan', 'hooks');
  const now = Date.now(), MIN = 60000, HOUR = 60 * MIN;

  /* A root folder with `files` written in it. */
  const world = (name, files) => {
    const dir = tmp(name);
    for (const [rel, body] of Object.entries(files)) {
      const f = path.join(dir, rel);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, typeof body === 'string' ? body : JSON.stringify(body));
    }
    return dir;
  };
  const envOf = (dir, more = {}) => ({ ...process.env, HOME: path.join(dir, 'home'), CLAUDE_CONFIG_DIR: path.join(dir, 'config'),
    AGENT_WORK_PLAN_HOME: path.join(dir, 'shared'), AGENT_TOWER_SUPERVISORS: path.join(dir, 'sup'), AGENT_TOWER_HOST_HOME: path.join(dir, 'host'),
    AGENT_TOWER_CHAT_HOME: path.join(dir, 'chat'), CODEX_HOME: path.join(dir, 'codexhome'), CLAUDE_PLUGIN_DATA: path.join(dir, 'data'), PLUGIN_DATA: '',
    CLAUDE_CODE_SESSION_ID: '', AGENT_TOWER_OPENCODE_ID: '', AGENT_WORK_PLAN_PID_DOMAIN: 'linux:00000000000000000000000000000001:pid:[4026531836]', ...more });
  const out = (r) => (r.status === 0 ? r.stdout : `exit ${r.status}: ${(r.stderr || r.stdout || '').slice(-600)}`);
  /* What `script` of `agent`'s plugin prints with `args(dir)`, in a root folder of its own made from `files`, since a
     turn records what it saw there. */
  const runIn = (dir, agent, script, args, env = {}) => out(cp.spawnSync(process.execPath, [path.join(hooksOf(agent), `${script}.js`), ...args(dir)],
    { encoding: 'utf8', env: envOf(dir, env), timeout: 60000 }));
  const run = (name, files, agent, script, args, env = {}) => runIn(world(name, files), agent, script, args, env);
  const turnOf = (name, files) => run(name, files, 'codex', 'steward', (dir) => ['--key', SUP, path.join(dir, 'codexdata')]);
  const listOf = (name, files) => run(name, files, 'codex', 'steward', (dir) => ['--key', SUP, '--list', path.join(dir, 'codexdata')]);
  /* Claude Code's plans, as the fixtures put them, which is what its plugin is given as its data folder. */
  const claudeData = (dir) => path.join(dir, 'config', 'plugins', 'data', 'agent-work-plan-agent-tower');
  const table = (sup, manages, since) => ({ version: 5, stewards: { [sup]: { manages, at: 1, title: 'A supervisor',
    names: Object.fromEntries(manages.map((k) => [k, `T ${k.slice(-6)}`])), since } } });
  /* The keys in the lines of the list, in their order, and those of the lines that say inactive. */
  const keysOf = (text) => [...String(text).matchAll(/^- "[^"]*" \(([^,)]+)/gm)].map((m) => m[1]);
  const idleOf = (text) => [...String(text).matchAll(/^- "[^"]*" \(([^,)]+)[^\n]*; inactive$/gm)].map((m) => m[1]);
  const countOf = (text) => (String(text).split('\n').find((l) => /not listed; /.test(l)) || '');

  /* ── Which are active ── */
  const manages = [C(1), C(2), C(3), C(4), 'codex:Recent01', 'codex:Shown01', 'codex:Old01', 'codex:Joined01', 'opencode:ses_Idle01', 'codex:Busy01',
    C(5), C(6), C(7)];
  const since = Object.fromEntries(manages.map((k) => [k, now - 5 * HOUR]));
  since['codex:Joined01'] = now - 10 * MIN;
  /* A transcript of Claude Code's, one record a line, each [type, minutes ago, more fields]. */
  const transcript = (rows) => rows.map(([type, ago, more = {}]) => JSON.stringify(Object.assign({ type, sessionId: 'x', cwd: '/work',
    timestamp: new Date(now - ago * MIN).toISOString() }, type === 'user' || type === 'assistant' ? { message: { role: type, content: 'Go on.' } } : {}, more))).join('\n') + '\n';
  const files = (sup) => ({
    'sup/stewards.json': table(sup, manages, since),
    'config/sessions/201.json': { pid: 201, sessionId: C(1), status: 'idle', statusUpdatedAt: now - 20 * MIN, pidDomain: ELSEWHERE },
    'config/sessions/202.json': { pid: 202, sessionId: C(2), status: 'idle', statusUpdatedAt: now - 3 * HOUR, pidDomain: ELSEWHERE },
    [`config/plugins/data/agent-work-plan-agent-tower/${C(3)}.json`]: { nodes: [{ title: 'Pick one', state: 'waiting', waitingOn: 'user' }] },
    'shared/attention/w1-0000abcd.json': { format: 1, at: now, items: [
      { sourceId: 'codex', sessionId: 'Recent01', activity: 'stopped', lastActiveAt: now - 30 * MIN },
      { sourceId: 'codex', sessionId: 'Shown01', activity: 'stopped', here: true, lastActiveAt: now - 5 * HOUR },
      { sourceId: 'codex', sessionId: 'Old01', activity: 'stopped', lastActiveAt: now - 4 * HOUR },
      { sourceId: 'codex', sessionId: 'Busy01', activity: 'working', lastActiveAt: now - 6 * HOUR }] },
    /* No process runs these: the last message of C(5) is 20 minutes old; C(6)'s transcript was written now, with a title
       after a message of three hours ago; C(7)'s last message of its own is two hours old, a sidechain's 10 minutes. */
    [`config/projects/-work-five/${C(5)}.jsonl`]: transcript([['user', 50], ['assistant', 20], ['ai-title', 1, { aiTitle: 'Five' }]]),
    [`config/projects/-work-six/${C(6)}.jsonl`]: transcript([['user', 3 * 60], ['assistant', 3 * 60 - 1], ['custom-title', 0, { customTitle: 'Six' }]]),
    [`config/projects/-work-seven/${C(7)}.jsonl`]: transcript([['user', 2 * 60], ['assistant', 10, { isSidechain: true }]]),
  });
  const active = [C(1), C(3), 'codex:Recent01', 'codex:Shown01', 'codex:Joined01', 'codex:Busy01', C(5)];
  const idle = [C(2), C(4), 'codex:Old01', 'opencode-plus:ses_Idle01', C(6), C(7)];
  {
    const turn = turnOf('active-turn', files(SUP)), whole = listOf('active-list', files(SUP));
    eq([keysOf(turn), countOf(turn)], [active, `6 other conversations on your list are inactive (${INACTIVE}) and are not listed; supervise_list gives the whole list.`],
      'each turn, a line for each active conversation in the list\'s order, and one sentence counting the inactive ones that names supervise_list');
    eq(/You are the supervisor of 13 conversations /.test(turn), true, 'the first sentence counts the whole list');
    eq([keysOf(whole), idleOf(whole), /not listed/.test(whole)], [active.concat(idle), idle, false],
      '--list gives every conversation, the active ones first and then the others, each of those marked inactive, and no counting sentence');
  }

  /* ── The same as Agent Tower's isActive() for a Claude Code conversation no process runs ── */
  {
    const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
    const sessions = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
    const dir = world('active-pin', files(SUP));
    const turn = runIn(dir, 'codex', 'steward', (d) => ['--key', SUP, path.join(d, 'codexdata')]);
    const keys = [C(4), C(5), C(6), C(7)];
    const file = (k) => { const p = path.join(dir, 'config', 'projects'); for (const d of fs.readdirSync(p)) if (fs.existsSync(path.join(p, d, `${k}.jsonl`))) return path.join(p, d, `${k}.jsonl`); return ''; };
    /* The session table's row of each, as Agent Tower's session list makes it from the transcript. */
    const rows = keys.map((k) => ({ key: k, activity: 'stopped', running: false, open: false, lastActiveAt: (file(k) && (sessions.summarize(file(k)) || {}).lastActiveAt) || 0 }));
    const svc = service.create({ dir: tmp('active-pin-sup'), pid: process.pid, sessions: () => rows, actsFor: () => false });
    svc.refresh();
    eq([keys.map((k) => keysOf(turn).includes(k)), keys.map((k) => svc.isActive({ since: { [k]: since[k] }, paths: {} }, k))],
      [[false, true, false, false], [false, true, false, false]],
      'a Claude Code conversation no process runs is active on the list just when Agent Tower\'s isActive(), given the lastActiveAt its '
        + 'session list reads from the same transcript, says so');
  }

  /* ── A Claude Code supervisor: steward-relay --list ── */
  {
    const relay = run('relay-list', files(CC_SUP), 'claude', 'steward-relay', () => ['--list'], { CLAUDE_CODE_SESSION_ID: CC_SUP });
    const hook = run('relay-hook', files(CC_SUP), 'claude', 'steward', (dir) => ['--key', CC_SUP, '--list', claudeData(dir)]);
    const turn = run('relay-turn', files(CC_SUP), 'claude', 'steward', (dir) => ['--key', CC_SUP, claudeData(dir)]);
    eq([keysOf(relay), idleOf(relay)], [active.concat(idle), idle], 'steward-relay --list prints the whole list');
    eq(/^6 other conversations on your list are inactive \(.*\) and are not listed; run steward-relay\.js --list to see the whole list\.$/m.test(turn), true,
      'a supervisor that runs the relay script is told to run steward-relay --list');
    /* Their root folders differ, so the lines are compared by the conversations they name. */
    eq([keysOf(relay), idleOf(relay)], [keysOf(hook), idleOf(hook)], 'steward-relay --list prints the lines steward --list gives');
    const nobody = run('relay-nobody', files(CC_SUP), 'claude', 'steward-relay', () => ['--list'], { CLAUDE_CODE_SESSION_ID: C(9) });
    const unset = run('relay-unset', files(CC_SUP), 'claude', 'steward-relay', () => ['--list'], {});
    const bad = run('relay-bad', files(CC_SUP), 'claude', 'steward-relay', () => ['--list', 'relative'], { CLAUDE_CODE_SESSION_ID: CC_SUP });
    eq([nobody.trim(), /CLAUDE_CODE_SESSION_ID is not set/.test(unset), /^exit 2: [^]*steward-relay\.js --model <session id or key>/.test(bad)],
      ['No conversation is on your list now. The user ticks conversations for you in Agent Tower\'s Supervisor panel, or asks you in this conversation to take one with --take.', true, true],
      'a conversation that supervises nothing is told how to get a list; one run with no session id or with a folder that is not absolute is refused');
  }

  /* ── The project folders a turn opens a transcript in ── */
  {
    /* A preload that counts the files the hook opens in Claude Code's projects folder. */
    const preload = path.join(tmp('active-opens-preload'), 'count-opens.js');
    fs.writeFileSync(preload, "'use strict';\nconst fs = require('fs');\nconst under = process.env.COUNT_OPENS_UNDER;\nlet n = 0;\n"
      + 'const open = fs.openSync;\nfs.openSync = function (p, ...rest) { if (String(p).startsWith(under)) n += 1; return open.call(this, p, ...rest); };\n'
      + "process.on('exit', () => fs.writeFileSync(process.env.COUNT_OPENS_OUT, String(n)));\n");
    /* [the keys the list gives a line, the files opened in the projects folder] for a turn in `dir`. */
    const counted = (dir) => {
      const outFile = path.join(dir, 'opens.txt');
      const r = cp.spawnSync(process.execPath, ['--require', preload, path.join(hooksOf('codex'), 'steward.js'), '--key', SUP, path.join(dir, 'codexdata')],
        { encoding: 'utf8', env: envOf(dir, { COUNT_OPENS_UNDER: path.join(dir, 'config', 'projects'), COUNT_OPENS_OUT: outFile }), timeout: 60000 });
      return [keysOf(out(r)), Number(fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : -1)];
    };
    const old = now - 5 * HOUR;
    /* C(11) runs in a folder a window has open and C(12) in the one its idle process gives, each with a message in the
       last hour; C(13)'s folder is unknown and its last message two hours old. */
    const opensOf = (name, keys, noise) => {
      const f = {
        'sup/stewards.json': table(SUP, keys, Object.fromEntries(keys.map((k) => [k, old]))),
        'sup/windows/w1.json': { at: now, pid: 1, domain: ELSEWHERE, name: 'W', folders: ['/work/eleven'], sessions: [] },
        'config/sessions/212.json': { pid: 212, sessionId: C(12), status: 'idle', statusUpdatedAt: now - 3 * HOUR, pidDomain: ELSEWHERE, cwd: '/work/twelve' },
        [`config/projects/-work-eleven/${C(11)}.jsonl`]: transcript([['user', 30], ['assistant', 20]]),
        [`config/projects/-work-twelve/${C(12)}.jsonl`]: transcript([['user', 40], ['assistant', 30]]),
        [`config/projects/-work-thirteen/${C(13)}.jsonl`]: transcript([['user', 2 * 60 + 5], ['assistant', 2 * 60]]),
      };
      for (let i = 0; i < noise; i += 1) f[`config/projects/-noise-${i}/other.jsonl`] = '';
      const dir = world(`${name}-${noise}`, f);
      return [counted(dir), counted(dir)];
    };
    const known = [C(11), C(12)];
    const [few, many] = [20, 400].map((n) => opensOf('active-opens-known', known, n));
    eq([few[0][0], many[0][0], few[0][1] === many[0][1]], [known, known, true],
      'a conversation whose folder a window or its process gives is found in that folder\'s project: the files a turn opens do not grow with the projects folder');
    const all = [C(11), C(12), C(13)];
    const [few2, many2] = [20, 400].map((n) => opensOf('active-opens-all', all, n));
    eq([few2[0][0], many2[0][0], few2[0][1] < many2[0][1], few2[1][1] === many2[1][1]], [known, known, true, true],
      'one whose folder is unknown is looked for in every project folder once; the next turn opens the one that held it, so it opens no '
        + 'more files with a larger projects folder');
  }

  /* ── Past 30 active ── */
  {
    const many = Array.from({ length: 33 }, (_, i) => `codex:Many${String(i).padStart(2, '0')}`);
    const gone = ['codex:Gone00', 'codex:Gone01'];
    const since2 = Object.fromEntries(many.map((k) => [k, now - 5 * MIN]).concat(gone.map((k) => [k, now - 5 * HOUR])));
    const many_ = { 'sup/stewards.json': table(SUP, many.concat(gone), since2) };
    const turn = turnOf('many-turn', many_), whole = listOf('many-list', many_);
    eq([keysOf(turn), countOf(turn)], [many.slice(0, 30), `3 more active conversations and 2 inactive ones (${INACTIVE}) on your list are not listed; supervise_list gives the whole list.`],
      'past 30 active ones the list stops, and the sentence counts the active ones it left out with the inactive ones');
    eq([keysOf(whole), idleOf(whole)], [many.concat(gone), gone], '--list has no limit of 30');
  }
};
