// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words the chat page's working line starts with (agentTower.chat.spinnerVerbs), combined as Claude Code combines
 * its spinnerVerbs with its own: 'append' adds them to the built-in "Working", 'replace' shows only them. While the
 * setting lists none, a Claude Code conversation takes spinnerVerbs from Claude Code's user settings. The page picks one
 * for each turn (chat.js workingVerb).
 *
 *   verbsFor({ setting, engine, claudeSetting })   the words, built-in ones first; claudeSetting() reads Claude Code's
 *   listedFor({ setting, engine, claudeSetting })  only the words listed and their mode, { mode, verbs }, or null: a
 *                                                  Claude Code page adds them to Claude Code's own words in 'append'
 *   claudeSetting(config)                          spinnerVerbs in <config>/settings.json, or null
 */
const fs = require('fs');
const path = require('path');

const BUILT_IN = Object.freeze(['Working']);
/* As many words as a list keeps, and as long as each may be. */
const MAX_VERBS = 100;
const MAX_LENGTH = 40;

/* { mode, verbs } from a spinnerVerbs value, or null when it lists no word. */
function clean(v) {
  if (!v || typeof v !== 'object' || !Array.isArray(v.verbs)) return null;
  const verbs = [...new Set(v.verbs.filter((w) => typeof w === 'string').map((w) => w.replace(/\s+/g, ' ').trim()).filter((w) => w && w.length <= MAX_LENGTH))]
    .slice(0, MAX_VERBS);
  return verbs.length ? { mode: v.mode === 'replace' ? 'replace' : 'append', verbs } : null;
}

/* The words the settings list and how they combine, { mode, verbs }, or null when they list none: the setting's, or
   for a Claude Code conversation Claude Code's own when the setting lists none. */
function listedFor({ setting, engine, claudeSetting = () => null } = {}) {
  let v = clean(setting);
  if (!v && engine === 'claude') { try { v = clean(claudeSetting()); } catch (_) { v = null; } }
  return v;
}

function verbsFor(opts = {}) {
  const v = listedFor(opts);
  if (!v) return BUILT_IN.slice();
  return v.mode === 'replace' ? v.verbs : [...new Set([...BUILT_IN, ...v.verbs])];
}

function claudeSetting(config) {
  try { return JSON.parse(fs.readFileSync(path.join(config, 'settings.json'), 'utf8')).spinnerVerbs || null; } catch (_) { return null; }
}

module.exports = { verbsFor, listedFor, claudeSetting, clean, BUILT_IN, MAX_VERBS, MAX_LENGTH };
