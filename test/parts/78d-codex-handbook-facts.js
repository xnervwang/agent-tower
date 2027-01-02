// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Statements of the Codex handbook (docs/codex.md) that the code decides, each read against the code it describes:
 * that the line over a Codex reply names no cost, since the Codex engine reports none; that the / menu's Settings
 * section, where Extension settings is, is named where codex.md lists the menu's sections; and that codex.md does not
 * say every attachment is a square, since a picture is a chip beside the files' squares.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
  const codex = read('docs/codex.md');
  /* The section of `text` under the heading `head` (any level), up to the next heading of the same or a higher level. */
  const section = (text, head) => {
    const lines = text.split('\n');
    const at = lines.findIndex((l) => /^#{1,6} /.test(l) && l.replace(/^#+ /, '') === head);
    if (at < 0) return '';
    const level = lines[at].match(/^#+/)[0].length;
    const end = lines.findIndex((l, i) => i > at && /^#{1,6} /.test(l) && l.match(/^#+/)[0].length <= level);
    return lines.slice(at, end < 0 ? lines.length : end).join('\n');
  };

  /* The Codex engine gives no usage event a cost (src/engines/codex), so a Codex reply's figures never have one
     (chat/src/ui/view-model.js figuresText writes a cost only when one is known). */
  const engineDir = path.join(root, 'src', 'engines', 'codex');
  const costing = fs.readdirSync(engineDir).filter((f) => f.endsWith('.js') && /\bcostUsd\b/.test(fs.readFileSync(path.join(engineDir, f), 'utf8')));
  eq(costing, [], 'the Codex engine reports no cost');
  const header = section(codex, 'The header and reply menu');
  eq([header.length > 0, /\bcost\b/.test(header)], [true, false], 'codex.md names no cost on the line over a Codex reply');

  /* Extension settings is under the / menu's Settings section (chat/media/composer.js, the panel's actions), and
     codex.md names it where it lists the sections of the menu's shared commands. */
  eq(/'extension-settings': \{[^}]*label: 'Extension settings'[^}]*section: 'Settings'/.test(read('chat/media/composer.js')), true,
    'Extension settings is under Settings in the / menu');
  const slashRow = codex.split('\n').find((l) => l.startsWith('| The `/` menu |')) || '';
  eq(/\*\*Extension settings\*\* under Settings/.test(slashRow), true, 'codex.md says Extension settings is under Settings');

  /* A whole file goes in the message box as a square and a picture as the page's own chip beside them
     (chat/media/codex-messages.css), so codex.md does not say every attachment is a square. */
  eq(/#attachments:has\(> \.cx-file-tile\) > \.att-chip \{/.test(read('chat/media/codex-messages.css')), true, 'a picture is a chip beside the files\' squares');
  eq(/Each attachment appears as a square/.test(codex), false, 'codex.md does not say every attachment is a square');
};
