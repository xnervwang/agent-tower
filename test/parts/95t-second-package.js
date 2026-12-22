// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The second package the window step version-side-by-side-builds installs beside the package under test
 * (test/vscode/chat/lib/second-package.js): every entry of the package copied as it is, but for a build id of the same
 * commit made later, and a comment line at the end of each agent's plan_common.py and of the host's main.js. Read back
 * here and, where Python is found, by Python's zipfile, which reads it as any zip reader does. Contents are made up.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root }) => {
  const sp = require(path.join(root, 'test', 'vscode', 'chat', 'lib', 'second-package.js'));
  const buildId = require(path.join(root, 'src', 'build-id.js'));
  const commit = '0123456789abcdef0123456789abcdef01234567';
  const first = buildId.make({ commit, dirty: false, at: Date.UTC(2026, 11, 20, 3, 15, 12, 345) });
  const text = (s) => Buffer.from(s, 'utf8');
  const entries = [
    { name: '[Content_Types].xml', data: text('<Types/>') },
    { name: 'extension/', data: Buffer.alloc(0) },
    { name: 'extension/package.json', data: text('{"name":"agent-tower","version":"2.0.0"}\n') },
    { name: sp.BUILD_ID, data: text(`${JSON.stringify(first, null, 2)}\n`) },
    { name: sp.HOST_FILE, data: text("'use strict';\nmodule.exports = {};\n") },
    ...sp.AGENTS.map((a) => ({ name: sp.PLUGIN_FILE(a), data: text(`# ${a}\nVALUE = 1\n`) })),
    { name: 'extension/media/big.bin', data: Buffer.from(Array.from({ length: 70000 }, (_, i) => (i * 7) & 0xff)) },
    { name: 'extension/docs/n\u00e4me.md', data: text('# a name that is not ASCII\n') },
  ].map((e) => ({ ...e, time: 0x6000, date: 0x5b94, attr: (0o100644 << 16) >>> 0 }));
  const one = path.join(tmp('second-package'), 'one.vsix');
  const two = path.join(path.dirname(one), 'two.vsix');
  sp.write(one, entries);
  const r = sp.make(one, two, { mark: 'a second build' });
  const back = sp.read(two);
  const byName = new Map(back.map((e) => [e.name, e]));
  const changed = back.filter((e) => !e.data.equals(entries.find((x) => x.name === e.name).data)).map((e) => e.name).sort();
  const record = JSON.parse(byName.get(sp.BUILD_ID).data.toString('utf8'));
  eq([back.map((e) => e.name), changed, r.changed.slice().sort()], [entries.map((e) => e.name), r.changed.slice().sort(), [sp.BUILD_ID, sp.HOST_FILE, ...sp.AGENTS.map(sp.PLUGIN_FILE)].sort()],
    'the second package has every entry of the first, in its order, and differs only in its build id, the host\'s main.js and each agent\'s plan_common.py');
  eq([r.was, r.id === record.id, record.commit, record.dirty, record.id.startsWith(commit.slice(0, 12)), record.id !== first.id, Date.parse(record.packed) > Date.parse(first.packed)],
    [first.id, true, commit, false, true, true, true], 'its build id is of the same commit, made later, and make() names both ids');
  eq([byName.get(sp.PLUGIN_FILE('codex')).data.toString('utf8'), byName.get(sp.HOST_FILE).data.toString('utf8')],
    ['# codex\nVALUE = 1\n\n# a second build\n', "'use strict';\nmodule.exports = {};\n\n/* a second build */\n"], 'each changed script has the comment line added at its end');
  let missing = null;
  try { sp.make(path.join(path.dirname(one), 'none.vsix'), path.join(path.dirname(one), 'x.vsix')); } catch (e) { missing = e.code || 'thrown'; }
  const bare = path.join(path.dirname(one), 'bare.vsix');
  sp.write(bare, entries.filter((e) => e.name !== sp.HOST_FILE));
  let lacks = '';
  try { sp.make(bare, path.join(path.dirname(one), 'y.vsix')); } catch (e) { lacks = e.message; }
  eq([missing, lacks.endsWith(`has no ${sp.HOST_FILE}`)], ['ENOENT', true], 'a package that is not there, or lacks one of the entries, is refused');
  /* A plan_common.js beside plan_common.py, which a copy that runs the scripts on Node holds alone, is changed too. */
  const withNode = path.join(path.dirname(one), 'node.vsix');
  sp.write(withNode, [...entries, { name: sp.NODE_FILE('opencode'), data: text("'use strict';\n"), time: 0x6000, date: 0x5b94, attr: (0o100644 << 16) >>> 0 }]);
  const rn = sp.make(withNode, path.join(path.dirname(one), 'node2.vsix'), { mark: 'a second build' });
  const nodeBack = new Map(sp.read(path.join(path.dirname(one), 'node2.vsix')).map((e) => [e.name, e.data.toString('utf8')]));
  eq([rn.changed.includes(sp.NODE_FILE('opencode')), rn.changed.includes(sp.NODE_FILE('claude')), nodeBack.get(sp.NODE_FILE('opencode'))],
    [true, false, "'use strict';\n\n// a second build\n"], 'and so is a plan_common.js where the package has one, with a // comment line');

  const py = ['python3', 'python'].find((p) => cp.spawnSync(p, ['--version'], { encoding: 'utf8' }).status === 0);
  if (!py) { note('no Python here, so Python\'s zipfile does not read the package'); return; }
  const script = 'import sys, zipfile, hashlib, json\nz = zipfile.ZipFile(sys.argv[1])\nprint(json.dumps({"bad": z.testzip(), "files": {i.filename: hashlib.sha256(z.read(i)).hexdigest() for i in z.infolist()}}))';
  const out = cp.spawnSync(py, ['-c', script, two], { encoding: 'utf8' });
  let seen = null;
  try { seen = JSON.parse(out.stdout); } catch (_) { seen = { error: String(out.stderr || out.stdout).slice(-300) }; }
  const sha = (b) => require('crypto').createHash('sha256').update(b).digest('hex');
  eq(seen, { bad: null, files: Object.fromEntries(back.map((e) => [e.name, sha(e.data)])) }, 'Python\'s zipfile reads every entry of it, each with the bytes read here');
};
