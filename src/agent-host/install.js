// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Copies the host's scripts and everything they load out of the extension's folder, which VS Code removes when the
 * extension is updated or uninstalled while a host still runs from it. The copy goes to <version>-<hash>/ under
 * dirs.js's host folder (run/<machine>/host), with the extension's own layout, where <hash> is taken from the files: a
 * build that keeps the version number but changes a file gets a folder of its own, and a host never runs a mix of two
 * builds. A copy is made in a temporary folder and renamed into place, so a host never starts from a half-written one.
 *
 * Its MANIFEST.json is { version, hash, files, takes }: `takes` what a host of this build takes on from the host that
 * hands over to it (handoff.js TAKES), which that host reads before it leaves anything to this build (handoff.js
 * takesOf()).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

/* What the host loads, relative to the extension's root: test/parts/ checks that a copy of these alone starts. */
const COPIED = Object.freeze([
  'package.json',
  'src/agent-host',
  'src/engines',
  /* Which engines a listing asks (main.js makeBackend). */
  'src/list-wanted.js',
  /* Which of two builds is newer (handoff.js, and the work plan plugin's copy). */
  'src/build-order.js',
  /* The build id the Antigravity copy of the work plan plugin names its build by (src/engines/antigravity/plugin.js). */
  'src/build-id.js',
  'src/files.js',
  'src/folders.js',
  'src/notice-time.js',
  'src/token-mode.js',
  /* Whether a conversation took a message handed to it (host.js hand). */
  'src/delivery-receipt.js',
  /* The scheduled tasks' core, files and times (schedules.js), which the windows require too. */
  'src/schedules',
  /* The extensions Agent Tower replaces, whose copies of the work plan plugin no extension keeps
     (src/engines/codex/plugin-strays.js kept), and the list of names it requires. */
  'src/old-extensions.js',
  'src/dependents.js',
  'chat/src/opencode',
  /* The Antigravity engine (src/engines/antigravity), which runs on OpenCode's transport and event mapper above. */
  'chat/src/antigravity',
  'chat/src/workplan',
  'chat/src/shared',
  'chat/src/paths.js',
  'chat/src/brand.js',
  'chat/src/notices.js',
  /* The first line of a message a wake-up or a scheduled task sends, which the host's readers of messages leave out of
     the user's. */
  'chat/src/timer-line.js',
  'chat/src/host/source-id.js',
  /* A record's history without the events that come while it is read (host.js makeRecord). */
  'chat/src/host/history-from.js',
  /* Whose turn a record's events show (host.js makeRecord), and the chat page's reading of a message it uses. */
  'chat/src/host/turn-owner.js',
  /* Whether a record's turn answered with quiet replies only (host.js noteState). */
  'chat/src/host/quiet-turn.js',
  'chat/src/ui/view-model.js',
  /* The names the Claude Code panel gives tools, which view-model.js requires. */
  'chat/media/claude-tool-names.js',
  /* The host's modules (modules.js): the supervisors and the messages between conversations. */
  'src/supervisors',
  /* The supervisor's gold-framed letter icon the Supervisor panel draws (src/supervisors/view.js). */
  'chat/src/host/logo.js',
  'src/source-ids.js',
  'src/sources.js',
  'src/title-marks.js',
  /* The title colors a Codex conversation's earlier ones take (src/engines/codex/earlier-colors.js). */
  'src/session-store.js',
  /* What the supervisors' relay requires to refuse a message for a temporary conversation whose tab closed. */
  'src/temp-words.js',
  /* Whether the work plan runs in Codex, and in Antigravity, for those sources' 'supervise' (checks.js). */
  'src/codex-plan-on.js',
  'src/antigravity-plan-on.js',
  'src/envelope.js',
  'src/process-lines.js',
  'src/wait-reason.js',
  'src/messages.js',
  'src/message-line.js',
  'src/supervisor-line.js',
  'src/confirm-request.js',
  'src/attention.js',
  'chat/src/host/messages.js',
  /* The newest records of a conversation's transcript, which messages.js reads to confirm a request from a
     conversation the host does not run. */
  'chat/src/host/record-tail.js',
  'chat/src/host/supervise.js',
  'chat/src/host/shell-calls.js',
  'chat/src/host/approved-calls.js',
  'chat/src/host/claude-data.js',
  'chat/src/host/engine-source.js',
  /* What engine-source.js requires for a row's count of the background work it runs. */
  'chat/src/host/background-count.js',
  /* What engine-source.js requires for Claude Code's crossSessionInbound. */
  'chat/src/host/peer-inbound.js',
  /* What engine-source.js and module-api.js require for a rename's record of who set the title. */
  'chat/src/host/rename-record.js',
  'chat/src/host/title-record.js',
  /* The model file a Codex conversation's change gets while no window shows it (host-model-change.js). */
  'chat/src/host/model-file.js',
  /* What module-api.js requires to refuse a Claude Code conversation's model change while its pick would not stay with it. */
  'chat/src/host/set-model.js',
  /* What engine-source.js and module-api.js require for the Codex conversations not open in a window, and what
     engine-source.js requires for their title records. */
  'chat/src/host/codex-listed.js',
  'chat/src/host/codex-titles.js',
  /* What engine-source.js requires for the title records of Claude Code's and Antigravity's conversations. */
  'chat/src/host/claude-titles.js',
  'chat/src/host/antigravity-titles.js',
  /* What engine-source.js requires to delete a deleted Codex conversation's long pastes. */
  'chat/src/host/codex-files.js',
  /* What engine-source.js requires for a Codex account's links. */
  'chat/src/host/codex-commands.js',
  'chat/src/host/codex-settings-panel.js',
  /* The addresses its page loads its files from, which codex-settings-panel.js requires. */
  'src/page-mark.js',
  'chat/media/codex-settings.js',
  /* What the OpenCode engine requires to stop the commands a conversation left running (agent-stop.js stopSession). */
  'chat/src/host/agent-stop.js',
  /* What the OpenCode engine requires to give a long conversation's history a page at a time (history()). */
  'chat/src/host/turn-pages.js',
  'chat/src/host/agent-map.js',
  'chat/src/host/plan-asks.js',
  'chat/src/host/detached.js',
  /* The latest reply file beside each plan, which the host writes too (host-replies.js), and the Codex engine for a
     conversation no window has open (src/engines/codex/reply-unopened.js); it reads messages with
     chat/src/ui/view-model.js, listed above. */
  'chat/src/host/reply-file.js',
  /* Agent Tower's side of the work plan in Claude Code, whose injections.js (the work plan's share of a conversation's
     context) the host loads beside the Claude engine. */
  'chat/src/claude-workplan',
]);
const MANIFEST = 'MANIFEST.json';

