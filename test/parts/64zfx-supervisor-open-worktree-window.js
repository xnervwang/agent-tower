// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's --open --worktree <name> [--base <ref>] carried out by the window that shows the supervisor
 * (src/supervisors/window.js open, src/supervisors/open-worktree.js), in a real git repository, with stand-ins for VS
 * Code, the core and the conversation's source:
 *   - the source's create gets the worktree as the folder to start in, and no `first`, which a source keeps for a start
 *     once its agent is installed (createArgs);
 *   - the window's first folder may be any working tree of the repository; one of another repository is refused, with
 *     nothing made;
 *   - the worktree is registered as the new conversation's before its first message goes, and the answer names it;
 *   - a start the source does not make takes the worktree and its branch back; a check that fails makes nothing;
 *   - without --worktree, the folder is still the window's first folder.
 */
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SUP = '64fc0000-0000-4000-8000-0000000000a1';
const M = '64fc0000-0000-4000-8000-0000000000b2';

module.exports = async ({ eq, tmp, root, wait, note }) => {
  const git = (dir, ...args) => cp.execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  try { git(root, '--version'); } catch (_) { note('git is not on the PATH here'); return; }
  const win = require(path.join(root, 'src', 'supervisors', 'window.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const { createResources } = require(path.join(root, 'src', 'resources.js'));
  const brand = require(path.join(root, 'chat', 'src', 'brand.js'));

  /* createArgs: the worktree is the folder, and no `first`. */
  const asker = { sourceId: 'claude-code', sessionId: SUP };
  eq([win.createArgs('none', asker, 'Go.', { model: 'opus' }, '/r/.claude/worktrees/x'), win.createArgs('none', asker, 'Go.', {}, '')],
    [{ where: 'tab', unshown: true, model: 'opus', folder: '/r/.claude/worktrees/x' }, { where: 'tab', unshown: true, first: { text: 'Go.', supervisor: asker } }],
    "a supervisor's conversation in a worktree is created with the worktree as its folder and no first message to keep; one without keeps it as before");

  const real = (p) => fs.realpathSync(p);
  const repo = real(tmp('win-wt-repo'));
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, '-c', 'user.name=t', '-c', 'user.email=t@e', 'commit', '-q', '--allow-empty', '-m', 'one');
  const head = git(repo, 'rev-parse', 'HEAD');
  const beside = path.join(real(tmp('win-wt-beside')), 'tree');
  git(repo, 'worktree', 'add', '-q', '-b', 'beside', beside, head);
  const elsewhere = real(tmp('win-wt-elsewhere'));
  git(elsewhere, 'init', '-q', '-b', 'main');
  const branch = (n) => { try { return git(repo, 'rev-parse', '--verify', '-q', `refs/heads/${n}`); } catch (_) { return ''; } };
  const wt = (n) => path.join(repo, '.claude', 'worktrees', n);

  const home = tmp('win-wt-home');
  const dir = path.join(home, 'supervisors');
  const chatHome = tmp('win-wt-chat-home');
  const resources = createResources({ home: () => chatHome });
  const created = [], delivered = [], registeredAtDeliver = [];
  let failCreate = false;
  const source = {
    protocol: 1, id: 'claude-code', label: 'Claude Code', extensionId: `${brand.publisher}.${brand.packageName}`, features: ['sessions'],
    listSessions: async () => ({ sessions: [], cursor: null }),
    runSessionAction: async (action, ids, args) => {
      created.push(args);
      if (failCreate) return { results: [{ sessionId: '', outcome: 'failed', reason: 'the agent did not start' }] };
      return { results: [{ sessionId: crypto.randomUUID(), outcome: 'done', reason: '' }] };
    },
    canDeliver: () => true,
  };
  const core = {
    allConversations: () => [{ sourceId: 'claude-code', sessionId: SUP, title: 'Lead', cwd: repo, supervises: true, lastActiveAt: Date.now() }],
    planPathOf: () => '',
    onDidChangeAllConversations: () => ({ dispose() {} }),
    confirmRequest: async () => true,
    deliver: async (a) => { delivered.push(a); registeredAtDeliver.push(resources.read(a.sourceId, a.sessionId).entries.map((e) => [e.kind, e.path])); return { outcome: 'submitted', reason: '' }; },
  };
  let firstFolder = repo;
  const vscode = {
    workspace: { get workspaceFolders() { return [{ uri: { fsPath: firstFolder } }]; }, name: 'repo', getConfiguration: () => ({ get: (k, d) => d }), onDidChangeConfiguration: () => ({ dispose() {} }) },
    commands: { executeCommand: async () => {} },
  };
  const host = { api: core, registry: { get: (id) => (id === 'claude-code' ? source : null) }, say: () => {}, trusted: () => true, closing: () => false };
  const link = () => ({ connected: false, running: async () => false, module: async () => { const e = new Error('no host'); e.code = 'ENOENT'; throw e; }, dispose() {} });
  const sup = win.create({ vscode, host, home, view: false, resources, hostEngines: [], link, confirmMs: 0, showsHere: (s, id) => s === 'claude-code' && id === SUP });
  try {
    for (let i = 0; i < 200 && !sup.service(); i++) await wait(10);
    const svc = sup.service();
    table.setManaged(SUP, [M], { [M]: 'b2' }, { dir, title: 'Lead', now: Date.now() });
    await svc.pass();
    const open = async (folder, extra = {}) => {
      const id = crypto.randomUUID();
      const text = 'Port the reader.';
      const req = Object.assign({ id, at: Date.now(), seq: 1, steward: SUP, caller: SUP, via: 'command', action: 'open', to: folder, text, temp: false,
        call: Object.assign({ tool: 'steward-relay.js', text, folder, temp: false }, extra) }, extra);
      fs.mkdirSync(path.join(dir, 'relay'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'relay', `${id}.v4.json`), JSON.stringify(req));
      await svc.take();
      for (let i = 0; i < 100 && !fs.existsSync(path.join(dir, 'relay', `${id}.result.json`)); i++) await wait(20);
      try { return JSON.parse(fs.readFileSync(path.join(dir, 'relay', `${id}.result.json`), 'utf8')); } catch (_) { return null; }
    };

    /* ── made in the window's repository ── */
    const made = await open(repo, { worktree: 'reader' });
    eq([made && made.outcome, made && made.worktree, created.map((a) => [a.folder, 'first' in a]), branch('reader'), git(wt('reader'), 'rev-parse', '--abbrev-ref', 'HEAD')],
      ['submitted', { path: wt('reader'), branch: 'reader' }, [[wt('reader'), false]], head, 'reader'],
      'the window makes the worktree, has its source start the conversation there with no first message to keep, and names it in the answer');
    eq([registeredAtDeliver, delivered.map((d) => d.text.split('\n').pop()), git(repo, 'status', '--porcelain')],
      [[[['worktree', wt('reader')]]], ['Port the reader.'], ''],
      'the worktree is registered as the conversation\'s before its first message goes, and git status leaves it out');

    /* ── the window's first folder is another working tree of the repository ── */
    firstFolder = beside;
    const besideMade = await open(repo, { worktree: 'docs' });
    firstFolder = elsewhere;
    const other = await open(repo, { worktree: 'other' });
    eq([besideMade && besideMade.outcome, other && other.outcome, /does not have a folder of the git repository of .* as its first folder/.test((other && other.reason) || ''),
      fs.existsSync(wt('other')), branch('other'), created.length],
    ['submitted', 'refused', true, false, '', 2],
    'a window on another working tree of the repository is enough; one on another repository is refused, with nothing made');

    /* ── a check that fails, and a start the source does not make ── */
    firstFolder = repo;
    const exists = await open(repo, { worktree: 'beside' });
    failCreate = true;
    const failed = await open(repo, { worktree: 'failed' });
    failCreate = false;
    eq([exists && exists.outcome, /the branch beside already exists/.test((exists && exists.reason) || ''), failed && failed.outcome,
      /the agent did not start; the worktree .* was taken back$/.test((failed && failed.reason) || '') || (failed && failed.reason), fs.existsSync(wt('failed')), branch('failed'), created.length],
    ['refused', true, 'notReceived', true, false, '', 3],
    'a branch that exists is refused before the source is asked; a start the source does not make takes the worktree and its branch back');

    /* ── without --worktree, as before ── */
    const plain = await open(beside);
    eq([plain && plain.outcome, /does not have .* as its first folder; open it there/.test((plain && plain.reason) || '')], ['refused', true],
      'an --open without --worktree still needs the window\'s first folder to be that folder');
  } finally {
    sup.dispose();
  }
};
