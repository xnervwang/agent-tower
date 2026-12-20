// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The release reuses the result of check.yml on main when its last finished run there, for the very commit the tag
 * names, passed (.github/check-reuse.js): pushed to main or run by hand on it, in this repository and not a fork's,
 * and not still running. Anything else, a failed lookup among them, runs the suite in the release as before. Here
 * decide() on the runs GitHub lists, the script itself against a stand-in of GitHub's API, and release.yml's publish job:
 * the lookup with a token that may read the repository's runs, and test/check.js run only when it found none.
 */
const cp = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const file = path.join(root, '.github', 'check-reuse.js');
  eq(fs.existsSync(file), true, '.github/check-reuse.js says whether check.yml already passed on main for the tagged commit');
  if (fs.existsSync(file)) {
    decisions(require(file), eq);
    await script(file, eq, tmp);
  }
  workflow(root, eq);
};

const SHA = 'a'.repeat(40);
const REPO = 'xnervwang/agent-tower';
const runOf = (o = {}) => ({ id: 7, run_number: 7, head_sha: SHA, head_branch: 'main', event: 'push', status: 'completed', conclusion: 'success',
  created_at: '2026-12-19T10:00:00Z', html_url: 'https://github.com/xnervwang/agent-tower/actions/runs/7', head_repository: { full_name: REPO }, ...o });

function decisions({ decide }, eq) {
  const reuse = (runs) => decide(runs, { sha: SHA, repository: REPO }).reuse;
  eq([reuse([runOf()]), reuse([runOf({ event: 'workflow_dispatch' })])], [true, true],
    'a passed run of check.yml on main for the tagged commit, pushed or run by hand, is reused');
  eq([reuse([]), reuse([runOf({ head_sha: 'b'.repeat(40) })]), reuse([runOf({ head_branch: 'next' })]),
    reuse([runOf({ event: 'pull_request', head_repository: { full_name: 'someone/agent-tower' } })]), reuse([runOf({ head_repository: { full_name: 'someone/agent-tower' } })])],
  [false, false, false, false, false], 'none is reused for another commit, another branch, a pull request or a fork\'s branch named main');
  const going = decide([runOf({ status: 'in_progress', conclusion: null })], { sha: SHA, repository: REPO });
  eq([going.reuse, /not finished/.test(going.why), reuse([runOf({ conclusion: 'failure' })]), reuse([runOf({ conclusion: 'cancelled' })])], [false, true, false, false],
    'one still running, failed or cancelled is not reused, and says why');
  const later = [runOf({ id: 8, run_number: 8, created_at: '2026-12-19T11:00:00Z', conclusion: 'failure' }), runOf()];
  eq([reuse(later), reuse([runOf({ id: 8, run_number: 8, created_at: '2026-12-19T11:00:00Z' }), runOf({ conclusion: 'failure' })])], [false, true],
    'of two finished runs for the commit, the later one decides');
  eq(/actions\/runs\/7/.test(decide([runOf()], { sha: SHA, repository: REPO }).why), true, 'a reused run is named by its address');
}

async function script(file, eq, tmp) {
  const seen = [];
  let answer = { status: 200, body: { total_count: 1, workflow_runs: [runOf()] } };
  const server = http.createServer((req, res) => {
    seen.push({ url: req.url, auth: req.headers.authorization || '' });
    res.writeHead(answer.status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(answer.body));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const api = `http://127.0.0.1:${server.address().port}`;
  const dir = tmp('check-reuse');
  const run = (n, apiUrl) => new Promise((resolve) => {
    const out = path.join(dir, `output-${n}.txt`);
    const env = { ...process.env, GITHUB_API_URL: apiUrl, GITHUB_REPOSITORY: REPO, GITHUB_SHA: SHA, GITHUB_TOKEN: 't0k', GITHUB_OUTPUT: out };
    cp.execFile(process.execPath, [file], { env, timeout: 30000 }, (err, stdout) => {
      let written = '';
      try { written = fs.readFileSync(out, 'utf8'); } catch (_) { /* not written */ }
      resolve({ status: err ? err.code : 0, stdout, written });
    });
  });
  try {
    const green = await run(1, api);
    eq([green.status, green.written, seen.map((s) => s.url), seen.map((s) => s.auth)],
      [0, 'reuse=true\n', [`/repos/${REPO}/actions/workflows/check.yml/runs?head_sha=${SHA}&branch=main&per_page=100`], ['Bearer t0k']],
      'the script asks for check.yml\'s runs on main for the commit, with the job\'s token, and writes reuse=true when one passed');
    answer = { status: 500, body: { message: 'no' } };
    const broken = await run(2, api);
    answer = { status: 200, body: { total_count: 0, workflow_runs: [] } };
    const none = await run(3, api);
    const port = server.address().port;
    await new Promise((r) => server.close(r));
    const away = await run(4, `http://127.0.0.1:${port}`);
    eq([broken.status, broken.written, none.written, away.status, away.written], [0, 'reuse=false\n', 'reuse=false\n', 0, 'reuse=false\n'],
      'an answer that is not a list of runs, an empty list or no answer at all writes reuse=false, and the script still exits 0');
    eq([/test\/check\.js runs here/.test(none.stdout), /reuses/.test(green.stdout)], [true, true], 'and it says which way it went');
  } finally {
    if (server.listening) server.close();
  }
}

function workflow(root, eq) {
  const yml = fs.readFileSync(path.join(root, '.github', 'workflows', 'release.yml'), 'utf8');
  const job = (yml.split(/\n {2}(?=[\w-]+:\n)/).find((j) => j.startsWith('publish:\n')) || '');
  const steps = job.split(/\n {6}- /).slice(1);
  const at = (re) => steps.findIndex((s) => re.test(s));
  const lookup = at(/\n {8}id: reuse\n/);
  const suite = at(/^name: node test\/check\.js\n/);
  const look = steps[lookup] || '';
  eq([/\n {6}actions: read\n/.test(job.split(/\n {4}steps:\n/)[0]), lookup > at(/uses: actions\/setup-node@/), lookup < suite,
    (/\n {8}run: ([^\n]+)/.exec(look) || [])[1], /\n {8}env:\n {10}GITHUB_TOKEN: \$\{\{ github\.token \}\}\n/.test(look)],
  [true, true, true, 'node .github/check-reuse.js', true],
  'release.yml\'s publish job may read the repository\'s runs, and looks for check.yml\'s result with the job\'s token before the suite');
  eq([(/\n {8}if: ([^\n]+)/.exec(steps[suite] || '') || [])[1],
    [/^name: Package\n/, /^name: Publish to the Visual Studio Marketplace\n/, /^name: Publish to Open VSX\n/].map((re) => /\n {8}if:/.test(steps[at(re)] || 'missing\n        if: missing'))],
  ["steps.reuse.outputs.reuse != 'true'", [false, false, false]],
  'test/check.js runs in the release only when the lookup found no passed run to reuse, and packing and publishing run either way');
}
