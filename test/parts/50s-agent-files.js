// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Agent Files view (src/agent-files-view.js) and the table it reads (src/agent-files.js), on a home folder and a
 * workspace made here, never the real ones.
 *
 * The table: every agent of the registry has places at the user level and in a workspace, each row a known kind and
 * shape under a comment that quotes its source. With a file made where each row points, scan() lists every row's
 * folder in its group with its agent among the readers; a folder several rows reach, the same path or through a
 * symbolic link, is one folder naming every agent that reads it, and a symbolic link says where it points. On an empty
 * home nothing is listed, and a folder of a row of single files is listed only for the files of it that are there. The
 * plugins of Claude Code (installed_plugins.json, and in place from a directory marketplace) and of Antigravity are
 * listed by plugin, their items marked as a plugin's.
 *
 * The front matter: the description in its YAML forms, the name rewritten in its quotes. New skill: a folder and a
 * SKILL.md with name and description; New Rule: an .md, in an Antigravity rules folder with an always-on trigger;
 * renaming a skill renames its folder and the name in its SKILL.md.
 *
 * The view: its groups, rows, descriptions and hovers; Open, with a notice for a plugin's item; New Skill and New Rule
 * from a folder's row and from the title bar's pick; Rename and Delete, which refuse a plugin's item; Delete asks first
 * and goes to the trash, or with none in the window (VS Code's file service refusing useTrash) to Agent Tower's, and
 * with neither deletes nothing; Reveal in Folder, not in a remote window; Copy Path; Refresh and the view being shown
 * read the folders again; Restricted Mode changes nothing. And the manifest: the view in the Agent Tower side bar
 * below the Work plan, collapsed at first, with the book icon (images/agent-files.svg) of its own, the commands and
 * their menus.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const F = require(path.join(root, 'src', 'agent-files.js'));
  const V = require(path.join(root, 'src', 'agent-files-view.js'));
  const registry = require(path.join(root, 'src', 'engines', 'registry.js'));
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const ENGINES = registry.ENGINES.map((d) => d.id);
  const base = fs.realpathSync(tmp('agent-files'));
  const put = (file, text = '') => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
  const fm = (name, description) => `---\nname: ${name}\ndescription: ${description}\n---\n\nBody.\n`;
  const ctxOf = (home, folders, env = {}) => ({ home, env, platform: process.platform, folders });

  /* ── the table ── */
  const rows = F.LOCATIONS;
  eq(rows.every((r) => ENGINES.includes(r.engine) && ['user', 'workspace'].includes(r.group) && ['skill', 'rule', 'agent', 'command', 'prompt'].includes(r.kind)
    && ['skills', 'files', 'file'].includes(r.shape) && typeof r.at === 'function' && (r.shape !== 'file' || (Array.isArray(r.names) && r.names.length))
    && (!r.creates || (r.creates === 'skill' && r.shape === 'skills') || (r.creates === 'rule' && r.shape === 'files' && r.ext === '.md'))), true,
  'every row of the table names an agent of the registry, the user level or a workspace, a kind and a shape it can be read in');
  eq(ENGINES.map((e) => [e, ['user', 'workspace'].every((g) => rows.some((r) => r.engine === e && r.group === g))]), ENGINES.map((e) => [e, true]),
    'each of the four agents has places in the home folder and in a workspace');
  eq(ENGINES.map((e) => [e, rows.some((r) => r.engine === e && r.kind === 'skill' && r.creates === 'skill')]), ENGINES.map((e) => [e, true]),
    'each agent has a skills folder a new skill can go in');
  const text = fs.readFileSync(path.join(root, 'src', 'agent-files.js'), 'utf8');
  const table = text.slice(text.indexOf('const LOCATIONS = Object.freeze(['), text.indexOf(']);', text.indexOf('const LOCATIONS = Object.freeze([')));
  const lines = table.split('\n');
  const unsourced = [];
  lines.forEach((l, i) => {
    if (!/^\s*\{ engine: /.test(l)) return;
    let j = i - 1;
    while (j >= 0 && /^\s*\{ engine: /.test(lines[j])) j--;
    const block = [];
    for (; j >= 0 && /^\s*\/\//.test(lines[j]); j--) block.unshift(lines[j]);
    if (!block.length || !block.join(' ').includes('"')) unsourced.push(l.trim().slice(0, 90));
  });
  const headers = ENGINES.map((e) => registry.labelOf(e)).map((label) => [label, new RegExp(`/\\* ── ${label}[^─]*\\(https://[^)]+\\) ── \\*/`).test(table)]);
  eq([unsourced, headers], [[], ENGINES.map((e) => [registry.labelOf(e), true])],
    'every row sits under a comment that quotes its source, under its agent\'s heading with the address of its documentation or source');

  /* ── an empty home lists nothing ── */
  const bare = path.join(base, 'bare-home');
  const bareWs = path.join(base, 'bare-ws');
  fs.mkdirSync(bare, { recursive: true });
  fs.mkdirSync(bareWs, { recursive: true });
  put(path.join(bare, '.gemini', 'settings.json'), '{}');
  put(path.join(bareWs, 'README.md'), '# r');
  const empty = F.scan(ctxOf(bare, [bareWs]));
  eq(empty.map((g) => [g.kind, (g.folders || []).length, (g.plugins || []).length]), [['user', 0, 0], ['workspace', 0, 0], ['plugins', 0, 0]],
    'on a home and a workspace with none of the files, nothing is listed: a folder of single files with other files in it neither');

  /* ── a file where each row points ── */
  const home = path.join(base, 'home');
  const ws = path.join(base, 'ws');
  fs.mkdirSync(ws, { recursive: true });
  const ctx = ctxOf(home, [ws]);
  const made = [];
  rows.forEach((r, i) => {
    const dir = r.at(ctx, ws);
    const tag = `${r.engine}-${r.kind}-${i}`;
    if (r.shape === 'skills') made.push([r, put(path.join(dir, tag, 'SKILL.md'), fm(tag, `What ${tag} does`))]);
    else if (r.shape === 'files') made.push([r, put(path.join(dir, `${tag}${r.ext}`), r.ext === '.md' ? fm(tag, `What ${tag} does`) : 'x')]);
    else made.push([r, path.join(dir, r.names[0])]), put(path.join(dir, r.names[0]), '# rules\n');
  });
  const groups = F.scan(ctx);
  const user = groups.find((g) => g.kind === 'user'), work = groups.find((g) => g.kind === 'workspace');
  const real = (p) => fs.realpathSync(p);
  const missing = [];
  for (const [r, file] of made) {
    const g = r.group === 'user' ? user : work;
    const f = g.folders.find((x) => real(x.path) === real(r.at(ctx, ws)));
    const it = f && f.items.find((x) => real(x.file) === real(file));
    if (!f || !it || !f.engines.includes(r.engine) || !it.engines.includes(r.engine)) missing.push(`${r.engine} ${r.group} ${r.kind} ${r.at(ctx, ws)}`);
  }
  eq(missing, [], 'with a file where each row points, every row\'s folder is listed in its group with the file, and its agent among the readers');
  /* The folders the table has several agents read, by path. */
  const byDir = new Map();
  for (const r of rows) { const k = `${r.group}|${r.at(ctx, ws)}`; byDir.set(k, [...new Set([...(byDir.get(k) || []), r.engine])]); }
  const sharedDirs = [...byDir].filter(([, e]) => e.length > 1);
  eq(sharedDirs.map(([k, e]) => {
    const [group, dir] = k.split('|');
    const f = (group === 'user' ? user : work).folders.find((x) => x.path === dir);
    return [dir, f ? f.engines : null];
  }), sharedDirs.map(([k, e]) => [k.split('|')[1], ENGINES.filter((x) => e.includes(x))]),
  'a folder more than one agent reads is one folder naming each of them, in the registry\'s order');
  eq(user.folders.concat(work.folders).every((f) => f.items.every((it) => it.description === `What ${path.basename(it.dir || it.file).replace(/\.md$/, '')} does` || it.description === '')), true,
    'each item carries the description of its front matter');

  /* ── symbolic links: two places reaching one folder ── */
  const linked = path.join(base, 'linked-home');
  const shelf = path.join(base, 'shelf', 'skills');
  put(path.join(shelf, 'shared-skill', 'SKILL.md'), fm('shared-skill', 'Kept once, read by two agents'));
  const claudeSkills = rows.find((r) => r.engine === 'claude' && r.group === 'user' && r.kind === 'skill');
  const otherSkills = rows.find((r) => r.engine === 'antigravity' && r.group === 'user' && r.creates === 'skill');
  const lc = ctxOf(linked, []);
  let linksMade = true;
  try {
    for (const r of [claudeSkills, otherSkills]) { fs.mkdirSync(path.dirname(r.at(lc)), { recursive: true }); fs.symlinkSync(shelf, r.at(lc), 'junction'); }
  } catch (e) { linksMade = false; }
  if (linksMade) {
    const lf = F.scan(lc).find((g) => g.kind === 'user').folders;
    const shelfFolder = lf.filter((f) => real(f.path) === real(shelf));
    const linkedPaths = [claudeSkills.at(lc), otherSkills.at(lc)];
    const readers = ENGINES.filter((e) => rows.some((r) => r.engine === e && r.group === 'user' && linkedPaths.includes(r.at(lc))));
    eq(shelfFolder.map((f) => [f.engines, f.paths.length, real(f.link), f.items.map((x) => x.name)]), [[readers, 2, real(shelf), ['shared-skill']]],
      'two agents\' skills folders that are links to one folder are listed once, naming every agent that reads either and where the link points');
  }

  /* ── front matter ── */
  eq([F.frontMatter(fm('a', 'Plain words')).description, F.frontMatter('---\nname: "q"\ndescription: "Quoted: with a colon"\n---\n').description,
    F.frontMatter('---\ndescription: >\n  Folded over\n  two lines\nname: b\n---\n').description, F.frontMatter("---\ndescription: 'It''s single'\n---\n").description,
    F.frontMatter('---\ndescription: A plain value\n  carried on\n---\n').description, F.frontMatter('# No front matter\n').description, F.frontMatter('\uFEFF---\r\nname: c\r\ndescription: CRLF\r\n---\r\n').name],
  ['Plain words', 'Quoted: with a colon', 'Folded over two lines', "It's single", 'A plain value carried on', '', 'c'],
  'the description is read in its YAML forms: plain, quoted, folded, carried on, and none without front matter');
  eq([F.withName(fm('old', 'd'), 'new'), F.withName('---\nname: "old"\r\ndescription: d\n---\n', 'new').split(/\r?\n/)[1], F.withName('---\ndescription: d\n---\n', 'new'),
    F.withName('---\r\nname: old\r\n---\r\nbody', 'new')],
  [fm('new', 'd'), 'name: "new"', '---\ndescription: d\n---\n', '---\r\nname: new\r\n---\r\nbody'],
  'the name is rewritten in the quotes it had and the line ends it had; a front matter without a name is left as it is');

  eq([F.frontMatter('---\n---\nbody').lines, F.frontMatter('----\nname: x\n---\n').lines, F.frontMatter('---\nname: x\n----\n').lines, F.frontMatter('---\nname: x\n--- \n').lines,
    F.frontMatter('---\nname: x\n---\r\nbody').name, F.frontMatter('---\nname: x\n...\n').name, F.frontMatter('---\nname: x\n---').name, F.frontMatter('---\r\n\r\nname: y\r\n---\r\n').lines,
    F.frontMatter('---\nnames: no\nname: yes\n---\n').name],
  [{ from: 1, count: 0 }, null, null, null, 'x', 'x', 'x', { from: 1, count: 2 }, 'yes'],
  'the front matter ends at the first line that is --- or ... alone, and is none without one');
  eq([F.withName('\uFEFF---\nname: a\n...\nname: body\n', 'b'), F.withName('---\n\nname: a\n---\n', 'b'), F.withName('# none\nname: a\n', 'b')],
    ['\uFEFF---\nname: b\n...\nname: body\n', '---\n\nname: b\n---\n', '# none\nname: a\n'], 'and the name is rewritten inside it only');

  /* ── reading only what it needs ── */
  /* Counts what src/agent-files.js opens, reads and resolves while `fn` runs, through the fs module it shares with
     this part. */
  const watched = (fn) => {
    const seen = { opened: [], bytes: new Map(), real: new Map() };
    const { openSync, readSync, closeSync } = fs;
    const native = fs.realpathSync.native;
    const fds = new Map();
    fs.openSync = (p, ...rest) => { const fd = openSync(p, ...rest); seen.opened.push(String(p)); fds.set(fd, String(p)); return fd; };
    fs.readSync = (fd, ...rest) => { const n = readSync(fd, ...rest); const p = fds.get(fd); if (p) seen.bytes.set(p, (seen.bytes.get(p) || 0) + n); return n; };
    fs.closeSync = (fd) => { fds.delete(fd); return closeSync(fd); };
    fs.realpathSync.native = (p, ...rest) => { seen.real.set(String(p), (seen.real.get(String(p)) || 0) + 1); return native(p, ...rest); };
    try { seen.result = fn(); } finally { Object.assign(fs, { openSync, readSync, closeSync }); fs.realpathSync.native = native; }
    return seen;
  };
  const lean = path.join(base, 'lean');
  const plain = put(path.join(lean, 'plain.md'), '# A long rule\n' + 'with no front matter at all\n'.repeat(2600));
  const far = put(path.join(lean, 'far.md'), '---\nname: far\ndescription: Ends past the first read\nnotes: |\n' + '  a line of notes\n'.repeat(700) + '---\nBody.\n');
  const farToml = put(path.join(lean, 'far.toml'), `name = "far"\n${'# a comment line of the agent file\n'.repeat(400)}description = "Far down"\n`);
  const r1 = watched(() => [F.description(plain), F.description(far), F.description(farToml)]);
  eq([fs.statSync(plain).size > 64 * 1024 - 1024, r1.result, r1.bytes.get(plain) <= 8 * 1024, r1.bytes.get(far) > 8 * 1024], [true, ['', 'Ends past the first read', 'Far down'], true, true],
    'a long file with no front matter is read only at its start, and one whose front matter ends past the first 8 KB is read on to its end', [r1.bytes.get(plain), r1.bytes.get(far)]);
  const ch = path.join(base, 'cache-home');
  const cached = put(path.join(ch, '.claude', 'skills', 'kept', 'SKILL.md'), fm('kept', 'First words'));
  const descOf = (groups) => groups[0].folders.flatMap((f) => f.items).find((it) => it.file === cached).description;
  const s1 = watched(() => F.scan(ctxOf(ch, [])));
  const s2 = watched(() => F.scan(ctxOf(ch, [])));
  put(cached, fm('kept', 'Second, longer words'));
  const s3 = watched(() => F.scan(ctxOf(ch, [])));
  const when = fs.statSync(cached).mtime;
  put(cached, fm('kept', 'Latest, longer words'));
  fs.utimesSync(cached, when, new Date(when.getTime() + 5000));
  const s4 = watched(() => F.scan(ctxOf(ch, [])));
  eq([[s1, s2, s3, s4].map((s) => s.opened.filter((p) => p === cached).length), [s1, s2, s3, s4].map((s) => descOf(s.result))],
    [[1, 0, 1, 1], ['First words', 'First words', 'Second, longer words', 'Latest, longer words']],
    'a file not changed since the last scan is not opened again for its description; one whose size or time changed is');
  eq([...s1.real].filter(([, n]) => n > 1), [], 'one scan resolves each path once, though several agents read the folder it is in');

  /* ── making and renaming ── */
  const shop = path.join(base, 'shop', 'skills');
  const sk = F.newSkill(shop, 'tidy-up', 'Tidies up: the notes and the logs');
  eq([fs.existsSync(sk), F.frontMatter(fs.readFileSync(sk, 'utf8')).name, F.frontMatter(fs.readFileSync(sk, 'utf8')).description],
    [true, 'tidy-up', 'Tidies up: the notes and the logs'], 'New Skill makes a folder with a SKILL.md that has its name and description, read back as written');
  const refused = (fn) => { try { fn(); return ''; } catch (e) { return e.message; } };
  eq([refused(() => F.newSkill(shop, 'tidy-up', 'again')) !== '', refused(() => F.newSkill(shop, 'Bad Name', 'x')) !== '', refused(() => F.newSkill(shop, 'ok-name', '  ')) !== ''],
    [true, true, true], 'one already there, a name not in lowercase letters, digits and hyphens, or no description is refused');
  const moved = F.renameSkill(path.dirname(sk), 'tidy-all');
  eq([fs.existsSync(path.dirname(sk)), F.frontMatter(fs.readFileSync(path.join(moved, 'SKILL.md'), 'utf8')).name], [false, 'tidy-all'],
    'renaming a skill renames its folder and the name in its SKILL.md');
  const ruleDir = path.join(base, 'shop', 'rules');
  const rule = F.newRule(ruleDir, 'style');
  const agyRules = rows.find((r) => r.engine === 'antigravity' && r.creates === 'rule');
  const agyRule = F.newRule(path.join(base, 'shop', 'agy-rules'), 'house.md', agyRules.ruleText);
  eq([path.basename(rule), fs.readFileSync(rule, 'utf8'), /^---\ntrigger: always_on\n---/.test(fs.readFileSync(agyRule, 'utf8')), F.targets(ctx, 'rule').some((t) => /trigger/.test(t.ruleText))],
    ['style.md', '', true, true], 'New Rule makes an empty .md, and in an Antigravity rules folder one with an always-on trigger, which those rules need');
  eq(path.basename(F.renameFile(rule, 'house-style')), 'house-style.md', 'renaming a file keeps its extension when the new name has none');
  const ts = F.targets(ctx, 'skill');
  eq([ts.length > 0, ts.every((t) => t.engines.length && typeof t.there === 'boolean'), new Set(ts.map((t) => t.dir)).size === ts.length], [true, true, true],
    'the folders a new skill can go in are each listed once, with the agents that read them and whether they are there');

  /* ── plugins ── */
  const ph = path.join(base, 'plugin-home');
  const cache = path.join(ph, '.claude', 'plugins', 'cache', 'mk', 'tools', '1.0.0');
  put(path.join(cache, 'skills', 'deploy', 'SKILL.md'), fm('deploy', 'Deploys the service'));
  put(path.join(cache, 'commands', 'db', 'migrate.md'), fm('migrate', 'Runs the migrations'));
  put(path.join(cache, 'agents', 'reviewer.md'), fm('reviewer', 'Reviews a change'));
  const market = path.join(base, 'local-market');
  put(path.join(market, '.claude-plugin', 'marketplace.json'), JSON.stringify({ name: 'here', plugins: [{ name: 'inplace', source: './plugins/inplace' }] }));
  put(path.join(market, 'plugins', 'inplace', 'skills', 'local', 'SKILL.md'), fm('local', 'Read where it lies'));
  put(path.join(ph, '.claude', 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: {
    'tools@mk': [{ scope: 'user', installPath: cache, version: '1.0.0' }], 'inplace@here': [{ scope: 'user', installPath: path.join(base, 'stale-copy'), version: '0.1.0' }] } }));
  put(path.join(ph, '.claude', 'plugins', 'known_marketplaces.json'), JSON.stringify({ here: { source: { source: 'directory', path: market }, installLocation: market } }));
  const agyPlugin = path.join(ph, '.gemini', 'config', 'plugins', 'helper');
  put(path.join(agyPlugin, 'plugin.json'), JSON.stringify({ name: 'helper' }));
  put(path.join(agyPlugin, 'skills', 'assist', 'SKILL.md'), fm('assist', 'Assists'));
  put(path.join(agyPlugin, 'rules', 'AGENTS.md'), '# always on\n');
  put(path.join(ph, '.gemini', 'config', 'plugins', 'not-a-plugin', 'skills', 'x', 'SKILL.md'), fm('x', 'No manifest'));
  const pg = F.scan(ctxOf(ph, [])).find((g) => g.kind === 'plugins').plugins;
  eq(pg.map((p) => [p.engine, p.name, p.folders.map((f) => [f.readers[0].kind, f.items.map((x) => x.name)])]), [
    ['claude', 'inplace', [['skill', ['local']]]],
    ['claude', 'tools', [['skill', ['deploy']], ['command', [path.join('db', 'migrate.md')]], ['agent', ['reviewer.md']]]],
    ['antigravity', 'helper', [['skill', ['assist']], ['rule', ['AGENTS.md']]]],
  ], 'the plugins are listed by plugin: Claude Code\'s from installed_plugins.json and in place from a directory marketplace, Antigravity\'s with a plugin.json');
  eq(pg.every((p) => p.folders.every((f) => f.items.every((x) => x.plugin === p.name))), true, 'and each of their items is marked as that plugin\'s');

  /* ── the view ── */
  const { vscode, control } = fake.create({ trusted: true });
  const inputs = [], picks = [], deletes = [];
  let deleting = 'trash';
  vscode.window.showInputBox = async (o) => { const v = inputs.shift(); const bad = v !== undefined && o.validateInput ? o.validateInput(v) : undefined; return bad ? `refused: ${bad}` : v; };
  vscode.window.showQuickPick = async (items) => { const f = picks.shift(); return f ? items.find(f) : undefined; };
  const trashed = path.join(base, 'system-trash');
  vscode.workspace.fs = { delete: async (uri, o) => {
    deletes.push([uri.path, o]);
    if (deleting === 'none') throw new Error(`Unable to delete file '${uri.path}' via trash because provider does not support it.`);
    fs.mkdirSync(trashed, { recursive: true });
    fs.renameSync(uri.path, path.join(trashed, `${deletes.length}-${path.basename(uri.path)}`));
  } };
  const own = path.join(base, 'own-trash');
  const shownEvent = new vscode.EventEmitter();
  const make = vscode.window.createTreeView;
  vscode.window.createTreeView = (id, o) => Object.assign(make(id, o), { visible: false, onDidChangeVisibility: shownEvent.event });
  let trusted = true;
  let trashDirFor = () => own;
  const vh = path.join(base, 'view-home');
  const vw = path.join(base, 'view-ws');
  fs.mkdirSync(vw, { recursive: true });
  const userSkills = path.join(vh, '.claude', 'skills');
  put(path.join(userSkills, 'summarize', 'SKILL.md'), fm('summarize', 'Summarizes the changes'));
  put(path.join(vw, 'CLAUDE.md'), '# project\n');
  put(path.join(vh, '.claude', 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { 'tools@mk': [{ installPath: cache }] } }));
  fs.mkdirSync(path.dirname(cache), { recursive: true });
  fs.cpSync(cache, path.join(vh, 'tools-copy'), { recursive: true });
  put(path.join(vh, '.claude', 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { 'tools@mk': [{ installPath: path.join(vh, 'tools-copy') }] } }));
  const v = V.createAgentFilesView({ vscode, trusted: () => trusted, home: vh, env: {}, folders: () => [vw], trashDirFor: (p) => trashDirFor(p), trashDays: 7 });
  const p = v.provider;
  eq([p.reads, !!control.state.views[V.VIEW_ID]], [0, true], 'the view reads nothing while it is not shown');
  shownEvent.fire({ visible: true });
  eq([p.reads, p.redraws], [0, 0], 'shown the first time, it waits for VS Code to ask for its rows rather than redraw under it');
  const top = p.getChildren();
  eq([p.reads, p.redraws, top.length > 0], [1, 0, true], 'and reads the folders in place as VS Code asks, with no redraw');
  shownEvent.fire({ visible: false });
  shownEvent.fire({ visible: true });
  eq([p.reads, p.redraws], [2, 0], 'shown again with nothing changed, it reads the folders again and does not redraw them');
  put(path.join(vh, '.claude', 'commands', 'ship.md'), fm('ship', 'Ships it'));
  shownEvent.fire({ visible: true });
  eq([p.reads, p.redraws, !!p.getChildren().find((el) => el.g.kind === 'user') && p.getChildren(p.getChildren()[0]).some((el) => el.f.path === path.join(vh, '.claude', 'commands'))],
    [3, 1, true], 'and with a file added since, it redraws them with it');
  eq(top.map((el) => [p.getTreeItem(el).label, p.getTreeItem(el).contextValue]), [['User', V.CONTEXT.group], ['Workspace', V.CONTEXT.group], ['Plugins', V.CONTEXT.group]],
    'three groups: User, the workspace and Plugins');
  const kids = (el) => p.getChildren(el);
  const find = (pred) => { const walk = (els) => { for (const el of els) { if (pred(el)) return el; const k = el.type === 'item' ? null : walk(kids(el)); if (k) return k; } return null; }; return walk(p.getChildren()); };
  const skillsRow = find((el) => el.type === 'folder' && el.f.path === userSkills);
  const sItem = p.getTreeItem(skillsRow);
  eq([sItem.label, sItem.description, sItem.contextValue], [`~${path.sep}${path.join('.claude', 'skills')}`, p.getTreeItem(skillsRow).description, V.CONTEXT.skillsFolder],
    'a folder is named by its path from ~ and offers New Skill when it is a skills folder');
  eq(sItem.description.split(', ').includes('Claude Code'), true, 'and is described by the agents that read it', sItem.description);
  const summarize = find((el) => el.type === 'item' && el.it.name === 'summarize');
  const sumItem = p.getTreeItem(summarize);
  eq([sumItem.contextValue, sumItem.tooltip.split('\n')[0], sumItem.tooltip.includes(path.join(userSkills, 'summarize', 'SKILL.md')), sumItem.command.command],
    [V.CONTEXT.skill, 'Summarizes the changes', true, V.COMMANDS.open], 'a skill\'s hover gives its description and its SKILL.md, and a click opens it');
  const pluginRow = find((el) => el.type === 'item' && el.it.plugin);
  eq(p.getTreeItem(pluginRow).contextValue, V.CONTEXT.pluginItem, 'a plugin\'s item has its own context value, which offers neither Rename nor Delete');
  const said = () => control.state.said.map((x) => x.message);
  eq(await v.run.open(summarize), 'opened', 'Open opens a skill');
  eq([await v.run.open(pluginRow), said().some((m) => m === V.PLUGIN_NOTE(pluginRow.it.name, pluginRow.it.plugin))], ['plugin', true],
    'and opening a plugin\'s item says the plugin installed it and an update overwrites it');
  eq(/a plugin update overwrites it\.$/.test(V.PLUGIN_NOTE('x', 'y')), true, 'in English, as the other notices are');

  /* New Skill from a folder's row and from the title bar. */
  inputs.push('note-taker', 'Takes notes: short ones');
  eq(await v.run.newSkill(skillsRow), 'made', 'New Skill on a skills folder\'s row makes the skill there');
  const nt = path.join(userSkills, 'note-taker', 'SKILL.md');
  eq([F.frontMatter(fs.readFileSync(nt, 'utf8')).description, control.state.shown.some((e) => e.document.path === nt), !!find((el) => el.type === 'item' && el.it.name === 'note-taker')],
    ['Takes notes: short ones', true, true], 'with the description given, opens its SKILL.md and lists it at once');
  const wsSkills = path.join(vw, '.claude', 'skills');
  picks.push((x) => x.target.dir === wsSkills);
  inputs.push('build-it', 'Builds the app');
  eq([await v.run.newSkill(), fs.existsSync(path.join(wsSkills, 'build-it', 'SKILL.md'))], ['made', true],
    'New Skill from the title bar picks a skills folder, here the workspace\'s not there yet, and makes it with the skill');
  inputs.push('Bad Name');
  eq([await v.run.newSkill(skillsRow), fs.existsSync(path.join(userSkills, 'Bad Name'))], ['cancelled', false], 'a name the input refuses makes nothing');
  const userRules = path.join(vh, '.gemini', 'config', 'rules');
  picks.push((x) => x.target.dir === userRules);
  inputs.push('always');
  eq([await v.run.newRule(), /trigger: always_on/.test(fs.readFileSync(path.join(userRules, 'always.md'), 'utf8'))], ['made', true],
    'New Rule from the title bar makes the rule in the folder picked, with what that folder\'s agent needs in it');

  /* Rename. */
  const note = find((el) => el.type === 'item' && el.it.name === 'note-taker');
  inputs.push('note-keeper');
  eq([await v.run.rename(note), fs.existsSync(path.join(userSkills, 'note-keeper')), F.frontMatter(fs.readFileSync(path.join(userSkills, 'note-keeper', 'SKILL.md'), 'utf8')).name],
    ['renamed', true, 'note-keeper'], 'Rename on a skill renames its folder and the name in its SKILL.md');
  inputs.push('other');
  eq([await v.run.rename(pluginRow), fs.existsSync(pluginRow.it.file), await v.run.remove(pluginRow), fs.existsSync(pluginRow.it.file)], ['plugin', true, 'plugin', true],
    'Rename and Delete refuse a plugin\'s item and leave it');

  /* Delete. */
  const keeper = () => find((el) => el.type === 'item' && el.it.name === 'note-keeper');
  const questions = [];
  const warning = vscode.window.showWarningMessage;
  vscode.window.showWarningMessage = (m, ...rest) => { questions.push([m, rest.find((x) => x && typeof x === 'object') || {}, rest.filter((x) => typeof x === 'string')]); return warning(m, ...rest); };
  control.answer('Delete the skill note-keeper?', undefined);
  eq([await v.run.remove(keeper()), fs.existsSync(path.join(userSkills, 'note-keeper')), deletes.length], ['cancelled', true, 0], 'Delete asks first; cancelled, nothing goes');
  const q = questions.find((x) => x[0] === 'Delete the skill note-keeper?') || [];
  eq([!!(q[1] || {}).modal, (q[2] || []).includes('Move to Trash'), /goes to the trash\.$/.test((q[1] || {}).detail || '')], [true, true, true],
    'its question is modal, says it goes to the trash, and its button is Move to Trash');
  control.state.answers = [];
  control.answer('Delete the skill note-keeper?', 'Move to Trash');
  eq([await v.run.remove(keeper()), fs.existsSync(path.join(userSkills, 'note-keeper')), deletes.map((d) => [d[0], d[1].useTrash, d[1].recursive])],
    ['trashed', false, [[path.join(userSkills, 'note-keeper'), true, true]]], 'confirmed, it goes through VS Code\'s file system with useTrash, never deleted outright');
  eq(!!find((el) => el.type === 'item' && el.it.name === 'note-keeper'), false, 'and is off the list at once');
  deleting = 'none';
  control.answer('Delete the skill summarize?', 'Move to Trash');
  eq([await v.run.remove(find((el) => el.type === 'item' && el.it.name === 'summarize')), fs.existsSync(path.join(userSkills, 'summarize')),
    fs.readdirSync(own).some((slot) => fs.existsSync(path.join(own, slot, 'summarize', 'SKILL.md'))), said().some((m) => /Agent Tower's trash/.test(m) && /emptied after 7 days/.test(m))],
  ['ownTrash', false, true, true], 'in a window with no trash (a remote one), it goes to Agent Tower\'s trash on its file system, and the notice says where and for how long');
  trashDirFor = () => null;
  v.dispose();
  /* A skill in a folder with a long path: the question keeps to what fits on the screen (src/long-dialog.js), Show
     Details opens it whole and asks again, and Move to Trash there trashes it. */
  {
    const { MORE } = require(path.join(root, 'src', 'long-dialog.js'));
    const { probe, longAsked } = require(path.join(root, 'test', 'lib', 'long-dialog-probe.js'));
    const deepWs = path.join(base, ...Array.from({ length: 30 }, (_, i) => `part-${i}-of-a-folder-with-a-long-name`));
    const deepSkill = path.join(deepWs, '.claude', 'skills', 'deep-one');
    fs.mkdirSync(deepSkill, { recursive: true });
    fs.writeFileSync(path.join(deepSkill, 'SKILL.md'), '---\nname: deep-one\ndescription: Lives deep\n---\nBody\n');
    deleting = 'trash';
    const v3 = V.createAgentFilesView({ vscode, trusted: () => true, home: vh, env: {}, folders: () => [deepWs], trashDirFor: () => own });
    v3.provider.refresh();
    const deepItem = () => v3.provider.getChildren().flatMap((g) => v3.provider.getChildren(g)).flatMap((f) => v3.provider.getChildren(f)).find((el) => el.type === 'item' && el.it.name === 'deep-one');
    const pr = probe(vscode);
    pr.script(MORE);
    eq([await v3.run.remove(deepItem()), fs.existsSync(deepSkill), pr.calls.length], ['cancelled', true, 2], 'Delete of a skill with a long path: Show Details then Cancel trashes nothing');
    pr.calls.length = 0;
    pr.script(MORE, 'Move to Trash');
    eq([await v3.run.remove(deepItem()), fs.existsSync(deepSkill)], ['trashed', false], 'Delete of a skill with a long path: Move to Trash on the question asked again trashes it');
    longAsked(eq, pr, { label: 'Delete of a skill with a long path', whole: [deepSkill] });
    pr.restore();
    v3.dispose();
    deleting = 'none';
  }
  const v2 = V.createAgentFilesView({ vscode, trusted: () => trusted, home: vh, env: {}, folders: () => [vw], trashDirFor: null });
  v2.provider.refresh();
  const buildIt = () => v2.provider.getChildren().flatMap((g) => v2.provider.getChildren(g)).flatMap((f) => v2.provider.getChildren(f)).find((el) => el.type === 'item' && el.it.name === 'build-it');
  control.answer('Delete the skill build-it?', 'Move to Trash');
  eq([await v2.run.remove(buildIt()), fs.existsSync(path.join(wsSkills, 'build-it', 'SKILL.md')), said().some((m) => /so it was not deleted/.test(m))], ['kept', true, true],
    'with neither trash it deletes nothing and says so');

  /* Reveal, Copy Path, Refresh, Restricted Mode. */
  const claudeMd = buildIt() && v2.provider.getChildren().flatMap((g) => v2.provider.getChildren(g)).flatMap((f) => v2.provider.getChildren(f)).find((el) => el.type === 'item' && el.it.name === 'CLAUDE.md');
  control.state.commands.length = 0;
  eq([await v2.run.reveal(claudeMd), control.state.commands.some((c) => c[0] === 'revealFileInOS' && c[1].path === path.join(vw, 'CLAUDE.md'))], ['revealed', true],
    'Reveal in Folder opens the system\'s file manager at the file');
  vscode.env.remoteName = 'ssh-remote';
  control.state.commands.length = 0;
  eq([await v2.run.reveal(claudeMd), control.state.commands.some((c) => c[0] === 'revealFileInOS')], ['remote', false], 'and in a remote window, which has none for the remote machine, does not try');
  vscode.env.remoteName = undefined;
  eq([await v2.run.copyPath(claudeMd), control.state.clipboard], ['copied', path.join(vw, 'CLAUDE.md')], 'Copy Path puts the path on the clipboard');
  const before = v2.provider.reads;
  put(path.join(vw, 'AGENTS.md'), '# agents\n');
  await vscode.commands.executeCommand(V.COMMANDS.refresh);
  eq([v2.provider.reads, !!v2.provider.getChildren().flatMap((g) => v2.provider.getChildren(g)).flatMap((f) => v2.provider.getChildren(f)).find((el) => el.type === 'item' && el.it.name === 'AGENTS.md')],
    [before + 1, true], 'Refresh reads the folders again and lists what came since');
  trusted = false;
  inputs.push('x-skill', 'x');
  eq([await v2.run.newSkill(), await v2.run.newRule(), await v2.run.rename(claudeMd), await v2.run.remove(claudeMd), fs.existsSync(path.join(vw, 'CLAUDE.md'))],
    ['restricted', 'restricted', 'restricted', 'restricted', true], 'in Restricted Mode New Skill, New Rule, Rename and Delete change nothing');
  v2.dispose();

  /* ── the manifest ── */
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const c = pkg.contributes;
  /* VS Code titles a container that shows two views with the container's name and each view's section with its
     name; the view's icon and contextualTitle are what a container made for it alone shows, when it is moved out on
     its own. */
  const holders = Object.keys(c.views).filter((k) => c.views[k].some((x) => x.id === V.VIEW_ID));
  const viewEntry = (c.views.agentTower || []).find((x) => x.id === V.VIEW_ID) || {};
  eq([holders, (c.views.agentTower || []).map((x) => x.id), [viewEntry.name, viewEntry.contextualTitle, viewEntry.icon, viewEntry.visibility, viewEntry.when],
    [...c.viewsContainers.activitybar, ...c.viewsContainers.panel].some((x) => x.icon === 'images/agent-files.svg')],
  [['agentTower'], ['agentTower.workPlan', V.VIEW_ID], ['Agent Files', 'Agent Files', 'images/agent-files.svg', 'collapsed', '!agentTower.alone'], false],
  'the view is in the Agent Tower side bar below the Work plan, named Agent Files and collapsed at first, with no container of its own; its book icon, images/agent-files.svg, is the view\'s, for where it is moved on its own');
  const declared = new Set(c.commands.map((x) => x.command));
  eq(Object.values(V.COMMANDS).filter((id) => !declared.has(id)), [], 'every command of the view is declared');
  const title = c.menus['view/title'].filter((m) => m.when === `view == ${V.VIEW_ID}`).map((m) => [m.command, m.group]);
  eq(title, [[V.COMMANDS.newSkill, 'navigation@0'], [V.COMMANDS.newRule, 'navigation@1'], [V.COMMANDS.refresh, 'navigation@2']], 'its title bar has New Skill, New Rule and Refresh');
  const offers = (command, value) => c.menus['view/item/context'].some((m) => m.command === command && m.when.includes(`view == ${V.VIEW_ID}`)
    && new RegExp(/viewItem =~ \/(.*)\/( |$)/.exec(m.when) ? /viewItem =~ \/(.*)\/( |$)/.exec(m.when)[1] : `^${(/viewItem == (\S+)/.exec(m.when) || [])[1]}$`).test(value));
  const C = V.CONTEXT;
  eq([C.skill, C.file, C.pluginItem].map((x) => [offers(V.COMMANDS.rename, x), offers(V.COMMANDS.remove, x), offers(V.COMMANDS.reveal, x), offers(V.COMMANDS.copyPath, x)]),
    [[true, true, true, true], [true, true, true, true], [false, false, true, true]], 'a skill and a file offer Rename, Delete, Reveal in Folder and Copy Path; a plugin\'s item only the last two');
  eq([offers(V.COMMANDS.newSkill, C.skillsFolder), offers(V.COMMANDS.newRule, C.rulesFolder), offers(V.COMMANDS.newSkill, C.folder)], [true, true, false],
    'a skills folder offers New Skill and a rules folder New Rule');
  eq(c.menus['view/item/context'].filter((m) => m.command === V.COMMANDS.reveal).every((m) => m.when.includes('(!remoteName || remoteName == wsl)')), true,
    'Reveal in Folder is not offered in a remote window but WSL');
};
