// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's crossSessionInbound setting, which says what a Claude Code session does with a message another session
 * sends it: 'accept' takes it, 'hold' keeps it for the user to look at first, 'refuse' takes none. The chat pages apply
 * it to the messages other conversations send through Agent Tower too (engine-source.js deliver()), so that a user who
 * set it gets the same from either way of sending.
 *
 * It is read where Claude Code reads its settings: the managed settings (managed-settings.json and the files of
 * managed-settings.d), the project's .claude/settings.local.json and .claude/settings.json in the conversation's folder,
 * and settings.json in Claude Code's configuration folder (the user's). As Claude Code and Claude Code Plus take it, a
 * refusal in any of them wins, then a hold; a project may only tighten, so its accept does not count; and a value that
 * is none of the three counts as a hold, or as a refusal in the managed settings. A file that cannot be read sets
 * nothing.
 */
const fs = require('fs');
const path = require('path');

const VALUES = Object.freeze(['accept', 'hold', 'refuse']);

/* Where Claude Code keeps the managed settings on `platform`. */
function managedDir(platform = process.platform) {
  if (platform === 'darwin') return '/Library/Application Support/ClaudeCode';
  if (platform === 'win32') return 'C:\\Program Files\\ClaudeCode';
  return '/etc/claude-code';
}

function readJson(file) {
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch (_) { return null; }
}

/* The settings files, the managed ones first, each with its layer: 'managed', 'project' or 'user'. */
function layeredFiles({ config, cwd, platform = process.platform, list = (d) => { try { return fs.readdirSync(d); } catch (_) { return []; } } } = {}) {
  const managed = managedDir(platform);
  const pathOf = platform === 'win32' ? path.win32 : path.posix;
  const dropIns = list(pathOf.join(managed, 'managed-settings.d')).filter((n) => n.endsWith('.json')).sort().reverse()
    .map((n) => ({ layer: 'managed', file: pathOf.join(managed, 'managed-settings.d', n) }));
  return [
    ...dropIns,
    { layer: 'managed', file: pathOf.join(managed, 'managed-settings.json') },
    ...(cwd ? [{ layer: 'project', file: path.join(cwd, '.claude', 'settings.local.json') }, { layer: 'project', file: path.join(cwd, '.claude', 'settings.json') }] : []),
    ...(config ? [{ layer: 'user', file: path.join(config, 'settings.json') }] : []),
  ];
}

/* The settings files, the managed ones first. */
const settingsFiles = (o) => layeredFiles(o).map((f) => f.file);

/**
 * The crossSessionInbound that applies to a conversation started in `cwd`, with Claude Code's configuration folder
 * `config`: { action, layer, invalid }, `action` 'accept', 'hold', 'refuse' or '' when none applies, `layer` where it
 * was set and `invalid` whether it was a value Claude Code does not recognise.
 */
function inboundSetting({ config, cwd, platform, read = readJson, list } = {}) {
  let refuse = null, hold = null, accept = null;
  for (const { layer, file } of layeredFiles({ config, cwd, platform, list })) {
    const s = read(file);
    const v = s ? s.crossSessionInbound : undefined;
    if (v === undefined) continue;
    const known = VALUES.includes(v);
    const action = known ? v : layer === 'managed' ? 'refuse' : 'hold';
    if (action === 'refuse' && !refuse) refuse = { action, layer, invalid: !known };
    else if (action === 'hold' && !hold) hold = { action, layer, invalid: !known };
    else if (action === 'accept' && layer !== 'project' && !accept) accept = { action, layer, invalid: false };
  }
  return refuse || hold || accept || { action: '', layer: '', invalid: false };
}

/** The action of inboundSetting(): 'accept', 'hold', 'refuse', or '' when none applies. */
const crossSessionInbound = (o = {}) => inboundSetting(o).action;

module.exports = { crossSessionInbound, inboundSetting, settingsFiles, layeredFiles, managedDir, VALUES };
