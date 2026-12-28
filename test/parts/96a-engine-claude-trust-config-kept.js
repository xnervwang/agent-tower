// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether Claude Code trusts a folder (src/engines/claude/trust.js folderTrust()) is read from Claude Code's config
 * file, which grows with every folder Claude Code has opened. The file is read and parsed again only when its inode,
 * size or modification time changed, and every time while it was changed within the last few seconds; recording a
 * folder trusted (trustFolder()) still reads it each time. Folders and keys are made up.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const trust = require(path.join(root, 'src', 'engines', 'claude', 'trust.js'));
  const base = tmp('trust-config-kept');
  const folder = path.join(base, 'work');
  const config = path.join(base, 'config');
  fs.mkdirSync(folder, { recursive: true });
  fs.mkdirSync(config, { recursive: true });
  const env = { HOME: base, CLAUDE_CONFIG_DIR: config };
  const file = trust.configFile(env);
  const key = trust.folderTrust(folder, { env }).key;
  const old = (Date.now() - 60000) / 1000;
  const write = (projects) => { fs.writeFileSync(file, JSON.stringify({ projects })); fs.utimesSync(file, old, old); };

  /* How many times the config file is read while `fn` runs. */
  const reads = (fn) => {
    const was = fs.readFileSync;
    let n = 0;
    fs.readFileSync = function counted(p, ...rest) { if (String(p) === file) n++; return was.call(this, p, ...rest); };
    try { fn(); } finally { fs.readFileSync = was; }
    return n;
  };

  const first = JSON.stringify({ projects: { [key]: { hasTrustDialogAccepted: false }, '/elsewhere': { hasTrustDialogAccepted: true } } });
  fs.writeFileSync(file, first);
  fs.utimesSync(file, old, old);
  eq(reads(() => { for (let i = 0; i < 5; i++) trust.folderTrust(folder, { env }); }), 1, 'an unchanged config file is read once for five calls');
  eq(trust.folderTrust(folder, { env }).trusted, false, 'and the folder is not trusted');

  const replaced = `${file}.next`;
  const second = JSON.stringify({ projects: { [key]: { hasTrustDialogAccepted: true } } });
  fs.writeFileSync(replaced, second.padEnd(first.length, ' '));
  fs.utimesSync(replaced, old, old);
  fs.renameSync(replaced, file);
  eq([reads(() => trust.folderTrust(folder, { env })), trust.folderTrust(folder, { env }).trusted], [1, true],
    'a config file put in place by a rename, with the same size and modification time, is read again, and the folder is trusted now');

  fs.writeFileSync(file, JSON.stringify({ projects: {} }));
  eq(reads(() => { trust.folderTrust(folder, { env }); trust.folderTrust(folder, { env }); }), 2, 'one changed within the last seconds is read on each call');
  eq(trust.folderTrust(folder, { env }).trusted, false, 'and says what it holds now');

  write({});
  const t = trust.trustFolder(folder, { env });
  eq([t.written, t.trusted, JSON.parse(fs.readFileSync(file, 'utf8')).projects[key].hasTrustDialogAccepted], [true, true, true],
    'recording the folder trusted writes it, and the next call reads that');
};
