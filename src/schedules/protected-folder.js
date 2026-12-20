// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The folders macOS asks the user about before a program may use the files in them: Documents, Desktop and Downloads
 * in the home folder, and iCloud Drive (~/Library/Mobile Documents). When the conversation host the LaunchAgent starts
 * while VS Code is closed (src/agent-host/launchd.js) starts an agent's program in such a folder, macOS asks in the
 * name of the program the host runs with ("node" would like to access files in your Documents folder), which the user
 * has not answered the first time, and the program waits until someone does: with nobody at the screen, the agent's
 * own wait for its program runs out. The scheduled tasks form says so under Run while VS Code is closed
 * (src/scheduled-tasks/words.js protectedText), and a run that fails so is given the reason protected-folder
 * (src/agent-host/schedule-dispatch.js).
 *
 * placeOf(folder, { platform, home }) is the place `folder` is in, { id, where } (`where` as a sentence names it), or
 * null: only on macOS, for an absolute folder that is one of them or under one, compared as macOS's file systems
 * compare names by default, without regard to case or to how an accented letter is composed. The conversation host and
 * the windows both use this file. No editor API here.
 */
const os = require('os');
const path = require('path');

const PLACES = Object.freeze([
  { id: 'documents', dir: 'Documents', where: 'your Documents folder' },
  { id: 'desktop', dir: 'Desktop', where: 'your Desktop folder' },
  { id: 'downloads', dir: 'Downloads', where: 'your Downloads folder' },
  { id: 'icloud', dir: 'Library/Mobile Documents', where: 'iCloud Drive' },
]);

const folded = (p) => String(p).normalize('NFC').toLowerCase();

function placeOf(folder, { platform = process.platform, home = os.homedir() } = {}) {
  if (platform !== 'darwin' || typeof folder !== 'string' || !path.posix.isAbsolute(folder) || !home || !path.posix.isAbsolute(String(home))) return null;
  const f = folded(path.posix.resolve(folder));
  for (const p of PLACES) {
    const top = folded(path.posix.join(path.posix.resolve(String(home)), p.dir));
    if (f === top || f.startsWith(`${top}/`)) return { id: p.id, where: p.where };
  }
  return null;
}

module.exports = { placeOf, PLACES };
