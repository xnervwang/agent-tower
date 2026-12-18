// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The engines' folder for the whole machine (src/engines/data-dir.js): where it is, the storage folders of the VS Code
 * profiles beside a window's, and the merge that brings their files in once: a file the folder has stays, of two
 * profiles' copies the newer one is taken, nothing is deleted, and a folder merged before is not merged again. The
 * chat pages give the same folder to the engines they run as the conversation host does.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const { dataDirOf, profileStorageDirs, mergeOnce, MARK } = require(path.join(root, 'src', 'engines', 'data-dir.js'));
  const base = tmp('engine-data-dir');
  eq(dataDirOf('claude', { AGENT_TOWER_HOST_HOME: path.join(base, 'tower') }), path.join(base, 'tower', 'engines', 'claude'),
    "the folder is under the conversation host's home");

  const user = path.join(base, 'Code', 'User');
  const own = path.join(user, 'globalStorage', 'xnervwang.agent-tower', 'claude');
  const work = path.join(user, 'profiles', 'p1', 'globalStorage', 'xnervwang.agent-tower', 'claude');
  const empty = path.join(user, 'profiles', 'p2', 'globalStorage', 'xnervwang.agent-tower', 'claude');
  const write = (dir, rel, text, at) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); if (at) fs.utimesSync(f, at / 1000, at / 1000); };
  write(own, 'choices/a.json', 'default a', 1000000);
  write(own, 'shared.json', 'default shared, older', 1000000);
  write(work, 'choices/b.json', 'p1 b', 2000000);
  write(work, 'shared.json', 'p1 shared, newer', 3000000);
  fs.mkdirSync(path.join(user, 'profiles', 'p2'), { recursive: true });
  eq(profileStorageDirs(own), [own, work], "the default profile's folder and the folder of each other profile that exists");
  eq(profileStorageDirs(work), [own, work], 'the same from a profile\'s window');
  eq(profileStorageDirs(path.join(base, 'elsewhere')), [], 'a folder that is not in a storage folder and does not exist gives an empty list');

  const to = path.join(base, 'tower', 'engines', 'claude');
  write(to, 'choices/a.json', 'already here');
  const lines = [];
  const first = await mergeOnce({ to, from: profileStorageDirs(own), log: (l) => lines.push(l) });
  const read = (rel) => fs.readFileSync(path.join(to, rel), 'utf8');
  eq([read('choices/a.json'), read('choices/b.json'), read('shared.json')], ['already here', 'p1 b', 'p1 shared, newer'],
    'a file already in the folder stays, the others are copied in, and of two copies the newer one is taken');
  eq([first.copied, first.merged], [2, [own, work]], 'two files, from both folders');
  eq([fs.existsSync(path.join(own, 'shared.json')), fs.existsSync(path.join(work, 'choices', 'b.json'))], [true, true], 'nothing is deleted from them');
  write(own, 'later.json', 'written after the merge');
  const again = await mergeOnce({ to, from: profileStorageDirs(own) });
  eq([again.copied, again.merged, fs.existsSync(path.join(to, 'later.json'))], [0, [], false], 'a folder merged once is not merged again');
  eq(JSON.parse(fs.readFileSync(path.join(to, MARK), 'utf8')).merged, [own, work], 'the merged folders are recorded in the target folder');
  write(empty, 'c.json', 'p2 c');
  eq((await mergeOnce({ to, from: profileStorageDirs(own) })).merged, [empty], 'a profile seen later is merged then');
  eq((await mergeOnce({ to: '', from: [own] })).copied, 0, 'no folder to merge into, nothing done');

  const index = fs.readFileSync(path.join(root, 'chat', 'index.js'), 'utf8');
  eq(/dataDir: require\('\.\.\/src\/engines\/data-dir'\)\.dataDirOf\(id\)/.test(index), true, 'the chat pages give their engines the same folder');
  const { createContexts } = require(path.join(root, 'src', 'agent-host', 'context.js'));
  const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const d = dirs(path.join(base, 'tower'));
  const c = createContexts({ d });
  c.update({ engines: { claude: { channels: [], storageDir: own } }, env: {} });
  eq([c.contexts().claude.dataDir, c.contexts().claude.storageDir], [to, own], "the conversation host gives its engines the same folder, with the first window's storage folder beside it");
};
