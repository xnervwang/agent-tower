// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * agentTower.chat.resumeInterruptedTurns is on by default: the manifest gives true, a window that finds it unset writes
 * it on for the conversation host (chat/index.js writeResume()), the host takes no file, or one it cannot read, as on
 * and only a file a window wrote off as off (src/agent-host/resume-notice.js readSetting()), and the settings page of
 * the guide gives the same default.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const R = require(path.join(root, 'src', 'agent-host', 'resume-notice.js'));
  const KEY = 'agentTower.chat.resumeInterruptedTurns';

  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const props = Object.assign({}, ...[].concat(manifest.contributes.configuration).map((c) => c.properties || {}));
  eq([props[KEY] && props[KEY].type, props[KEY] && props[KEY].default], ['boolean', true], 'the manifest gives the setting on by default');

  const index = fs.readFileSync(path.join(root, 'chat', 'index.js'), 'utf8');
  eq(/get\('resumeInterruptedTurns', true\) !== false/.test(index) && !/get\('resumeInterruptedTurns', false\)/.test(index), true,
    'a window that finds the setting unset writes it on for the background process');

  const base = tmp('resume-default');
  const file = path.join(base, 'resume-turns.json');
  const none = R.readSetting(base);
  fs.mkdirSync(base, { recursive: true });
  fs.writeFileSync(file, '{ not json');
  const broken = R.readSetting(base);
  fs.writeFileSync(file, `${JSON.stringify({ format: 1, at: Date.now() })}\n`);
  const unsaid = R.readSetting(base);
  R.writeSetting(base, false);
  const off = R.readSetting(base);
  R.writeSetting(base, true);
  const on = R.readSetting(base);
  eq([none, broken, unsaid, off, on], [true, true, true, false, true],
    'the background process takes no file, one it cannot read and one that says nothing as on, and only one a window wrote off as off');

  const row = fs.readFileSync(path.join(root, 'docs', 'settings.md'), 'utf8').split('\n').find((l) => l.startsWith(`| \`${KEY}\` |`)) || '';
  eq(row.split('|')[2] && row.split('|')[2].trim(), '`true`', 'the guide\'s settings page gives the same default');
};
