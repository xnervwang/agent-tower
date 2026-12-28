// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The views in a window whose VS Code has not registered all of the views in package.json, as after Restart Extensions
 * brought in a version that declares views the earlier one did not (src/view-check.js).
 *
 * A view added after 2.0.0 whose making throws, Agent Files (2.11.0) or the Conversations container's count view
 * (2.1.1): the rest of the views are built and registered as usual, and one notice says to reload the window, whose
 * Reload Window reloads it. A view VS Code did not register while making it throws nothing, as VS Code does (it shows
 * "No view is registered with id" itself): its missing focus command is found and the same notice is shown, once in a
 * window, kept by the window's session id across a restart of its extension host, and again in another window. A window
 * with every view registered, or an editor that gives views no focus command, is told nothing.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

const NOTICE = 'still has the views and menus of the version before it';

module.exports = async ({ eq, tmp, root, wait }) => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const declared = Object.values(pkg.contributes.views).flat().map((v) => v.id);
  const timing = { listWaitMs: 40, slowMs: 300, refreshMs: 1e9, viewCheckMs: 0 };

  /* ── which views are missing ── */
  const { missingViews } = require(path.join(root, 'src', 'view-check.js'));
  const manifest = { contributes: { views: { a: [{ id: 'x.one' }, { id: 'x.two' }], b: [{ id: 'x.three' }] } } };
  eq(missingViews(manifest, ['x.one.focus', 'x.three.focus', 'other.focus']), ['x.two'], 'a view whose focus command is missing is one the window lacks');
  eq(missingViews(manifest, ['x.one.focus', 'x.two.focus', 'x.three.focus']), [], 'with every focus command there, none is missing');
  eq(missingViews(manifest, ['other.focus']), [], 'with no view of it having a focus command, the editor has no such commands and nothing is counted');

  /*
   * A window as VS Code makes it: `throwFor` the views whose createTreeView throws, `unregistered` those VS Code did not
   * register (their focus commands are missing, and createTreeView still returns a view), `session` the window's id.
   */
  const start = ({ throwFor = [], unregistered = [], session = 'session-one', memento, focus = true } = {}) => {
    const views = (host, o) => {
      const vscode = require('vscode');
      const make = vscode.window.createTreeView;
      vscode.window.createTreeView = (id, opts) => {
        if (throwFor.includes(id)) throw new Error(`No view is registered with id: ${id}`);
        return make(id, opts);
      };
      if (focus) vscode.commands.getCommands = async () => declared.filter((id) => !unregistered.includes(id)).map((id) => `${id}.focus`).concat(['workbench.action.reloadWindow']);
      vscode.env.sessionId = session;
      return require(path.join(root, 'src', 'views.js')).create(host, o);
    };
    const b = boot(root, tmp, { viewOptions: timing, views, memento });
    b.control.answer(NOTICE, 'Reload Window');
    return b;
  };
  const notices = (b) => b.control.state.said.filter((s) => String(s.message).includes(NOTICE));
  const reloaded = (b) => b.control.state.commands.filter((c) => c[0] === 'workbench.action.reloadWindow').length;
  const built = (b) => ({
    failedToBuild: b.control.state.log.some((l) => /the views could not be built/.test(l)),
    workPlan: !!b.control.state.views['agentTower.workPlan'], conversations: !!b.control.state.views['agentTower.conversations'],
    resources: !!b.control.state.views['agentTower.resources'], sessions: !!b.control.state.webviews['agentTower.sessions'],
    answer: !!b.control.state.webviews['agentTower.answer'], commands: !!b.control.state.handlers['agentTower.openConversation'],
  });
  const fine = { failedToBuild: false, workPlan: true, conversations: true, resources: true, sessions: true, answer: true, commands: true };

  /* ── a view whose making throws ── */
  for (const id of ['agentTower.agentFiles', 'agentTower.sessionsCount']) {
    const b = start({ throwFor: [id], unregistered: [id] });
    await wait(60);
    eq(built(b), fine, `${id} failing to be made leaves the other views built and registered`);
    eq(typeof b.api.registerSource, 'function', `with ${id} failing, activation still returns the interface`);
    eq(b.control.state.views[id], undefined, `${id} is not there`);
    eq(notices(b).map((n) => [n.kind, n.buttons]), [['info', ['Reload Window']]], `with ${id} failing, one notice says to reload the window`);
    eq(reloaded(b), 1, 'its Reload Window reloads the window');
    b.close();
  }
  {
    const b = start({ throwFor: ['agentTower.agentFiles'], unregistered: ['agentTower.agentFiles'] });
    await wait(60);
    eq(['agentTower.agentFiles.newSkill', 'agentTower.agentFiles.refresh'].map((c) => !!b.control.state.handlers[c]), [false, false],
      'with Agent Files failing to be made, its commands are not registered either');
    b.close();
  }

  /* ── a view VS Code did not register, which throws nothing ── */
  {
    const memento = require(path.join(root, 'test', 'fake-vscode.js')).memento();
    const one = start({ unregistered: ['agentTower.agentFiles'], memento });
    await wait(60);
    eq(built(one), fine, 'a view VS Code did not register leaves the others as they are');
    eq(notices(one).length, 1, 'a view VS Code did not register is found, and the window is told to reload');
    eq(one.control.state.log.some((l) => /views: this window has not registered agentTower\.agentFiles of /.test(l)), true, 'and the log names it');
    one.close();
    const again = start({ unregistered: ['agentTower.agentFiles'], memento });
    await wait(60);
    eq(notices(again).length, 0, 'the same window, its extension host restarted, is not told again');
    again.close();
    const other = start({ unregistered: ['agentTower.agentFiles'], memento, session: 'session-two' });
    await wait(60);
    eq(notices(other).length, 1, 'another window is told');
    other.close();
  }

  /* ── a window with every view ── */
  {
    const b = start();
    await wait(60);
    eq([built(b), notices(b).length], [fine, 0], 'a window with every view registered is told nothing');
    b.close();
  }
  {
    const b = start({ focus: false });
    await wait(60);
    eq(notices(b).length, 0, 'nor is a window of an editor that lists no focus command of a view');
    b.close();
  }
};
