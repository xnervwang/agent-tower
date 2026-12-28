// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The files a shell command changed among a Claude Code conversation's changes, as Claude Code's panel counts them from
 * 2.1.348 (src/engines/claude/command-changes.js): in a conversation that starts in Bypass permissions
 * (agentTower.chat.claude.initialPermissionMode), the stand-in runs one Bash call that adds a line to notes.txt in a
 * git repository in the workspace folder, calling the hooks the engine gave for Bash around it
 * (helper/stand-in-turns/claude-bash-changes.js). Once the turn has ended the Review changes button shows +1 and is
 * named after one file with one line added, which the engine counted itself (nothing is posted to the page here); a
 * click opens the multi-file diff titled "Changes: <title>", which holds notes.txt as it was before the command on the
 * left and with the new line on the right. The step removes the repository and puts the setting back when it ends.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { openClaude, EDITOR } = require('./t4-context');
const { readReview } = require('./claude-review-head');

const INITIAL = 'agentTower.chat.claude.initialPermissionMode';
const REPO = 'bash-changes-repo';
const FIRST = 'the first line\n';
const LINE = 'a line from a command\n';

async function run(t) {
  const { call, check, shot, until, sleep, folder } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const was = await call(`return vscode.workspace.getConfiguration().inspect(${JSON.stringify(INITIAL)}).globalValue;`);
  const repo = path.join(folder, REPO);
  const git = (...args) => cp.execFileSync('git', ['-c', 'user.name=Check', '-c', 'user.email=check@example.com', ...args], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    fs.mkdirSync(repo, { recursive: true });
    fs.writeFileSync(path.join(repo, 'notes.txt'), FIRST);
    git('init', '-q');
    git('add', '-A');
    git('commit', '-q', '-m', 'notes');
  } catch (e) { check(false, `claude-bash-changes: a git repository is made in the workspace folder: ${e.message}`); return; }
  await setting('agentTower.chat.claude.initialPermissionMode', 'bypassPermissions');
  const conv = await openClaude(t, {}, 'claude-bash-changes');
  if (!conv) { await setting('agentTower.chat.claude.initialPermissionMode', was); fs.rmSync(repo, { recursive: true, force: true }); return; }
  const { f } = conv;
  const changeTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => /^Changes: /.test(x.label)).map((x) => x.label);`);
  const closeChangeTabs = () => call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => /^Changes: /.test(x.label));
    if (tabs.length) await vscode.window.tabGroups.close(tabs, true); return tabs.length;`);
  /* The documents the diff shows: { path, side, text }. */
  const changeDocs = () => call(`return vscode.workspace.textDocuments.filter((d) => d.uri.scheme === 'agenttowerchat-changes')
    .map((d) => ({ path: d.uri.path, side: String(d.uri.query).split('/')[1], text: d.getText() }));`);
  try {
    const done = await conv.send(`[turn:claude-bash-changes] ${REPO}`, () => true, 60000);
    if (!check(!!done, 'claude-bash-changes: the turn that runs the Bash call ends', await conv.seen())) return;
    check(fs.readFileSync(path.join(repo, 'notes.txt'), 'utf8') === FIRST + LINE, 'claude-bash-changes: the command added its line to notes.txt in the repository');
    const v = await until(async () => { const x = await f.evaluate(readReview).catch(() => null); return x && x.shown && x.words.join() === '+1' ? x : null; }, 20000);
    check(!!v && /^Review changes: 1 file, 1 line added$/.test(v.label),
      'claude-bash-changes: in Bypass permissions the file the Bash call changed in the repository counts: Review changes shows +1, named after one file with one line added', v || await f.evaluate(readReview).catch(() => null));
    await shot('claude-bash-changes-01-counted', { features: ['claude-bash-changes'], part: EDITOR,
      expect: 'A Claude Code chat tab whose last turn ran a shell command that added a line to notes.txt. In the header at the top right, the first of the header\'s buttons reads "+1" in green inside a thin frame. Not: no such button, or a red figure.' });
    await f.click('.cl-review');
    const opened = await until(async () => { const tabs = await changeTabs(); return tabs.length ? tabs : null; }, 15000);
    check(!!opened && opened.length === 1, 'claude-bash-changes: a click opens one multi-file diff titled "Changes: <title>"', opened || await changeTabs());
    const sides = await until(async () => {
      const d = (await changeDocs()).filter((x) => x.path.endsWith(`/${REPO}/notes.txt`));
      return d.some((x) => x.side === 'before') && d.some((x) => x.side === 'now') ? d : null;
    }, 15000);
    const before = sides && sides.find((x) => x.side === 'before');
    const now = sides && sides.find((x) => x.side === 'now');
    check(!!before && !!now && before.text === FIRST && now.text === FIRST + LINE,
      'claude-bash-changes: the diff holds notes.txt as it was before the command on the left and with the command\'s line on the right', sides || await changeDocs());
    await shot('claude-bash-changes-02-diff', { features: ['claude-bash-changes'], part: EDITOR,
      expect: 'A multi-file diff editor titled "Changes: …" holding notes.txt: on the left "the first line", on the right "the first line" and below it a new green line "a line from a command". Not: an empty diff, or a file other than notes.txt.' });
  } finally {
    await closeChangeTabs().catch(() => {});
    await conv.close();
    await setting('agentTower.chat.claude.initialPermissionMode', was).catch(() => {});
    try { fs.rmSync(repo, { recursive: true, force: true }); } catch (_) { /* gone */ }
    await sleep(200);
  }
}

module.exports = { run };
