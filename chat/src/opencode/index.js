// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Conversations backed by OpenCode over the Agent Client Protocol: what the UI and the wiring call. One `opencode acp`
 * process per window (src/opencode/server.js), started on first use and stopped when no conversation has been open
 * for `idleStopMs`. Each conversation object speaks contracts.js AgentEvents (src/opencode/mapper.js).
 *
 * ACP has no rename: on 2.x renameSession goes through /api's session.update (`opencode api ... --standalone`), and
 * 1.x has no way to do it, so it throws there. Deleting uses session/delete where OpenCode offers it (2.x) and
 * `opencode session delete` otherwise.
 *
 * Subagents run in sessions of their own, which 2.x's session/list returns with the rest and nothing to tell them
 * apart. OpenCode names them in opencode/session/child_update, which it sends once the client declares
 * _meta["opencode/child-session-updates"]; those ids, and the ones created here as roots, go into
 * opencode-sessions.json, which every window reads. A listed id none of them knows is looked up once with
 * `opencode api --standalone session.list`, whose rows carry parentID.
 *
 * When a subagent or a background shell finishes, 2.x starts a turn of the parent on its own: no session/prompt
 * answers it and no usage_update follows. Such a turn is reported as a turnStart with `unsolicited: true` and ends
 * once nothing more has come for a while (see OWN_QUIET_MS).
 *
 * The mode and effort that OpenCode lists for a session are read with options() and set with setOption(). Each
 * turnStart names the mode the turn runs in (`mode`, OpenCode's agent: build, plan), and implementPlan() takes a
 * conversation out of plan mode and asks OpenCode to carry out the plan it proposed.
 *
 * The rest is used when OpenCode announces it, whatever its version. Slash commands come in available_commands_update
 * (commands()), and images and embedded files are sent as promptCapabilities allow (attachments()); a PDF or a text file
 * sent with a message is an embedded resource, which 2.4.1 takes as a file of its data (documentBlocks()). Compaction updates
 * need the client capability session.compaction, and a subagent's progress comes in child_update. The question tool
 * asks with elicitation/create forms once the client declares elicitation.form (respondQuestion()); answering one with
 * cancel or decline makes 2.4.1 end the turn as cancelled.
 *
 * Opening a conversation also runs OpenCode's export of it (`session export` on 2.x, `export` on 1.x), alongside
 * session/load, for the times the replay lacks (src/opencode/times.js); when it fails the replay is shown as it is.
 * Rewinding (2.x, experimental /api) stages the revert, which puts the files back at once and lists them, or with
 * `files: false` leaves them as they are; the caller then commits it, or clears it, which undoes what the staging put
 * back. The files it would put back are read from the export first (rewindFiles), changing nothing. A shell command
 * the model moved to the background is reported as a `background` event while its process runs; OpenCode says nothing
 * over ACP when it ends, so checkBackground() looks for the process when a turn starts or ends, when the chat page
 * asks, and every QUIET_CHECK_MS while the conversation counts as busy.
 *
 * In the conversation host (src/agent-host/) OpenCode runs in a runner, which outlives the host. This module then keeps
 * a checkpoint with the runner (opts.spawn's child.checkpoint()) each time a turn starts or ends, a request is asked or
 * answered, and a conversation opens or closes: the connection's place in OpenCode's output and the next request id,
 * and for each open conversation its state at the start of the turn it runs, that turn (its prompt's request id, or
 * that OpenCode began it) and the requests asked in it with their answers. A host that starts later hands the runner
 * to adopt(): the conversations come back from the checkpoint, the turn that ran starts again from its first event, and
 * OpenCode's output is read again from where that turn began, so that the turn is told once more as it happened, with
 * what OpenCode said while no host read it. A request asked in it is asked again only if it was open; one answered is
 * shown answered and not answered again. suspend() keeps a last checkpoint and lets go of the runner without stopping
 * OpenCode, for the host that comes next.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const childProcess = require('child_process');
const crypto = require('crypto');
const { notAsked } = require('../../../src/list-wanted');
const paths = require('../paths');
const brand = require('../brand');
const server = require('./server');
const { createConnection, METHOD_NOT_FOUND, TIMED_OUT, NO_ANSWER } = require('./client');
const mapper = require('./mapper');
const { notInstalledOf } = mapper;
const quietWrites = require('./quiet-writes');
const times = require('./times');
const { createUserTimes } = require('./user-times');
const { notTyped } = require('../notices');
const { isTowerTurn } = require('./tower-turns');
const { stopSession } = require('../host/agent-stop');
const turnPages = require('../host/turn-pages');
const compactionPoints = require('./compaction-point');
const privateServer = require('./private-server');
const savedData = require('./saved-data');
const sessionChanges = require('./session-changes');
const { writeAtomic } = require('../../../src/files');

const PROTOCOL_VERSION = 1;
/* The checkpoint's format (adopt()), and how far past the last request id it saw a host that takes OpenCode on numbers
   its own, past the requests sent after that checkpoint. */
const CHECKPOINT_FORMAT = 1;
const ID_GAP = 1000000;
const NEW_SESSION_TIMEOUT_MS = 60000;
/* How long `opencode acp` may take to answer initialize: under a second on an idle machine, and over 35 s on one under
   heavy load (2.4.1, measured). A turn that waits for it shows its message and works meanwhile. */
const INITIALIZE_TIMEOUT_MS = 180000;
/* OpenCode that exits while conversations are open here starts again after RESTART_FIRST_MS, and after twice the
   last wait each time one started so has not lasted STABLE_MS, up to RESTART_MOST_MS. */
const RESTART_FIRST_MS = 1000;
const RESTART_MOST_MS = 5 * 60 * 1000;
const STABLE_MS = 60000;
const BEDROCK = 'amazon-bedrock';
const CHILD_UPDATES = 'opencode/child-session-updates';
const CHILD_UPDATE = 'opencode/session/child_update';
/* The config options shown next to the model, in this order. */
const SHOWN_OPTIONS = Object.freeze(['mode', 'effort']);
/* What implementPlan() sends once the conversation is out of plan mode, in Codex's words for its own. */
const IMPLEMENT_PLAN = 'Please implement the plan.';
/*
 * How long a turn OpenCode started itself may stay silent before it counts as over: shorter after reply text, which
 * ends a turn, than after anything else. A running tool, an unanswered permission request or question, or a scheduled
 * retry keeps it open. Measured on 2.4.1: the steps of such a turn follow each other within a second.
 */
const OWN_QUIET_MS = 20000;
const OWN_AFTER_TEXT_MS = 4000;
/*
 * How long a stopped turn may run on. 2.4.1 ends one within about half a second, with the model's request hanging, a
 * shell command that ignores SIGTERM or a permission request open; one still running after this is ended here and the
 * process is restarted (see restartIfIdle).
 */
const STOP_WAIT_MS = 10000;
/*
 * How long a process that answered a prompt as cancelled, with nobody having stopped the turn and before it sent
 * anything for it, is given to exit: 2.4.1 answers so on its way out after SIGTERM (0.1 to 0.3 s before it exits,
 * measured), and the message then goes to the next process (runOne).
 */
const EXIT_WAIT_MS = 3000;
const KINDS_KEPT = 5000;
/* How long a choice OpenCode 1 has not recorded is kept (opencode-choices.json). */
const CHOICES_KEPT_MS = 30 * 24 * 60 * 60 * 1000;
const LOOKUP_ROWS = 200;
/*
 * A conversation counts as busy here (a turn of the user's or one OpenCode began itself, a subagent, a command in the
 * background) until OpenCode says it is over: the answer to the turn's prompt, a quiet spell with no tool call open,
 * the subagent's last status, the command's process gone. A word that never comes would keep it busy for good, and
 * hold every restart of OpenCode back. So while a conversation is busy, every QUIET_CHECK_MS its commands' processes
 * are looked for, and once it has heard nothing from OpenCode for QUIET_STALL_MS, OpenCode's own record of its sessions
 * is read (OpenCode 2's /api session.list, whose time.busy and time.idle each turn moves): a turn or subagent whose
 * session the record has gone idle since it began ends here as over. Nothing ends for a record that says the session
 * is busy, that does not list it, or that went idle before the turn began, nor while the conversation waits on a
 * permission request or a question of the user's; OpenCode 1 has no such record. RECORD_ROWS rows are read, the
 * sessions changed last first.
 */
const QUIET_CHECK_MS = 60000;
const QUIET_STALL_MS = 5 * 60 * 1000;
const RECORD_ROWS = 1000;
/* How much earlier than the turn's start, by this process's clock, the record may say the session went idle: the record
   is written by OpenCode's process. */
const RECORD_SLACK_MS = 2000;
/* How many folders' listings are kept for the listings that start no OpenCode. */
const LISTED_KEPT = 20;
const MAX_TITLE = 200;
/* OpenCode names a conversation in a model call of its own beside the first turn, which can end after the turn, and
   says nothing over ACP when it does: a turn that ends with the conversation still on OpenCode's default title reads
   the title again this long after, and once more after the next wait if there is still none. */
const TITLE_AGAIN_MS = Object.freeze([3000, 8000]);
const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/;
/* Command lists kept for sessions not open yet: 2.4.1 sends one right after answering session/new or session/load. */
const COMMANDS_KEPT = 50;
const CHILD_STATUS = Object.freeze({ created: 'running', running: 'running', completed: 'done', interrupted: 'stopped', failed: 'failed' });
/* The events of a subagent's own stream that its card shows. */
const CHILD_EVENTS = new Set(['text', 'reasoning', 'toolCall', 'toolResult']);
const SUBAGENT_TOOLS = new Set(['subagent', 'task']);
/* The error of the turnEnd for a message not sent because `writer` (an `opencode run`, as its place in the session list
   names it) writes the conversation: src/host/send-blocked.js refusedOf() shows it. */
const outsideError = (writer) => ({ kind: 'unavailable', outside: true, message: `This conversation runs in ${writer}. Send the message again once it has ended there.` });

/* At most how many bytes a message's words, files and images may come to together. OpenCode's ACP hands a message to
   its own server, which tells of it in one event with its files and images in base64, a third larger; its ACP reads
   no event over 10485760 bytes, and on one stops reading its server's events for good (mapper.js streamLost). 7 MiB
   in base64 and the event's own fields stay under that. */
const MAX_MESSAGE_BYTES = 7 * 1024 * 1024;
/* The bytes of a message's ACP blocks (session/prompt's prompt): words as UTF-8, images and embedded files as the
   bytes their base64 holds; a link to a file OpenCode reads itself counts for nothing. */
function messageBytes(prompt) {
  const b64 = (v) => (typeof v === 'string' ? Math.floor(v.length * 3 / 4) - (v.endsWith('==') ? 2 : v.endsWith('=') ? 1 : 0) : 0);
  const utf8 = (v) => (typeof v === 'string' ? Buffer.byteLength(v, 'utf8') : 0);
  let n = 0;
  for (const b of Array.isArray(prompt) ? prompt : []) {
    if (!b) continue;
    if (b.type === 'text') n += utf8(b.text);
    else if (b.type === 'image') n += b64(b.data);
    else if (b.type === 'resource' && b.resource) n += typeof b.resource.blob === 'string' ? b64(b.resource.blob) : utf8(b.resource.text);
  }
  return n;
}
const MB = (bytes) => Math.round(bytes / 104857.6) / 10;
const tooLargeError = (bytes) => ({ kind: 'badRequest', tooLarge: true,
  message: `This message comes to ${MB(bytes)} MB with its files and images, more than the ${MB(MAX_MESSAGE_BYTES)} MB OpenCode takes: on a larger one it loses the connection to its server. Send fewer or smaller files.` });
const providerList = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(x)) : []);

/* The policy that keeps the private servers of savedData() from starting MCP servers (noMcpEnv), and the file in this
   module's folder that holds it. */
const NO_MCP = Object.freeze({ experimental: { policies: [{ action: 'integration.use', resource: 'mcp:*', effect: 'deny' }] } });
const NO_MCP_FILE = 'opencode-no-mcp.json';
/* The first OpenCode the private servers of savedData() were seen to work with: its own and acp's saved permission
   rules, its skills once its plugins started, and no MCP server started with NO_MCP (measured on 2.0.29, 2.0.32,
   2.1.0, 2.1.4, 2.2.0, 2.2.3, 2.3.0, 2.3.1, 2.4.1 and 2.6.4). 2.0.0 starts them in spite of the policy and exits at once
   from some of its private servers; the versions between were not tried. */
const STORE_FROM = Object.freeze({ major: 2, minor: 0, patch: 29, text: '2.0.29' });

const EXPORT_WAIT_MS = 5000;
/* Without the limit, tabs restored together would start one export each. */
const EXPORTS_AT_ONCE = 2;
const EXPORT_BUFFER = 64 * 1024 * 1024;
/* The code and the words OpenCode's ACP fails a prompt with when the provider refused the sign-in (packages/cli/src/acp/
   error.ts, ACP's authRequired), and how long the turn's end waits for the export that holds the provider's words
   (withProviderWords). */
