// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * CLAUDE_CODE_EFFORT_LEVEL. The program takes it over --effort and over a level set while it runs (apply_flag_settings
 * answers success and changes nothing; get_settings then reports the variable's level), so while the program of a
 * conversation gets it, from the environment, its channel or the `env` of a settings file, every turn runs at that
 * level whatever the chat page picks.
 *
 * The chat page is told so: the conversation's Effort option has that level as its only value, named after the variable
 * (shown()), and a level picked there is neither passed to the program nor kept for the conversation (the engine,
 * index.js). The turns then name the level the program applies, as get_settings reports it.
 */
const { EFFORTS } = require('./launch');

const VAR = 'CLAUDE_CODE_EFFORT_LEVEL';

/* The level a found variable ({ value, from }, account.js variable()) fixes, or '' when it fixes none. */
function fixedLevel(found) {
  const v = found && typeof found.value === 'string' ? found.value.trim().toLowerCase() : '';
  return EFFORTS.includes(v) ? v : '';
}

/* `options` (conversation.js options()) with the Effort option showing level `level` as its only value, which is known
   whether or not the program has said it (no `pending`); as they are when `level` is ''. */
function shown(options, level) {
  if (!level || !Array.isArray(options)) return options;
  const named = level[0].toUpperCase() + level.slice(1);
  return options.map((o) => {
    if (!o || o.id !== 'effort') return o;
    const fixed = { ...o, value: '', values: [{ value: '', name: `${named} (${VAR})` }], fixedBy: VAR };
    delete fixed.pending;
    return fixed;
  });
}

module.exports = { VAR, fixedLevel, shown };
