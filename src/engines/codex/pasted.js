// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The long pastes a Codex conversation was sent with, as the chat page keeps them: each in a folder of the
 * conversation's own, <CODEX_HOME>/scratch/<its working folder, every character but a letter or digit made "-">/<its
 * id>/attachments/<a new id>/, holding "Pasted text.txt" and nothing else. Deleting the conversation removes them, under
 * any working folder's name, and its confirmation says so (elsewhere.js describeDeletion).
 *
 *   pastesOf(codexHome, id)   those folders, [] when there are none
 */
const fs = require('fs');
const path = require('path');

const PASTE_NAME = 'Pasted text.txt';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const THREAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const dirsIn = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (_) { return []; } };

function pastesOf(codexHome, id) {
  if (!codexHome || !THREAD_ID.test(String(id || ''))) return [];
  const top = path.join(String(codexHome), 'scratch');
  const out = [];
  for (const work of dirsIn(top)) {
    const list = path.join(top, work, String(id), 'attachments');
    for (const name of dirsIn(list).filter((n) => UUID.test(n))) {
      const folder = path.join(list, name);
      let inside = [];
      try { inside = fs.readdirSync(folder); } catch (_) { continue; }
      if (inside.length === 1 && inside[0] === PASTE_NAME) out.push(folder);
    }
  }
  return out;
}

module.exports = { pastesOf, PASTE_NAME };