const AUTH_REQUIRED = -32000;
const AUTH_REQUIRED_WORDS = 'provider authentication required';
const PROVIDER_WORDS_MS = 10000;
/* How long the compaction settings and models read for a folder stand (compactionPoint()), and for how many folders. */
const COMPACTION_READ_MS = 10 * 60 * 1000;
const COMPACTION_READS_KEPT = 20;
const ANSI = /\x1b\[[0-9;?]*[ -\/]*[@-~]/g;
const MIME = Object.freeze({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', pdf: 'application/pdf' });

function commandList(list) {
  return (Array.isArray(list) ? list : []).filter((c) => c && typeof c.name === 'string' && c.name)
    .map((c) => ({ name: c.name, description: typeof c.description === 'string' ? c.description : '' }));
}

/* The ACP blocks of the files sent with a message, and what the page shows for them. A file with `text` is a selection
   sent with its text (embedded, when OpenCode takes embedded context; inline text otherwise), which its attachment
   carries as it went; one without is a link OpenCode reads itself. */
function fileBlocks(files, embedded) {
  const prompt = [];
  const shown = [];
  for (const f of Array.isArray(files) ? files : []) {
    if (!f || typeof f.path !== 'string' || !path.isAbsolute(f.path)) continue;
    const name = typeof f.name === 'string' && f.name ? f.name : path.basename(f.path);
    let uri;
    try { uri = pathToFileURL(f.path).href; } catch (_) { continue; }
    if (typeof f.text === 'string') {
      const from = Number(f.startLine) > 0 ? Math.floor(Number(f.startLine)) : 0;
      const to = Number(f.endLine) > from ? Math.floor(Number(f.endLine)) : from;
      const label = from ? `${name}:${from}${to > from ? `-${to}` : ''}` : name;
      const inline = `[${f.path}${from ? `:${from}` : ''}]\n${f.text}`;
      if (embedded) prompt.push({ type: 'resource', resource: { uri: from ? `${uri}#L${from}${to > from ? `-L${to}` : ''}` : uri, mimeType: f.mimeType || 'text/plain', text: f.text } });
      else prompt.push({ type: 'text', text: inline });
      /* The text sent for the selection, which its card's eye button (Show the text that was sent) opens. */
      shown.push({ kind: 'selection', name: label, path: f.path, text: embedded ? f.text : inline });
    } else {
      const mime = f.mimeType || MIME[path.extname(f.path).slice(1).toLowerCase()];
      prompt.push({ type: 'resource_link', uri, name, ...(mime ? { mimeType: mime } : {}) });
      shown.push({ kind: 'file', name, path: f.path });
    }
  }
  return { prompt, shown };
}

/* The text of text file `bytes` as Claude Code's panel reads one: UTF-16 by its byte order mark, else UTF-8, unless the
   bytes look like a one-byte encoding (more lone high bytes than UTF-8 sequences, and none of the bytes windows-1252
   leaves out nor four high letters in a row), read then as windows-1252. */
const UTF8_RUN = /[\xc2-\xf4][\x80-\xbf]{1,3}/g;
const NOT_1252 = /[\x81-\x83\x86-\x90\x98\x9b\x9d\x9f]|[\xa0-\xff]{4}/;
function documentText(bytes) {
  const code = bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'utf-8';
  if (code !== 'utf-8') return new TextDecoder(code).decode(bytes);
  const raw = bytes.toString('latin1');
  const runs = (raw.match(UTF8_RUN) || []).length;
  const lone = (raw.replace(UTF8_RUN, '').match(/[\x80-\xff]/g) || []).length;
  return new TextDecoder(lone > runs && !NOT_1252.test(raw) ? 'windows-1252' : 'utf-8').decode(bytes);
}

/* The ACP blocks of the PDF and text files sent with a message (contract.js DocumentAttachment), and what the page shows
   for them: each an embedded resource of its bytes, named by its file's name, which OpenCode 2.4.1 takes as a file of
   its data with that name (`Wh()`), a PDF as the file and a text file as its words in UTF-8; none where OpenCode takes
   no embedded context. */
function documentBlocks(documents, embedded) {
  const prompt = [];
  const shown = [];
  if (!embedded) return { prompt, shown };
  for (const d of Array.isArray(documents) ? documents : []) {
    if (!d || (d.kind !== 'pdf' && d.kind !== 'text') || typeof d.data !== 'string' || !d.data) continue;
    /* A text an editor command attached (`context` 'editor') keeps its whole name, as its card shows it: a slash there
       is part of a problem's message, not a folder. */
    const name = (d.kind === 'text' && d.context === 'editor' ? String(d.name || '').trim() : String(d.name || '').split(/[\\/]/).pop()) || 'Document';
    const bytes = Buffer.from(d.data, 'base64');
    if (!bytes.length) continue;
    const mimeType = d.kind === 'pdf' ? 'application/pdf' : 'text/plain';
    const blob = d.kind === 'pdf' ? d.data : Buffer.from(documentText(bytes), 'utf8').toString('base64');
    prompt.push({ type: 'resource', resource: { uri: name, mimeType, blob } });
    shown.push({ kind: 'document', name, mediaType: mimeType, size: bytes.length });
  }
  return { prompt, shown };
}

function clientVersion() {
  try { return require('../../../package.json').version || '0.0.0'; } catch (_) { return '0.0.0'; }
}

function emitter() {
  const listeners = new Set();
  return {
    event(fn) { listeners.add(fn); return { dispose: () => { listeners.delete(fn); } }; },
    fire(v) { for (const fn of [...listeners]) { try { fn(v); } catch (_) { /* the others still run */ } } },
    clear() { listeners.clear(); },
  };
}

function modelValue(m) {
  if (!m) return '';
  if (typeof m === 'string') return m;
  if (typeof m.providerID === 'string' && typeof m.modelID === 'string') return `${m.providerID}/${m.modelID}`;
  if (typeof m.id === 'string' && m.id.includes('/')) return m.id;
  if (typeof m.providerId === 'string' && (m.invokeId || m.id)) return `${m.providerId}/${m.invokeId || m.id}`;
  return typeof m.id === 'string' ? m.id : '';
}

/* Whether a process with this id still runs. EPERM also means it runs, as another user's process. */
function processAlive(pid) {
  if (!(pid > 0)) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return !!(e && e.code === 'EPERM'); }
}

/* The fields of `opencode debug paths`: one "<name>  <absolute path>" per line. */
/* `opencode auth list --format json` as [{ id, name, credentials: [credential ids] }], or null when it is not that
   listing. Only connections of type credential count. */
function parseCredentials(text) {
  let v;
  try { v = JSON.parse(String(text || '')); } catch (_) { return null; }
  if (!Array.isArray(v)) return null;
  return v.filter((i) => i && typeof i.id === 'string').map((i) => ({
    id: i.id,
    name: typeof i.name === 'string' && i.name ? i.name : i.id,
    credentials: (Array.isArray(i.connections) ? i.connections : []).filter((c) => c && c.type === 'credential' && typeof c.id === 'string').map((c) => c.id),
  }));
}

function parsePaths(text) {
  const out = {};
  for (const line of String(text || '').replace(ANSI, '').split('\n')) {
    const m = /^\s*([a-z]+)\s+((?:\/|[A-Za-z]:[\\/]).*?)\s*$/.exec(line);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

/* The help text for reaching Bedrock, with the config example in the dialect of OpenCode `major`. The OpenCode of the
   background process (agentTower.chat.runInBackground) starts again once a window connects with other values of what
   it reads from the environment (restartForEnv), so the last line says so and names the command that stops it at once. */
function bedrockHelp(major) {
  const config = major >= 2
    ? '{ "providers": { "amazon-bedrock": { "settings": { "profile": "<profile>", "region": "us-east-1" } } } }'
    : '{ "provider": { "amazon-bedrock": { "options": { "profile": "<profile>", "region": "us-east-1" } } } }';
  return [
    'OpenCode reaches Amazon Bedrock with the AWS credential chain. Either:',
    `- an AWS profile: add ${config} to ~/.config/opencode/opencode.json, or start VS Code with AWS_PROFILE and AWS_REGION set;`,
    '- a Bedrock API key: set AWS_BEARER_TOKEN_BEDROCK in the environment VS Code starts with;',
    '- access keys: AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY.',
    `Then OpenCode has to start again with them: if ${brand.prefix}.runInBackground is off, reload the window; if it is on (the default), opening or reloading a window with changed credential or Region variables lets any running OpenCode turns finish before Agent Tower stops OpenCode, and the next message starts it again. To stop the background process and all its conversations immediately, including OpenCode conversations, run "${brand.displayName}: Stop Background Conversations", then reopen the conversation to start OpenCode with the new environment.`,
  ].join('\n');
}

/*
 * opts:
 *   binaryPath     the opencode path from the settings ('' searches PATH and the installers' locations)
 *   env            extra environment for OpenCode (AWS_PROFILE, AWS_REGION, AWS_BEARER_TOKEN_BEDROCK, ...)
 *   permissions    false leaves OpenCode's own permission policy alone (by default edits, commands, web fetches and
 *                  paths outside the project ask first)
 *   config         more inline OpenCode configuration, merged over ours: an object, or line => object where line is
 *                  the version line found (1 or 2), whose config keys differ ("plugin" vs "plugins")
 *   quietFolder    sessionId => a folder, or null: under our permission rules, a write or edit only inside it is
 *                  allowed once without asking (quiet-writes.js)
 *   root, idleStopMs, now, log
 *   newSessionTimeoutMs  how long session/new may take (60 s)
 *   initializeTimeoutMs  overrides INITIALIZE_TIMEOUT_MS
 *   restartFirstMs, restartMostMs, stableMs   override RESTART_FIRST_MS, RESTART_MOST_MS and STABLE_MS
 *   exportWaitMs   overrides EXPORT_WAIT_MS
 *   ownQuietMs, ownAfterTextMs   override OWN_QUIET_MS and OWN_AFTER_TEXT_MS
 *   stopWaitMs     overrides STOP_WAIT_MS
 *   quietCheckMs, quietStallMs   override QUIET_CHECK_MS and QUIET_STALL_MS
 *   exitWaitMs     overrides EXIT_WAIT_MS
 *   later(fn, ms)  runs `fn` in `ms`, returning a function that cancels it, in place of setTimeout: the later reads of a
 *                  conversation's title (TITLE_AGAIN_MS)
 *   spawn          what starts `opencode acp`, in place of child_process.spawn (the conversation host's runners)
 *   baseEnv()      the environment OpenCode starts from, in place of the extension host's own
 *   openDatabase(file)  opens OpenCode's database read only, in place of node:sqlite (user-times.js)
 *   findOpenCode, startAcp, execFile, isAlive(pid)   test seams
 *   spawnServer    what starts a private server for savedData() (private-server.js), in place of child_process.spawn
 *   storeFrom      overrides STORE_FROM ({ major, minor, patch, text })
 */
function createOpenCode(opts = {}) {
  const now = opts.now || Date.now;
  const log = (line) => { try { if (opts.log) opts.log(line); } catch (_) { /* not logged */ } };
  const root = opts.root || paths.root();
  const cacheFile = path.join(root, 'opencode-models.json');
  const idleStopMs = typeof opts.idleStopMs === 'number' ? opts.idleStopMs : 10 * 60 * 1000;
  const newSessionTimeoutMs = opts.newSessionTimeoutMs > 0 ? opts.newSessionTimeoutMs : NEW_SESSION_TIMEOUT_MS;
  const ownQuietMs = opts.ownQuietMs > 0 ? opts.ownQuietMs : OWN_QUIET_MS;
  const later = typeof opts.later === 'function' ? opts.later : (fn, ms) => {
    const t = setTimeout(fn, ms);
    if (t && typeof t.unref === 'function') t.unref();
    return () => clearTimeout(t);
  };
  const ownAfterTextMs = opts.ownAfterTextMs > 0 ? opts.ownAfterTextMs : OWN_AFTER_TEXT_MS;
  const stopWaitMs = opts.stopWaitMs > 0 ? opts.stopWaitMs : STOP_WAIT_MS;
  const quietCheckMs = opts.quietCheckMs > 0 ? opts.quietCheckMs : QUIET_CHECK_MS;
  const quietStallMs = opts.quietStallMs > 0 ? opts.quietStallMs : QUIET_STALL_MS;
  const exitWaitMs = opts.exitWaitMs > 0 ? opts.exitWaitMs : EXIT_WAIT_MS;
  const initializeTimeoutMs = opts.initializeTimeoutMs > 0 ? opts.initializeTimeoutMs : INITIALIZE_TIMEOUT_MS;
  const restartFirstMs = opts.restartFirstMs > 0 ? opts.restartFirstMs : RESTART_FIRST_MS;
  const restartMostMs = opts.restartMostMs > 0 ? opts.restartMostMs : RESTART_MOST_MS;
  const stableMs = opts.stableMs > 0 ? opts.stableMs : STABLE_MS;
  const find = opts.findOpenCode || server.findOpenCode;
  const start = opts.startAcp || server.startAcp;
  const execFile = opts.execFile || childProcess.execFile;
  const isAlive = opts.isAlive || processAlive;
  /* The environment OpenCode and its subcommands start from: the extension host's, or what opts.baseEnv() gives. */
  const baseEnv = () => (typeof opts.baseEnv === 'function' && opts.baseEnv()) || process.env;
  const exportWaitMs = opts.exportWaitMs > 0 ? opts.exportWaitMs : EXPORT_WAIT_MS;
  /* The `opencode run` outside this extension that writes session `id` now, as its place in the session list names it
     (src/opencode/elsewhere.js writersIn), or '', or a Promise of either: read from /proc on Linux, in a child process
     with a time limit (elsewhere.js writerOf), where a reading that does not finish in time names none; '' elsewhere,
     where the chat page's banner is all that keeps a message from going (src/opencode/outside.js). */
  const outsideWriter = typeof opts.outsideWriter === 'function' ? opts.outsideWriter : (id) => {
    if (process.platform !== 'linux') return '';
    return require('./elsewhere').writerOf(id);
  };
  /* The session capabilities OpenCode last said it has, kept when its process stops. */
  let knownSessionCaps = null;
  let settings = { binaryPath: opts.binaryPath || '', env: { ...(opts.env || {}) }, permissions: opts.permissions !== false, config: opts.config || null,
    quietFolder: typeof opts.quietFolder === 'function' ? opts.quietFolder : null, disabledProviders: providerList(opts.disabledProviders) };

  let proc = null;
  let gen = 0;
  let idleTimer = null;
  let lastAuthError = null;
  let disposed = false;
  let permSeq = 0;
  let turnSeq = 0;
  /* Set once suspend() has let go of OpenCode for the next host. */
  let suspended = false;
  /* The environment of the window whose connection restarted OpenCode for its environment (restartForEnv), which
     OpenCode starts from from then on in place of baseEnv(); null until then. */
  let envGiven = null;
  const handles = new Map();
  const commandsOf = new Map();
  let promptCaps = {};
  const changed = emitter();
  const fireChanged = (sessionId) => changed.fire({ sessionId });

  let cache = { current: '', option: null, contextWindows: {}, major: 0 };
  try {
    const v = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    if (v && typeof v === 'object') cache = { ...cache, ...v, contextWindows: { ...(v.contextWindows || {}) } };
  } catch (_) { /* no cache yet */ }
  function saveCache() {
    try {
      fs.mkdirSync(root, { recursive: true, mode: 0o700 });
      writeAtomic(cacheFile, JSON.stringify(cache), 0o600);
    } catch (e) { log(`saving the model list failed: ${e.message}`); }
  }
  function noteModels(configOptions, isNewSessionDefault) {
    const opt = Array.isArray(configOptions) ? configOptions.find((o) => o && (o.id === 'model' || o.category === 'model')) : null;
    if (!opt) return '';
    const before = JSON.stringify(cache.option ? cache.option.options : null);
    const current = typeof opt.currentValue === 'string' ? opt.currentValue : '';
    let dirty = JSON.stringify(opt.options) !== before;
    if (dirty) cache.option = { id: opt.id, options: opt.options };
    if (isNewSessionDefault && current && current !== cache.current) { cache.current = current; dirty = true; }
    if (dirty) saveCache();
    return current;
  }
  function noteContextWindow(model, size) {
    if (!model || !(size > 0) || cache.contextWindows[model] === size) return;
    cache.contextWindows[model] = size;
    saveCache();
  }

  /* Session id -> its parent session's id, '' for a root. Other windows add to the same file, so when its size or
     modification time has changed, it is read again before each list and merged before each write. It holds the
     newest KINDS_KEPT ids. */
  const kindsFile = path.join(root, 'opencode-sessions.json');
  const stampOf = (st) => `${st.ino}:${st.size}:${st.mtimeMs}`;
  const kindsStamp = () => { try { return stampOf(fs.statSync(kindsFile)); } catch (_) { return ''; } };
  let kindsSeen = kindsStamp();
  function readKinds() {
    try {
      const v = JSON.parse(fs.readFileSync(kindsFile, 'utf8'));
      if (v && v.parents && typeof v.parents === 'object') return new Map(Object.entries(v.parents).filter(([, p]) => typeof p === 'string'));
    } catch (_) { /* none yet */ }
    return new Map();
  }
  let parents = readKinds();
  function noteKinds(pairs) {
    const stamp = kindsStamp();
    if (!stamp || stamp !== kindsSeen) {
      const merged = readKinds();
      for (const [k, v] of parents) if (!merged.has(k)) merged.set(k, v);
      parents = merged;
      kindsSeen = stamp;
    }
    let dirty = false;
    for (const [id, parent] of pairs) {
      if (parents.get(id) === parent) continue;
      parents.delete(id);
      parents.set(id, parent);
      dirty = true;
    }
    while (parents.size > KINDS_KEPT) parents.delete(parents.keys().next().value);
    if (!dirty) return;
    try {
      fs.mkdirSync(root, { recursive: true, mode: 0o700 });
      let written = '';
      writeAtomic(kindsFile, JSON.stringify({ format: 1, parents: Object.fromEntries(parents) }), 0o600,
        { prepare: (tmp) => { written = stampOf(fs.statSync(tmp)); } });
      kindsSeen = written;
    } catch (e) { log(`saving the list of subagent sessions failed: ${e.message}`); }
  }
  const isChild = (id) => !!parents.get(id);

  /* The major version of `p`'s OpenCode, or of the last one seen when no process is up. */
  const lineOf = (p) => (p && p.found && p.found.version && p.found.version.major) || cache.major || 1;

  /* OpenCode 1 saves a session's model, mode and effort only when a message is sent with them, so a model picked
     and not yet used in a message would be lost on a window reload. opencode-choices.json holds such choices until the
     next message, and opening the conversation on OpenCode 1 applies them again. A choice a supervisor made for a
     conversation no window showed is kept there too, marked `asked`, and applied when it opens on either line. The file
     is read again before each write, which keeps the entries other windows wrote. */
  const choicesFile = path.join(root, 'opencode-choices.json');
  function readChoices() {
    try {
      const v = JSON.parse(fs.readFileSync(choicesFile, 'utf8'));
      if (v && typeof v === 'object' && v.format === 1 && v.sessions && typeof v.sessions === 'object') return v.sessions;
    } catch (_) { /* none yet */ }
    return {};
  }
  /* Keeps `choice` ({ model, options }) for `id`, or with null drops what is kept for it. */
  function keepChoice(id, choice) {
    const all = readChoices();
    const cut = now() - CHOICES_KEPT_MS;
    let dirty = false;
    for (const k of Object.keys(all)) if (!all[k] || !(all[k].at > cut)) { delete all[k]; dirty = true; }
    if (choice) { all[id] = { ...choice, at: now() }; dirty = true; } else if (all[id]) { delete all[id]; dirty = true; }
    if (!dirty) return;
    try {
      fs.mkdirSync(root, { recursive: true, mode: 0o700 });
      writeAtomic(choicesFile, JSON.stringify({ format: 1, sessions: all }), 0o600);
    } catch (e) { log(`saving the choices made in ${id} failed: ${e.message}`); }
  }

  /* Parents of `ids` from the rows of OpenCode 2's /api session.list; an id it does not list is taken as a root, so
     each is looked up once. */
  let lookingUp = null;
  function lookUpParents(p, ids) {
    if (lookingUp) return lookingUp;
    lookingUp = new Promise((resolve) => {
      const args = server.subcommandArgs(p.found.version, ['api', 'session.list', '--param', `limit=${LOOKUP_ROWS}`]);
      execFile(p.found.path, args, { timeout: 30000, maxBuffer: 32 * 1024 * 1024, env: server.subcommandEnv(settings.env, baseEnv()), windowsHide: true }, (err, stdout) => {
        const found = [];
        if (err) log(`looking up the subagent sessions failed: ${String(err.message).slice(0, 300)}`);
        else {
          try {
            const v = JSON.parse(String(stdout));
            for (const s of (v && Array.isArray(v.data) ? v.data : [])) {
              if (s && typeof s.id === 'string') found.push([s.id, typeof s.parentID === 'string' ? s.parentID : '']);
            }
          } catch (e) { log(`OpenCode's session.list was not JSON: ${e.message}`); }
        }
        const seen = new Set(found.map(([id]) => id));
        for (const id of ids) if (!seen.has(id)) found.push([id, '']);
        noteKinds(found);
        resolve();
      });
    }).finally(() => { lookingUp = null; });
    return lookingUp;
  }

  /* OpenCode 2's record of its sessions (QUIET_STALL_MS): session id -> { busy, idleAt }, empty when it could not be
     read. */
  function sessionRecords(p) {
    return new Promise((resolve) => {
      const out = new Map();
      const args = server.subcommandArgs(p.found.version, ['api', 'session.list', '--param', `limit=${RECORD_ROWS}`]);
      execFile(p.found.path, args, { timeout: 30000, maxBuffer: 64 * 1024 * 1024, env: server.subcommandEnv(settings.env, baseEnv()), windowsHide: true }, (err, stdout) => {
        if (err) { log(`reading OpenCode's record of its sessions failed: ${String(err.message).slice(0, 300)}`); resolve(out); return; }
        try {
          const v = JSON.parse(String(stdout));
          for (const s of (v && Array.isArray(v.data) ? v.data : [])) {
            if (!s || typeof s.id !== 'string' || !s.time || typeof s.time !== 'object') continue;
            const busyAt = Number(s.time.busy) > 0 ? Number(s.time.busy) : 0;
            const idleAt = Number(s.time.idle) > 0 ? Number(s.time.idle) : 0;
            out.set(s.id, { busy: busyAt > idleAt, idleAt });
          }
        } catch (e) { log(`OpenCode's session.list was not JSON: ${e.message}`); }
        resolve(out);
      });
    });
  }
  /* Looks at the busy conversations every quietCheckMs while there are any (QUIET_STALL_MS). */
  let quietTimer = null;
  let lookingQuiet = false;
  function watchQuiet() {
    if (quietTimer || disposed || suspended) return;
    quietTimer = setInterval(() => { lookQuiet().catch((e) => log(`looking at the busy conversations failed: ${(e && e.message) || e}`)); }, quietCheckMs);
    if (typeof quietTimer.unref === 'function') quietTimer.unref();
  }
  function unwatchQuiet() {
    if (quietTimer) clearInterval(quietTimer);
    quietTimer = null;
  }
  async function lookQuiet() {
    if (lookingQuiet) return;
    const busy = [...handles.values()].filter((x) => !x.disposed && busyHandle(x));
    if (!busy.length || disposed || suspended) { unwatchQuiet(); return; }
    lookingQuiet = true;
    try {
      for (const x of busy) x.checkBackground();
      const p = proc;
      if (!p || p.conn.closed || lineOf(p) < 2) return;
      const quiet = busy.filter((x) => !x.disposed && busyHandle(x) && x.endsByRecord() && !x.waitsOnUser() && x.quietFor() >= quietStallMs);
      if (!quiet.length) return;
      const rows = await sessionRecords(p);
      if (proc !== p) return;
      for (const x of quiet) if (!x.disposed) x.takeRecord(rows);
    } finally { lookingQuiet = false; }
  }

  /* ---------- the checkpoint a later host takes OpenCode on from ---------- */

  const durable = (p) => !!(p && p.child && typeof p.child.checkpoint === 'function');
  /* Writes the checkpoint now (see the top of this file). */
  function save() {
    const p = proc;
    if (!durable(p) || suspended || disposed || !p.info) return;
    const sessions = {};
    for (const h of handles.values()) if (!h.disposed && h.loadedGen === p.gen) sessions[h.id] = h.durable();
    p.child.checkpoint({ engine: 'opencode', format: CHECKPOINT_FORMAT, offset: p.conn.offset, nextId: p.conn.nextId, permSeq, turnSeq,
      found: p.found, info: p.info, env: p.envPrint || null, sessions });
  }
  let saveTimer = null;
  /* For what changes between turns (a title, the commands, a background command ending). */
  function saveSoon() {
    if (saveTimer || !durable(proc)) return;
    saveTimer = setTimeout(() => { saveTimer = null; save(); }, 500);
    if (typeof saveTimer.unref === 'function') saveTimer.unref();
  }
  /* After an answer: the answer reaches OpenCode first, so that a later host asks again rather than never. */
  const saveAfter = () => { if (durable(proc)) setImmediate(save); };

  /* ---------- the process ---------- */

  /* Whether the process was stopped for having no conversation open, until something other than a listing starts it
     again: a listing then answers from what the last listing of its folder returned rather than starting it, so that
     the windows, which list the conversations about once a minute, do not keep it running. */
  let idleStopped = false;
  function armIdle() {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = null;
    if (handles.size || !proc || !(idleStopMs > 0)) return;
    idleTimer = setTimeout(() => { idleTimer = null; if (!handles.size) { idleStopped = true; stopProcess(); } }, idleStopMs);
    if (typeof idleTimer.unref === 'function') idleTimer.unref();
  }

  function onExit(g, info) {
    if (!proc || proc.gen !== g) return;
    const p = proc;
    const tail = p.stderrTail ? p.stderrTail().trim().split('\n').slice(-3).join(' ') : '';
    if (p.stuck) p.stuck.resolve();
    proc = null;
    settleRestart(Promise.resolve());
    if (!disposed) log(`OpenCode stopped: ${info.message}${tail ? ` — ${tail}` : ''}`);
    for (const h of handles.values()) h.processGone();
    noteEnded(p);
    restartSoon();
  }

  /* Counts process `p`'s end toward the wait before the next start, once: back to the first after one that lasted. */
  function noteEnded(p) {
    if (p.ended) return;
    p.ended = true;
    if (p.readyAt && now() - p.readyAt >= stableMs) quickRestarts = 0;
    else if (p.restarted) quickRestarts += 1;
  }

  /* Starts OpenCode again, on its own, after it exited (onExit) or failed to start (ensure) while conversations are open
     here, so that their next message does not wait for it: see RESTART_FIRST_MS. A stop the engine made itself
     (stopProcess) does not come here; a message sent meanwhile starts it at once. */
  let restartTimer = null;
  let quickRestarts = 0;
  const openHere = () => [...handles.values()].some((x) => !x.disposed);
  function restartSoon() {
    if (restartTimer || disposed || suspended || !openHere()) return;
    const wait = Math.min(restartMostMs, restartFirstMs * 2 ** Math.min(quickRestarts, 30));
    log(`OpenCode is not running while conversations are open here: starting it again in ${wait} ms`);
    restartTimer = setTimeout(() => {
      restartTimer = null;
      if (disposed || suspended || (proc && !proc.conn.closed) || !openHere()) return;
      ensure({ restarted: true }).then(() => log('started OpenCode again for the conversations open here'), () => {});
    }, wait);
    if (typeof restartTimer.unref === 'function') restartTimer.unref();
  }

  /* A restart() that came while a turn ran: { done, resolve, forced }, settled once the process it waits to stop has
     stopped, whatever stopped it. The next process starts with the settings as they are when it starts (ensure()),
     those of the latest restart(). `forced` marks one asked for with the settings the process runs with, as after a
     sign-in or a lost event stream, which the windows are not told of (restartState()). */
  let restartPending = null;
  const restartChanged = emitter();
  /* Tells restartState() when it changed. */
  let toldPending = false;
  const fireRestart = () => {
    const st = api.restartState();
    if (st.pending === toldPending) return;
    toldPending = st.pending;
    restartChanged.fire(st);
  };
  function settleRestart(stopped) {
    const r = restartPending;
    restartPending = null;
    if (r) { stopped.then(r.resolve, r.resolve); fireRestart(); }
  }
  /* The restart that waits drops, the settings being back to those the running process started with. */
  function dropRestart(why) {
    const r = restartPending;
    if (!r) return;
    restartPending = null;
    log(`OpenCode does not start again after the running turn: ${why}`);
    r.resolve();
    fireRestart();
  }

  /* What a start of OpenCode from environment `base` with inline configuration `config` (inlineConfig()) would be
     started with: the settings, and what it reads of `base` (server.envPrint), each value as a digest, so that no value
     is kept. */
  function launchPrint(base, config) {
    const digest = (v) => crypto.createHash('sha256').update(String(v)).digest('hex').slice(0, 16);
    const env = {};
    for (const k of Object.keys(settings.env || {}).sort()) env[k] = digest(settings.env[k]);
    return JSON.stringify({ binaryPath: settings.binaryPath, permissions: settings.permissions, quiet: !!settings.quietFolder,
      disabledProviders: settings.disabledProviders, config: digest(JSON.stringify(config === undefined ? null : config)), env, base: server.envPrint(base) });
  }
  /* Whether process `p` was started as OpenCode would be started now, on its version line; not known of one taken on
     from an earlier host. */
  const startsAsNow = (p) => !!(p && p.launch)
    && p.launch === launchPrint(envGiven || baseEnv(), inlineConfig((p.found && p.found.version && p.found.version.major) || 1));
  /* Waits for the turns running to end before OpenCode starts again: settled once the process has stopped, or at once
     when the settings are back to those it was started with before it stopped. */
  function deferRestart() {
    const same = startsAsNow(proc);
    if (restartPending) {
      if (!restartPending.forced && same) { dropRestart('the settings are back to those it runs with'); return Promise.resolve(); }
      return restartPending.done;
    }
    let resolve;
    restartPending = { done: new Promise((r) => { resolve = r; }), resolve, forced: same };
    log('OpenCode settings changed while a turn runs: OpenCode starts again with them once no conversation has a turn running or work in the background');
    fireRestart();
    return restartPending.done;
  }

  function stopProcess() {
    const p = proc;
    proc = null;
    if (!p) { settleRestart(Promise.resolve()); return Promise.resolve(); }
    for (const h of handles.values()) h.processGone();
    const stopped = server.stopAcp(p.child);
    settleRestart(stopped);
    return stopped;
  }

  /*
   * Restarts a process that did not end a stopped turn, once no other conversation has a turn running on it, so that
   * the next message starts a new process and loads the conversation there (ensureLoaded). Until then that
   * conversation's messages wait (p.stuck.done); the others are not interrupted.
   */
  function restartWhenIdle(p, id) {
    if (!p.stuck) {
      let resolve;
      p.stuck = { ids: new Set(), done: new Promise((r) => { resolve = r; }), resolve };
    }
    p.stuck.ids.add(id);
    restartIfIdle();
  }
  /* Whether stopping OpenCode would cut off something of conversation handle `x`: a turn (the user's, or one OpenCode
     began itself, with the prompts it asks), or background commands and subagents still running in OpenCode's process
     (its pending list), which stop with it. */
  const busyHandle = (x) => !!(x.running || x.own || (typeof x.worksNow === 'function' && x.worksNow()));
  const othersBusy = (p) => [...handles.values()].some((x) => !p.stuck.ids.has(x.id) && busyHandle(x));
  const anyBusy = () => [...handles.values()].some(busyHandle);
  /* Called whenever a conversation's status settles or its work in the background ends: restarts for new settings
     (restart()) once no conversation has a turn running or work in the background, and for a turn OpenCode did not
     stop once no other conversation has. */
  function restartIfIdle() {
    const p = proc;
    if (!p || p.restarting) return;
    if (restartPending && !anyBusy()) {
      p.restarting = true;
      log('restarting OpenCode for the settings that changed while a turn ran');
      const stuck = p.stuck;
      stopProcess().then(() => { if (stuck) stuck.resolve(); }, () => { if (stuck) stuck.resolve(); });
      return;
    }
    if (!p.stuck || othersBusy(p)) return;
    p.restarting = true;
    log('restarting OpenCode to end a turn it did not stop');
    stopProcess().then(p.stuck.resolve, p.stuck.resolve);
  }

  async function onRequest(method, params, rpcId) {
    if (method === 'session/request_permission') {
      const h = handles.get(params.sessionId);
      if (!h) return { outcome: { outcome: 'cancelled' } };
      /* A request from before the turn this host took on was answered by the host before it. */
      if (proc && h.before(proc.conn.lineStart)) return NO_ANSWER;
      const known = h.knownAsk(rpcId);
      if (known) return h.askAgain(known, params, rpcId);
      /* Only under our rules: with `permissions: false` every request goes to the user. */
      const quiet = settings.permissions ? quietWrites.answer(params, settings.quietFolder) : null;
      if (quiet) {
        log(`allowed without asking: ${(params.toolCall && params.toolCall.name) || 'a tool'} writing in the conversation's own folder`);
        h.noteQuiet(rpcId);
        return quiet;
      }
      return h.askPermission(params, rpcId);
    }
    if (method === 'elicitation/create') {
      const h = handles.get(params.sessionId);
      const schema = params.requestedSchema;
      if (!h || params.mode !== 'form' || !schema || typeof schema !== 'object') return { action: 'decline' };
      if (proc && h.before(proc.conn.lineStart)) return NO_ANSWER;
      const known = h.knownAsk(rpcId);
      if (known) return h.askAgain(known, params, rpcId);
      return h.askQuestion(params, rpcId);
    }
    throw { code: METHOD_NOT_FOUND, message: `Method not found: ${method}` };
  }

  function onNotification(method, params) {
    if (method === CHILD_UPDATE) {
      const child = params && typeof params.childSessionId === 'string' ? params.childSessionId : '';
      const parent = params ? String(params.parentSessionId || params.rootSessionId || '') : '';
      if (child && parent && !isChild(child)) { noteKinds([[child, parent]]); fireChanged(child); }
      const h = params && (handles.get(params.rootSessionId) || handles.get(params.parentSessionId));
      if (!h || (proc && h.before(proc.conn.lineStart))) return;
      /* A subagent's permission request draws its tool in the parent; only these updates say how that tool ends. */
      if (params.type === 'update' && params.update) h.childTool(params.update);
      h.childUpdate(params);
      return;
    }
    if (method !== 'session/update' || !params) return;
    const u = params.update || {};
    if (u.sessionUpdate === 'config_option_update') noteModels(u.configOptions, false);
    if (u.sessionUpdate === 'available_commands_update' && typeof params.sessionId === 'string') {
      commandsOf.delete(params.sessionId);
      commandsOf.set(params.sessionId, commandList(u.availableCommands));
      while (commandsOf.size > COMMANDS_KEPT) commandsOf.delete(commandsOf.keys().next().value);
    }
    const h = handles.get(params.sessionId);
    if (h && !(proc && h.before(proc.conn.lineStart))) h.onUpdate(u);
  }

  /* The inline configuration OpenCode of version line `line` starts with, beside the permission rules (acpLaunch). */
  function inlineConfig(line) {
    let config = null;
    try {
      config = typeof settings.config === 'function' ? settings.config(line) : settings.config;
    } catch (e) {
      log(`building the extra OpenCode config failed: ${e.message}`);
    }
    if (settings.disabledProviders.length) config = { ...(config && typeof config === 'object' ? config : {}), disabled_providers: settings.disabledProviders };
    return config;
  }

  /* `restarted`: started by restartSoon(), not for something asked of it. */
  /* `listing`: started for a listing of the conversations (listSessions). */
  function ensure({ restarted = false, listing = false } = {}) {
    if (disposed) return Promise.reject(new server.OpenCodeError('disposed', 'OpenCode integration was disposed'));
    if (!listing) idleStopped = false;
    if (proc && !proc.conn.closed) return proc.ready;
    if (restartTimer) { clearTimeout(restartTimer); restartTimer = null; }
    const base = envGiven || baseEnv();
    let found;
    try {
      found = find({ configured: settings.binaryPath, env: { ...base, ...settings.env } });
    } catch (e) {
      return Promise.reject(e);
    }
    const g = ++gen;
    try { fs.mkdirSync(root, { recursive: true, mode: 0o700 }); } catch (_) { /* cwd falls back below */ }
    const line = (found.version && found.version.major) || 1;
    const config = inlineConfig(line);
    const started = start({ bin: found.path, version: found.version, env: settings.env, permissions: settings.permissions, config, cwd: fs.existsSync(root) ? root : undefined,
      baseEnv: base, spawn: opts.spawn });
    let exited;
    const gone = new Promise((r) => { exited = r; });
    const conn = createConnection(started.child, { log, onRequest, onNotification, onExit: (info) => { exited(); onExit(g, info); } });
    const p = { gen: g, conn, child: started.child, stderrTail: started.stderrTail, found, info: null, ready: null, gone, restarted, readyAt: 0,
      envPrint: server.envPrint({ ...base, ...settings.env }), launch: launchPrint(base, config) };
    p.ready = conn.request('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      /* Child updates also keep a subagent's output out of its parent's stream, where 2.x puts it otherwise. */
      clientCapabilities: {
        fs: { readTextFile: false, writeTextFile: false },
        terminal: false,
        elicitation: { form: {} },
        session: { compaction: {} },
        _meta: { [CHILD_UPDATES]: true },
      },
      clientInfo: { name: brand.packageName, version: clientVersion() },
    }, { timeoutMs: initializeTimeoutMs }).then((r) => {
      if (!r || r.protocolVersion !== PROTOCOL_VERSION) {
        throw new server.OpenCodeError('protocol', `OpenCode at ${found.path} speaks ACP version ${r && r.protocolVersion}, not ${PROTOCOL_VERSION}.`);
      }
      p.info = {
        version: found.version,
        agent: r.agentInfo || null,
        capabilities: r.agentCapabilities || {},
        authMethods: Array.isArray(r.authMethods) ? r.authMethods : [],
      };
      knownSessionCaps = (p.info.capabilities && p.info.capabilities.sessionCapabilities) || {};
      const pc = p.info.capabilities.promptCapabilities;
      promptCaps = pc && typeof pc === 'object' ? pc : {};
      const major = (found.version && found.version.major) || 0;
      if (major && cache.major !== major) { cache.major = major; saveCache(); }
      p.readyAt = now();
      return p;
    }).catch((e) => {
      if (proc === p) proc = null;
      server.stopAcp(started.child);
      noteEnded(p);
      restartSoon();
      const tail = started.stderrTail().trim().split('\n').slice(-3).join(' ');
      if (e instanceof server.OpenCodeError) throw e;
      const said = `OpenCode did not start: ${e.message}${tail ? ` (${tail})` : ''}`;
      /* An OpenCode too old to list the conversations with may also have no `acp` to start: the version says what to do. */
      if (server.tooOld(found.version)) { log(said); throw server.tooOldError(found.version); }
      throw new server.OpenCodeError('startFailed', said);
    });
    proc = p;
    armIdle();
    return p.ready;
  }

  const caps = (p) => (p && p.info && p.info.capabilities) || {};
  const sessionCaps = (p) => caps(p).sessionCapabilities || {};

  /*
   * Whether process `p` went away under a prompt it had sent nothing for, given the prompt's `result` or `error`: its
   * connection closed (it exited, or could not be written to and then exits), or it answered as cancelled, or that its
   * server is gone, and exited within exitWaitMs, as 2.4.1 does on its way out after SIGTERM.
   */
  async function wentAway(p, result, error) {
    if (!p || !p.conn) return false;
    const going = error ? p.conn.closed || error.code === -32000 || /server is unavailable/i.test(String(error.message || ''))
      : !!result && result.stopReason === 'cancelled';
    if (!going) return false;
    if (p.conn.closed) return true;
    if (!p.gone) return false;
    let t = null;
    const late = new Promise((r) => { t = setTimeout(() => r(false), exitWaitMs); if (t.unref) t.unref(); });
    const gone = await Promise.race([p.gone.then(() => true), late]);
    clearTimeout(t);
    return gone;
  }

  /* ---------- subcommands ---------- */

  /* The OpenCode in use, or the one that would start; throws like findOpenCode. */
  const foundNow = () => (proc && proc.found ? proc.found : find({ configured: settings.binaryPath, env: { ...baseEnv(), ...settings.env } }));

  /* The environment `acp` starts with (acpLaunch, inline configuration included), without its server password, as a
     subcommand's (subcommandEnv): a private server in it reads what the conversations read. */
  function storeEnv(found) {
    const line = (found.version && found.version.major) || 1;
    const launch = server.acpLaunch({ bin: found.path, version: found.version, env: settings.env, permissions: settings.permissions, config: inlineConfig(line),
      baseEnv: envGiven || baseEnv() });
    const e = { ...launch.env };
    delete e.OPENCODE_SERVER_PASSWORD;
    return server.subcommandEnv({}, e);
  }
  const realPath = (p) => { try { return fs.realpathSync(p); } catch (_) { return p; } };

  /*
   * storeEnv() for a private server that reads saved data, which then starts no MCP server: one that lives through its
   * folder's start connects every server configured there (2.4.1, measured), as `acp` does for a conversation. A policy
   * denying them goes in the inline configuration, and in NO_MCP_FILE, which OPENCODE_CONFIG names unless it is set
   * already: a policy of the inline configuration ranks below the project's, whose allow would start a server again, and
   * that file's does not (measured). experimental.policies' integration.use of "mcp:*" is the form OpenCode 2 takes
   * before 2.2.3 and after, which reads it as mcp.use.
   */
  function noMcpEnv(found) {
    const env = storeEnv(found);
    let inline = {};
    try { const v = JSON.parse(env.OPENCODE_CONFIG_CONTENT || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) inline = v; } catch (_) { inline = {}; }
    env.OPENCODE_CONFIG_CONTENT = JSON.stringify(server.deepMerge(inline, NO_MCP));
    if (!env.OPENCODE_CONFIG) {
      const file = path.join(root, NO_MCP_FILE);
      const text = `${JSON.stringify(NO_MCP, null, 2)}\n`;
      try {
        let was = '';
        try { was = fs.readFileSync(file, 'utf8'); } catch (_) { was = ''; }
        if (was !== text) { fs.mkdirSync(root, { recursive: true, mode: 0o700 }); fs.writeFileSync(file, text); }
        env.OPENCODE_CONFIG = file;
      } catch (e) { log(`writing ${file} failed: ${e.message}; a project that allows an MCP server may have it start for this reading`); }
    }
    return env;
  }

  /* Runs `opencode <args>` (subcommandArgs adds --standalone on 2.x); resolves { stdout, stderr }, or rejects with an
     OpenCodeError of `code` carrying OpenCode's error message. */
  function runSub(found, args, code, { timeout = 30000, maxBuffer = 8 * 1024 * 1024 } = {}) {
    return new Promise((resolve, reject) => {
      execFile(found.path, server.subcommandArgs(found.version, args), { timeout, maxBuffer, env: server.subcommandEnv(settings.env, baseEnv()), windowsHide: true }, (err, stdout, stderr) => {
        if (!err) { resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') }); return; }
        let why = '';
        try { const v = JSON.parse(String(stdout)); if (v && typeof v.message === 'string') why = v.message; } catch (_) { /* not JSON */ }
        reject(new server.OpenCodeError(code, (why || String(stderr || err.message)).replace(ANSI, '').trim().slice(0, 300)));
      });
    });
  }

  /* Where OpenCode compacts a conversation in folder `cwd` on model `model` with a window of `window` tokens on its own
     (compaction-point.js): 0 when it does not, or when that cannot be known. The folder's settings and models come from
     `opencode api config.get` and `model.list` in a private server, one after the other (each starts an OpenCode for a
     second or so), read at most once in COMPACTION_READ_MS for each folder and OpenCode. The settings are those
     OpenCode reads for the folder in this environment: the configuration Agent Tower adds when it starts `acp` holds no
     compaction settings. */
  const compactionReads = new Map();
  async function compactionPoint(cwd, model, window) {
    let found;
    try { found = foundNow(); } catch (_) { return 0; }
    if (!cwd || !compactionPoints.knows(found.version)) return 0;
    const key = `${found.path}\0${cwd}`;
    let r = compactionReads.get(key);
    if (!r || now() - r.at >= COMPACTION_READ_MS) {
      compactionReads.delete(key);
      r = { at: now(), read: compactionFacts(found, cwd) };
      compactionReads.set(key, r);
      while (compactionReads.size > COMPACTION_READS_KEPT) compactionReads.delete(compactionReads.keys().next().value);
    }
    const { entries, models } = await r.read;
    return compactionPoints.pointOf({ version: found.version, entries, models, model, window });
  }
  /* { entries, models } of folder `cwd`: config.get's documents (null when it could not be read) and model.list's rows. */
  async function compactionFacts(found, cwd) {
    const read = (op) => runSub(found, ['api', op, '--param', `location[directory]=${cwd}`], 'compactionRead', { timeout: 60000 }).then((x) => JSON.parse(x.stdout));
    let entries = null;
    try { const v = await read('config.get'); entries = Array.isArray(v) ? v : null; } catch (e) { log(`reading OpenCode's settings for ${cwd} failed: ${e.message}`); }
    if (!entries) return { entries: null, models: [] };
    let models = [];
    try { const v = await read('model.list'); models = v && Array.isArray(v.data) ? v.data : []; } catch (e) { log(`reading OpenCode's models for ${cwd} failed: ${e.message}`); }
    return { entries, models };
  }

  /* The export of a session, parsed, or null; never rejects. */
  function exportOf(found, id) {
    const major = (found && found.version && found.version.major) || 1;
    return runSub(found, major >= 2 ? ['session', 'export', id] : ['export', id], 'exportFailed', { timeout: 60000, maxBuffer: EXPORT_BUFFER })
      .then((r) => JSON.parse(r.stdout), (e) => { log(`exporting ${id} for its times failed: ${e.message}`); return null; })
      .catch((e) => { log(`the export of ${id} was not JSON: ${e.message}`); return null; });
  }

  /* A prompt OpenCode's ACP failed because the provider refused the sign-in says no more than "provider authentication
     required" (its translate.ts failure), whatever the provider said: an expired token, a model the account may not use.
     The provider's words are read from the session's export, as a reopened conversation shows them, for
     PROVIDER_WORDS_MS at most; the error is `error` as it is when the export has none. */
  async function withProviderWords(found, id, error) {
    if (!error || error.code !== AUTH_REQUIRED || String(error.message || '').trim() !== AUTH_REQUIRED_WORDS) return error;
    let t = null;
    const late = new Promise((resolve) => { t = setTimeout(() => resolve(null), PROVIDER_WORDS_MS); if (t.unref) t.unref(); });
    const said = times.lastFailureOf(await Promise.race([exportOf(found, id), late]));
    clearTimeout(t);
    const data = said && said.data && typeof said.data === 'object' ? said.data : {};
    const words = said ? String((typeof said.message === 'string' && said.message) || (typeof data.message === 'string' && data.message) || '') : '';
    if (!words.trim()) return error;
    return { message: words, code: error.code,
      data: { ...(error.data && typeof error.data === 'object' ? error.data : {}), errorName: String(said.type || said.name || 'provider.auth'), status: Number(said.status || data.statusCode) || 0 } };
  }

  let exportsRunning = 0;
  const exportsWaiting = [];
  function exportInTurn(found, id) {
    let begin = null;
    const started = new Promise((resolve) => { begin = resolve; });
    const result = started.then(() => exportOf(found, id)).finally(() => {
      exportsRunning--;
      const next = exportsWaiting.shift();
      if (next) { exportsRunning++; next(); }
    });
    if (exportsRunning < EXPORTS_AT_ONCE) { exportsRunning++; begin(); } else exportsWaiting.push(begin);
    return { started, result };
  }

  /* Waits up to `waitMs` for the export: a replay shown without its times keeps none. Resolves with the times lookup,
     or null. */
  async function timesAfter(exporting, after, waitMs) {
    try { await after; } catch (_) { /* the caller handles it */ }
    await exporting.started;
    let t = null;
    const late = new Promise((resolve) => { t = setTimeout(() => resolve(null), waitMs); if (t.unref) t.unref(); });
    const v = await Promise.race([exporting.result, late]);
    clearTimeout(t);
    if (!v) return null;
    return times.lookupOf(v);
  }

  /* ---------- one conversation ---------- */

  function makeHandle(id, cwd, title) {
    const m = mapper.createMapper({ now });
    const subs = new Set();
    const queue = [];
    let heldSeq = 0;
    const asks = new Map();
    /* Forms OpenCode's question tool is waiting on: requestId -> { resolve }. */
    const questions = new Map();
    /* Subagents of this conversation: child session id -> { title, status, mapper, toolId }; and the subagent tool
       call each was started by, once known. */
    const children = new Map();
    const childTool = new Map();
    const h = {
      id,
      cwd,
      title: title || '',
      status: 'idle',
      waitingTool: '',
      waitingKind: '',
      commandList: commandsOf.get(id) || [],
      lastUserAt: 0,
      lastReplyAt: 0,
      model: '',
      modelGen: 0,
      loadedGen: 0,
      events: [],
      replay: null,
      /* Shell commands moved to the background: tool call id -> { pid, title, status }. */
      background: new Map(),
      running: null,
      /* A turn OpenCode began on its own: { turnId, timer, afterText, tools, retrying }. */
      own: null,
      worksNow: () => pendingNow().length > 0,
      /* When OpenCode last said something of the conversation, or its turn or a look at OpenCode's record began
         (QUIET_STALL_MS). */
      heardAt: now(),
      /* The shown config options as OpenCode last reported them, and values chosen here not yet sent. */
      config: [],
      pendingOptions: new Map(),
      /* The effort the user last chose here (or OpenCode had recorded when the conversation opened). OpenCode 2.4.1
         puts a session back on 'default' each time its model is set, so after a model change this effort is chosen
         again if the new model offers it. */
      effortChoice: '',
      /* The mode and effort chosen here, and whether opencode-choices.json keeps a choice of this conversation. */
      chosen: new Map(),
      choiceKept: false,
      choiceSeq: 0,
      disposed: false,
      /* For the checkpoint (save()): the state the turn that runs started from, the byte of OpenCode's output it began
         at, and the requests asked in it by their JSON-RPC id. */
      base: null,
      turnFrom: 0,
      turnAsks: new Map(),
      /* Taken on from an earlier host (takeOver()): the lines before `skipBefore` were its, the requests of the turn
         it ran by id, and that turn, started again by resumeTurn(). The first two hold for the program taken on, until
         it goes (processGone()). */
      skipBefore: 0,
      replayAsks: null,
      taken: null,
    };
    /* A message that begins a turn has a userMessageTaken once an OpenCode takes it (taken()), and none when none
       does (src/engines/contract.js takenSignal). */
    Object.defineProperty(h, 'takenSignal', { value: true, enumerable: true });
    let optionsKey = '[]';

    /* Where OpenCode compacts this conversation on its own, for the box over the context ring: the model and window last
       asked about and when, and the `context` event that last gave the page the point, which a listener that comes
       later gets too. Asked again for another model or window, or COMPACTION_READ_MS later; given again only when the
       point is another (0 once compaction.auto is turned off). */
    let compactAsked = null;
    let compactEvent = null;
    function noteCompaction(window) {
      const model = h.model;
      if (!model || !(window > 0) || h.disposed) return;
      const key = `${model}\0${window}`;
      if (compactAsked && compactAsked.key === key && now() - compactAsked.at < COMPACTION_READ_MS) return;
      compactAsked = { key, at: now() };
      compactionPoint(h.cwd, model, window).then((at) => {
        if (h.disposed || h.model !== model) return;
        const sent = compactEvent && compactEvent.modelId === model && compactEvent.window === window ? compactEvent.autoCompactAt : 0;
        if (at === sent) return;
        compactEvent = { type: 'context', window, autoCompactAt: at, modelId: model };
        emit([compactEvent]);
      }, (e) => log(`working out where OpenCode compacts ${id} failed: ${(e && e.message) || e}`));
    }

    function emit(evs) {
      let moved = false;
      for (const ev of evs) {
        if (ev.type === 'title') h.title = ev.title;
        if (ev.type === 'usage' && m.contextWindow) { noteContextWindow(h.model, m.contextWindow); noteCompaction(m.contextWindow); }
        if (ev.type === 'background' || ev.type === 'subagent') moved = true;
        for (const fn of [...subs]) { try { fn(ev); } catch (e) { log(`a listener of ${id} failed: ${(e && e.stack) || e}`); } }
      }
      if (moved) { notePending(); if (h.worksNow()) watchQuiet(); }
      if (evs.length && !h.running && !h.own) saveSoon();
    }
    /* What a later host needs to start the conversation again from here. */
    function snapshotState() {
      return { title: h.title, config: h.config, commandList: h.commandList, lastUserAt: h.lastUserAt, lastReplyAt: h.lastReplyAt, background: [...h.background],
        children: [...children].map(([cid, c]) => [cid, { title: c.title, status: c.status, toolId: c.toolId, mapper: c.mapper.snapshot() }]), childTool: [...childTool],
        optionsKey, pendingKey, mapper: m.snapshot() };
    }
    function restoreState(b) {
      if (!b || typeof b !== 'object') return;
      if (typeof b.title === 'string') h.title = b.title;
      if (Array.isArray(b.config)) h.config = b.config;
      if (Array.isArray(b.commandList)) h.commandList = b.commandList;
      h.lastUserAt = Number(b.lastUserAt) || 0;
      h.lastReplyAt = Number(b.lastReplyAt) || 0;
      h.background = new Map(Array.isArray(b.background) ? b.background : []);
      children.clear();
      for (const [cid, c] of Array.isArray(b.children) ? b.children : []) {
        const cm = mapper.createMapper({ now });
        cm.restore(c && c.mapper);
        children.set(cid, { title: String((c && c.title) || ''), status: (c && c.status) || 'running', toolId: String((c && c.toolId) || ''), mapper: cm });
      }
      childTool.clear();
      for (const [cid, t] of Array.isArray(b.childTool) ? b.childTool : []) childTool.set(cid, t);
      if (typeof b.optionsKey === 'string') optionsKey = b.optionsKey;
      if (typeof b.pendingKey === 'string') pendingKey = b.pendingKey;
      m.restore(b.mapper);
    }
    /* The end of a turn: nothing to start again from, and nothing asked in it any more. What the conversation still
       waits for is sent then, changed or not (src/engines/contract.js reportsPending). */
    function turnOver() {
      h.base = null;
      h.turnAsks = new Map();
      save();
      notePending(true);
    }
    /* What the conversation still waits for once its turn is over (src/engines/contract.js `pending`): its commands
       in the background and its subagents that run, sent again whenever that list changes, and at the end of each
       turn (`always`). The conversation host closes an idle one once its latest such list is empty. */
    let pendingKey = '';
    function pendingNow() {
      const items = [];
      for (const b of h.background.values()) if (b.status === 'running') items.push({ kind: 'command', label: String(b.title || '') });
      for (const c of children.values()) if (c.status === 'running') items.push({ kind: 'subagent', label: String(c.title || '') });
      return items;
    }
    function notePending(always) {
      const items = pendingNow();
      const key = JSON.stringify(items);
      if (key === pendingKey && always !== true) return;
      pendingKey = key;
      const ev = { type: 'pending', items };
      for (const fn of [...subs]) { try { fn(ev); } catch (e) { log(`a listener of ${id} failed: ${(e && e.stack) || e}`); } }
      /* A restart that was waiting for this work can go ahead now. */
      if (!items.length) restartIfIdle();
    }
    function setStatus(status, tool, kind) {
      const waitingTool = status === 'waiting' ? (tool || h.waitingTool) : '';
      const waitingKind = status === 'waiting' ? (kind || h.waitingKind || 'permission') : '';
      if (h.status === status && h.waitingTool === waitingTool && h.waitingKind === waitingKind) return;
      h.status = status;
      h.waitingTool = waitingTool;
      h.waitingKind = waitingKind;
      if (status !== 'idle') { h.heardAt = now(); watchQuiet(); }
      fireChanged(id);
    }
    /* The status once an answer has come: waiting on the newest request still open, otherwise working or idle. */
    function settleStatus() {
      const open = [...asks.values(), ...questions.values()].sort((a, b) => a.seq - b.seq).pop();
      if (open) setStatus('waiting', open.tool, open.kind);
      else setStatus(h.running || h.own ? 'working' : 'idle');
      restartIfIdle();
    }
    /* Gives up on a stopped turn still running after stopWaitMs. */
    function watchStop(item) {
      if (item.stopTimer) return;
      item.stopTimer = setTimeout(() => {
        const p = proc;
        if (h.running !== item || !p) return;
        const busy = [...handles.values()].some((x) => x !== h && (x.running || x.own));
        log(`OpenCode did not stop the turn of ${id} within ${stopWaitMs / 1000}s; ${busy ? 'it restarts once the other conversations\' turns end' : 'restarting it'}`);
        item.giveUp(new server.OpenCodeError('stuck', `OpenCode did not stop the turn within ${Math.round(stopWaitMs / 1000)} seconds, so it was ended here. ${busy
          ? 'OpenCode restarts once no other conversation using this OpenCode is running a turn, and a message you send here waits until then.'
          : 'OpenCode restarts, and the conversation carries on with the next message.'}`));
        restartWhenIdle(p, id);
      }, stopWaitMs);
      if (typeof item.stopTimer.unref === 'function') item.stopTimer.unref();
    }
    function cancelAsks() {
      for (const a of asks.values()) { a.resolve({ outcome: { outcome: 'cancelled' } }); const k = h.turnAsks.get(a.rpcId); if (k) k.cancelled = true; }
      asks.clear();
      for (const q of questions.values()) { q.resolve({ action: 'cancel' }); const k = h.turnAsks.get(q.rpcId); if (k) k.cancelled = true; }
      questions.clear();
    }
    /* Answers the requests subagent `cid` asked and still waits on as cancelled, as a client answers those of a turn it
       cancels, and settles their cards. OpenCode 2.4.1 interrupts a subagent on session/close but waits on the client's
       answer to a request it asked (it takes cancelled as a rejection), so until then the subagent still runs. */
    function cancelAsksOf(cid) {
      let any = false;
      for (const [requestId, a] of [...asks]) {
        if (a.child !== cid) continue;
        asks.delete(requestId);
        a.resolve({ outcome: { outcome: 'cancelled' } });
        const k = h.turnAsks.get(a.rpcId);
        if (k) { k.cancelled = true; k.decision = 'cancelled'; }
        emit(m.settled(requestId, 'cancelled'));
        any = true;
      }
      for (const [requestId, q] of [...questions]) {
        if (q.child !== cid) continue;
        questions.delete(requestId);
        q.resolve({ action: 'cancel' });
        const k = h.turnAsks.get(q.rpcId);
        if (k) { k.cancelled = true; k.action = 'cancel'; }
        emit([{ type: 'questionSettled', requestId, action: 'cancel' }]);
        any = true;
      }
      if (!any) return;
      settleStatus();
      ownArm();
      saveAfter();
    }

    /* contracts.js ConfigOption[] of the shown options. */
    function publicOptions() {
      return h.config.map((o) => ({
        id: o.id,
        name: String(o.name || o.id),
        value: typeof o.currentValue === 'string' ? o.currentValue : '',
        values: o.options.filter((x) => x && typeof x.value === 'string').map((x) => {
          const v = { value: x.value, name: String(x.name || x.value) };
          if (typeof x.description === 'string' && x.description) v.description = x.description;
          return v;
        }),
      }));
    }
    /* OpenCode's configOptions, from any reply or config_option_update. Setting the mode answers with the old value and
       sends the new one in a config_option_update right after (2.4.1), so `asked` keeps the value just requested. */
    function noteConfig(configOptions, asked) {
      if (!Array.isArray(configOptions)) return;
      h.config = SHOWN_OPTIONS.map((k) => configOptions.find((o) => o && o.id === k && Array.isArray(o.options))).filter(Boolean).map((o) => ({ ...o }));
      for (const [k, v] of [...(asked || []), ...h.pendingOptions]) {
        const o = h.config.find((x) => x.id === k);
        if (o && o.options.some((x) => x && x.value === v)) o.currentValue = v;
      }
      const opts = publicOptions();
      const key = JSON.stringify(opts);
      if (key === optionsKey) return;
      optionsKey = key;
      emit([{ type: 'options', options: opts }]);
    }
    /* The effort a turn runs with, for the figures under its reply; '' for OpenCode's 'default'. A value chosen
       here and not yet answered counts: the message that follows goes only after it has been set. */
    function effortNow() {
      const o = h.config.find((x) => x.id === 'effort');
      const v = h.pendingOptions.has('effort') ? h.pendingOptions.get('effort') : (o && typeof o.currentValue === 'string' ? o.currentValue : '');
      return v && v !== 'default' ? v : '';
    }
    /* The mode (OpenCode's agent: build, plan) a turn runs in, counted as effortNow counts the effort; '' while OpenCode
       offers none. */
    function modeNow() {
      const o = h.config.find((x) => x.id === 'mode');
      const v = h.pendingOptions.has('mode') ? h.pendingOptions.get('mode') : (o && typeof o.currentValue === 'string' ? o.currentValue : '');
      return v || '';
    }
    /* A value stays pending until OpenCode has answered, so a config_option_update of an earlier change arriving
       meanwhile (seen on 2.4.1) does not show the old value again. One loop at a time sends them, in the order chosen,
       and takes in values chosen while it runs. */
    let applying = null;
    /* implementPlan()'s promise while it switches the mode and sends. */
    let implementing = null;
    function applyOptions(p) {
      if (applying) return applying;
      applying = (async () => {
        while (h.pendingOptions.size && !p.conn.closed) {
          const [k, v] = h.pendingOptions.entries().next().value;
          let r;
          try {
            r = await p.conn.request('session/set_config_option', { sessionId: id, configId: k, value: v });
          } finally {
            if (h.pendingOptions.get(k) === v) h.pendingOptions.delete(k);
          }
          noteConfig(r && r.configOptions, [[k, v]]);
        }
      })().finally(() => { applying = null; });
      return applying;
    }

    /* ---------- a turn OpenCode started itself ---------- */

    function ownBegin() {
      if (h.running || h.own || h.disposed) return;
      /* It begins with the line being taken, which a later host reads again. */
      h.base = snapshotState();
      h.turnFrom = proc ? proc.conn.turnFrom : 0;
      h.turnAsks = new Map();
      const turnId = `t${now().toString(36)}-${++turnSeq}`;
      h.own = { turnId, at: now(), model: h.model || undefined, effort: effortNow() || undefined, mode: modeNow() || undefined, timer: null, afterText: false, tools: new Set(), retrying: false };
      setStatus('working');
      emit(m.beginOwn(turnId, h.own.at, h.own.model, h.own.effort, h.own.mode));
      checkBackground();
      save();
    }
    function ownArm() {
      const own = h.own;
      if (!own) return;
      if (own.timer) clearTimeout(own.timer);
      own.timer = null;
      if (asks.size || questions.size || own.tools.size || own.retrying) return;
      own.timer = setTimeout(() => { if (h.own === own) ownEnd(); }, own.afterText ? ownAfterTextMs : ownQuietMs);
      if (typeof own.timer.unref === 'function') own.timer.unref();
    }
    /* Notes from an update which tools are running, whether a retry is waiting and whether the latest output is reply
       text. */
    function ownNote(u) {
      const own = h.own;
      if (!own) return;
      const k = u.sessionUpdate;
      if ((k === 'tool_call' || k === 'tool_call_update') && typeof u.toolCallId === 'string') {
        if (u.status === 'completed' || u.status === 'failed') own.tools.delete(u.toolCallId);
        else own.tools.add(u.toolCallId);
      }
      if (k === 'session_info_update' && u._meta && Object.prototype.hasOwnProperty.call(u._meta, mapper.RETRY_META)) own.retrying = !!u._meta[mapper.RETRY_META];
      if (k === 'agent_message_chunk' || k === 'agent_thought_chunk' || k === 'tool_call' || k === 'tool_call_update') own.afterText = k === 'agent_message_chunk';
      ownArm();
    }
    /* Whether an update that comes while no turn runs here shows OpenCode working: output, a new tool call, a retry,
       a compaction starting. */
    function startsOwn(u) {
      const k = u.sessionUpdate;
      if (k === 'agent_message_chunk' || k === 'agent_thought_chunk') return !!(u.content && u.content.type === 'text' && u.content.text);
      if (k === 'tool_call') return true;
      if (k === 'tool_call_update') return typeof u.toolCallId === 'string' && !m.toolName(u.toolCallId);
      if (k === 'session_info_update') return !!(u._meta && u._meta[mapper.RETRY_META]);
      if (k === 'compaction_update') return u.status === 'in_progress';
      return false;
    }
    function ownEnd(error, aborted) {
      const own = h.own;
      if (!own) return;
      if (own.timer) clearTimeout(own.timer);
      h.own = null;
      const evs = m.end(aborted ? { stopReason: 'cancelled' } : { stopReason: 'end_turn' }, error || undefined);
      emit(evs);
      const endEv = evs.find((e) => e.type === 'turnEnd');
      if (endEv && endEv.reason !== 'aborted') h.lastReplyAt = endEv.at;
      settleStatus();
      checkBackground();
      turnOver();
      const p = proc;
      if (p && !p.conn.closed && !error) refreshTitle(p);
    }

    /* ---------- subagents ---------- */

    function subagentEvent(cid, c) {
      const ev = { type: 'subagent', childId: cid, title: c.title, status: c.status };
      if (c.toolId) ev.toolId = c.toolId;
      return ev;
    }
    /* Which subagent a tool call belongs to, from an id of the form `<child session id>:<call id>`; null if none. */
    function subagentOf(toolCallId) {
      const i = typeof toolCallId === 'string' ? toolCallId.indexOf(':') : -1;
      if (i <= 0) return null;
      const cid = toolCallId.slice(0, i);
      const c = children.get(cid);
      if (!c && !/^ses_/.test(cid)) return null;
      return { childId: cid, title: c ? c.title : '' };
    }
    /* The subagent tool call that started `cid`, named by the call's result once it completes. */
    function linkChild(cid, toolId) {
      childTool.set(cid, toolId);
      const c = children.get(cid);
      if (!c || c.toolId === toolId) return;
      c.toolId = toolId;
      emit([subagentEvent(cid, c)]);
    }
    /* Before that, a guess among the subagent calls not linked yet: the newest whose description equals the
       subagent's title (OpenCode titles the child session with it), else the newest. */
    function guessTool(cid, title) {
      const linked = new Set([...children.values()].map((c) => c.toolId).filter(Boolean));
      const calls = m.toolCalls().filter((t) => SUBAGENT_TOOLS.has(t.name) && !linked.has(t.id)).reverse();
      const named = calls.find((t) => t.input && t.input.description === title);
      const pick = named || calls[0];
      return pick ? pick.id : '';
    }

    /* ---------- shell commands in the background ---------- */

    /* A shell tool call that ended by moving its command to the background (2.4.1: rawOutput.metadata holds shellID,
       pid and status "running"). Returns the event to emit, or null. */
    function backgroundOf(u, live) {
      if (!u || u.sessionUpdate !== 'tool_call_update' || u.status !== 'completed' || typeof u.toolCallId !== 'string') return null;
      const meta = u.rawOutput && u.rawOutput.metadata;
      const pid = meta && Number(meta.pid);
      if (!meta || typeof meta.shellID !== 'string' || meta.status !== 'running' || !(pid > 0)) return null;
      if (h.background.has(u.toolCallId)) return null;
      const call = ((h.replay && h.replay.mapper) || m).toolCalls().find((t) => t.id === u.toolCallId);
      const title = String((call && call.input && call.input.command) || (u.rawInput && u.rawInput.command) || u.title || meta.shellID).split('\n')[0].slice(0, 200);
      if (!live && !isAlive(pid)) return null;
      const b = { pid, title, status: 'running', shellId: meta.shellID };
      h.background.set(u.toolCallId, b);
      return { type: 'background', id: u.toolCallId, kind: 'shell', title, status: 'running', pid, at: now() };
    }
    /* Each background command whose process has gone is reported done. */
    function checkBackground() {
      const evs = [];
      for (const [cid, b] of h.background) {
        if (b.status !== 'running' || isAlive(b.pid)) continue;
        b.status = 'done';
        evs.push({ type: 'background', id: cid, kind: 'shell', title: b.title, status: 'done', pid: b.pid, at: now() });
      }
      if (evs.length) emit(evs);
    }

    async function applyModel(p) {
      if (!h.model) return;
      try {
        const r = await p.conn.request('session/set_config_option', { sessionId: id, configId: 'model', value: h.model });
        noteConfig(r && r.configOptions);
      } catch (e) {
        if (e.code !== METHOD_NOT_FOUND) throw e;
        await p.conn.request('session/set_model', { sessionId: id, modelId: h.model });
      }
      h.modelGen = p.gen;
      await keepEffort(p);
    }
    function rememberChoice() {
      if (lineOf(proc) >= 2) return;
      keepChoice(id, { model: h.model, options: Object.fromEntries(h.chosen) });
      h.choiceKept = true;
      h.choiceSeq += 1;
    }
    function forgetChoice() {
      if (!h.choiceKept) return;
      h.choiceKept = false;
      keepChoice(id, null);
    }
    async function takeChoice(kept, p) {
      try {
        const options = kept.options && typeof kept.options === 'object' ? Object.entries(kept.options).filter(([k, v]) => SHOWN_OPTIONS.includes(k) && typeof v === 'string') : [];
        for (const [k, v] of options) h.chosen.set(k, v);
        const effort = options.find(([k]) => k === 'effort');
        if (effort) h.effortChoice = effort[1];
        const model = typeof kept.model === 'string' ? modelValue(kept.model) : '';
        if (model && model !== h.model) { h.model = model; await applyModel(p); }
        for (const [k, v] of options) {
          const o = h.config.find((x) => x.id === k);
          if (o && o.currentValue !== v && o.options.some((x) => x && x.value === v)) h.pendingOptions.set(k, v);
        }
        if (h.pendingOptions.size) await applyOptions(p);
        h.choiceKept = true;
      } catch (e) {
        log(`choosing again what was chosen in ${id} failed: ${e.message}`);
        keepChoice(id, null);
      }
    }
    async function keepEffort(p) {
      const want = h.effortChoice;
      const o = h.config.find((x) => x.id === 'effort');
      if (!want || want === 'default' || !o || o.currentValue === want || h.pendingOptions.has('effort') || !o.options.some((x) => x && x.value === want)) return;
      try {
        const r = await p.conn.request('session/set_config_option', { sessionId: id, configId: 'effort', value: want });
        noteConfig(r && r.configOptions, [['effort', want]]);
      } catch (e) { log(`choosing the effort ${want} again for ${id} failed: ${e.message}`); }
    }

    /* A process started after this conversation was opened has not seen it: load it there without replaying. With
       `item`, a message the last process went away under, item.recorded says whether the replay ends with it
       unanswered, which says that process recorded it. */
    async function ensureLoaded(p, item) {
      if (h.loadedGen === p.gen) return;
      let current = '';
      h.replay = { mapper: null, events: null, last: item ? { seen: false, mid: '', text: '', answered: false } : null };
      try {
        const r = await p.conn.request('session/load', { sessionId: id, cwd: h.cwd, mcpServers: [] }, { timeoutMs: 120000 });
        current = noteModels(r && r.configOptions, false);
        noteConfig(r && r.configOptions);
        const last = h.replay.last;
        const flat = (s) => String(s || '').replace(/\s+/g, '');
        if (item && last) item.recorded = !!flat(item.text) && last.seen && !last.answered && flat(last.text).startsWith(flat(item.text));
      } finally {
        h.replay = null;
      }
      h.loadedGen = p.gen;
      /* Not for the model OpenCode already has: setting it again resets the effort (see effortChoice). */
      h.modelGen = current && current === h.model ? p.gen : 0;
    }

    /* The replay's last user message, and whether the agent said anything after it (ensureLoaded). A user chunk of a
       plugin's, for the model only, is not one. */
    function noteReplayed(last, u) {
      const k = u && u.sessionUpdate;
      if (k === 'user_message_chunk') {
        const c = u.content;
        const text = c && c.type === 'text' ? String(c.text || '') : '';
        const audience = c && c.annotations && c.annotations.audience;
        if (!text || /^\s*<system-update>/.test(text) || (Array.isArray(audience) && audience.length && !audience.includes('user'))) return;
        const mid = typeof u.messageId === 'string' ? u.messageId : '';
        if (!last.seen || (mid ? mid !== last.mid : last.answered)) Object.assign(last, { seen: true, mid, text: '', answered: false });
        last.text += text;
      } else if (k === 'agent_message_chunk' || k === 'agent_thought_chunk' || k === 'tool_call') last.answered = true;
    }

    /* The later read of the title under way (TITLE_AGAIN_MS): a function that cancels it, or null. */
    let titleAgain = null;
    const cancelTitleAgain = () => { if (titleAgain) { const c = titleAgain; titleAgain = null; try { c(); } catch (_) { /* gone */ } } };
    /* Reads the conversation's title as session/list gives it; while it is still OpenCode's default, reads it again
       after each wait of `waits` in turn. */
    async function refreshTitle(p, waits = TITLE_AGAIN_MS) {
      cancelTitleAgain();
      if (!sessionCaps(p).list) return;
      let t = '';
      try {
        const r = await p.conn.request('session/list', { cwd: h.cwd });
        const s = r && Array.isArray(r.sessions) ? r.sessions.find((x) => x.sessionId === id) : null;
        t = s ? mapper.normalizeTitle(s.title) : '';
        if (t && t !== h.title) emit([{ type: 'title', title: t }]);
        fireChanged(id);
      } catch (e) { log(`reading the title of ${id} failed: ${e.message}`); return; }
      if (t || h.title || h.disposed || !waits.length) return;
      titleAgain = later(() => {
        titleAgain = null;
        const q = proc;
        if (!h.disposed && !h.title && q && !q.conn.closed) refreshTitle(q, waits.slice(1));
      }, waits[0]);
    }

    async function runOne(item) {
      /* A message from the user ends the turn OpenCode started on its own; on OpenCode's side the message joins that
         turn or starts the next one. */
      if (h.own) ownEnd();
      h.base = snapshotState();
      h.turnAsks = new Map();
      h.running = item;
      const turnId = `t${now().toString(36)}-${++turnSeq}`;
      const sentAt = now();
      Object.assign(item, { turnId, sentAt, model: h.model || undefined, effort: effortNow() || undefined, mode: modeNow() || undefined });
      /* The messages the turn takes up: the item's own, or those Send all now sent together (togetherOf()). */
      const parts = item.parts || [item];
      /* A wake-up's message and a notice of Agent Tower's are not the user's either (tower-turns.js). */
      if (parts.some((q) => !notTyped(q.text) && !isTowerTurn(q.text))) h.lastUserAt = sentAt;
      setStatus('working');
      const began = m.begin(turnId, parts[0].text, sentAt, item.model, item.effort, parts[0].attachments, item.mode);
      for (const q of parts.slice(1)) began.push(m.userMessage(q.text, sentAt, q.attachments));
      /* A message held behind the turn before this one is taken up: it takes its held row's place. Either way the
         message has an id of the engine's own, which withdraws it if no OpenCode takes it (finish). */
      item.shownId = item.heldId || `sent:${id}:${turnId}`;
      for (const q of parts) q.shownId = q.heldId || item.shownId;
      let shownNo = 0;
      for (const e of began) if (e.type === 'userMessage') Object.assign(e, { messageId: parts[shownNo++].shownId, ownId: true });
      if (item.heldId) began.push(queueEvent());
      emit(began);
      let p = null;
      let result;
      let error;
      /* OpenCode's word for a process that went before it took the message (view-model.js OPENCODE_EXIT). */
      const stopped = () => ({ message: 'OpenCode stopped', code: -32000 });
      /* OpenCode not starting ends the turn as not started (finish). */
      const up = () => ensure().catch((e) => { item.notStarted = true; throw e; });
      try {
        /* A process that went away under the prompt before it began on it, as one on its way out after SIGTERM does,
           did not take the message: it goes to the next process in this same turn, once, unless the next one's replay
           says the last one recorded it. A Stop while OpenCode starts ends the turn (item.waiting). */
        for (let again = false; ; again = true) {
          item.waiting = true;
          /* Whether an `opencode run` writes the conversation (send()), waited for before OpenCode is asked for: when one
             does, the message is not sent and the turn ends saying why (finish). OpenCode is asked for once that is
             known, so that the process the message goes to is the one running then. */
          const outside = item.outside;
          item.outside = null;
          if (outside) {
            const writer = await Promise.race([outside, item.givenUp]);
            if (writer) {
              log(`a message to ${id} was not sent: ${writer} writes it`);
              item.refusedFor = writer;
              error = { message: outsideError(writer).message, code: 'outside' };
              break;
            }
          }
          p = await Promise.race([up(), item.givenUp]);
          if (p.stuck && p.stuck.ids.has(id)) {
            /* This process did not stop the conversation's last turn: the message goes to the one that replaces it. */
            item.waiting = true;
            await Promise.race([p.stuck.done, item.givenUp]);
            p = await Promise.race([up(), item.givenUp]);
          }
          item.waiting = false;
          await ensureLoaded(p, again ? item : undefined);
          if (again && item.recorded) { error = stopped(); break; }
          if (h.model && h.modelGen !== p.gen) await applyModel(p);
          if (h.pendingOptions.size) await applyOptions(p);
          if (item.aborted) { result = { stopReason: 'cancelled' }; break; }
          item.sent = true;
          item.began = false;
          /* Skipped when something was picked while this turn ran: that choice is not in this message. */
          const choiceAt = h.choiceSeq;
          const conn = p.conn;
          const prompting = conn.request('session/prompt', { sessionId: id, prompt: item.prompt }, { timeoutMs: 0, onId: (rid) => { item.promptId = rid; h.turnFrom = conn.offset; } });
          /* The answer the turn takes when OpenCode's record says it is over with none come (takeRecord()). */
          const endedThere = new Promise((r) => { item.endAs = r; });
          save();
          let failed = null;
          try { result = await Promise.race([prompting, item.givenUp, endedThere]); } catch (e) { failed = e; result = undefined; }
          item.endAs = null;
          if (!item.aborted && !item.began && await wentAway(p, result, failed)) {
            item.sent = false;
            item.promptId = undefined;
            result = undefined;
            if (again) { error = stopped(); break; }
            log(`OpenCode stopped before it began on the message sent to ${id}: it goes to the next OpenCode`);
            continue;
          }
          if (failed) throw failed;
          /* Answered, and not stopped: OpenCode took it, though it sent nothing for it. */
          if (!item.aborted && result && result.stopReason !== 'cancelled') taken(item);
          if (h.choiceSeq === choiceAt) forgetChoice();
          break;
        }
      } catch (e) {
        error = e;
      }
      item.waiting = false;
      if (error && !item.aborted) error = await withProviderWords(foundNow(), id, error);
      finish(item, p, result, error);
    }

    /* OpenCode took the message of `item`, the turn's own, or the messages it sent together: the userMessageTaken of
       each, once (see takenSignal above). */
    function taken(item) {
      if (item.began) return;
      item.began = true;
      const ids = (item.parts || [item]).map((q) => q.shownId).filter(Boolean);
      if (ids.length) emit(ids.map((messageId) => ({ type: 'userMessageTaken', messageId })));
    }

    /* The end of the turn of `item`, once its prompt has its answer (`result`) or failed (`error`). */
    function finish(item, p, result, error) {
      if (item.stopTimer) clearTimeout(item.stopTimer);
      cancelAsks();
      if (item.aborted && error && error.code !== 'stuck') error = { message: 'aborted', code: 0 };
      else if (item.notStarted && error) error = { message: error.message, code: 'notStarted', ...notInstalledOf(error) };
      /* No OpenCode took the message: OpenCode did not start or went away under it, or the turn stopped first. It is
         withdrawn after the turn's end, which says why to whoever handed it on (src/delivery-receipt.js), and the
         page gives its words back to the message box. */
      const unsent = !item.sent && !item.recorded && (!!error || item.aborted) && !!item.shownId;
      const evs = m.end(result, error);
      /* A message an `opencode run` kept from going (runOne): its turnEnd is the one send() gives for it. */
      if (item.refusedFor) for (const e of evs) if (e.type === 'turnEnd') Object.assign(e, { reason: 'error', error: outsideError(item.refusedFor) });
      emit(evs);
      const endEv = evs.find((e) => e.type === 'turnEnd');
      if (endEv && endEv.reason !== 'aborted') h.lastReplyAt = endEv.at;
      if (endEv && endEv.error && endEv.error.kind === 'auth') lastAuthError = { at: now(), model: h.model, message: endEv.error.message };
      else if (endEv && endEv.reason !== 'error' && h.model.startsWith(`${BEDROCK}/`)) lastAuthError = null;
      h.running = null;
      settleStatus();
      checkBackground();
      turnOver();
      /* OpenCode no longer reads the events of its own server (mapper.js streamLost), for any conversation: it starts
         again, as for new settings, once no conversation runs a turn or has work in the background. */
      if (endEv && endEv.error && endEv.error.kind === 'disconnected' && p && proc === p && !p.streamLost) {
        p.streamLost = true;
        log(`OpenCode lost the events of its server in a turn of ${id}: it starts again once no conversation runs a turn or has work in the background`);
        api.restart({}).catch((e) => log(`starting OpenCode again after it lost the events of its server failed: ${(e && e.message) || e}`));
      }
      item.done(endEv || null);
      if (unsent) setImmediate(() => { if (!h.disposed) emit((item.parts || [item]).map((q) => ({ type: 'userMessageWithdrawn', messageId: q.shownId, reason: 'unsent' }))); });
      if (p && !error) refreshTitle(p);
    }

    /* The next queued message, while no turn runs, unless the queue is held (interrupt()). A message sendOne() put first
       goes alone; the ones Send all now marked go together (nextItem()). */
    async function drain() {
      while (queue.length && !h.running && !h.disposed && !h.heldQueue) await runOne(nextItem());
    }
    /* What the next turn takes from the queue: its first message, or, when Send all now marked it (sendNow()), it and
       the marked ones after it, as many as one prompt holds, as one item (togetherOf()). */
    function nextItem() {
      const first = queue.shift();
      if (!first.together) return first;
      const parts = [first];
      while (queue.length && queue[0].together && messageBytes(promptOf([...parts, queue[0]])) <= MAX_MESSAGE_BYTES) parts.push(queue.shift());
      return parts.length > 1 ? togetherOf(parts) : first;
    }
    /* The prompt of the messages `parts` sent together: their blocks in the order sent, the words of each after a blank
       line. */
    function promptOf(parts) {
      const prompt = [];
      for (const q of parts) {
        const blocks = q.prompt.slice();
        const at = blocks.findIndex((b) => b && b.type === 'text');
        if (at >= 0 && prompt.some((b) => b && b.type === 'text')) blocks[at] = { ...blocks[at], text: `\n\n${blocks[at].text}` };
        prompt.push(...blocks);
      }
      return prompt;
    }
    /* The messages `parts`, in the order sent, as the one item of a turn, with one prompt (promptOf()), as Claude Code's
       program takes up the messages that waited as one message to the model. Each message keeps its own row (runOne)
       and its send() resolves with the turn's end. */
    function togetherOf(parts) {
      let giveUp;
      const givenUp = new Promise((_, reject) => { giveUp = reject; });
      givenUp.catch(() => {});
      return { parts, text: parts.map((q) => q.text).filter(Boolean).join('\n\n'), extra: {}, prompt: promptOf(parts), attachments: parts.flatMap((q) => q.attachments),
        done: (end) => { for (const q of parts) q.done(end); }, aborted: false, sent: false, givenUp, giveUp, outside: null, heldId: parts[0].heldId };
    }

    /* The messages held behind the running turn (each with its `heldId`), as a `queue` event names them. */
    function queueEvent() {
      return { type: 'queue', messageIds: queue.filter((q) => q.heldId).map((q) => q.heldId) };
    }
    /* Every held message leaves the queue unsent, for `reason`: its send() resolves with null and its row goes. */
    function withdrawAll(reason) {
      const gone = queue.splice(0);
      for (const item of gone) item.done(null);
      const held = gone.filter((q) => q.heldId);
      if (held.length) emit([...held.map((q) => ({ type: 'userMessageWithdrawn', messageId: q.heldId, reason })), queueEvent()]);
    }
    /* Stops the running turn, or the one OpenCode began on its own; the messages queued behind it stay queued. */
    function stopRunning() {
      cancelAsks();
      if (h.running || h.own) {
        if (h.running) {
          h.running.aborted = true;
          if (h.running.waiting) h.running.giveUp(new Error('aborted'));
          else watchStop(h.running);
        }
        if (proc && !proc.conn.closed) proc.conn.notify('session/cancel', { sessionId: id });
        save();
      }
      if (h.own) ownEnd(null, true);
    }

    Object.assign(h, {
      on(listener) {
        if (typeof listener !== 'function') return () => {};
        subs.add(listener);
        /* Where OpenCode compacts, once known, for a listener that came after it was given. */
        const given = compactEvent;
        if (given) setImmediate(() => { if (subs.has(listener) && compactEvent === given) { try { listener(given); } catch (e) { log(`a listener of ${id} failed: ${(e && e.stack) || e}`); } } });
        /* What it waits for, for a listener that comes while no turn runs, such as the conversation host's for one
           opened from the list: the end of a running turn sends it (turnOver()). */
        setImmediate(() => {
          if (!subs.has(listener) || h.disposed || h.running || h.own) return;
          try { listener({ type: 'pending', items: pendingNow() }); } catch (e) { log(`a listener of ${id} failed: ${(e && e.stack) || e}`); }
        });
        return () => { subs.delete(listener); };
      },
      /* Asks where OpenCode compacts this conversation on its own, for a window of `window` tokens (noteCompaction()). */
      noteCompaction,
      /* Resolves with the turnEnd event once this message's turn is over; never rejects. `extra` is { images, documents,
         files }, or an array taken as the images. */
      send(text, extra) {
        const x = Array.isArray(extra) ? { images: extra } : (extra && typeof extra === 'object' ? extra : {});
        /* A message of images alone has no text block. */
        const prompt = String(text || '').trim() ? [{ type: 'text', text: String(text) }] : [];
        const attachments = [];
        for (const img of Array.isArray(x.images) ? x.images : []) {
          if (!img || typeof img.data !== 'string' || !img.data) continue;
          const mediaType = img.mediaType || img.mimeType || 'image/png';
          prompt.push({ type: 'image', mimeType: mediaType, data: img.data });
          attachments.push(mapper.imageAttachment(typeof img.name === 'string' && img.name ? img.name : 'image', mediaType, img.data));
        }
        const documents = documentBlocks(x.documents, promptCaps.embeddedContext === true);
        prompt.push(...documents.prompt);
        attachments.push(...documents.shown);
        const files = fileBlocks(x.files, promptCaps.embeddedContext === true);
        prompt.push(...files.prompt);
        attachments.push(...files.shown);
        if (h.disposed) return Promise.resolve(null);
        /* A message too large for OpenCode is not sent: its turnEnd says why, and the page shows that and puts the words
           back (src/host/send-blocked.js). The page takes no more files and images than that (attachments().maxBytes). */
        const bytes = messageBytes(prompt);
        if (bytes > MAX_MESSAGE_BYTES) {
          log(`a message to ${id} was not sent: it comes to ${bytes} bytes, over ${MAX_MESSAGE_BYTES}`);
          return Promise.resolve({ type: 'turnEnd', reason: 'error', at: now(), error: tooLargeError(bytes) });
        }
        /* `outside`, when given, is a Promise of outsideWriter()'s answer, which the turn waits for before the message
           goes to OpenCode (runOne). */
        const enqueue = (outside = null) => new Promise((resolve) => {
          /* Rejected by watchStop, or when the turn is stopped while it waits for a restart. */
          let giveUp;
          const givenUp = new Promise((_, reject) => { giveUp = reject; });
          givenUp.catch(() => {});
          const item = { text: String(text || ''), extra: x, prompt, attachments, done: resolve, aborted: false, sent: false, givenUp, giveUp, outside };
          /* Behind a running turn the message is held, shown at once at the end of the conversation, until its turn
             takes it up (runOne) or it is taken back. */
          if (h.running || queue.length) item.heldId = `held:${id}:${now().toString(36)}-${++heldSeq}`;
          queue.push(item);
          /* A message sent lets the messages an interrupt held go, ahead of it. */
          h.heldQueue = false;
          if (item.heldId) {
            const shown = { type: 'userMessage', text: item.text, at: now(), messageId: item.heldId, ownId: true, held: true };
            if (attachments.length) shown.attachments = attachments;
            emit([shown, queueEvent()]);
          }
          drain();
        });
        /* A message that would start a turn while an `opencode run` writes the conversation is not sent: two programs
           would write it at once. Its turnEnd says why, and the page shows that and puts the words back
           (src/host/send-blocked.js). Where outsideWriter() answers at once, that is known here and no turn starts.
           Where it answers with a Promise (the reading of /proc in a child process), the message is queued and its turn
           begins at once all the same, as for any other message, so that what is picked or stopped meanwhile applies
           to it; the turn waits for the answer before it asks for OpenCode, and ends with that turnEnd, sending nothing,
           when a writer is found (runOne). */
        if (!h.running && !h.own && !queue.length) {
          let writer = '';
          try { writer = outsideWriter(id); } catch (_) { writer = ''; }
          if (writer && typeof writer.then === 'function') return enqueue(Promise.resolve(writer).then((w) => String(w || ''), () => ''));
          if (writer) {
            log(`a message to ${id} was not sent: ${writer} writes it`);
            return Promise.resolve({ type: 'turnEnd', reason: 'error', at: now(), error: outsideError(String(writer)) });
          }
        }
        return enqueue();
      },
      /* Takes held message `messageId` back before its turn: its send() resolves with null. */
      async takeBack(messageId) {
        const i = queue.findIndex((q) => q.heldId && q.heldId === messageId);
        if (i < 0) return false;
        const [item] = queue.splice(i, 1);
        item.done(null);
        emit([{ type: 'userMessageWithdrawn', messageId, reason: 'takenBack' }, queueEvent()]);
        return true;
      },
      /* The page's Send all now, which it offers on the newest held message as Claude Code's panel does: stops the
         running turn so that every message held now, `messageId` among them, goes next, all in one prompt, in the order
         sent (nextItem()). One sent later waits for that turn. */
      async sendNow(messageId) {
        if (!queue.some((q) => q.heldId && q.heldId === messageId)) return false;
        for (const q of queue) if (q.heldId) q.together = true;
        h.heldQueue = false;
        if (h.running || h.own) stopRunning();
        else drain();
        return true;
      },
      /* The page's Send now on held message `messageId`: stops the running turn so that this message alone goes next;
         the others wait behind it in the order sent, and go after it as they would after any turn. */
      async sendOne(messageId) {
        const i = queue.findIndex((q) => q.heldId && q.heldId === messageId);
        if (i < 0) return false;
        const [item] = queue.splice(i, 1);
        item.together = false;
        queue.unshift(item);
        h.heldQueue = false;
        if (h.running || h.own) stopRunning();
        else drain();
        return true;
      },
      queueActions() {
        return { takeBack: true, sendNow: true, sendOne: true };
      },
      queued() {
        return queue.filter((q) => q.heldId).map((q) => ({ messageId: q.heldId, text: q.text, attachments: q.attachments }));
      },
      /* The messages OpenCode has not been given yet, in order: first the running turn's own message, or each it sends
         together, marked running: true, while its prompt has not gone to OpenCode, then those queued behind it. */
      unsent() {
        const r = h.running;
        const first = r && !r.sent && !r.aborted ? (r.parts || [r]).map((q) => ({ text: q.text, extra: q.extra, running: true })) : [];
        return [...first, ...queue.map((item) => ({ text: item.text, extra: item.extra }))];
      },
      /* Stops every command the conversation's shell started that still runs, one started with background true or
         moved to the background, and one it detached, by the OPENCODE_SESSION_ID each carries
         (src/host/agent-stop.js stopSession): OpenCode's own stop ends a turn and leaves them running. Then the
         background events of those that ended follow. Promise of { ok, said } (src/engines/contract.js). */
      async stopAllBackground() {
        const own = proc && proc.child && proc.child.pid ? [proc.child.pid] : [];
        const r = await stopSession({ sessionId: id, protect: own });
        checkBackground();
        return { ok: r.ok, said: r.said };
      },
      /* Stops the running turn and drops the messages queued behind it. */
      abort() {
        withdrawAll('discarded');
        stopRunning();
      },
      /* Stops the running turn and keeps the messages queued behind it, which run once it has stopped: the session
         list's Stop... with its messages kept (src/host/conversation-stop.js). */
      stopTurn() {
        stopRunning();
      },
      /* Stops the running turn as OpenCode's own interrupt does (its session.interrupt with resume, which leaves the
         prompts queued for the next turn where they are): the messages queued behind it stay queued and are not sent
         until another message is sent, when they go first and in order, or Send now sends them all at once (sendNow()).
         The page's Stop and Esc. */
      interrupt() {
        if (queue.length) h.heldQueue = true;
        stopRunning();
      },
      async setModel(model) {
        const v = modelValue(model);
        if (!v) return;
        /* A model chosen during a turn is applied before the next one: modelGen 0 marks it as not yet set. */
        if (v !== h.model) h.modelGen = 0;
        h.model = v;
        rememberChoice();
        const p = proc;
        if (p && !p.conn.closed && h.loadedGen === p.gen && !h.running) await applyModel(p);
      },
      getModel() { return h.model; },
      /* Sets the effort to use with a model chosen while a turn runs. OpenCode lists a model's efforts only once that
         model is set, so the effort is chosen then, if the model offers it (see effortChoice). */
      preferEffort(value) {
        const v = String(value || '');
        if (!v) return;
        h.effortChoice = v;
        h.chosen.set('effort', v);
        rememberChoice();
      },
      /* The mode and effort OpenCode offers for this conversation (contracts.js ConfigOption[]); [] when it offers none. */
      options() { return publicOptions(); },
      /* Takes effect from the next turn: sent now when nothing runs, otherwise before the next message goes. */
      async setOption(optionId, value) {
        const o = h.config.find((x) => x.id === optionId);
        if (!o) throw new server.OpenCodeError('unsupported', `OpenCode offers no ${optionId} setting for this conversation.`);
        const v = String(value);
        if (!o.options.some((x) => x && x.value === v)) throw new server.OpenCodeError('badRequest', `${v} is not one of the ${optionId} values OpenCode offers.`);
        if (optionId === 'effort') h.effortChoice = v;
        h.chosen.set(optionId, v);
        rememberChoice();
        h.pendingOptions.delete(optionId);
        h.pendingOptions.set(optionId, v);
        noteConfig(h.config);
        const p = proc;
        if (p && !p.conn.closed && h.loadedGen === p.gen && !h.running && !h.own) await applyOptions(p);
      },
      /* Implement this plan?, asked on the page once a turn in plan mode has ended as it should: leaves plan mode for
         build (the first other mode OpenCode lists where it lists no build) and then asks OpenCode to carry out the plan
         it proposed, as Codex's page does. The message goes only once OpenCode has taken the mode: setOption waits for
         its answer while nothing runs, and a turn sends what is still to be set before its prompt (runOne). A second
         ask while one goes gets the first's promise, so the message goes once. Resolves as send(). */
      implementPlan() {
        if (implementing) return implementing;
        const o = h.config.find((x) => x.id === 'mode');
        const values = o ? o.options.filter((x) => x && typeof x.value === 'string' && x.value) : [];
        const build = values.find((x) => x.value === 'build') || values.find((x) => x.value !== 'plan');
        if (!build) return Promise.reject(new server.OpenCodeError('unsupported', 'OpenCode offers no mode to carry out a plan in for this conversation.'));
        if (h.running || h.own || queue.length) return Promise.reject(new server.OpenCodeError('busy', 'Wait for the turn to end before implementing the plan.'));
        implementing = (async () => {
          if (modeNow() !== build.value) await h.setOption('mode', build.value);
          if (modeNow() !== build.value) throw new server.OpenCodeError('badRequest', `OpenCode did not switch this conversation to ${build.name || build.value}.`);
          return h.send(IMPLEMENT_PLAN);
        })().finally(() => { implementing = null; });
        return implementing;
      },
      respondPermission(requestId, decision) {
        const a = asks.get(requestId);
        if (!a) return false;
        asks.delete(requestId);
        const kinds = decision === 'allowSession' ? ['allow_always', 'allow_once']
          : decision === 'allowOnce' ? ['allow_once'] : ['reject_once', 'reject_always'];
        const opt = kinds.map((k) => a.options.find((o) => o && o.kind === k)).find(Boolean);
        a.resolve(opt ? { outcome: { outcome: 'selected', optionId: opt.optionId } } : { outcome: { outcome: 'cancelled' } });
        const k = h.turnAsks.get(a.rpcId);
        if (k) k.decision = decision;
        emit(m.settled(requestId, decision));
        settleStatus();
        ownArm();
        saveAfter();
        return true;
      },
      /*
       * Answers a form OpenCode's question tool asked: { action: 'accept', content } with the values by property name,
       * or { action: 'decline' } / { action: 'cancel' }, after which 2.4.1 ends the turn as cancelled. False when the
       * request is no longer open.
       */
      respondQuestion(requestId, answer) {
        const q = questions.get(requestId);
        if (!q) return false;
        questions.delete(requestId);
        const action = answer && (answer.action === 'accept' || answer.action === 'decline') ? answer.action : 'cancel';
        const content = answer && answer.content && typeof answer.content === 'object' && !Array.isArray(answer.content) ? answer.content : {};
        q.resolve(action === 'accept' ? { action, content } : { action });
        const k = h.turnAsks.get(q.rpcId);
        if (k) { k.action = action; if (action === 'accept') k.content = content; }
        /* The answer goes with it: a page drawn again from the events the conversation host keeps shows the form as
           it was filled in. */
        emit([{ type: 'questionSettled', requestId, action, ...(action === 'accept' ? { answer: { ...content } } : {}) }]);
        settleStatus();
        ownArm();
        saveAfter();
        return true;
      },
      /* The slash commands OpenCode offers this conversation, as it last listed them: [{ name, description }]. */
      commands() { return h.commandList.slice(); },
      /* The version of the OpenCode running, as its --version printed it; '' while none runs or it printed none. */
      programVersion() {
        const v = proc && proc.info && proc.info.version;
        return v && typeof v.text === 'string' ? v.text : '';
      },
      /* What a message may carry besides text: images when OpenCode's promptCapabilities allow them, PDF and text
         files when they allow embedded context (documentBlocks()), files and selections always; and at most how many
         bytes of them with its words (MAX_MESSAGE_BYTES). */
      attachments() {
        const embedded = promptCaps.embeddedContext === true;
        return { images: promptCaps.image === true, files: true, selection: true, pdf: embedded, text: embedded, maxBytes: MAX_MESSAGE_BYTES };
      },
      /* The saved conversation as AgentEvents, for the UI to redraw (empty for one created in this window): of a long one
         its latest turns, and with `opts.before` the turns before them, a page at a time (host/turn-pages.js). */
      history(opts) { return Promise.resolve(turnPages.historyPage(h.events.slice(), opts, 'opencode')); },
      checkBackground() { checkBackground(); },
      /* Whether one subagent can be stopped on its own (stopSubagent()): where OpenCode offers session/close (2.x), which
         interrupts a session it runs no turn of over ACP, as its terminal interface's Interrupt subagent does. Stopping
         the turn leaves the subagents running: 2.x runs them in the background. */
      stopsSubagents() {
        const c = proc && proc.info ? sessionCaps(proc) : knownSessionCaps;
        return !!(c && c.close);
      },
      /* Stops subagent `childId` of this conversation, one that runs, with session/close on its session, and then
         answers the requests it waits on as cancelled (cancelAsksOf()). It counts as stopped once OpenCode says it no
         longer runs (its child_update status), given STOP_WAIT_MS. Promise of { ok, said }, `said` a sentence for the
         user when nothing was stopped. */
      async stopSubagent(childId) {
        const c = children.get(String(childId || ''));
        if (!c || c.status !== 'running') return { ok: false, said: 'It has already ended.' };
        if (!h.stopsSubagents()) return { ok: false, said: 'This OpenCode cannot stop one subagent on its own.' };
        const p = proc;
        if (!p || p.conn.closed) return { ok: false, said: 'OpenCode is not running, so it cannot be stopped from here.' };
        try {
          await p.conn.request('session/close', { sessionId: String(childId) }, { timeoutMs: STOP_WAIT_MS });
        } catch (e) {
          return { ok: false, said: `OpenCode could not stop it: ${(e && e.message) || e}` };
        }
        cancelAsksOf(String(childId));
        for (let waited = 0; c.status === 'running' && waited < STOP_WAIT_MS; waited += 100) await new Promise((r) => setTimeout(r, 100));
        return c.status === 'running' ? { ok: false, said: 'OpenCode answered, but it still runs.' } : { ok: true, said: '' };
      },
      /* Whether this OpenCode can give the conversation's changes (sessionChanges()): OpenCode 2 from
         session-changes.js FIRST on; false when none is found. */
      showsChanges() {
        try { return sessionChanges.gives(foundNow().version); } catch (_) { return false; }
      },
      /*
       * What the conversation changed in its folder from its first turn to its last, as OpenCode's snapshots of the
       * folder have it (session-changes.js): `opencode api session.diff` in a private server, from its first user
       * message to its last, which come from OpenCode's database (or its export, where that cannot be read). Resolves
       * { files: [{ file, status, additions, deletions, patch }], root, repository, snapshots }: `file` relative to
       * `root`, the Git repository the folder is in (the folder itself when it is in none, `repository` false);
       * `snapshots` whether any reply has a snapshot, null when not known. A turn that runs counts up to its last
       * finished step.
       */
      async sessionChanges() {
        const found = foundNow();
        if (!sessionChanges.gives(found.version)) throw new server.OpenCodeError('unsupported', `Showing a conversation's changes needs OpenCode ${sessionChanges.FIRST.text} or later.`);
        const where = sessionChanges.repositoryOf(h.cwd);
        const out = { files: [], root: where.root, repository: where.repository, snapshots: null };
        let turns = null;
        try { turns = sessionChanges.turnsOf(await databaseFile(), id, { open: opts.openDatabase }); } catch (e) { log(`reading the turns of ${id} from OpenCode's database failed: ${(e && e.message) || e}`); }
        let first = turns ? turns.first : '';
        let last = turns ? turns.last : '';
        if (turns) out.snapshots = turns.snapshots;
        else {
          const look = times.lookupOf(await exportOf(found, id));
          const users = look && Array.isArray(look.users) ? look.users.filter((u) => u && typeof u.id === 'string' && u.id) : [];
          first = users.length ? users[0].id : '';
          last = users.length ? users[users.length - 1].id : '';
        }
        if (!first) return out;
        const r = await runSub(found, ['api', 'session.diff', '--param', `sessionID=${id}`, '--param', `from=${first}`, '--param', `to=${last || first}`], 'changesFailed',
          { timeout: 60000, maxBuffer: EXPORT_BUFFER });
        let v;
        try { v = JSON.parse(r.stdout); } catch (_) { throw new server.OpenCodeError('changesFailed', 'OpenCode\'s list of the conversation\'s changes could not be read.'); }
        if (!v || !Array.isArray(v.data)) throw new server.OpenCodeError('changesFailed', (v && typeof v.message === 'string' && v.message) || 'OpenCode did not list the conversation\'s changes.');
        out.files = sessionChanges.filesOf(v);
        return out;
      },
      remoteCalls: ['stopSubagent', 'sessionChanges', 'implementPlan', 'stopTurn', 'interrupt'],
      remoteFields: ['stopsSubagents', 'programVersion', 'showsChanges', 'runsNow'],
      /* Whether the conversation's program runs now (src/engines/contract.js runsNow): it is loaded on the OpenCode that
         runs, as summary() gives `live`. */
      runsNow() { const p = proc; return !h.disposed && !!p && !p.conn.closed && h.loadedGen === p.gen; },
      /* Loads the conversation again from OpenCode (after a rewind) and resolves with its history, as history() gives
         it. Refused while a turn runs. */
      async reload() {
        if (h.running || h.own) throw new server.OpenCodeError('busy', 'Wait for the turn to end, or stop it.');
        const p = await ensure();
        const r = await replayInto(p, h);
        noteConfig(r && r.configOptions);
        /* The page starts its sums again from this history, which carries no cost. */
        m.resetCost();
        return h.events.slice();
      },
      /* A subagent running in the background asks through its parent, possibly while the parent's turn is over. Its
         tool call id starts with the subagent's session id. */
      /* `rpcId` is the request's JSON-RPC id; `again` the requestId it had under an earlier host (askAgain()). */
      askPermission(params, rpcId, again = '') {
        return new Promise((resolve) => {
          if (!h.running && !h.own) ownBegin();
          if (h.running && h.running.sent) taken(h.running);
          const seq = again ? permSeq : ++permSeq;
          const requestId = again || `p${seq}`;
          const r = m.permission(requestId, params.toolCall);
          const from = subagentOf(params.toolCall && params.toolCall.toolCallId);
          if (from) for (const ev of r.events) if (ev.type === 'permission' || ev.type === 'toolCall') ev.subagent = from;
          asks.set(requestId, { resolve, rpcId, options: Array.isArray(params.options) ? params.options : [], tool: r.tool, kind: 'permission', seq, child: from ? from.childId : '' });
          if (rpcId !== undefined) h.turnAsks.set(rpcId, { rpcId, requestId, kind: 'permission' });
          ownArm();
          setStatus('waiting', r.tool, 'permission');
          emit(r.events);
          save();
        });
      },
      askQuestion(params, rpcId, again = '') {
        return new Promise((resolve) => {
          if (!h.running && !h.own) ownBegin();
          if (h.running && h.running.sent) taken(h.running);
          const seq = again ? permSeq : ++permSeq;
          const requestId = again || `q${seq}`;
          const from = subagentOf(params.toolCallId);
          questions.set(requestId, { resolve, rpcId, tool: 'question', kind: 'question', seq, child: from ? from.childId : '' });
          if (rpcId !== undefined) h.turnAsks.set(rpcId, { rpcId, requestId, kind: 'question' });
          ownArm();
          setStatus('waiting', 'question', 'question');
          const ev = { type: 'question', requestId, message: String(params.message || ''), schema: params.requestedSchema };
          if (typeof params.toolCallId === 'string' && params.toolCallId) ev.toolId = params.toolCallId;
          if (from) ev.subagent = from;
          emit([ev]);
          save();
        });
      },
      /* Whether a line of OpenCode's output from byte `at` came before the turn this host took on. */
      before(at) { return h.skipBefore > at; },
      /* The request with JSON-RPC id `rpcId` as the earlier host saw it, once. */
      knownAsk(rpcId) {
        if (!h.replayAsks || !h.replayAsks.has(rpcId)) return null;
        const k = h.replayAsks.get(rpcId);
        h.replayAsks.delete(rpcId);
        return k;
      },
      /* A request asked in the turn taken on, read again: asked again if it was open, shown as it was answered
         otherwise, without answering OpenCode a second time. */
      askAgain(k, params, rpcId) {
        if (k.quiet) { h.turnAsks.set(rpcId, k); return NO_ANSWER; }
        const answered = k.decision || k.action || k.cancelled;
        if (!answered) return k.kind === 'question' ? h.askQuestion(params, rpcId, k.requestId) : h.askPermission(params, rpcId, k.requestId);
        h.turnAsks.set(rpcId, k);
        if (k.kind === 'question') {
          const ev = { type: 'question', requestId: k.requestId, message: String(params.message || ''), schema: params.requestedSchema };
          if (typeof params.toolCallId === 'string' && params.toolCallId) ev.toolId = params.toolCallId;
          const given = k.action === 'accept' && k.content && typeof k.content === 'object' && !Array.isArray(k.content) ? { answer: { ...k.content } } : {};
          emit(k.action ? [ev, { type: 'questionSettled', requestId: k.requestId, action: k.action, ...given }] : [ev]);
        } else {
          const r = m.permission(k.requestId, params.toolCall);
          const from = subagentOf(params.toolCall && params.toolCall.toolCallId);
          if (from) for (const ev of r.events) if (ev.type === 'permission' || ev.type === 'toolCall') ev.subagent = from;
          emit(k.decision ? [...r.events, ...m.settled(k.requestId, k.decision)] : r.events);
        }
        return NO_ANSWER;
      },
      /* A request answered under our rules without asking. */
      noteQuiet(rpcId) { if (rpcId !== undefined) { h.turnAsks.set(rpcId, { rpcId, quiet: true }); saveAfter(); } },
      /* What the checkpoint keeps of this conversation (save()). Between turns its state is taken as it is now. */
      durable() {
        if ((!h.running && !h.own) || !h.base) { h.base = snapshotState(); h.turnFrom = proc ? proc.conn.offset : 0; }
        const out = { id, cwd: h.cwd, model: h.model, effortChoice: h.effortChoice, chosen: [...h.chosen], pendingOptions: [...h.pendingOptions], choiceKept: h.choiceKept,
          base: h.base, turnFrom: h.turnFrom, turn: null, asks: [...h.turnAsks.values()] };
        const r = h.running;
        if (r && r.promptId) out.turn = { kind: 'user', turnId: r.turnId, promptId: r.promptId, text: r.text, sentAt: r.sentAt, attachments: r.attachments || [], model: r.model, effort: r.effort, mode: r.mode, aborted: r.aborted === true };
        else if (h.own) out.turn = { kind: 'own', turnId: h.own.turnId, at: h.own.at, model: h.own.model, effort: h.own.effort, mode: h.own.mode };
        return out;
      },
      /* Takes the conversation on from the checkpoint `s` of an earlier host, in the program `p` now reads. */
      takeOver(s, p) {
        restoreState(s.base);
        h.model = String(s.model || '');
        h.effortChoice = String(s.effortChoice || '');
        h.chosen = new Map(Array.isArray(s.chosen) ? s.chosen : []);
        h.pendingOptions = new Map(Array.isArray(s.pendingOptions) ? s.pendingOptions : []);
        h.choiceKept = s.choiceKept === true;
        h.loadedGen = p.gen;
        h.modelGen = p.gen;
        h.skipBefore = Number(s.turnFrom) || 0;
        h.turnFrom = h.skipBefore;
        h.taken = s.turn && typeof s.turn === 'object' && s.turn.turnId ? s.turn : null;
        h.base = h.taken ? s.base : null;
        h.replayAsks = new Map((Array.isArray(s.asks) ? s.asks : []).filter((k) => k && k.rpcId !== undefined).map((k) => [k.rpcId, k]));
      },
      /* Tells the turn taken on again from its first event; its prompt's answer, or what OpenCode says, ends it. */
      resumeTurn(p) {
        const t = h.taken;
        h.taken = null;
        if (!t || h.disposed) return;
        h.turnAsks = new Map();
        if (t.kind === 'user' && t.promptId !== undefined) {
          let giveUp;
          const givenUp = new Promise((_, reject) => { giveUp = reject; });
          givenUp.catch(() => {});
          const item = { text: String(t.text || ''), extra: {}, prompt: [], attachments: Array.isArray(t.attachments) ? t.attachments : [], done: () => {}, aborted: t.aborted === true,
            sent: true, givenUp, giveUp, promptId: t.promptId, turnId: t.turnId, sentAt: Number(t.sentAt) || now(), model: t.model, effort: t.effort, mode: t.mode };
          h.running = item;
          setStatus('working');
          emit(m.begin(item.turnId, item.text, item.sentAt, item.model, item.effort, item.attachments, item.mode));
          /* As a turn begun here: the record may end it (takeRecord()). */
          const endedThere = new Promise((r) => { item.endAs = r; });
          Promise.race([p.conn.expect(t.promptId, 'session/prompt'), givenUp, endedThere]).then((result) => { item.endAs = null; return finish(item, p, result, undefined); },
            (e) => { item.endAs = null; return withProviderWords(foundNow(), id, e).then((x) => finish(item, p, undefined, x)); })
            .then(() => drain());
          if (item.aborted) watchStop(item);
        } else {
          h.own = { turnId: t.turnId, at: Number(t.at) || now(), model: t.model, effort: t.effort, mode: t.mode, timer: null, afterText: false, tools: new Set(), retrying: false };
          setStatus('working');
          emit(m.beginOwn(h.own.turnId, h.own.at, h.own.model, h.own.effort, h.own.mode));
          ownArm();
        }
      },
      onUpdate(u) {
        h.heardAt = now();
        if (u && u.sessionUpdate === 'config_option_update') noteConfig(u.configOptions);
        if (u && u.sessionUpdate === 'available_commands_update') {
          h.commandList = commandList(u.availableCommands);
          emit([{ type: 'commands', commands: h.commandList.slice() }]);
          return;
        }
        if (h.replay) {
          if (h.replay.mapper) {
            for (const e of h.replay.mapper.update(u)) { h.replay.events.push(e); h.replay.metas.push({ mid: u.messageId, call: u.toolCallId }); }
            const bg = backgroundOf(u, false);
            if (bg) h.replay.background.push(bg);
          } else if (h.replay.last) noteReplayed(h.replay.last, u);
          return;
        }
        /* OpenCode has begun on the prompt sent: it is not sent again when the process goes (runOne). */
        if (u && h.running && h.running.sent && u.sessionUpdate !== 'config_option_update') taken(h.running);
        if (u && !h.running && !h.own && startsOwn(u)) ownBegin();
        emit(m.update(u));
        const bg = backgroundOf(u, true);
        if (bg) emit([bg]);
        if (u && h.own) ownNote(u);
        if (u && u.sessionUpdate === 'tool_call_update' && u.rawOutput && u.rawOutput.metadata) {
          const cid = u.rawOutput.metadata.sessionID;
          if (typeof cid === 'string' && cid && typeof u.toolCallId === 'string' && SUBAGENT_TOOLS.has(m.toolName(u.toolCallId))) linkChild(cid, u.toolCallId);
        }
      },
      takeConfig(configOptions) { noteConfig(configOptions); },
      takeChoice(kept, p) { return takeChoice(kept, p); },
      /* Sets the model the conversation runs on now in OpenCode's own record of it (createSession). */
      pinModel(p) { return applyModel(p); },
      /* Loads the conversation into the running OpenCode if it is not loaded yet; loading it records the models OpenCode
       offers. */
      async refreshConfig() {
        if (h.running || h.own || h.disposed) return;
        await ensureLoaded(await ensure());
      },
      /* The title a rename set, which this conversation's stream does not report. */
      retitle(t) { if (t && t !== h.title) emit([{ type: 'title', title: t }]); },
      childTool(u) {
        if (u && (u.sessionUpdate === 'tool_call_update' || u.sessionUpdate === 'tool_call') && typeof u.toolCallId === 'string' && m.toolName(u.toolCallId)) h.onUpdate(u);
      },
      /* A subagent's status or one update of its own stream, from opencode/session/child_update. */
      childUpdate(params) {
        const cid = typeof params.childSessionId === 'string' ? params.childSessionId : '';
        if (!cid || h.replay) return;
        h.heardAt = now();
        let c = children.get(cid);
        if (!c) {
          c = { title: '', status: 'running', mapper: mapper.createMapper({ now }), toolId: '', at: now() };
          children.set(cid, c);
        }
        if (typeof params.title === 'string' && params.title) c.title = params.title;
        if (!c.toolId) c.toolId = childTool.get(cid) || guessTool(cid, c.title);
        if (params.type === 'status') {
          c.status = CHILD_STATUS[params.status] || c.status;
          const ev = subagentEvent(cid, c);
          if (c.status === 'failed' && params.error) ev.error = typeof params.error === 'string' ? params.error : String(params.error.message || JSON.stringify(params.error));
          emit([ev]);
        } else if (params.type === 'update' && params.update) {
          for (const e of c.mapper.update(params.update)) if (CHILD_EVENTS.has(e.type)) emit([{ ...subagentEvent(cid, c), event: e }]);
        }
      },
      /* For the looks at the busy conversations (lookQuiet()): whether the record can end something of it (a turn or a
         subagent; a command in the background is looked for by its process instead); whether it waits on the user; how
         long OpenCode has said nothing of it; and OpenCode's record of its sessions, `rows` (sessionRecords()). */
      endsByRecord: () => !!(h.running || h.own) || [...children.values()].some((c) => c.status === 'running'),
      waitsOnUser: () => asks.size > 0 || questions.size > 0,
      quietFor: () => now() - h.heardAt,
      takeRecord(rows) {
        if (asks.size || questions.size) return;
        h.heardAt = now();
        const over = (sid, from) => { const r = rows.get(sid); return !!r && !r.busy && r.idleAt >= (Number(from) || 0) - RECORD_SLACK_MS; };
        if (h.own && over(id, h.own.at)) {
          log(`OpenCode's record says the turn it began itself in ${id} is over, with no word of it here: it ends here`);
          ownEnd();
        }
        const r = h.running;
        if (r && r.sent && !r.aborted && typeof r.endAs === 'function' && over(id, r.sentAt)) {
          log(`OpenCode's record says the turn of ${id} is over, with no answer to its prompt here: it ends here`);
          r.endAs({ stopReason: 'end_turn' });
        }
        const ended = [...children].filter(([cid, c]) => c.status === 'running' && over(cid, c.at));
        for (const [cid, c] of ended) {
          log(`OpenCode's record says subagent ${cid} of ${id} is over, with no word of it here`);
          c.status = 'done';
        }
        if (ended.length) emit(ended.map(([cid, c]) => subagentEvent(cid, c)));
      },
      processGone() {
        cancelAsks();
        if (h.own) ownEnd({ message: 'OpenCode stopped', code: -32000 });
        /* Its subagents ran in the process that exited, so they stopped with it. */
        const went = [...children].filter(([, c]) => c.status === 'running');
        for (const [cid, c] of went) { c.status = 'stopped'; emit([subagentEvent(cid, c)]); }
        if (went.length) notePending();
        h.loadedGen = 0;
        h.modelGen = 0;
        /* The byte and the request ids taken on from an earlier host are those of the program that went: the next one
           counts its output and numbers its requests from its own start. */
        h.skipBefore = 0;
        h.replayAsks = null;
      },
      dispose() {
        if (h.disposed) return;
        withdrawAll('unsent');
        h.abort();
        h.disposed = true;
        cancelTitleAgain();
        subs.clear();
        handles.delete(id);
        save();
        const p = proc;
        if (p && !p.conn.closed && sessionCaps(p).close) p.conn.request('session/close', { sessionId: id }).catch(() => {});
        fireChanged(id);
        armIdle();
        /* The turn that held back a restart for new settings may have been this conversation's. */
        restartIfIdle();
      },
    });
    return h;
  }

  function summary(s, h) {
    const out = {
      id: h ? h.id : s.sessionId,
      title: (h && h.title) || mapper.normalizeTitle(s && s.title) || '',
      cwd: (h && h.cwd) || (s && s.cwd) || '',
      lastActiveAt: Math.max(Date.parse((s && s.updatedAt) || '') || 0, h ? Math.max(h.lastUserAt, h.lastReplyAt) : 0),
      status: h ? h.status : 'idle',
      lastUserAt: h ? h.lastUserAt : 0,
      lastReplyAt: h ? h.lastReplyAt : 0,
      open: !!h,
    };
    if (h && h.status === 'waiting') out.waitingFor = h.waitingKind === 'question' ? { kind: 'question' } : { kind: 'permission', tool: h.waitingTool };
    /* Open here and loaded on the OpenCode that runs now, whether or not a window shows it (src/engines/contract.js
       listSessions). One whose OpenCode stopped is loaded again on the next with its next message. */
    const p = proc;
    if (h && !h.disposed && p && !p.conn.closed && h.loadedGen === p.gen) out.live = true;
    return out;
  }

  /* What session/list returned at the last listing, by the folder asked for ('' for all), for a listing that starts no
     OpenCode (listSessions). */
  const listed = new Map();
  /* When the user last wrote in a listed conversation, when its last turn ended with a reply, and when it started,
     from OpenCode's database, which session/list does not say; one opened here keeps the later of the first two. */
  const userTimes = createUserTimes({ log, open: opts.openDatabase });
  /* OpenCode 2's database, found once for each OpenCode in use: { key, file }, '' when there is none. */
  let dbOf = { key: null, file: '' };
  async function databaseFile() {
    let found;
    try { found = foundNow(); } catch (_) { return ''; }
    const key = `${found.path}\0${(found.version && found.version.text) || ''}`;
    if (dbOf.key === key) return dbOf.file;
    let file = '';
    if (((found.version && found.version.major) || 1) >= 2) { try { file = (await api.dataPaths()).db || ''; } catch (_) { file = ''; } }
    dbOf = { key, file };
    return file;
  }
  async function withUserTimes(rows, sessions) {
    if (!rows.length) return rows;
    const file = await databaseFile();
    if (!file) return rows;
    const updated = new Map(sessions.map((x) => [x.sessionId, String(x.updatedAt || '')]));
    const keyed = rows.map((r) => ({ id: r.id, updatedAt: updated.get(r.id) || '' }));
    const at = userTimes.read(file, keyed);
    const replied = userTimes.replies(file, keyed);
    /* When it started, which a supervisor's New conversations goes by; a row whose start is not known has none. */
    const made = userTimes.created(file, rows.map((r) => r.id));
    for (const r of rows) {
      if (at.get(r.id) > r.lastUserAt) r.lastUserAt = at.get(r.id);
      if (replied.get(r.id) > r.lastReplyAt) r.lastReplyAt = replied.get(r.id);
      if (made.get(r.id) > 0) r.createdAt = made.get(r.id);
    }
    return rows;
  }
  /* The rows of `sessions` (session/list's) and of the conversations open here in folder `cwd` (any when ''). */
  function rowsOf(sessions, cwd) {
    const seen = new Set();
    const rows = [];
    for (const s of sessions) {
      if (seen.has(s.sessionId)) continue;
      seen.add(s.sessionId);
      rows.push(summary(s, handles.get(s.sessionId)));
    }
    for (const h of handles.values()) if (!seen.has(h.id) && (!cwd || h.cwd === cwd)) rows.push(summary(null, h));
    return rows;
  }
  /* The first `limit` of `rows` that are no subagent's, newest first. */
  function newestRoots(rows, limit) {
    const out = rows.filter((r) => !isChild(r.id));
    out.sort((a, b) => b.lastActiveAt - a.lastActiveAt);
    return out.slice(0, limit);
  }

  /* Session `id` as session/list gives it; null once the whole list was read without it, undefined when it was not (an
     OpenCode that lists none, or more pages than are read). */
  async function findSession(p, id, cwd) {
    if (!sessionCaps(p).list) return undefined;
    let cursor;
    for (let i = 0; i < 20; i++) {
      const params = {};
      if (cwd) params.cwd = cwd;
      if (cursor) params.cursor = cursor;
      const r = await p.conn.request('session/list', params);
      const s = r && Array.isArray(r.sessions) ? r.sessions.find((x) => x.sessionId === id) : null;
      if (s) return s;
      cursor = r && r.nextCursor;
      if (!cursor) return null;
    }
    return undefined;
  }

  const opening = new Map();
  let pathsCache = null;

  /* The OpenCode to rewind `id` with; throws unless it is 2.x and the conversation is not in a turn here. */
  function rewindable(id) {
    if (!SESSION_ID.test(String(id || ''))) throw new server.OpenCodeError('badRequest', `Not a conversation id: ${String(id).slice(0, 80)}`);
    const found = foundNow();
    if (!found.version || found.version.major < 2) throw new server.OpenCodeError('unsupported', 'Rewinding needs OpenCode 2.');
    const h = handles.get(id);
    if (h && (h.running || h.own)) throw new server.OpenCodeError('busy', 'Stop the turn or wait for it to end before rewinding.');
    return found;
  }

  /*
   * Replays session `h.id` into `h.events` with session/load, and runs its export at the same time to date the events;
   * resolves with session/load's answer. The live mapper is left as it is.
   */
  async function replayInto(p, h) {
    const rm = mapper.createMapper({ now });
    rm.replayStart();
    h.replay = { mapper: rm, events: [], metas: [], background: [] };
    const exporting = exportInTurn(p.found, h.id);
    let r;
    try {
      const loading = p.conn.request('session/load', { sessionId: h.id, cwd: h.cwd, mcpServers: [] }, { timeoutMs: 120000 });
      r = await loading;
      const tail = rm.replayEnd();
      const events = [...h.replay.events, ...tail];
      const metas = [...h.replay.metas, ...tail.map(() => ({}))];
      const look = await timesAfter(exporting, loading, exportWaitMs);
      /* The export also names each turn's model and effort and how the turn ended, which the replay leaves out. */
      const filled = look ? times.fillUsage(times.fillTurns(times.fillTimes(events, metas, look), metas, look), metas, look) : { events, metas };
      h.events = filled.events;
      /* Only the export has the times of the last message and reply, which the conversation lists show. */
      if (look) {
        for (const e of h.events) {
          if (e.type === 'userMessage' && e.synthetic !== true && !notTyped(e.text) && !isTowerTurn(e.text) && e.at > h.lastUserAt) h.lastUserAt = e.at;
          if (e.type === 'turnEnd' && e.reason !== 'aborted' && e.at > h.lastReplyAt) h.lastReplyAt = e.at;
        }
      }
      h.events.push(...h.replay.background);
      if (h.title) h.events.push({ type: 'title', title: h.title });
    } finally {
      h.replay = null;
    }
    return r;
  }

  async function openOne(id, cwd) {
    const p = await ensure();
    let dir = cwd;
    let title = '';
    if (!dir) {
      const s = await findSession(p, id);
      /* `absent` once OpenCode's whole list was read without it (src/engines/contract.js). */
      if (!s) throw Object.assign(new server.OpenCodeError('noConversation', `OpenCode has no conversation ${id}`), s === null ? { absent: true } : {});
      dir = s.cwd;
      title = mapper.normalizeTitle(s.title);
    }
    if (handles.has(id)) return handles.get(id);
    const h = makeHandle(id, dir, title);
    handles.set(id, h);
    armIdle();
    try {
      const r = await replayInto(p, h);
      const current = noteModels(r && r.configOptions, false);
      h.takeConfig(r && r.configOptions);
      const effort = h.config.find((x) => x.id === 'effort');
      if (effort && typeof effort.currentValue === 'string' && effort.currentValue !== 'default') h.effortChoice = effort.currentValue;
      h.model = current;
      h.modelGen = p.gen;
      h.loadedGen = p.gen;
      /* Where OpenCode compacts it, with the window its model last reported, here or in the history loaded. */
      const reported = [...h.events].reverse().find((e) => e && e.type === 'usage' && e.contextWindow > 0);
      h.noteCompaction(cache.contextWindows[current] || (reported ? reported.contextWindow : 0));
      const kept = readChoices()[id];
      if (kept && (lineOf(p) < 2 || kept.asked === true)) {
        await h.takeChoice(kept, p);
        if (lineOf(p) >= 2) keepChoice(id, null);
      } else if (kept) keepChoice(id, null);
    } catch (e) {
      handles.delete(id);
      armIdle();
      throw e;
    }
    fireChanged(id);
    save();
    return h;
  }

  const api = {
    /* Which opencode would run and its version line (1 or 2), without starting it. Throws like findOpenCode. */
    detect() {
      const found = find({ configured: settings.binaryPath, env: { ...baseEnv(), ...settings.env } });
      return { path: found.path, version: found.version, line: (found.version && found.version.major) || 1 };
    },

    /* Starts OpenCode now instead of on first use; resolves { path, version, line, agent, capabilities }. */
    async start() {
      const p = await ensure();
      return { path: p.found.path, version: p.found.version, line: (p.found.version && p.found.version.major) || 1, agent: p.info.agent, capabilities: p.info.capabilities };
    },

    /*
     * Root conversations, newest first. `cwd` limits them to one folder (OpenCode matches it exactly). A listing the
     * conversation host makes for its own parts (`background`, src/engines/contract.js) starts no OpenCode, and neither
     * does one after OpenCode was stopped for having no conversation open, of a folder listed before: with no process up
     * each answers with what the last listing of that folder returned and the conversations open here. A listing does
     * not put off that stop.
     */
    async listSessions({ cwd, limit = 200, background = false } = {}) {
      const running = !!(proc && !proc.conn.closed);
      if (!running && (background === true || (idleStopped && listed.has(cwd || '')))) {
        noteKinds([]);
        const kept = listed.get(cwd || '') || [];
        /* Kept rows, not OpenCode's answer: marked so, so that a failure of OpenCode's listing is not taken as gone. */
        return notAsked(await withUserTimes(newestRoots(rowsOf(kept, cwd), limit), kept));
      }
      const p = await ensure({ listing: true });
      if (background !== true && !idleTimer) armIdle();
      const sessions = [];
      const seen = new Set();
      if (sessionCaps(p).list) {
        let cursor;
        for (let page = 0; page < 20 && sessions.length < limit; page++) {
          const params = {};
          if (cwd) params.cwd = cwd;
          if (cursor) params.cursor = cursor;
          const r = await p.conn.request('session/list', params);
          let added = 0;
          for (const s of (r && Array.isArray(r.sessions) ? r.sessions : [])) {
            if (!s || typeof s.sessionId !== 'string' || seen.has(s.sessionId)) continue;
            seen.add(s.sessionId);
            sessions.push(s);
            added += 1;
          }
          cursor = r && r.nextCursor;
          if (!cursor || !added) break;
        }
      }
      if (!listed.has(cwd || '') && listed.size >= LISTED_KEPT) listed.delete(listed.keys().next().value);
      listed.set(cwd || '', sessions);
      const rows = rowsOf(sessions, cwd);
      noteKinds([]);
      const unknown = rows.filter((r) => !parents.has(r.id)).map((r) => r.id);
      if (unknown.length && ((p.found.version && p.found.version.major) || 1) >= 2) await lookUpParents(p, unknown);
      return withUserTimes(newestRoots(rows, limit), sessions);
    },

    /* Whether OpenCode runs this session for a subagent of another one, as far as this window has learned. */
    isChild(id) { return isChild(id); },

    /* The session ids of `id`'s subagents and theirs, which OpenCode deletes with it: those this window learned while
       their turns ran, and on OpenCode 2 those whose parent the rows of /api session.list name (lookUpParents). */
    async subagentsOf(id) {
      const p = await ensure();
      if (((p.found.version && p.found.version.major) || 1) >= 2) await lookUpParents(p, []);
      noteKinds([]);
      const out = [];
      const seen = new Set([String(id || '')]);
      for (let i = -1; i < out.length; i++) {
        const parent = i < 0 ? String(id || '') : out[i];
        for (const [child, of] of parents) if (of === parent && !seen.has(child)) { seen.add(child); out.push(child); }
      }
      return out;
    },

    onDidChangeSessions: changed.event,

    /* `effort`: the effort to start with, which OpenCode takes once the model offers it (preferEffort): chosen before
       `model` is set, so that setting the model sets it too (keepEffort). */
    async createSession(cwd, { model, effort } = {}) {
      const p = await ensure();
      let r;
      try {
        r = await p.conn.request('session/new', { cwd, mcpServers: [] }, { timeoutMs: newSessionTimeoutMs });
      } catch (e) {
        if (!e || e.code !== TIMED_OUT) throw e;
        /* Seen once on 2.4.1, with initialize answered and nothing after, and gone once OpenCode started again: the
           process is stopped unless a turn runs on it, so the next try starts a new one. */
        const busy = anyBusy();
        log(`session/new got no answer in ${newSessionTimeoutMs / 1000}s${busy ? '' : '; stopping OpenCode'}`);
        if (proc === p && !busy) stopProcess();
        const err = new server.OpenCodeError('unavailable', `OpenCode did not start the conversation within ${Math.round(newSessionTimeoutMs / 1000)} seconds. Try again.`);
        err.kind = 'unavailable';
        throw err;
      }
      const current = noteModels(r && r.configOptions, true);
      noteKinds([[r.sessionId, '']]);
      const h = makeHandle(r.sessionId, cwd, '');
      h.takeConfig(r && r.configOptions);
      h.loadedGen = p.gen;
      h.model = current;
      h.modelGen = p.gen;
      handles.set(h.id, h);
      armIdle();
      if (typeof effort === 'string' && effort) h.preferEffort(effort);
      if (model) await h.setModel(model);
      /* OpenCode 2 keeps a session's model in the session once one is set there, and a session never set one runs on
         OpenCode's default of the time: the model it starts on is set, so that it opens on it again whatever that
         default becomes. */
      else if (current && lineOf(p) >= 2) await h.pinModel(p).catch((e) => log(`setting the model ${current} in ${h.id} failed: ${(e && e.message) || e}`));
      fireChanged(h.id);
      save();
      return h;
    },

    /* The conversation object for a saved session, with its history loaded. `cwd` saves a lookup when known. */
    openSession(id, { cwd } = {}) {
      if (handles.has(id) && !opening.has(id)) return Promise.resolve(handles.get(id));
      if (!opening.has(id)) opening.set(id, openOne(id, cwd).finally(() => opening.delete(id)));
      return opening.get(id);
    },

    /* Whether this OpenCode can rename conversations (2.x); false when none is found. */
    canRename() {
      try {
        const found = proc && proc.found ? proc.found : find({ configured: settings.binaryPath, env: { ...baseEnv(), ...settings.env } });
        return !!(found.version && found.version.major >= 2);
      } catch (_) { return false; }
    },

    /* 2.x only, in a private server of its own (subcommandArgs), without starting `acp`. The conversation, when open,
       reports the new title as a title event. */
    async renameSession(id, title) {
      const t = String(title == null ? '' : title).replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE);
      if (!SESSION_ID.test(String(id || ''))) throw new server.OpenCodeError('badRequest', `Not a conversation id: ${String(id).slice(0, 80)}`);
      if (!t) throw new server.OpenCodeError('badRequest', 'A title cannot be empty.');
      const found = proc && proc.found ? proc.found : find({ configured: settings.binaryPath, env: { ...baseEnv(), ...settings.env } });
      if (!found.version || found.version.major < 2) throw new server.OpenCodeError('unsupported', 'Renaming a conversation needs OpenCode 2.');
      const args = server.subcommandArgs(found.version, ['api', 'session.update', '--param', `sessionID=${id}`, '-d', JSON.stringify({ title: t })]);
      await new Promise((resolve, reject) => {
        execFile(found.path, args, { timeout: 30000, env: server.subcommandEnv(settings.env, baseEnv()), windowsHide: true }, (err, stdout, stderr) => {
          if (!err) { resolve(); return; }
          let why = '';
          try { const v = JSON.parse(String(stdout)); if (v && typeof v.message === 'string') why = v.message; } catch (_) { /* not JSON */ }
          reject(new server.OpenCodeError('renameFailed', `OpenCode did not rename the conversation: ${(why || String(stderr || err.message)).trim().slice(0, 300)}`));
        });
      });
      const h = handles.get(id);
      if (h) h.retitle(t);
      fireChanged(id);
    },

    /* Whether OpenCode can fork a conversation (session/fork), as it last said; false before it has started here. */
    canFork() {
      const c = proc && proc.info ? sessionCaps(proc) : knownSessionCaps;
      return !!(c && c.fork);
    },

    /* Copies the whole conversation into a new one with session/fork; resolves { id, cwd }. */
    async forkSession(id) {
      if (!SESSION_ID.test(String(id || ''))) throw new server.OpenCodeError('badRequest', `Not a conversation id: ${String(id).slice(0, 80)}`);
      const p = await ensure();
      if (!sessionCaps(p).fork) throw new server.OpenCodeError('unsupported', 'This version of OpenCode cannot fork conversations.');
      const h = handles.get(id);
      let cwd = h ? h.cwd : '';
      if (!cwd) {
        const s = await findSession(p, id);
        if (!s) throw new server.OpenCodeError('noConversation', `OpenCode has no conversation ${id}`);
        cwd = s.cwd;
      }
      const r = await p.conn.request('session/fork', { sessionId: id, cwd, mcpServers: [] }, { timeoutMs: newSessionTimeoutMs });
      if (!r || typeof r.sessionId !== 'string' || !r.sessionId) throw new server.OpenCodeError('forkFailed', 'OpenCode did not return the forked conversation.');
      noteModels(r.configOptions, false);
      noteKinds([[r.sessionId, '']]);
      fireChanged(r.sessionId);
      return { id: r.sessionId, cwd };
    },

    /*
     * Copies the history of `id` before its message `messageId` into a new conversation (2.x /api session.fork); resolves
     * { id, cwd, title }. OpenCode 2.4.1 makes it a root session titled "<title> (fork #n)", so the list shows it.
     */
    async forkBefore(id, messageId) {
      if (!SESSION_ID.test(String(id || ''))) throw new server.OpenCodeError('badRequest', `Not a conversation id: ${String(id).slice(0, 80)}`);
      const found = foundNow();
      if (!found.version || found.version.major < 2) throw new server.OpenCodeError('unsupported', 'Forking from a message needs OpenCode 2.');
      if (!/^msg_[0-9A-Za-z_]{8,64}$/.test(String(messageId || ''))) throw new server.OpenCodeError('badRequest', 'Cannot fork from that message: it has no OpenCode message id.');
      const r = await runSub(found, ['api', 'session.fork', '--param', `sessionID=${id}`, '-d', JSON.stringify({ before: messageId })], 'forkFailed', { timeout: 60000 });
      let v;
      try { v = JSON.parse(r.stdout); } catch (_) { throw new server.OpenCodeError('forkFailed', 'OpenCode\'s reply to the fork could not be read.'); }
      const d = (v && v.data) || {};
      if (typeof d.id !== 'string' || !SESSION_ID.test(d.id)) throw new server.OpenCodeError('forkFailed', 'OpenCode did not return the forked conversation.');
      const h = handles.get(id);
      const cwd = (d.location && typeof d.location.directory === 'string' && d.location.directory) || (h ? h.cwd : '');
      noteKinds([[d.id, '']]);
      fireChanged(d.id);
      return { id: d.id, cwd, title: mapper.normalizeTitle(d.title) };
    },
    canForkBefore() {
      try { const found = foundNow(); return !!(found.version && found.version.major >= 2); } catch (_) { return false; }
    },

    /*
     * The models OpenCode offers once it has started again: loading a conversation open in this window records
     * them. With no conversation open, the list keeps its last value until one opens.
     */
    async refreshModels() {
      const open = [...handles.values()].find((x) => !x.disposed && !x.running && !x.own);
      if (open) {
        try { await open.refreshConfig(); } catch (e) { log(`loading ${open.id} for the model list failed: ${e.message}`); }
      }
      return api.listModels();
    },

    /* Whether this OpenCode can rewind a conversation (2.x, through /api); false when none is found. */
    canRewind() {
      try { const found = foundNow(); return !!(found.version && found.version.major >= 2); } catch (_) { return false; }
    },

    /*
     * Stages the rewind of `id` to before its user message `messageId` (see the top of this file). Resolves
     * { messageId, tracked, files: [{ file, status, additions, deletions, patch }] }; `tracked` is false where OpenCode
     * keeps no snapshots of the folder (no git repository), and then only the conversation goes back. rewindCommit()
     * removes the messages, rewindClear() puts the files back again. With `files: false` OpenCode leaves the files as
     * they are, as its Revert (keep files) does: it lists none and keeps no snapshot, and puts back the files a staging
     * before it restored. Every 2.x takes it.
     */
    async rewindStage(id, messageId, { files: withFiles = true } = {}) {
      const found = rewindable(id);
      if (!/^msg_[0-9A-Za-z]{8,64}$/.test(String(messageId || ''))) throw new server.OpenCodeError('badRequest', 'That message cannot be rewound to: it has no OpenCode message id.');
      const body = withFiles === false ? { messageID: messageId, files: false } : { messageID: messageId };
      const r = await runSub(found, ['api', 'session.revert.stage', '--param', `sessionID=${id}`, '-d', JSON.stringify(body)], 'rewindFailed');
      let v;
      try { v = JSON.parse(r.stdout); } catch (_) { throw new server.OpenCodeError('rewindFailed', 'OpenCode\'s reply to the rewind could not be read.'); }
      const d = (v && v.data) || {};
      const files = (Array.isArray(d.files) ? d.files : []).filter((f) => f && typeof f.file === 'string').map((f) => ({
        file: f.file, status: String(f.status || 'modified'), additions: Number(f.additions) || 0, deletions: Number(f.deletions) || 0,
        patch: typeof f.patch === 'string' ? f.patch : '',
      }));
      return { messageId: String(d.messageID || messageId), tracked: typeof d.snapshot === 'string' && !!d.snapshot, files };
    },
    /*
     * The files a staging of `id`'s rewind to before `messageId` with the files would put back, read from the export
     * without changing anything: as OpenCode's revert plans them, each file the replies after the message changed in a
     * step that has a snapshot to go back to, once, in the order they first changed it. Resolves { messageId, tracked,
     * files: [{ file }] }, the files without their lines or what happens to each, which only a staging works out (and
     * a file whose text is as it was by then is put back unchanged); `tracked` is false where replies came after the
     * message and none of them has a snapshot. The export leaves out a reply that never finished.
     */
    async rewindFiles(id, messageId) {
      const found = rewindable(id);
      if (!/^msg_[0-9A-Za-z]{8,64}$/.test(String(messageId || ''))) throw new server.OpenCodeError('badRequest', 'That message cannot be rewound to: it has no OpenCode message id.');
      const exported = await exportOf(found, id);
      const messages = exported && Array.isArray(exported.messages) ? exported.messages : null;
      if (!messages) throw new server.OpenCodeError('rewindFailed', 'OpenCode did not export the conversation, so its files cannot be listed.');
      const at = messages.findIndex((m) => m && m.id === messageId);
      if (at < 0) throw new server.OpenCodeError('rewindFailed', 'OpenCode\'s copy of the conversation does not have this message, so its files cannot be listed.');
      const replies = messages.slice(at + 1).filter((m) => m && m.type === 'assistant');
      const files = [];
      for (const m of replies) {
        const s = m.snapshot;
        if (!s || typeof s.start !== 'string' || !s.start) continue;
        for (const file of Array.isArray(s.files) ? s.files : []) if (typeof file === 'string' && !files.some((f) => f.file === file)) files.push({ file });
      }
      const tracked = !replies.length || replies.some((m) => m.snapshot && typeof m.snapshot.start === 'string' && !!m.snapshot.start);
      return { messageId, tracked, files };
    },
    async rewindCommit(id) {
      await runSub(rewindable(id), ['api', 'session.revert.commit', '--param', `sessionID=${id}`], 'rewindFailed');
      fireChanged(id);
    },
    async rewindClear(id) {
      await runSub(rewindable(id), ['api', 'session.revert.clear', '--param', `sessionID=${id}`], 'rewindFailed');
    },

    /* A session's user messages from OpenCode's export, oldest first: [{ id, text, at }]. */
    async userMessages(id) {
      const look = times.lookupOf(await exportOf(foundNow(), id));
      if (!look) throw new server.OpenCodeError('exportFailed', 'OpenCode did not list the conversation\'s messages.');
      return look.users;
    },

    /* What `opencode mcp list` prints: the configured MCP servers and the state of each. */
    /* The integrations OpenCode keeps credentials for (parseCredentials), or null on OpenCode 1, which has no JSON
       listing, or when the listing fails. Each sign-in adds a credential with an id of its own, even for an integration
       already signed in (2.4.1, measured). */
    async credentials() {
      let found;
      try { found = foundNow(); } catch (_) { return null; }
      if (((found.version && found.version.major) || 1) < 2) return null;
      try {
        return parseCredentials((await runSub(found, ['auth', 'list', '--format', 'json'], 'authListFailed', { timeout: 60000 })).stdout);
      } catch (e) {
        log(`listing OpenCode's credentials failed: ${(e && e.message) || e}`);
        return null;
      }
    },

    /*
     * What OpenCode 2 keeps on disk for folder `args.cwd`, read or changed in a private server of its own
     * (private-server.js, saved-data.js), in the environment and inline configuration `acp` starts with (storeEnv) and
     * with every MCP server denied (noMcpEnv):
     *   'permissions'      { project: { id, directory }, rules: [{ id, action, resource, created }] }, the rules Allow
     *                      always saved for the folder's project
     *   'removePermission' { id }: removes that rule
     *   'mcpServers'       { servers: [{ name, type, command | url, disabled, file }], project, global }: the configured
     *                      MCP servers, and the files `opencode mcp add` writes for the folder and for every folder
     *   'addMcpServer'     { name, global, command | url, environment, headers }: `opencode mcp add`; resolves { file }
     *   'skills'           { started, skills: saved-data.js skillRows() }, `started` false when the folder's plugins
     *                      had not started within the wait and the list may lack some
     *   'instructions'     saved-data.js instructionFiles(), from the folders alone
     * Throws an OpenCodeError 'unsupported' on OpenCode 1, which has no private server, and 'tooOld' before STORE_FROM.
     */
    async savedData(op, args = {}) {
      const found = foundNow();
      const a = args && typeof args === 'object' ? args : {};
      const cwd = typeof a.cwd === 'string' && path.isAbsolute(a.cwd) ? a.cwd : '';
      const env = storeEnv(found);
      const home = env.HOME || os.homedir();
      /* Where OpenCode keeps its configuration: as `opencode debug paths` names it, else where it looks by default. */
      const configDirOf = async () => {
        try { const c = (await api.dataPaths()).config; if (c) return c; } catch (e) { log(`reading OpenCode's folders failed: ${e.message}`); }
        return path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'opencode');
      };
      if (op === 'instructions') {
        const configDir = await configDirOf();
        return savedData.instructionFiles({ cwd: cwd ? realPath(cwd) : '', configDir, home, env, version: found.version || 1 });
      }
      if (!found.version || found.version.major < 2) throw new server.OpenCodeError('unsupported', 'This needs OpenCode 2.');
      const from = opts.storeFrom || STORE_FROM;
      if (!savedData.atLeast(found.version, from)) {
        throw new server.OpenCodeError('tooOld', `This needs OpenCode ${from.text} or later, and this is OpenCode ${found.version.text || [found.version.major, found.version.minor, found.version.patch].join('.')}. Update it with npm install -g @opencode/cli@latest.`);
      }
      if (op === 'addMcpServer') {
        if (!cwd && !a.global) throw new server.OpenCodeError('badRequest', 'There is no folder to add the server to.');
        let args2;
        try { args2 = savedData.mcpAddArgs(a); } catch (e) { throw new server.OpenCodeError('badRequest', e.message); }
        const r = await new Promise((resolve, reject) => {
          execFile(found.path, server.subcommandArgs(found.version, args2), { cwd: cwd || os.homedir(), timeout: 60000, env, windowsHide: true }, (err, stdout, stderr) => {
            if (err) { reject(new server.OpenCodeError('mcpAddFailed', String(stderr || stdout || err.message).replace(ANSI, '').trim().slice(0, 300))); return; }
            resolve(String(stdout || ''));
          });
        });
        const m = /added to (.+?)\s*$/m.exec(r.replace(ANSI, ''));
        return { file: m ? m[1].trim() : '' };
      }
      const dir = cwd ? realPath(cwd) : '';
      const readEnv = noMcpEnv(found);
      const open = (fn) => privateServer.withServer({ bin: found.path, env: readEnv, cwd: dir && fs.existsSync(dir) ? dir : (fs.existsSync(root) ? root : os.homedir()), spawn: opts.spawnServer }, fn)
        .catch((e) => { throw e instanceof server.OpenCodeError ? e : new server.OpenCodeError('readFailed', String(e && e.message || e).slice(0, 300)); });
      const here = privateServer.location(dir);
      if (op === 'permissions') {
        return open(async (s) => {
          const where = dir ? await s.get(`/api/location?${here}`) : null;
          const project = where && where.project && typeof where.project.id === 'string' ? { id: where.project.id, directory: String(where.project.directory || dir) } : null;
          const listed = await s.get(`/api/permission/saved${project ? `?projectID=${encodeURIComponent(project.id)}` : ''}`);
          const rules = (listed && Array.isArray(listed.data) ? listed.data : []).filter((r) => r && typeof r.id === 'string' && (!project || r.projectID === project.id))
            .map((r) => ({ id: r.id, action: String(r.action || ''), resource: String(r.resource || ''), created: Date.parse((r.time && r.time.created) || '') || Number((r.time && r.time.created) || 0) || 0 }));
          return { project, rules };
        });
      }
      if (op === 'removePermission') {
        if (!/^[A-Za-z0-9_-]{1,100}$/.test(String(a.id || ''))) throw new server.OpenCodeError('badRequest', 'Not a saved rule.');
        await open((s) => s.del(`/api/permission/saved/${encodeURIComponent(a.id)}`));
        return true;
      }
      if (op === 'mcpServers') {
        const entries = await open((s) => s.get(`/api/config?${here}`));
        const configDir = await configDirOf();
        return { servers: savedData.mcpServers(entries), project: dir ? savedData.configFileIn(dir) : '', global: savedData.configFileIn(configDir) };
      }
      if (op === 'skills') {
        const configDir = await configDirOf();
        return open(async (s) => {
          const started = dir ? await s.started(dir) : true;
          const where = dir ? await s.get(`/api/location?${here}`) : null;
          const listed = await s.get(`/api/skill${dir ? `?${here}` : ''}`);
          const projectDir = where && where.project && typeof where.project.directory === 'string' && where.project.id !== 'global' ? where.project.directory : dir;
          return { started, skills: savedData.skillRows(listed && listed.data, { projectDir, configDir, home }) };
        });
      }
      throw new server.OpenCodeError('badRequest', `Not a reading of OpenCode's saved data: ${String(op).slice(0, 40)}`);
    },

    async mcpList() {
      const found = foundNow();
      const r = await runSub(found, ['mcp', 'list'], 'mcpFailed', { timeout: 60000 });
      return `${r.stdout}${r.stderr && r.stderr.trim() ? `\n${r.stderr}` : ''}`.replace(ANSI, '').trim();
    },

    /* OpenCode's folders as `opencode debug paths` names them. When it leaves out `db`, the session database, and
       <data>/opencode.db exists, `db` is that file. Asks made while one runs share it. */
    async dataPaths() {
      const found = foundNow();
      const key = `${found.path}\0${(found.version && found.version.text) || ''}`;
      if (pathsCache && pathsCache.key === key) return { ...(await pathsCache.value) };
      const reading = runSub(found, ['debug', 'paths'], 'pathsFailed').then((r) => {
        const value = parsePaths(r.stdout);
        if (!value.db && value.data && fs.existsSync(path.join(value.data, 'opencode.db'))) value.db = path.join(value.data, 'opencode.db');
        return value;
      });
      const entry = { key, value: reading };
      pathsCache = entry;
      reading.catch(() => { if (pathsCache === entry) pathsCache = null; });
      return { ...(await reading) };
    },

    async deleteSession(id) {
      const h = handles.get(id);
      if (h) h.dispose();
      keepChoice(id, null);
      const p = await ensure();
      if (sessionCaps(p).delete) {
        await p.conn.request('session/delete', { sessionId: id });
      } else {
        await new Promise((resolve, reject) => {
          execFile(p.found.path, server.subcommandArgs(p.found.version, ['session', 'delete', id]), { timeout: 60000, env: server.subcommandEnv(settings.env, baseEnv()), windowsHide: true },
            (err, stdout, stderr) => (err ? reject(new server.OpenCodeError('deleteFailed', `opencode session delete failed: ${String(stderr || err.message).trim().slice(0, 300)}`)) : resolve()));
        });
      }
      fireChanged(id);
    },

    /*
     * Keeps the model and effort a supervisor chose for conversation `id` while no window showed it; opening the
     * conversation sets them (see opencode-choices.json above). False for an id that is not a session id.
     */
    keepSupervisorChoice(id, { model = '', effort = '' } = {}) {
      if (!SESSION_ID.test(String(id || ''))) return false;
      const was = readChoices()[id] || {};
      const options = { ...(was.options && typeof was.options === 'object' ? was.options : {}), ...(effort ? { effort: String(effort) } : {}) };
      keepChoice(id, { model: String(model || was.model || ''), options, asked: true });
      return true;
    },

    /* The models OpenCode offered in the last session it opened here (cached across restarts). */
    listModels() {
      return mapper.modelsFromConfig(cache.option ? [cache.option] : [], cache.contextWindows).models;
    },

    /* The model OpenCode gives a new session, or null before it has opened one. */
    defaultModel() {
      if (!cache.current) return null;
      return api.listModels().find((m) => m.id === cache.current) || null;
    },

    /*
     * Whether Bedrock is usable and what to tell the user when not. state: 'listed' (OpenCode offers Bedrock models;
     * 1.x only lists providers it can sign in to, 2.x lists them before trying), 'authFailed' (a Bedrock turn failed
     * on credentials and none has succeeded since), 'notListed', or 'unknown' (no session opened yet).
     */
    bedrockStatus() {
      const models = api.listModels();
      const bedrock = models.filter((x) => x.providerId === BEDROCK);
      const major = (proc && proc.found && proc.found.version && proc.found.version.major) || cache.major || 1;
      const state = !models.length ? 'unknown'
        : !bedrock.length ? 'notListed'
          : lastAuthError && lastAuthError.model.startsWith(`${BEDROCK}/`) ? 'authFailed' : 'listed';
      const out = { state, models: bedrock.length, opencodeMajor: major, help: state === 'listed' ? '' : bedrockHelp(major) };
      if (state === 'authFailed') out.error = lastAuthError.message;
      return out;
    },

    /* New settings take effect by starting OpenCode again. While a conversation runs a turn, the process stops only once
       no conversation has one (restartIfIdle()), so that no turn ends with an error; this resolves once it has stopped.
       Messages sent meanwhile go to the running process as before. */
    async restart(next = {}) {
      settings = {
        binaryPath: next.binaryPath !== undefined ? next.binaryPath : settings.binaryPath,
        env: next.env !== undefined ? { ...next.env } : settings.env,
        permissions: next.permissions !== undefined ? next.permissions !== false : settings.permissions,
        config: next.config !== undefined ? next.config : settings.config,
        quietFolder: next.quietFolder !== undefined ? (typeof next.quietFolder === 'function' ? next.quietFolder : null) : settings.quietFolder,
        disabledProviders: next.disabledProviders !== undefined ? providerList(next.disabledProviders) : settings.disabledProviders,
      };
      lastAuthError = null;
      if (!proc || !anyBusy()) { await stopProcess(); return; }
      await deferRestart();
    },

    /* Whether OpenCode waits for the turns running to end before it starts again with settings other than those it runs
       with: { pending }. A restart asked for with the same settings is not counted. */
    restartState() {
      return { pending: !!restartPending && !restartPending.forced };
    },
    /* fn(restartState()) whenever that changes; returns { dispose }. */
    onDidChangeRestart: (fn) => restartChanged.event(fn),
    /* Starts OpenCode again at once for the settings it waits to start with (restartState()): the turns running are
       stopped as the page's Stop stops them, the messages queued behind them staying queued, and what runs in OpenCode's
       process in the background stops with it. OpenCode then starts again with the settings as they are now, for the
       conversations open here. Resolves true once it has, false when it was not waiting. */
    async restartNow() {
      if (!restartPending || restartPending.forced || disposed) return false;
      const p = proc;
      log('restarting OpenCode now for the settings that changed, as asked: the turns running are stopped');
      for (const h of handles.values()) {
        if (h.disposed || !busyHandle(h)) continue;
        try { h.stopTurn(); } catch (e) { log(`stopping the turn of ${h.id}: ${(e && e.message) || e}`); }
      }
      const stuck = p && p.stuck;
      if (p) p.restarting = true;
      await stopProcess().catch(() => {});
      if (stuck) stuck.resolve();
      if (openHere() && !suspended) await ensure().catch((e) => log(`starting OpenCode again failed: ${(e && e.message) || e}`));
      return true;
    },
    remoteCalls: ['restartNow'],

    /*
     * Starts OpenCode again, as restart() does once no conversation runs a turn, when `env`, the environment of a window
     * that connected, has other values of the variables OpenCode reads from it (server.READ_FROM_ENV) than its program
     * started with. From then on OpenCode starts from the environment of the window that connected last. Returns the
     * names that differ, [] when nothing restarts: no program runs, or the one that runs was taken on from an earlier
     * host that did not record its environment.
     */
    restartForEnv(env) {
      if (disposed || suspended || !env || typeof env !== 'object') return [];
      const p = proc;
      if (!p || !p.envPrint) { if (envGiven) envGiven = { ...env }; return []; }
      const names = server.envDiffer(p.envPrint, server.envPrint({ ...env, ...settings.env }));
      if (envGiven || names.length) envGiven = { ...env };
      if (!names.length) {
        if (restartPending && !restartPending.forced && startsAsNow(p)) dropRestart('the environment and the settings are back to those it runs with');
        return [];
      }
      log(`a window connected with other values of ${names.join(', ')} than OpenCode started with: it starts again with them${anyBusy() ? ' once no conversation runs a turn or has work in the background' : ''}`);
      api.restart({}).catch((e) => log(`restarting OpenCode for that environment failed: ${(e && e.message) || e}`));
      return names;
    },

    /*
     * Takes on an OpenCode an earlier conversation host left running (see the top of this file): `children` are the
     * runners it left (src/agent-host/runners.js inventory()); the one whose checkpoint this module wrote is taken,
     * the others are stopped. Resolves { conversations: [{ conv, replaysTurn }], start() }: each conversation of the
     * checkpoint, with the id of the turn it ran, which start() tells again from its first event before OpenCode's
     * output is read on.
     */
    async adopt(children = []) {
      const list = Array.isArray(children) ? children : [];
      const mine = list.find((c) => c && c.kept && c.kept.engine === 'opencode' && c.kept.format === CHECKPOINT_FORMAT && typeof c.follow === 'function'
        && c.kept.info && c.kept.found);
      for (const c of list) if (c !== mine) { try { c.stop(3000); } catch (_) { /* gone */ } }
      if (!mine) return { conversations: [] };
      if (proc || disposed) { try { mine.stop(3000); } catch (_) { /* gone */ } return { conversations: [] }; }
      const st = mine.kept;
      const saved = (st.sessions && typeof st.sessions === 'object' ? Object.values(st.sessions) : []).filter((s) => s && SESSION_ID.test(String(s.id || '')));
      const from = Math.min(Number(st.offset) || 0, ...saved.map((s) => Number(s.turnFrom) || 0));
      const g = ++gen;
      let exited;
      const gone = new Promise((r) => { exited = r; });
      const conn = createConnection(mine, { log, onRequest, onNotification, onExit: (info) => { exited(); onExit(g, info); }, offset: from, nextId: (Number(st.nextId) || 1) + ID_GAP });
      const p = { gen: g, conn, child: mine, stderrTail: () => '', found: st.found, info: st.info, ready: null, adopted: true, gone,
        envPrint: st.env && typeof st.env === 'object' ? st.env : null };
      p.ready = Promise.resolve(p);
      proc = p;
      knownSessionCaps = (st.info.capabilities && st.info.capabilities.sessionCapabilities) || {};
      const pc = st.info.capabilities && st.info.capabilities.promptCapabilities;
      promptCaps = pc && typeof pc === 'object' ? pc : {};
      permSeq = Math.max(permSeq, Number(st.permSeq) || 0);
      turnSeq = Math.max(turnSeq, Number(st.turnSeq) || 0);
      const out = [];
      for (const s of saved) {
        if (handles.has(s.id)) continue;
        const h = makeHandle(s.id, String(s.cwd || ''), '');
        h.takeOver(s, p);
        handles.set(h.id, h);
        out.push({ conv: h, replaysTurn: h.taken ? String(h.taken.turnId) : '' });
      }
      log(`took on the OpenCode an earlier host left (process ${mine.pid}), with ${out.length} conversation(s), reading its output again from byte ${from}`);
      armIdle();
      return {
        conversations: out,
        start: () => {
          for (const x of out) x.conv.resumeTurn(p);
          mine.follow(from);
          save();
        },
      };
    },

    /* Keeps a last checkpoint and lets go of OpenCode without stopping it, for the conversation host that comes
       next; this module does nothing more. */
    async suspend() {
      if (disposed) return;
      save();
      suspended = true;
      disposed = true;
      if (idleTimer) clearTimeout(idleTimer);
      if (saveTimer) clearTimeout(saveTimer);
      if (restartTimer) clearTimeout(restartTimer);
      unwatchQuiet();
      changed.clear();
      restartChanged.clear();
      const p = proc;
      proc = null;
      settleRestart(Promise.resolve());
      if (p && typeof p.child.detach === 'function') p.child.detach();
    },

    info() {
      const p = proc;
      return p && p.info ? { path: p.found.path, version: p.found.version, line: (p.found.version && p.found.version.major) || 1, agent: p.info.agent, pid: p.child.pid, capabilities: p.info.capabilities,
        authMethods: p.info.authMethods || [] } : null;
    },

    async dispose() {
      if (disposed) return;
      for (const h of [...handles.values()]) h.dispose();
      disposed = true;
      if (idleTimer) clearTimeout(idleTimer);
      if (restartTimer) clearTimeout(restartTimer);
      unwatchQuiet();
      changed.clear();
      userTimes.close();
      const p = proc;
      proc = null;
      settleRestart(Promise.resolve());
      restartChanged.clear();
      if (p) await server.stopAcp(p.child);
    },
  };
  return api;
}

/* Each conversation sends `pending` (src/engines/contract.js) with its background commands and subagents. */
const REPORTS_PENDING = true;

module.exports = { createOpenCode, REPORTS_PENDING, INITIALIZE_TIMEOUT_MS, modelValue, bedrockHelp, fileBlocks, documentBlocks, documentText, parseCredentials, parsePaths, processAlive, OpenCodeError: server.OpenCodeError };
