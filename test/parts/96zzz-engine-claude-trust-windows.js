// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The keys the Claude Code engine reads and writes a folder's trust under (src/engines/claude/trust.js keysOf(),
 * startedKey()). On Windows Claude Code's program 2.1.353 reads the folder it was started in with the spelling it was
 * given, the case of the drive letter and of each name included, with its links and junctions resolved; VS Code gives a
 * folder with a lower-case drive letter, and the folder's real path has an upper-case one. So on Windows a folder is
 * recorded under its real path and under the path as given, each with an upper- and a lower-case drive letter, and any
 * one of them counts; elsewhere the real path alone is its key. The Windows folders live in a file system this check
 * makes up (windowsFs()); the keys in the first table are those the Windows program was seen to read for such folders.
 * On Windows itself the same is checked on the real file system with a junction. And the list of a conversation's
 * processes (sessions.js placeOf()) shortens a program's folder under the home folder on Windows with either case of
 * the drive letter.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const W = path.win32;

/*
 * A Windows file system: `dirs` and `files` ({ path: text }) by their own spelling, `links` ({ link: target }) the
 * junctions, `short` ({ 8.3 name: long name }). Names are found whatever their case, as on NTFS. native() gives the
 * real path, as fs.realpathSync.native does: links and 8.3 names resolved, each name as it is spelled on disk.
 * started() resolves links only and keeps the rest as given, as fs.realpathSync does.
 */
function windowsFs({ dirs = [], files = {}, links = {}, short = {} }) {
  const fold = (p) => p.toLowerCase();
  const own = new Map([...dirs, ...Object.keys(files)].map((p) => [fold(p), p]));
  const swap = (s, table) => {
    for (const [from, to] of Object.entries(table)) {
      const f = fold(from);
      if (fold(s) === f || fold(s).startsWith(`${f}\\`)) return to + s.slice(from.length);
    }
    return s;
  };
  const missing = (p) => Object.assign(new Error(`ENOENT: no such file or directory, '${p}'`), { code: 'ENOENT' });
  const started = (p) => {
    const s = swap(W.resolve(p), links);
    if (!own.has(fold(swap(s, short)))) throw missing(p);
    return s;
  };
  const native = (p) => own.get(fold(swap(started(p), short)));
  return {
    native,
    started,
    stat: (p) => { const r = native(p); return { isFile: () => Object.prototype.hasOwnProperty.call(files, r) }; },
    read: (p) => { const r = native(p); if (!Object.prototype.hasOwnProperty.call(files, r)) throw missing(p); return files[r]; },
  };
}

/* The made-up folders: a plain one, a junction to it, one with an 8.3 name, a repository with a folder in it and a
   junction to that folder, a linked work tree of another repository, and a home folder. */
const LAYOUT = {
  dirs: ['C:\\', 'C:\\w', 'C:\\w\\proj', 'C:\\w\\longfoldername', 'C:\\w\\repo', 'C:\\w\\repo\\.git', 'C:\\w\\repo\\sub',
    'C:\\w\\main', 'C:\\w\\main\\.git', 'C:\\w\\main\\.git\\worktrees', 'C:\\w\\main\\.git\\worktrees\\wt', 'C:\\w\\wt',
    'C:\\Users', 'C:\\Users\\u'],
  files: {
    'C:\\w\\wt\\.git': 'gitdir: C:/w/main/.git/worktrees/wt\n',
    'C:\\w\\main\\.git\\worktrees\\wt\\gitdir': 'C:/w/wt/.git\n',
    'C:\\w\\main\\.git\\worktrees\\wt\\commondir': '../..\n',
  },
  links: { 'C:\\w\\jx': 'C:\\w\\proj', 'C:\\w\\jr': 'C:\\w\\repo\\sub' },
  short: { 'C:\\w\\LONGFO~1': 'C:\\w\\longfoldername' },
};

