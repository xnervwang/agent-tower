// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The /review and /init commands of a Codex conversation, as Codex's own panel runs them: neither is a request of its
 * own, each is a message with words of Codex's panel.
 *
 * /review asks Codex to review the working tree's changes (no argument) or the changes against a base branch
 * (`/review <branch>`, compared from the merge base of HEAD and that branch): a turn whose text is the panel's review
 * guidelines, the instruction for that target and, after "## My request:", the request in the user's words, sent with
 * turnTrigger code_review and outside plan mode. It runs in the conversation itself, or with the reviewDelivery
 * setting at 'detached' in a new conversation of its own (threadSource code_review), as Codex's chatgpt.reviewDelivery
 * does. The panel shows such a message as the request alone, marked as a review: so does reviewShown().
 *
 * /init asks Codex to write an AGENTS.md for the folder, unless one is there already, which it leaves alone.
 */
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const REVIEW_HEAD = '## Code review guidelines:';
const REQUEST_HEAD = '## My request:';
const GUIDELINES = "# Review Guidelines\n\nYou are acting as a reviewer for a proposed code change made by another engineer.\n\nReview the change and respond in normal Markdown. Do not return JSON, XML, a findings object, or any structured review schema.\n\nWhen feedback should be attached directly to a changed line, emit one `::code-comment{...}` directive for that issue. The directive creates an inline code comment in the review UI; keep the visible response as normal Markdown. Emit no directives when there are no actionable inline comments.\n\nRequired `code-comment` attributes: `title`, `body`, and `file`. Optional attributes: `start`, `end`, and `priority`. Use the shortest useful line range. `file` should be an absolute path or include the workspace folder segment.\n\nFocus on discrete, actionable issues the original author would likely fix if they knew about them. Prefer no issues over speculative or low-signal feedback.\n\nGeneral guidelines for whether to call out an issue:\n\n1. It meaningfully impacts correctness, performance, security, or maintainability.\n2. It is discrete and actionable.\n3. It was introduced by the change under review.\n4. The author would likely fix it once aware.\n5. It does not rely on unstated assumptions about intent.\n6. It identifies the affected behavior clearly rather than speculating broadly.\n\n## Repository Rule Attribution\n\nUse the root and scoped project instruction files applicable to changed files, respecting normal project-document precedence (`AGENTS.override.md`, `AGENTS.md`, then configured fallback filenames) and selecting at most one file per directory. Guidance may use headings, checklists, bullets, tables, or concise prose; do not require formal IDs or schemas. More-specific guidance wins on conflict, and user instructions about review scope or style take precedence.\n\nReview the diff independently and deduplicate findings by changed location and defect/remedy. A finding is rule-supported only when applicable guidance materially contributes repository-specific scope, an invariant, remedy, convention, or confirmation behavior beyond generic correctness advice. Preserve and union rule support when candidates merge, then check every final candidate against the applicable rules. Do not omit ordinary findings or invent findings solely because a rule file exists.\n\nWhen collaboration is available, use at most one focused investigator per applicable rule. For each rule-supported finding, verify the applicable project instruction file that supplies the rule and its smallest supporting line range, then include one compact Markdown or local-file reference in the visible comment body. Do not fabricate citations or add hidden metadata.\n\nWhen you call out an issue, include the relevant file and line or function in prose, explain the scenario where it matters, and keep the explanation concise. Use priority labels such as `[P1]` or `[P2]` only when helpful to communicate severity.\n\nIf there are no actionable issues, say that directly and briefly.";
const UNCOMMITTED = 'Review the current code changes (staged, unstaged, and untracked files) and provide concise, actionable feedback in a normal Markdown response.';
const UNCOMMITTED_ASK = 'Please review my uncommitted changes';
const AGAINST = (branch, sha) => `Review the code changes against the base branch '${branch}'. The merge base commit for this comparison is ${sha}. Run \`git diff ${sha}\` to inspect the changes relative to ${branch}. Provide concise, actionable feedback in a normal Markdown response.`;
const AGAINST_ASK = (from, to) => `Please review changes on ${from} against ${to}`;
const INIT_PROMPT = "Generate a file named AGENTS.md that serves as a contributor guide for this repository.\nYour goal is to produce a clear, concise, and well-structured document with descriptive headings and actionable explanations for each section.\nFollow the outline below, but adapt as needed \u2014 add sections if relevant, and omit those that do not apply to this project.\n\nDocument Requirements\n\n- Title the document \"Repository Guidelines\".\n- Use Markdown headings (#, ##, etc.) for structure.\n- Keep the document concise. 200-400 words is optimal.\n- Keep explanations short, direct, and specific to this repository.\n- Provide examples where helpful (commands, directory paths, naming patterns).\n- Maintain a professional, instructional tone.\n\nRecommended Sections\n\nProject Structure & Module Organization\n\n- Outline the project structure, including where the source code, tests, and assets are located.\n\nBuild, Test, and Development Commands\n\n- List key commands for building, testing, and running locally (e.g., npm test, make build).\n- Briefly explain what each command does.\n\nCoding Style & Naming Conventions\n\n- Specify indentation rules, language-specific style preferences, and naming patterns.\n- Include any formatting or linting tools used.\n\nTesting Guidelines\n\n- Identify testing frameworks and coverage requirements.\n- State test naming conventions and how to run tests.\n\nCommit & Pull Request Guidelines\n\n- Summarize commit message conventions found in the project\u2019s Git history.\n- Outline pull request requirements (descriptions, linked issues, screenshots, etc.).\n\n(Optional) Add other sections if relevant, such as Security & Configuration Tips, Architecture Overview, or Agent-Specific Instructions.\n";
const INIT_EXISTS = 'AGENTS.md already exists here. Skipping /init to avoid overwriting it';

