// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Who keeps the supervisors' table on this machine, and where. Claude Code Plus keeps it in its Claude Code plugin's data
 * folder while it is installed. While it is not (vscode.extensions.getExtension finds no enabled copy), Agent Plus keeps
 * it in DIR under its shared folder (src/files.js sharedHome()), with the relay folder, the window entries and the
 * records that go with them, in the same files and forms as Claude Code Plus's. Claude Code deletes a plugin's data
 * folder when the plugin is uninstalled, so the table does not stay there.
 *
 * Taking it over (adopt): the files below are copied once from Claude Code Plus's data folder, or, when that has no
 * table, from the newest folder Claude Code Plus left in Claude Code's configuration folder when it was uninstalled
 * (BACKUP), and then OWNER is written. The shared Python reads the table here once OWNER is there
 * (shared/plugin/hooks/claude_data.py supervisors()), and the processes Agent Plus starts are told the folder in
 * ENV, which they read first. Nothing points back at the old folder afterwards.
 *
 * Giving it back (handBack), when Claude Code Plus is installed again: the table and its records are copied into Claude
 * Code Plus's data folder, unless Claude Code Plus has written a table there since Agent Plus took it over, and OWNER is
 * moved aside, so that the shared Python goes back to Claude Code Plus's folder.
 *
 * No editor API here: the tests load this file directly.
 */
const fs = require('fs');
const path = require('path');
const { sharedHome, writeAtomic } = require('../files');
const claudeData = require('../../chat/src/host/claude-data');
const { withLock, writeLocked } = require('./lock');

const CLAUDE_PLUS = 'xnervwang.claude-code-plus';
const DIR = 'supervisors';
const OWNER = 'owner.json';
const RETURNED = 'owner.returned.json';
const ENV = 'AGENT_PLUS_SUPERVISORS';
const FORMAT = 1;
const TABLE = 'stewards.json';
/* Beside the table: what each supervisor was told and which supervisor was given each question. */
const FILES = [TABLE, 'steward-questions.json'];
/* Folders of records beside the table, copied whole: what each supervisor was told, what each managed conversation was
   told about its lead, and the relay's record of the calls carried out and the messages sent. */
const FOLDERS = ['steward-notices', 'stewards-told'];
const RELAY_FILES = ['sent.json', 'sends.json'];
/* A supervisor's record of what its last turn saw (steward.py), and another agent's supervisor's titling record. */
const KEPT = /^(?:[0-9a-f-]{36}|[a-z0-9][a-z0-9-]{0,63}__[A-Za-z0-9][A-Za-z0-9_-]{0,199})\.(?:steward-seen|titling\.json)$/i;
/* The folders Claude Code Plus leaves in Claude Code's configuration folder when it is uninstalled. */
const BACKUP = /^agent-work-plan-plans-\d+$/;

const dirOf = (env = process.env) => path.join(env.AGENT_WORK_PLAN_HOME || sharedHome(), DIR);

/** Whether Claude Code Plus is installed and enabled in this extension host. */
const claudePlusHere = (vscode) => { try { return !!vscode.extensions.getExtension(CLAUDE_PLUS); } catch (_) { return false; } };

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; }
}

/** OWNER's content in `dir`, or null when Agent Plus has not taken the table over there. */
function ownerOf(dir) {
  const d = readJson(path.join(dir, OWNER));
  return d && typeof d === 'object' && d.format === FORMAT ? d : null;
}

/* The folder to take the table from: Claude Code Plus's data folder when it has a table, else the newest folder Claude
   Code Plus left when it was uninstalled that has one; '' when neither has. */
function sourceOf(env) {
  const data = claudeData.folder(env);
  if (data && fs.existsSync(path.join(data, TABLE))) return data;
  const config = claudeData.configDir(env);
  let names = [];
  try { names = fs.readdirSync(config).filter((n) => BACKUP.test(n)); } catch (_) { names = []; }
  const found = names.map((n) => path.join(config, n)).filter((d) => fs.existsSync(path.join(d, TABLE)))
    .map((d) => { let at = 0; try { at = fs.statSync(d).mtimeMs; } catch (_) { at = 0; } return { d, at }; })
    .sort((a, b) => b.at - a.at);
  return found.length ? found[0].d : '';
}