module.exports = async ({ eq, note, tmp, root }) => {
  const T = require(path.join(root, 'src', 'engines', 'claude', 'trust.js'));
  const win = windowsFs(LAYOUT);
  const projectsOf = (file) => JSON.parse(fs.readFileSync(file, 'utf8')).projects;
  const config = (name, projects) => {
    const dir = tmp(`trust-win-${name}`);
    if (projects) fs.writeFileSync(path.join(dir, '.claude.json'), JSON.stringify({ numStartups: 3, projects }));
    return { env: { HOME: 'C:\\Users\\u', CLAUDE_CONFIG_DIR: dir }, file: path.join(dir, '.claude.json') };
  };
  const yes = { hasTrustDialogAccepted: true };
  const on = (o) => ({ ...o, platform: 'win32', fsx: win });

  /* ---------- the key the Windows program reads, for each way it is started ---------- */
  const started = [
    ['C:\\w\\proj', 'C:/w/proj'], ['c:\\w\\proj', 'c:/w/proj'], ['C:\\W\\PROJ', 'C:/W/PROJ'], ['C:/w/proj', 'C:/w/proj'],
    ['C:\\w\\proj\\', 'C:/w/proj'], ['c:\\w\\jx', 'C:/w/proj'], ['C:\\w\\LONGFO~1', 'C:/w/LONGFO~1'],
    ['C:\\w\\repo\\sub', 'C:/w/repo'], ['c:\\w\\repo\\sub', 'c:/w/repo'], ['c:\\w\\jr', 'C:/w/repo'],
    ['C:\\w\\wt', 'C:/w/main'], ['c:\\w\\wt', 'c:/w/main'], ['C:\\W\\WT', 'C:/W/WT'],
  ];
  eq(started.map(([cwd]) => [cwd, T.startedKey(cwd, win, W)]), started,
    'on Windows the program\'s key is its start folder with links and junctions resolved but otherwise spelled as given, drive letter included, cut back to its repository; a linked work tree\'s repository takes the start folder\'s drive letter, and a work tree spelled differently from git\'s record is its own key');
  const lower = windowsFs({ ...LAYOUT, files: { ...LAYOUT.files, 'C:\\w\\wt\\.git': 'gitdir: c:/w/main/.git/worktrees/wt\n' } });
  eq([T.startedKey('C:\\w\\wt', lower, W), T.startedKey('c:\\w\\wt', lower, W)], ['C:/w/main', 'c:/w/main'],
    'a linked work tree\'s repository takes the start folder\'s drive letter, whatever case its .git file uses');

  /* ---------- the keys a folder is read and written under ---------- */
  eq([T.keysOf('c:\\w\\proj', 'C:/w/proj', 'win32', win, W), T.keysOf('C:\\w\\LONGFO~1', 'C:/w/longfoldername', 'win32', win, W)],
    [['C:/w/proj', 'c:/w/proj'], ['C:/w/longfoldername', 'c:/w/longfoldername', 'C:/w/LONGFO~1', 'c:/w/LONGFO~1']],
    'on Windows the keys are the real path\'s and the program\'s for the folder as given, each with either case of the drive letter');
  eq([T.keysOf('/w/proj', '/w/proj', 'linux'), T.keysOf('/w/proj', '/w/proj', 'darwin')], [['/w/proj'], ['/w/proj']],
    'on Linux and macOS the real path\'s key is the only one');

  {
    const c = config('as-vscode');
    const t = T.trustFolder('c:\\w\\proj', on({ env: c.env }));
    eq([t.written, t.trusted, t.key, Object.keys(projectsOf(c.file))], [true, true, 'C:/w/proj', ['C:/w/proj', 'c:/w/proj']],
      'trusting c:\\w\\proj as VS Code gives it records both its real path and the given path, the keys VS Code\'s and the engine\'s programs read');
    eq(['C:\\w\\proj', 'c:\\w\\proj', 'c:\\w\\jx', 'C:\\w\\jx'].map((cwd) => !!projectsOf(c.file)[T.startedKey(cwd, win, W)]), [true, true, true, true],
      'a program started in the folder by either drive letter, or through a junction to it, finds its key recorded');
    eq([T.trustFolder('C:\\w\\proj', on({ env: c.env })).written, T.folderTrust('C:\\w\\jx', on({ env: c.env })).trusted], [false, true],
      'nothing is written for a folder already recorded under all its keys, and a junction to it is trusted');
  }
  {
    const c = config('old-record', { 'C:/w/proj': { ...yes, allowedTools: ['Read'] } });
    const t = T.folderTrust('c:\\w\\proj', on({ env: c.env }));
    eq([t.trusted, t.missing], [true, ['c:/w/proj']], 'a folder recorded under its real path alone, as older versions record it, is trusted, with the program\'s key reported missing');
    const w = T.trustFolder('c:\\w\\proj', on({ env: c.env }));
    const data = JSON.parse(fs.readFileSync(c.file, 'utf8'));
    eq([w.written, data.numStartups, data.projects['C:/w/proj'], data.projects['c:/w/proj']], [true, 3, { ...yes, allowedTools: ['Read'] }, yes],
      'trusting it again records the missing key and keeps the rest of the config');
  }
  {
    const c = config('panel-record', { 'c:/w/proj': yes });
    eq([T.folderTrust('C:\\w\\proj', on({ env: c.env })).trusted, T.folderTrust('C:\\w\\proj', on({ env: c.env })).missing], [true, ['C:/w/proj']],
      'a folder that Claude Code\'s panel recorded in VS Code\'s spelling is trusted from its real path too');
  }
  {
    const c = config('repo');
    const t = T.trustFolder('c:\\w\\repo\\sub', on({ env: c.env }));
    eq([t.root, Object.keys(projectsOf(c.file)), !!projectsOf(c.file)[T.startedKey('c:\\w\\jr', win, W)]], ['C:\\w\\repo', ['C:/w/repo', 'c:/w/repo'], true],
      'a folder of a repository is recorded under the repository\'s keys, which a junction to the folder reads too');
  }
  {
    const c = config('worktree');
    T.trustFolder('c:\\w\\wt', on({ env: c.env }));
    eq(Object.keys(projectsOf(c.file)), ['C:/w/main', 'c:/w/main'],
      'a linked work tree is recorded under its repository\'s keys');
    const d = config('worktree-spelled');
    T.trustFolder('C:\\W\\WT', on({ env: d.env }));
    eq(Object.keys(projectsOf(d.file)), ['C:/w/main', 'c:/w/main', 'C:/W/WT', 'c:/W/WT'],
      'a work tree started under a spelling that differs from git\'s is also recorded under that spelling, which is the key the program then reads');
  }
  {
    const c = config('home');
    const t = T.trustFolder('c:\\Users\\u', on({ env: c.env }));
    eq([t.home, t.written, t.reason, fs.existsSync(c.file)], [true, false, 'home', false], 'the home folder, by either drive letter, is not recorded');
  }

  /* ---------- before a program starts ---------- */
  {
    const c = config('start', { 'C:/w/proj': yes });
    const said = [];
    const g = T.create({ env: c.env, log: (l) => said.push(l), platform: 'win32', fsx: win });
    const conv = { id: 'conv-trust-1', cwd: 'c:\\w\\proj', channel: () => '' };
    const s = g.startOf(conv);
    eq([s.sources, Object.keys(projectsOf(c.file)), said.length, /recorded trusted as C:\/w\/proj, so it is recorded as c:\/w\/proj too/.test(said[0] || '')],
      [T.SOURCES.trusted, ['C:/w/proj', 'c:/w/proj'], 1, true],
      'a program started in a folder that is trusted under another key gets its own key recorded first');
    const text = fs.readFileSync(c.file, 'utf8');
    g.startOf(conv);
    eq([fs.readFileSync(c.file, 'utf8') === text, said.length], [true, 1], 'the next start writes nothing');
  }
  {
    const c = config('start-home');
    const g = T.create({ env: c.env, platform: 'win32', fsx: win });
    const t = await g.engine.trustFolder('c:\\Users\\u');
    const s = g.startOf({ id: 'conv-trust-2', cwd: 'c:\\Users\\u', channel: () => '' });
    eq([t.accepted, s.workspaceTrust], [true, { accepted: true, directory: 'c:\\Users\\u' }],
      'initialize names the home folder a page trusted, spelled the way the program spells its start folder');
  }

  /* ---------- the folder shown in a conversation's process list ---------- */
  {
    const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
    const shown = (cwd, home, platform) => S.placeOf({ pid: 4242, cwd, status: 'idle', entrypoint: 'cli' }, { home, platform, tty: () => '', terminal: () => ({}) })
      .detail.filter((d) => d.startsWith('in '));
    eq([shown('c:\\Users\\u\\proj', 'C:\\Users\\u', 'win32'), shown('C:\\Users\\u', 'C:\\Users\\u', 'win32'), shown('c:\\Users\\uv', 'C:\\Users\\u', 'win32'),
      shown('/home/U/proj', '/home/u', 'linux'), shown('/home/u/proj', '/home/u', 'linux')],
    [['in ~\\proj'], ['in ~'], ['in c:\\Users\\uv'], ['in /home/U/proj'], ['in ~/proj']],
    'a program\'s folder under the home folder is shown from ~, on Windows whatever the case of the drive letter, elsewhere only with the same case');
  }

  /* ---------- on the real file system of this machine (Linux, macOS or Windows) ---------- */
  if (process.platform !== 'win32') {
    const home = fs.realpathSync(tmp('trust-win-real-home'));
    const dir = fs.realpathSync(tmp('trust-win-real'));
    const cfg = tmp('trust-win-real-config');
    const env = { HOME: home, CLAUDE_CONFIG_DIR: cfg };
    /* When the check's folders are inside a repository, the folder's key is the repository's. */
    const want = T.repositoryRoot(dir) || dir;
    {
      const t = T.trustFolder(dir, { env });
      eq([t.key, t.keys, Object.keys(projectsOf(path.join(cfg, '.claude.json')))], [want, [want], [want]],
        `on ${process.platform} a folder is recorded under its real path alone`);
      const said = [];
      const g = T.create({ env, log: (l) => said.push(l) });
      const text = fs.readFileSync(path.join(cfg, '.claude.json'), 'utf8');
      g.startOf({ id: 'conv-trust-3', cwd: dir, channel: () => '' });
      eq([fs.readFileSync(path.join(cfg, '.claude.json'), 'utf8') === text, said], [true, []], 'and a program starting there writes nothing');
    }
  } else {
    const dir = fs.realpathSync.native(tmp('trust-win-real'));
    const link = path.join(path.dirname(dir), `${path.basename(dir)}-junction`);
    fs.symlinkSync(dir, link, 'junction');
    const asVsCode = dir[0].toLowerCase() + dir.slice(1);
    const cfg = tmp('trust-win-real-config');
    const env = { HOME: fs.realpathSync.native(os.homedir()), CLAUDE_CONFIG_DIR: cfg };
    if (T.repositoryRoot(dir)) note('the check\'s folders are in a repository, so the real file system\'s keys are not checked');
    else {
      eq([T.startedKey(asVsCode), T.startedKey(dir), T.startedKey(link)], [asVsCode.replace(/\\/g, '/'), dir.replace(/\\/g, '/'), dir.replace(/\\/g, '/')],
        'on Windows the program\'s key keeps the drive letter as given and resolves a junction');
      T.trustFolder(asVsCode, { env });
      eq(Object.keys(projectsOf(path.join(cfg, '.claude.json'))).sort(), [dir.replace(/\\/g, '/'), asVsCode.replace(/\\/g, '/')].sort(),
        'and a folder VS Code gives is recorded by its real path and as given');
    }
  }
};
