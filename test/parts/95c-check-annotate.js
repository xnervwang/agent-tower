// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * test/annotate.js, which turns test/check.js's output into annotations anyone can read without signing in: its FAIL
 * lines under the part they came in, and the part a run that never reached its summary stopped in. Also that
 * build/pack.sh keeps that output, as it is printed, in the file PACK_CHECK_OUTPUT names, and that check.yml's check job
 * and vscode.yml's package job keep it there and annotate it even when the job is cancelled or times out.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = ({ eq, tmp, root }) => {
  const { annotations } = require(path.join(root, 'test', 'lib', 'annotate.js'));
  const read = (text) => annotations(text, 'test/check.js', 'suite');
  const suite = ['', '── 10-sources', '  ok    one', '', '── 46e-plan-summary', '  FAIL  two: 50% done\r', '  note  three'];
  const summary = '1 passed, 1 failed, 1 could not run here';
  const failed = '::error title=test/check.js failed::46e-plan-summary: two: 50%25 done';
  eq(read([...suite, '', summary].join('\n')), [failed], 'a FAIL line of test/check.js becomes an error under the part it came in, escaped as GitHub reads it');
  eq(read(suite.join('\n')), [failed, '::error title=test/check.js stopped::stopped in part 46e-plan-summary, before its summary line'],
    'a run cut off before its summary also names the part it was in');
  eq([read(['── a', '  ok    b', '', '1 passed, 0 failed, 0 could not run here', ''].join('\n')), read(''),
    read(['── a', '  ok    b', 'VS Code window: 1 passed, 0 failed, 0 notes'].join('\n'))],
  [[], ['::error title=test/check.js stopped::stopped before its first part and before its summary line'],
    ['::error title=test/check.js stopped::stopped in part a, before its summary line']],
  'a run that passed gives none, one that printed nothing says so, and only the suite\'s own summary line ends it');
  eq(read(Array.from({ length: 12 }, (_, i) => `  FAIL  f${i}`).concat(summary).join('\n')).length, 10, 'at most ten FAIL lines');

  const dir = tmp('check-annotate');
  fs.writeFileSync(path.join(dir, 'check.txt'), suite.join('\n'));
  const cli = cp.spawnSync(process.execPath, [path.join(root, 'test', 'annotate.js'), path.join(dir, 'check.txt'), path.join(dir, 'none.txt')], { encoding: 'utf8' });
  eq([cli.status, cli.stdout.split('\n').filter(Boolean)], [0, [...read(suite.join('\n')), '::warning title=test/check.js output::none.txt was not written']],
    'test/annotate.js prints them for each file it is given, says which one was not written, and exits 0');

  /* build/pack.sh's packer on a repository whose test/check.js is a stand-in. */
  const repo = tmp('pack-check-output');
  fs.mkdirSync(path.join(repo, 'test'));
  const kept = path.join(dir, 'pack-check.txt');
  const pack = (program, keep) => {
    fs.writeFileSync(path.join(repo, 'test', 'check.js'), program);
    const env = { ...process.env };
    delete env.PACK_CHECK_OUTPUT;
    if (keep) env.PACK_CHECK_OUTPUT = keep;
    return cp.spawnSync(process.execPath, [path.join(root, 'shared', 'build', 'pack-vsix.js'), repo, 'README.md'], { encoding: 'utf8', env });
  };
  const fails = "console.log(['', '── 10-sources', '  ok    one', '', '── 46e-plan-summary', '  FAIL  two, ' + (process.env.PACK_CHECK_OUTPUT ? 'seen' : 'unseen'), '', '1 passed, 1 failed, 0 could not run here'].join('\\n')); process.exit(1);";
  const listed = ['pack.sh: test/check.js failed:', '46e-plan-summary: FAIL  two, unseen'];
  const r = pack(fails, kept);
  eq([r.status, r.stdout, r.stderr.trim().split('\n'), read(fs.readFileSync(kept, 'utf8'))],
    [1, '', listed, ['::error title=test/check.js failed::46e-plan-summary: two, unseen']],
    'with PACK_CHECK_OUTPUT naming a file, build/pack.sh keeps the output of the checks there, which do not see the variable, and still lists the failed ones and packs nothing');
  const cut = pack("console.log(['', '── 10-sources', '  ok    one', '', '── 46e-plan-summary'].join('\\n')); process.kill(process.pid, 'SIGKILL');", kept);
  eq([cut.status, read(fs.readFileSync(kept, 'utf8'))], [1, ['::error title=test/check.js stopped::stopped in part 46e-plan-summary, before its summary line']],
    'and when the checks are killed partway, the file holds what they printed up to then, so the part they stopped in is named');
  const plain = pack(fails, '');
  eq([plain.status, plain.stderr.trim().split('\n')], [1, listed], 'without the variable the failed checks are listed as before');

  const workflow = (name) => fs.readFileSync(path.join(root, '.github', 'workflows', name), 'utf8');
  const job = (yml, name) => (yml.split(/\n  (?=[\w-]+:\n)/).find((j) => j.startsWith(`${name}:\n`)) || '');
  const annotated = (j) => {
    const m = /\n {6}- name: Annotate the failures\n {8}if: always\(\)\n(?: {8}shell: bash\n)? {8}run: node test\/annotate\.js "([^"\n]+)"\n/.exec(j);
    return m ? m[1] : null;
  };
  const check = job(workflow('check.yml'), 'check');
  const pkg = job(workflow('vscode.yml'), 'package');
  const suiteRun = /\n {6}- name: node test\/check\.js\n {8}run: \|\n {10}set -o pipefail\n {10}node test\/check\.js \| tee "([^"\n]+)"\n(?! {10}| {8}continue-on-error)/.exec(check);
  const packRun = /\n {6}- name: Build the \.vsix\n {8}shell: bash\n {8}run: \|\n {10}vsix=\$\(PACK_CHECK_OUTPUT="([^"\n]+)" bash build\/pack\.sh \| tail -n 1\)\n/.exec(pkg);
  eq([suiteRun && suiteRun[1], annotated(check)], ['$RUNNER_TEMP/check.txt', '$RUNNER_TEMP/check.txt'],
    'check.yml keeps the output of test/check.js in a file, its step still failing when the checks fail (pipefail), and annotates that file in a step that runs even when the job is cancelled or times out');
  eq([packRun && packRun[1], annotated(pkg)], ['$RUNNER_TEMP/check.txt', '$RUNNER_TEMP/check.txt'],
    'vscode.yml\'s package job does the same with the checks build/pack.sh runs, in a step run by bash, whose pipefail fails it when they fail');
};
