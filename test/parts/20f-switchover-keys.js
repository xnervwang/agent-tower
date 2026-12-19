// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Plus's commands in VS Code's key bindings, renamed to Agent Tower's by the switchover (src/switchover/gather.js
 * gatherKeys): every string of a binding that names agentPlus.<x> gets agentTower.<x>, comments and the rest kept; a
 * file with none is not touched; the gather's backup holds the file as it was and its notice says how many changed. A
 * machine whose switch was done before the step existed has it run once on its own (run.js keysAlone), and a remote
 * window says once that the key bindings of the computer it is shown on are out of its reach (index.js).
 */
const fs = require('fs');
const path = require('path');
const fake = require('../fake-vscode');

module.exports = async ({ eq, tmp, root }) => {
  const G = require(path.join(root, 'src', 'switchover', 'gather.js'));
  const R = require(path.join(root, 'src', 'switchover', 'run.js'));
  const S = require(path.join(root, 'src', 'switchover', 'state.js'));
  const X = require(path.join(root, 'src', 'switchover', 'index.js'));
  const O = require(path.join(root, 'src', 'old-extensions.js'));
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const commands = new Set(pkg.contributes.commands.map((c) => c.command));

  const KEYS = `// my shortcuts
[
  { "key": "ctrl+alt+r", "command": "agentPlus.refreshWorkPlan" },
  // reopen
  { "key": "ctrl+shift+t", "command": "agentPlus.sessions.reopenClosed", "when": "agentPlus.lastClosedWasConversation && !editorFocus" },
  { "key": "ctrl+alt+x", "command": "-agentPlus.showConversations" },
  { "key": "ctrl+k ctrl+p", "command": "runCommands", "args": { "commands": ["agentPlus.showBrief", "workbench.action.focusSideBar"] } },
  { "key": "ctrl+q", "command": "workbench.action.quit" },
]
`;
  const r = G.keyEdits(KEYS);
  const out = G.applyEdits(KEYS, r.edits);
  eq(r.bindings, 4, 'four bindings name Agent Plus: as their command, a removed default, a when clause and in their arguments');
  eq([out.includes('agentPlus.'), out.includes('// my shortcuts') && out.includes('// reopen'), out.includes('"workbench.action.quit"'),
    out.includes('"-agentTower.showConversations"'), out.includes('"agentTower.lastClosedWasConversation && !editorFocus"'),
    out.includes('["agentTower.showBrief", "workbench.action.focusSideBar"]')], [false, true, true, true, true, true],
  'each is renamed to Agent Tower\'s, comments and the other bindings kept as they are');
  eq(['agentTower.refreshWorkPlan', 'agentTower.showConversations', 'agentTower.showBrief'].every((c) => commands.has(c)), true,
    'the commands they now name are Agent Tower\'s');
  eq([G.keyEdits('[ { "key": "a", "command": "x" } ]').bindings, G.keyEdits('{ not json'), G.keyEdits('{}')], [0, null, null],
    'a file with none, one that does not parse and one that is not a list give nothing to change');

  /* The gather, with a user folder whose key bindings name Agent Plus and a profile's that do not. */
  const home = fs.realpathSync(tmp('keys-home'));
  const user = path.join(home, '.config', 'Code', 'User');
  const write = (f, text) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  write(path.join(user, 'keybindings.json'), KEYS);
  write(path.join(user, 'profiles', 'p1', 'keybindings.json'), '[ { "key": "ctrl+q", "command": "workbench.action.quit" } ]\n');
  const plainBefore = fs.statSync(path.join(user, 'profiles', 'p1', 'keybindings.json')).mtimeMs;
  write(path.join(home, '.agent-plus', 'engines', 'claude', 'x.json'), '{}');
  const first = await R.gatherHere({ userDir: user, extensionsDir: '', installed: [], local: true }, { home, env: {} });
  const backed = path.join(home, '.agent-tower-migration', first.stamp, 'files', ...user.split(path.sep).filter(Boolean), 'keybindings.json');
  eq([first.outcome, first.counts.keys, fs.readFileSync(path.join(user, 'keybindings.json'), 'utf8').includes('agentPlus.'), fs.readFileSync(backed, 'utf8') === KEYS,
    fs.statSync(path.join(user, 'profiles', 'p1', 'keybindings.json')).mtimeMs === plainBefore, !!S.read(home).keys],
  ['gathered', 4, false, true, true, true],
  'the gather renames them in the user folder, keeps the file as it was in its backup, leaves a file with none alone, and the record notes it');
  eq(X.wording({ list: [], counts: { files: 1, keys: 4 }, stamp: first.stamp, ssh: null, syncs: false, home }).message,
    'Agent Tower has copied over what the extensions it replaces kept on this machine: 1 file. It also changed 4 keyboard shortcuts in keybindings.json '
      + `from Agent Plus's commands to Agent Tower's. A backup of everything as it was is in ${path.join(home, '.agent-tower-migration', first.stamp)}.`,
    'the notice says how many it changed, before where the backup is');

  /* A machine whose record was done before the step existed. */
  const done = fs.realpathSync(tmp('keys-done'));
  const doneUser = path.join(done, '.config', 'Code', 'User');
  write(path.join(doneUser, 'keybindings.json'), KEYS);
  S.update((d) => { d.done = 'then'; }, done);
  const alone = await R.gatherHere({ userDir: doneUser, extensionsDir: '', installed: [], local: true }, { home: done, env: {} });
  eq([alone.outcome, alone.counts.keys, fs.readFileSync(path.join(doneUser, 'keybindings.json'), 'utf8').includes('agentPlus.'), !!S.read(done).keys,
    fs.existsSync(path.join(done, '.agent-tower-migration', alone.stamp, 'manifest.json'))], ['keys', 4, false, true, true],
  'once, on its own: the files backed up into a backup of their own, then renamed, and the record notes it');
  eq((await R.gatherHere({ userDir: doneUser, extensionsDir: '', installed: [], local: true }, { home: done, env: {} })).outcome, 'done', 'and not again');
  const none = fs.realpathSync(tmp('keys-done-none'));
  S.update((d) => { d.done = 'then'; }, none);
  eq([(await R.gatherHere({ userDir: path.join(none, 'User'), extensionsDir: '', installed: [], local: true }, { home: none, env: {} })).outcome, !!S.read(none).keys,
    fs.existsSync(path.join(none, '.agent-tower-migration'))], ['done', true, false], 'with none to rename, nothing is backed up and the record notes it was looked at');

  /* A remote window, on a machine where something came over. */
  const SELF = () => ({ id: 'xnervwang.agent-tower', packageJSON: { name: 'agent-tower', version: '1.0.0' } });
  const remote = fs.realpathSync(tmp('keys-remote'));
  S.update((d) => { d.done = 'then'; d.keys = 'then'; d.answer = { pick: 'uninstall', at: 'then', ids: [] }; d.gathers.push({ at: 'then', stamp: '', counts: { claude: 1 }, problems: 0 }); }, remote);
  const watch = (vscode, h) => X.create({ vscode, context: { globalStorageUri: vscode.Uri.file(path.join(h, 'User', 'globalStorage', 'xnervwang.agent-tower')) },
    memento: fake.memento(), olds: O.create({ vscode, memento: fake.memento() }), home: h, env: {}, run: async () => ({ outcome: 'done' }) });
  const localSaid = (control) => control.state.said.filter((s) => s.message === X.LOCAL_KEYS);
  const a = fake.create();
  a.vscode.env.remoteName = 'ssh-remote';
  a.control.state.extensions = [SELF()];
  await watch(a.vscode, remote).check();
  const b = fake.create();
  b.vscode.env.remoteName = 'ssh-remote';
  b.control.state.extensions = [SELF()];
  await watch(b.vscode, remote).check();
  const l = fake.create();
  l.control.state.extensions = [SELF()];
  const local = fs.realpathSync(tmp('keys-local'));
  S.update((d) => { d.done = 'then'; d.keys = 'then'; d.answer = { pick: 'uninstall', at: 'then', ids: [] }; d.gathers.push({ at: 'then', stamp: '', counts: { claude: 1 }, problems: 0 }); }, local);
  await watch(l.vscode, local).check();
  eq([localSaid(a.control).map((s) => [s.kind, s.buttons]), localSaid(b.control).length, localSaid(l.control).length], [[['info', [X.KEYS_OPEN]]], 0, 0],
    'a remote window tells the user once per remote machine how to rename Agent Plus\'s commands in the key bindings of the computer showing the window, with a button that opens keybindings.json; a local window does not');
};
