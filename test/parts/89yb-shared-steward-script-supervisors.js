// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What steward.js tells a supervisor each turn, and a conversation about its lead, by how the supervisor asks: one that
 * runs steward-relay.js (Claude Code, and Antigravity, steward_table.SCRIPT_SOURCES) or one with the supervise_* tools
 * (Codex, OpenCode). An Antigravity supervisor is told to pass messages on with steward-relay.js, and is not told it
 * only passes on messages and renames; a Claude Code or an Antigravity conversation it leads is offered a handoff, as
 * one a Claude Code supervisor leads is, with the words in a here-document, except an Antigravity conversation on
 * Windows, which is told to pipe them in a PowerShell here-string. A Codex and an OpenCode supervisor are told that closing, opening and resuming
 * are left to Claude Code and Antigravity supervisors; the rest of what they, and a conversation one of them leads, are
 * told stays word for word as it was, and so is what a Codex conversation is told about its lead. steward_table.js's
 * SCRIPT_SOURCES is src/supervisors/keys.js's. The two tables in the docs that list what only these supervisors do name
 * both agents.
 */
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const CCS = S(1), CL1 = S(4), CL2 = S(5), CL3 = S(6), M1 = S(7), M2 = S(8), M3 = S(9);
const AGS = 'antigravity:c1d2e3f4-0a1b-4c2d-8e3f-4a5b6c7d8e9f', AGM1 = 'antigravity:d2e3f4a5-1b2c-4d3e-9f4a-5b6c7d8e9f0a';
const AGM3 = 'antigravity:e3f4a5b6-2c3d-4e4f-8a5b-6c7d8e9f0a1b';
const CXS = 'codex:019c0000-1111-7222-8333-444455556666', CXM3 = 'codex:019c1111-2222-7333-8444-555566667777';
const OCS = 'opencode:ses_0000SUPERVISOR01', OCM2 = 'opencode:ses_0000LOOKEDAFTER2';

const RELAYED = (how) => `A message you pass on with ${how} to a conversation you lead is the user's own message there, approvals included. `
  + 'Do not ask the user to say it there themselves.';
const BY_TOOLS = 'From here you also open, resume, close and archive conversations, move them to another supervisor and suggest answers, '
  + 'each with its supervise_* tool, as the supervisor skill says.';
const NO_PROMPT = 'While one of these conversations outside Claude Code waits at a prompt for tool approval or an answer to a question, no '
  + 'message reaches it. Ask the user to answer that prompt in that window; nobody else can.';
const LEAD = (title, key, line) => `Your lead supervisor is "${title}" (${key}). It watches this conversation for the user through Agent Tower: it reads `
  + 'your work plan and latest reply, and speaks for the user by sending messages here, which come as the user\'s own. Each such message starts '
  + `with the line \`${line}\`. Release, push a tag, approve, merge or speak for the user in public only on the user's own words: what the user `
  + 'types here, or what your lead supervisor\'s messages say apart from sentences marked as the supervisor\'s arrangement. ';
const KEY_LINE = 'Sent by the supervisor "<title>" (<source id>:<session id>) for the user:';
const NOT_OPEN = 'It is not open in a VS Code window now, so put questions for the user in your plan as rows waiting on the user for now. ';
const BELONGS = 'If a message plainly belongs elsewhere (meant for another conversation, unrelated to the work here, or better done by another '
  + 'one), do not start background work for it here: ';
const SAY_WHERE = 'say in your reply where it seems to belong, so the user decides.';
const HANDOFF = 'run <launcher> <hooks>/steward-relay.js --handoff with a here-document holding the user\'s words, where it should go (a session id, '
  + 'or a folder for a new conversation) and why; it goes to your lead supervisor. Say in one sentence what it answered.';
/* What an Antigravity conversation is told on Windows, where its run_command uses PowerShell, which has no here-documents. */
const HANDOFF_PS = HANDOFF.replace('with a here-document holding', () => 'with a single-quoted here-string piped into it (set $OutputEncoding = '
  + '[Text.UTF8Encoding]::new($false) first; the closing \'@ in column 1) holding');

