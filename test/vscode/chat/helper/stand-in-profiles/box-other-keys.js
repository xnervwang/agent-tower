// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/box-other-keys.js: as
   claude-output-style-menu.js, the program lists /output-style and offers three output styles; a report from /feedback
   is saved on this machine, so that /feedback opens its dialog; and get_memory_dialog lists one memory, MEMORY_NAME, in
   an auto-memory folder inside the session's folder (MEMORY_DIR), creating the folder and the memory the first time it
   is asked. Every other request is answered as in claude-output-style-menu.js. */
const fs = require('fs');
const path = require('path');
const styles = require('./claude-output-style-menu');

const MEMORY_DIR = '.box-other-keys-memory';
const MEMORY_NAME = 'box-note.md';
const MEMORY_TEXT = '---\nname: Box note\ndescription: A note to edit\ntype: project\n---\nKeep answers short.\n';

function control(request, defaults) {
  if (request.subtype === 'initialize') return { ...styles.control(request, defaults), feedback_mode: { kind: 'bundle' } };
  if (request.subtype === 'get_memory_dialog') {
    const dir = path.join(process.cwd(), MEMORY_DIR);
    const file = path.join(dir, MEMORY_NAME);
    fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(file)) fs.writeFileSync(file, MEMORY_TEXT);
    return { files: [], folders: [{ kind: 'auto', path: `${dir}${path.sep}`, label: 'Open auto-memory folder', description: '' }],
      memories: [{ name: MEMORY_NAME, path: file, description: 'A note to edit', type: 'project', modified_ms: Date.now() }],
      auto_memory: { enabled: true, toggleable: true, status: 'on' }, auto_dream: { shown: false, enabled: false, toggleable: true, status: 'off', detail: '' } };
  }
  return styles.control(request, defaults);
}

module.exports = { control, MEMORY_DIR, MEMORY_NAME, MEMORY_TEXT };
