// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a window runner does when its step pattern picks none of its steps: test/vscode/run.js runs the core window's
 * steps (AGENT_TOWER_UI_STEPS), test/vscode/chat/run.js the chat page window's (AGENT_TOWER_CHAT_UI_STEPS). A pattern
 * given to one runner that picks none of its steps is a mistake, a step given to the wrong runner or a name spelt wrong,
 * and the runner fails: passing there would report a step as tested that never ran. An empty pick is right in two
 * cases, and the runner says so and passes: a shard that holds none of the steps the pattern picks, and a pattern given
 * to both runners at once (both variables set to it, as .github/workflows/vscode.yml does) that picks steps of the other
 * runner. A pattern given to both that picks no step of either fails as well.
 */
const MAX_NAMED = 10;

/* The step names of one runner, 'core' or 'chat'. */
function namesOf(side) {
  if (side === 'core') return require('./shards').table().names;
  return Object.keys(require('../chat/lib/steps').NEEDS);
}

const WINDOW = { core: "the core window's", chat: "the chat page window's" };
const VARIABLE = { core: 'AGENT_TOWER_UI_STEPS', chat: 'AGENT_TOWER_CHAT_UI_STEPS' };

/* The lines the runner on `side` prints after its own note that `by` picks none of its steps, and its exit status.
   `only` is the pattern (empty when only a shard picked, or when the run is one of a kind such as --restricted that
   takes no pattern of steps), `mine` how many of this runner's steps the pattern picks before it is split into shards,
   and `env` the environment the runner was given. */
function emptyPick({ side, only, by, mine = 0, env = process.env }) {
  if (!only || mine > 0) return { code: 0, lines: [] };
  let re = null;
  try { re = new RegExp(only); } catch (_) { re = null; }
  const other = side === 'core' ? 'chat' : 'core';
  const there = re ? namesOf(other).filter((n) => re.test(n)) : [];
  const named = there.slice(0, MAX_NAMED).join(', ') + (there.length > MAX_NAMED ? `, and ${there.length - MAX_NAMED} more` : '');
  if (there.length && env[VARIABLE[other]] === only) return { code: 0, lines: [`  note  it picks ${WINDOW[other]} steps, given the same pattern: ${named}`] };
  if (there.length) {
    return { code: 1, lines: [`  FAIL  ${by} picks none of this window's steps: it names ${WINDOW[other]} steps (${named}), which ${VARIABLE[other]} runs`] };
  }
  return { code: 1, lines: [`  FAIL  ${by} picks no step of either window: none of ${WINDOW.core} or ${WINDOW.chat} steps match it`] };
}

module.exports = { emptyPick, namesOf, VARIABLE };
