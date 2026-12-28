// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * .github/workflows/vscode.yml run by hand with its segments input. Here .github/segment-matrix.js, which says the
 * system a plan is made for and lists the segments the segment job's matrix takes from that plan, on a stand-in plan,
 * on its command line and on a plan test/vscode/full-plan.js makes; and the workflow's plan and segment jobs: they run
 * only with the input, the run and chat jobs only without it, the segment job makes its system ready as those two do
 * for the window test of its segment, and the command line it gives each runner is read by test/lib/shards.js
 * withSegment() as that segment. Nothing here opens a window or runs a workflow.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = ({ eq, tmp, root }) => {
  const script = path.join(root, '.github', 'segment-matrix.js');
  const M = require(script);
  const why = (f) => { try { f(); return null; } catch (e) { return e.message; } };

  eq([M.system('ubuntu-latest'), M.system('macos-latest'), M.system(' windows-latest '), M.system('macos-latest', '  ')], ['linux', 'darwin', 'win32', 'darwin'],
    'each runner the os input offers gives the system of its plan, with an empty steps input');
  const refused = [why(() => M.system('all')), why(() => M.system('')), why(() => M.system('macos-13')), why(() => M.system('macos-latest', '^basics$'))];
  eq(refused.map((m) => !!m && /segments run on one system/.test(m) && /ubuntu-latest, macos-latest, windows-latest/.test(m)), [true, true, true, false],
    'os all, an empty os and a runner it does not offer are refused, naming the three it offers');
  eq(/names its steps itself/.test(refused[3] || '') && /"\^basics\$"/.test(refused[3] || ''), true, 'and so is a steps input beside the segments, which it names');

  const plan = { kind: 'agent-tower-full-plan', os: 'darwin', segments: [
    { name: 'chat-01', runner: 'chat', args: [] }, { name: 'core-01', runner: 'core', args: [] }, { name: 'restricted', runner: 'chat', args: ['--restricted'] }] };
  eq([M.matrix(plan, 'all'), M.matrix(plan, ' all ')], [[{ name: 'chat-01', runner: 'chat' }, { name: 'core-01', runner: 'core' }, { name: 'restricted', runner: 'chat' }],
    [{ name: 'chat-01', runner: 'chat' }, { name: 'core-01', runner: 'core' }, { name: 'restricted', runner: 'chat' }]],
  'all lists every segment of the plan, in its order, each with its runner');
  eq([M.matrix(plan, 'restricted,core-01'), M.matrix(plan, ' core-01 , ,core-01,')], [[{ name: 'restricted', runner: 'chat' }, { name: 'core-01', runner: 'core' }],
    [{ name: 'core-01', runner: 'core' }]], 'named segments are listed in the order named, each once, the spaces and empty names between commas left out');
  const missing = why(() => M.matrix(plan, 'chat-01,nope,gone'));
  eq([/no segment "nope", "gone"/.test(missing || ''), /it has chat-01, core-01, restricted$/.test(missing || '')], [true, true],
    'a name the plan does not have is refused, naming each one missing and every segment the plan has');
  eq([why(() => M.matrix(plan, '')), why(() => M.matrix(plan, ' , ')), why(() => M.matrix(plan, undefined))].map((m) => !!m && /names no segment/.test(m)), [true, true, true],
    'an empty input, or one of commas and spaces only, names no segment and is refused');
  eq([/all beside other segments/.test(why(() => M.matrix(plan, 'all,chat-01')) || ''), /is not one test\/vscode\/full-plan\.js writes/.test(why(() => M.matrix({ kind: 'other', segments: [] }, 'all')) || ''),
    /has no segment$/.test(why(() => M.matrix({ ...plan, segments: [] }, 'all')) || '')], [true, true, true],
  'all beside other names, a file that is not a plan and a plan with no segment are refused');

  /* The command line, in a process of its own: what it prints, and how it refuses where GITHUB_ACTIONS is and is not true. */
  const dir = tmp('segment-matrix');
  const standIn = path.join(dir, 'stand-in.json');
  fs.writeFileSync(standIn, JSON.stringify(plan));
  const env = { ...process.env };
  delete env.GITHUB_ACTIONS;
  const cli = (args, more = {}) => {
    const r = cp.spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...env, ...more } });
    return [r.status, r.stdout, r.stderr];
  };
  eq([cli(['--os', 'macos-latest', '--steps', '']), cli(['--plan', standIn, '--segments', 'core-01,chat-01'])],
    [[0, 'darwin\n', ''], [0, `${JSON.stringify([{ name: 'core-01', runner: 'core' }, { name: 'chat-01', runner: 'chat' }])}\n`, '']],
    'it prints the system for --os, and for --plan the list of the segments named as JSON on one line');
  const onGitHub = cli(['--os', 'all'], { GITHUB_ACTIONS: 'true' });
  const plain = cli(['--plan', standIn, '--segments', 'nope']);
  eq([onGitHub[0], onGitHub[1], /^::error title=segments::the segments run on one system, and os is "all": choose /.test(onGitHub[2]),
    plain[0], plain[1], /^\.github\/segment-matrix\.js: the plan for darwin has no segment "nope"; it has /.test(plain[2])],
  [2, '', true, 2, '', true], 'a refusal prints nothing on standard output and says why on standard error, as an error annotation on GitHub, and exits 2');
  eq([cli(['--plan', path.join(dir, 'none.json'), '--segments', 'all'])[0], cli([])[0], /give --os/.test(cli([])[2])], [2, 2, true],
    'a plan that cannot be read, and a command line with neither form, are refused too');
  eq(M.annotation('50% done\nnext'), '::error title=segments::50%25 done%0Anext', 'an annotation is escaped as GitHub reads one');

  /* A plan full-plan.js makes for macOS, as the plan job makes it. */
  const real = path.join(dir, 'plan-darwin.json');
  const made = cp.spawnSync(process.execPath, [path.join(root, 'test', 'vscode', 'full-plan.js'), '--os', 'darwin', '--out', real], { encoding: 'utf8' });
  const p = made.status === 0 ? JSON.parse(fs.readFileSync(real, 'utf8')) : { segments: [] };
  const every = made.status === 0 ? M.matrix(p, 'all') : [];
  eq([made.status, every.length === p.segments.length && every.length > 1, new Set(every.map((s) => s.name)).size === every.length,
    every.every((s) => ['chat', 'core'].includes(s.runner)), every.some((s) => s.runner === 'core'), every.some((s) => s.runner === 'chat')],
  [0, true, true, true, true, true], 'on a plan for macOS, all lists each of its segments once, with both runners among them');

  /* The workflow. */
  const yml = fs.readFileSync(path.join(root, '.github', 'workflows', 'vscode.yml'), 'utf8');
  const job = (name) => (yml.split(/\n  (?=[\w-]+:\n)/).find((j) => j.startsWith(`${name}:\n`)) || '');
  const steps = (j) => j.split(/\n {6}- /).slice(1);
  const step = (j, name) => steps(j).find((s) => s.startsWith(`name: ${name}\n`)) || '';
  const has = (j, line) => j.split('\n').some((l) => l.trim() === line);
  eq([/\n {6}segments:\n {8}description: [^\n]+\n {8}type: string\n {8}default: ''\n/.test(yml), has(job('run'), 'if: ${{ !inputs.segments }}'),
    has(job('chat'), 'if: ${{ !inputs.segments }}'), has(job('plan'), 'if: inputs.segments'), has(job('segment'), 'if: inputs.segments')],
  [true, true, true, true, true], 'the segments input is a string, empty by default; with it the plan and segment jobs run, and without it the run and chat jobs');

  const planJob = job('plan');
  const planRun = (/\n {8}run: \|\n((?: {10}[^\n]*\n)+)/.exec(`${step(planJob, 'Plan the segments')}\n`) || [])[1] || '';
  const lines = planRun.split('\n').map((l) => l.trim()).filter(Boolean);
  eq([lines, ['OS: ${{ inputs.os }}', 'STEPS: ${{ inputs.steps }}', 'SEGMENTS: ${{ inputs.segments }}'].every((l) => has(planJob, l)),
    has(planJob, 'segments: ${{ steps.plan.outputs.segments }}'), has(planJob, 'id: plan'), has(planJob, 'runs-on: ubuntu-latest'), /\n {4}timeout-minutes: \d+\n/.test(planJob),
    /- uses: actions\/upload-artifact@v\d+\n {8}with:\n {10}name: plan\n {10}path: plan\.json\n/.test(planJob)],
  [['system=$(node .github/segment-matrix.js --os "$OS" --steps "$STEPS")', 'node test/vscode/full-plan.js --os "$system" --out plan.json --text',
    'segments=$(node .github/segment-matrix.js --plan plan.json --segments "$SEGMENTS")', 'echo "segments=$segments" >> "$GITHUB_OUTPUT"'],
  true, true, true, true, true, true],
  'the plan job makes the plan for the system os names with full-plan.js, writes the list of the segments named to its output only once neither command refused, and keeps the plan as an artifact; the inputs reach the commands through the environment');

  const seg = job('segment');
  eq([has(seg, 'needs: [package, plan]'), has(seg, 'fail-fast: false'), has(seg, 'max-parallel: 5'), has(seg, 'segment: ${{ fromJSON(needs.plan.outputs.segments) }}'),
    has(seg, 'runs-on: ${{ inputs.os }}'), has(seg, 'timeout-minutes: 45'), has(seg, 'SEGMENT: ${{ matrix.segment.name }}'),
    /- uses: actions\/download-artifact@v\d+\n {8}with:\n {10}name: vsix\n/.test(seg), /- uses: actions\/download-artifact@v\d+\n {8}with:\n {10}name: plan\n/.test(seg),
    /AGENT_TOWER_(?:CHAT_)?UI_STEPS/.test(seg), has(seg, 'name: vscode-segment-${{ runner.os }}-${{ matrix.segment.name }}')],
  [true, true, true, true, true, true, true, true, true, false, true],
  'the segment job takes the package and the plan, runs each segment listed in a job of its own on the system os names, five at a time, none stopping the others, with no step filter beside the segment, and keeps each segment\'s results under a name of its own');

  /* The segment job makes its system ready with the same steps as the run and chat jobs, each kept to the window test
     whose job has it. */
  const body = (s) => s.split('\n').filter((l) => l.trim() && !/^\s*#/.test(l) && !/^\s*if: /.test(l) && !/^\s*id: /.test(l)).join('\n');
  const cond = (s) => ((/\n {8}if: ([^\n]+)/.exec(s) || [])[1] || '');
  const same = [['Install the test runner', 'run', ''], ['Block the model endpoints', 'run', ''],
    ['Install a CJK font', 'chat', " && matrix.segment.runner == 'chat'"], ['Make the screen larger', 'chat', " && matrix.segment.runner == 'chat'"]];
  eq(same.map(([n, from, more]) => [n, !!step(seg, n) && body(step(seg, n)) === body(step(job(from), n)), cond(step(seg, n)) === `${cond(step(job(from), n))}${more}`.replace(/^ && /, '')]),
    same.map(([n]) => [n, true, true]), 'the test runner, the CJK font, the larger screen and the block are each the same step as in the run or chat job, the chat job\'s only for a chat segment');
  const order = steps(seg).map((s) => s.split('\n')[0]);
  const at = (re) => order.findIndex((l) => re.test(l));
  eq([order[0], at(/^uses: actions\/checkout@/) === 1, at(/^name: Block the model endpoints$/) < at(/^name: Run the segment/)], ['run: git config --global core.autocrlf false', true, true],
    'as in those jobs, CRLF is turned off before the checkout, and the block comes before the segment runs');

  /* The command line each runner is given, read as the runner reads it, for a segment of each kind of the plan for macOS
     (the plan job's plan.json being the one made above). */
  const common = require(path.join(root, 'test', 'lib', 'shards.js'));
  const commands = [...seg.matchAll(/\n {10}(xvfb-run [^\n]*? )?node (test\/vscode\/(?:chat\/)?run\.js) ([^\n]*?) 2>&1 \| tee "\$SEGMENT\.txt"\n/g)]
    .map((m) => ({ xvfb: !!m[1], runner: m[2] === 'test/vscode/run.js' ? 'core' : 'chat', args: m[3].split(' ') }));
  const xvfb = (j) => ((/\n {10}(xvfb-run [^\n]*?) node test\/vscode\/run\.js /.exec(j) || [])[1] || '');
  eq([commands.map((c) => [c.runner, c.xvfb]), xvfb(seg) === xvfb(job('run')) && !!xvfb(seg)], [[['core', true], ['core', false], ['chat', false]], true],
    'a core segment runs under xvfb-run on Linux with the run job\'s screen, and without it elsewhere; a chat segment\'s run.js starts xvfb-run itself');
  const pick = (re) => (p.segments.find((s) => re.test(s.name)) || { name: '', runner: '', args: [] });
  const read = commands.flatMap((c) => [pick(c.runner === 'core' ? /^core/ : /^chat-/), ...(c.runner === 'chat' ? [pick(/^restricted$/)] : [])].map((s) => {
    try {
      const r = common.withSegment(c.args.map((a) => (a === '"$SEGMENT"' ? s.name : a === 'plan.json' ? real : a)), c.runner, {});
      return [s.name, r.segment.name, s.args.every((a) => r.argv.includes(a)), r.argv.includes('core.vsix'), r.argv[r.argv.indexOf('--out') + 1]];
    } catch (e) { return [s.name, e.message]; }
  }));
  eq(read, read.map(([n]) => [n, n, true, true, 'vscode-results']),
    'each runner reads its command line as the segment named, with that segment\'s options, the package and the results folder');
};
