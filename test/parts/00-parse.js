// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Everything shipped parses, every source file carries the license header (after its #! line, for a script run on its
 * own), and the numbers package.json states under
 * "agentTower" are the ones the code uses.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const LICENSE = require('../lib/license-header');

function jsFiles(root) {
  const out = ['extension.js'];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = path.join(dir, e.name);
      if (e.isDirectory()) walk(rel); else if (e.name.endsWith('.js')) out.push(rel);
    }
  };
  walk('src');
  walk('test');
  walk('build');
  return out.sort();
}

module.exports = async ({ ok, bad, eq, tmp, root }) => {
  const files = jsFiles(root);
  const body = (text) => (text.startsWith('#!') ? text.slice(text.indexOf('\n') + 1) : text);
  const broken = [];
  for (const f of files) {
    try { new vm.Script(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f }); } catch (e) { broken.push(`${f}: ${e.message}`); }
  }
  if (broken.length) bad('parse: ' + broken.join('; ')); else ok(`${files.length} files parse`);
  /* A file that declares a function twice at its top level runs the later one wherever either is called, with no error:
     a check's helper replaced so by a later helper of the same name measures the wrong thing. Inside a strict block,
     the same file's names are each declared once or the parse says "has already been declared"; any other error that
     wrapping brings (a `with` statement, which strict code forbids) leaves that file out of this check. */
  const twice = [];
  for (const f of files) {
    try { new vm.Script(`'use strict';{\n${body(fs.readFileSync(path.join(root, f), 'utf8'))}\n}`, { filename: f }); }
    catch (e) { if (/has already been declared/.test(e.message)) twice.push(`${f}: ${e.message}`); }
  }
  eq(twice, [], 'no file declares a name twice at its top level, where the later function would replace the earlier one');
  /* The files of `list` under `dir` whose text, after a #! line, does not start with the license header of a year up to
     `latest` (test/lib/license-header.js): one year, or the year a file was made and a later one it was changed in. */
  const headerless = (dir, list, latest) => list.filter((f) => !LICENSE.read(body(fs.readFileSync(path.join(dir, f), 'utf8')), latest));
  eq(headerless(root, files, LICENSE.latestYear()), [], 'every source file carries the license header, after a #! line if it has one');
  {
    const dir = tmp('license-headers');
    const made = { a: '2026', b: '2027', c: '2026-2027', d: '2026 - 2027', e: '2025', f: '2028', g: '2026-2026', h: '2026-2028', i: '2027-2026' };
    for (const [name, y] of Object.entries(made)) fs.writeFileSync(path.join(dir, `${name}.js`), `${LICENSE.header(y)}\n'use strict';\n`);
    fs.writeFileSync(path.join(dir, 'j.js'), `#!/usr/bin/env node\n${LICENSE.header('2026-2027')}`);
    fs.writeFileSync(path.join(dir, 'k.js'), LICENSE.header('2027').replace('Xnerv Wang', 'Someone Else'));
    fs.writeFileSync(path.join(dir, 'l.js'), `\n${LICENSE.header('2027')}`);
    const all = Object.keys(made).map((n) => `${n}.js`).concat(['j.js', 'k.js', 'l.js']);
    eq([headerless(dir, all, 2027), headerless(dir, all, 2026)], [['d.js', 'e.js', 'f.js', 'g.js', 'h.js', 'i.js', 'k.js', 'l.js'], ['b.js', 'c.js', 'd.js', 'e.js', 'f.js', 'g.js', 'h.js', 'i.js', 'j.js', 'k.js', 'l.js']],
      'a header\'s years are one year from 2026 to this one, or two joined by a hyphen, the first before the second and the second no later than this year; the rest is as written');
    eq([LICENSE.years(2027, 2027), LICENSE.years(2026, 2027), LICENSE.latestYear(Date.UTC(2026, 11, 31, 10, 0)), LICENSE.latestYear(Date.UTC(2026, 11, 31, 9, 59))], ['2027', '2026-2027', 2027, 2026],
      'a file made this year gets this year, one made earlier the year it was made and this one; this year is the one the clock farthest east already shows');
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const sources = require(path.join(root, 'src', 'sources.js'));
  eq([pkg.agentTower.protocol, pkg.agentTower.accepts], [sources.PROTOCOL, sources.ACCEPTS], 'package.json states the protocol and accepted majors the code uses');
  if (sources.ACCEPTS.includes(sources.PROTOCOL)) ok('the host accepts its own protocol major'); else bad('ACCEPTS leaves out PROTOCOL');
  eq([pkg.extensionKind, pkg.activationEvents], [['workspace'], ['onStartupFinished']], 'it runs beside its sources and starts after startup');
  eq(pkg.capabilities && pkg.capabilities.untrustedWorkspaces && pkg.capabilities.untrustedWorkspaces.supported, 'limited', 'it runs, limited, in Restricted Mode');
  eq([pkg.icon, fs.existsSync(path.join(root, 'images', 'icon.png')), fs.existsSync(path.join(root, 'images', 'icon.svg'))], ['images/icon.png', true, true], 'the marketplace icon is images/icon.png, with its source beside it');
  const containers = [].concat(pkg.contributes.viewsContainers.activitybar, pkg.contributes.viewsContainers.panel);
  /* A view's icon is drawn for it when it is moved out of its container on its own (src/agent-files-view.js). */
  const viewIcons = Object.values(pkg.contributes.views).flat().filter((v) => v.icon).map((v) => [v.id, v.icon]);
  eq([containers.map((c) => c.icon), viewIcons, ['sidebar.svg', 'sessions.svg', 'supervisor.svg', 'agent-files.svg', 'scheduled-tasks.svg'].every((f) => fs.existsSync(path.join(root, 'images', f)))],
    [['images/sessions.svg', 'images/sidebar.svg', 'images/sidebar.svg', 'images/sidebar.svg', 'images/supervisor.svg', 'images/scheduled-tasks.svg'], [['agentTower.agentFiles', 'images/agent-files.svg']], true],
    'the containers use images/sidebar.svg, the session list\'s images/sessions.svg, the Supervisor panel\'s images/supervisor.svg and the Scheduled tasks tab\'s images/scheduled-tasks.svg, and the Agent Files view images/agent-files.svg, all in the repository, none of VS Code\'s own icons');
  /* VS Code puts an extension's activity bar containers in the order package.json lists them. The Agent Files view is
     in the Work plan's container, so it has no entry of its own. */
  eq(pkg.contributes.viewsContainers.activitybar.map((c) => c.id), ['agentTowerSessions', 'agentTower', 'agentTowerChat'],
    'the session list\'s container comes first in the activity bar, above the Work plan\'s, and the sidebar chat\'s comes last');
  /* When a container holds one view, the side bar's title is "<container>: <view>", unless the two names are the same
     and it shows the name once, as it does for the session list's container, which shows the session list alone; its
     other view, a tree that is never shown, carries the activity bar's count until the list's view is made. */
  const sessionViews = pkg.contributes.views.agentTowerSessions;
  eq([pkg.contributes.viewsContainers.activitybar[0].title, sessionViews.filter((v) => v.when !== 'false').map((v) => v.name), pkg.contributes.viewsContainers.panel[0].title,
    sessionViews.filter((v) => v.when === 'false').map((v) => [v.id, v.type || 'tree'])],
    ['Agent Tower - Conversations', ['Agent Tower - Conversations'], 'Conversations', [['agentTower.sessionsCount', 'tree']]],
    'the session list\'s container and the one view it shows are both titled Agent Tower - Conversations, beside a tree never shown; the panel\'s container Conversations');
  /* The Scheduled tasks view has a tab of its own in the bottom panel, after the Supervisor's, titled as the view is:
     the Conversations tab keeps its three views. A container's one view takes the container's title in the tab, and a
     container whose views are all hidden has no tab, so with the setting off there is no Scheduled tasks tab. */
  const nls = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
  const panels = pkg.contributes.viewsContainers.panel;
  const scheduled = pkg.contributes.configuration.properties['agentTower.chat.scheduledTasks'] || {};
  eq([panels.map((c) => c.id), panels.slice(-1).map((c) => c.title), pkg.contributes.views.agentTowerScheduledTasks.map((v) => [v.type, v.id, v.name, v.when]),
    pkg.contributes.views.agentTowerPanel.map((v) => v.id), Object.keys(pkg.contributes.views).filter((c) => pkg.contributes.views[c].some((v) => v.id === 'agentTower.scheduledTasks')),
    nls('package.nls.json')['agentTower.scheduledTasks.name'], nls('package.nls.zh-cn.json')['agentTower.scheduledTasks.name'], [scheduled.type, scheduled.default, scheduled.scope]],
  [['agentTowerPanel', 'agentTowerSupervisor', 'agentTowerScheduledTasks'], ['%agentTower.scheduledTasks.name%'],
    [['webview', 'agentTower.scheduledTasks', '%agentTower.scheduledTasks.name%', '!agentTower.alone && config.agentTower.chat.scheduledTasks']],
    ['agentTower.conversations', 'agentTower.answer', 'agentTower.resources'], ['agentTowerScheduledTasks'], 'Scheduled tasks', '定时任务', ['boolean', true, 'application']],
  'the bottom panel has a Scheduled tasks tab, or 定时任务, holding the Scheduled tasks view alone, shown while agentTower.chat.scheduledTasks is on, which it is by default');
  /* The package carries extension.js, src/, chat/ and images/, and .vscodeignore leaves shared/ and chat/test/ out: a
     module of the extension that required a file elsewhere would load in the tests and fail once installed. */
  const walkJs = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walkJs(path.join(d, e.name)) : /\.js$/.test(e.name) ? [path.join(d, e.name)] : []));
  const chatJs = walkJs(path.join(root, 'chat')).filter((f) => !path.relative(root, f).startsWith(path.join('chat', 'test')));
  const outside = [path.join(root, 'extension.js'), ...walkJs(path.join(root, 'src')), ...chatJs].flatMap((f) => [...fs.readFileSync(f, 'utf8').matchAll(/require\(\s*'(\.{1,2}\/[^']+)'\s*\)/g)]
    .map((m) => path.resolve(path.dirname(f), m[1])).filter((t) => !/^(src|chat|extension|package)/.test(path.relative(root, t)) || /^chat[\\/]test/.test(path.relative(root, t)))
    .map((t) => `${path.relative(root, f)} -> ${path.relative(root, t)}`));
  eq(outside, [], 'every module of the extension requires only what the package carries');
  /* Within src/ and chat/, .vscodeignore also leaves out single files only the checks read, such as the Codex engine's
     protocol lists: a module the package carries must not require one. */
  const pack = require(path.join(root, 'shared', 'build', 'pack-vsix.js'));
  const rules = pack.ignoreRules(root);
  const slash = (p) => p.split(path.sep).join('/');
  const shipped = [path.join(root, 'extension.js'), ...walkJs(path.join(root, 'src')), ...chatJs].filter((f) => !pack.ignored(rules, slash(path.relative(root, f))));
  const leftOut = shipped.flatMap((f) => [...fs.readFileSync(f, 'utf8').matchAll(/require\(\s*'(\.{1,2}\/[^']+)'\s*\)/g)]
    .map((m) => path.resolve(path.dirname(f), m[1])).map((t) => (fs.existsSync(t) ? t : `${t}.js`))
    .filter((t) => pack.ignored(rules, slash(path.relative(root, t))))
    .map((t) => `${path.relative(root, f)} -> ${path.relative(root, t)}`));
  eq(leftOut, [], 'no module the package carries requires a file .vscodeignore leaves out');
  eq(pack.ignored(rules, 'src/engines/codex/protocol-known.js'), true, 'the Codex engine\'s protocol lists stay out of the package');
  const ids = JSON.stringify(pkg.contributes).match(/"(?:command|id|view)":"[^"]+"/g) || [];
  /* VS Code's own runCommands, which a key binding in the terminal wraps around a command of ours, as the Claude Code
     panel's do, is no id of ours; what it runs is. Nor are the Claude Code panel's two languages, contributed under
     its own ids so that the two extensions installed together give one of each (chat/src/host/open-content.js). */
  const shared = new Set(['"id":"claude-wrapped-text"', '"id":"claude-changed-parts"']);
  const foreign = ids.filter((s) => !/"(agentTower[.A-Za-z]*)"/.test(s) && s !== '"command":"runCommands"' && !shared.has(s));
  eq(foreign, [], 'every container, view and command id is in the agentTower namespace');
  const wrapped = (pkg.contributes.keybindings || []).filter((k) => k.command === 'runCommands')
    .flatMap((k) => ((k.args && k.args.commands) || []).map((c) => (typeof c === 'string' ? c : c && c.command)));
  eq(wrapped.filter((c) => !/^agentTower\./.test(String(c))), [], 'a runCommands key binding runs only commands of ours');
  const settings = Object.keys(pkg.contributes.configuration.properties);
  eq(settings.filter((k) => !k.startsWith('agentTower.')), [], 'every setting is in the agentTower namespace');
  /* The settings-scope window step reads test/vscode/lib/settings-scope.js for where each setting can be set; a setting
     added to package.json without a line there, or with another scope, fails here as well as in that step. */
  const { SCOPES } = require(path.join(root, 'test', 'vscode', 'lib', 'settings-scope.js'));
  const props = pkg.contributes.configuration.properties;
  eq({ missing: settings.filter((k) => !SCOPES[k]), extra: Object.keys(SCOPES).filter((k) => !props[k]),
    other: settings.filter((k) => SCOPES[k] && SCOPES[k] !== (props[k].scope || 'window')) },
  { missing: [], extra: [], other: [] }, 'test/vscode/lib/settings-scope.js gives every setting of package.json the scope it declares, and names no other');
  const schemas = (pkg.contributes.jsonValidation || []).filter((v) => (v.fileMatch || []).includes('**/.claude/settings.json'));
  eq([schemas.length, schemas[0] && schemas[0].url, schemas[0] && schemas[0].fileMatch.includes('**/.claude/settings.local.json')],
    [1, './schemas/claude-code-settings.json', true], 'Claude Code\'s settings files are checked against the copy of SchemaStore\'s schema the package carries');
};