/* The text of a review message: the guidelines, the instruction and the request. */
const reviewText = (instruction, ask) => [REVIEW_HEAD, GUIDELINES, instruction, REQUEST_HEAD, ask].join('\n');

const run = (cwd, args) => new Promise((resolve) => {
  execFile('git', ['-C', cwd, ...args], { timeout: 15000, windowsHide: true }, (err, stdout) => resolve(err ? null : String(stdout || '').trim()));
});

/*
 * The review that `/review <arg>` asks for in folder `cwd`: Promise of { text, ask }, text the whole message and ask the
 * request as the user sees it, or of { error } with a sentence for the user. A base branch is looked for as given and
 * then on origin, as Codex's panel tries the remote's.
 */
async function reviewOf(cwd, arg) {
  const branch = String(arg || '').trim();
  if (!branch) return { text: reviewText(UNCOMMITTED, UNCOMMITTED_ASK), ask: UNCOMMITTED_ASK };
  let sha = null;
  for (const ref of branch.includes('/') ? [branch] : [branch, `origin/${branch}`]) {
    sha = await run(cwd, ['merge-base', 'HEAD', ref]);
    if (sha) break;
  }
  if (!sha) return { error: `Failed to resolve a merge base between HEAD and ${branch}.` };
  const from = (await run(cwd, ['rev-parse', '--abbrev-ref', 'HEAD'])) || 'HEAD';
  const ask = AGAINST_ASK(from === 'HEAD' ? 'HEAD' : from, branch);
  return { text: reviewText(AGAINST(branch, sha), ask), ask };
}

/* A user message's text as Codex's panel shows a review's: the request after the last "## My request:", and that it
   is a review; null for any other message. */
function reviewShown(text) {
  const t = String(text || '');
  if (!t.startsWith(REVIEW_HEAD)) return null;
  const at = t.lastIndexOf(REQUEST_HEAD);
  return { text: at >= 0 ? t.slice(at + REQUEST_HEAD.length).trim() : t, review: true };
}

/* The title of a thread Codex has no name for, from its first message (`preview`): a review's is its request, as
   Codex's panel names a conversation begun with /review; any other is the message as it is. */
function previewTitle(preview) {
  const r = reviewShown(preview);
  return r ? r.text : String(preview || '');
}

/* A replay with each review message shown as Codex's panel shows it. */
function markReviews(events) {
  return events.map((ev) => {
    if (ev.type !== 'userMessage' || ev.synthetic) return ev;
    const r = reviewShown(ev.text);
    return r ? { ...ev, ...r } : ev;
  });
}

/* Whether `dir` holds a repository's .git as git finds one: a folder with HEAD in it, or a file naming the folder
   (a linked working tree's). */
function gitAt(dir) {
  const g = path.join(dir, '.git');
  let st;
  try { st = fs.statSync(g); } catch (_) { return false; }
  if (st.isDirectory()) return fs.existsSync(path.join(g, 'HEAD'));
  try { return /^gitdir:/.test(fs.readFileSync(g, 'utf8')); } catch (_) { return false; }
}
/* Whether folder `cwd` is in a git repository at time `now`. An answer is kept a few seconds, as the page asks for the
   commands each time it draws them; after that the folder is looked at again, since an engine runs for hours and a
   folder can become a repository (git init, a clone) or stop being one meanwhile, and Codex's panel offers /review
   as the folder is. */
const REPO_KEPT_MS = 5000;
const REPOS_KEPT = 200;
const repos = new Map();
function inRepository(cwd, now = Date.now()) {
  const start = String(cwd || '');
  if (!start) return false;
  const had = repos.get(start);
  if (had && now - had.at >= 0 && now - had.at < REPO_KEPT_MS) return had.found;
  let found = false;
  for (let dir = path.resolve(start); ; dir = path.dirname(dir)) {
    if (gitAt(dir)) { found = true; break; }
    if (path.dirname(dir) === dir) break;
  }
  repos.delete(start);
  repos.set(start, { found, at: now });
  while (repos.size > REPOS_KEPT) repos.delete(repos.keys().next().value);
  return found;
}
/* Drops the answer kept for folder `cwd`, so that the next inRepository looks at the folder again: the page's / menu
   asks as it opens, and Codex's panel offers /review as soon as git init makes the folder a repository. */
function forgetRepository(cwd) { repos.delete(String(cwd || '')); }

/* Whether /init is offered in folder `cwd`: a folder of a project, not the root or the home folder. On Windows a root is
   a drive's or a share's, and folders are compared without case: VS Code writes a drive letter in lower case, the
   system the home folder's in capitals. */
const initOffered = (cwd, home = '', platform = process.platform) => {
  const c = String(cwd || '');
  if (!c || c === '/' || c === '~') return false;
  const P = platform === 'win32' ? path.win32 : path.posix;
  const key = (d) => (platform === 'win32' ? P.resolve(d).toLowerCase() : P.resolve(d));
  const at = P.resolve(c);
  if (P.parse(at).root === at) return false;
  return !home || key(c) !== key(home);
};

/* Whether `cwd` already has an AGENTS.md, which /init then leaves alone. */
const hasAgentsFile = (cwd) => { try { return fs.existsSync(path.join(String(cwd), 'AGENTS.md')); } catch (_) { return false; } };

module.exports = { reviewOf, reviewShown, previewTitle, markReviews, inRepository, forgetRepository, REPO_KEPT_MS, initOffered, hasAgentsFile, INIT_PROMPT, INIT_EXISTS, REVIEW_HEAD, REQUEST_HEAD, UNCOMMITTED_ASK };
