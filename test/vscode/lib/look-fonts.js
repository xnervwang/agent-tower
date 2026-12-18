// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a look run's pictures can show the marks Agent Tower puts where VS Code draws only text: the envelope 📩
 * after a Conversations view row and a chat tab's title, the crown 👑 and the hourglass ⏳ in a tab's title. Only an
 * emoji font has them. macOS and Windows always have one, as do Ubuntu's desktop and GitHub's Linux runners (Noto
 * Color Emoji), but a server image does not, and there every picture of them shows a box. run.js stops a look run on
 * Linux before VS Code starts when fontconfig knows of no font with all three, in the environment VS Code gets.
 *
 *   lookFonts(env, { platform, spawnSync }) -> { ok, note }
 *
 * `ok` false stops the run, with `note` saying why and what to install; with `ok` true, `note` names the font found,
 * or says that fc-list could not be run, in which case nothing was looked for and the run goes on.
 */
const cp = require('child_process');

const MARKS_CHARSET = '1f4e9 1f451 23f3';

function lookFonts(env, { platform = process.platform, spawnSync = cp.spawnSync } = {}) {
  if (platform !== 'linux') return { ok: true, note: '' };
  let r;
  try { r = spawnSync('fc-list', [`:charset=${MARKS_CHARSET}`, 'family'], { env, encoding: 'utf8' }); } catch (e) { r = { error: e }; }
  if (!r || r.error || r.status !== 0) {
    const why = (r && r.error && (r.error.code || r.error.message)) || `exit ${r && r.status}`;
    return { ok: true, note: `fc-list could not be run (${why}), so no font for 📩 👑 ⏳ was looked for` };
  }
  const families = String(r.stdout || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (families.length) return { ok: true, note: `a font draws 📩 👑 ⏳: ${families[0]}` };
  return { ok: false, note: `look run: no font on this machine draws 📩 👑 ⏳ (fc-list :charset=${MARKS_CHARSET} finds none), so every picture of the `
    + 'Conversations view\'s envelope and of the chat tabs\' titles would show a box. Install an emoji font first, such as the package '
    + 'fonts-noto-color-emoji, which GitHub\'s Linux runners have, or add a folder holding one with FONTCONFIG_FILE.' };
}

module.exports = { lookFonts, MARKS_CHARSET };
