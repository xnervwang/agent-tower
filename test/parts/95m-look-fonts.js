// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The look run's font check (test/vscode/lib/look-fonts.js): on Linux it asks fontconfig for a font with the envelope,
 * the hourglass and the alarm clock, in the environment it is given, and stops the run when there is none; elsewhere, or
 * where fc-list cannot be run, it does not stop it. run.js makes the check before VS Code starts.
 */
const fs = require('fs');
const path = require('path');

module.exports = ({ eq, root }) => {
  const { lookFonts, MARKS_CHARSET } = require(path.join(root, 'test', 'vscode', 'lib', 'look-fonts.js'));
  const asked = [];
  const fc = (answer) => (cmd, args, opts) => { asked.push([cmd, args, opts && opts.env && opts.env.FONTCONFIG_FILE]); return answer; };
  const env = { FONTCONFIG_FILE: '/w/fonts.conf' };

  eq(lookFonts(env, { platform: 'darwin', spawnSync: fc({ status: 0, stdout: '' }) }), { ok: true, note: '' }, 'on macOS nothing is looked for');
  eq(asked.length, 0, 'and fc-list is not run there');
  const found = lookFonts(env, { platform: 'linux', spawnSync: fc({ status: 0, stdout: 'Noto Color Emoji\n' }) });
  eq([found.ok, /Noto Color Emoji/.test(found.note), asked[0]], [true, true, ['fc-list', [`:charset=${MARKS_CHARSET}`, 'family'], '/w/fonts.conf']],
    'on Linux fc-list is asked, with the given environment, for a font with 🔔 ⏳ ⏰; finding one lets the run continue');
  eq(MARKS_CHARSET.split(' ').map((h) => String.fromCodePoint(parseInt(h, 16))), ['\u{1F514}', '\u23F3', '\u23F0'], 'the three marks drawn as text are the bell, the hourglass and the alarm clock; no title has a crown');
  const none = lookFonts(env, { platform: 'linux', spawnSync: fc({ status: 0, stdout: '\n' }) });
  eq([none.ok, /fonts-noto-color-emoji/.test(none.note), /box/.test(none.note)], [false, true, true],
    'with no such font the run stops, saying the pictures would show boxes and which package to install');
  const missing = lookFonts(env, { platform: 'linux', spawnSync: fc({ error: Object.assign(new Error('spawn fc-list ENOENT'), { code: 'ENOENT' }) }) });
  eq([missing.ok, /fc-list could not be run \(ENOENT\)/.test(missing.note)], [true, true], 'when fc-list cannot be run, the run continues with a note that no font was looked up');
  const run = fs.readFileSync(path.join(root, 'test', 'vscode', 'run.js'), 'utf8');
  eq(/if \(LOOK\) \{\n(?:\s+\/\*[^\n]*\*\/\n)?\s+const fonts = lookFonts\(\{ \.\.\.cleanEnv\(root\), XDG_CACHE_HOME: path\.join\(root, 'look-fonts-cache'\) \}\);\n\s+if \(!fonts\.ok\) throw new Error\(fonts\.note\);/.test(run)
    && run.indexOf('const fonts = lookFonts(') < run.indexOf('downloadAndUnzipVSCode'), true,
  'run.js makes the check in a look run, in the environment VS Code gets but with fontconfig\'s cache out of the home folder, before it fetches VS Code');
};
