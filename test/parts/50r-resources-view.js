// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Resources view (src/resources-view.js): it follows the conversation selected in the Conversations view, or with
 * none selected, the one in front; it names each item by its path's last
 * part with its kind and size, or `missing`, and says when nothing is registered. Remove Now asks first, naming the other
 * conversations that hold the item, removes it and takes it out of each registration; it is not offered for an item
 * another machine made. Unregister changes only this conversation's registration. In Restricted Mode neither does
 * anything. The manifest puts it third in the Conversations panel, named Resources, 资源 in Chinese, there only while
 * some conversation on this machine has registered something; a registration this extension takes away, as a deletion in
 * the session list does, is read at once rather than at the window's next tick.
 */
const fs = require('fs');
const path = require('path');

const A = '5e000000-0000-0000-0000-0000000000e1';
const B = '5e000000-0000-0000-0000-0000000000e2';

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const R = require(path.join(root, 'src', 'resources.js'));
  const V = require(path.join(root, 'src', 'resources-view.js'));
  const base = fs.realpathSync(tmp('res-view'));
  const home = path.join(base, 'home'), temp = path.join(base, 'temp');
  for (const d of [home, temp]) fs.mkdirSync(d, { recursive: true });
  const ME = 'this-machine';
  const reg = (sourceId, sessionId, list, at = home) => {
    const f = path.join(at, 'resources', sourceId, `${sessionId}.json`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify({ format: 1, resources: list.map(([p, kind, more]) => {
      const s = fs.lstatSync(p);
      return Object.assign({ path: p, kind, added: '2026-12-20T02:10:00+00:00', machine: ME, stat: { dev: s.dev, ino: s.ino } }, more || {});
    }) }));
    return f;
  };
  const big = path.join(temp, 'big');
  fs.mkdirSync(big);
  for (let i = 0; i < 40; i++) fs.writeFileSync(path.join(big, `f${i}`), 'x'.repeat(100));
  const note = path.join(temp, 'note.txt');
  fs.writeFileSync(note, 'n');
  const shared = path.join(temp, 'shared');
  fs.mkdirSync(shared);
  const far = path.join(temp, 'far');
  fs.mkdirSync(far);
  const gone = path.join(temp, 'gone');
  fs.mkdirSync(gone);
  const fa = reg('claude-code', A, [[big, 'dir', { note: 'test data' }], [note, 'file'], [shared, 'dir'], [far, 'dir', { machine: 'another-machine' }], [gone, 'dir']]);
  fs.rmdirSync(gone);
  const fb = reg('codex', B, [[shared, 'dir', { from: A }]]);

  const { vscode, control } = fake.create({ trusted: true });
  let trusted = true;
  /* ── in the panel only while something is registered ── */
  const emptyHome = path.join(base, 'empty-home');
  fs.mkdirSync(emptyHome);
  const bare = new V.ResourcesProvider(vscode, { resources: R.createResources({ home: () => emptyHome, hostname: () => ME, tmpdirs: () => [temp], uid: () => 'u' }), hostname: () => ME });
  bare.setFront('claude-code', A);
  await bare.refresh();
  eq(control.state.context[V.SHOWN], false, 'with nothing registered on this machine the view keeps out of the panel');
  const resources = R.createResources({ home: () => home, hostname: () => ME, tmpdirs: () => [temp], uid: () => 'u' });
  const titles = { [A]: '“Conv A”', [B]: '“Conv B”' };
  const v = V.createResourcesView({ vscode, resources, trusted: () => trusted, hostname: () => ME, titleOf: (s, id) => titles[id] || `“${id}”` });
  const view = control.state.views[V.VIEW_ID];
  eq([!!view, view.message], [true, V.NONE], 'the view is a tree, and with no conversation in front it says so');
  const p = v.provider;
  p.setFront('claude-code', A);
  await p.refresh();
  eq(control.state.context[V.SHOWN], true, 'once a conversation has registered something it is in the panel');
  const drawn = () => p.getChildren().map((it) => { const t = p.getTreeItem(it); return [t.label, t.description, t.contextValue]; });
  eq(drawn(), [['big', 'dir · 3.9 KB', V.MINE], ['note.txt', 'file · 1 B', V.MINE], ['shared', 'dir · 0 B', V.MINE], ['far', 'dir · 0 B', V.THEIRS], ['gone', 'missing', V.THEIRS]],
    'each item is named by its last part and described by its kind and size, or missing; one another machine made has no Remove Now');
  const tip = p.getTreeItem(p.getChildren()[2]).tooltip;
  eq([p.getTreeItem(p.getChildren()[0]).tooltip, tip], [`${big}\nRegistered 2026-12-20T02:10:00+00:00\ntest data`, `${shared}\nRegistered 2026-12-20T02:10:00+00:00\nAlso held by “Conv B”`],
    'the hover gives the whole path, when it was registered, its note, and who else holds it');
  const capped = new V.ResourcesProvider(vscode, { resources: { plan: resources.plan, sizeOf: (x) => resources.sizeOf(x, { maxEntries: 5 }) }, hostname: () => ME });
  capped.setFront('claude-code', A);
  await capped.refresh();
  eq(capped.getTreeItem(capped.getChildren()[0]).description.startsWith('dir · ≥ '), true, 'a size counted only up to the limit is written with ≥');

  /* ── following the conversation in front ── */
  p.setFront('codex', B);
  await p.refresh();
  eq(drawn().map((d) => d[0]), ['shared'], 'it follows the conversation in front');
  p.setFront('codex', '5e000000-0000-0000-0000-0000000000ef');
  await p.refresh();
  eq([p.getChildren().length, view.message], [0, V.EMPTY], 'one with nothing registered says No resources registered by the conversation in front.');

  /* ── following the row selected in the Conversations view ── */
  p.setFront('codex', B);
  await p.refresh();
  eq(p.setChosen('claude-code', A), true, 'selecting another conversation reads the view again');
  await p.refresh();
  eq([drawn().map((d) => d[0]), p.listed], [['big', 'note.txt', 'shared', 'far', 'gone'], { sourceId: 'claude-code', sessionId: A, selected: true }],
    'with a conversation selected in Conversations it lists that one\'s registration, not the one in front');
  eq([p.setFront('codex', '5e000000-0000-0000-0000-0000000000ef'), drawn().length], [false, 5], 'and another conversation coming to the front leaves it as it is');
  p.setChosen('codex', '5e000000-0000-0000-0000-0000000000ee');
  await p.refresh();
  eq([p.getChildren().length, view.message], [0, V.EMPTY_SELECTED], 'a selected one with nothing registered says so of the selected one');
  p.setFront('codex', B);
  p.setChosen('', '');
  await p.refresh();
  eq([drawn().map((d) => d[0]), p.listed.selected], [['shared'], false], 'with no conversation selected it lists the one in front again');
  p.setFront('', '');
  await p.refresh();
  eq(view.message, V.NONE, 'and with neither it says no conversation is selected or in front');

  /* ── Remove Now and Unregister, for the conversation the view lists: here the selected one, another in front ── */
  p.setFront('codex', '5e000000-0000-0000-0000-0000000000ef');
  p.setChosen('claude-code', A);
  await p.refresh();
  const item = (name) => p.getChildren().find((it) => path.basename(it.path) === name);
  const questions = [];
  const warning = vscode.window.showWarningMessage;
  vscode.window.showWarningMessage = (m, ...rest) => { questions.push([m, rest.find((x) => x && typeof x === 'object') || {}]); return warning(m, ...rest); };
  control.answer(`Remove ${shared} now?`, 'Remove');
  eq(await v.removeNow(item('shared')), 'removed', 'Remove Now removes an item once confirmed');
  const asked = (questions.find((q) => q[0] === `Remove ${shared} now?`) || [])[1] || {};
  eq([asked.modal, /“Conv B” also holds it, and will no longer\./.test(asked.detail || ''), fs.existsSync(shared), fs.existsSync(fb),
    JSON.parse(fs.readFileSync(fa, 'utf8')).resources.some((x) => x.path === shared)], [true, true, false, false, false],
  'its question is modal and names the other conversation that holds it, whose registration loses it too, as this one\'s does');
  control.answer(`Remove ${big} now?`, undefined);
  eq([await v.removeNow(item('big')), fs.existsSync(big)], ['cancelled', true], 'cancelled, nothing is removed');
  eq([await v.removeNow(item('far')), fs.existsSync(far)], ['elsewhere', true], 'one another machine made is not removed from here');
  eq([await v.unregister(item('note.txt')), fs.existsSync(note), JSON.parse(fs.readFileSync(fa, 'utf8')).resources.some((x) => x.path === note)], ['unregistered', true, false],
    'Unregister takes it out of this conversation\'s registration and leaves it on disk');
  eq([await v.removeNow(item('gone')), JSON.parse(fs.readFileSync(fa, 'utf8')).resources.some((x) => x.path === gone)], ['missing', false],
    'Remove Now on one no longer there only takes it out of the registration');
  /* A folder with a long path: the question keeps to what fits on the screen (src/long-dialog.js), Show Details opens it
     whole and asks again, and Remove there removes it. */
  {
    const { MORE } = require(path.join(root, 'src', 'long-dialog.js'));
    const { probe, longAsked } = require(path.join(root, 'test', 'lib', 'long-dialog-probe.js'));
    const C = '5e000000-0000-0000-0000-0000000000e3';
    const deepDir = path.join(temp, ...Array.from({ length: 30 }, (_, i) => `part-${i}-of-a-folder-with-a-long-name`));
    fs.mkdirSync(deepDir, { recursive: true });
    reg('claude-code', C, [[deepDir, 'dir']]);
    p.setChosen('claude-code', C);
    await p.refresh();
    const deepItem = () => p.getChildren().find((it) => it.path === deepDir);
    const pr = probe(vscode);
    pr.script(MORE);
    eq([await v.removeNow(deepItem()), fs.existsSync(deepDir), pr.calls.length], ['cancelled', true, 2], 'Remove Now of a folder with a long path: Show Details then Cancel removes nothing');
    pr.calls.length = 0;
    pr.script(MORE, 'Remove');
    eq([await v.removeNow(deepItem()), fs.existsSync(deepDir)], ['removed', false], 'Remove Now of a folder with a long path: Remove on the question asked again removes it');
    longAsked(eq, pr, { label: 'Remove Now of a folder with a long path', whole: [deepDir] });
    pr.restore();
    p.setChosen('claude-code', A);
    await p.refresh();
  }
  trusted = false;
  eq([await v.removeNow(item('big')), await v.unregister(item('big')), fs.existsSync(big)], ['restricted', 'restricted', true], 'in Restricted Mode neither does anything');
  v.dispose();

  /* ── a registration this extension takes away is read at once ── */
  const soleHome = path.join(base, 'sole-home');
  fs.mkdirSync(soleHome);
  const solo = path.join(temp, 'solo'), other = path.join(temp, 'other');
  for (const d of [solo, other]) fs.mkdirSync(d);
  reg('claude-code', A, [[solo, 'dir']], soleHome);
  reg('codex', B, [[other, 'dir']], soleHome);
  const soleRes = R.createResources({ home: () => soleHome, hostname: () => ME, tmpdirs: () => [temp], uid: () => 'u' });
  const sv = V.createResourcesView({ vscode, resources: soleRes, hostname: () => ME });
  sv.provider.setFront('codex', B);
  await sv.provider.refresh();
  const shownSoon = async (want) => {
    for (let i = 0; i < 100 && control.state.context[V.SHOWN] !== want; i++) await new Promise((r) => setTimeout(r, 10));
    return control.state.context[V.SHOWN];
  };
  /* As the session list's deletion of a closed conversation does (src/session-list.js cleanUp): not the one in front. */
  await soleRes.forget('claude-code', A);
  eq(await shownSoon(false), true, 'a deletion that leaves another conversation\'s registration keeps the view in the panel');
  await soleRes.unregister('codex', B, [other]);
  eq(await shownSoon(false), false, 'and once the last registration is taken away the view leaves the panel then, not at the window\'s next tick');
  reg('codex', B, [[other, 'dir']], soleHome);
  await sv.provider.refresh();
  await soleRes.forget('codex', B);
  eq([await shownSoon(false), sv.provider.getChildren().length, sv.view.message], [false, 0, V.EMPTY],
    'so does a deletion that removes the registration of the conversation in front, whose list then says it has nothing registered');
  sv.dispose();

  /* ── the manifest ── */
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const nls = JSON.parse(fs.readFileSync(path.join(root, 'package.nls.json'), 'utf8'));
  const zh = JSON.parse(fs.readFileSync(path.join(root, 'package.nls.zh-cn.json'), 'utf8'));
  const panel = pkg.contributes.views.agentTowerPanel.map((x) => x.id);
  const when = (pkg.contributes.views.agentTowerPanel.find((x) => x.id === V.VIEW_ID) || {}).when || '';
  eq(when.split(' && ').includes(V.SHOWN), true, 'and the manifest shows it only while its context key says so', when);
  const inline = pkg.contributes.menus['view/item/context'].filter((m) => /view == agentTower\.resources/.test(m.when)).map((m) => [m.command, m.group]);
  eq([panel, nls['agentTower.resources.name'], zh['agentTower.resources.name'], inline],
    [['agentTower.conversations', 'agentTower.answer', 'agentTower.resources'], 'Resources', '资源',
      [[V.REMOVE_NOW, 'inline@1'], [V.UNREGISTER, 'inline@2']]],
    'the manifest puts it third in the Conversations panel, Resources or 资源, with the two buttons on each item');
};