/* Copies the record files from `from` into `to`, leaving any file `to` already has; returns the names copied, relative
   to `from`. */
function copyRecords(from, to) {
  const copied = [];
  const one = (rel) => {
    const src = path.join(from, rel), dst = path.join(to, rel);
    if (!fs.existsSync(src) || fs.existsSync(dst)) return;
    try {
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      writeAtomic(dst, fs.readFileSync(src));
      copied.push(rel.split(path.sep).join('/'));
    } catch (_) { /* not copied: it is a record, and its owner writes it again */ }
  };
  for (const f of FILES) one(f);
  for (const f of RELAY_FILES) one(path.join('relay', f));
  for (const d of FOLDERS) {
    let names = [];
    try { names = fs.readdirSync(path.join(from, d)).filter((n) => n.endsWith('.json')); } catch (_) { names = []; }
    for (const n of names) one(path.join(d, n));
  }
  let top = [];
  try { top = fs.readdirSync(from).filter((n) => KEPT.test(n)); } catch (_) { top = []; }
  for (const n of top) one(n);
  return copied;
}

/**
 * Takes the table over, once: copies what Claude Code Plus kept and writes OWNER. Returns { dir, adopted, from, copied },
 * `adopted` true when this call wrote OWNER. A folder that has OWNER already is left as it is.
 */
function adopt({ env = process.env, now = Date.now() } = {}) {
  const dir = dirOf(env);
  if (ownerOf(dir)) return { dir, adopted: false, from: '', copied: [] };
  fs.mkdirSync(dir, { recursive: true });
  const owner = path.join(dir, OWNER);
  /* Two windows can start at once; the one whose lock on OWNER comes first copies. */
  return withLock(owner, () => {
    if (ownerOf(dir)) return { dir, adopted: false, from: '', copied: [] };
    const from = sourceOf(env);
    const copied = from ? copyRecords(from, dir) : [];
    writeLocked(owner, JSON.stringify({ format: FORMAT, owner: 'agent-plus', at: now, from, copied }, null, 1) + '\n');
    return { dir, adopted: true, from, copied };
  });
}

/**
 * Gives the table back to Claude Code Plus, installed again: copies it and its records into Claude Code Plus's data
 * folder, unless Claude Code Plus has written a table there since Agent Plus took it over, and moves OWNER aside.
 * Returns { returned, copied }, `returned` true when this call moved OWNER.
 */
function handBack({ env = process.env, now = Date.now() } = {}) {
  const dir = dirOf(env);
  const owner = ownerOf(dir);
  if (!owner) return { returned: false, copied: [] };
  const to = claudeData.folder(env);
  let copied = [];
  if (to) {
    let theirs = 0;
    try { theirs = fs.statSync(path.join(to, TABLE)).mtimeMs; } catch (_) { theirs = 0; }
    if (!(theirs > (Number(owner.at) || 0))) {
      try {
        fs.mkdirSync(to, { recursive: true });
        const table = path.join(to, TABLE);
        const text = (() => { try { return fs.readFileSync(path.join(dir, TABLE), 'utf8'); } catch (_) { return ''; } })();
        if (text) { withLock(table, () => writeLocked(table, text)); copied.push(TABLE); }
        for (const rel of copyRecords(dir, to)) if (rel !== TABLE) copied.push(rel);
      } catch (_) { copied = []; }
    }
  }
  try {
    writeAtomic(path.join(dir, RETURNED), JSON.stringify(Object.assign({}, owner, { returnedAt: now, to: to || '' }), null, 1) + '\n');
    fs.unlinkSync(path.join(dir, OWNER));
  } catch (_) { return { returned: false, copied }; }
  return { returned: true, copied };
}

/** Names the folder in ENV for the processes this extension host starts, or takes the name away. */
function tellProcesses(dir, on, env = process.env) {
  if (on) env[ENV] = dir;
  else if (env[ENV] === dir) delete env[ENV];
}

module.exports = { CLAUDE_PLUS, DIR, OWNER, RETURNED, ENV, FORMAT, FILES, FOLDERS, dirOf, claudePlusHere, ownerOf, sourceOf, adopt, handBack,
  tellProcesses };