/* The files under `root` that COPIED names, as paths relative to it with forward slashes, sorted. */
function filesOf(root) {
  const out = [];
  const walk = (rel) => {
    const abs = path.join(root, rel);
    let st;
    try { st = fs.statSync(abs); } catch (_) { return; }
    if (st.isDirectory()) {
      for (const n of fs.readdirSync(abs).sort()) if (n !== 'node_modules' && n !== 'test') walk(`${rel}/${n}`);
    } else if (st.isFile() && /\.(js|json)$/.test(rel)) out.push(rel);
  };
  for (const c of COPIED) walk(c);
  return out.sort();
}

/* A file's bytes for the build's hash. VS Code writes __metadata (when and how it installed the extension) into the
   package.json it installs; that is left out, so one package installed twice, or in two editors, is one build. */
function hashed(root, f) {
  const bytes = fs.readFileSync(path.join(root, f));
  if (f !== 'package.json') return bytes;
  try {
    const pkg = JSON.parse(bytes.toString('utf8'));
    if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) return bytes;
    const { __metadata, ...rest } = pkg;
    return Buffer.from(JSON.stringify(rest), 'utf8');
  } catch (_) { return bytes; }
}

function hashOf(root, files) {
  const h = crypto.createHash('sha256');
  for (const f of files) h.update(`${f}\0`).update(hashed(root, f)).update('\0');
  return h.digest('hex').slice(0, 12);
}

/* The build of the extension at `root`: the hash its copy is named after. */
function buildOf(root = path.join(__dirname, '..', '..')) {
  return hashOf(root, filesOf(root));
}

/*
 * Makes the copy for the extension at `root` under `hostDir` (dirs.js host) unless it is there already. Returns
 * { dir, main, build }, `main` being the copy's main.js and `build` its hash.
 */
function install({ root = path.join(__dirname, '..', '..'), hostDir, version } = {}) {
  let v = version;
  if (!v) { try { v = String(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version || '0'); } catch (_) { v = '0'; } }
  const files = filesOf(root);
  const hash = hashOf(root, files);
  const dir = path.join(hostDir, `${v.replace(/[^A-Za-z0-9._-]/g, '_')}-${hash}`);
  const main = path.join(dir, 'src', 'agent-host', 'main.js');
  try {
    const m = JSON.parse(fs.readFileSync(path.join(dir, MANIFEST), 'utf8'));
    if (m && m.hash === hash && fs.existsSync(main)) return { dir, main, build: hash };
  } catch (_) { /* not copied yet */ }
  fs.mkdirSync(hostDir, { recursive: true, mode: 0o700 });
  const part = `${dir}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  for (const f of files) {
    const to = path.join(part, ...f.split('/'));
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(root, f), to);
  }
  fs.writeFileSync(path.join(part, MANIFEST), JSON.stringify({ version: v, hash, files, takes: require('./handoff').TAKES }, null, 1));
  try {
    fs.renameSync(part, dir);
  } catch (e) {
    /* Another window made the same copy first. */
    fs.rmSync(part, { recursive: true, force: true });
    if (!fs.existsSync(main)) throw e;
  }
  return { dir, main, build: hash };
}

module.exports = { install, filesOf, buildOf, COPIED, MANIFEST };
