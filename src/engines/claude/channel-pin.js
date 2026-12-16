// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which channel (src/engines/channels.js) a Claude Code conversation runs on. The first channel is the default of new
 * conversations, and a conversation follows it only until it has a transcript: from then on, or once a channel is
 * given or picked for it, it keeps its channel, so that reordering the channels or adding and removing other ones
 * leaves it with the Claude Code folder its transcript is in and the sign-in it ran with (conversation.js, index.js).
 *
 * A conversation whose channel is no longer in the list reads as the first channel that keeps its conversations in the
 * Claude Code folder it last ran in, else as the first channel. When its program starts, a conversation with a
 * transcript runs on that channel while the channel's folder has the transcript, else on the first channel whose folder
 * has it, since `claude --resume` looks for a transcript in its own folder alone; when none has it, the program says it
 * found no such conversation, which is shown as Claude Code's panel shows it (resumeFailure).
 */

/* The channel of `list` called `name`, or undefined. */
const named = (list, name) => (name ? list.find((c) => c && c.name === name) : undefined);

/* The name a conversation keeps from the start: `asked` when the list has a channel of that name, else '', for one
   that follows the first channel. */
function given(list, asked) {
  return named(list, asked) ? asked : '';
}

/*
 * The channel a conversation that keeps `name` ('' for none) reads as now: its own; for none, the first; for one the
 * list no longer has, the first whose folder (`homeOf(channel)`) is `home`, the folder it last ran in, else the first.
 */
function current(list, name, { home = '', homeOf = () => '' } = {}) {
  const own = named(list, name);
  if (own || !name) return own || list[0];
  return (home && list.find((c) => homeOf(c) === home)) || list[0];
}

/*
 * The channel the program of a conversation that keeps `name` starts on: the one current() gives, unless the
 * conversation has a transcript (`filed`) that this channel's folder does not have (`has(channel)`) and another
 * channel's folder has it, which it then starts on.
 */
function startOn(list, name, { filed = false, has = () => false, home = '', homeOf = () => '' } = {}) {
  const now = current(list, name, { home, homeOf });
  if (!filed || !now || has(now)) return now;
  return list.find((c) => c !== now && has(c)) || now;
}

/*
 * The name of the channel a conversation found in a Claude Code folder opens on: `kept`, the channel it last ran on,
 * when the list has it and either it is among `found`, the channels of the folder the transcript was found in, or its
 * own folder has the transcript (`has(channel)`); else the first of `found`.
 */
function openOn(list, kept, found, has = () => false) {
  const own = named(list, kept);
  if (own && (found.includes(own.name) || has(own))) return own.name;
  return found[0];
}

/* What `claude --resume` says when its folder has no transcript of the session, in the words of its result or its error
   output and as the result's startup_failure_reason, and what Claude Code's panel shows for it. */
const NOT_FOUND = /^No conversation found with session ID:/m;
const NOT_FOUND_REASON = 'resume_target_not_found';
const NOT_FOUND_TEXT = 'Couldn’t load this session’s saved history, so it can’t be continued.';

/* `said`, the words of a failed start or of its result, as the page shows them; `reason` the result's
   startup_failure_reason. */
function resumeFailure(said, reason = '') {
  return reason === NOT_FOUND_REASON || NOT_FOUND.test(String(said || '')) ? NOT_FOUND_TEXT : said;
}

module.exports = { given, current, startOn, openOn, resumeFailure, NOT_FOUND_TEXT };
