// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Usage (in a workflow): node .github/check-reuse.js
 *
 * Says whether the commit a release is made from already passed check.yml on main, so that release.yml need not run
 * test/check.js on it again. It asks GitHub's API (GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_SHA, with GITHUB_TOKEN,
 * which needs `actions: read`) for check.yml's runs on main for that commit, and reuses the last one that finished when
 * it passed: pushed to main or run there by hand, in this repository and not a fork's. It writes reuse=true or
 * reuse=false to GITHUB_OUTPUT and says why. A run not finished yet, one that failed or was cancelled, none at all, or
 * an answer it cannot read all give reuse=false, and test/check.js then runs in the release as it always did. Always
 * exits 0.
 */
const fs = require('fs');

const WORKFLOW = 'check.yml';
const EVENTS = ['push', 'workflow_dispatch'];

/** Whether the runs of check.yml `runs` (as GitHub lists them) hold a passed one to reuse for `sha` in `repository`:
    { reuse, run, why }. */
function decide(runs, { sha, repository }) {
  const mine = (runs || []).filter((r) => r && r.head_sha === sha && r.head_branch === 'main' && EVENTS.includes(r.event)
    && (!r.head_repository || r.head_repository.full_name === repository));
  if (!mine.length) return { reuse: false, run: null, why: `${WORKFLOW} has no run on main for ${sha}` };
  const done = mine.filter((r) => r.status === 'completed');
  if (!done.length) return { reuse: false, run: mine[0], why: `${WORKFLOW}'s run on main for ${sha} has not finished (${mine[0].html_url})` };
  const last = done.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || (b.run_number || 0) - (a.run_number || 0) || (b.id || 0) - (a.id || 0))[0];
  if (last.conclusion !== 'success') return { reuse: false, run: last, why: `${WORKFLOW}'s last finished run on main for ${sha} ended in ${last.conclusion} (${last.html_url})` };
  return { reuse: true, run: last, why: `${WORKFLOW} passed on main for ${sha} (${last.html_url})` };
}

async function main() {
  const api = (process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, '');
  const repository = process.env.GITHUB_REPOSITORY || '';
  const sha = process.env.GITHUB_SHA || '';
  let result;
  try {
    if (!repository || !sha) throw new Error('GITHUB_REPOSITORY and GITHUB_SHA are not both set');
    const url = `${api}/repos/${repository}/actions/workflows/${WORKFLOW}/runs?head_sha=${sha}&branch=main&per_page=100`;
    const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'check-reuse' };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    const body = await res.json();
    if (!body || !Array.isArray(body.workflow_runs)) throw new Error('the answer has no list of runs');
    result = decide(body.workflow_runs, { sha, repository });
  } catch (e) {
    result = { reuse: false, run: null, why: `the runs of ${WORKFLOW} could not be read: ${e && e.message || e}` };
  }
  console.log(result.reuse ? `The release reuses that result: ${result.why}.` : `test/check.js runs here: ${result.why}.`);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `reuse=${result.reuse}\n`);
}

module.exports = { decide };

if (require.main === module) main().catch((e) => { console.log(`test/check.js runs here: ${e && e.message || e}`); });
