// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A short conversation that cx-compare opens in Codex's own page and in Agent Tower's to note what each does with drags
 * of files (lib/dragdrop-probe.js casesFor()): files from the Explorer dropped with Shift (a workspace file, a folder,
 * a path not on this machine), files from the system with their bytes (a text file and a picture, then a file of no
 * type an agent takes), and a drag that leaves at once without Shift. Each drag's result is written beside the
 * pictures as <side>-drag-<name>.json; the drags check nothing. Taken alone with AGENT_TOWER_CHAT_CX_COMPARE=^drop/.
 */
const path = require('path');
const { conversation } = require(path.join(__dirname, '..', '..', '..', 'corpus', 'codex-user-side.js'));
const { casesFor } = require(path.join(__dirname, '..', 'lib', 'dragdrop-probe.js'));

const DAY = 86400000;
const ID = '019b2c30-0000-7000-8000-000000000001';
const USER = 'Look at the notes before the import.';
const DRAGS = ['drop-uri', 'drop-folder', 'drop-missing', 'drop-files', 'drop-odd', 'leave-files'];
const BOX = ['drop-uri', 'drop-files', 'drop-odd'];

function cases({ cwd, now }) {
  const c = conversation({ id: ID, cwd, start: now - 2 * DAY });
  c.turn({ user: USER, reply: 'The notes say the importer runs nightly.' });
  const all = casesFor(cwd);
  const live = [];
  /* Each drag over the log, then those of BOX on the message box too, where a page may take drops alone. */
  for (const name of DRAGS) {
    live.push({ drag: all.find((d) => d.name === name) });
    if (name === 'drop-missing' || name === 'drop-files' || name === 'drop-odd') live.push({ picture: `after-${name}` });
  }
  for (const name of BOX) {
    live.push({ drag: { ...all.find((d) => d.name === name), at: 'box' } });
    live.push({ picture: `after-${name}-box` });
  }
  return [{ name: 'drop', rollouts: [{ id: c.id, lines: c.lines }], ready: USER, live }];
}

module.exports = { cases };
