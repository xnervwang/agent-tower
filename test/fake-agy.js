// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A stand-in for agy, the command line of Google Antigravity, for the Antigravity engine's checks: `--version` prints
 * 1.5.32, and `acp` speaks the Agent Client Protocol over its standard input and output, answering initialize as agy
 * 1.5.32 does before a sign-in (INITIALIZE_RESULT). A channel runs it as `node test/fake-agy.js`. Other arguments
 * fail, but for `--fake-version=<x.y.z>` before them, as a channel's own arguments go, which makes `--version` print
 * that version instead. Its answers to session/new, session/load and session/fork carry what agy 1.6's do: the models,
 * one for each thinking level (models), the modes (modes), the config options and its _meta (sessionState).
 *
 * `mcp list` prints made-up MCP servers of its global configuration, one a line (MCP_SERVERS): agy 1.6.1 lists only
 * ~/.gemini/config/mcp_config.json there, not a workspace's or a plugin's servers. The format of each line is made
 * up. FAKE_AGY_MCP=fail makes it write an error to its standard error and exit 1, FAKE_AGY_MCP=hang print nothing and
 * never exit. `plugin list --json` prints the plugins as agy 1.6.1 does, a JSON list of { name, enabled, version,
 * path, skills, mcpServers, hooks }: FAKE_AGY_PLUGINS, a JSON list, or PLUGINS, whose agent-work-plan is in the
 * plugins folder of the home it runs with (HOME, USERPROFILE on Windows); FAKE_AGY_PLUGINS=fail makes it exit 1 with
 * an error on its standard error. From 1.6.2 on (`--fake-version`), a plugin with hooks that FAKE_AGY_REVIEWED does not
 * name is listed with `enabled` false, as agy keeps such a plugin off until the user reviews its hooks in /plugin
 * (Antigravity's CLI changelog, 1.6.2); how agy records a review is not documented, so FAKE_AGY_REVIEWED stands in
 * for it.
 *
 * `login --status` answers as agy 1.6 does: signed in, it prints the made-up account (SIGNED_IN_AS) and exits 0;
 * with FAKE_AGY_SIGNED_IN=0 it writes agy's "not signed in" error to its standard error and exits 1.
 * FAKE_AGY_LOGIN=hang makes it print nothing and never exit.
 *
 * `conversations clean <id>... --yes` deletes saved conversations as agy 1.5.19 and later do: each id, whole or an
 * unambiguous prefix, goes from FAKE_AGY_STATE and its files from FAKE_AGY_DATA's conversations/ folder, and it exits 0;
 * one FAKE_AGY_ACTIVE names is skipped as open in another Antigravity process, also with exit 0, as agy leaves one so
 * open. An id it keeps no conversation of, no id at all, or no --yes (it never runs in a terminal) exits 1 with an error
 * and deletes nothing. A version before 1.5.19 (`--fake-version`) has no `conversations` command and exits 1. What it
 * prints is made up (CLEAN_SAID).
 *
 * While a stand-in `acp` has a conversation open (from session/new, session/load, session/resume, session/fork or a
 * prompt) it marks it active in FAKE_AGY_DATA's summaries.json, a made-up file in place of agy's summary database, and
 * takes the mark off FAKE_AGY_RELEASE_MS after session/close (at once when not set; never when negative), and at once
 * when its input ends. From 1.6.7 on, `conversations clean` also skips a conversation so marked, as agy 1.6.7 skips one
 * its summary database marks active (the changelog), with exit code FAKE_AGY_SKIP_EXIT (0 when not set). How long agy
 * keeps the mark after session/close is not documented. `conversations list [--limit <n>]` prints the table agy 1.5.19
 * and later print (https://antigravity.google/docs/cli/conversations/), every conversation's STATUS active when
 * FAKE_AGY_ACTIVE names it or it is marked active, idle otherwise; its sizes and the line above the table are made up.
 *
 * `usage` prints the account's quota as agy 1.5.22 and later do: one line a limit, the group, the limit's name, the
 * share left and when it resets, tab-separated; `usage --json` the answer agy 1.6.7 prints (usageAnswer), which has
 * the same lines as its `response`. A version before 1.5.22 (`--fake-version`) has no `usage` command and exits 1.
 * The groups are FAKE_AGY_USAGE, a JSON list of { name, description, buckets: [{ id, name, window, remaining_fraction,
 * reset_time }] }, or with a leading @ the file that holds that list, read at each run (USAGE_GROUPS when not set);
 * FAKE_AGY_USAGE=fail makes it exit 1 with an error on its standard error, FAKE_AGY_USAGE=hang print nothing and
 * never exit. FAKE_AGY_USAGE_STATUS is the answer's status (SUCCESS when not set). FAKE_AGY_USAGE_RUNS=<file> gets a
 * line for each run, its process id and its arguments as JSON.
 *
 * Its environment picks what it plays:
 *   FAKE_AGY_SIGNED_IN=0   every session request answers -32000 "Authentication required", as agy does before a sign-in,
 *                         and `login --status` says it is not signed in
 *   FAKE_AGY_SESSIONS=<n>  n saved conversations, one turn each, in FAKE_AGY_CWD (/work/project when not set)
 *   FAKE_AGY_PAGE=<n>      session/list gives n rows a page, with a cursor to the next (50 when not set)
 *   FAKE_AGY_TURN=<kind>   what a prompt does when its first word names no kind (text when not set)
 *   FAKE_AGY_STATE=<file>  the conversations, kept in the file after each change, for a stand-in started again
 *   FAKE_AGY_DATA=<folder> agy's data folder (~/.gemini/antigravity-cli): each conversation kept is written there as
 *                         conversations/<id>.db, as agy saves one, and `conversations clean` removes it (none written
 *                         when not set)
 *   FAKE_AGY_ACTIVE=<ids>  the conversation ids, comma-separated, that `conversations clean` takes as open elsewhere
 *   FAKE_AGY_RELEASE_MS=<n>  how long the active mark stays after session/close (see above)
 *   FAKE_AGY_SKIP_EXIT=<n>   the exit code of a 1.6.7 `conversations clean` that skipped a conversation marked active
 *   FAKE_AGY_REVIEWED=<names>  the plugins, comma-separated, whose hooks count as reviewed from 1.6.2 on
 *   FAKE_AGY_LOG=<file>    each line it reads, appended to the file
 *   FAKE_AGY_COMMANDS=<json>  the commands it lists once a conversation opens (available_commands_update), a JSON list
 *                         of { name, description }; [] lists none and sends no update (COMMANDS when not set)
 *   FAKE_AGY_FIRST=<n>     the number of the first conversation it makes, in its id (idOf), so that stand-ins started
 *                         one after another with no state file make no id twice (1 when not set)
 *   FAKE_AGY_PID=<file>    its process id, written to the file as it starts (`node test/fake-agy.js acp` only)
 *   FAKE_AGY_CLOCK=1       a conversation it makes, and one a turn ends in, is dated by the clock, as agy dates them;
 *                         without it, and always for the FAKE_AGY_SESSIONS ones, the made-up dates a minute apart from
 *                         EPOCH. Those are a year old, which a session list archives as inactive while its row is not
 *                         yet known as open in a tab
 *
 * A prompt's first word names what its turn does:
 *   text        replies "you said <text>"
 *   tools       a thought, a read of a file and a reply, then the turn's usage
 *   skill       reads the SKILL.md of the skill the next word names (release-notes when none) in ~/.agents/skills, as agy
 *               loads a skill whose description matches the task (a call of kind read titled Read SKILL.md, the file's
 *               path as `path`), then replies "following <skill>"
 *   skills      reads the SKILL.md of each skill the words after it name, up to a word ending in a colon, in
 *               ~/.agents/skills, as `skill` reads one, then a.js of the conversation's folder, and replies "used
 *               <skills>"
 *   permission  asks permission to run a command, then says "allowed" or "denied" as answered; once denied it waits
 *               a second for a prompt to join the turn, as one the user sends with the answer does
 *   edit        asks permission to edit a.js in the conversation's folder (a call of kind edit with its diff), then
 *               says "edited" or "not edited" as answered, waiting a second once denied as permission does
 *   write       the same for a new file, new.txt (its diff has no old text), saying "written" or "not written"
 *   form        asks for a colour with a form (elicitation/create), then says the colour, or "no answer" when the form
 *               is declined; a cancelled form ends the turn as cancelled
 *   steer       says "working." and waits for the conversation's next prompt
 *   hold        waits for session/cancel
 *   stuck       says "working." and never ends, session/cancel included, as an agy that does not stop a turn
 *   mode        replies "in mode <the mode the turn runs in>"
 *   run         runs the rest of the prompt as a shell command, as agy's run_command does: a call named run_command of
 *               kind execute with the command as CommandLine, run by /bin/sh -c (PowerShell's -Command on Windows) in
 *               the conversation's folder with ANTIGRAVITY_CONVERSATION_ID set to the conversation's id; the call
 *               shows what the command printed, and the reply is that output
 * A prompt that comes while a turn runs joins that turn, as agy takes it: the turn says "noted: <its text>" before it
 * ends, and answers every prompt it took then. session/cancel ends the turn that runs as cancelled.
 *
 * serve({ input, output, env, store }) plays the same over two streams in the calling process; `store`, a Map, is where
 * the conversations are kept, shared by stand-ins started one after another.
 */
const fs = require('fs');

const VERSION = '1.5.32';
const INITIALIZE_RESULT = Object.freeze({
  protocolVersion: 1,
  agentCapabilities: {
    loadSession: true,
    load_session: true,
    promptCapabilities: { image: true, audio: true, embeddedContext: true },
    sessionCapabilities: { resume: {}, close: {}, load: {}, list: {}, additionalDirectories: {}, fork: {} },
    session_capabilities: { resume: {}, close: {}, load: {}, list: {}, additionalDirectories: {}, fork: {} },
    mcpCapabilities: { http: true },
    mcp_capabilities: { http: true },
    auth: { logout: {} },
    _meta: { antigravity: { tier: true, systemPrompt: { append: true }, autoReview: true, turnUsage: true } },
  },
  agentInfo: { name: 'Antigravity ACP Server', version: VERSION },
  authMethods: [
    { id: 'oauth-personal', name: 'Continue with Google', description: 'Log in with your Google account' },
    { id: 'gemini-api-key', name: 'Gemini API key', description: 'Use an API key with Gemini Developer API' },
    { id: 'agent-platform', name: 'Gemini Enterprise Agent Platform', description: 'Use Gemini Enterprise Agent Platform (formerly Vertex AI) with Application Default Credentials' },
  ],
});
const AUTH_REQUIRED = Object.freeze({ code: -32000, message: 'Authentication required' });
const SIGNED_IN_ONLY = new Set(['session/new', 'session/list', 'session/load', 'session/resume', 'session/prompt', 'session/fork', 'session/set_config_option']);
const KINDS = new Set(['text', 'tools', 'skill', 'skills', 'permission', 'edit', 'write', 'form', 'steer', 'hold', 'stuck', 'mode', 'run']);
const COMMANDS = Object.freeze([{ name: 'help', description: 'Show what agy can do' }]);
/* What `mcp list` prints: made-up names and addresses. */
const MCP_SERVERS = Object.freeze(['docs-search  http  enabled  https://docs.example/mcp', 'notes  stdio  disabled  node notes-server.js']);
/* What `plugin list --json` gives: Agent Tower's plugin, and a made-up one that is turned off. */
const PLUGINS = Object.freeze([
  { name: 'agent-work-plan', enabled: true, version: '1.0.0', path: '/home/tester/.gemini/config/plugins/agent-work-plan', skills: ['maintain', 'messages', 'supervisor'], mcpServers: ['work_plan'], hooks: ['agent-work-plan'] },
  { name: 'notes-kit', enabled: false, version: '0.2.0', path: '/home/tester/.gemini/config/plugins/notes-kit', skills: [], mcpServers: ['notes-index'], hooks: [] },
]);
/* What `login --status` prints: a made-up account, signed in as agy 1.6 prints it, or agy's error before a sign-in. */
const SIGNED_IN_AS = 'Signed in as tester@example.com (Google OAuth).';
const NOT_SIGNED_IN = "Error: not signed in; run 'agy login' to sign in";
/* The made-up conversations are dated a minute apart from here, the newest last. */
const EPOCH = Date.parse('2026-01-01T00:00:00.000Z');

/* A made-up UUID of version 4 for conversation `n`. */
const idOf = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/* What `conversations clean` prints: made-up lines. */
const CLEAN_SAID = Object.freeze({
  deleted: (n) => `Deleted ${n} conversation(s).`,
  skipped: (id) => `Skipped ${id}: it is open in another Antigravity process.`,
  marked: (id) => `Skipped ${id}: it is marked active.`,
  none: (id) => `Error: no saved conversation matches "${id}"`,
  noIds: 'Error: pass at least one rule filter (--older-than, --keep-recent, --min-size) or one or more conversation IDs',
  noYes: 'Error: refusing to delete conversations without confirmation in a non-interactive shell; pass --yes or --dry-run',
  unknown: 'Error: unknown command "conversations" for "agy"',
});
/* The first version with `conversations clean` and `conversations list` (Antigravity's CLI changelog, 1.5.19). */
const CLEAN_FROM = [1, 5, 19];
/* The first version whose `conversations clean` skips a conversation marked active in the summary database (1.6.7). */
const SKIPS_MARKED_FROM = [1, 6, 7];
/* The first version that keeps a plugin with hooks off until its hooks are reviewed (1.6.2). */
const REVIEW_FROM = [1, 6, 2];
/* The made-up file in agy's data folder in place of its summary database: { active: { <id>: true } }. */
const SUMMARIES = 'summaries.json';

/* Whether version `version` (x.y.z) is `from` ([x, y, z]) or later. */
function atLeast(version, from) {
  const v = String(version).split('.').map(Number);
  const at = from.findIndex((n, i) => n !== v[i]);
  return at < 0 || v[at] > from[at];
}

/* The ids the summaries file in agy's data folder `dir` marks active. */
function markedActive(dir) {
  if (!dir) return [];
  try {
    const s = JSON.parse(fs.readFileSync(require('path').join(dir, SUMMARIES), 'utf8'));
    return s && s.active && typeof s.active === 'object' ? Object.keys(s.active) : [];
  } catch (_) { return []; }
}
/* Marks conversation `id` active (`on`) or not in the summaries file in `dir`; nothing without `dir`. */
function markActive(dir, id, on) {
  if (!dir) return;
  const path = require('path');
  const file = path.join(dir, SUMMARIES);
  let s = {};
  try { s = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (_) { s = {}; }
  const active = s.active && typeof s.active === 'object' ? s.active : {};
  if (on === !!active[id]) return;
  if (on) active[id] = true; else delete active[id];
  try {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${file}.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ ...s, active }));
    fs.renameSync(tmp, file);
  } catch (_) { /* not marked */ }
}

/* Writes conversations/<id>.db in agy's data folder `dir` for each of `ids` that has none, as agy saves a conversation;
   nothing without `dir`. */
function saveFiles(dir, ids) {
  if (!dir) return;
  const folder = require('path').join(dir, 'conversations');
  try { fs.mkdirSync(folder, { recursive: true }); } catch (_) { return; }
  for (const id of ids) {
    const f = require('path').join(folder, `${id}.db`);
    try { if (!fs.existsSync(f)) fs.writeFileSync(f, 'made-up conversation\n'); } catch (_) { /* not written */ }
  }
}

/* `conversations clean` with `args` (what follows `clean`) as the head of the file says, for agy `version`:
   { code, out, err }. */
function clean(args, env, version) {
  if (!atLeast(version, CLEAN_FROM)) return { code: 1, out: '', err: CLEAN_SAID.unknown };
  const ids = args.filter((a) => !a.startsWith('-'));
  if (!ids.length) return { code: 1, out: '', err: CLEAN_SAID.noIds };
  if (!args.includes('--yes') && !args.includes('-y') && !args.includes('--dry-run')) return { code: 1, out: '', err: CLEAN_SAID.noYes };
  const stateFile = env.FAKE_AGY_STATE || '';
  let kept = {};
  try { kept = JSON.parse(fs.readFileSync(stateFile, 'utf8')) || {}; } catch (_) { kept = {}; }
  const folder = env.FAKE_AGY_DATA ? require('path').join(env.FAKE_AGY_DATA, 'conversations') : '';
  let files = [];
  try { files = folder ? fs.readdirSync(folder) : []; } catch (_) { files = []; }
  const known = [...new Set([...Object.keys(kept), ...files.map((f) => f.replace(/\..*$/, ''))])];
  const picked = [];
  for (const id of ids) {
    const m = known.filter((k) => k.startsWith(id));
    if (m.length !== 1) return { code: 1, out: '', err: CLEAN_SAID.none(id) };
    picked.push(m[0]);
  }
  const active = String(env.FAKE_AGY_ACTIVE || '').split(',').filter(Boolean);
  const marked = atLeast(version, SKIPS_MARKED_FROM) ? markedActive(env.FAKE_AGY_DATA) : [];
  const out = [];
  let n = 0;
  let skippedMarked = false;
  for (const id of picked) {
    if (active.includes(id)) { out.push(CLEAN_SAID.skipped(id)); continue; }
    if (marked.includes(id)) { out.push(CLEAN_SAID.marked(id)); skippedMarked = true; continue; }
    if (args.includes('--dry-run')) continue;
    delete kept[id];
    for (const f of files) if (f === id || f.startsWith(`${id}.`)) { try { fs.unlinkSync(require('path').join(folder, f)); } catch (_) { /* gone */ } }
    n += 1;
  }
  if (stateFile && n) { try { fs.writeFileSync(stateFile, JSON.stringify(kept)); } catch (_) { /* not kept */ } }
  out.push(CLEAN_SAID.deleted(n));
  return { code: skippedMarked ? Math.max(0, Math.floor(Number(env.FAKE_AGY_SKIP_EXIT)) || 0) : 0, out: out.join('\n'), err: '' };
}

/* `conversations list` with `args` (what follows `list`) for agy `version`, as the head of the file says:
   { code, out, err }. */
function list(args, env, version) {
  if (!atLeast(version, CLEAN_FROM)) return { code: 1, out: '', err: CLEAN_SAID.unknown };
  const path = require('path');
  const at = args.indexOf('--limit');
  const limit = at >= 0 ? Math.max(0, Math.floor(Number(args[at + 1])) || 0) : 20;
  let kept = {};
  try { kept = JSON.parse(fs.readFileSync(env.FAKE_AGY_STATE || '', 'utf8')) || {}; } catch (_) { kept = {}; }
  const folder = env.FAKE_AGY_DATA ? path.join(env.FAKE_AGY_DATA, 'conversations') : '';
  let files = [];
  try { files = folder ? fs.readdirSync(folder) : []; } catch (_) { files = []; }
  const ids = [...new Set([...Object.keys(kept), ...files.map((f) => f.replace(/\..*$/, ''))])];
  const open = new Set([...String(env.FAKE_AGY_ACTIVE || '').split(',').filter(Boolean), ...markedActive(env.FAKE_AGY_DATA)]);
  const rows = ids.map((id) => {
    const at1 = Date.parse((kept[id] && kept[id].updatedAt) || '') || EPOCH;
    const stamp = new Date(at1).toISOString().replace('T', ' ').slice(0, 16);
    return `${id}  0.1 MB  ${stamp}  ${open.has(id) ? 'active' : 'idle  '}  ${(kept[id] && kept[id].title) || '(untitled)'}`;
  });
  const shown = limit ? rows.slice(0, limit) : rows;
  return { code: 0, out: [`Saved conversations: ${ids.length}`, '', 'ID                                    SIZE    MODIFIED          STATUS  TITLE', ...shown].join('\n'), err: '' };
}

/* What `plugin list --json` gives for agy `version`, as the head of the file says. */
function pluginList(env, version) {
  let given = null;
  if (env.FAKE_AGY_PLUGINS) { try { given = JSON.parse(env.FAKE_AGY_PLUGINS); } catch (_) { given = null; } }
  const home = (process.platform === 'win32' ? env.USERPROFILE : env.HOME) || '';
  const own = home ? require('path').join(home, '.gemini', 'config', 'plugins', 'agent-work-plan') : PLUGINS[0].path;
  const rows = Array.isArray(given) ? given : PLUGINS.map((p) => (p.name === 'agent-work-plan' ? { ...p, path: own } : { ...p }));
  if (!atLeast(version, REVIEW_FROM)) return rows;
  const reviewed = String(env.FAKE_AGY_REVIEWED || '').split(',').filter(Boolean);
  return rows.map((p) => (p && Array.isArray(p.hooks) && p.hooks.length && !reviewed.includes(p.name) ? { ...p, enabled: false } : p));
}

/* The first version with `usage` (Antigravity's CLI changelog, 1.5.22). */
const USAGE_FROM = [1, 5, 22];
const USAGE_UNKNOWN = 'Error: unknown command "usage" for "agy"';
/* What `usage` reports when FAKE_AGY_USAGE is not set: one group of the stand-in's models with a weekly limit, all of
   it left, resetting a week after the run. */
const USAGE_GROUPS = () => [{ name: 'Gemini Models', description: 'Models within this group: Gemini Pro, Gemini Flash',
  buckets: [{ id: 'gemini-weekly', name: 'Weekly Limit Remaining', window: 'weekly', remaining_fraction: 1,
    reset_time: new Date(Date.now() + 7 * 86400e3).toISOString().replace(/\.\d+Z$/, 'Z') }] }];
/* The answer's description of the groups: made up. */
const USAGE_ABOUT = 'Within each group, models share a weekly limit.';

/* What `usage` with `args` (what follows `usage`) does for agy `version`, as the head of the file says:
   { code, out, err, hang }. */
function usageAnswer(args, env, version) {
  if (env.FAKE_AGY_USAGE_RUNS) { try { fs.appendFileSync(env.FAKE_AGY_USAGE_RUNS, `${JSON.stringify({ pid: process.pid, args })}\n`); } catch (_) { /* not noted */ } }
  if (!atLeast(version, USAGE_FROM)) return { code: 1, out: '', err: USAGE_UNKNOWN };
  const given = String(env.FAKE_AGY_USAGE || '');
  if (given === 'hang') return { hang: true };
  if (given === 'fail') return { code: 1, out: '', err: 'Error: the quota could not be read' };
  let groups = USAGE_GROUPS();
  if (given) {
    let text = given;
    if (given.startsWith('@')) { try { text = fs.readFileSync(given.slice(1), 'utf8'); } catch (_) { text = '[]'; } }
    try { groups = JSON.parse(text); } catch (_) { groups = []; }
  }
  const lines = [];
  for (const g of Array.isArray(groups) ? groups : []) {
    for (const b of g && Array.isArray(g.buckets) ? g.buckets : []) {
      lines.push([g.name, b && b.name, `${Math.round(Number(b && b.remaining_fraction) * 100)}%`, b && b.reset_time].join('\t'));
    }
  }
  const response = lines.length ? `${lines.join('\n')}\n` : '';
  if (!args.includes('--json')) return { code: 0, out: response.replace(/\n$/, ''), err: '' };
  return { code: 0, err: '', out: JSON.stringify({ conversation_id: '', status: env.FAKE_AGY_USAGE_STATUS || 'SUCCESS', response, duration_seconds: 0, num_turns: 0,
    usage: { input_tokens: 0, output_tokens: 0, thinking_tokens: 0, cache_read_tokens: 0, total_tokens: 0 },
    command: { name: 'usage', data: { description: USAGE_ABOUT, groups } } }) };
}

/* agy's modes and thinking levels, as agy 1.6 offers them. */
const MODES = Object.freeze([
  { value: 'default', name: 'Default', description: 'Ask before edits and commands, per your permission settings.' },
  { value: 'accept-edits', name: 'Accept edits', description: 'Approve file edits in the workspace without asking.' },
  { value: 'auto', name: 'Auto', description: 'Approve edits and safe commands; ask before irreversible actions.' },
  { value: 'plan', name: 'Plan', description: 'Plan carefully before executing a task.' },
]);
const LEVELS = Object.freeze([{ value: 'low', name: 'Low' }, { value: 'medium', name: 'Medium' }, { value: 'high', name: 'High' }, { value: 'xhigh', name: 'Extra' }]);
const MODELS = Object.freeze([{ value: 'gemini-pro', name: 'Gemini Pro' }, { value: 'gemini-flash', name: 'Gemini Flash', description: 'Faster answers' }]);

function configOptions(s) {
  return [
    { id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: s.model, options: MODELS.map((m) => ({ ...m })) },
    { id: 'thought_level', name: 'Thinking Level', category: 'thought_level', type: 'select', currentValue: s.thought, options: LEVELS.map((l) => ({ ...l })) },
    { id: 'mode', name: 'Mode', category: 'mode', type: 'select', currentValue: s.mode, options: MODES.map((m) => ({ ...m })) },
  ];
}

/* What agy's answer to session/new, session/load and session/fork carries about session `s`, as agy 1.6 sends it: the
   models with each thinking level (models), the modes (modes), the config options, and its _meta. */
function sessionState(s) {
  return {
    models: { availableModels: MODELS.flatMap((m) => LEVELS.map((l) => ({ modelId: `${m.value}-${l.value}`, name: `${m.name} (${l.name})` }))),
      currentModelId: `${s.model}-${s.thought}` },
    modes: { currentModeId: s.mode, availableModes: MODES.map((m) => ({ id: m.value, name: m.name, description: m.description })) },
    configOptions: configOptions(s),
    _meta: { antigravity: { tier: { name: 'Test Quota', id: 'test-tier' } } },
  };
}

function serve({ input, output, env = {}, store, onEnd = () => {} }) {
  const stateFile = env.FAKE_AGY_STATE || '';
  const signedIn = env.FAKE_AGY_SIGNED_IN !== '0';
  const pageSize = Math.max(1, Number(env.FAKE_AGY_PAGE) || 50);
  const defaultKind = KINDS.has(env.FAKE_AGY_TURN) ? env.FAKE_AGY_TURN : 'text';
  let commands = COMMANDS;
  if (env.FAKE_AGY_COMMANDS) { try { const c = JSON.parse(env.FAKE_AGY_COMMANDS); if (Array.isArray(c)) commands = c; } catch (_) { /* COMMANDS */ } }
  const received = [];
  const sessions = store instanceof Map ? store : new Map();
  if (stateFile) {
    try { for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(stateFile, 'utf8')))) sessions.set(k, v); } catch (_) { /* none yet */ }
  }
  let made = sessions.size;
  const first = Math.max(1, Math.floor(Number(env.FAKE_AGY_FIRST)) || 1);
  /* Set once the saved conversations are made, so that only the ones made after are dated by the clock. */
  let live = false;
  const clock = env.FAKE_AGY_CLOCK === '1';
  const newSession = (cwd, dirs, title = '') => {
    made += 1;
    const at = clock && live ? new Date() : new Date(EPOCH + made * 60000);
    const s = { id: idOf(made + first - 1), cwd, dirs, title, updatedAt: at.toISOString(), model: 'gemini-pro', thought: 'high', mode: 'default', turns: [] };
    sessions.set(s.id, s);
    return s;
  };
  const wanted = Number(env.FAKE_AGY_SESSIONS) || 0;
  while (sessions.size < wanted) {
    const i = sessions.size + 1;
    const s = newSession(env.FAKE_AGY_CWD || '/work/project', [], `Saved conversation ${i}`);
    s.turns.push({ user: `question ${i}`, updates: [
      { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: `thinking about ${i}` } },
      { sessionUpdate: 'tool_call', toolCallId: `call_saved_${i}`, title: 'Read notes.txt', kind: 'read', status: 'completed', rawInput: { path: '/work/project/notes.txt' },
        content: [{ type: 'content', content: { type: 'text', text: 'notes' } }] },
      { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: `answer ${i}` } },
    ] });
  }
  live = true;
  /* The ids this stand-in has seen in the state file or written there. One gone from the file since, which
     `conversations clean` took out, is gone here too, unless a turn of it runs, as agy reads its saved conversations
     from disk (sync()). */
  const written = new Set(stateFile ? sessions.keys() : []);
  const sync = () => {
    if (!stateFile) return;
    let onDisk;
    try { onDisk = JSON.parse(fs.readFileSync(stateFile, 'utf8')) || {}; } catch (_) { return; }
    for (const id of [...sessions.keys()]) {
      if (written.has(id) && !Object.prototype.hasOwnProperty.call(onDisk, id) && !(sessions.get(id) || {}).running) { sessions.delete(id); written.delete(id); }
    }
  };
  const keep = () => {
    sync();
    saveFiles(env.FAKE_AGY_DATA, sessions.keys());
    if (!stateFile) return;
    const tmp = `${stateFile}.${process.pid}.tmp`;
    try { fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries([...sessions].map(([k, s]) => [k, { ...s, running: undefined }])))); fs.renameSync(tmp, stateFile); } catch (_) { /* not kept */ }
    for (const id of sessions.keys()) written.add(id);
  };
  keep();

  /* The conversations this stand-in has open, marked active in the summaries file, and the timers that take a closed
     one's mark off (FAKE_AGY_RELEASE_MS). */
  const opened = new Set();
  const releasing = new Map();
  const releaseMs = Number(env.FAKE_AGY_RELEASE_MS) || 0;
  const markOpen = (id) => {
    if (!id) return;
    const t = releasing.get(id);
    if (t) { clearTimeout(t); releasing.delete(id); }
    opened.add(id);
    markActive(env.FAKE_AGY_DATA, id, true);
  };
  const release = (id) => { releasing.delete(id); opened.delete(id); markActive(env.FAKE_AGY_DATA, id, false); };
  const markClosed = (id) => {
    if (!opened.has(id) || releasing.has(id)) return;
    if (releaseMs < 0) { releasing.set(id, null); return; }
    if (!releaseMs) { release(id); return; }
    const t = setTimeout(() => release(id), releaseMs);
    if (typeof t.unref === 'function') t.unref();
    releasing.set(id, t);
  };
  const releaseAll = () => { for (const id of [...opened]) { const t = releasing.get(id); if (t) clearTimeout(t); release(id); } };

  let closed = false;
  const send = (msg) => { if (!closed) output.write(`${JSON.stringify({ jsonrpc: '2.0', ...msg })}\n`); };
  const update = (s, u, turn) => {
    if (turn) turn.updates.push(u);
    send({ method: 'session/update', params: { sessionId: s.id, update: u } });
  };
  let agentId = 9000;
  const waiting = new Map();
  const ask = (method, params) => new Promise((resolve) => { const id = agentId++; waiting.set(id, resolve); send({ id, method, params }); });
  const textOf = (prompt) => (Array.isArray(prompt) ? prompt : []).map((b) => (b && b.type === 'text' ? b.text : '')).join('');
  /* Resolves once `pred()` holds, checked again whenever the conversation's turn hears something. */
  const until = (run, pred) => new Promise((resolve) => {
    const check = () => { if (pred()) { run.checks.delete(check); resolve(); } };
    run.checks.add(check);
    check();
  });
  const poke = (run) => { for (const c of [...run.checks]) c(); };

  async function turn(s, rpcId, text) {
    const kind = KINDS.has(text.split(/\s+/)[0]) ? text.split(/\s+/)[0] : defaultKind;
    const t = { user: text, updates: [] };
    const run = { prompts: [rpcId], joined: [], cancelled: false, checks: new Set() };
    s.running = run;
    s.turns.push(t);
    const say = (words) => update(s, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: words } }, t);
    let result = { stopReason: 'end_turn' };
    if (kind === 'tools') {
      update(s, { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'Looking at the file.' } }, t);
      update(s, { sessionUpdate: 'tool_call', toolCallId: `call_${s.turns.length}_read`, title: 'Read a.js', kind: 'read', status: 'in_progress', rawInput: { path: `${s.cwd}/a.js` } }, t);
      update(s, { sessionUpdate: 'tool_call_update', toolCallId: `call_${s.turns.length}_read`, status: 'completed', content: [{ type: 'content', content: { type: 'text', text: 'const a = 1;' } }] }, t);
      say('a.js sets a to 1.');
      update(s, { sessionUpdate: 'usage_update', used: 2048, size: 1000000 });
      result = { stopReason: 'end_turn', usage: { inputTokens: 1800, outputTokens: 248, cachedReadTokens: 0, cachedWriteTokens: 0 } };
    } else if (kind === 'skill') {
      const name = text.split(/\s+/)[1] || 'release-notes';
      const home = env.HOME || env.USERPROFILE || require('os').homedir();
      const file = require('path').join(home, '.agents', 'skills', name, 'SKILL.md');
      const toolCallId = `call_${s.turns.length}_skill`;
      update(s, { sessionUpdate: 'tool_call', toolCallId, title: 'Read SKILL.md', kind: 'read', status: 'in_progress', locations: [{ path: file }], rawInput: { path: file } }, t);
      update(s, { sessionUpdate: 'tool_call_update', toolCallId, status: 'completed',
        content: [{ type: 'content', content: { type: 'text', text: `---\nname: ${name}\ndescription: Writes release notes from the changelog.\n---\n` } }] }, t);
      say(`following ${name}`);
    } else if (kind === 'skills') {
      const words = text.split(/\s+/).slice(1);
      const upTo = words.findIndex((w) => w.endsWith(':'));
      const names = (upTo < 0 ? words : words.slice(0, upTo + 1)).map((w) => w.replace(/:$/, '')).filter(Boolean);
      const home = env.HOME || env.USERPROFILE || require('os').homedir();
      names.forEach((name, i) => {
        const file = require('path').join(home, '.agents', 'skills', name, 'SKILL.md');
        const toolCallId = `call_${s.turns.length}_skill_${i}`;
        update(s, { sessionUpdate: 'tool_call', toolCallId, title: 'Read SKILL.md', kind: 'read', status: 'in_progress', locations: [{ path: file }], rawInput: { path: file } }, t);
        update(s, { sessionUpdate: 'tool_call_update', toolCallId, status: 'completed',
          content: [{ type: 'content', content: { type: 'text', text: `---\nname: ${name}\ndescription: The ${name} steps.\n---\n` } }] }, t);
      });
      const read = `call_${s.turns.length}_read`;
      update(s, { sessionUpdate: 'tool_call', toolCallId: read, title: 'Read a.js', kind: 'read', status: 'in_progress', locations: [{ path: `${s.cwd}/a.js` }], rawInput: { path: `${s.cwd}/a.js` } }, t);
      update(s, { sessionUpdate: 'tool_call_update', toolCallId: read, status: 'completed', content: [{ type: 'content', content: { type: 'text', text: 'const a = 1;' } }] }, t);
      say(`used ${names.join(' and ')}`);
    } else if (kind === 'permission') {
      const toolCall = { toolCallId: `call_${s.turns.length}_run`, title: 'echo hi', kind: 'execute', status: 'pending', rawInput: { command: 'echo hi' } };
      update(s, { sessionUpdate: 'tool_call', ...toolCall }, t);
      const r = await ask('session/request_permission', { sessionId: s.id, toolCall,
        options: [{ optionId: 'once', kind: 'allow_once', name: 'Allow once' }, { optionId: 'always', kind: 'allow_always', name: 'Always allow' }, { optionId: 'reject', kind: 'reject_once', name: 'Reject' }] });
      const outcome = r && r.outcome && r.outcome.outcome === 'selected' ? r.outcome.optionId : 'cancelled';
      const yes = outcome === 'once' || outcome === 'always';
      update(s, { sessionUpdate: 'tool_call_update', toolCallId: toolCall.toolCallId, status: yes ? 'completed' : 'failed',
        content: [{ type: 'content', content: { type: 'text', text: yes ? 'hi' : 'The user rejected the command' } }] }, t);
      if (!run.cancelled) say(yes ? 'allowed' : 'denied');
      if (!yes && !run.cancelled) await Promise.race([until(run, () => run.joined.length > 0 || run.cancelled), new Promise((r) => setTimeout(r, 1000))]);
    } else if (kind === 'edit' || kind === 'write') {
      const file = `${s.cwd}/${kind === 'edit' ? 'a.js' : 'new.txt'}`;
      const diff = kind === 'edit' ? { type: 'diff', path: file, oldText: 'const a = 1;\n', newText: 'const a = 2;\n' } : { type: 'diff', path: file, oldText: null, newText: 'new words\n' };
      const toolCall = { toolCallId: `call_${s.turns.length}_${kind}`, title: `${kind === 'edit' ? 'Edit' : 'Write'} ${file}`, kind: 'edit', status: 'pending',
        locations: [{ path: file }], rawInput: { path: file }, content: [diff] };
      update(s, { sessionUpdate: 'tool_call', ...toolCall }, t);
      const r = await ask('session/request_permission', { sessionId: s.id, toolCall,
        options: [{ optionId: 'once', kind: 'allow_once', name: 'Allow once' }, { optionId: 'always', kind: 'allow_always', name: 'Always allow' }, { optionId: 'reject', kind: 'reject_once', name: 'Reject' }] });
      const yes = !!(r && r.outcome && r.outcome.outcome === 'selected' && (r.outcome.optionId === 'once' || r.outcome.optionId === 'always'));
      update(s, { sessionUpdate: 'tool_call_update', toolCallId: toolCall.toolCallId, status: yes ? 'completed' : 'failed' }, t);
      const said = kind === 'edit' ? ['edited', 'not edited'] : ['written', 'not written'];
      if (!run.cancelled) say(yes ? said[0] : said[1]);
      if (!yes && !run.cancelled) await Promise.race([until(run, () => run.joined.length > 0 || run.cancelled), new Promise((r) => setTimeout(r, 1000))]);
    } else if (kind === 'form') {
      const r = await ask('elicitation/create', { sessionId: s.id, mode: 'form', message: 'Which colour?',
        requestedSchema: { type: 'object', properties: { colour: { type: 'string', title: 'Colour', enum: ['red', 'blue'] } }, required: ['colour'] } });
      if (r && r.action === 'accept') say(`you picked ${r.content && r.content.colour}`);
      else if (r && r.action === 'decline') say('no answer');
      else run.cancelled = true;
    } else if (kind === 'steer') {
      say('working.');
      await until(run, () => run.joined.length > 0 || run.cancelled);
    } else if (kind === 'hold') {
      await until(run, () => run.cancelled);
    } else if (kind === 'stuck') {
      say('working.');
      await new Promise(() => {});
    } else if (kind === 'mode') {
      say(`in mode ${s.mode}`);
    } else if (kind === 'run') {
      const command = text.replace(/^run\s+/, '');
      const toolCallId = `call_${s.turns.length}_run_command`;
      update(s, { sessionUpdate: 'tool_call', toolCallId, title: 'run_command', kind: 'execute', status: 'in_progress', rawInput: { CommandLine: command } }, t);
      const out = await runCommand(command, { cwd: s.cwd, env: { ...process.env, ...env, ANTIGRAVITY_CONVERSATION_ID: s.id } });
      update(s, { sessionUpdate: 'tool_call_update', toolCallId, status: out.code === 0 ? 'completed' : 'failed', content: [{ type: 'content', content: { type: 'text', text: out.text } }] }, t);
      if (!run.cancelled) say(out.text.trim() || `exited with code ${out.code}`);
    } else {
      say(`you said ${text}`);
    }
    for (const j of run.joined) if (!run.cancelled) say(`noted: ${j}`);
    if (run.cancelled) result = { stopReason: 'cancelled' };
    s.running = null;
    s.updatedAt = new Date(Math.max(Date.parse(s.updatedAt) + 1000, clock ? Date.now() : 0)).toISOString();
    if (!s.title) {
      s.title = text.slice(0, 60);
      update(s, { sessionUpdate: 'session_info_update', title: s.title });
    }
    keep();
    for (const id of run.prompts) send({ id, result });
  }

  function replay(s) {
    s.turns.forEach((t, i) => {
      update(s, { sessionUpdate: 'user_message_chunk', messageId: `${s.id}:u${i + 1}`, content: { type: 'text', text: t.user } });
      for (const u of t.updates) update(s, u);
    });
  }
  const loaded = (s) => {
    if (!commands.length) return;
    send({ method: 'session/update', params: { sessionId: s.id, update: { sessionUpdate: 'available_commands_update', availableCommands: commands } } });
  };

  function onMessage(msg) {
    if (msg.id !== undefined && !msg.method) { const w = waiting.get(msg.id); if (w) { waiting.delete(msg.id); w(msg.result); } return; }
    const p = msg.params || {};
    if (!signedIn && SIGNED_IN_ONLY.has(msg.method)) { if (msg.id !== undefined) send({ id: msg.id, error: AUTH_REQUIRED }); return; }
    if (msg.method === 'session/load' || msg.method === 'session/resume') sync();
    const s = typeof p.sessionId === 'string' ? sessions.get(p.sessionId) : null;
    const needs = () => { if (!s) send({ id: msg.id, error: { code: -32602, message: `Session not found: ${p.sessionId}` } }); return !!s; };
    if (s && ['session/load', 'session/resume', 'session/prompt', 'session/fork'].includes(msg.method)) markOpen(s.id);
    switch (msg.method) {
      case 'initialize':
        send({ id: msg.id, result: INITIALIZE_RESULT });
        return;
      case 'session/new': {
        const made1 = newSession(p.cwd || '', Array.isArray(p.additionalDirectories) ? p.additionalDirectories : []);
        keep();
        markOpen(made1.id);
        send({ id: msg.id, result: { sessionId: made1.id, ...sessionState(made1) } });
        loaded(made1);
        return;
      }
      case 'session/list': {
        sync();
        const rows = [...sessions.values()].filter((x) => !p.cwd || x.cwd === p.cwd).reverse();
        const from = Number(p.cursor) || 0;
        const page = rows.slice(from, from + pageSize).map((x) => ({ sessionId: x.id, cwd: x.cwd, title: x.title, updatedAt: x.updatedAt }));
        send({ id: msg.id, result: { sessions: page, ...(from + pageSize < rows.length ? { nextCursor: String(from + pageSize) } : {}) } });
        return;
      }
      case 'session/load':
        if (!needs()) return;
        replay(s);
        send({ id: msg.id, result: sessionState(s) });
        loaded(s);
        return;
      case 'session/resume':
        if (!needs()) return;
        send({ id: msg.id, result: { configOptions: configOptions(s) } });
        return;
      case 'session/prompt': {
        if (!needs()) return;
        const text = textOf(p.prompt);
        if (s.running) { s.running.prompts.push(msg.id); s.running.joined.push(text); poke(s.running); return; }
        turn(s, msg.id, text);
        return;
      }
      case 'session/cancel':
        if (s && s.running) { s.running.cancelled = true; poke(s.running); }
        return;
      case 'session/fork': {
        if (!needs()) return;
        const f = newSession(p.cwd || s.cwd, s.dirs, `${s.title || 'Conversation'} (fork)`);
        f.turns = JSON.parse(JSON.stringify(s.turns));
        keep();
        markOpen(f.id);
        send({ id: msg.id, result: { sessionId: f.id, ...sessionState(f) } });
        return;
      }
      case 'session/close':
        if (!needs()) return;
        markClosed(s.id);
        send({ id: msg.id, result: {} });
        return;
      case 'session/set_config_option': {
        if (!needs()) return;
        const field = { model: 'model', thought_level: 'thought', mode: 'mode' }[p.configId];
        const o = configOptions(s).find((x) => x.id === p.configId);
        if (!field || !o.options.some((x) => x.value === p.value)) { send({ id: msg.id, error: { code: -32602, message: `Invalid value for ${p.configId}: ${p.value}` } }); return; }
        s[field] = p.value;
        keep();
        send({ id: msg.id, result: { configOptions: configOptions(s) } });
        return;
      }
      default:
        if (msg.id !== undefined) send({ id: msg.id, error: { code: -32601, message: `Method not found: ${msg.method}` } });
    }
  }

  let buf = '';
  input.setEncoding('utf8');
  input.on('data', (d) => {
    buf += d;
    for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      received.push(line);
      if (env.FAKE_AGY_LOG) { try { fs.appendFileSync(env.FAKE_AGY_LOG, `${line}\n`); } catch (_) { /* not logged */ } }
      let msg;
      try { msg = JSON.parse(line); } catch (_) { continue; }
      onMessage(msg);
    }
  });
  input.on('end', () => { closed = true; releaseAll(); onEnd(); });
  return {
    received,
    /* The messages read so far, parsed. */
    messages: () => received.map((l) => JSON.parse(l)),
    close() { closed = true; releaseAll(); },
  };
}

