// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The usage warnings over a Claude Code page's message box (media/claude-banners.js) that the user closed, kept for the
 * account on this computer, so that a warning closed in one conversation does not show in the others, after a reload
 * and after VS Code is quit and opened again, until the window it warns of resets, as Claude Code's panel keeps them.
 * They are kept in a file of the chat pages' folder (paths.js root()), as the auto mode lines are
 * (claude-mode-line-kept.js), so that every window and every VS Code on this computer reads the same record: a page's
 * own storage is the page's, and does not always last (see there).
 *
 * The file holds { closed: ["<account> <warning>", ...] }: <account> is accountOf(), <warning> the page's key of the
 * warning, "<five_hour|seven_day>:<reset time in epoch seconds>:<early|late>" (KEY). An entry is dropped once its
 * reset time has passed, and only the newest KEPT are kept.
 *
 *   fileOf(root?)                     the file's path
 *   accountOf(email, org, machine)    the account's name in the file, a hash of the three as Claude Code's panel names
 *                                     it: '' without an email, whose warnings are not kept
 *   closedFor(file, account, now)     the warnings closed for `account` whose window has not reset, oldest first; none
 *                                     for a file that is missing or not of this shape
 *   close(file, account, key, now)    keeps `key` closed for `account`; returns closedFor() after it. Throws when the
 *                                     file cannot be written
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const paths = require('../paths');
const { writeAtomic } = require('../shared/files');

const FILE = 'claude-limit-warnings.json';
const KEY = /^(?:five_hour|seven_day):(\d{1,12}):(?:early|late)$/;
const KEPT = 20;

const fileOf = (root = paths.root()) => path.join(root, FILE);

function accountOf(email, org, machine) {
  if (typeof email !== 'string' || !email) return '';
  return crypto.createHash('sha256').update(JSON.stringify([String(machine || ''), email, typeof org === 'string' ? org : ''])).digest('hex').slice(0, 16);
}

/* The entries of `list` whose window resets after `now`. */
const live = (list, now) => (Array.isArray(list) ? list : []).filter((e) => {
  if (typeof e !== 'string') return false;
  const m = KEY.exec(e.slice(e.indexOf(' ') + 1));
  return !!m && Number(m[1]) * 1000 > now;
});

function readList(file) {
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) && Array.isArray(v.closed) ? v.closed : [];
  } catch (_) { return []; }
}

function closedFor(file, account, now = Date.now()) {
  if (!account) return [];
  return live(readList(file), now).filter((e) => e.startsWith(`${account} `)).map((e) => e.slice(account.length + 1));
}

function close(file, account, key, now = Date.now()) {
  if (!account || typeof key !== 'string' || !KEY.test(key)) return closedFor(file, account, now);
  const kept = live(readList(file), now);
  const entry = `${account} ${key}`;
  const next = [...new Set([...kept, ...live([entry], now)])].slice(-KEPT);
  if (JSON.stringify(next) !== JSON.stringify(kept)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeAtomic(file, `${JSON.stringify({ closed: next }, null, 2)}\n`, undefined, { tries: 3 });
  }
  return closedFor(file, account, now);
}

module.exports = { fileOf, accountOf, closedFor, close, KEY, KEPT, FILE };
