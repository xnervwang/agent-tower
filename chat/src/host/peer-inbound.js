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
 * It is read where Claude Code reads its settings, the first that sets it winning: the managed settings
 * (managed-settings.json and the files of managed-settings.d), the project's .claude/settings.local.json and
 * .claude/settings.json in the conversation's folder, then settings.json in Claude Code's configuration folder. A value
 * that is none of the three counts as unset, and so does a file that cannot be read.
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

/* The settings files in the order they win, highest first. */
function settingsFiles({ config, cwd, platform = process.platform, list = (d) => { try { return fs.readdirSync(d); } catch (_) { return []; } } } = {}) {
  const managed = managedDir(platform);
  const pathOf = platform === 'win32' ? path.win32 : path.posix;
  const dropIns = list(pathOf.join(managed, 'managed-settings.d')).filter((n) => n.endsWith('.json')).sort().reverse()
    .map((n) => pathOf.join(managed, 'managed-settings.d', n));
  return [
    ...dropIns,
    pathOf.join(managed, 'managed-settings.json'),
    ...(cwd ? [path.join(cwd, '.claude', 'settings.local.json'), path.join(cwd, '.claude', 'settings.json')] : []),
    ...(config ? [path.join(config, 'settings.json')] : []),
  ];
}

/**
 * crossSessionInbound for a conversation started in `cwd`, with Claude Code's configuration folder `config`: 'accept',
 * 'hold', 'refuse', or '' when no file sets one of them.
 */
function crossSessionInbound({ config, cwd, platform, read = readJson, list } = {}) {
  for (const file of settingsFiles({ config, cwd, platform, list })) {
    const s = read(file);
    const v = s ? s.crossSessionInbound : undefined;
    if (VALUES.includes(v)) return v;
  }
  return '';
}

module.exports = { crossSessionInbound, settingsFiles, managedDir, VALUES };
