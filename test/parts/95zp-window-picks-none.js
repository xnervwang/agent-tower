// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A step pattern that picks none of a window runner's steps (test/vscode/lib/picks-none.js): given to that runner alone,
 * it fails the run, both when it names the other runner's steps and when it names no step at all; given to both runners
 * at once, it passes where it picks the other runner's steps and fails where it picks no step of either; a shard that
 * holds none of the steps the pattern picks, and a run of one kind such as --restricted, pass as before. The chat
 * window's runner is run for real up to its pick: no window opens.
 */
const cp = require('child_process');
const path = require('path');

module.exports = ({ eq, tmp, root }) => {
  const picks = require(path.join(root, 'test', 'vscode', 'lib', 'picks-none.js'));
  const pick = (o) => { const r = picks.emptyPick({ by: 'P', ...o }); return [r.code, r.lines.map((l) => l.slice(0, 7))]; };
  const core = picks.namesOf('core')[0], chat = picks.namesOf('chat').find((n) => n !== 'new-conversation');
  const only = (n) => `^${n}$`;
  eq(pick({ side: 'chat', only: only(core), env: {} }), [1, ['  FAIL ']], 'a core step given to the chat runner alone fails');
  eq(pick({ side: 'core', only: only(chat), env: {} }), [1, ['  FAIL ']], 'and a chat step given to the core runner alone fails');
  eq(pick({ side: 'chat', only: only(core), env: { AGENT_TOWER_UI_STEPS: only(core) } }), [0, ['  note ']],
    'a core step given to both runners passes in the chat runner, which says the core window has it');
  eq(pick({ side: 'core', only: '^(no-such-step)$', env: { AGENT_TOWER_CHAT_UI_STEPS: '^(no-such-step)$' } }), [1, ['  FAIL ']],
    'a pattern given to both that names no step fails');
  eq([pick({ side: 'chat', only: only(chat), mine: 3, env: {} }), pick({ side: 'chat', only: '', env: {} })], [[0, []], [0, []]],
    'a shard with none of the steps its pattern picks, and a run that takes no pattern of steps, pass with nothing more said');

  const dir = tmp('picks-none');
  const chatRun = (env, extra = []) => {
    const e = { ...process.env, ...env };
    delete e.CI;
    const r = cp.spawnSync(process.execPath, [path.join(root, 'test', 'vscode', 'chat', 'run.js'), '--local', '--vscode', process.execPath, '--out', path.join(dir, 'out'), ...extra],
      { encoding: 'utf8', timeout: 60000, env: e, cwd: dir });
    return [r.status, (r.stdout || '').split('\n').filter((l) => /^ {2}(FAIL|note) {1,2}|^VS Code window/.test(l)).map((l) => l.replace(/:.*$/, '').slice(0, 40))];
  };
  const alone = chatRun({ AGENT_TOWER_CHAT_UI_STEPS: only(core) });
  eq(alone[0], 1, 'chat/run.js given a core step alone exits 1');
  eq(alone[1].some((l) => l.startsWith('  FAIL ')), true, 'and says why in a FAIL line');
  const both = chatRun({ AGENT_TOWER_CHAT_UI_STEPS: only(core), AGENT_TOWER_UI_STEPS: only(core) });
  eq([both[0], both[1].some((l) => l.startsWith('  FAIL '))], [0, false], 'given the same core step in both variables, it exits 0');
  const restricted = chatRun({ AGENT_TOWER_CHAT_UI_STEPS: only(chat) }, ['--restricted']);
  eq([restricted[0], restricted[1].some((l) => l.startsWith('  FAIL '))], [0, false], 'a --restricted run whose pattern picks no restricted run exits 0');

  /* The window test workflow runs a pattern given by hand in its run and chat jobs at once, so each job has to set it in
     both variables: with only its own, a pattern of the other window's steps fails that job although the other runs them. */
  const yml = require('fs').readFileSync(path.join(root, '.github', 'workflows', 'vscode.yml'), 'utf8');
  const jobOf = (name) => { const m = new RegExp(`\\n  ${name}:\\n([\\s\\S]*?)(?=\\n  [a-z][\\w-]*:\\n|$)`).exec(yml); return m ? m[1] : ''; };
  const sets = (job, v) => new RegExp(`\\n {6}${v}: \\$\\{\\{ inputs\\.steps \\}\\}\\n`).test(jobOf(job));
  eq(['run', 'chat'].map((job) => [job, sets(job, 'AGENT_TOWER_UI_STEPS'), sets(job, 'AGENT_TOWER_CHAT_UI_STEPS')]),
    [['run', true, true], ['chat', true, true]], 'the workflow\'s run and chat jobs each set the steps input in both variables');
};
