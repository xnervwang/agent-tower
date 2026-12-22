// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/claude/steward-peek.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Print one conversation's state, open plan rows and latest reply text, for a steward.
 *
 * run-node is Agent Tower's Node launcher, <home>/.agent-tower/bin/run-node (run-node.cmd on Windows;
 * src/node-launcher.js), which runs this file with the Node.js VS Code ships:
 *
 *     run-node steward-peek.js <session id> [<plugin data directory>]
 *     run-node steward-peek.js --said <session id> [<plugin data directory>]
 *
 * Prints the conversation's title and who set it, from the title record beside its plan (plan_common.read_title), its
 * state from Claude Code's session records, its plan's open rows with the questions it has for the user, and the text it
 * wrote after the user's last message, without tool calls, tool output or thinking.
 *
 * --said prints the user's latest messages in that conversation instead, oldest first, each with its time: what was
 * typed into it, also while a turn ran, and not messages from other sessions or notices, nor a message another
 * conversation sent through Agent Tower, whose first line says so (messaging.is_message). A message a steward sent there
 * is marked with the steward's name: one sent for the user, and a lead's hand-over note or a new lead's first message,
 * whose first line Agent Tower writes (peeking.LEAD_LINE). A steward checks a handoff against them. Read-only.
 *
 * The conversation asking is the one whose session id its agent names in plan_agent.SELF_ENV, whichever agent's plugin
 * carries this script. A plugin data directory given is taken for the folder of Claude Code's plans only when a Claude
 * Code conversation asks.
 *
 * For another agent's conversation, whose key is "<source id>:<session id>" (steward_table), the state comes from
 * Agent Tower's attention files (agent_states) and the plan from the path the Supervisor panel recorded in stewards.json.
 * The latest reply and --said come from <session id>.reply.json, which its agent writes beside that plan at the end of
 * each turn: { format, at, lastUserAt, said: [{ text, at }], reply }. A conversation of another agent asking about itself,
 * which no supervisor manages and so has no recorded plan, is read from its plan in its agent's plans folder (own_dir()).
 */
const { run_cli } = require('./pycompat');
const A = require('./plan_agent');
const { peek } = require('./peeking');
const steward_table = require('./steward_table');
const { utf8_output } = require('./plan_common');

const USAGE = 'usage: steward-peek.js <session id> [<plugin data directory>] | --said <session id> [<plugin data directory>]\n';

/* The io main() was given: where the output goes and where the environment is read; null outside main(). */
let IO = null;
const environ = () => (IO ? IO.env : process.env);
/* os.environ.get(name, ""). */
function getenv(name) {
  const value = environ()[name];
  return value === undefined ? '' : value;
}
/* print(text): the text and a line end on standard output. */
function print(text) {
  const t = `${text}\n`;
  if (IO) IO.out(t);
  else process.stdout.write(t);
}
/* sys.stderr.write(text). */
function write_err(text) {
  if (IO) IO.err(text);
  else process.stderr.write(text);
}

const WINDOWS = process.platform === 'win32';
const SEPS = WINDOWS ? '\\/' : '/';

/* ntpath.splitdrive(p): [drive, rest], the drive a letter and colon or a UNC \\server\share. */
function splitdrive(p) {
  const c = [...p];
  if (c.length >= 2) {
    const n = c.map((x) => (x === '/' ? '\\' : x));
    if (n[0] === '\\' && n[1] === '\\' && n[2] !== '\\') {
      const i = n.indexOf('\\', 2);
      if (i === -1) return ['', p];
      let j = n.indexOf('\\', i + 1);
      if (j === i + 1) return ['', p];
      if (j === -1) j = c.length;
      return [c.slice(0, j).join(''), c.slice(j).join('')];
    }
    if (n[1] === ':') return [c.slice(0, 2).join(''), c.slice(2).join('')];
  }
  return ['', p];
}

/* os.path.isabs(s) for a string: a leading "/" on POSIX; on Windows a \\?\ path, or a root after the drive. */
function isabs(s) {
  if (!WINDOWS) return s.startsWith('/');
  if (s.replace(/\//g, '\\').startsWith('\\\\?\\')) return true;
  const rest = splitdrive(s)[1];
  return rest.length > 0 && SEPS.includes(rest[0]);
}

/**
 * The key of the conversation running this, from the session id its agent names in plan_agent.SELF_ENV: as given for
 * a Claude Code one, "<plan_agent.SOURCE_ID>:<session id>" for another agent's; "" when it names none.
 */
function caller() {
  const sid = A.SELF_ENV ? getenv(A.SELF_ENV) : '';
  if (A.SOURCE_ID === steward_table.CLAUDE || !sid) return sid;
  return steward_table.managed_id(`${A.SOURCE_ID}:${sid}`);
}

/**
 * The plugin data directory named on the command line, for peek(): the folder of Claude Code's plans only when a
 * Claude Code conversation runs this, so null for another agent's.
 */
function data_of(given) {
  return A.SOURCE_ID === steward_table.CLAUDE ? given : null;
}

/**
 * The folder of this agent's plans, for peek() to read the conversation asking about itself: null for a Claude Code
 * conversation, whose messages come from its transcript; else the folder its environment names (plan_agent.DATA_ENV),
 * else plan_agent.FALLBACK.
 */
function own_dir() {
  if (A.SOURCE_ID === steward_table.CLAUDE) return null;
  for (const name of A.DATA_ENV) {
    const value = getenv(name);
    // An unexpanded placeholder arrives as its own literal text, which is no folder.
    if (value && !value.includes('$') && isabs(value)) return value;
  }
  return A.FALLBACK;
}

/* main()'s work: `argv` is the command line's words after the script. */
function run(argv) {
  utf8_output();
  const me = caller();
  if ((argv.length === 2 || argv.length === 3) && argv[0] === '--said' && steward_table.managed_id(argv[1])) {
    print(peek(me, argv[1], { said: true, data: data_of(argv.length > 2 ? argv[2] : null), own: own_dir() }));
    return 0;
  }
  if (argv.length < 1 || !steward_table.managed_id(argv[0])) {
    write_err(USAGE);
    return 2;
  }
  print(peek(me, argv[0], { data: data_of(argv.length > 1 ? argv[1] : null), own: own_dir() }));
  return 0;
}

/* Runs the command line `argv` (its words after the script) with `io`, the exit status returned. */
function main(argv, io) {
  const was = IO;
  IO = io || null;
  try {
    return run(argv);
  } finally {
    IO = was;
  }
}

module.exports = { USAGE, caller, data_of, own_dir, main };

if (require.main === module) run_cli(main);
