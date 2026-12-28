// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/message.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * List the other conversations, or send one of them a message, through Agent Tower.
 *
 *   message.js list
 *   message.js send --to <source id>:<session id> <<'EOF'
 *   The message
 *   EOF
 *
 * The sender is the conversation the agent names in plan_agent.SELF_ENV, and Agent Tower asks that agent's extension
 * whether this conversation ran the command with that text before it sends anything, so a conversation can send only as
 * itself. messaging.request_message() writes the request and waits for the answer; this prints what came of it, and exits
 * 0 when the list was given or the message was sent or put in the other conversation's input box, 2 when it is used
 * wrongly, and 1 otherwise.
 */
const { run_cli } = require('./pycompat');

/* `names` of module `got`, taken as `from <from> import <names>` takes them: a name the module does not have fails the
   require, as it fails the import, rather than as a TypeError when it is first used. */
function imported(got, from, names) {
  for (const name of names) {
    if (got[name] === undefined) {
      const e = new Error(`cannot import name '${name}' from '${from}'`);
      e.name = 'ImportError';
      throw e;
    }
  }
  return got;
}

const { AGENT, SELF_ENV, utf8_output } = imported(require('./plan_path'), 'plan_path', ['AGENT', 'SELF_ENV', 'utf8_output']);
const { describe, request_message } = imported(require('./messaging'), 'messaging', ['describe', 'request_message']);

/* main() reads the module's names from its exports each time it runs, as a Python function reads its module's globals,
   so a check can put its own request_message or describe on the module. */
const mod = module.exports;

const USAGE = 'usage: message.js list | message.js send --to <source id>:<session id> < message';
// How a conversation that runs this command sends a message on Agent Tower's channel.
const HOW = 'message.js send --to %s';
const DONE = Object.freeze(['listed', 'submitted', 'drafted']);

/* The characters str.isspace() is true of, which str.strip() takes off: \x1c-\x1f and \x85 among them, \ufeff not. */
const SPACE = new Set('\t\n\u000b\u000c\r\u001c\u001d\u001e\u001f \u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005'
  + '\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000');

/* s.strip(chars): the characters of `chars` taken off both ends, or with no `chars` those str.isspace() is true of. All
   of them are single UTF-16 units, so walking units walks code points here. Kept here rather than pycompat's strip(),
   which takes no `chars`. */
function strip(s, chars = null) {
  const drop = chars === null ? (c) => SPACE.has(c) : (c) => chars.includes(c);
  let i = 0;
  let j = s.length;
  while (i < j && drop(s[i])) i += 1;
  while (j > i && drop(s[j - 1])) j -= 1;
  return s.slice(i, j);
}

function main(argv, io) {
  mod.utf8_output();
  const say = (text) => io.out(`${text}\n`);
  const args = [...argv];
  if (!args.length || !['list', 'send'].includes(args[0])) {
    say(mod.USAGE);
    return 2;
  }
  const kind = args[0];
  const rest = args.slice(1);
  let to = '';
  if (kind === 'send') {
    if (rest.length !== 2 || rest[0] !== '--to' || !strip(rest[1])) {
      say(mod.USAGE);
      return 2;
    }
    to = rest[1];
  } else if (rest.length) {
    say(mod.USAGE);
    return 2;
  }
  if (!mod.SELF_ENV) {
    say(`Not done: ${mod.AGENT} does not say which conversation runs a command; use its tool for messages instead.`);
    return 1;
  }
  const env = (io && io.env) || process.env;
  const given = env[mod.SELF_ENV];
  const session = typeof given === 'string' ? given : '';
  if (!session) {
    say(`Not done: ${mod.AGENT} does not say which conversation runs this command (${mod.SELF_ENV} is not set).`);
    return 1;
  }
  /* Standard input read as UTF-8 with each malformed sequence as U+FFFD, as pycompat run_cli reads it and as Python's
     decode("utf-8", "replace") does. */
  const text = kind === 'send' ? io.stdin() : '';
  // Windows PowerShell ends what it pipes in with \r\n.
  const got = mod.request_message(kind, session, { to, text: strip(text, '\r\n'), via: 'command' });
  say(mod.describe(got, mod.HOW));
  return mod.DONE.includes(got.outcome) ? 0 : 1;
}

Object.assign(module.exports, { AGENT, SELF_ENV, utf8_output, describe, request_message, USAGE, HOW, DONE, main });

if (require.main === module) run_cli(main);
