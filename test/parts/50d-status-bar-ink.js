// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether the status bar entry's attention colour reads on the bar of the theme in use (src/status-bar-ink.js): the
 * theme's own files, with their includes, as VS Code's default themes are written (Dark+ and Light+ give no bar colour
 * and keep VS Code's blue bar, Dark Modern and Light Modern a grey one and a blue bar while a program is debugged), the
 * workbench's colour customizations over them, and the theme's kind.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const ink = require(path.join(root, 'src', 'status-bar-ink.js'));
  const dir = tmp('themes');
  const write = (name, json) => fs.writeFileSync(path.join(dir, name), json);
  /* The files written as VS Code's own are, with a comment and a trailing comma. */
  write('dark_vs.json', '{\n  "$schema": "vscode://schemas/color-theme", // the base\n  "colors": { "editor.background": "#1E1E1E", },\n}');
  write('dark_plus.json', '{ "include": "./dark_vs.json", "colors": {} }');
  write('dark_modern.json', '{ "include": "./dark_plus.json", /* grey bar */ "colors": { "statusBar.background": "#181818", "statusBar.debuggingBackground": "#0078D4" } }');
  write('light_vs.json', '{ "colors": {} }');
  write('light_plus.json', '{ "include": "./light_vs.json" }');
  write('light_modern.json', '{ "include": "./light_plus.json", "colors": { "statusBar.background": "#F8F8F8", "statusBar.debuggingBackground": "#FD716C" } }');
  /* As VS Code's default themes are contributed: ids without the word Default, which workbench.colorTheme still names
     them by, and labels that are keys of the extension's localized strings. */
  const themes = [['Dark+', 'dark_plus.json', 'vs-dark'], ['Dark Modern', 'dark_modern.json', 'vs-dark'],
    ['Light+', 'light_plus.json', 'vs'], ['Light Modern', 'light_modern.json', 'vs'], ['Default High Contrast', 'hc_black.json', 'hc-black']]
    .map(([id, file, uiTheme]) => ({ id, label: `%${id.replace(/\W/g, '')}ThemeLabel%`, path: './' + file, uiTheme }));
  const reads = [];
  const readFile = (f) => { reads.push(path.basename(f)); return fs.readFileSync(f, 'utf8'); };
  /* A VS Code with these themes, `theme` in use, of `kind`, and the settings in `set`. */
  const code = ({ theme, kind, set = {}, debug = null, folders = [{}] }) => {
    const all = { 'workbench.colorTheme': theme, ...set };
    return {
      window: { activeColorTheme: { kind } },
      workspace: { workspaceFolders: folders, getConfiguration: (section) => ({ get: (k) => all[`${section}.${k}`] }) },
      extensions: { all: [{ extensionPath: dir, packageJSON: { contributes: { themes } } }] },
      debug: { activeDebugSession: debug },
    };
  };
  const as = (theme, kind, more = {}) => code({ theme, kind, ...more });

  eq([ink.parseLoose('{ "a": "x // y", /* c */ "b": [1, 2,], }'), ink.namesTheme('[Default Dark+]', ['Default Dark+']), ink.namesTheme('[*Modern*][Other]', ['Default Light Modern']),
    ink.namesTheme('[Default Dark+]', ['Default Dark Modern'])],
  [{ a: 'x // y', b: [1, 2] }, true, true, false],
  'theme files are read with their comments and trailing commas, a // in a string kept; a customization names a theme by its name, with * for any letters');

  eq([['Default Dark+', 2], ['Default Light+', 1], ['Default Dark Modern', 2], ['Default Light Modern', 1], ['Dark+', 2], ['Light Modern', 1]].map(([t, k]) => ink.reads(as(t, k), readFile)),
    [false, false, true, true, false, true],
    'the chart blue does not read on the blue bar of Dark+ and Light+, which give no bar colour of their own, and reads on the grey bar of Dark Modern and Light Modern; '
      + 'the theme found by the name workbench.colorTheme gives, with or without the word Default before it');

  eq([ink.reads(as('Default Dark Modern', 2, { debug: { configuration: {} } }), readFile), ink.reads(as('Default Light Modern', 1, { debug: { configuration: {} } }), readFile),
    ink.reads(as('Default Dark Modern', 2, { debug: { configuration: { noDebug: true } } }), readFile),
    ink.reads(as('Default Dark Modern', 2, { debug: { configuration: {} }, set: { 'debug.enableStatusBarColor': false } }), readFile)],
  [false, false, true, true],
  'while a program is debugged the bar takes its debugging colour, blue in Dark Modern and a light red in Light Modern, where the chart blue does not read; not for a run without debugging, nor with the bar\'s debugging colour turned off');

  eq([ink.reads(as('Default Dark+', 2, { set: { 'workbench.colorCustomizations': { 'agentTower.statusBar.attentionForeground': '#ffffff' } } }), readFile),
    ink.reads(as('Default Dark+', 2, { set: { 'workbench.colorCustomizations': { '[Default Dark+]': { 'statusBar.background': '#1e1e1e' } } } }), readFile),
    ink.reads(as('Default Dark Modern', 2, { set: { 'workbench.colorCustomizations': { 'statusBar.background': '#007acc' } } }), readFile),
    ink.reads(as('Default Dark Modern', 2, { set: { 'workbench.colorCustomizations': { '[Default Dark+]': { 'statusBar.background': '#007acc' } } } }), readFile)],
  [true, true, false, true],
  'a colour the user gives the entry is kept; the customizations change the bar\'s colour, for every theme or for this one by its name, and not for another theme');

  eq([ink.reads(as('Default High Contrast', 3), readFile), ink.reads(as('A theme of no extension', 2), readFile), ink.reads(as(undefined, 2), readFile),
    ink.reads({ window: {}, workspace: { getConfiguration: () => { throw new Error('no'); } } }, readFile)],
  [true, true, true, true],
  'in a high contrast theme, for a theme that is not found, with no theme named and when the settings cannot be read, the entry keeps the attention colour');

  reads.length = 0;
  let v = as('Default Dark+', 2);
  const once = ink.reader(v, readFile);
  const first = [once(), once(), once()];
  const readOnce = reads.length;
  v.workspace.getConfiguration = code({ theme: 'Default Dark Modern', kind: 2 }).workspace.getConfiguration;
  const after = once();
  eq([first, readOnce, after, reads.length > readOnce],
    [[false, false, false], 2, true, true],
    'a reader reads the theme\'s files once for as long as the theme stays, and again once it changes');
  v = null;
};
