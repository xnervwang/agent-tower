// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower: Settings opens VS Code's Settings editor on this extension's settings, the chat pages' among them, with
 * or without the views, and the Command Palette always lists it.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root }) => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const command = pkg.contributes.commands.find((c) => c.command === 'agentTower.openSettings');
  eq([command && command.title, pkg.contributes.menus.commandPalette.some((m) => m.command === 'agentTower.openSettings')], ['Agent Tower: Settings', false],
    'the command is named Agent Tower: Settings, and the Command Palette always lists it');
  for (const [views, what] of [[undefined, 'with the views'], [false, 'and without them']]) {
    const b = boot(root, tmp, { views });
    await b.control.state.handlers['agentTower.openSettings']();
    eq(b.control.state.commands.filter((c) => c[0] === 'workbench.action.openSettings'), [['workbench.action.openSettings', `@ext:${pkg.publisher}.${pkg.name}`]],
      `it opens the Settings editor filtered to @ext:${pkg.publisher}.${pkg.name}, ${what}`);
    b.close();
  }
};
