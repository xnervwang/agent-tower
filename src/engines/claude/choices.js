// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model, effort and permission mode last chosen for each conversation here, kept in a file of the engine's storage
 * folder. `claude --resume` starts with the program's own defaults and not with what the conversation last ran with, so
 * the engine passes these when it starts the conversation again: after its tab is closed and opened, after a reload,
 * after the program stopped.
 *
 * An entry is { model, effort, mode, rewindAt, rewindBefore, channel, at }; `model` is the program's name for it without
 * the engine's prefix, '' for the program's own choice, and so are `effort` and `mode`. `rewindAt` and `rewindBefore` are
 * a rewind to before a message that no message has followed yet (conversation.js rewindTo), '' for none. `channel` is
 * the name of the channel it last ran on (channel-pin.js), '' for none known. Only the newest MAX are kept. The windows
 * of one VS Code share the folder, so every change reads the file again and replaces it whole.
 *
 * A conversation opened here with nothing chosen for it keeps the model, effort and permission mode it was first shown
 * with (keepShown): a later change of the program's own default does not change a conversation the user has seen, and
 * it opens again in the mode it was in, which its page names from the start, as Claude Code's panel keeps each
 * conversation's mode. A field set before, '' included (the program's own choice, picked as such), is not replaced.
 *
 * A conversation with no model or no effort kept here gets the one Claude Code Plus kept for it, if that extension kept
 * one (plusChoice), so that it goes on with what it last ran with there. Claude Code Plus's files are only read. The
 * engine's storage folder (ctx.storageDir) is <globalStorage>/<extension>/claude in a window and in the conversation
 * host alike, and Claude Code Plus keeps its files in <globalStorage>/PLUS beside it (plusFolderOf); once that
 * extension is removed they may be gone, and then nothing is taken from them.
 *
 * get() also says which of the model and the effort the conversation has of its own (`has`): one kept here, '' (the
 * program's own, picked as such) included, or taken from Claude Code Plus. A conversation without one opens with what
 * index.js chosenFor finds in its place.
 *
 * userSetting() writes one key of Claude Code's user settings, <config>/settings.json, as Claude Code's own /model does
 * for every conversation started after it; userSettingOf() reads one.
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../../files');
const { EFFORTS, SESSION_ID } = require('./launch');

const FILE = 'claude-choices.json';
const MAX = 2000;
const FIELDS = Object.freeze(['model', 'effort', 'mode', 'rewindAt', 'rewindBefore', 'channel']);

/*
 * Claude Code Plus 1.34's own files of each conversation's model and effort (its src/model-memory.js and
 * src/effort-memory.js): in its global storage folder, <folder>/<session id in lower case>.json holding
 * { v: 1, model, at } or { v: 1, effort, at }. The model is the value of Claude Code's model picker, "default" for the
 * program's own; the effort is one of Claude Code's levels.
 */
const PLUS = 'xnervwang.claude-code-plus';
const PLUS_FILES = Object.freeze({ model: 'models', effort: 'effort-levels' });
const MODEL_MAX = 200;

/* Claude Code Plus's storage folder beside the extension folder that holds `dir`, or '' when `dir` is not in VS Code's
   global storage. */
function plusFolderOf(dir) {
  if (!dir) return '';
  const store = path.dirname(path.dirname(path.resolve(dir)));
  return path.basename(store) === 'globalStorage' ? path.join(store, PLUS) : '';
}

/* { model, effort } that Claude Code Plus kept for conversation `id` in its storage folder `folder`, each '' when it kept
   none; its "default" model is '' too. */
function plusChoice(folder, id) {
  const out = { model: '', effort: '' };
  if (!folder || !SESSION_ID.test(String(id || ''))) return out;
  for (const [field, sub] of Object.entries(PLUS_FILES)) {
    let d;
    try { d = JSON.parse(fs.readFileSync(path.join(folder, sub, `${String(id).toLowerCase()}.json`), 'utf8')); } catch (_) { continue; }
    const v = d && typeof d === 'object' ? d[field] : undefined;
    if (typeof v !== 'string' || !v || v.length > MODEL_MAX || /[\u0000-\u001f]/.test(v)) continue;
    if (field === 'model' && v !== 'default') out.model = v;
    if (field === 'effort' && EFFORTS.includes(v)) out.effort = v;
  }
  return out;
}

/* dir: the engine's folder; without one nothing is kept. plus: Claude Code Plus's storage folder, '' for none; by
   default the one beside `dir`. */
function createChoices({ dir = '', now = Date.now, log = () => {}, plus = plusFolderOf(dir) } = {}) {
  const file = dir ? path.join(dir, FILE) : '';
  /* The conversations whose first model or effort came from Claude Code Plus, each logged once. */
  const told = new Set();
  const read = () => {
    if (!file) return {};
    try {
      const d = JSON.parse(fs.readFileSync(file, 'utf8'));
      return d && typeof d === 'object' && !Array.isArray(d) ? d : {};
    } catch (_) { return {}; }
  };
  const write = (all) => {
    const kept = Object.entries(all).filter(([, e]) => e && typeof e === 'object').sort((a, b) => (Number(b[1].at) || 0) - (Number(a[1].at) || 0)).slice(0, MAX);
    try {
      fs.mkdirSync(dir, { recursive: true });
      writeAtomic(file, JSON.stringify(Object.fromEntries(kept)));
    } catch (e) { log(`the model and effort chosen for a conversation could not be kept: ${e.message}`); }
  };
  return {
    /* Sets the fields of `choice` that are strings ('' too) for conversation `id`; the others stay as they were. */
    set(id, choice) {
      if (!file || !id || !choice) return;
      const all = read();
      const before = all[id] && typeof all[id] === 'object' ? all[id] : {};
      const next = { ...before };
      let changed = false;
      for (const k of FIELDS) {
        if (typeof choice[k] === 'string' && choice[k] !== before[k]) { next[k] = choice[k]; changed = true; }
      }
      if (!changed && before.at) return;
      next.at = now();
      all[id] = next;
      write(all);
    },
    /* Sets the fields of `shown` (model, effort, mode) that are strings other than '' and that `id` has never had, set
       to '' or not. Returns whether it wrote. */
    keepShown(id, shown) {
      if (!file || !id || !shown) return false;
      const all = read();
      const before = all[id] && typeof all[id] === 'object' ? all[id] : {};
      const next = { ...before };
      let changed = false;
      for (const k of ['model', 'effort', 'mode']) {
        if (typeof shown[k] === 'string' && shown[k] && typeof before[k] !== 'string') { next[k] = shown[k]; changed = true; }
      }
      if (!changed) return false;
      next.at = now();
      all[id] = next;
      write(all);
      return true;
    },
    /* { model, effort, mode, rewindAt, rewindBefore, channel, has } kept for `id`, each '' when none was; a model or
       effort never kept here is Claude Code Plus's. `has` is { model, effort }: whether the conversation has one. */
    get(id) {
      const e = read()[id];
      const out = { model: '', effort: '', mode: '', rewindAt: '', rewindBefore: '', channel: '' };
      const has = (k) => !!(e && typeof e === 'object' && typeof e[k] === 'string');
      for (const k of FIELDS) if (has(k)) out[k] = e[k];
      out.has = { model: has('model'), effort: has('effort') };
      const wanted = ['model', 'effort'].filter((k) => !has(k));
      if (plus && wanted.length) {
        const p = plusChoice(plus, id);
        const taken = wanted.filter((k) => p[k]);
        for (const k of taken) { out[k] = p[k]; out.has[k] = true; }
        if (taken.length && !told.has(id)) {
          told.add(id);
          log(`${id} starts with the ${taken.map((k) => `${k} ${p[k]}`).join(' and ')} that Claude Code Plus kept for it`);
        }
      }
      return out;
    },
    drop(id) {
      if (!file || !id) return;
      const all = read();
      if (!(id in all)) return;
      delete all[id];
      write(all);
    },
  };
}

/* Key `key` of Claude Code's user settings in the folder `config`: { value }, the value undefined when the key or the
   file is not there; null when the file is there and is not a JSON object, which userSetting() leaves alone. A byte
   order mark before the JSON is read past, as userSetting() reads it. */
function userSettingOf(config, key) {
  let d = {};
  try {
    const text = fs.readFileSync(path.join(config, 'settings.json'), 'utf8');
    d = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch (e) { if (!e || e.code !== 'ENOENT') return null; d = {}; }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  return { value: Object.prototype.hasOwnProperty.call(d, key) ? d[key] : undefined };
}

/* How many links userSetting() follows from the settings file to the file it writes. */
const LINK_HOPS = 40;

/* The file that a link `file` ends in, followed one link at a time so that the end may not exist yet; `file` itself when
   it is not a link. */
function linkEnd(file) {
  let p = file;
  for (let i = 0; i < LINK_HOPS; i++) {
    let to;
    try { to = fs.readlinkSync(p); } catch (_) { return p; }
    p = path.resolve(path.dirname(p), to);
  }
  return p;
}

/*
 * Sets `key` of Claude Code's user settings in the folder `config` to `value`, or takes it out for undefined, keeping the
 * file's other keys; nothing is written when the file is there and is not a JSON object. Returns whether it wrote.
 * As Claude Code's panel saves the file: a byte order mark before the JSON is read past; a settings file that is a link
 * stays one, its target is written; and outside Windows the file keeps its permission bits.
 */
function userSetting(config, key, value) {
  if (!config || !key) return false;
  const file = path.join(config, 'settings.json');
  let d = {};
  try {
    const text = fs.readFileSync(file, 'utf8');
    d = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch (e) { if (!e || e.code !== 'ENOENT') return false; d = {}; }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return false;
  if (value === undefined ? !(key in d) : d[key] === value) return false;
  if (value === undefined) delete d[key]; else d[key] = value;
  fs.mkdirSync(config, { recursive: true });
  const target = linkEnd(file);
  /* Windows has a read-only flag in place of permission bits: there the replacement is written without one. */
  let mode;
  if (process.platform !== 'win32') { try { mode = fs.statSync(target).mode & 0o7777; } catch (_) { mode = undefined; } }
  writeAtomic(target, JSON.stringify(d, null, 2) + '\n', mode);
  /* The replacement is made with the process's umask taken off its mode. */
  if (mode !== undefined) { try { if ((fs.statSync(target).mode & 0o7777) !== mode) fs.chmodSync(target, mode); } catch (_) { /* written all the same */ } }
  return true;
}

module.exports = { createChoices, userSetting, userSettingOf, plusFolderOf, plusChoice, FILE, MAX, PLUS, PLUS_FILES };