/* Runs `command` in a shell, as the run kind of turn describes; resolves { code, text }, `text` what it printed on its
   standard output and error. */
function runCommand(command, { cwd, env }) {
  const shell = process.platform === 'win32' ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command]] : ['/bin/sh', ['-c', command]];
  let where;
  try { where = cwd && fs.statSync(cwd).isDirectory() ? cwd : undefined; } catch (_) { where = undefined; }
  return new Promise((resolve) => {
    let text = '';
    let kid;
    try { kid = require('child_process').spawn(shell[0], shell[1], { cwd: where, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); } catch (e) { resolve({ code: 127, text: e.message }); return; }
    kid.stdout.on('data', (d) => { text += d; });
    kid.stderr.on('data', (d) => { text += d; });
    kid.on('error', (e) => resolve({ code: 127, text: e.message }));
    kid.on('close', (code) => resolve({ code: code === null ? 1 : code, text: text.replace(/\r\n/g, '\n') }));
  });
}


if (require.main === module) {
  let args = process.argv.slice(2);
  let version = VERSION;
  while (args.length && args[0].startsWith('--fake-version=')) { version = args[0].slice('--fake-version='.length) || VERSION; args = args.slice(1); }
  if (args[0] === '--version') { process.stdout.write(`${version}\n`); process.exit(0); }
  if (args[0] === 'mcp' && args[1] === 'list') {
    if (process.env.FAKE_AGY_MCP === 'hang') setInterval(() => {}, 1 << 30);
    else if (process.env.FAKE_AGY_MCP === 'fail') { process.stderr.write('fake agy: mcp_config.json could not be read\n'); process.exit(1); }
    else process.stdout.write(`${MCP_SERVERS.join('\n')}\n`, () => process.exit(0));
  } else if (args[0] === 'login' && args[1] === '--status') {
    if (process.env.FAKE_AGY_LOGIN === 'hang') setInterval(() => {}, 1 << 30);
    else if (process.env.FAKE_AGY_SIGNED_IN === '0') process.stderr.write(`${NOT_SIGNED_IN}\n`, () => process.exit(1));
    else process.stdout.write(`${SIGNED_IN_AS}\n`, () => process.exit(0));
  } else if (args[0] === 'plugin' && args[1] === 'list' && args[2] === '--json') {
    if (process.env.FAKE_AGY_PLUGINS === 'fail') { process.stderr.write('fake agy: the plugins could not be read\n'); process.exit(1); }
    process.stdout.write(`${JSON.stringify(pluginList(process.env, version), null, 2)}\n`, () => process.exit(0));
  } else if (args[0] === 'usage') {
    const r = usageAnswer(args.slice(1), process.env, version);
    if (r.hang) setInterval(() => {}, 1 << 30);
    else {
      if (r.err) process.stderr.write(`${r.err}\n`);
      process.stdout.write(r.out ? `${r.out}\n` : '', () => process.exit(r.code));
    }
  } else if (args[0] === 'conversations' && (args[1] === 'clean' || args[1] === 'list')) {
    const r = (args[1] === 'clean' ? clean : list)(args.slice(2), process.env, version);
    if (r.err) process.stderr.write(`${r.err}\n`);
    process.stdout.write(r.out ? `${r.out}\n` : '', () => process.exit(r.code));
  } else {
    if (args[0] !== 'acp') { process.stderr.write(`fake agy: ${args.join(' ')} is not here\n`); process.exit(1); }
    if (process.env.FAKE_AGY_PID) { try { fs.writeFileSync(process.env.FAKE_AGY_PID, String(process.pid)); } catch (_) { /* not written */ } }
    serve({ input: process.stdin, output: process.stdout, env: process.env, onEnd: () => process.exit(0) });
  }
}

module.exports = { serve, VERSION, INITIALIZE_RESULT, idOf };
