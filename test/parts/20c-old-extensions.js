// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The warning about the extensions Agent Tower replaces, installed beside it (src/old-extensions.js): which ones are
 * found, by their ids alone; a window giving it once for each set it finds; the uninstalls in order and what is said
 * after them; Don't Show Again for the versions it was picked for; a last release that keeps only its settings; and the
 * host starting it after the notice wait and again when the installed extensions change.
 */
const path = require('path');
const fake = require('../fake-vscode');
const { boot, CODEX } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const M = require(path.join(root, 'src', 'old-extensions.js'));
  const [CLAUDE, CODEXID, OPENCODE] = M.IDS;
  const CORE = M.IDS[M.IDS.length - 1];
  const TOWER = 'xnervwang.agent-tower';
  /* A full release contributes commands as well as settings; a last release (`last`) has only settings. */
  const ext = (id, name, deps, { version = '1.0.0', last = false } = {}) => ({ id, packageJSON: { displayName: name, version,
    contributes: last ? { configuration: { properties: {} } } : { commands: [{ command: `${id}.open`, title: 'Open' }] },
    ...(deps ? { extensionDependencies: deps } : {}) } });
  const self = () => ({ id: TOWER, packageJSON: { name: 'agent-tower', version: '1.0.0' } });
  const WARN = 'installed beside Agent Tower';
  const warned = (control) => control.state.said.filter((s) => s.message.includes(WARN));
  const uninstalls = (control) => control.state.commands.filter((c) => c[0] === 'workbench.extensions.uninstallExtension').map((c) => c[1]);
  const both = `Old Claude and Old Core are installed beside Agent Tower, which replaces them. While they are, a second conversation list sits `
    + 'beside Agent Tower\'s in the activity bar, and the conversations it opens go to the Claude Code and Codex panels rather than to Agent Tower. '
    + 'Uninstalling them deletes no conversation: the agents keep their conversations themselves.';

  /* ── which ones ── */
  eq(M.found([ext(CORE, 'Old Core'), ext('ms-python.python', 'Python'), ext(CLAUDE, 'Old Claude', [CORE]), ext(CODEXID, 'Old Codex', ['openai.chatgpt', TOWER]),
    ext(OPENCODE, '  ')]).map((x) => [x.id, x.name]),
  [[CLAUDE, 'Old Claude'], [CODEXID, 'Old Codex'], [OPENCODE, OPENCODE], [CORE, 'Old Core']],
  'it finds the extensions it replaces in uninstall order, the core last, naming each by display name or else id; it matches them by id alone, so one that depends on Agent Tower is found too');
  eq(M.found([ext(CLAUDE, 'Old Claude', [TOWER], { version: '9.0.0', last: true }), ext(CORE, 'Old Core')]).map((x) => [x.version, x.works, M.keyOf(x)]),
    [['9.0.0', false, `${CLAUDE}@9.0.0`], ['1.0.0', true, `${CORE}@1.0.0`]],
    'each is found with its version, whether it contributes more than its settings, and its key for Don\'t Show Again (id@version)');
  eq(M.found([{ id: CORE.toUpperCase(), packageJSON: { displayName: 'Old Core' } }, { id: 7 }, null]).map((x) => x.name), ['Old Core'],
    'ids are compared without case, and entries that are not extensions are passed over');
  eq([M.IDS.length, new Set(M.IDS).size, M.IDS.every((id) => /^xnervwang\./.test(id) && id !== TOWER)], [6, 6, true],
    'it knows six ids, its publisher\'s, none of them Agent Tower\'s own');

  /* ── said once for each set found in a window ── */
  {
    const { vscode, control } = fake.create();
    control.state.extensions = [self(), ext(CORE, 'Old Core'), ext(CLAUDE, 'Old Claude', [CORE])];
    const w = M.create({ vscode, memento: fake.memento() });
    eq(await w.check(), 'dismissed', 'with two of them installed, check() warns, and closing the warning dismisses it');
    const [s] = warned(control);
    eq([s.kind, s.message, s.buttons, !!s.stamp], ['warning', both, ['Uninstall Them', 'Don\'t Show Again'], true],
      'the warning names them, says that a second list sits beside Agent Tower\'s and opens conversations in the Claude Code and Codex panels, starts with the time, and has Uninstall Them and Don\'t Show Again');
    eq([await w.check(), warned(control).length], ['told', 1], 'the same set found again in this window is not said again');
    control.state.extensions = [self()];
    eq(await w.check(), 'none', 'with them gone there is nothing to say');
    control.state.extensions = [self(), ext(CORE, 'Old Core'), ext(CLAUDE, 'Old Claude', [CORE])];
    eq([await w.check(), warned(control).length], ['dismissed', 2], 'and installed again after that, they are said again');
    control.state.extensions.push(ext(CODEXID, 'Old Codex', [CORE]));
    await w.check();
    eq(warned(control).map((x) => x.message.split(' are installed')[0]), ['Old Claude and Old Core', 'Old Claude and Old Core', 'Old Claude, Old Codex and Old Core'],
      'one more of them installed makes another set, said with all of them');
    eq(uninstalls(control), [], 'nothing is uninstalled unless the button is clicked');
  }

  /* ── one alone ── */
  {
    const { vscode, control } = fake.create();
    control.state.extensions = [self(), ext(CORE, 'Old Core')];
    await M.create({ vscode, memento: fake.memento() }).check();
    const [s] = warned(control);
    eq([s.message.split(', a second')[0], s.buttons], ['Old Core is installed beside Agent Tower, which replaces it. While it is',
      ['Uninstall It', 'Don\'t Show Again']], 'one of them alone is named in the singular, with Uninstall It');
    eq(s.message.split('Agent Tower. ').pop(), 'Uninstalling it deletes no conversation: the agents keep their conversations themselves.',
      'and the warning ends by saying that uninstalling it loses no conversation');
  }

  /* ── Uninstall Them ── */
  {
    const { vscode, control } = fake.create();
    control.state.extensions = [self(), ext(CORE, 'Old Core'), ext(CLAUDE, 'Old Claude', [CORE])];
    control.answer(WARN, 'Uninstall Them');
    control.answer('Reload the window to finish', 'Reload Window');
    const w = M.create({ vscode, memento: fake.memento() });
    eq(await w.check(), { done: [CLAUDE, CORE], failed: [] }, 'Uninstall Them uninstalls both');
    eq(uninstalls(control), [CLAUDE, CORE], 'through VS Code\'s uninstall command, the extension that depends on the core first and the core last');
    const after = control.state.said.filter((x) => !x.message.includes(WARN));
    eq(after.map((x) => [x.kind, x.message, x.buttons, !!x.stamp]), [['info', 'Old Claude and Old Core are uninstalled. Reload the window to finish.', ['Reload Window'], true]],
      'then a notice says they are uninstalled and to reload the window, with Reload Window');
    eq(control.state.commands.slice(-1), [['workbench.action.reloadWindow']], 'and its button reloads the window');
    eq([await w.check(), warned(control).length], ['none', 1], 'until the reload they still run, and this window says nothing more about them');
  }

  /* ── an uninstall that fails ── */
  {
    const { vscode, control } = fake.create();
    control.state.extensions = [self(), ext(CORE, 'Old Core'), ext(CLAUDE, 'Old Claude', [CORE])];
    control.state.onCommand = (cmd, id) => {
      if (cmd === 'workbench.extensions.uninstallExtension' && id === CORE) throw new Error('Cannot uninstall \'Old Core\' extension. \'Other\' extension depends on this.');
      return undefined;
    };
    control.answer(WARN, 'Uninstall Them');
    control.answer('could not be uninstalled', 'Show in Extensions');
    eq(await M.create({ vscode, memento: fake.memento() }).check(), { done: [CLAUDE], failed: [CORE] }, 'when the core cannot be uninstalled, the other one still is');
    const after = control.state.said.filter((x) => !x.message.includes(WARN));
    eq(after.map((x) => [x.kind, x.message, x.buttons]), [['warning', 'Old Claude is uninstalled. Old Core could not be uninstalled: Cannot uninstall \'Old Core\' extension. '
      + '\'Other\' extension depends on this.', ['Reload Window', 'Show in Extensions']]],
    'a warning says which one is uninstalled, which one is not and VS Code\'s reason, with Reload Window and Show in Extensions');
    eq(control.state.commands.slice(-1), [['workbench.extensions.action.showExtensionsWithIds', [CORE]]], 'Show in Extensions lists the one left in the Extensions view');

    const none = fake.create();
    none.control.state.extensions = [self(), ext(CORE, 'Old Core')];
    none.control.state.onCommand = (cmd) => { if (cmd === 'workbench.extensions.uninstallExtension') throw new Error('Extension \'x\' is not installed.'); };
    none.control.answer(WARN, 'Uninstall It');
    await M.create({ vscode: none.vscode, memento: fake.memento() }).check();
    eq(none.control.state.said.slice(-1).map((x) => [x.message, x.buttons]), [['Old Core could not be uninstalled: Extension \'x\' is not installed.', ['Show in Extensions']]],
      'with none uninstalled there is no Reload Window');
  }

  /* ── a last release ── */
  {
    const { vscode, control } = fake.create();
    control.state.extensions = [self(), ext(CLAUDE, 'Old Claude', [TOWER], { last: true }), ext(CORE, 'Old Core', [TOWER], { last: true })];
    await M.create({ vscode, memento: fake.memento() }).check();
    eq(warned(control).map((x) => [x.message, x.buttons]), [['Old Claude and Old Core are installed beside Agent Tower, which replaces them. Uninstalling them deletes no conversation: the agents keep their conversations themselves.', ['Uninstall Them', 'Don\'t Show Again']]],
      'releases that keep only their settings are warned about, but not about a second conversation list, which they do not add');
    const mixed = fake.create();
    mixed.control.state.extensions = [self(), ext(CLAUDE, 'Old Claude', [TOWER], { last: true }), ext(CORE, 'Old Core')];
    await M.create({ vscode: mixed.vscode, memento: fake.memento() }).check();
    eq(warned(mixed.control).map((x) => x.message.split(' a second')[0]), ['Old Claude and Old Core are installed beside Agent Tower, which replaces them. While Old Core is,'],
      'with a full release among them, the second sentence is about that one alone');
  }

  /* ── Don't Show Again ── */
  {
    const memento = fake.memento();
    const first = fake.create();
    first.control.state.extensions = [self(), ext(CORE, 'Old Core'), ext(CLAUDE, 'Old Claude', [CORE])];
    first.control.answer(WARN, 'Don\'t Show Again');
    eq([await M.create({ vscode: first.vscode, memento }).check(), memento.get(M.KEPT_KEY)], ['kept', [`${CLAUDE}@1.0.0`, `${CORE}@1.0.0`]],
      'Don\'t Show Again keeps their ids with their versions in globalState');
    const updated = fake.create();
    updated.control.state.extensions = [self(), ext(CORE, 'Old Core'), ext(CLAUDE, 'Old Claude', [TOWER], { version: '2.0.0', last: true })];
    eq([await M.create({ vscode: updated.vscode, memento }).check(), warned(updated.control).length], ['dismissed', 1],
      'the warning shows again for one of them updated to a later release');
    const earlier = fake.memento();
    await earlier.update(M.KEPT_KEY, [CLAUDE, CORE]);
    const before = fake.create();
    before.control.state.extensions = [self(), ext(CORE, 'Old Core'), ext(CLAUDE, 'Old Claude', [CORE])];
    eq([await M.create({ vscode: before.vscode, memento: earlier }).check(), warned(before.control).length], ['dismissed', 1],
      'a choice an earlier build kept by id alone, with no version, does not count, so the warning shows again');
    const next = fake.create();
    next.control.state.extensions = [self(), ext(CORE, 'Old Core'), ext(CLAUDE, 'Old Claude', [CORE])];
    const w = M.create({ vscode: next.vscode, memento });
    eq([await w.check(), warned(next.control).length], ['kept', 0], 'and a later window with the same ones installed says nothing');
    next.control.state.extensions.push(ext(OPENCODE, 'Old OpenCode', [CORE]));
    eq([await w.check(), warned(next.control).map((x) => x.message.split(' are installed')[0])], ['dismissed', ['Old Claude, Old OpenCode and Old Core']],
      'one it was not told about makes it warn again, naming all of them');
    const later = fake.create();
    later.control.state.extensions = [self(), ext(CORE, 'Old Core')];
    eq([await M.create({ vscode: later.vscode, memento: fake.memento() }).check()], ['dismissed'], 'a profile where nobody chose Don\'t Show Again is warned');
  }

  /* ── started by the host ── */
  {
    const b = boot(root, tmp, { extensions: [CODEX(), ext(CORE, 'Old Core')] });
    const said = () => warned(b.control).map((x) => x.message.split(' is installed')[0].split(' are installed')[0]);
    for (let t = 0; t < 3000 && !said().length; t += 20) await wait(20);
    eq(said(), ['Old Core'], 'the host warns after the notice wait, leaving out the stand-in source that depends on Agent Tower');
    b.control.state.extensions.push(ext(CLAUDE, 'Old Claude', [CORE]));
    b.control.fireExtensions();
    b.control.fireExtensions();
    for (let t = 0; t < 3000 && said().length < 2; t += 20) await wait(20);
    await wait(100);
    eq(said(), ['Old Core', 'Old Claude and Old Core'], 'and once more, once, after the installed extensions change');
    b.close();

    const plain = boot(root, tmp, {});
    await wait(200);
    eq(warned(plain.control).length, 0, 'with only extensions that use Agent Tower installed, it says nothing');
    plain.close();
  }
};
