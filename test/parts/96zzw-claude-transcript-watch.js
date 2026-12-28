// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The watches of a Claude Code projects folder (src/engines/claude/transcript-watch.js). With Node's fs.watch: on Linux,
 * where a watch does not reach below its folder, one for the projects folder and one for each project folder in it,
 * one more for a project folder made later and none kept for one removed; one that cannot be set up for want of room
 * (ENOSPC) stops them all and says so to the caller, which reads the folder in full instead; on macOS and Windows one
 * recursive watch. In a window of VS Code, its file watcher on the transcripts one folder down. Which file systems send
 * no change events (networkFs). Against stand-ins for fs.watch and VS Code, with made-up names.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const T = require(path.join(root, 'src', 'engines', 'claude', 'transcript-watch.js'));
  const ROOT = path.join(path.sep, 'c', 'projects');
  const at = (...p) => path.join(ROOT, ...p);
  let present = new Set(['-a', '-b']);
  const made = [];
  let failOn = null;
  const fsx = {
    watch(dir, opts, fn) {
      if (failOn && failOn(dir)) throw Object.assign(new Error('no room for another watch'), { code: 'ENOSPC' });
      const w = { dir, opts, fn, closed: false, handlers: {}, on(ev, f) { this.handlers[ev] = f; return this; }, close() { this.closed = true; } };
      made.push(w);
      return w;
    },
    readdirSync: () => [...present].map((name) => ({ name, isDirectory: () => true, isSymbolicLink: () => false })),
    statSync: (p) => { if (present.has(path.basename(p))) return { isDirectory: () => true }; throw Object.assign(new Error('gone'), { code: 'ENOENT' }); },
  };
  const events = [], errors = [];
  const handlers = { onEvent: (kind, file) => events.push([kind, file]), onError: (e) => errors.push(e) };

  const lin = T.nodeWatch(ROOT, handlers, { fsx, platform: 'linux' });
  eq(made.map((w) => w.dir), [ROOT, at('-a'), at('-b')], 'on Linux the projects folder and each project folder in it get a watch of their own');
  eq(made.some((w) => w.opts && w.opts.recursive), false, 'none of them recursive');
  made[1].fn('change', 'x.jsonl');
  eq(events.pop(), ['change', at('-a', 'x.jsonl')], 'a change in a project folder is told with the transcript\'s path');
  present = new Set(['-a', '-b', '-c']);
  made[0].fn('rename', '-c');
  eq([made.length, made[3].dir, events.pop()], [4, at('-c'), ['rename', at('-c')]], 'a project folder made later gets a watch, and is told');
  present = new Set(['-b', '-c']);
  made[0].fn('rename', '-a');
  eq([made[1].closed, events.pop()], [true, ['rename', at('-a')]], 'the watch of a project folder removed is closed, and the removal told');
  failOn = (d) => d === at('-d');
  present = new Set(['-b', '-c', '-d']);
  made[0].fn('rename', '-d');
  eq([errors.map((e) => [e.code, e.fatal]), made.every((w) => w.closed)], [[['ENOSPC', true]], true], 'a watch that cannot be set up for want of room stops them all and is told as the end of the watch');
  lin.dispose();

  made.length = 0; failOn = null; present = new Set(['-a']);
  const first = T.nodeWatch(ROOT, handlers, { fsx: Object.assign({}, fsx, { watch: () => { throw Object.assign(new Error('no room'), { code: 'ENOSPC' }); } }), platform: 'linux' });
  eq([errors.length, errors[1] && errors[1].code], [2, 'ENOSPC'], 'so is a projects folder that cannot be watched at all');
  first.dispose();

  for (const platform of ['darwin', 'win32']) {
    made.length = 0;
    const w = T.nodeWatch(ROOT, handlers, { fsx, platform });
    eq([made.length, made[0].dir, !!made[0].opts.recursive], [1, ROOT, true], `on ${platform} one recursive watch of the projects folder`);
    made[0].fn('rename', path.join('-a', 'y.jsonl'));
    eq(events.pop(), ['rename', at('-a', 'y.jsonl')], `on ${platform} what it hears is told with the full path`);
    w.dispose();
    eq(made[0].closed, true, `on ${platform} disposing closes it`);
  }

  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const { vscode, control } = fake.create();
  const v = T.vscodeWatch(vscode, ROOT, handlers);
  const ws = control.state.watchers;
  eq(ws.map((w) => [w.pattern.base.fsPath, w.pattern.pattern]), [[ROOT, '**/*.jsonl']], 'in a window, VS Code watches the transcripts below the projects folder');
  ws[0].fire('create', vscode.Uri.file(at('-a', 'z.jsonl')));
  ws[0].fire('change', vscode.Uri.file(at('-a', 'z.jsonl')));
  ws[0].fire('change', vscode.Uri.file(at('-a', 'z', 'subagents', 's.jsonl')));
  ws[0].fire('delete', vscode.Uri.file(at('-a', 'z.jsonl')));
  eq(events.splice(0), [['create', at('-a', 'z.jsonl')], ['change', at('-a', 'z.jsonl')], ['delete', at('-a', 'z.jsonl')]], 'a transcript one folder down is told as made, changed or deleted; a sub-agent\'s below it is not');
  v.dispose();
  eq(ws[0].disposed, true, 'disposing disposes the watcher');

  eq([T.networkFs(() => ({ type: 0x6969 }), ROOT, 'linux'), T.networkFs(() => ({ type: 0xff534d42 }), ROOT, 'linux'), T.networkFs(() => ({ type: 0xef53 }), ROOT, 'linux'),
    T.networkFs(() => ({ type: 0x6969 }), ROOT, 'darwin'), T.networkFs(() => { throw new Error('no statfs'); }, ROOT, 'linux')], ['nfs', 'cifs', '', '', ''],
  'NFS and CIFS are told by the type of their file system on Linux; ext4 is not, nor anything elsewhere or where it cannot be read');
};