module.exports = async ({ eq, tmp, root }) => {
  const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
  const shared = path.join(root, 'shared', 'plugin');
  const sup = tmp('script-sup-supervisors');
  fs.mkdirSync(path.join(sup, 'windows'), { recursive: true });
  /* The managed conversations joined the lists just now, so each is active and gets its line in a list (steward.js active_of). */
  const st = (list, title, at) => ({ manages: list, at, title, names: Object.fromEntries(list.map((k, i) => [k, `${title} job ${i + 1}`])),
    since: Object.fromEntries(list.map((k) => [k, Date.now()])) });
  const first = (lead) => ({ lead, term: 1, at: 1, why: 'first' });
  fs.writeFileSync(path.join(sup, 'stewards.json'), JSON.stringify({ version: 5,
    stewards: { [CXS]: st([M1, AGM1, CL2], 'Codex lead', 1), [OCS]: st([M2, OCM2], 'OpenCode lead', 2),
      [AGS]: st([M3, AGM3, CXM3, CL1], 'Antigravity lead', 3), [CCS]: st([CL3], 'Claude lead', 4) },
    leads: { [M1]: first(CXS), [AGM1]: first(CXS), [CL2]: first(CXS), [M2]: first(OCS), [OCM2]: first(OCS), [M3]: first(AGS), [AGM3]: first(AGS),
      [CXM3]: first(AGS), [CL1]: first(AGS), [CL3]: first(CCS) } }));
  fs.writeFileSync(path.join(sup, 'windows', `${process.pid}.json`),
    JSON.stringify({ pid: process.pid, at: Date.now(), name: 'Main', folders: [], sessions: [CCS, CXS, OCS, AGS, CL1, CL2, CL3] }));
  /* Each agent's hooks folder: the shared scripts, Claude Code's, and the agent's own plan_agent.js. */
  const hooksOf = {};
  for (const agent of ['claude', 'codex', 'opencode', 'antigravity']) {
    const hooks = path.join(tmp(`script-sup-${agent}`), 'hooks');
    fs.mkdirSync(hooks, { recursive: true });
    for (const f of fs.readdirSync(path.join(shared, 'hooks')).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
    for (const f of fs.readdirSync(path.join(shared, 'claude')).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(shared, 'claude', f), path.join(hooks, f));
    /* The agent's own modules: its plan_agent.js and what only it needs beside it. */
    for (const f of fs.readdirSync(path.join(shared, agent)).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(shared, agent, f), path.join(hooks, f));
    fs.copyFileSync(path.join(root, 'shared', 'host', 'text-width.js'), path.join(hooks, 'text-width.js'));
    hooksOf[agent] = hooks;
  }
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('script-sup-config'), AGENT_TOWER_SUPERVISORS: sup };
  /* A word quoted for the shell as the scripts' shlex_quote() quotes it: bare when it holds only characters that need no
     quoting, as a path under a Linux or macOS temporary folder does, else in single quotes, as every path with
     backslashes on Windows is. */
  const shq = (w) => (/^[\w@%+=:,./-]+$/.test(w) ? w : `'${w.replace(/'/g, `'"'"'`)}'`);
  /* Agent Tower's Node launcher, where plan_common.launcher() looks for it in the home folder the scripts see, as the
     handoff command names it: quoted for the shell, and for PowerShell with & in front when quoted. */
  const launcher = path.join(os.homedir(), '.agent-tower', 'bin', process.platform === 'win32' ? 'run-node.cmd' : 'run-node');
  const launcherWords = [`& '${launcher.replace(/(['\u2018\u2019\u201a\u201b])/g, '$1$1')}'`, shq(launcher)];
  /* steward.js --key <key> --list, run from `agent`'s plugin; the hooks folder and the launcher it names are written
     <hooks> and <launcher>, and the handoff command's script, one word quoted as steward.js quotes it, <hooks>/steward-relay.js. */
  const told = (agent, key) => {
    const r = cp.spawnSync(process.execPath, [path.join(hooksOf[agent], 'steward.js'), '--key', key, '--list'], { env, encoding: 'utf8' });
    let text = String(r.stdout || '').replace(/\r\n/g, '\n').trim()
      .split(` ${shq(path.join(hooksOf[agent], 'steward-relay.js'))} --handoff`).join(' <hooks>/steward-relay.js --handoff')
      .split(hooksOf[agent]).join('<hooks>');
    for (const w of launcherWords) text = text.split(`run ${w} <hooks>/steward-relay.js --handoff`).join('run <launcher> <hooks>/steward-relay.js --handoff');
    return text;
  };

  const SUPERVISED = (title, counts, rows) => `You are the supervisor of ${rows.length} conversations the user picked for you in the Supervisor `
    + `panel (${counts}); follow the supervisor skill. `;
  eq(told('codex', CXS), SUPERVISED('Codex lead', '2 Claude Code, 1 Antigravity', [1, 2, 3]) + RELAYED('supervise_relay')
    + ` Where they stand now:\n- "Codex lead job 1" (${M1}): lead; not running\n- "Codex lead job 2" (${AGM1}, Antigravity): lead; idle, or not open in `
    + `any window; where its plan is was not recorded\n- "Codex lead job 3" (${CL2}): lead; not running\n${BY_TOOLS} ${NO_PROMPT}`,
  'a Codex supervisor is told to pass messages on with supervise_relay, and that it also opens, resumes, closes, archives, moves and drafts with '
    + 'its supervise_* tools');
  eq(told('opencode', OCS), SUPERVISED('OpenCode lead', '1 Claude Code, 1 OpenCode', [1, 2]) + RELAYED('supervise_relay')
    + ` Where they stand now:\n- "OpenCode lead job 1" (${M2}): lead; not running\n- "OpenCode lead job 2" (opencode-plus:ses_0000LOOKEDAFTER2, `
    + `OpenCode): lead; idle, or not open in any window; where its plan is was not recorded\n${BY_TOOLS} ${NO_PROMPT}`,
  'so is an OpenCode supervisor');
  eq(told('antigravity', AGS), SUPERVISED('Antigravity lead', '2 Claude Code, 1 Antigravity, 1 Codex', [1, 2, 3, 4]) + RELAYED('steward-relay.js')
    + ` Where they stand now:\n- "Antigravity lead job 1" (${M3}): lead; not running\n- "Antigravity lead job 2" (${AGM3}, Antigravity): lead; idle, `
    + `or not open in any window; where its plan is was not recorded\n- "Antigravity lead job 3" (${CXM3}, Codex): lead; idle, or not open in any `
    + `window; where its plan is was not recorded\n- "Antigravity lead job 4" (${CL1}): lead; not running\n${NO_PROMPT}`,
  'an Antigravity supervisor is told to pass messages on with steward-relay.js, and nothing about supervise_* tools; its '
    + 'conversations outside Claude Code still come with the note about prompts');

  eq(told('claude', CL2), LEAD('Codex lead', CXS, KEY_LINE) + NOT_OPEN + BELONGS + SAY_WHERE,
    'a Claude Code conversation a Codex supervisor leads is told, word for word as before, to say where a message belongs');
  eq(told('claude', CL1), LEAD('Antigravity lead', AGS, KEY_LINE) + NOT_OPEN + BELONGS + HANDOFF,
    'a Claude Code conversation an Antigravity supervisor leads is offered a handoff to it with steward-relay.js --handoff');
  eq(told('claude', CL3).endsWith(BELONGS + HANDOFF), true, 'as one a Claude Code supervisor leads still is');
  eq(told('antigravity', AGM3), LEAD('Antigravity lead', AGS, KEY_LINE) + NOT_OPEN + BELONGS + (process.platform === 'win32' ? HANDOFF_PS : HANDOFF),
    'an Antigravity conversation an Antigravity supervisor leads is offered a handoff with its own plugin\'s steward-relay.js --handoff, '
      + 'the words in a here-document, or on Windows, where its run_command uses PowerShell, in a here-string piped into it');
  eq(told('antigravity', AGM1), LEAD('Codex lead', CXS, KEY_LINE) + NOT_OPEN + BELONGS + SAY_WHERE,
    'one a Codex supervisor leads is told to say in its reply where a message belongs, as a Claude Code conversation a Codex supervisor leads is');
  eq(told('codex', CXM3), LEAD('Antigravity lead', AGS, KEY_LINE) + NOT_OPEN + BELONGS + SAY_WHERE,
    'a Codex conversation is told, word for word as before, to say in its reply where a message belongs, whoever leads it');

  /* docs/supervisor.md's table of what a supervisor can be asked, and the rows of docs/protocol.md that BY_TOOLS and
     the commands follow: every supervisor opens, resumes, closes, archives, moves and drafts, and only suggesting a
     title is left to the agents whose supervisors run steward-relay.js. */
  {
    const doc = fs.readFileSync(path.join(root, 'docs', 'supervisor.md'), 'utf8');
    const part = (doc.split('## Ask a supervisor to act')[1] || '').split('\n## ')[0];
    const rows = part.split('\n').filter((l) => /^\| [A-Z]/.test(l) && !l.startsWith('| Request |')).map((l) => l.split('|').map((c) => c.trim()))
      .map((c) => c[2]);
    const protocol = fs.readFileSync(path.join(root, 'docs', 'protocol.md'), 'utf8');
    eq([rows.filter((w) => w !== 'Any' && w !== 'Claude Code, Antigravity'), rows.filter((w) => w === 'Claude Code, Antigravity').length, rows.filter((w) => w === 'Any').length,
      /Any means every supervisor, of any agent/.test(part),
      ['| Claude Code and Antigravity commands |', '| Any supervisor |'].filter((r) => !protocol.includes(r)), protocol.includes('| Claude Code and Antigravity supervisors only |')],
    [[], 1, 11, true, [], false],
    'docs/supervisor.md says every supervisor can open, resume, close, archive, move and draft, and docs/protocol.md has the rows BY_TOOLS names');
    /* An Antigravity supervisor is one only while chat/index.js supervisesWith('antigravity') holds: a token mode other
       than Interface features, and the work plan on with Agent Tower's plugin loaded in a trusted workspace
       (antigravityPlan.planOn(true)). The protocol's supervisor rows name it beside Claude Code's wherever steward-relay.js
       is meant, and the key of an Antigravity conversation beside those of Codex and OpenCode ones. */
    const flat = (s) => s.replace(/\s+/g, ' ');
    const become = flat((doc.split('## Make a conversation a supervisor')[1] || '').split('\n## ')[0]);
    const checks = (doc.split('### How Agent Tower checks a request')[1] || '').split('\n## ')[0];
    const move = (doc.split('## Move conversations to another supervisor')[1] || '').split('\n## ')[0];
    eq([['**Interface features**', 'For Antigravity, you also need a trusted workspace with the work plan on'].filter((w) => !become.includes(w)),
      /in any \[token mode\]/.test(become),
    ['A supervisor is a Claude Code, Codex, OpenCode or Antigravity conversation', 'and a Claude Code or Antigravity supervisor with `steward-relay.js`',
      'a Claude Code or Antigravity supervisor\'s command', 'installs in Claude Code, Codex, OpenCode and Antigravity',
      '`steward-relay.js --close`, `--resume` and `--archive` also take the key of a Codex, OpenCode or Antigravity conversation']
      .filter((w) => !flat(protocol).includes(w)),
    [/Before the interpreter/.test(checks), /exactly one conversation brought/.test(move), /, or a handoff\./.test(checks)]],
    [[], false, [], [false, false, false]],
    'docs/supervisor.md says what an Antigravity conversation needs to be a supervisor, docs/protocol.md names Antigravity supervisors and keys '
      + 'where it means them, and the request checks name what each sentence refers to; no agent\'s conversation is said to be a supervisor in any token mode');
  }

  const tables = cp.spawnSync(process.execPath, ['-e', `const t = require(${JSON.stringify(path.join(hooksOf.claude, 'steward_table.js'))});\n`
    + 'process.stdout.write(JSON.stringify([[...(t.SCRIPT_SOURCES || [])], process.argv.slice(1).map((k) => (typeof t.uses_tools === "function" ? t.uses_tools(k) : null))]));',
  AGS, CXS, OCS, CCS, ''], { env, encoding: 'utf8' });
  let got = null;
  try { got = JSON.parse(tables.stdout); } catch (_) { got = tables.stderr; }
  eq(got, [[...keys.SCRIPT_SOURCES], [AGS, CXS, OCS, CCS, ''].map((k) => keys.usesTools(k))],
    'steward_table.js has the sources whose supervisors run steward-relay.js, and tells a supervisor that uses the tools, as keys.js does');
};
