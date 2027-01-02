// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * node test/vscode/chat/run.js --local --vscode <executable> --out <dir> [--vsix <Agent Tower .vsix>] [--time-limit <minutes>|off]
 *   [--backend fake|opencode] [--opencode <executable>] [--model <provider/model>] [--aws-profile <name>]
 *   [--aws-region <region>] [--deps <folder with node_modules>] [--fonts <fonts.conf>]
 *   [--restricted | --steward | --title-order [--claude-code <id or .vsix>] [--codex <id or .vsix>]] [--corpus <folder>]
 * CI=true node test/vscode/chat/run.js --out <dir> --vsix <Agent Tower .vsix> [--cache <folder>] [--restricted]
 *
 * The window test of Agent Tower's chat pages (chat/). Packs Agent Tower (build/pack.sh), or uses the .vsix given with
 * --vsix, installs it into a profile of its own, starts that VS Code (under xvfb-run on Linux) and goes through the
 * steps below, saving a screenshot of each to <out>/shots with a look.json that shared/test/vscode/LOOK.md explains.
 * `fake` (the default) puts chat/test/vscode/fake-backend.js behind the chat's OpenCode engine; `opencode` uses the
 * real backend with the OpenCode at --opencode and the AWS profile given with --aws-profile (AWS_PROFILE when it is
 * left out), for a run against a real model. Either way the window runs with a home of its own; with the real backend
 * that home's AWS config names the profile, and its credential_process reads the profile's credentials from the real
 * home and hands them only to the SDK that asks (awsHome() below). With OpenCode 2 the page's mode and effort pickers are switched and the
 * next turns checked against what OpenCode recorded, a subagent's session stays out of the list and the turn OpenCode
 * starts after the subagent finishes shows in the page, the model adds a row to the work plan with the plugin's tool
 * and Agent Tower's Work plan view shows it, and with the token mode switched to Interface the next message gets no
 * plan; then a command picked from the / list compacts the conversation, a pasted image (with Claude Haiku 4.5), a file
 * picked with @ and an editor selection go with a message, a subagent's progress shows on its card, and the question
 * tool's form is answered in the page; the plan bar shows the plan's row and opens the Work plan view, the conversation
 * is renamed from its tab's menu, a delivery through the source is refused while a request waits, and a reply in a tab
 * not in front puts a bell after its title. The chat tab's icon is checked for its state dot. Then a permission
 * request is answered from its diff's title bar, the conversation is rewound (Rewind to here cancelled first, the files
 * staying as they are while it asks, then with Code and conversation, in a workspace with an empty git repository so
 * OpenCode can restore files; then the request again and Rewind session to here, which keeps the files), a reply shows
 * a local image, a shell command moved to the background shows on the background pill until it ends, Esc stops a turn,
 * the info box and the MCP list show, and a fork opens from the tab's menu, listed beside the conversation in Agent
 * Tower's session list. After the reload a replayed message keeps the time it was sent, and when a reload stops a turn
 * that waits on a request, one notification says so. A supervisor's message delivered through the source goes into the
 * conversation past the draft in the message box, waits in the queue during a turn, and shows its badge in both
 * languages, both themes and a narrow log (lib/supervisor-message.js). On the fake backend, a conversation led by a
 * stand-in supervisor with a plan row waiting on the build is checked with the clock set ahead: its lead is told after
 * half an hour idle and an hour later, not while a background command runs, and not for a row waiting on the user; its
 * plan bar names the lead in English, in Chinese and in a narrow bar (lib/unwatched.js). The source's logo is shot on
 * Agent Tower's rows once a second source is registered (Agent Tower draws a source's logo only then). The fake run goes
 * through Agent Tower's session list with the chat's conversations (lib/session-list.js): their rows, dots and stripes,
 * the actions OpenCode carries out, Recently closed, Find Conversation, the New bar, Account & usage, and the look in
 * both themes and a narrow side bar. One started from the New bar's hourglass is temporary: it has the hourglass on its
 * tab, stays out of that list, and is deleted from the notification that comes when its tab closes (lib/temporary.js).
 * A chat page whose script is missing when it opens is built again and works once the file is back
 * (lib/page-rebuild.js). The side bar's page of the conversation shown before, still on the screen while the next one's
 * page loads, gives the next conversation neither the draft typed on it nor a message sent from it (lib/side-page-id.js).
 * On the fake backend, one of the chat's conversations messages another with the plugin's
 * message_conversation tool, stand-ins for Claude Code Plus's and Codex Plus's conversations message it too
 * (lib/messages.js), and in a conversation that runs in the conversation host the supervisor's own message is drawn as
 * its supervisor's (lib/host-supervisor.js). A chat tab VS Code brings back behind another, after a reload and after VS Code quits and opens
 * again, comes to the front from its session list row (lib/restored-reveal.js). Two windows of their own show a tab of
 * each agent's conversation, working, waiting for the user and stopped, in a light and a dark theme, and in the first
 * of them Claude Code's tab in each of its states, an unread reply as a bell after its title: each tab with Agent
 * Tower's icon's three blocks in its agent's colour, the same icons in a window with stand-ins of Claude Code's and
 * Codex's official extensions installed as in one without (lib/tab-icons.js). Another window of its own, with stand-ins for
 * the claude and codex programs, shows the agents' official logos packed with Agent Tower everywhere else they are
 * drawn: the session list and its New bar's menu, the Conversations view, a chat page's history list, the empty pages
 * of a new Claude Code and a new Codex conversation, and the editor title bar's Codex button, beside the Agent Tower
 * button with Agent Tower's own icon (lib/agent-logos.js). On the fake backend too, one of the
 * chat's conversations supervises another: it calls
 * supervise_list and supervise_relay, Agent Tower in the window takes the request and confirms it with the chat, and
 * the other conversation shows it as a message its supervisor sent for the user (lib/supervisors.js). Agent Tower's closeConversation() closes an idle conversation's tab, and a busy one's only when
 * the call is confirmed; resumeConversation() then reopens the idle one with a message, and the conversation replies
 * (lib/conversation-actions.js). After each reload that finds the extension host too busy to resolve a chat tab at
 * first, the tab keeps its page and a message typed into it is answered (lib/slow-reload.js). Ctrl+F in a Claude Code
 * conversation's tab opens its page's Find in session bar and not VS Code's find box, with the keyboard in the page and
 * on the tab's title (lib/claude-find.js), and so does it in an OpenCode conversation's tab, the words typed lit
 * (lib/opencode-find.js). Agent Tower's setModel() moves a conversation to another model and effort: its picker
 * shows them, a notice names the supervisor, and its model file records the change (lib/supervisor-model.js). Last, the
 * Command Palette commands that no other step runs (lib/palette.js), Deny and Allow in This Project in a diff's title
 * bar (lib/diff-answers.js), a conversation in the chat page in the side bar (lib/sidebar.js), and Agent Tower's Next
 * and Previous Conversation stepping past the sidebar's conversation (lib/next-conversation.js). A Claude Code
 * conversation on a stand-in claude program (helper/claude-stand-in.js) draws a row for each of its turn's Bash, Read
 * and Agent calls (lib/claude-bash.js). Agent Tower: Open Walkthrough opens the walkthrough on its step that introduces
 * the agents (lib/walkthrough.js), and a window that starts with the replaced extensions' settings has them carried over
 * to Agent Tower's (lib/old-settings.js).
 * Its work left running in the background shows on its page: the row of a command run in the background has a hollow
 * ring until the command ends, then how it ended, and a turn goes on across a reload of the window with
 * agentTower.chat.runInBackground off (lib/t7-bg-ring.js); the Agent map lists that command and a claude --bg session, with the
 * command's details and Output (lib/t7-bg-map.js); a claude -p worker's Stop ends its process, and a claude --bg
 * session that fails turns its card's dot and tells the conversation in a notice (lib/t7-bg-ends.js); and Focus view's
 * folded row says Thinking…, Started a command and why Run in background did not move a call (lib/t7-bg-focus.js).
 * Focus view has a row for each running subagent, under the row of its run, and a subagent in the foreground has
 * nothing at its call row's right (lib/claude-focus-agents.js).
 * A subagent's failed command ends its row with its exit code, a foreground subagent's row opens with no box of the
 * subagent, and a background subagent that finished has no end line and shows the run time its program reports
 * (lib/claude-subagent-ends.js).
 * Commands run in the background end without end lines while the conversation runs, each row saying how it ended, and a
 * conversation opened again draws each notice as its end's line alone (lib/claude-bg-ends.js).
 * Each conversation keeps its own Focus view on OpenCode and Claude Code pages, across a reload, and a new one starts as
 * agentTower.chat.focusView says (lib/focus-per-conversation.js).
 * Focus view on a Claude Code page keeps the calls the model wrote in one record with its words, cards and all, and
 * folds the calls in records of their own, as Claude Code's panel does (lib/claude-focus-kept.js).
 * agentTower.chat.transcriptWidth sets how wide messages and the message box get on each agent's page (lib/transcript-width.js).
 * What a Claude Code page keeps only while it lives goes with a reload and stays with another tab in front (lib/page-memory-scope.js).
 * A new conversation's page keeps its state across the first reload, its tab put under its title before its page is
 * made (lib/views-first-reload.js).
 * An OpenCode, a Claude Code and a Codex conversation's tabs, in front of two groups and behind, are put under their
 * titles before their pages are made on the first reload, each page made once and never two tabs with one title, each
 * group as it was; on the second the titles show from the first read (lib/reload-page-once.js).
 * A conversation picked from the Recent sessions on a new conversation's page opens in that tab, on each agent's page
 * (lib/recent-in-tab.js).
 * On a channel that signs in nowhere a Claude Code conversation is the sign-in page
 * Claude Code's panel shows, whose ways in sign in in a terminal, whose Cancel shows the conversation and which a refused
 * turn brings back; with an API key the command menu's Switch account shows that page, the info box names the folder of
 * the transcripts from ~, and Export session copies the session or opens it to be saved (lib/t5-signin.js).
 * While the managed settings force a way in, that page lists that one alone (lib/t5-signin-forced.js), and while New
 * Conversation starts Claude Code the side bar's empty chat view is that page over a new conversation (lib/t5-signin-sidebar.js).
 * On a stand-in whose model counts in a window of 200,000 tokens and its [1m] version in one of 1,000,000, a Claude Code
 * conversation's context ring, the box over it and its Context usage dialog say one share of the window
 * (lib/t4-context-ring.js), count in the new window as soon as the model list moves the conversation to the other
 * model, and the model list draws the model in use as the Claude Code panel does (lib/t4-context-switch.js); a turn
 * that answers only a dash or [[quiet]] leaves its session list row without the bell (lib/t4-context-quiet.js).
 * A message typed and sent with Enter as soon as a new tab shows its message box, before the page's scripts have run or
 * before it has heard the host, goes: in a Claude Code conversation on the stand-in, started at once or late, in an
 * OpenCode one, and /tasks opens the Agent map rather than going to the program (lib/b44-earlysend.js).
 * With agentTower.chat.commentCodeLens set to claude or opencode, a file's TODO comment shows that agent's Implement
 * with link, which starts that agent's conversation in the chat sidebar with Codex's request for the comment; set to
 * off, it shows none (lib/todo-lens.js).
 * --corpus <folder>, or AGENT_TOWER_TEST_CORPUS, gives a conversation corpus (test/vscode/lib/corpus.js): its copy is the
 * window's home folder, with Claude Code's, Codex's and Agent Tower's folders in it, and the window opens the first
 * folder its manifest names. The corpus steps then run on it: three windows of a user's VS Code with a conversation open
 * in one and one working with no tab (lib/corpus-windows.js), every conversation listed in time (lib/corpus-list-time.js),
 * no conversation without a message listed (lib/corpus-empty-rows.js), the sidebar's Session History finding a renamed
 * Codex conversation with a sub-agent, archived on its own, by its name and its first message (lib/corpus-history.js),
 * the switch from the extensions Agent Tower replaces (lib/corpus-switch.js) and their Recently closed after it
 * (lib/corpus-closed-carry.js), the Codex rows of the conversation list (lib/corpus-cx-list.js), and the log of a
 * conversation an older Codex wrote on the Codex page (lib/corpus-cx-log.js).
 * On the fake backend, the parts the Claude Code and OpenCode pages share: an
 * untitled header, the send button's name, a long paste as a Pasted text card, the drop cover, a problem's card, the
 * page's right-click menu, an answered question over a closed tab and the model asked for when none is set
 * (lib/shared-page.js); and the timeline's background rows as each command ended, remarks by the reply they belong to,
 * a thinking row's room and a subagent's details (lib/timeline-rows.js).
 * A long conversation of each agent, about 4000 rows, opens with its rows drawn a slice at a time while a
 * message is typed and sent, which reaches the conversation (lib/big-history.js).
 * test/vscode/chat/features/ lists what the steps cover, with each setting, command and view of the chat pages,
 * and test/parts/77-ui-features.js checks it against them. With OpenCode 1 the notice that
 * the work plan needs OpenCode 2 is shown once, the / and @ lists, question forms and compaction line show only what it
 * offers, and its tab offers Fork but not Rename. The plugin writes what it does to <out>/plugin.jsonl
 * (AGENT_TOWER_CHAT_PLAN_LOG). After its own steps, the fake run also goes through the OpenCode 2 steps: with
 * AGENT_TOWER_CHAT_FAKE_DEMO=1 the fake backend answers the same prompts (fake-backend.js PROMPTS), and lib/gap-ci.js
 * reads what it recorded where OpenCode's own record is read. Its plan row is a plan file the test writes; the plugin's
 * own steps (its tool, its injection) are left to the real runs. Before the reload three chat tabs are open, one behind
 * another and one in a split to the right; after it each is back in its group with its own conversation. --restricted
 * runs test/vscode/chat/lib/restricted.js instead: the folder untrusted, then trusted. --steward runs
 * test/vscode/chat/lib/steward.js instead, with the real backend and OpenCode 2: a stand-in for Claude Code Plus's
 * source names a lead and an observer for the conversation, and the model hands messages to the lead while the lead
 * changes, is closed and goes away, until the stand-in names no supervisor. --title-order runs
 * test/vscode/chat/lib/title-order.js instead, on the fake backend, with Claude Code and Codex installed; it checks
 * where their editor title buttons and the chat's land. AGENT_TOWER_CHAT_UI_STEPS, a regular expression of the step
 * names (test/vscode/chat/steps/, read by lib/steps.js), takes only the steps it matches and the earlier ones they rely on; each step
 * prints its name as it starts. A pattern that matches none of them runs none (the vscode workflow passes the same
 * pattern to test/vscode/run.js). --shard <index>/<count> (or AGENT_TOWER_CHAT_UI_SHARD) takes that shard of those
 * steps, split by the step times in the records --shard-times names (or AGENT_TOWER_CHAT_UI_SHARD_TIMES: files, or
 * folders to search, separated as in PATH), and with no record by the static table of step names (lib/shards.js).
 * --plan prints that split, or with --within <minutes> the fewest shards that keep each within that time, and opens no
 * window. As each step ends its time goes into <out>/step-times.json, a record a later split reads. --plan-file <plan>
 * --segment <name> runs that segment of a plan of a whole run (test/vscode/full-plan.js): its steps, named in
 * AGENT_TOWER_CHAT_UI_STEPS, and its options, such as --restricted; its steps that fail run alone with those options
 * too. After the summary
 * line each step with a failed check runs once more alone, with the steps it needs, in a window of its own, up to
 * --reruns <n> of them (10; 0 runs none), its results in <out>/rerun (lib/reruns.js); the steps are then listed as
 * passed alone, failing alone or not run alone, also in <out>/reruns.json. A failed check keeps each frame's visible
 * text, asked for as it fails, and a screenshot in <out>/failures, and VS Code's logs are copied to <out>/vscode-logs at the
 * end. --no-shots (or
 * AGENT_TOWER_CHAT_UI_SHOTS=off) leaves out the steps' pictures in <out>/shots, for a run whose pictures are not looked
 * at; the failures' are kept. Exits non-zero
 * if a step fails alone too or could not run alone, and with --reruns 0 if a check fails. The steps and the closing of
 * the window have time limits (lib/run-deadline.js): a window that has not closed CLOSE_MS after it was asked to (a
 * dialog can hold it open) is ended with the processes the run started, and the run goes on as it would, with a line
 * saying so; a run that has not finished its steps within --time-limit minutes (or AGENT_TOWER_CHAT_UI_TIME_LIMIT; by
 * default 90 and 5 for each step it takes; off for none) says which step was under way, ends its window and those
 * processes, and exits with 1; and a process still kept alive CLOSE_MS after the run ended stops what it started and
 * exits with the status the run gave. Once the window has closed, what the run started and is still running, found by
 * the temporary root in its command line or its environment, is ended with a line saying so: a VS Code that a step's
 * command line started outside the window's processes holds files in that root, which could not be removed while it
 * ran, and would outlive the run. Needs playwright-core
 * (found through --deps or NODE_PATH). --fonts gives VS Code a fontconfig file of its own, for a machine with no CJK
 * font, where Chinese text would be drawn as boxes. With CI=true and no --vscode, the version of VS Code in
 * VSCODE_VERSION is downloaded with @vscode/test-electron (found the same way) into --cache, by default a folder under
 * RUNNER_TEMP or the system's temporary folder. The fake and the Restricted Mode runs work on Linux, macOS and Windows;
 * on the last two the window opens without xvfb-run.
 */
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const HERE = __dirname;
const ROOT = path.resolve(HERE, '..', '..', '..');
const args = process.argv.slice(2);
/* --plan-file <plan> --segment <name>: the segment's options in their place on the command line, and its steps in
   AGENT_TOWER_CHAT_UI_STEPS (test/lib/shards.js withSegment()). ARGV is the command line so made, which a failed step
   run alone is given (lib/reruns.js). */
const SEGMENT = (() => {
  try {
    const { argv, segment } = require('../../lib/shards').withSegment(args, 'chat');
    if (!segment) return null;
    args.splice(0, args.length, ...argv);
    if (segment.pattern) process.env.AGENT_TOWER_CHAT_UI_STEPS = segment.pattern;
    else delete process.env.AGENT_TOWER_CHAT_UI_STEPS;
    return segment;
  } catch (e) { console.error(`test/vscode/chat/run.js: ${e.message}`); process.exit(2); }
})();
const ARGV = [...args];
const flag = (name, d = '') => { const i = args.indexOf(name); if (i < 0) return d; const v = args[i + 1] || ''; args.splice(i, 2); return v; };
const has = (name) => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };

const LOCAL = has('--local');
const EXE = flag('--vscode');
const VSIX = flag('--vsix');
const CACHE = flag('--cache');
/* The same VS Code as the local runs use; AGENT_TOWER_CHAT_VSCODE_VERSION sets another for a CI=true run, such as stable. */
const VSCODE_VERSION = process.env.AGENT_TOWER_CHAT_VSCODE_VERSION || '1.147.0';
const OUT = path.resolve(flag('--out', path.join(os.tmpdir(), `agent-tower-chat-ui-${Date.now()}`)));
const BACKEND = flag('--backend', 'fake');
const OPENCODE = flag('--opencode');
const MODEL = flag('--model', BACKEND === 'fake' ? 'fake/fake-small' : 'amazon-bedrock/us.xai.grok-4.7');
const AWS = { profile: flag('--aws-profile', process.env.AWS_PROFILE || ''), region: flag('--aws-region', process.env.AWS_REGION || 'us-east-1') };
const DEPS = flag('--deps');
const FONTS = flag('--fonts');
const RESTRICTED = has('--restricted');
const STEWARD_RUN = has('--steward');
const TITLE_ORDER = has('--title-order');
/* The shard of the steps this run takes, the records of step times its split reads, and how many failed steps run
   again alone after the summary (lib/shards.js, lib/reruns.js). */
const SHARD = flag('--shard', process.env.AGENT_TOWER_CHAT_UI_SHARD || '');
const SHARD_TIMES = flag('--shard-times', process.env.AGENT_TOWER_CHAT_UI_SHARD_TIMES || '');
const PLAN = has('--plan');
const WITHIN = flag('--within');
const RERUNS = flag('--reruns', '10');
/* The whole run's time limit in minutes, or off (lib/run-deadline.js timeLimitMs). */
const TIME_LIMIT = flag('--time-limit', process.env.AGENT_TOWER_CHAT_UI_TIME_LIMIT || '');
/* --no-shots, or AGENT_TOWER_CHAT_UI_SHOTS=off: a run whose pictures nobody looks at, such as a full run that keeps
   only its failures. shot() then does not wait its `settle`, which is for a picture's steady look, and takes no
   picture and writes no look.json; it still clears VS Code's notice and puts a scrolled frame back. A step that needs
   a state before its next action waits for that state itself. A failed check keeps its own picture in <out>/failures
   either way. */
const NO_SHOTS = has('--no-shots') || /^(off|0|false|no)$/i.test(process.env.AGENT_TOWER_CHAT_UI_SHOTS || '');
/* A conversation corpus to use as the window's home folder (test/vscode/lib/corpus.js): --corpus <folder> or
   AGENT_TOWER_TEST_CORPUS. */
const corpusHome = require('../lib/corpus');
const CORPUS = corpusHome.given(args);
const ID = 'xnervwang.agent-tower';
const HAIKU = 'amazon-bedrock/us.anthropic.claude-haiku-4-5-20251001-v1:0';

/* A PNG of one colour, for the paste step. */
/* A one-page PDF whose page shows `text`, as the documents step drops one. */
function onePagePdf(text) {
  const stream = `BT /F1 24 Tf 72 720 Td (${text.replace(/[\\()]/g, (c) => `\\${c}`)}) Tj ET`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let pdf = '%PDF-1.4\n';
  const at = [];
  objs.forEach((o, i) => { at.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  return Buffer.from(`${pdf}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`, 'latin1');
}

function solidPng(r, g, b, size = 32) {
  const zlib = require('zlib');
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = table[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(Buffer.concat([t, data])));
    return Buffer.concat([len, t, data, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: size }, () => [r, g, b]).flat())]);
  const raw = Buffer.concat(Array.from({ length: size }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/* An empty git repository, made without running git: OpenCode keeps file snapshots, and so can rewind files, only
   inside a git repository. */
function emptyGitRepo(dir) {
  const g = path.join(dir, '.git');
  for (const d of ['objects/info', 'objects/pack', 'refs/heads', 'refs/tags', 'info']) fs.mkdirSync(path.join(g, d), { recursive: true });
  fs.writeFileSync(path.join(g, 'HEAD'), 'ref: refs/heads/main\n');
  fs.writeFileSync(path.join(g, 'config'), '[core]\n\trepositoryformatversion = 0\n\tfilemode = true\n\tbare = false\n');
  fs.writeFileSync(path.join(g, 'info', 'exclude'), '');
}

/* Converts a time the page shows (HH:MM:SS for today, MM/DD HH:MM:SS for another day, YYYY/MM/DD HH:MM:SS for another
   year, in the page's local time) to epoch milliseconds; the date it leaves out is that of `near`. */
function pageTime(text, near) {
  const m = /(?:(?:(\d{4})\/)?(\d\d)\/(\d\d) )?(\d\d):(\d\d):(\d\d)/.exec(String(text || ''));
  if (!m) return 0;
  const n = new Date(near);
  const year = m[1] ? Number(m[1]) : n.getFullYear();
  const month = m[2] ? Number(m[2]) - 1 : n.getMonth();
  const day = m[3] ? Number(m[3]) : n.getDate();
  return new Date(year, month, day, Number(m[4]), Number(m[5]), Number(m[6])).getTime();
}

const { drawnLately } = require('./lib/page-stamp');
const need = (name) => require(DEPS ? path.join(DEPS, 'node_modules', name) : name);
const { open, until, sleep, frameWith, pickModel, helpers, focusDiffGroup, fitZoom, CHAT } = require('./lib/window');
const restricted = require('./lib/restricted');
const { stylesIn } = require('./lib/styles-in');
const stewarding = require('./lib/steward');
const titleOrder = require('./lib/title-order');
const gapCi = require('./lib/gap-ci');
const sessionList = require('./lib/session-list');
const stepFilter = require('./lib/steps');
const stepReset = require('./lib/step-reset');
const picksNone = require('../lib/picks-none');
const shards = require('./lib/shards');
const reruns = require('./lib/reruns');
const deadline = require('./lib/run-deadline');
/* What the time limits stop (lib/run-deadline.js): the run's temporary folder, its window once open, and the step under
   way, set by main() as it gets them. */
const LIVE = { root: '', window: null, step: () => 'start' };
const stepGuard = require('./lib/step-guard');
const shotPlace = require('./lib/shot-place');
const { givenExpect } = require('./lib/given-view');
const { pickMenuItem } = require('./lib/menu-pick');
const MAP_DIALOG = require('./lib/map-dialog');
const { stepLog } = require('./lib/step-log');
const { KNOWN } = require('./lib/known');
const palette = require('../../../chat/test/ui/palette');
const codexNetGuard = require('../lib/codex-net-guard');
const compare = require('./lib/cx-compare');
const jumpsCompare = require('./lib/cx-jumps-compare');
const rowFold = require('./lib/cx-row-fold');
const approvalTyped = require('./lib/cx-approval-typed');
const ccCompare = require('./lib/cc-compare');
const officialPackage = require('./lib/official-package');
const tagGap = require('./lib/card-tag-gap');

/*
 * The real backend's AWS profile in the window's own home: <home>/.aws/config holds the profile of --aws-profile with
 * the region of --aws-region and a credential_process that reads the profile's credentials as the real home has them
 * and prints them in the process credential format, to the SDK that asked and nowhere else. The command runs with the
 * real home (os.homedir() of this script) and without this run's AWS_CONFIG_FILE and AWS_SHARED_CREDENTIALS_FILE; it is
 * AWS CLI 2's `aws configure export-credentials` where that CLI is on PATH, else the same through botocore. The
 * window's own credentials file does not exist, so nothing else of the real home is read. Returns the variables that
 * name the two files.
 */
function awsHome(home, { profile, region }) {
  const dir = path.join(home, '.aws');
  fs.mkdirSync(dir, { recursive: true });
  const realHome = os.homedir();
  const win = process.platform === 'win32';
  const q = (s) => (win ? `"${String(s).replace(/"/g, '""')}"` : `'${String(s).replace(/'/g, "'\\''")}'`);
  const aws = cp.spawnSync('aws', ['--version'], { encoding: 'utf8', shell: win });
  const read = /aws-cli\/2\./.test(`${aws.stdout || ''}${aws.stderr || ''}`)
    ? `aws configure export-credentials --profile ${q(profile)} --format process`
    : `${win ? 'python' : 'python3'} -c ${q('import json, sys, botocore.session; c = botocore.session.Session(profile=sys.argv[1]).get_credentials(); '
      + 'f = c.get_frozen_credentials(); e = getattr(c, "_expiry_time", None); out = dict(Version=1, AccessKeyId=f.access_key, '
      + 'SecretAccessKey=f.secret_key, SessionToken=f.token); out.update(Expiration=e.isoformat()) if e else None; print(json.dumps(out))')} ${q(profile)}`;
  const command = win
    ? `cmd /c "set AWS_CONFIG_FILE=&& set AWS_SHARED_CREDENTIALS_FILE=&& set HOME=${realHome}&& set USERPROFILE=${realHome}&& ${read}"`
    : `env -u AWS_CONFIG_FILE -u AWS_SHARED_CREDENTIALS_FILE HOME=${q(realHome)} ${read}`;
  const config = path.join(dir, 'config');
  fs.writeFileSync(config, `[profile ${profile}]\nregion = ${region}\ncredential_process = ${command}\n`, { mode: 0o600 });
  return { AWS_CONFIG_FILE: config, AWS_SHARED_CREDENTIALS_FILE: path.join(dir, 'credentials') };
}

/* VS Code's environment: none of the variables that would send the install to the VS Code running this script. A home
   given stands on Windows for the profile folders too, which Node's os.homedir() and the AppData lookups read there. */
function cleanEnv(home, extra) {
  const env = { ...process.env };
  /* AGENT_WORK_PLAN_HOME and the like would point the window's work plan folders, its supervisors among them, at the
     ones of the shell this runs in, as test/vscode/run.js keeps them out too. */
  for (const k of Object.keys(env)) if (/^(VSCODE_|ELECTRON_|AGENT_WORK_PLAN_)/.test(k) || k === 'LD_LIBRARY_PATH') delete env[k];
  /* With a home of its own the window keeps Claude Code's folder in it too. */
  if (home) delete env.CLAUDE_CONFIG_DIR;
  const homes = !home ? {} : process.platform === 'win32'
    ? { HOME: home, USERPROFILE: home, APPDATA: path.join(home, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(home, 'AppData', 'Local') }
    : { HOME: home };
  return { ...env, ...homes, ...extra };
}

/* VS Code's command line tool for `exe`, where @vscode/test-electron's resolveCliPathFromVSCodeExecutablePath finds it;
   on Windows a .cmd, which only a shell runs. */
function cliOf(exe) {
  const windows = process.platform === 'win32';
  const cli = windows ? path.join(path.dirname(exe), 'bin', 'code.cmd')
    : process.platform === 'darwin' ? path.resolve(exe, '..', '..', 'Resources', 'app', 'bin', 'code') : path.join(path.dirname(exe), 'bin', 'code');
  if (!fs.existsSync(cli)) throw new Error(`no VS Code command line tool at ${cli}`);
  return (argv, env) => {
    const r = windows
      ? cp.spawnSync(`"${cli}"`, argv.map((a) => `"${a}"`), { env, encoding: 'utf8', maxBuffer: 64 << 20, shell: true, windowsHide: true })
      : cp.spawnSync(cli, argv, { env, encoding: 'utf8', maxBuffer: 64 << 20 });
    return { status: r.status, out: `${r.stdout || ''}${r.stderr || ''}`.trim() };
  };
}

/* The zoom level of this run's windows on macOS (lib/window.js fitZoom), from the first window's size. */
const ZOOM = { level: 0 };

function writeSettings(user, extra) {
  fs.mkdirSync(path.join(user, 'User'), { recursive: true });
  fs.writeFileSync(path.join(user, 'User', 'settings.json'), JSON.stringify({
    'telemetry.telemetryLevel': 'off', 'extensions.autoUpdate': false, 'extensions.autoCheckUpdates': false, 'update.mode': 'none',
    'workbench.startupEditor': 'none', 'workbench.tips.enabled': false, 'security.workspace.trust.enabled': false,
    'workbench.colorTheme': 'Default Dark Modern', 'chat.disableAIFeatures': true, 'git.enabled': false,
    'window.dialogStyle': 'custom', 'workbench.editor.wrapTabs': true, 'agentTower.webviewRequestLimit': 'leave',
    'workbench.secondarySideBar.defaultVisibility': 'hidden',
    /* Keep VS Code's own TypeScript support from running npm: once a step opens a .js or .ts file, its type acquisition
       fetches typings from the npm registry, and on Windows, where the whole window goes through the proxy of
       test/vscode/lib/codex-net-guard.js, the guard sees that connection. */
    'typescript.disableAutomaticTypeAcquisition': true,
    /* Draws context menus in the page on macOS too, as on Linux and Windows, so that a tab's menu can be read and
       clicked. */
    'window.menuStyle': 'custom',
    /* The context meter on every page, Codex pages included, which in a new setup have none, like Codex's own page
       (src/host/codex-settings-panel.js codexContextMeter): the steps read the row under the box with its ring.
       cx-scope looks at a Codex page with neither setting set. */
    'agentTower.chat.contextMeter': true,
    /* No day's Agent Tower tip in place of the line under an empty page's wordmark (chat/media/tower-tips.js): the
       steps that read that line read the host's words or the Claude Code panel's tips. The tip's own steps turn it on
       (lib/tower-tips.js). */
    'agentTower.chat.dailyTip': false,
    ...(ZOOM.level ? { 'window.zoomLevel': ZOOM.level } : {}),
    ...extra,
  }, null, 2));
}

/* OpenCode processes still running with this run's state folder in their environment (a background service an OpenCode
   subcommand without --standalone would have left); they are stopped. Linux only, where /proc shows another process's
   environment. */
function stopLeftovers(stateDir) {
  if (process.platform !== 'linux' || !stateDir) return 'no leftover check on this platform';
  const left = [];
  for (const pid of fs.readdirSync('/proc').filter((n) => /^\d+$/.test(n))) {
    let environ = '';
    try { environ = fs.readFileSync(`/proc/${pid}/environ`, 'utf8'); } catch (_) { continue; }
    if (!environ.split('\0').includes(`XDG_STATE_HOME=${stateDir}`)) continue;
    let cmd = '';
    try { cmd = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').join(' ').trim(); } catch (_) { /* gone */ }
    if (!/opencode/.test(cmd)) continue;
    left.push(`${pid} ${cmd.slice(0, 80)}`);
    try { process.kill(Number(pid), 'SIGTERM'); } catch (_) { /* gone */ }
  }
  return left.length ? `stopped OpenCode processes left by this run: ${left.join('; ')}` : 'no OpenCode process of this run was left running';
}

/* What main() leaves for afterRun(): the checks that failed in each step (by the step under way, 'start' before the
   first), the package and VS Code the run used, and the VS Code version its window reported. */
const RESULT = { failed: new Map(), vsix: '', exe: '', vscode: '' };
/* The time each step took, from its start to the next step's (lib/shards.js clock()). */
const CLOCK = shards.clock();
/* The run with an option of its own, or '' for the run of the steps in lib/steps.js NEEDS. */
const runName = () => (RESTRICTED ? 'restricted' : STEWARD_RUN ? 'steward' : TITLE_ORDER ? 'title-order' : '');
/* The run's time limit is over (lib/run-deadline.js timeIsUp): the step under way is counted failed and the step
   times so far are kept before the window and the processes are ended and the run exits with 1, its failed steps not
   run alone. */
const timeIsUp = (ms) => deadline.timeIsUp({ ms, step: LIVE.step(), window: LIVE.window, root: LIVE.root, say: (line) => console.log(line),
  keep: (at) => { RESULT.failed.set(at, (RESULT.failed.get(at) || 0) + 1); CLOCK.stop(); saveTimes(); } });
const timesPaths = () => SHARD_TIMES.split(path.delimiter).filter(Boolean);
/* Writes the step times so far to <out>/step-times.json, once some step has one, with the time before the first step:
   fetching VS Code, making a corpus, installing the package, opening the window. */
const saveTimes = () => {
  const steps = CLOCK.steps();
  if (!Object.keys(steps).length) return;
  try {
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, shards.RECORD), `${JSON.stringify(shards.record({ steps, run: runName(), vscode: RESULT.vscode, outside: CLOCK.outside() }), null, 1)}\n`);
  } catch (e) { console.log(`  note  the step times were not written: ${e.message}`); }
};

/* --plan: prints the split of the steps --shard or --within asks for, by the records of --shard-times. A command line it
   cannot read is said in one line, with exit status 2. */
function printPlan() {
  try { plainPlan(); } catch (e) { console.error(`test/vscode/chat/run.js: ${e.message}`); process.exitCode = 2; }
}
function plainPlan() {
  const run = runName();
  const subset = stepFilter.chosen(process.env.AGENT_TOWER_CHAT_UI_STEPS || '', run);
  const read = shards.readTimes(timesPaths());
  const times = Object.keys(read.steps).length ? read.steps : null;
  if (WITHIN) {
    const minutes = Number(WITHIN);
    if (!(minutes > 0)) throw new Error(`--within takes a number of minutes, not ${WITHIN}`);
    if (!times && !run) throw new Error('--within needs records of step times: name them with --shard-times');
    const f = shards.fewest({ limit: minutes * 60, times, subset, run });
    const top = shards.longest(f.plan.shards);
    const fits = top <= minutes * 60;
    console.log(fits ? `${f.count} shard${f.count === 1 ? ' keeps' : 's keep'} each within ${WITHIN} min: the longest is about ${(Math.round(top / 6) / 10).toFixed(1)} min`
      : `no number of shards keeps each within ${WITHIN} min: with ${f.count} the longest is about ${(Math.round(top / 6) / 10).toFixed(1)} min, which no more shards make shorter`);
    for (const line of shards.describe(f.plan, { read })) console.log(line);
    return;
  }
  if (!SHARD) throw new Error('--plan needs --shard <index>/<count>, or --within <minutes>');
  const { index, count } = shards.parse(SHARD);
  for (const line of shards.describe(shards.plan({ count, times, subset, run }), { index, read })) console.log(line);
}

/* After main(): the last step's time, then each step with a failed check run alone (lib/reruns.js), which sets the exit
   status by what failed alone. A segment of a plan that runs one step alone (`alone`, full-plan.js --reruns-from) is
   itself that step's run alone, and runs none. */
async function afterRun() {
  CLOCK.stop();
  saveTimes();
  const limit = SEGMENT && SEGMENT.alone ? 0 : Number(RERUNS);
  if (!RESULT.failed.size || !(limit > 0) || !RESULT.vsix) return;
  /* Each step alone is run.js again, in a process of its own; one that stops moving is stopped after 45 minutes, so that
     the steps after it still run alone. */
  const spawnOne = (name, n, dir) => reruns.spawnRun({ script: __filename, dir, env: reruns.envFor(process.env, name),
    args: reruns.argsFor(ARGV, { out: dir, vsix: RESULT.vsix, exe: RESULT.exe }) });
  /* A step's time alone: this run's times, else those of the records --shard-times names. */
  let recorded = {};
  try { recorded = timesPaths().length ? shards.readTimes(timesPaths()).steps : {}; } catch (_) { recorded = {}; }
  const times = { ...recorded, ...CLOCK.steps() };
  const needs = stepFilter.NEEDS;
  const own = RESTRICTED ? ['--restricted'] : STEWARD_RUN ? ['--steward'] : TITLE_ORDER ? ['--title-order'] : [];
  console.log('');
  const got = await reruns.rerunAll({ failed: RESULT.failed, limit, out: OUT, spawnOne, say: (line) => console.log(line),
    seconds: (name) => reruns.aloneSeconds(name, times, needs), elsewhere: () => ({ runner: 'chat', args: own }) });
  for (const line of reruns.lines(got, { out: OUT })) console.log(line);
  try { fs.writeFileSync(path.join(OUT, 'reruns.json'), `${JSON.stringify(got, null, 2)}\n`); } catch (e) { console.log(`  note  reruns.json was not written: ${e.message}`); }
  process.exitCode = reruns.exitCode(got);
}

async function main() {
  if (PLAN) return printPlan();
  if (SEGMENT && SHARD) throw new Error('--segment names its steps itself: it takes no --shard');
  if (SEGMENT) console.log(`  note  segment ${SEGMENT.name} of the plan: ${SEGMENT.pattern ? `steps ${SEGMENT.pattern}` : 'its own run'}${SEGMENT.args.length ? `, with ${SEGMENT.args.join(' ')}` : ''}${SEGMENT.alone ? ': the run alone of a step that failed in another run, so its failed steps do not run alone again' : ''}`);
  if (!LOCAL && process.env.CI !== 'true') throw new Error('runs only where CI=true, or with --local: it starts VS Code and installs extensions');
  if (!EXE && process.env.CI !== 'true') throw new Error('--vscode <executable> is needed: only a CI=true run downloads VS Code');
  if (EXE && !fs.existsSync(EXE)) throw new Error(`no VS Code at ${EXE}`);
  if (VSIX && !fs.existsSync(VSIX)) throw new Error(`no .vsix at ${VSIX}`);
  if (BACKEND !== 'fake' && !AWS.profile) throw new Error('--backend opencode needs the AWS profile to sign in with: pass --aws-profile <name> or set AWS_PROFILE');
  if (TITLE_ORDER && (RESTRICTED || STEWARD_RUN || BACKEND !== 'fake')) throw new Error('--title-order runs on the fake backend alone');
  if (STEWARD_RUN && (RESTRICTED || BACKEND === 'fake')) throw new Error('--steward needs --backend opencode, and not --restricted');
  /* The steps this run takes (lib/steps.js), or null for all of them. */
  const RUN = RESTRICTED ? 'restricted' : STEWARD_RUN ? 'steward' : TITLE_ORDER ? 'title-order' : '';
  const only = process.env.AGENT_TOWER_CHAT_UI_STEPS || '';
  let picked = stepFilter.chosen(only, RUN);
  let pickedBy = `AGENT_TOWER_CHAT_UI_STEPS (${only})`;
  /* With --shard, the shard's part of those steps (lib/shards.js). */
  if (SHARD) {
    const { index, count } = shards.parse(SHARD);
    const read = shards.readTimes(timesPaths());
    const split = shards.plan({ count, times: Object.keys(read.steps).length ? read.steps : null, subset: picked, run: RUN });
    console.log(`  note  shard ${index}/${count}: ${shards.describe(split, { index, read })[0]}`);
    picked = shards.pick(split, index);
    pickedBy = `shard ${index}/${count}${only ? ` of AGENT_TOWER_CHAT_UI_STEPS (${only})` : ''}`;
  }
  if (picked && !picked.size) {
    console.log(`  note  ${pickedBy} picks none of this run's steps; nothing to run`);
    /* A pattern that picks none of the core window's steps either names no step at all, and fails (lib/picks-none.js). */
    const mine = SHARD && only ? (stepFilter.chosen(only, RUN) || new Set()).size : 0;
    const empty = picksNone.emptyPick({ side: 'chat', only: RUN ? '' : only, by: `AGENT_TOWER_CHAT_UI_STEPS (${only})`, mine });
    for (const line of empty.lines) console.log(line);
    /* The summary line all the same, so that the job's annotations (test/vscode/annotate.js) read a run that ran no
       step as one that ended, not as one cut short before its first step. */
    console.log(`\nVS Code window: 0 passed, ${empty.code ? 1 : 0} failed, 0 skipped; nothing to run`);
    if (empty.code) process.exitCode = 1;
    return;
  }
  if (picked) console.log(`  note  ${pickedBy} picks ${[...picked].join(', ')}`);
  const limitMs = deadline.timeLimitMs(TIME_LIMIT, picked ? picked.size : Object.keys(stepFilter.NEEDS).length);
  if (limitMs) deadline.armTimeLimit({ ms: limitMs, onExpire: () => { timeIsUp(limitMs); } });
  const playwright = need('playwright-core');
  const exe = EXE || await need('@vscode/test-electron').downloadAndUnzipVSCode({ version: VSCODE_VERSION,
    cachePath: path.resolve(CACHE || path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'agent-tower-chat-vscode')) });
  RESULT.exe = exe;

  /* Resolved, since macOS's temporary folder is a link and Windows's can come in its short 8.3 form. */
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'agent-tower-chat-ui-')));
  LIVE.root = root;
  const shots = path.join(OUT, 'shots');
  fs.mkdirSync(shots, { recursive: true });
  const p = { exts: path.join(root, 'exts'), user: path.join(root, 'user'), folder: path.join(root, 'ws'), control: path.join(root, 'ctl'),
    home: path.join(root, 'home'), agentHome: path.join(root, 'agent-home'), codexHome: path.join(root, 'codex-home') };
  for (const d of Object.values(p)) fs.mkdirSync(d, { recursive: true });
  /* With a corpus, its copy is the home folder, Claude Code's, Codex's and Agent Tower's folders in it, and the window
     opens the first folder its conversations were started in. */
  /* The cc-compare steps run on a corpus: given none, they make one with the test corpus's generator
     (lib/cc-compare.js makeCorpus()). */
  const corpusDir = CORPUS || (ccCompare.wanted(picked) ? ccCompare.makeCorpus(root) : '');
  const corpus = corpusDir ? corpusHome.install(corpusDir, p.home) : null;
  if (corpus) {
    console.log(`  note  ${corpusHome.said(corpusDir, corpus)}`);
    Object.assign(p, { agentHome: path.join(p.home, '.agent-tower-chat'), codexHome: path.join(p.home, '.codex') });
    if (corpus.folders.length) p.folder = corpus.folders[0];
    for (const d of [p.agentHome, p.codexHome, p.folder]) fs.mkdirSync(d, { recursive: true });
  }
  fs.writeFileSync(path.join(p.folder, 'README.md'), '# Demo project\n');
  fs.writeFileSync(path.join(p.folder, 'notes.txt'), 'Some notes.\n');
  fs.mkdirSync(path.join(p.folder, 'src'), { recursive: true });
  fs.writeFileSync(path.join(p.folder, 'src', 'sum.js'), 'module.exports = (a, b) => a + b;\n');
  fs.writeFileSync(path.join(p.folder, 'codeword.txt'), 'The code word is KIWI-93.\n');
  fs.writeFileSync(path.join(p.folder, 'colours.txt'), 'Colours of the week.\nThe colour of the day is MAGENTA.\nThat is all.\n');
  const prepared = RESTRICTED ? restricted.prepareFolder(p.folder, root) : null;
  console.log(`temporary root ${root}; results in ${OUT}`);

  /* build/pack.sh writes build/<publisher>.<name>-<version>.vsix and prints its path last. */
  let vsix = VSIX ? path.resolve(VSIX) : '';
  if (VSIX) console.log(`Agent Tower from ${vsix}`);
  else {
    const pack = cp.spawnSync('bash', [path.join(ROOT, 'build', 'pack.sh')], { encoding: 'utf8' });
    if (pack.status !== 0) throw new Error(`packing failed: ${pack.stderr}`);
    vsix = pack.stdout.trim().split('\n').pop();
    console.log(`Agent Tower packed to ${vsix}`);
  }
  RESULT.vsix = vsix;

  /*
   * Both backends give the window a home of its own. The real one signs in with the AWS profile of --aws-profile, given
   * through the extension's own settings, from a config in that home whose credential_process reads the profile's
   * credentials in the real home (awsHome()); OpenCode's data, config, state and cache folders all go under <out>/xdg,
   * away from the user's own OpenCode.
   */
  const real = BACKEND !== 'fake';
  if (real) emptyGitRepo(p.folder);
  const xdg = path.join(OUT, 'xdg');
  const xdgEnv = real ? { XDG_CONFIG_HOME: path.join(xdg, 'config'), XDG_DATA_HOME: path.join(xdg, 'data'), XDG_STATE_HOME: path.join(xdg, 'state'), XDG_CACHE_HOME: path.join(xdg, 'cache') } : {};
  for (const d of Object.values(xdgEnv)) fs.mkdirSync(d, { recursive: true });
  /* Reads OpenCode's version line with this run's own folders (the fake backend reports OpenCode 2). */
  let line = 0;
  if (!real) line = 2;
  else if (real) {
    const v = cp.spawnSync(OPENCODE || 'opencode', ['--version'], { env: { ...process.env, ...xdgEnv }, encoding: 'utf8' });
    const m = /(\d+)\.(\d+)\.(\d+)/.exec(`${v.stdout || ''}`);
    line = m ? Number(m[1]) : 0;
    console.log(`OpenCode ${m ? m[0] : 'of unknown version'}`);
    if (STEWARD_RUN && line < 2) throw new Error('--steward needs OpenCode 2: the handoff is a tool of the work plan plugin');
  }
  const planLog = path.join(OUT, 'plugin.jsonl');
  /* CODEX_HOME is the run's own: a codex on PATH, and Codex's work plan plugin the window may install, then see only
     this run's folder. */
  const env = cleanEnv(p.home, {
    AGENT_TOWER_CHAT_HOME: p.agentHome, AGENT_TOWER_CHAT_TEST_CONTROL: '1', AGENT_TOWER_CHAT_TEST_UNWOKEN_GRACE_MS: '0', AGENT_TOWER_CHAT_TEST_NOTICE_BATCH_MS: '0', CODEX_HOME: p.codexHome, ...xdgEnv, ...(FONTS ? { FONTCONFIG_FILE: path.resolve(FONTS) } : {}),
    /* While this file is there the window holds each conversation's opening (lib/opening-splash.js); no step leaves it. */
    AGENT_TOWER_CHAT_TEST_HOLD_OPEN: path.join(root, 'hold-open'),
    /* The batch of the notices that an OpenCode conversation's detached command ended (chat/src/host/detached-ends.js),
       in the window and its conversation host: long enough that lib/opencode-detached-ends-host.js closes a tab while
       one waits in it, short enough for the waits of lib/opencode-detached-ends.js. */
    AGENT_TOWER_CHAT_TEST_BATCH_MS: '30000',
    ...(real ? { AGENT_TOWER_CHAT_PLAN_LOG: planLog } : {}),
    ...(real ? {} : { AGENT_TOWER_CHAT_TEST_BACKEND: path.join(ROOT, 'chat', 'test', 'vscode', 'fake-backend.js') }),
    /* What OpenCode 2 offers (modes, efforts, commands, attachments, rewinding), for the steps the fake run shares with
       the real ones; Restricted Mode's run keeps the plain fake. */
    ...(real || RESTRICTED ? {} : { AGENT_TOWER_CHAT_FAKE_DEMO: '1' }),
  });
  if (real) {
    for (const k of Object.keys(env)) if (/^AWS_/.test(k)) delete env[k];
    Object.assign(env, awsHome(p.home, AWS));
  }
  /* A corpus's home holds every folder as a user's does, each found from HOME as when none of the variables is set; the
     real backend's OpenCode keeps its own under <out>/xdg. */
  if (corpus) {
    const homes = corpusHome.envOf(p.home);
    for (const k of homes.unset) delete env[k];
    Object.assign(env, real ? Object.fromEntries(Object.entries(homes.set).filter(([k]) => !/^XDG_/.test(k))) : homes.set);
  }
  if (process.platform === 'win32') for (const k of ['APPDATA', 'LOCALAPPDATA']) fs.mkdirSync(env[k], { recursive: true });
  /* Every codex the run's windows can start goes through test/vscode/lib/codex-net-guard.js: the one Codex's extension
     ships, in each profile that has it (guardCodex(), after the installs), and the first one on PATH. The CODEX_HOME of
     a window with one of them gets a model provider on this machine, and a connection the guard refuses, or a codex it
     does not start, fails the step under way (the watch once check() is there). On Windows, where a codex.exe is not
     stood in for, such a window is checked before it starts and started with the guard's proxy in its environment
     (windowOf()). */
  const netGuard = await codexNetGuard.start({ dir: path.join(root, 'codex-net-guard') });
  const WIN = process.platform === 'win32';
  const guarded = { path: codexNetGuard.guardPath(env, netGuard), wrapped: [], skipped: [] };
  if (guarded.path) console.log(`  note  codex-net-guard: the codex on PATH (${guarded.path}) ${WIN ? 'is not stood in for on Windows' : 'runs through the guard'}`);
  /* Stands in for the codex of `exts` and gives `codexHome` the configuration on this machine. Returns { fresh, bare }:
     the programs stood in for just now, and whether a codex there runs without the program in its place (on Windows),
     whose configuration is then checked once now, and again when another such codex comes. */
  const checkedHomes = new Set();
  const guardCodex = (exts, codexHome, folder) => {
    const g = codexNetGuard.guardExtensions(exts, netGuard);
    const fresh = g.wrapped.filter((f) => !guarded.wrapped.includes(f));
    guarded.wrapped.push(...fresh);
    const newSkips = g.skipped.filter((x) => !guarded.skipped.includes(x.program));
    for (const x of newSkips) { guarded.skipped.push(x.program); console.log(`  note  codex-net-guard: ${x.why}`); }
    if (g.wrapped.length || g.skipped.length || guarded.path) codexNetGuard.writeLocalConfig(codexHome);
    const bare = g.skipped.length > 0 || (WIN && !!guarded.path);
    if (bare && (newSkips.length || !checkedHomes.has(codexHome))) {
      checkedHomes.add(codexHome);
      codexNetGuard.refuseIfFar({ codexHome, cwd: folder, env }, netGuard);
    }
    return { fresh, bare };
  };
  /* The environment and the settings of a window whose codex is not stood in for (on Windows): the guard's proxy, which
     the codex programs it starts inherit, with the extension host's own proxy support off. */
  const windowOf = (bare, envIn, settings = {}) => (bare
    ? { env: { ...envIn, ...netGuard.env() }, settings: { 'http.proxySupport': 'off', ...settings } }
    : { env: envIn, settings });
  const code = cliOf(exe);
  const neighbours = TITLE_ORDER ? [flag('--claude-code', 'anthropic.claude-code'), flag('--codex', 'openai.chatgpt')] : [];
  /* cx-compare also pictures each conversation in Codex's own page (lib/cx-compare.js), cx-jumps-compare reads that
     page (lib/cx-jumps-compare.js), cx-row-fold presses its rows (lib/cx-row-fold.js) and cx-approval-typed has an
     approval come while the user types in its box (lib/cx-approval-typed.js). */
  const comparing = compare.wanted(picked) || jumpsCompare.wanted(picked) || rowFold.wanted(picked) || approvalTyped.wanted(picked);
  /* When an extension of the first window cannot be installed, the run ends before its first step with a failed check
     and a summary line, both naming the extension (lib/official-package.js installFailure()), so that the job's
     annotations and a script reading the summary see what stopped it. */
  const notRun = (why, detail = '') => {
    if (detail) console.log(detail.split(/\r?\n/).map((l) => `        ${l}`).join('\n'));
    console.log(`  FAIL  ${why}`);
    console.log(`\nVS Code window: 0 passed, 1 failed, 0 skipped; not run: ${why}`);
    netGuard.stop();
    process.exitCode = 1;
  };
  try {
    if (comparing) neighbours.push(compare.official());
    /* The cc-compare steps picture each state in Claude Code's own panel too (lib/cc-compare.js). */
    if (ccCompare.wanted(picked)) neighbours.push(ccCompare.official());
  } catch (e) { notRun(e.message); return; }
  if (neighbours.length) console.log(`  note  installed beside Agent Tower: ${neighbours.join(', ')}`);
  for (const ext of [vsix, ...neighbours]) {
    const r = code(['--install-extension', ext, `--extensions-dir=${p.exts}`, `--user-data-dir=${p.user}`, '--force'], env);
    if (r.status !== 0) { notRun(officialPackage.installFailure(ext, r.out), r.out); return; }
  }
  console.log(code(['--list-extensions', '--show-versions', `--extensions-dir=${p.exts}`, `--user-data-dir=${p.user}`], env).out);
  const mainWindow = windowOf(guardCodex(p.exts, p.codexHome, p.folder).bare, env);
  /* The steps run with the engines in the window; lib/agent-host.js turns the conversation host on for its own. The
     settings Claude Code's panel needs (lib/cc-compare.js prepare()) are in the user's settings as the window starts,
     when Claude Code's extension starts, and are taken out again before the first step: Agent Tower reads two of them
     too (claudeCode.disableLoginPrompt, claudeCode.claudeProcessWrapper), so the steps that picture Claude Code's panel
     have them only while they run (step() below). */
  const ccPrepared = ccCompare.wanted(picked) ? ccCompare.prepare({ root, home: p.home, folder: p.folder, corpus }) : null;
  writeSettings(p.user, { ...(ccPrepared ? ccPrepared.settings : {}), 'agentTower.chat.openCodeNewConversationModel': MODEL, 'agentTower.chat.engine': 'opencode', 'agentTower.chat.runInBackground': false, ...(OPENCODE ? { 'agentTower.chat.opencode.path': OPENCODE } : {}),
    ...(real ? { 'agentTower.chat.bedrock.profile': AWS.profile, 'agentTower.chat.bedrock.region': AWS.region } : {}), ...(RESTRICTED ? restricted.TRUST_SETTINGS : {}), ...mainWindow.settings });

  const steps = [];
  let failed = 0, passed = 0, skipped = 0;
  /* The window once it opens, and the name of the step under way (set by `step` below). */
  let win = null, stepNow = RUN || 'start';
  LIVE.step = () => stepNow;
  /* A failed check saves the window as near that moment as it can: <out>/failures/<n>-<step>.png, and beside it a
     .json with the check, the time it failed (checkedAt), and each frame's address and visible text. Each frame's text
     is asked for before check() returns, so before the step goes on and changes the page, and the screenshot right
     after; readMs and shotMs are how long after the check each text and the screenshot came back. The step goes on
     meanwhile: the screenshot, taken at some point within shotMs, may already show what the step did next, and so may
     a text that came back late. */
  const KEPT_FAILURES = 20;
  const keeping = [];
  const keepFailure = (n, what, prefix = '') => {
    const at = stepNow;
    const checkedAt = Date.now();
    let reads;
    try {
      reads = win.page.frames().map((f) => ({ url: f.url(),
        text: Promise.race([f.evaluate(() => (document.body ? document.body.innerText : '')).catch((e) => `not read: ${e.message}`),
          sleep(5000).then(() => 'not read: no answer in 5 s')]).then((text) => ({ text: String(text).slice(0, 20000), readMs: Date.now() - checkedAt })) }));
    } catch (e) { return Promise.reject(e); }
    return (async () => {
      const base = path.join(OUT, 'failures', `${prefix}${String(n).padStart(2, '0')}-${at}`);
      fs.mkdirSync(path.dirname(base), { recursive: true });
      await win.page.screenshot({ path: `${base}.png`, timeout: 10000 }).catch(() => {});
      const shotMs = Date.now() - checkedAt;
      const frames = await Promise.all(reads.map(async (r) => ({ url: r.url, ...(await r.text) })));
      fs.writeFileSync(`${base}.json`, JSON.stringify({ check: what, step: at, checkedAt: new Date(checkedAt).toISOString(), shotMs, frames }, null, 2));
    })();
  };
  /* A check lib/known.js lists is skipped when it fails, with its reason, and kept as failures/skip-<n>-<step>. */
  const check = (cond, what, detail) => {
    const known = KNOWN.get(what);
    if (cond) {
      passed++;
      console.log(`  ok    ${what}`);
      if (known) console.log('  note  that check passes now: its entry in test/vscode/chat/lib/known.js can go');
      return true;
    }
    if (known) {
      skipped++;
      console.log(`  skip  ${what}: ${known}`);
      const n = skipped;
      if (win && n <= KEPT_FAILURES) keeping.push(keepFailure(n, what, 'skip-').catch((e) => console.log(`  note  skipped check ${n} was not kept: ${e.message}`)));
      return false;
    }
    failed++;
    RESULT.failed.set(stepNow, (RESULT.failed.get(stepNow) || 0) + 1);
    console.log(`  FAIL  ${what}${detail === undefined ? '' : `: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
    const n = failed;
    if (win && n <= KEPT_FAILURES) keeping.push(keepFailure(n, what).catch((e) => console.log(`  note  failure ${n} was not kept: ${e.message}`)));
    return false;
  };

  /* On Windows the whole window has the guard's proxy, so a connection may be another program's it started: the guard
     names the program when it can, and one that is not a codex (kind 'other') is a note, not a failure. */
  const netWhere = WIN && (guarded.skipped.length || guarded.path) ? ' (on Windows the window as a whole has the guard\'s proxy, and the program that made it could not be read)' : '';
  const stopNetWatch = codexNetGuard.watch(netGuard, (e) => {
    if (e.kind === 'other') { console.log(`  note  codex-net-guard: ${codexNetGuard.describe(e)}`); return; }
    check(false, `codex-net-guard: ${codexNetGuard.describe(e)}${e.kind === 'refused' || (e.program && e.program.length) ? '' : netWhere}`, e);
  });
  /* Once the windows are closed: what the guard recorded last, its record in <out>/codex-net-guard.json, and a note. */
  let netDone = false;
  const finishNetGuard = () => {
    if (netDone) return;
    netDone = true;
    stopNetWatch();
    netGuard.stop();
    const netEvents = netGuard.events();
    fs.writeFileSync(path.join(OUT, 'codex-net-guard.json'), JSON.stringify({ path: guarded.path, wrapped: guarded.wrapped, skipped: guarded.skipped, events: netEvents }, null, 2));
    console.log(`  note  codex-net-guard: ${guarded.wrapped.length} of Codex's extension's codex and ${guarded.path ? 'the' : 'no'} codex on PATH ran through the guard; `
      + `${netEvents.filter((e) => e.kind !== 'local' && e.kind !== 'window' && e.kind !== 'other').length} refused, ${netEvents.filter((e) => e.kind === 'local').length} to this machine`
      + `${netEvents.some((e) => e.kind === 'other') ? `, ${netEvents.filter((e) => e.kind === 'other').length} of other programs the window started refused and not counted` : ''}`
      + `${netEvents.some((e) => e.kind === 'window') ? `, ${netEvents.filter((e) => e.kind === 'window').length} of VS Code's own passed on` : ''} (<out>/codex-net-guard.json)`);
  };
  const compared = comparing ? await compare.prepare({ codexHome: p.codexHome, folder: p.folder }) : null;
  const w = await open({ exe, profile: p, env: mainWindow.env, playwright, log: path.join(OUT, 'vscode.log'), trust: RESTRICTED });
  win = w;
  LIVE.window = w;
  const { page, call } = w;
  /* Another window on the same home, for a step that needs two (lib/agent-host.js): extensions, user data and control
     folders of its own, named after `name`, Agent Tower installed in it as in the first, `settings` added to its user
     settings. With `ownBuild` its Agent Tower is then made a build of its own (lib/own-build.js): installed from the same
     package it would be the same build as the first window's. `vsix` installs another package in its place (lib/host-mix.js,
     a released one). Its ext() is the first window's for it; close() it when done. */
  /* A released package older than the one that moved the model of new OpenCode conversations to
     agentTower.chat.openCodeNewConversationModel names it in agentTower.chat.model, and asks for a model before a new
     OpenCode conversation's first message without it: a window that starts with such a package gets both, and the package
     under test moves the old one to the new one as it starts. */
  const OLD_MODEL = Object.freeze({ 'agentTower.chat.model': MODEL });
  const second = async (settings = {}, name = '2', { ownBuild = false, vsix: other = '' } = {}) => {
    const q = { exts: path.join(root, `exts-${name}`), user: path.join(root, `user-${name}`), folder: p.folder, control: path.join(root, `ctl-${name}`) };
    for (const dir of [q.exts, q.user, q.control]) fs.mkdirSync(dir, { recursive: true });
    const pkg = other || vsix;
    const r = code(['--install-extension', pkg, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], env);
    if (r.status !== 0) throw new Error(`installing ${pkg} for window ${name} failed: ${r.out}`);
    if (ownBuild) require('./lib/own-build').ownBuild(q.exts, `window ${name}'s own build`);
    writeSettings(q.user, { 'agentTower.chat.openCodeNewConversationModel': MODEL, ...(other ? OLD_MODEL : {}), 'agentTower.chat.engine': 'opencode', ...settings });
    const two = await open({ exe, profile: q, env, playwright, log: path.join(OUT, `vscode-${name}.log`) });
    const ext2 = (body, arg, ms) => two.call(`${CHAT} ${body}`, arg, ms);
    await until(() => ext2('return !!(api && api.test);').catch(() => false), 60000);
    return { ...two, ext: ext2 };
  };
  /* A window of its own on a home of its own, for a step kept in steps/ that needs one, as the steps written out below
     open theirs (host-wake, temp-close): extensions, user data and control folders, home, chat home and Codex home
     under the run's root, each named after `name` (lower-case letters, digits and dashes), on the first window's
     folder; Agent Tower is installed in it the first time it opens, with OpenCode on the fake backend and no demo turns
     and the conversations in the conversation host; `settings` go into its user settings then, and `extra` into its
     environment. Its conversation host keeps its files in the home's .agent-tower (`base`), whatever
     AGENT_TOWER_HOST_HOME this run was given, so that two such windows never share a host. start() opens the window and
     resolves with its handles, as open() gives them, and ext() for the chat pages' test handle; it opens one again after
     close(), on the same profile. `vsix` installs another package the first time instead of the one under test (a
     released one, lib/host-mix.js oldPackage()), and install(pkg) installs `pkg` over it while the window is closed, as an
     update does. logs() copies its VS Code logs into <out>. Fake backend only. */
  const ownWindow = (name, { settings = {}, env: extra = {}, vsix: first = '' } = {}) => {
    if (!/^[a-z0-9-]+$/.test(String(name || ''))) throw new Error(`ownWindow: name ${JSON.stringify(name)} must be lower-case letters, digits and dashes only`);
    const q = { exts: path.join(root, `exts-${name}`), user: path.join(root, `user-${name}`), folder: p.folder, control: path.join(root, `ctl-${name}`) };
    const home = path.join(root, `home-${name}`);
    const homes = cleanEnv(home, {});
    const qEnv = { ...env, AGENT_TOWER_CHAT_HOME: path.join(root, `agent-home-${name}`), CODEX_HOME: path.join(root, `codex-home-${name}`), AGENT_TOWER_CHAT_FAKE_PLAIN: '1',
      ...Object.fromEntries(['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA'].filter((k) => k in homes && k in env).map((k) => [k, homes[k]])), ...extra };
    delete qEnv.AGENT_TOWER_HOST_HOME;
    for (const k of ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'AGENT_TOWER_CHAT_HOME', 'CODEX_HOME']) if (qEnv[k]) fs.mkdirSync(qEnv[k], { recursive: true });
    let installed = false;
    const start = async () => {
      if (!installed) {
        for (const dir of [q.exts, q.user, q.control]) fs.mkdirSync(dir, { recursive: true });
        const pkg = first || vsix;
        const r = code(['--install-extension', pkg, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], qEnv);
        if (r.status !== 0) throw new Error(`installing ${pkg} for the window ${name} failed: ${r.out}`);
        writeSettings(q.user, { 'agentTower.chat.openCodeNewConversationModel': MODEL, ...(first ? OLD_MODEL : {}), 'agentTower.chat.engine': 'opencode', 'agentTower.chat.runInBackground': true, ...settings });
        installed = true;
      }
      const two = await open({ exe, profile: q, env: qEnv, playwright, log: path.join(OUT, `vscode-${name}-${Date.now()}.log`) });
      const ext2 = (body, arg, ms) => two.call(`${CHAT} ${body}`, arg, ms);
      await until(() => ext2('return !!(api && api.test);').catch(() => false), 60000);
      return { ...two, ext: ext2 };
    };
    const logs = () => { try { fs.cpSync(path.join(q.user, 'logs'), path.join(OUT, `vscode-logs-${name}`), { recursive: true }); } catch (e) { console.log(`  note  the ${name} window's logs were not copied: ${e.message}`); } };
    const install = (pkg = vsix) => {
      const r = code(['--install-extension', pkg, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], qEnv);
      if (r.status !== 0) throw new Error(`installing ${pkg} for the window ${name} failed: ${r.out}`);
      installed = true;
    };
    return { start, install, logs, home, base: path.join(home, '.agent-tower'), env: qEnv, user: q.user, folder: q.folder };
  };
  const { setting, exec, viaUi } = helpers(call);
  /* The `model` setting in Claude Code's user settings, in the window's Claude Code folder, as the run found it:
     undefined for none, null when the file cannot be read as a JSON object. A model picked in a Claude Code page is
     saved there, as Claude Code's panel saves it (src/engines/claude/index.js setModel), and the next new conversation
     starts with it; so each step starts with the model the run found, and one step's pick does not carry over to the
     next step's conversations. The engine's own writer (choices.js userSetting) writes the file, so a link stays a
     link. */
  const claudeSettingsDir = await call('const path = require("path"), os = require("os"); return process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");');
  const claudeModelNow = () => {
    try {
      const d = JSON.parse(fs.readFileSync(path.join(claudeSettingsDir, 'settings.json'), 'utf8'));
      return d && typeof d === 'object' && !Array.isArray(d) ? (typeof d.model === 'string' ? d.model : undefined) : null;
    } catch (e) { return e && e.code === 'ENOENT' ? undefined : null; }
  };
  const claudeModelFound = claudeModelNow();
  const claudeModelBack = () => {
    const now = claudeModelFound === null ? null : claudeModelNow();
    if (now === null || now === claudeModelFound) return;
    try {
      require(path.join(__dirname, '..', '..', '..', 'src', 'engines', 'claude', 'choices.js')).userSetting(claudeSettingsDir, 'model', claudeModelFound);
      console.log(`  note  Claude Code's user settings named the model ${now || 'none'}; it is put back to ${claudeModelFound || 'none'} for this step`);
    } catch (e) { console.log(`  note  Claude Code's user settings' model could not be put back: ${e.message}`); }
  };
  /* A macOS runner gives VS Code a smaller window than the 1440 by 900 the steps are written for, 1024 by 677, where the
     chat page drops its outline column, and a Mac's own screen may give it another size: there the window is zoomed out
     to the level that brings it nearest to that size, measured on the window itself, and the windows opened after it
     take the same level. A window of that size keeps its zoom. AGENT_TOWER_CHAT_UI_ZOOM=<level> sets the level on any
     system instead, 0 for none: a Linux or Windows run can look at a page zoomed out as a Mac runner's is, and a Mac
     runner's at no zoom. */
  const zoomGiven = /^-?\d+$/.test(process.env.AGENT_TOWER_CHAT_UI_ZOOM || '') ? Number(process.env.AGENT_TOWER_CHAT_UI_ZOOM) : null;
  if (zoomGiven !== null || process.platform === 'darwin') {
    const at = await page.evaluate(() => [window.innerWidth, window.innerHeight]).catch(() => null);
    ZOOM.level = zoomGiven !== null ? zoomGiven : at ? fitZoom(at[0], at[1]) : 0;
    if (ZOOM.level) {
      console.log(`  note  the window is ${at && at[0]} by ${at && at[1]}; it is zoomed to level ${ZOOM.level}${zoomGiven !== null ? ' (AGENT_TOWER_CHAT_UI_ZOOM)' : ''}`);
      await setting('window.zoomLevel', ZOOM.level);
      await until(async () => { const w = await page.evaluate(() => window.innerWidth).catch(() => 0); return at && w && w !== at[0] ? true : null; }, 15000);
    } else if (zoomGiven !== null) console.log('  note  AGENT_TOWER_CHAT_UI_ZOOM=0: the window is not zoomed');
  }
  /* Clears VS Code's notice that its Agent Host did not start. On Linux with a glibc older than 2.28 the Agent Host's
     native module cannot load, and from VS Code 1.150 the notice comes after every start and reload, over the right end
     of the chat. VS Code has no setting that keeps the Agent Host from starting. notifications.clearAll would also
     remove the notifications that some steps take shots of. */
  const AGENT_HOST_FAILED = 'The Agent Host failed to start.';
  let agentHostCleared = 0, agentHostWatching = true;
  const clearAgentHostNotice = async () => {
    const item = page.locator('.notification-list-item').filter({ hasText: AGENT_HOST_FAILED }).first();
    if (!await item.isVisible().catch(() => false)) return;
    await item.locator('.codicon-notifications-clear').first().dispatchEvent('click').catch(() => {});
    agentHostCleared++;
  };
  const agentHostWatch = (async () => {
    while (agentHostWatching) {
      try { await clearAgentHostNotice(); } catch (_) { /* the window is reloading */ }
      /* Unreferenced, so that a run that fails before closeWindow() stops this loop still exits. */
      await new Promise((resolve) => setTimeout(resolve, 500).unref());
    }
  })();
  /* Starts step `name` of lib/steps.js if this run takes it: puts back what the step before left in the window
     (lib/step-reset.js: its settings, the webviews' localStorage, what it left open, what the chat pages remember),
     unless a step of this run needs it, prints the name, which the failures that follow are kept under, starts its
     time (the step before ends, its time written), gives it the settings of its own (those of lib/cc-compare.js for the
     steps that picture Claude Code's panel), and resolves to true. */
  /* How many steps this run has started, for a step whose checks a step before it can change (lib/cc-compare.js). */
  let stepsStarted = 0;
  const step = async (name) => {
    if (picked && !picked.has(name)) return false;
    await reset.end();
    claudeModelBack();
    stepNow = name;
    stepsStarted += 1;
    CLOCK.start(name);
    saveTimes();
    console.log(`  step  ${name}`);
    await reset.begin(name, { settings: ccPrepared && ccCompare.wanted(new Set([name])) ? ccPrepared.settings : null });
    return true;
  };
  /* Runs `body`, the steps whose stand-ins of Claude Code Plus's and Codex Plus's sources register as claude-code and
     codex, with those ids free: the chat's own sources for its Claude Code and Codex conversations hold them
     (chat/src/host/engine-source.js), and give them up for these steps and take them back after. */
  const withStandIns = async (body) => {
    await ext('return api.test.engineSources.dispose();');
    try { return await body(); } finally { await ext('return api.test.engineSources.start();').catch(() => {}); }
  };
  /* Closes the window after the failures are saved, then copies VS Code's logs. A window that has not closed within
     CLOSE_MS is ended, with the processes the run started (lib/run-deadline.js closeOrStop). */
  const closeWindow = async () => {
    const closing = (async () => {
      agentHostWatching = false;
      await agentHostWatch;
      if (agentHostCleared) console.log(`  note  cleared VS Code's notice "${AGENT_HOST_FAILED}" ${agentHostCleared} time(s)`);
      await Promise.all(keeping);
      await w.close();
    })();
    await deadline.closeOrStop({ closing, window: w, root, say: (line) => console.log(line) });
    try { fs.cpSync(path.join(p.user, 'logs'), path.join(OUT, 'vscode-logs'), { recursive: true }); } catch (e) { console.log(`  note  VS Code's logs were not copied: ${e.message}`); }
  };
  /* Once the window has closed and the run's own helpers are stopped: ends what the run started that still runs, such as
     a second VS Code that a step's command line started on the run's profile outside the window's processes
     (lib/run-deadline.js stopLeft). */
  const stopLeft = () => deadline.stopLeft({ root, say: (line) => console.log(line) })
    .catch((e) => console.log(`  note  the processes left by this run were not looked for: ${(e && e.message) || e}`));
  const drawn = await page.evaluate(() => ({ size: `${window.innerWidth} by ${window.innerHeight}`, version: (/Code\/([\d.]+)/.exec(navigator.userAgent) || [])[1],
    ratio: window.devicePixelRatio }))
    .catch(() => ({ size: 'of unknown size' }));
  /* The window's pixels per CSS pixel before any step zooms it: a picture of a window zoomed in past it is taken whole
     (lib/shot-place.js windowShot). */
  const baseRatio = drawn.ratio > 0 ? drawn.ratio : 1;
  console.log(`  note  VS Code ${drawn.version || 'of unknown version'} on ${process.platform}-${process.arch}, its window ${drawn.size}`);
  RESULT.vscode = drawn.version || '';
  let previous = null;
  const logSince = stepLog({ page, call, logs: path.join(p.user, 'logs'), id: ID });
  /* A screenshot of the window and of one part of it, recorded in look.json with what was logged and shown since the
     one before. `settle` is the wait before it, for a state that lasts only a moment, and is not waited in a run
     without pictures (NO_SHOTS); `on`, the page of another window a step opened, to shoot that one. `screen`
     ({ display, xauthority }, lib/screen-shot.js screenOf()) takes the whole screen instead, for a dialog the system
     draws outside every page; then { ok: false, why } when no picture could be taken. `given`, for a picture of a tab
     whose log the step gave the page itself, adds to its expect what that means for the tab and the header
     (lib/given-view.js). */
  const shot = async (name, { features, expect, unchanged = null, part = null, frame = null, note, settle = 600, on = null, screen = null, given = false } = {}) => {
    const pg = on || page;
    if (!NO_SHOTS) await sleep(settle);
    if (!on) await clearAgentHostNotice().catch(() => {});
    /* The webview's frame put back where VS Code draws it, and the part cut out even where the element's own screenshot
       misses it (lib/shot-place.js); either one is said in the step's note. */
    const notes = note ? [note] : [];
    const scrolled = await shotPlace.overlayScroll(pg);
    if (scrolled.length) {
      const said = `the webview's frame was scrolled by ${scrolled.map((s) => `${s.top}px down, ${s.left}px right`).join(' and ')} and is put back at 0 for this picture`;
      console.log(`  note  ${name}: ${said}`);
      notes.push(said);
    }
    if (NO_SHOTS) return;
    const full = path.join(shots, `${name}-full.png`);
    if (screen) {
      const took = await require('./lib/screen-shot').screenShot(full, screen);
      if (!took.ok) { console.log(`  note  ${name}: no picture of the screen: ${took.why}`); return took; }
    } else await shotPlace.windowShot(pg, full, baseRatio);
    let image = full;
    if (part) {
      const el = await pg.$(part);
      if (el) {
        const cut = await shotPlace.cutPart(pg, el, path.join(shots, `${name}.png`), { full });
        if (cut.image) image = cut.image;
        if (cut.note) { console.log(`  note  ${name}: ${cut.note}`); notes.push(cut.note); }
      }
    }
    /* The size of `image`, from its PNG header. */
    const head = fs.readFileSync(image);
    const size = { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
    steps.push({ name, features: features || [name], expect: given ? givenExpect(expect) : expect, unchanged, image: path.basename(image), full: path.basename(full),
      previous: previous ? path.basename(previous) : null, width: size.width, height: size.height, log: await logSince(), ...(notes.length ? { note: notes.join('; ') } : {}) });
    previous = full;
    fs.writeFileSync(path.join(shots, 'look.json'), JSON.stringify(steps, null, 2));
    void frame;
  };
  /* A step that throws fails as "<step>: the step ran to its end", with a picture of the window as it was, and the run
     goes on to the steps after it while the window is still there (lib/step-guard.js); the summary comes at the end as
     ever. A step in a lib/ module is guarded as its module is; a step written out in this file hands what it throws to
     stopped() from a try round its code. Only new-conversation, which makes the conversation every other step works in,
     still ends the run when it throws (the catch below). */
  const guard = {
    gone: () => page.isClosed() || (!!w.proc && w.proc.exitCode !== null),
    onThrow: async (e) => {
      const at = stepNow;
      check(false, `${at}: the step ran to its end`, (e && e.stack) || String(e));
      try { await shot(`99-failure-${at}`, { expect: `The window as it was when the step ${at} failed.`, note: String(e && e.message) }); } catch (_) { /* no window */ }
    },
  };
  stepGuard.guardSteps(path.join(__dirname, 'lib'), guard);
  const stopped = (e) => stepGuard.caught(e, guard);
  /* Runs `body` in the extension host with the chat pages' test handle in `api` (lib/window.js CHAT). */
  const ext = (body, arg, ms) => call(`${CHAT} ${body}`, arg, ms);
  /* What each step leaves in the window, put back as the next one starts (lib/step-reset.js); the base step and the
     steps a step of this run needs keep what they leave. */
  const keepLeft = new Set(stepFilter.BASE);
  for (const [x, ns] of Object.entries(stepFilter.NEEDS)) if (!picked || picked.has(x)) for (const y of ns) keepLeft.add(y);
  const resetFiles = stepReset.settingsFiles({ user: p.user, folder: p.folder });
  const reset = stepReset.createStepReset({ page: () => page, call: () => call, ext, until, files: resetFiles, keep: keepLeft,
    say: (line) => console.log(`  note  ${line}`), storage: true, memo: true });
  const ownSource = async () => (await ext('return api.test.source ? api.test.source.id : "";')) || 'opencode';
  /* The chat tab of conversation `id` as VS Code's tab API has it: its label and whether it is in front. */
  const tabOf = (id) => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
    return t ? { label: t.label, active: t.isActive } : null;`, id);
  /* The image the tab strip draws as the icon of the tab whose label starts with `label`. */
  const iconOf = (label) => page.evaluate((t) => {
    for (const tab of document.querySelectorAll('.tabs-container .tab')) {
      const name = tab.querySelector('.label-name');
      if (!name || !name.textContent.startsWith(t)) continue;
      const icon = tab.querySelector('.monaco-icon-label-iconpath');
      return icon ? icon.style.backgroundImage : 'no icon element';
    }
    return 'no such tab';
  }, label);
  /* Opens the context menu of the tab whose label starts with `label` and returns its items; the menu stays open. */
  const tabMenu = async (label) => {
    await page.evaluate((t) => {
      for (const tab of document.querySelectorAll('.tabs-container .tab')) {
        const name = tab.querySelector('.label-name');
        tab.toggleAttribute('data-test-tab', !!name && name.textContent.startsWith(t));
      }
    }, label);
    await page.click('.tabs-container .tab[data-test-tab]', { button: 'right' });
    const first = page.locator('.monaco-menu .action-label').first();
    await first.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    return (await page.locator('.monaco-menu .action-label').allTextContents()).map((x) => x.trim()).filter(Boolean);
  };
  /* Renames the conversation of the tab whose label starts with `label` from that tab's context menu. */
  const renameFromTab = async (label, title, picture) => {
    const items = await tabMenu(label);
    if (!items.includes('Rename Conversation')) { await page.keyboard.press('Escape'); return { items, renamed: false }; }
    if (picture) await picture();
    await pickMenuItem(page, page.locator('.monaco-menu .action-label', { hasText: 'Rename Conversation' }).first(), { what: 'Rename Conversation' });
    await page.waitForSelector('.quick-input-widget input', { state: 'visible', timeout: 10000 });
    await page.fill('.quick-input-widget input', title);
    await page.keyboard.press('Enter');
    return { items, renamed: true };
  };

  const focusDiff = () => focusDiffGroup(call);
  /* The actions shown in the title bar of the editor group whose bar has Allow Once, in their order, by their labels:
     VS Code draws the first nine and puts the rest in the bar's "..." menu, which leaves them out of this list. */
  const diffBarActions = () => page.evaluate(() => {
    const bar = [...document.querySelectorAll('.editor-actions')].find((b) => b.querySelector('[aria-label="Allow Once"]'));
    return bar ? [...bar.querySelectorAll('.action-item .action-label')].filter((a) => a.getClientRects().length).map((a) => a.getAttribute('aria-label') || '') : null;
  });
  /* Whether the answers of a request's diff (Allow Once, Allow in This Project, Deny) are all in sight in its title
     bar, in that order and before Agent Tower's own buttons there. */
  const answersFirst = (labels) => {
    if (!Array.isArray(labels)) return false;
    const at = ['Allow Once', 'Allow in This Project', 'Deny'].map((l) => labels.indexOf(l));
    const ours = labels.findIndex((l) => /^Agent Tower[: ]/.test(l));
    return at.every((i) => i >= 0) && at[0] < at[1] && at[1] < at[2] && (ours < 0 || at[2] < ours);
  };

  /* ---------- steps the fake and the real runs share ---------- */

  /* The chat page's links to other conversations: [{ session, source, text, tip }]. */
  const convLinks = (f) => f.evaluate(() => [...document.querySelectorAll('#log a.conv-link')].map((a) => ({ session: a.dataset.session, source: a.dataset.source, text: a.textContent, tip: a.title })));
  const activeUri = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? "agenttowerchat-session:/" + t.input.uri.path.split("/")[1] : null;');
  const closeChat = (id) => call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.uri.path.split("/")[1] === arg);
    await vscode.window.tabGroups.close(tabs); return true;`, id).catch(() => false);
  /* Clicks the page's last link to conversation `id`; resolves to the id of the chat tab in front after the click. */
  const followLink = async (f, id) => {
    await f.evaluate((sid) => { const a = [...document.querySelectorAll('#log a.conv-link')].reverse().find((x) => x.dataset.session === sid);
      const l = document.getElementById('log');
      if (a) l.scrollTop += a.getBoundingClientRect().top - l.getBoundingClientRect().top - l.clientHeight / 2; }, id);
    await f.click(`#log a.conv-link[data-session="${id}"] >> nth=-1`);
    return until(async () => { const u = await activeUri(); return u === `agenttowerchat-session:/${id}` ? id : null; }, 20000);
  };
  /* The outline beside the log, and the messages in the log. */
  const outlineOf = (f) => f.evaluate(() => {
    const o = document.getElementById('outline'), b = document.getElementById('navBtn');
    return { shown: !o.hidden && o.getBoundingClientRect().width > 50, button: !b.hidden, pressed: b.getAttribute('aria-pressed'),
      rows: [...o.querySelectorAll('.outline-row')].map((r) => ({ kind: r.classList.contains('outline-compaction') || r.classList.contains('outline-rule') ? 'compaction'
        : r.classList.contains('outline-bookmark') ? 'bookmark' : 'user', text: r.textContent })),
      users: document.querySelectorAll('#log .msg.user').length, compactions: document.querySelectorAll('#log .compaction').length };
  });
  /* Clicks the Bookmark under the last reply with `words` in it; says the button's hover before the click, and whether it
     is pressed after. Null when no reply has the words. */
  const markReply = async (f, words) => {
    const before = await f.evaluate((w) => {
      const b = [...document.querySelectorAll('#log .reply-mark')].reverse().find((x) => x.closest('[data-id]').textContent.includes(w));
      if (!b) return null;
      const tip = b.title;
      b.click();
      return tip;
    }, words);
    if (before === null) return null;
    await sleep(300);
    const on = await f.evaluate((w) => { const b = [...document.querySelectorAll('#log .reply-mark')].reverse().find((x) => x.closest('[data-id]').textContent.includes(w));
      return !!b && b.getAttribute('aria-pressed') === 'true'; }, words);
    return { before, on };
  };
  /* Scrolls the log to its end, clicks the outline's row `n` (0 first) and says how far the message it names is from the
     top of the log, and whether it flashed. */
  const jumpWith = async (f, n) => {
    await f.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; });
    await f.click(`#outline .outline-user >> nth=${n}`);
    await sleep(300);
    return f.evaluate((i) => {
      const u = document.querySelectorAll('#log .msg.user')[i], l = document.getElementById('log');
      return u ? { offset: Math.round(u.getBoundingClientRect().top - l.getBoundingClientRect().top), flash: u.classList.contains('flash'), canScroll: l.scrollHeight > l.clientHeight + 4 } : null;
    }, n);
  };
  /* Whether the page itself is scrolled (only its log should be), and by how much it is taller than its frame. */
  /* `top`: how far the log's part of the page has moved from where it is laid out, under the header if the page has one. */
  const pageScroll = (f) => f.evaluate(() => ({ scrolled: document.scrollingElement.scrollTop, top: Math.round(document.getElementById('middle').getBoundingClientRect().top - document.getElementById('middle').offsetTop),
    over: document.scrollingElement.scrollHeight - document.scrollingElement.clientHeight }));
  /* Clears a hover label the pointer left behind (a tab's, or one from a button whose row went away) by hovering the
     activity bar's Explorer icon, then a spot of the bar with no icon, where the icon's own label goes too. The pointer
     stays there: the workbench hears nothing of a move into a chat page, so a label would stay up after one. */
  const dropHover = async () => {
    await page.hover('.activitybar .action-item [aria-label^="Explorer"]', { timeout: 3000 }).catch(() => {});
    await sleep(1200);
    const spot = await page.evaluate(() => {
      const bar = document.querySelector('.activitybar');
      if (!bar) return null;
      const b = bar.getBoundingClientRect(), x = Math.round(b.left + b.width / 2);
      for (let y = Math.round(b.bottom - 140); y > b.top; y -= 8) {
        const e = document.elementFromPoint(x, y);
        if (e && bar.contains(e) && !e.closest('.action-item')) return { x, y };
      }
      return null;
    }).catch(() => null);
    await page.mouse.move(spot ? spot.x : 24, spot ? spot.y : 600);
    await sleep(300);
  };
  /* The outline step. The rail's middle button opens the list of the user's messages, a click on a row scrolls to that
     message, and the button hides and shows the list again; the list is left closed. */
  /* `picture` takes the step's picture of the open list. */
  const outlineStep = async (f, picture) => {
    await dropHover();
    if (!(await outlineOf(f)).shown) await f.click('#navBtn').catch(() => {});
    const o = await until(async () => { const x = await outlineOf(f); return x.shown && x.rows.filter((r) => r.kind === 'user').length === x.users && x.users > 0 ? x : null; }, 15000);
    const jump = o ? await jumpWith(f, 0) : null;
    const still = await pageScroll(f);
    if (still.over > 0) console.log(`  note  the chat page is ${still.over} px taller than its frame; only its log scrolls`);
    check(!!o && !!jump && jump.flash && (!jump.canScroll || Math.abs(jump.offset) <= 40) && still.scrolled === 0 && still.top === 0,
      'the list of your messages over the log has a row for each, and a click on the first scrolls the log to it, not the page', { outline: o || await outlineOf(f), jump, page: still });
    await picture();
    await f.click('#navBtn');
    const closed = await until(async () => { const x = await outlineOf(f); return !x.shown && x.button && x.pressed === 'false' ? x : null; }, 5000);
    await f.click('#navBtn');
    const back = await until(async () => { const x = await outlineOf(f); return x.shown && x.pressed === 'true' ? x : null; }, 5000);
    check(!!closed && !!back, "the rail's list button hides the list and shows it again", { closed, back });
    /* Typing in the list's filter box keeps only the rows whose message contains the typed words. */
    const word = await f.evaluate(() => { const u = [...document.querySelectorAll('#log .msg.user .bubble')].pop(); return u ? (u.textContent.match(/[A-Za-z]{4,}/g) || [u.textContent.trim()]).pop() : ''; });
    const filtered = async (q) => { await f.fill('#outline .outline-filter', q); await sleep(300);
      return f.evaluate(() => ({ rows: [...document.querySelectorAll('#outline .outline-row')].map((r) => r.title), none: !!document.querySelector('#outline .outline-none') })); };
    const hit = await filtered(word), miss = await filtered('zzqx no such words'), all = await filtered('');
    check(!!word && hit.rows.length >= 1 && hit.rows.every((t) => t.toLowerCase().includes(word.toLowerCase())) && !miss.rows.length && miss.none && all.rows.length === o.rows.length,
      'the filter box keeps the messages with the words typed, says when none match, and shows all again when emptied', { word, hit, miss, all: all.rows.length });
    await f.click('#navBtn');
    await until(async () => !(await outlineOf(f)).shown, 5000);
    /* The rail's other buttons: to the first message, to the end, and back to the message before. */
    const where = () => f.evaluate(() => { const l = document.getElementById('log'); return { top: l.scrollTop, end: l.scrollHeight - l.scrollTop - l.clientHeight }; });
    await f.click('#railTop'); await sleep(300);
    const atTop = await where();
    await f.click('#railBottom'); await sleep(300);
    const atEnd = await where();
    await f.click('#railPrev'); await sleep(300);
    const prev = await f.evaluate(() => { const l = document.getElementById('log').getBoundingClientRect().top;
      const u = [...document.querySelectorAll('#log .msg.user')].find((m) => m.classList.contains('flash'));
      return u ? Math.round(u.getBoundingClientRect().top - l) : null; });
    check(atTop.top === 0 && atEnd.end < 4 && prev !== null && Math.abs(prev) <= 40,
      "the rail's buttons scroll to the first message, to the end, and back to the message before, which flashes", { atTop, atEnd, prev });
    return o;
  };
  /* Which subagent items the page draws, and the state of the subagent filter's pill ('pressed' while it filters). */
  const subagentView = (f) => f.evaluate(() => {
    const shown = (e) => !!e && getComputedStyle(e).display !== 'none' && !!e.getClientRects().length;
    const b = document.getElementById('subBtn');
    return { button: !b.hidden, text: b.textContent, pressed: b.classList.contains('filtered') ? 'true' : 'false',
      entries: [...document.querySelectorAll('#subMenu .menu-item')].map((r) => r.dataset.view),
      cards: [...document.querySelectorAll('#log .tool.subagent')].map(shown),
      folded: [...document.querySelectorAll('#log .tool.sub-fold')].map((t) => ({ card: shown(t), child: shown(t.querySelector('.child')) })),
      /* An allowed request has no row of its own (chat/media/chat.js), so only what the filter hides counts. */
      hidden: [...document.querySelectorAll('#log .sub-hide')].filter((e) => !e.hidden).map(shown),
      waiting: [...document.querySelectorAll('#log .permission:not(.settled), #log .question:not(.settled)')].filter((e) => e.querySelector('.from-sub:not([hidden])')).map(shown) };
  });
  /* Opens the filter's menu from its pill and picks `view` ('all', 'main' or a subagent's childId); returns the menu's
     entries as it showed them. */
  const pickSubView = async (f, view) => {
    await f.click('#subBtn');
    const entries = await until(() => f.evaluate(() => {
      const m = document.getElementById('subMenu');
      return m && !m.hidden ? [...m.querySelectorAll('.menu-item')].map((r) => ({ view: r.dataset.view, text: r.textContent, current: r.classList.contains('current') })) : null;
    }), 5000);
    await f.click(`#subMenu .menu-item[data-view="${view}"]`);
    return entries;
  };
  /* A run with an option of its own is one step, timed from here to its end. */
  if (RUN) CLOCK.start(RUN);
  if (RESTRICTED) {
    try {
      await w.hostUp();
      await until(() => ext('return !!(api && api.test);'), 60000);
      await restricted.run({ page, call, ext, check, shot, until, sleep, frameWith, control: p.control, home: p.agentHome, real, opencode: OPENCODE, prepared,
        windowPid: w.proc.pid, aws: AWS });
    } catch (e) {
      check(false, 'the window steps ran to their end', (e && e.stack) || String(e));
      try { await shot('99-failure', { expect: 'The window as it was when the run failed.', note: String(e && e.message) }); } catch (_) { /* no window */ }
    } finally {
      await closeWindow();
      finishNetGuard();
      if (real) console.log(`  note  ${stopLeftovers(xdgEnv.XDG_STATE_HOME)}`);
      await stopLeft();
    }
    console.log(`\nVS Code window: ${passed} passed, ${failed} failed, ${skipped} skipped; screenshots in ${shots}`);
    process.exitCode = failed ? 1 : 0;
    return;
  }

  if (TITLE_ORDER) {
    try {
      await w.hostUp();
      await until(() => ext('return !!(api && api.test);'), 60000);
      await titleOrder.run({ page, call, check, shot, until, sleep, folder: p.folder });
    } catch (e) {
      check(false, 'the window steps ran to their end', (e && e.stack) || String(e));
      try { await shot('99-failure', { expect: 'The window as it was when the run failed.', note: String(e && e.message) }); } catch (_) { /* no window */ }
    } finally {
      await closeWindow();
      finishNetGuard();
      await stopLeft();
    }
    console.log(`\nVS Code window: ${passed} passed, ${failed} failed, ${skipped} skipped; screenshots in ${shots}`);
    process.exitCode = failed ? 1 : 0;
    return;
  }

  if (STEWARD_RUN) {
    try {
      await w.hostUp();
      await until(() => ext('return !!(api && api.test);'), 60000);
      await withStandIns(() => stewarding.run({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder, root, plans: path.join(p.agentHome, 'plans'), planLog }));
    } catch (e) {
      check(false, 'the window steps ran to their end', (e && e.stack) || String(e));
      try { await shot('99-failure', { expect: 'The window as it was when the run failed.', note: String(e && e.message) }); } catch (_) { /* no window */ }
    } finally {
      await closeWindow();
      finishNetGuard();
      console.log(`  note  ${stopLeftovers(xdgEnv.XDG_STATE_HOME)}`);
      await stopLeft();
    }
    console.log(`\nVS Code window: ${passed} passed, ${failed} failed, ${skipped} skipped; screenshots in ${shots}`);
    process.exitCode = failed ? 1 : 0;
    return;
  }

  /* When the real model's first message was sent, to compare with the time the page shows for it after the reload. */
  let firstSentAt = 0;
  /* The words of the message the documents step sent with its PDF and text files, which the reload step looks for. */
  let documentsSent = '';
  try {
    await w.hostUp();
    await until(() => ext('return !!(api && api.test);'), 60000);
    if (ccPrepared) {
      const gone = Object.keys(ccPrepared.settings).map((key) => ({ key, remove: true }));
      const said = await stepReset.putSettings({ call, until, file: resetFiles[0].file, scope: 'user', changes: gone });
      console.log(`  note  cc-compare: ${gone.map((c) => c.key).join(', ')} taken out of the user's settings until a step that pictures Claude Code's panel runs${said ? `: ${said}` : ''}`);
    }

    /* Outside any step: steps that AGENT_TOWER_CHAT_UI_STEPS can leave out use these, and so do later steps. */
    const pluginHome = path.join(p.agentHome, 'opencode-plugin', 'agent-work-plan');
    const plansDir = path.join(p.agentHome, 'plans');
    const setTheme = async (theme, cls) => {
      await call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', theme);
      return until(() => page.evaluate((c) => document.querySelector('.monaco-workbench').classList.contains(c), cls), 20000);
    };
    /* Lists the open chat tabs as agenttowerchat-session:/<id>, and brings one of them to the front. */
    const chatUris = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat").map((t) => "agenttowerchat-session:/" + t.input.uri.path.split("/")[1]);`);
    const front = (uri) => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && "agenttowerchat-session:/" + x.input.uri.path.split("/")[1] === arg);
      await vscode.commands.executeCommand("vscode.openWith", t.input.uri, "agentTower.chat.chat", { viewColumn: t.group.viewColumn, preview: false });
      return true;`, uri);

    /* What the steps kept in steps/ are given, each run() taking the names it uses (lib/steps.js runner()). A getter
       reads a name set further down, when the step runs. */
    const stepContext = { page, call, ext, check, shot, until, sleep, frameWith, real, get line() { return line; }, p,
      OUT, chatUris, front, withStandIns, root, plansDir, closeChat, w, second, ownWindow, get vsix() { return vsix; }, code,
      env, corpus, ID, netGuard, WIN, get hostReopen() { return hostReopen; }, get routeArgs() { return routeArgs; },
      get listRows() { return listRows; }, compared, get ccT() { return ccT; }, get corpusT() { return corpusT; } };
    const stepFiles = stepFilter.runner({ step, real, picked, context: stepContext });

    if (await step('basics')) try {
      // 1. The work plan plugin is in place, and Agent Tower's session list has none of this extension's conversations yet.
      const inPlace = await until(() => ['index.js', 'hooks/plan_common.js', 'hooks/plan_agent.js', 'hooks/inject-work-plan.js'].every((f) => fs.existsSync(path.join(pluginHome, f)))
        && fs.existsSync(path.join(plansDir, 'config.json')), 20000);
      check(inPlace, "the extension's folder has the work plan plugin, its scripts and config.json");
      await sessionList.empty({ page, call, ext, check, shot, until, sleep });
    } catch (e) { await stopped(e); }

    await step('new-conversation');
    // 2. A new conversation opens a chat tab.
    const before = Date.now();
    await page.click('.pane-header [aria-label="New Conversation"], .pane-header .codicon-add').catch(async () => { await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");'); });
    const tab = await until(() => call(`const t = vscode.window.tabGroups.activeTabGroup.activeTab;
      return t && t.input instanceof vscode.TabInputCustom ? { viewType: t.input.viewType, uri: "agenttowerchat-session:/" + t.input.uri.path.split("/")[1], resource: t.input.uri.toString(), label: t.label } : null;`), 30000);
    check(tab && tab.viewType === 'agentTower.chat.chat' && /^agenttowerchat-session:\/ses_/.test(tab.uri), 'a new conversation opens a agentTower.chat.chat tab of agenttowerchat-session:/<id>', tab);
    let chat = await frameWith(page, '#input', 30000);
    check(!!chat, 'the chat page loaded in the tab');
    if (chat) {
      /* Dimmed is the button faded, or, as a Claude Code or OpenCode page dims it, its mark see-through over a faint fill;
         in Bypass permissions, or in OpenCode's Build while agentTower.chat.opencode.askPermissions is off, as the panel dims it
         there, a faint tint of the mode's colour under a solid mark, where the lit button is filled with that colour. */
      const sendLook = () => chat.evaluate(() => {
        const s = document.getElementById('send'), cs = getComputedStyle(s), mode = document.getElementById('mode');
        const alpha = (c) => {
          const slash = /\/\s*([\d.]+)(%?)\s*\)\s*$/.exec(c), comma = /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/.exec(c);
          return slash ? Number(slash[1]) / (slash[2] ? 100 : 1) : comma ? Number(comma[1]) : c === 'transparent' ? 0 : 1;
        };
        return { empty: s.classList.contains('empty'), opacity: Number(cs.opacity), ink: alpha(cs.color), fill: alpha(cs.backgroundColor), color: cs.color,
          bypass: !!mode && /^(build:bypass|bypassPermissions)$/.test(mode.value) };
      });
      const dim = (v) => v.opacity < 1 || v.ink < 1 || (v.bypass && v.fill < 1);
      /* The box is in the DOM before the page's style sheets have loaded, and the dimmed look is chat.css's. */
      await until(() => chat.evaluate(stylesIn), 30000);
      const dimmed = await sendLook();
      await chat.fill('#input', 'x');
      const lit = await until(async () => { const v = await sendLook(); return v.empty ? null : v; }, 5000);
      await chat.fill('#input', '');
      const dimAgain = await until(async () => { const v = await sendLook(); return v.empty ? v : null; }, 5000);
      check(dimmed.empty && dim(dimmed) && !!lit && lit.opacity === 1 && lit.ink === 1 && (!lit.bypass || lit.fill === 1) && !!dimAgain && dim(dimAgain),
        'the send button starts dimmed, lights up once something is typed and dims again when the box is emptied', { dimmed, lit, dimAgain });
      const welcome = await chat.evaluate(() => {
        const w = document.getElementById('welcome'), mark = w.querySelector('.wordmark-mark'), name = w.querySelector('.wordmark-name'), q = document.getElementById('queued');
        const m = mark ? mark.getBoundingClientRect() : null, n = name ? name.getBoundingClientRect() : null;
        return { shown: getComputedStyle(w).display !== 'none' && w.getBoundingClientRect().height > 0, mark: !!m && m.width > 0,
          name: name ? name.textContent : '', beside: !!m && !!n && n.left >= m.right && Math.abs((n.top + n.bottom) / 2 - (m.top + m.bottom) / 2) < 6,
          hint: ((w.querySelector('p') || {}).textContent || '').trim(), queue: q.parentElement.id, queueLast: document.getElementById('log').lastElementChild === q };
      });
      check(welcome.shown && welcome.mark && welcome.name === 'OpenCode' && welcome.beside && !!welcome.hint && welcome.queue === 'log' && welcome.queueLast,
        "the empty page shows the agent's wordmark, its mark with its name beside it, and a hint in its middle, with the queue, empty, as the log's last row", welcome);
      const hostPid = await ext('return process.pid;');
      /* The entry is <pid>-<machine>.json, the machine named for the extension host's pid domain. */
      const ownEntry = path.join(plansDir, 'windows');
      const paged = await until(() => {
        try {
          const name = fs.readdirSync(ownEntry).find((n) => n.startsWith(`${hostPid}-`) && n.endsWith('.json'));
          const e = name ? JSON.parse(fs.readFileSync(path.join(ownEntry, name), 'utf8')) : null;
          return e && typeof e.pageAt === 'number' && Date.now() - e.pageAt < 60000 ? e.pageAt : null;
        } catch (_) { return null; }
      }, 40000);
      check(!!paged, 'with a chat page open, the window entry for Agent Tower gets a pageAt less than a minute old', { ownEntry, paged });
    }
    await shot('02-new-conversation', { features: ['new conversation', 'chat editor tab', 'send button dimmed while empty'],
      expect: `An editor tab is open with the chat page: no header repeating the conversation's title, which the tab shows; in the middle of the empty page the OpenCode mark with "OpenCode" beside it in large serif letters, and under them the hint on two lines of about the same length, "What to do first? Ask about this" over "codebase or we can start writing code.", centred in a column narrower than the page, as the Claude Code panel wraps it (or, once the folder has other conversations, "Recent sessions" and up to three rows, each a title and how long ago); at the bottom a rounded message box as wide as the page less a margin of about 16 pixels on each side, its placeholder "Ask OpenCode" and no line between the text and the row of buttons under it; in that row the model's name ${real ? '(the Grok model)' : 'Fake Small'} as plain words with no fill behind them and, at the right end, a square send button with an arrow, dimmed while the box is empty.`,
      part: '#workbench\\.parts\\.editor' });

    let sessionId = tab ? tab.uri.replace(/^agenttowerchat-session:\//, '') : '';
    const NEEDS_V2 = /The work plan needs OpenCode 2/;
    const toldV2 = async () => ((await ext('return api.test.told();')) || []).filter((t) => NEEDS_V2.test(t)).length;
    if (real && line === 1) {
      const n = await until(toldV2, 20000);
      const toast = await until(() => page.evaluate(() => [...document.querySelectorAll('.notification-toast, .notifications-toasts')].some((e) => /The work plan needs OpenCode 2/.test(e.textContent))), 10000);
      check(n === 1 && !!toast, 'on OpenCode 1 the notice "The work plan needs OpenCode 2" is shown once', { told: n, toast });
      await shot('02b-needs-opencode-2', { features: ['work plan notice on OpenCode 1'],
        expect: 'A notification at the bottom right says "The work plan needs OpenCode 2, and this is OpenCode 1.19.6. Update OpenCode to keep a work plan in these conversations."' });
    }
    if (!real && await step('fake-chat')) try {
      // 3. A message gets a reply; the permission request is answered from the page.
      if (chat) {
        await chat.fill('#input', 'Hello there, please fix the failing test');
        firstSentAt = Date.now();
        await chat.press('#input', 'Enter');
        let asked = await until(() => chat.$('button[data-decision="allowOnce"]'), 30000);
        check(!!asked, 'the reply streams in and stops at a permission request with Allow once');
        const waiting = await until(() => ext('return api.test.conversations().find((c) => c.activity === "waiting");'), 10000);
        check(!!waiting, 'the conversation is waiting for the user while the request is open', waiting);
        const box = await chat.evaluate(() => {
          const p = document.querySelector('#log .permission:not(.settled)');
          const what = p && p.querySelector('.perm-what');
          return p ? { label: p.querySelector('.perm-label').textContent, tool: p.querySelector('.perm-title .tool-name').textContent,
            summary: p.querySelector('.perm-title .perm-summary').textContent, what: what.hidden ? '' : what.textContent } : null;
        });
        check(!!box && box.label === 'Make this edit to' && box.tool === 'sum.js?' && !box.summary && box.what === 'Edit sum.js',
          'the request asks Make this edit to with the file\'s name and the line below names the call, as the Claude Code panel\'s new look asks', box);
        const floating = await chat.evaluate(() => {
          const at = (e) => e.getBoundingClientRect();
          const log = document.getElementById('log'), bar = at(document.getElementById('bottom')), form = at(document.getElementById('composer'));
          const p = document.querySelector('#log .permission:not(.settled)');
          return { logBottom: Math.round(at(log).bottom), barBottom: Math.round(bar.bottom), barHeight: Math.round(bar.height),
            room: Math.round(parseFloat(getComputedStyle(log).paddingBottom)), gap: p ? Math.round(form.top - at(p).bottom) : null };
        });
        check(floating.logBottom === floating.barBottom && Math.abs(floating.room - floating.barHeight) <= 1 && floating.gap !== null && floating.gap >= 0 && floating.gap <= 60,
          'the log runs down behind the floating message box, keeps the bar\'s height free below its end, and the open request sits right above the box', floating);
        const waitIcon = await until(async () => { const t = await tabOf(sessionId); const i = t ? await iconOf(t.label) : ''; return /tab-waiting-dark-/.test(i) ? i : null; }, 10000);
        check(!!waitIcon, "while it waits, the chat tab's icon is the logo with a red dot", waitIcon || await iconOf((await tabOf(sessionId) || {}).label || ''));
        const waitRow = await chat.evaluate(() => {
          const r = [...document.querySelectorAll('#log .tool')].find((e) => e.querySelector('.tool-name').textContent === 'edit_file');
          const reply = document.querySelector('#log .msg.reply.tl');
          if (!r || !reply) return null;
          const dot = getComputedStyle(r, '::before');
          return { waiting: r.classList.contains('waiting'), state: r.querySelector('.tool-state').textContent, dot: dot.backgroundColor, animation: dot.animationName,
            replyDot: getComputedStyle(reply, '::before').backgroundColor };
        });
        check(!!waitRow && waitRow.waiting && waitRow.state === '' && waitRow.animation === 'none' && waitRow.dot !== waitRow.replyDot,
          "while the request is open, the call that asks has a still dot in the page's mark, not a reply row's grey, and no status after its summary, as the Claude Code panel's new look draws a waiting call", waitRow);
        const spacing = await chat.evaluate(() => {
          const at = (e) => e.getBoundingClientRect();
          const dot = (e) => at(e).top + (parseFloat(getComputedStyle(e, '::before').top) || 0) + 3.5;
          const think = document.querySelector('#log details.reasoning.tl');
          const user = think && think.previousElementSibling;
          const reply = think && think.nextElementSibling;
          const tool = reply && reply.nextElementSibling;
          const words = reply && reply.querySelector(':scope > .md');
          /* A reply's time line, a line of its own over its words, the reply in the middle of its turn included. */
          const timeLine = reply && reply.querySelector(':scope > .meta');
          const shown = (e) => !!e && e.getClientRects().length > 0;
          return think && reply && tool && words && reply.matches('.msg.reply.tl') && tool.matches('.tool.tl') && user && user.matches('.msg.user')
            ? { userToThink: dot(think) - at(user.querySelector('.user-box')).bottom, thinkToRemark: dot(reply) - dot(think), thinkToWords: at(words).top - at(think).bottom,
              wordsToTool: at(tool).top + 14.5 - at(words).bottom,
              toolDot: dot(tool), toolName: (() => { const n = tool.querySelector(':scope > .tool-head .tool-name'); return n ? at(n).top + at(n).height / 2 : null; })(),
              replyDot: getComputedStyle(reply, '::before').display, remark: reply.classList.contains('remark'),
              wordsLeft: Math.round(at(words).left), replyLeft: Math.round(at(reply).left),
              timeLine: shown(timeLine) ? { float: getComputedStyle(timeLine).float, fromWords: Math.round(at(timeLine).top - at(words).top),
                overWords: Math.round(at(words).top - at(timeLine).bottom), time: timeLine.querySelector('.time').textContent,
                beside: Math.round(at(words.firstElementChild).left - at(timeLine).right) } : null } : null;
        });
        /* The panel's new look puts a thinking row's dot 29.25px below your message's box. On an OpenCode page the reply's
           one line before its first call stays a reply, as OpenCode Agent Plus drew it (chat.js markLines): no dot and its
           words at the column's edge, so that the call coming after it moves none of its words; its time line is a line of
           its own over the words, as every reply's on an OpenCode page (chat.js markLines). The call's dot is level with
           its name under the line of the row's time (chat.css). */
        check(!!spacing && Math.abs(spacing.userToThink - 29.25) <= 1.5 && spacing.toolName !== null && Math.abs(spacing.toolDot - spacing.toolName) <= 1
          && spacing.replyDot === 'none' && !spacing.remark && spacing.wordsLeft === spacing.replyLeft
          && !!spacing.timeLine && spacing.timeLine.float === 'none' && spacing.timeLine.fromWords < 0 && spacing.timeLine.overWords >= 0 && drawnLately(spacing.timeLine.time),
          "a thinking row's dot is 29.25px below your message's box, as in the Claude Code panel's new look; the reply's one line before its call stays a reply, as OpenCode Agent Plus drew it: no dot and its words at the column's edge, its time on a line of its own over them; the call's dot is level with its name", spacing);
        /* In the new look the date line goes only where the day changes, so the conversation's first message has none;
           your message has its time at the start of its first line and a thinking row its time and delay. */
        const dayLine = await chat.evaluate(() => {
          const u = document.querySelector('#log .msg.user');
          const d = u && u.querySelector(':scope > .day-line');
          const t = u && u.querySelector('.meta .time');
          const think = document.querySelector('#log details.reasoning.tl summary .time');
          const words = u && u.querySelector('.bubble');
          const seen = (e) => !!e && e.getClientRects().length > 0;
          return u ? { day: !!d, dayShown: seen(d), time: t ? t.textContent : '', timeShown: seen(t), thinkTimeShown: seen(think),
            timeFirst: seen(t) && !!words && t.getBoundingClientRect().left <= words.getBoundingClientRect().left + 1 && Math.abs(t.getBoundingClientRect().top - words.getBoundingClientRect().top) < 6 } : null;
        });
        check(!!dayLine && !dayLine.day && drawnLately(dayLine.time) && dayLine.timeShown && dayLine.timeFirst && dayLine.thinkTimeShown,
          "as in the Claude Code panel's new look, no date line over the conversation's first message; your message's time in front of its first line and a thinking row's time", dayLine);
        /* No line of times over a call, as the Claude Code panel's new look draws a call's row (chat.css): the row's
           time line is there, no higher than nothing, for the line down the turn's steps. */
        const callLine = await chat.evaluate(() => {
          const r = [...document.querySelectorAll('#log .tool')].find((e) => e.querySelector('.tool-name').textContent === 'read_file');
          const m = r && r.querySelector(':scope > .meta');
          const part = (sel) => { const e = m && m.querySelector(sel); return e && e.getClientRects().length ? e.textContent : null; };
          return m ? { shown: m.getBoundingClientRect().height > 0, time: part('.time'), delay: part('.elapsed'), figures: part('.call-figures'),
            aboveHead: m.getBoundingClientRect().bottom <= r.querySelector('.tool-head').getBoundingClientRect().top + 1, turnFigures: document.querySelectorAll('#log .figures').length } : null;
        });
        check(!!callLine && !callLine.shown && callLine.turnFigures === 0,
          "a call's row has no line of times over its name, as the Claude Code panel's new look draws it, and no turn's figures yet", callLine);
        await shot('03-permission', { features: ['streamed reply', 'tool rows', 'permission request'],
          expect: 'At the top the user message "Hello there, please fix the failing test" in a box with a blue bar down its left edge, with no date line above it and its time in small grey type in front of its words. Below it a thinking row with a dot, its small grey time, how long after the message it came and the model ("· fake-small"), then "Thought for" and a number of seconds, then the reply "I\'ll look at the test first." with no dot, its words at the column\'s left edge and its time, delay and the model in small grey type on the line under them, then a read_file row (green dot, nothing at its right) and an edit_file row waiting on the request (a grey dot, not blue, and nothing after "sum.js"), the two dots joined by a thin line. Neither row has a line of times over its name. Right above the message box a raised permission box with a thin edge: "Allow edit_file?" in bold with a small down-pointing arrow at the right end of that row, then the change itself (one red line, one green line, with line numbers), and below it unframed numbered rows 1 Allow once (filled), 2 Allow in this project, 3 Deny with a small grey "Esc" at its right end, a fourth row with the number 4 and a box whose grey placeholder reads "Tell OpenCode what to do instead", and under them a small grey "View diff" with no fill.',
          part: '#workbench\\.parts\\.editor' });
        // 3a. Folding a permission request with its arrow, across a reload of the page.
        if (asked) {
          const foldView = () => chat.evaluate(() => {
            const p = document.querySelector('#log .permission:not(.settled)');
            const b = p && p.querySelector('.perm-fold');
            if (!b) return null;
            const seen = (e) => !!e && e.getClientRects().length > 0;
            const box = p.getBoundingClientRect(), title = p.querySelector('.perm-title').getBoundingClientRect(), arrow = b.getBoundingClientRect();
            return { folded: p.classList.contains('folded'), expanded: b.getAttribute('aria-expanded'), answers: [...p.querySelectorAll('button[data-decision]')].filter(seen).length,
              time: seen(p.querySelector('.meta')), height: Math.round(box.height), titleHeight: Math.round(title.height),
              fromRight: Math.round(box.right - arrow.right), offMiddle: Math.round(Math.abs((arrow.top + arrow.bottom) / 2 - (title.top + title.bottom) / 2)) };
          });
          const opened = await foldView();
          await chat.click('#log .permission:not(.settled) .perm-fold');
          const folded = await until(async () => { const v = await foldView(); return v && v.folded ? v : null; }, 5000);
          /* The page before the reload can stay on screen for a while after it, as on a macOS runner; the mark tells it
             apart from the reloaded page. */
          await chat.evaluate(() => { window.oapBeforeReload = true; });
          await call('await vscode.commands.executeCommand("workbench.action.webview.reloadWebviewAction"); return true;');
          chat = await until(async () => {
            const f = await frameWith(page, '#input', 5000);
            return f && await f.evaluate(() => !window.oapBeforeReload && !!document.querySelector('#log .permission:not(.settled)')).catch(() => false) ? f : null;
          }, 30000);
          const redrawn = chat ? await until(async () => { const v = await foldView(); return v && v.folded ? v : null; }, 10000) : null;
          /* Folded, the card keeps its edge and its 12px padding around the title row. */
          check(!!opened && !opened.folded && opened.expanded === 'true' && opened.answers === 3 && opened.fromRight <= 16 && opened.offMiddle <= 3
            && !!folded && folded.expanded === 'false' && folded.answers === 0 && !folded.time && folded.height <= folded.titleHeight + 28 && !!redrawn && redrawn.answers === 0,
          "the arrow folds the request to its title row, and it stays folded after the page reloads", { opened, folded, redrawn });
          await chat.hover('#input').catch(() => {});
          await shot('03a-permission-folded', { features: ['permission request folded'],
            expect: 'Right above the message box the raised permission box is folded to one row: "Allow edit_file?" in bold, the arrow at its right end now pointing up. No change, no numbered rows, View diff or hint under it. The rest of the conversation looks as in the picture before, but that the page was reloaded: the thinking row may now read only "Thought", with no number of seconds.',
            part: '#workbench\\.parts\\.editor' });
          if (chat) await chat.click('#log .permission:not(.settled) .perm-fold').catch(() => {});
          const unfolded = chat ? await until(async () => { const v = await foldView(); return v && !v.folded && v.answers === 3 ? v : null; }, 5000) : null;
          check(!!unfolded && unfolded.expanded === 'true', 'clicked again, the arrow opens the request with its three answers', unfolded);
          asked = chat ? await chat.$('#log .permission:not(.settled) button[data-decision="allowOnce"]') : null;
        }
        /* Answered from its diff's title bar rather than the page. */
        let fromTitle = false;
        if (asked) {
          /* Agent Tower asks for a token mode on its first start, and in a small window such as a macOS runner's that
             notification can cover the request's buttons. */
          await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
          await chat.click('#log .permission:not(.settled) button.diff');
          await focusDiff();
          const allow = await page.waitForSelector('.editor-actions [aria-label="Allow Once"]', { timeout: 15000 }).catch(() => null);
          if (allow) {
            const bar = await until(async () => { const l = await diffBarActions(); return answersFirst(l) ? l : null; }, 5000) || await diffBarActions();
            check(answersFirst(bar), "the request's diff shows Allow Once, Allow in This Project and Deny in its title bar, before Agent Tower's own buttons, none of them in its ... menu", bar);
            await shot('03b-diff-title-bar', { features: ['diff title bar answers'],
              expect: 'A diff editor "sum.js (proposed change)" is open in a group to the right of the conversation, the old line and the new one; its title bar, at the right end of its tab row, starts with a check, a double check and a cross icon (Allow Once, Allow in This Project, Deny), before Agent Tower\'s other buttons and the usual editor actions.' });
            /* VS Code redraws the title bar as context keys change, so the button is looked up at the moment it is clicked. */
            await viaUi('agentTower.chat.diffAllowOnce', () => page.locator('.editor-actions [aria-label=\"Allow Once\"]').first().click());
            /* The chat page was hidden behind the diff, so VS Code drew it again when the diff closed. */
            await until(() => call('return !vscode.window.tabGroups.all.flatMap((g) => g.tabs).some((t) => /proposed change/.test(t.label));'), 10000);
            chat = await frameWith(page, '#input', 30000);
            fromTitle = await until(() => chat.evaluate(() => /Allowed once/.test((document.querySelector('#log .permission .perm-result') || {}).textContent || '')), 15000);
          }
          const diffTab = await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).some((t) => /proposed change/.test(t.label));');
          check(!!allow && !!fromTitle && !diffTab, "Allow Once in the diff's title bar answers the request, and the diff closes", { allow: !!allow, fromTitle, diffTab });
          if (!fromTitle) await asked.click().catch(() => {});
        }
        const done = await until(() => chat.evaluate(() => document.body.dataset.status === 'idle' && /subtracted instead of adding/.test(document.getElementById('log').textContent)), 30000);
        check(done, 'after Allow once the turn finishes with its last reply');
        const stopIcon = await until(async () => { const t = await tabOf(sessionId); const i = t ? await iconOf(t.label) : ''; return /tab-stopped-dark-/.test(i) ? i : null; }, 10000);
        check(!!stopIcon, "once the turn is over, the chat tab's icon is the plain logo", stopIcon);
        /* The rows of the first reply, from the row after your message to the last row before anything else. */
        /* The steps of the first reply that follow one another (its thinking, calls, requests), which share a line in the
           Claude Code panel's new look; its words, the one line before a call included on an OpenCode page, have no dot
           and no line. */
        const replyLine = await chat.evaluate(() => {
          const u = document.querySelector('#log .msg.user');
          const rows = [];
          for (let n = u && u.nextElementSibling; n && n.classList.contains('tl'); n = n.nextElementSibling) rows.push(n);
          const first = rows.find((r) => r.dataset.steps === 'first');
          const last = first && rows.slice(rows.indexOf(first)).find((r) => r.dataset.steps === 'last');
          if (!first || !last) return null;
          const px = (v) => parseFloat(v) || 0;
          const dotMiddle = (e) => { const b = getComputedStyle(e, '::before'); return px(b.top) + px(b.height) / 2; };
          const a = getComputedStyle(first, '::after'), z = getComputedStyle(last, '::after');
          return { rows: rows.length, firstStart: px(a.top), firstDot: dotMiddle(first), lastEnd: px(z.top) + px(z.height), lastDot: dotMiddle(last),
            lastHeight: Math.round(last.getBoundingClientRect().height),
            replyLines: rows.filter((r) => r.matches('.msg.reply')).map((r) => ({ remark: r.classList.contains('remark'), line: getComputedStyle(r, '::after').display })) };
        });
        check(!!replyLine && Math.abs(replyLine.firstStart - (replyLine.firstDot + 7)) <= 1 && Math.abs(replyLine.lastEnd - (replyLine.lastDot - 7)) <= 1 && replyLine.lastHeight > replyLine.lastEnd + 10
          && replyLine.replyLines.length > 0 && replyLine.replyLines.every((d) => !d.remark && d.line === 'none'),
          "the line down the reply's steps runs from 7px under the first one's dot to 7px over the last one's, not to the bottom of the last row, as in the Claude Code panel's new look, and none of its words are on it, the one line before a call included", replyLine);
        await shot('04-reply', { features: ['reply', 'reply figures'],
          expect: 'Below your message\'s box a thinking row with a dot that reads "Thought for" and a number of seconds, kept though the page was reloaded while the request waited, the reply "I\'ll look at the test first." with no dot, its words at the column\'s left edge and its time, delay and the model in small grey type on the line under them, then the read_file and edit_file rows, each with a dot, their two dots joined by a thin line that stops at the last one. The request allowed once has no row of its own: the edit_file row has "+1 -1" and a down arrow at its right end and is open on its change in one column, its box narrower than the 1200 pixels a change is drawn side by side from: the old line in red marked with a minus sign, the new one in green marked + under it, each with its line number, and no OUT line. Last, the reply "Fixed: sum subtracted instead of adding.", its first line starting with its time and the turn\'s figures (a duration, ctx, "cost" and an amount, and the model name) in small grey type, then a one-line code block with no language name over it and only a copy button at its right, and under the reply two small icons, Copy and Bookmark, and nothing else on that line.',
          part: '#workbench\\.parts\\.editor' });

        // 4z. Rename from the chat tab's menu: the tab, the page and the list show the new title.
        const fakeLabel = (await tabOf(sessionId) || {}).label || '';
        const r = await viaUi('agentTower.chat.renameConversation', () => renameFromTab(fakeLabel, 'Renamed in the fake run', () => shot('04z-tab-menu', { features: ['rename from the tab'], expect: 'The context menu of the chat tab is open; among its entries is "Rename Conversation".' })));
        const fakeRenamed = await until(async () => {
          const t = await tabOf(sessionId);
          const rows = (await ext('return api.test.sessions();')) || [];
          const pageTitle = await chat.evaluate(() => document.title);
          return t && t.label === 'Renamed in the fake run' && pageTitle === 'Renamed in the fake run' && rows.some((x) => x.id === sessionId && x.title === 'Renamed in the fake run') ? { tab: t.label, pageTitle } : null;
        }, 15000);
        check(r.renamed && !!fakeRenamed, "Rename in the chat tab's menu renames the conversation: the tab, the page and OpenCode's record follow", { r, fakeRenamed });

        // 4y. The info box, the mute button and the ring's outline.
        await chat.click('#infoBtn');
        const infoRows = await until(() => chat.evaluate(() => { const b = document.getElementById('infoBox'); return b && !b.hidden ? [...b.querySelectorAll('.info-row')].map((r) => [r.querySelector('.info-label').textContent, r.querySelector('.info-value').textContent]) : null; }), 10000);
        const infoProcess = ((infoRows || []).find((r) => r[0] === 'Process') || [])[1] || '';
        const infoVersion = ((infoRows || []).find((r) => r[0] === 'Version') || [])[1] || '';
        const ranVersion = ((await ext('return api.test.backendInfo();')) || {}).version || {};
        check(!!infoRows && infoRows.map((r) => r[0]).join() === 'Session,Process,Version,Project,Transcripts' && infoRows[0][1] === sessionId && /^\d+$/.test(infoProcess)
          && !!infoVersion && infoVersion === ranVersion.text,
          "the info button opens a box with the session id, the agent's process, the version of the OpenCode running, the folder, and where the agent keeps the conversation", { infoRows, ranVersion });
        /* Copy all at the box's bottom right, under its last row, copies every row as "<label>: <value>", one a line, as
           OpenCode Agent Plus copies them, and says Copied for a moment. */
        const allPlace = await chat.evaluate(() => {
          const b = document.getElementById('infoBox');
          const all = b && b.querySelector('.info-all');
          const rows = b ? [...b.querySelectorAll('.info-row')] : [];
          if (!all || !all.getClientRects().length || !rows.length) return null;
          const a = all.getBoundingClientRect(), box = b.getBoundingClientRect(), last = rows[rows.length - 1].getBoundingClientRect();
          return { words: all.textContent, last: b.lastElementChild === all, below: a.top >= last.bottom - 0.5, right: Math.round(box.right - a.right), inside: a.bottom <= box.bottom + 0.5 && a.left >= box.left };
        });
        await call('await vscode.env.clipboard.writeText("NOTHING-COPIED"); return true;').catch(() => {});
        await chat.click('#infoBox .info-all').catch(() => {});
        const allSays = await chat.evaluate(() => { const a = document.querySelector('#infoBox .info-all'); return a ? a.textContent : ''; });
        const copiedAll = await until(async () => { const v = await call('return await vscode.env.clipboard.readText();').catch(() => ''); return v && v !== 'NOTHING-COPIED' ? v : null; }, 10000, 100) || '';
        const allWant = (infoRows || []).map(([l, v]) => `${l}: ${v === '-' ? '' : v}`).join('\n');
        check(!!allPlace && allPlace.words === 'Copy all' && allPlace.last && allPlace.below && allPlace.inside && allPlace.right <= 12 && copiedAll === allWant && allSays === 'Copied',
          'Copy all at the info box\'s bottom right, under its rows, copies every row as "<label>: <value>", one per line, and says Copied', { allPlace, copiedAll, allWant, allSays });
        await shot('04y-info', { features: ['session info'],
          expect: 'Above the message box, opened from its "ℹ" button, a box about 400 pixels wide with rows Session (an id starting ses_), Process (a number), Version (2.0.0-fake), Project, and Transcripts (a path), each a grey label and its value; under the last row, at the box\'s bottom right, a small framed button reading "Copy all" (or "Copied" just after the click).',
          part: '#workbench\\.parts\\.editor' });
        await chat.press('#input', 'Escape');
        const infoClosed = await chat.evaluate(() => document.getElementById('infoBox').hidden);
        await chat.click('#sound');
        const muted = await until(async () => (await ext('return api.test.sound();')) === false && await chat.evaluate(() => document.getElementById('sound').classList.contains('muted')), 5000);
        await chat.click('#sound');
        const unmuted = await until(async () => (await ext('return api.test.sound();')) === true, 5000);
        await chat.hover('#input');
        check(infoClosed && muted && unmuted, 'Esc closes the box; the footer button mutes the chimes and turns them back on, kept by the extension', { infoClosed, muted, unmuted });
        await chat.evaluate(() => window.postMessage({ type: 'update', items: [], head: { status: 'idle', title: 'Renamed in the fake run', contextPct: 90, contextUsed: 28800, contextWindow: 32000, contextText: '28.8k of 32.0k tokens', queued: [], background: [] } }, '*'));
        const low = await until(() => chat.evaluate(() => document.getElementById('ring').classList.contains('low')), 5000);
        check(low, 'with 10% of the context left the ring is outlined');
        await shot('04y2-ring-low', { features: ['context ring outline'],
          expect: 'In the row of buttons under the message box, the context ring nine-tenths full, drawn in the warning colour with a thin circle of the same colour around it; further right a music-note button before the send button.',
          part: '#workbench\\.parts\\.editor' });
        /* Hovered, the ring opens its box: what is left of the window and the count; Esc closes it. */
        await chat.hover('#ring');
        const ringBox = await until(() => chat.evaluate(() => { const b = document.getElementById('ctxBox'); return b && !b.hidden ? b.innerText : null; }), 5000);
        await shot('04y3-ring-box', { features: ['context ring box'],
          expect: 'Above the left end of the message box, its left edge at the ring, a framed box: "10% of context remaining." in grey, under it "Click to see what fills the context. You can compact from there." in grey, then a bold line ending in "28.8k / 32.0k tokens (90%)"; no button, and no rows of categories under it. The box may lie over the message box\'s text.',
          part: '#workbench\\.parts\\.editor' });
        await chat.press('#ring', 'Escape');
        const ringBoxClosed = await until(() => chat.evaluate(() => document.getElementById('ctxBox').hidden), 5000);
        check(!!ringBox && /10% of context remaining\./.test(ringBox) && /28\.8k \/ 32\.0k tokens \(90%\)/.test(ringBox) && ringBoxClosed,
          'hovered, the ring opens a box with what is left of the window and the count; Esc closes it', { ringBox, ringBoxClosed });
        await chat.hover('#input');
        /* With where OpenCode compacts the conversation on its own, as the OpenCode engine gives it (a `context` event,
           src/opencode/compaction-point.js), the box's first line says how much is left until then, as the Claude Code
           panel says it of Claude Code: 20,000 tokens in use of the 170,000 at which OpenCode 2.4.1 compacts a
           200,000-token window with no compaction buffer set. Without that point, with compaction.auto off, it says how
           much of the window is left. The head is the view model's for those events. */
        const viewModel = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
        const ringModel = { id: 'fake/fake-large', name: 'Fake Large', contextWindow: 200000 };
        const pointHead = (point) => {
          const at = Date.now();
          const events = [{ type: 'ui.model', model: ringModel, at }, { type: 'userMessage', text: 'Count.', at }, { type: 'turnStart', turnId: 'ring1', at },
            { type: 'usage', input: 20000, output: 200, contextUsed: 20000, contextWindow: 200000, at },
            ...(point ? [{ type: 'context', window: 200000, autoCompactAt: point, modelId: ringModel.id, at }] : []),
            { type: 'turnEnd', turnId: 'ring1', reason: 'endTurn', at }];
          const head = viewModel.toView(viewModel.reduceAll(events, viewModel.reduce(viewModel.initialState(), { type: 'ui.agent', engine: 'opencode' }), at)).head;
          return { ...head, status: 'idle', title: 'Renamed in the fake run', queued: [], background: [] };
        };
        const firstLineWith = async (point) => {
          await chat.evaluate((h) => window.postMessage({ type: 'update', items: [], head: h }, '*'), pointHead(point));
          await sleep(300);
          await chat.hover('#ring');
          const lines = await until(() => chat.evaluate(() => { const b = document.getElementById('ctxBox'); return b && !b.hidden ? [...b.querySelectorAll(':scope > .ctx-remaining')].map((x) => x.textContent) : null; }), 5000);
          await chat.press('#ring', 'Escape');
          await until(() => chat.evaluate(() => document.getElementById('ctxBox').hidden), 5000);
          await chat.hover('#input');
          return lines;
        };
        const untilCompact = await firstLineWith(170000), noPoint = await firstLineWith(0);
        check(!!untilCompact && untilCompact[0] === '88% of context remaining until auto-compact.' && !!noPoint && noPoint[0] === '90% of context remaining.',
          'with where OpenCode compacts the conversation, the box over the ring says how much is left until then; without it, how much of the window is left', { untilCompact, noPoint });
        /* An arc with round caps reaches past each end of its dash. When the ring is nearly full, the dash is short enough
           that the caps leave a gap; with nothing used no arc is drawn, only the track, and with a little used the arc
           is its least share (chat.js RING_LEAST), as the Claude Code panel draws its ring. Each head carries the count and the window
           with the share, as the page's head does: the ring is the count's share of the window (context-usage.js
           ringShare). */
        const ringAt = async (pct, text) => {
          await chat.evaluate((h) => window.postMessage({ type: 'update', items: [], head: { status: 'idle', title: 'Renamed in the fake run', contextPct: h.pct, contextUsed: h.pct * 320, contextWindow: 32000, contextText: h.text, queued: [], background: [] } }, '*'), { pct, text });
          await sleep(300);
          return chat.evaluate(() => {
            const f = document.querySelector('#ring .fill'), s = getComputedStyle(f);
            /* With a pathLength (the Claude Code and OpenCode pages' ring, drawn as the panel's new look draws it) the dash
               is in its units. */
            return { dash: parseFloat((f.getAttribute('stroke-dasharray') || '').split(' ')[0]), round: Number(f.getAttribute('pathLength')) || 2 * Math.PI * Number(f.getAttribute('r')),
              caps: s.strokeLinecap === 'round' ? parseFloat(s.strokeWidth) : 0, shown: s.visibility };
          });
        };
        const nearlyFull = await ringAt(98, '31.4k of 32.0k tokens'), unused = await ringAt(0, '0 of 32.0k tokens'), little = await ringAt(2, '640 of 32.0k tokens');
        await ringAt(90, '28.8k of 32.0k tokens');
        check(nearlyFull.dash > 0 && nearlyFull.dash + nearlyFull.caps <= nearlyFull.round * 0.98 + 0.01 && nearlyFull.shown === 'visible' && unused.shown === 'hidden'
          && little.shown === 'visible' && little.dash === 6,
          'at 98% the ring\'s arc, caps included, leaves a gap before where it starts; with nothing used it has no arc; at 2% the arc is its least share, 6 of 100', { nearlyFull, unused, little });

        // 4x. Fork from the chat tab's menu.
        const forkItems = await tabMenu((await tabOf(sessionId) || {}).label || '');
        let forkId = '';
        if (forkItems.includes('Fork Conversation')) {
          /* The menu takes a click on its items only a moment after it draws them: the item is clicked again while it
             is still drawn (lib/menu-pick.js). */
          await viaUi('agentTower.chat.forkConversation', () => pickMenuItem(page, page.locator('.monaco-menu .action-label', { hasText: 'Fork Conversation' }).first(), { what: 'Fork Conversation' }));
          forkId = await until(async () => {
            const u = await call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? "agenttowerchat-session:/" + t.input.uri.path.split("/")[1] : null;');
            return u && u !== `agenttowerchat-session:/${sessionId}` ? u.replace(/^agenttowerchat-session:\//, '') : null;
          }, 20000);
        } else await page.keyboard.press('Escape');
        const forkPage = forkId && await frameWith(page, '#input', 20000);
        const forkShows = forkPage && await until(() => forkPage.evaluate(() => /subtracted instead of adding/.test(document.getElementById('log').textContent)), 15000);
        check(!!forkId && !!forkShows, "Fork Conversation in the chat tab's menu opens a copy of the conversation in a new tab", { items: forkItems, forkId, forkShows });
        if (forkId) {
          await call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.uri.path.split("/")[1] === arg);
            await vscode.window.tabGroups.close(tabs); return true;`, forkId).catch(() => {});
          await sleep(800);
          chat = await frameWith(page, '#input', 20000);
        }
        // 4v. A reply naming the fork by its title and by its id links both, but not the page's own id; a click opens it.
        await chat.fill('#input', `Say: The copy is \u300CRenamed in the fake run (fork)\u300D, session ${forkId}; this one is ${sessionId}.`);
        await chat.press('#input', 'Enter');
        const linked = await until(async () => { const l = await convLinks(chat); return l.filter((x) => x.session === forkId).length >= 2 ? l : null; }, 20000);
        const own = await ownSource();
        check(!!linked && linked.every((x) => x.session === forkId && x.source === own) && linked.some((x) => /OpenCode conversation ses_/.test(x.tip)),
          "a reply naming another conversation by its title and by its id links both, not the page's own id, and a link's hover names the conversation", { linked: linked || await convLinks(chat) });
        await shot('04v-conversation-links', { features: ['links to other conversations'],
          expect: 'The last reply reads "The copy is 「Renamed in the fake run (fork)」, session ses_… ; this one is ses_…." where the fork\'s title inside the corner brackets and the first session id are links (link colour, dotted underline) and the second id, this conversation\'s own, is plain text. The outline of your messages is closed: nothing covers the top right of the log.',
          part: '#workbench\\.parts\\.editor' });
        /* With agentTower.chat.conversationLinks off the page drops the links, and draws them again once it is reset. */
        await setting('agentTower.chat.conversationLinks', false);
        const unlinked = await until(async () => ((await convLinks(chat)).length ? null : true), 15000);
        await setting('agentTower.chat.conversationLinks', undefined);
        const relinked = await until(async () => { const l = await convLinks(chat); return l.filter((x) => x.session === forkId).length >= 2 ? l : null; }, 15000);
        check(!!unlinked && !!relinked, 'with agentTower.chat.conversationLinks off the reply has no links to other conversations, and reset it has them again', { unlinked, relinked: relinked || await convLinks(chat) });
        const went = linked ? await followLink(chat, forkId) : null;
        check(!!went, 'a click on such a link opens that conversation in its own tab', { went, active: await activeUri() });
        await closeChat(forkId);
        await sleep(800);
        chat = await frameWith(page, '#input', 20000);

        // 4u. The outline of the two messages. A tab has its bookmarks in the Bookmarks panel its header opens, so with a
        // reply bookmarked the list still holds only your messages.
        const FIXED = 'subtracted instead of adding';
        const marking = await markReply(chat, FIXED);
        check(!!marking && marking.on && marking.before === 'Bookmark response',
          "a reply's Bookmark in a tab is named Bookmark response, as in the Claude Code panel, and a click on it bookmarks the reply", marking);
        let listed = null;
        await outlineStep(chat, async () => {
          listed = await outlineOf(chat);
          await shot('04u-outline', { features: ['conversation outline'], part: '#workbench\\.parts\\.editor',
            expect: 'Over the top right of the conversation a framed list with a "Filter your messages" box lists the two user messages, each with its time, and its date only for another day ("Hello there, please fix the failing test", then "Say: The copy is …"), and nothing else: no row for the reply "Fixed: sum subtracted instead of adding.", which is bookmarked; the log is scrolled to the first message, which has a thin focus-coloured outline; the middle of the five small buttons on the right edge, the one that opens and closes the list, shows a chevron pointing right, while it points left with the list closed.' });
        });
        check(!!listed && listed.rows.filter((r) => r.kind === 'user').length === listed.users && !listed.rows.some((r) => r.kind === 'bookmark'),
          'with a reply bookmarked, the list of your messages in a tab lists your messages and no bookmark', listed);
        if (marking && marking.on) await markReply(chat, FIXED);

        // 4t. The subagent filter, on subagent items posted to the page the way the extension posts them.
        const quiet = await subagentView(chat);
        const SUB = { childId: 'ses_childfake00000000000000', title: 'Look around' };
        await chat.evaluate((sub) => {
          const now = Date.now();
          window.postMessage({ type: 'update', now, items: [
            { id: 'zz1', kind: 'tool', name: 'task', summary: 'Look around the repository', input: '{"description":"Look around"}', state: 'done', result: 'Found three files.', at: now, doneAt: now,
              child: { childId: sub.childId, title: sub.title, status: 'done', entries: [{ kind: 'tool', name: 'bash', summary: 'ls', state: 'done', result: 'a' }, { kind: 'text', text: 'Listed the files.' }], dropped: 0, last: 'Listed the files.' } },
            { id: 'zz2', kind: 'tool', name: 'bash', summary: 'ls -la', input: '{"command":"ls -la"}', state: 'done', result: 'README.md', at: now, doneAt: now, subagent: sub },
            { id: 'zz3', kind: 'permission', at: now, requestId: 'perm-sub-1', request: { tool: 'bash', summary: 'ls -la', command: 'ls -la', hasDiff: false }, decision: 'allowOnce', subagent: sub },
            { id: 'zz4', kind: 'permission', at: now, requestId: 'perm-sub-2', request: { tool: 'bash', summary: 'rm -rf build', command: 'rm -rf build', hasDiff: false }, decision: null, subagent: sub },
            { id: 'zz5', kind: 'subagent', at: now, childId: 'ses_childfake11111111111111', title: 'Second helper', status: 'running', entries: [], dropped: 0, last: 'Reading notes.txt' },
          ] }, '*');
        }, SUB);
        const subShown = await until(async () => { const v = await subagentView(chat); return v.button && v.text === 'Show: All' ? v : null; }, 5000);
        /* A place in the middle of the whole log, to come back to once the subagents show again. */
        const placeBefore = await chat.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = Math.floor((l.scrollHeight - l.clientHeight) / 2); return { top: l.scrollTop, room: l.scrollHeight - l.clientHeight }; });
        /* Scrolled away from the end, the subagent's open request stays right above the message box, over the rows the
           log scrolls behind the box. */
        const stuck = await chat.evaluate(() => {
          const p = [...document.querySelectorAll('#log .permission:not(.settled)')].pop(), form = document.getElementById('composer').getBoundingClientRect();
          const l = document.getElementById('log');
          return p ? { gap: Math.round(form.top - p.getBoundingClientRect().bottom), end: Math.round(l.scrollHeight - l.scrollTop - l.clientHeight) } : null;
        });
        check(!!stuck && stuck.gap >= 0 && stuck.gap <= 60, 'scrolled away from the end, the open request stays right above the message box', stuck);
        const menuRows = await pickSubView(chat, 'main');
        const subHidden = await until(async () => { const v = await subagentView(chat); return v.pressed === 'true' ? v : null; }, 5000);
        check(!quiet.button && !!subShown && subShown.folded.every((x) => x.card && x.child) && subShown.hidden.every(Boolean)
          && !!menuRows && menuRows.map((r) => r.view).join() === `all,main,${SUB.childId},ses_childfake11111111111111` && menuRows[0].current
          && menuRows[2].text === 'Look around' && menuRows[3].text === 'Second helper'
          && !!subHidden && subHidden.text === 'Show: Main' && subHidden.folded.length === 1 && subHidden.folded.every((x) => x.card && !x.child)
          && subHidden.hidden.length === 2 && subHidden.hidden.every((x) => !x) && subHidden.waiting.length === 1 && subHidden.waiting.every(Boolean),
        "the subagent filter shows only once a subagent did something; its menu lists All, Main and each subagent; Main hides the subagents' boxes, calls and answered requests, folds the call that started each subagent, and leaves a subagent's request that still waits",
          { quiet, subShown, menuRows, subHidden });
        await chat.evaluate(() => { const t = document.querySelector('#log [data-id="zz1"]'), l = document.getElementById('log'); if (t) l.scrollTop += t.getBoundingClientRect().top - l.getBoundingClientRect().top - 8; });
        await shot('04t-subagents-hidden', { features: ['subagent filter'],
          expect: 'In the row of buttons under the message box a lit pill "Show: Main". In the log, a task row "Look around the repository" with no Subagent box under it, then, right above the message box, the open permission box for "rm -rf build" tagged "#from subagent Look around" with its numbered Allow once, Allow in this project and Deny rows; no bash row and no "Second helper" box. The conversation\'s own edit_file row stays.',
          part: '#workbench\\.parts\\.editor' });
        /* The open request of the subagent names it after the question, a space apart from the question mark: the open
           card's title runs as one line of words, with no gap of a row's between its parts (lib/card-tag-gap.js). */
        const tagGaps = await chat.evaluate(tagGap.readTagGaps);
        check(tagGaps.length === 1 && tagGaps.every((g) => g.gap === null || g.gap >= tagGap.ROOM),
          "on the open card of a subagent's request, the tag that names the subagent stands a space apart from the question before it", tagGaps);
        /* One subagent's entry: only that subagent's card, and the other one's request that still waits. */
        await pickSubView(chat, 'ses_childfake11111111111111');
        const subOne = await until(() => chat.evaluate(() => {
          const shown = (e) => !!e && getComputedStyle(e).display !== 'none' && !!e.getClientRects().length;
          const b = document.getElementById('subBtn');
          if (b.textContent !== 'Show: Second helper') return null;
          return { ids: [...document.querySelectorAll('#log [data-id]')].filter(shown).map((e) => e.dataset.id), users: [...document.querySelectorAll('#log .msg.user')].filter(shown).length };
        }), 5000);
        check(!!subOne && subOne.ids.includes('zz5') && subOne.ids.includes('zz4') && !subOne.ids.includes('zz1') && !subOne.ids.includes('zz2') && subOne.users === 0,
          "a subagent's entry shows only that subagent's card and the requests still waiting; the pill names it", subOne);
        /* Read elsewhere while they are hidden: the top of the log. */
        await chat.evaluate(() => { document.getElementById('log').scrollTop = 0; });
        await pickSubView(chat, 'all');
        const subBack = await until(async () => { const v = await subagentView(chat); return v.pressed === 'false' && v.hidden.every(Boolean) && v.folded.every((x) => x.child) ? v : null; }, 5000);
        check(!!subBack, 'under All, everything the subagents did shows again', subBack || await subagentView(chat));
        const placeAfter = await chat.evaluate(() => document.getElementById('log').scrollTop);
        check(placeBefore.room > 40 && Math.abs(placeAfter - placeBefore.top) <= 2,
          'and the log is back where it was in the whole log before the subagents were hidden, though it was scrolled to the top meanwhile', { placeBefore, placeAfter });
        /* The page's scroll to the end raises its scroll event in the next frame, before that frame's animation callbacks;
           a message dispatched before that event adds rows the log must still follow. */
        await chat.click('#railBottom');
        const raced = await chat.evaluate(() => new Promise((done) => {
          const log = document.getElementById('log');
          const now = Date.now();
          const send = (items) => window.dispatchEvent(new MessageEvent('message', { data: { type: 'update', now, items } }));
          const tool = (id) => ({ id, kind: 'tool', name: 'bash', summary: `echo ${id}`, input: `{"command":"echo ${id}"}`, state: 'done', result: id, at: now, doneAt: now });
          const frame = () => new Promise((r) => requestAnimationFrame(r));
          frame().then(frame).then(() => {
            send([tool('zz6')]);
            requestAnimationFrame(() => {
              const before = log.scrollHeight;
              send(['zz7', 'zz8', 'zz9', 'zza', 'zzb'].map(tool));
              const grew = log.scrollHeight - before;
              frame().then(frame).then(() => done({ grew, gap: Math.round(log.scrollHeight - log.scrollTop - log.clientHeight) }));
            });
          });
        }));
        check(raced.grew > 60 && raced.gap < 2,
          'a log at its end follows rows a message adds', raced);
        /* Those items were posted to the page only, one of them a request still open; reloaded, the page draws the
           conversation as the extension has it. */
        await call('await vscode.commands.executeCommand("workbench.action.webview.reloadWebviewAction"); return true;');
        chat = await until(async () => {
          const f = await gapCi.frameShowing(page, until, 'subtracted instead of adding', 5000);
          return f && await f.evaluate(() => !document.querySelector('#log [data-id^="zz"]')) ? f : null;
        }, 30000);
        check(!!chat, 'reloaded, the chat page shows the conversation again, without the items posted to it');
        /* The pointer is still on the rail's bottom button from an earlier click; the reloaded page would show that
           button's hover highlight. */
        if (chat) await chat.hover('#input').catch(() => {});
      }
    } catch (e) { await stopped(e); }

    if ((real || line >= 2) && await step('opencode')) try {
      // 3 (real model, and the fake backend from here on). A request that needs a tool: the tool call, the approval, the
      // answer.
      const figures = () => chat.evaluate(() => document.querySelectorAll('#log .figures').length);
      const status = () => chat.evaluate(() => document.body.dataset.status);
      /* Sends `text` and waits for its turn to end, answering Allow once to every permission request on the way. */
      const turn = async (text, name, tick, byKey) => {
        const before = await figures();
        await chat.fill('#input', text);
        await chat.press('#input', 'Enter');
        return waitTurn(before, name, tick, byKey);
      };
      let keyAnswer = null;
      const foldAndPressOne = async () => {
        const id = await chat.evaluate(() => { const p = document.querySelector('#log .permission:not(.settled)'); return p ? p.dataset.id : ''; });
        await chat.click(`#log [data-id="${id}"] .perm-fold`);
        const folded = await until(() => chat.evaluate((i) => { const p = document.querySelector(`#log [data-id="${i}"]`);
          return p && p.classList.contains('folded') && ![...p.querySelectorAll('button[data-decision]')].some((b) => b.getClientRects().length) ? true : null; }, id), 5000);
        await page.keyboard.press('1');
        const answered = await until(() => chat.evaluate((i) => { const p = document.querySelector(`#log [data-id="${i}"]`);
          return p && p.classList.contains('settled') ? (p.querySelector('.perm-result') || {}).textContent : null; }, id), 15000);
        keyAnswer = { id, folded: !!folded, answered };
        /* Off the fold button, so the rows that later move under that spot show no hover in the pictures. */
        await chat.hover('#input').catch(() => {});
      };
      /* Where the focus is after a request was answered, as { at, waiting }: read as soon as the message box has it or
         another request waits for an answer, else after 3 s. */
      const focusAfter = [];
      const focusOnceAnswered = async () => (await until(() => chat.evaluate(() => {
        const at = document.activeElement ? document.activeElement.id || document.activeElement.tagName : '';
        const waiting = [...document.querySelectorAll('#log .permission:not(.settled) button[data-decision]')].some((b) => !b.disabled && b.getClientRects().length > 0);
        return at === 'input' || waiting ? { at, waiting } : null;
      }), 3000, 100)) || { at: await chat.evaluate(() => (document.activeElement ? document.activeElement.id || document.activeElement.tagName : '')).catch(() => '?'), waiting: false };
      /* Waits until a turn that started after the page had `before` lines of figures is over, answering Allow once
         on the way; `tick` runs on each check. */
      const waitIcons = [];
      const waitTurn = async (before, name, tick, byKey) => {
        await until(async () => (await status()) !== 'idle' || (await figures()) > before, 60000, 200);
        let approved = 0;
        const end = Date.now() + 300000;
        while (Date.now() < end) {
          if (tick) await tick();
          /* An answered card keeps its buttons, hidden. */
          let button = null;
          for (const b of await chat.$$('button[data-decision="allowOnce"]')) if (await b.isVisible()) { button = b; break; }
          if (button) {
            if (!approved) {
              /* OpenCode may name the conversation just then, between reading the tab's label and finding it drawn. */
              const icon = await until(async () => { const t = await tabOf(sessionId); const i = t ? await iconOf(t.label) : 'no such tab'; return i === 'no such tab' ? null : i; }, 3000, 200);
              waitIcons.push(icon || 'no such tab');
              await shot(`${name}-permission`, { features: ['tool call', 'permission request'],
                expect: 'The user message, a tool row, and the permission box right above the message box (the plan bar may sit between them): "Allow <tool>?", the call it asks about on a line of its own (a command in a monospaced font; an edit\'s summary, such as "Edit notes.txt", in the page\'s font), then the numbered rows 1 Allow once (highlighted), 2 Allow in this project and 3 Deny. An edit also has a View diff link under them.',
                part: '#workbench\\.parts\\.editor' });
            }
            const byOne = byKey && !approved && !keyAnswer;
            if (byOne) await foldAndPressOne();
            else await button.click();
            approved++;
            focusAfter.push({ by: byOne ? 'key 1' : 'click', ...(await focusOnceAnswered()) });
            await sleep(800);
            continue;
          }
          if ((await status()) === 'idle' && (await figures()) > before) break;
          await sleep(500);
        }
        return approved;
      };
      const menuItems = () => chat.evaluate(() => {
        const m = document.getElementById('menu');
        return m && !m.hidden ? [...m.querySelectorAll('.menu-item .menu-name')].map((e) => e.textContent) : [];
      });
      const lastReply = () => chat.evaluate(() => { const r = [...document.querySelectorAll('#log .msg.reply')].pop(); return r ? r.textContent : ''; });
      /* The cards of what went with your last message (chat.js attachmentEl): each one's kind, name and type. */
      const lastUserChips = () => chat.evaluate(() => {
        const u = [...document.querySelectorAll('#log .msg.user')].pop();
        return u ? [...u.querySelectorAll('.att-card')].map((e) => ({ kind: ([...e.classList].find((c) => /^att-(image|file|selection|document)$/.test(c)) || '').slice(4),
          name: (e.querySelector('.att-name') || {}).textContent || '', type: (e.querySelector('.att-type') || {}).textContent || '' })) : [];
      });
      /* What OpenCode itself recorded for the session: its /api session.list, with a private server; what the fake
         backend recorded, with that one. */
      const recorded = () => {
        if (!real) return gapCi.fakeRecord(p.agentHome, sessionId);
        const r = cp.spawnSync(OPENCODE, ['api', 'session.list', '--param', 'limit=50', '--standalone'],
          { env: { ...process.env, ...xdgEnv, OPENCODE_DISABLE_AUTOUPDATE: '1' }, encoding: 'utf8', timeout: 60000 });
        try { return (JSON.parse(r.stdout).data || []).find((s) => s.id === sessionId) || null; } catch (_) { return null; }
      };
      if (chat) {
        if (!firstSentAt) firstSentAt = Date.now();
        let approved = await turn('列出工作目录下的文件', real ? '03' : '03c', null, true);
        const tools = await chat.evaluate(() => [...document.querySelectorAll('#log .tool')].map((e) => e.textContent.replace(/\s+/g, ' ').slice(0, 80)));
        check(tools.length > 0, 'the model called a tool for the request', tools);
        if (!approved) {
          console.log('  note  the first request asked for no approval (the model used a tool that needs none); asking for bash');
          approved = await turn('Now run `ls -la` with the bash tool and tell me what it shows.', '03b', null, true);
        }
        check(approved > 0, 'a permission request was shown and approved with Allow once');
        check(!!keyAnswer && keyAnswer.folded && /Allowed once/.test(keyAnswer.answered || ''), 'the 1 key still answers a request folded to its title row', keyAnswer);
        check(focusAfter.length > 0 && focusAfter.every((f) => f.at === 'input' || f.waiting),
          'as in Claude Code, the message box has the focus again once the last waiting request is answered on the page, by a click or the 1 key', focusAfter);
        const answer = await chat.evaluate(() => document.getElementById('log').textContent);
        check(/README\.md|notes\.txt|sum\.js/.test(answer), 'the answer names files of the working folder');
        const idleIcon = await until(async () => { const t = await tabOf(sessionId); const i = t ? await iconOf(t.label) : ''; return /tab-stopped-dark-/.test(i) ? i : null; }, 10000);
        check(waitIcons.some((i) => /tab-waiting-dark-/.test(i)) && !!idleIcon, "the chat tab's icon has a red dot while the request waits, and is the plain logo once the turn is over", { waitIcons, idleIcon });
        await shot('04-answer', { features: ['answer', 'reply figures'],
          expect: `The tool row is done (a green dot) and open: a box on a slightly lighter fill, without a frame, with "$ ls" and the files it printed under it; no row of its own for the request allowed once; the model answer lists the files of the folder (README.md, notes.txt, src), and its row's time is followed by the figures: a duration, the ctx percentage, a cost if there is one, and the model name ${real ? 'grok' : 'fake-small'}.`,
          part: '#workbench\\.parts\\.editor' });
        const pin = await chat.evaluate(() => {
          const l = document.getElementById('log');
          const p = document.getElementById('pinned');
          const [u, v] = l.querySelectorAll('.msg.user .user-box');
          const b = u && u.querySelector('.bubble');
          const top = l.getBoundingClientRect().top;
          return { hidden: p.hidden, text: (p.querySelector('.pinned-text') || p).textContent.slice(0, 40), first: b ? b.textContent.slice(0, 40) : '',
            firstBottom: u ? u.getBoundingClientRect().bottom - top : null, nextTop: v ? v.getBoundingClientRect().top - top : null };
        });
        /* With the next message within 120 pixels of the top the pin makes way for it. */
        if (pin.firstBottom !== null && pin.firstBottom < 1 && pin.first && (pin.nextTop === null || pin.nextTop > 120)) {
          check(!pin.hidden && pin.text === pin.first, 'with the first message scrolled out above, even by a fraction of a pixel, it is pinned at the top of the log', pin);
        }

        if (line === 1 && await step('opencode1')) try {
          // 3z. On OpenCode 1 the / and @ lists, question forms and compaction line show only what it offers, and nothing
          // reports an error.
          await chat.fill('#input', '/');
          await sleep(1500);
          const slash = await menuItems();
          console.log(`  note  OpenCode 1 lists ${slash.length} slash commands: ${JSON.stringify(slash.slice(0, 8))}`);
          await chat.press('#input', 'Escape');
          await chat.fill('#input', '@');
          const at = await until(async () => { const l = await menuItems(); return l.length ? l : null; }, 10000);
          await chat.press('#input', 'Escape');
          await chat.fill('#input', '');
          const page1 = await chat.evaluate(() => ({ placeholder: document.getElementById('input').placeholder, errors: [...document.querySelectorAll('#log .notice.level-error')].map((e) => e.textContent),
            questions: document.querySelectorAll('#log .question').length, compactions: document.querySelectorAll('#log .compaction').length }));
          const told1 = ((await ext('return api.test.told();')) || []).filter((t) => /error|fail/i.test(t));
          check(!!at && at.includes('notes.txt') && !page1.errors.length && !told1.length && !page1.questions && !page1.compactions,
            'on OpenCode 1 the @ list works, the / list, question form and compaction line show only what it offers, and nothing reports an error', { at, page: page1, told: told1, slash });
          await shot('04z-v1-controls', { features: ['/ and @ lists, question form and compaction line on OpenCode 1'],
            expect: 'The chat page with the message box empty; its placeholder may add hints such as "@ to add a file"; no error notice, no question form, no compaction line.',
            part: '#workbench\\.parts\\.editor' });
          const v1Items = await tabMenu((await tabOf(sessionId) || {}).label || '');
          await page.keyboard.press('Escape');
          const v1Bar = await chat.evaluate(() => { const b = document.querySelector('[data-agent-tower-plan-bar]'); return !!b && b.style.display !== 'none'; });
          check(v1Items.length > 0 && !v1Items.includes('Rename Conversation') && !v1Bar, "on OpenCode 1 the chat tab's menu has no Rename, and the page has no plan bar", { items: v1Items, bar: v1Bar });
          const v1Rewind = await chat.evaluate(() => [...document.querySelectorAll('#log .msg.user button.rewind')].some((b) => !b.hidden));
          await chat.click('#infoBtn');
          const v1Info = await until(() => chat.evaluate(() => { const b = document.getElementById('infoBox'); return b && !b.hidden && b.querySelector('.info-row') ? b.textContent : null; }), 15000);
          await chat.press('#input', 'Escape');
          const v1Backend = await ext('return api.test.backendInfo();');
          const v1Version = v1Backend && v1Backend.version ? v1Backend.version.text || `${v1Backend.version.major}.${v1Backend.version.minor}.${v1Backend.version.patch}` : '';
          check(v1Items.includes('Fork Conversation') && !v1Rewind && v1Version === '1.19.6' && !!v1Backend && (v1Info || '').includes(`Process${v1Backend.pid}Version1.19.6`),
            'on OpenCode 1 the tab offers Fork (its ACP has session/fork), the page offers no rewind, and the info box names the acp process and its version, OpenCode 1.19.6',
            { items: v1Items, rewind: v1Rewind, info: v1Info, version: v1Version });
          await shot('04z2-v1-info', { features: ['session info on OpenCode 1'],
            expect: 'The chat page of OpenCode 1.19.6 with no "Rewind to here" on the user messages; the info box may still be closing.',
            part: '#workbench\\.parts\\.editor' });
          // 3z3. On OpenCode 1 the outline and the Subagents button behave as on OpenCode 2.
          await outlineStep(chat, () => shot('04z3-v1-outline', { features: ['conversation outline'], part: '#workbench\\.parts\\.editor',
            expect: 'The chat page of OpenCode 1.19.6 with the framed list of its user messages open over the top right, each with its time, and its date only for another day; the middle button of the rail on the right edge is pressed; no subagent filter pill ("Show: All") under the message box.' }));
          const v1Subs = await subagentView(chat);
          check(!v1Subs.button, 'with no subagent in the conversation there is no subagent filter', v1Subs);
        } catch (e) { await stopped(e); }

        if (line >= 2) {
          if (await step('modes')) try {
            // 3e. Mode and effort, as OpenCode offers them: picked in the page, they take effect from the next turn. What
            // OpenCode itself recorded for the session says so (its /api session.list, with a private server).
            // The mode is picked in its pill; the effort under the models in the model popup, and the model pill names it.
            const pickers = () => chat.evaluate(() => {
              const s = document.getElementById('mode');
              const steps = [...document.querySelectorAll('#modelMenu .model-effort-box .effort-step')];
              const now = steps.find((b) => b.classList.contains('current'));
              const pill = document.querySelector('#model .model-effort');
              return [{ id: 'mode', hidden: !s || s.hidden, value: s ? s.value : '', values: s ? [...s.options].map((o) => o.value) : [] },
                { id: 'effort', hidden: !pill, value: now ? now.dataset.effort : '', values: steps.map((b) => b.dataset.effort), named: pill ? pill.textContent : '' }];
            });
            const modelsOpen = (open) => chat.evaluate(() => !document.getElementById('modelMenu').hidden)
              .then((shown) => (shown !== open ? chat.click('#model') : null));
            await modelsOpen(true);
            const shownPickers = await until(async () => { const o = await pickers(); return o.every((x) => !x.hidden && x.values.length > 1) ? o : null; }, 20000);
            await modelsOpen(false);
            check(!!shownPickers && shownPickers[0].values.includes('plan') && shownPickers[1].values.includes('low') && /^ default$/i.test(shownPickers[1].named),
              'the mode picker shows beside the model, and the model popup offers the efforts, the pill naming the one in use', shownPickers || await pickers());
            await chat.selectOption('#mode', 'plan');
            const planShown = await until(async () => (await pickers())[0].value === 'plan', 10000);
            await shot('04d-mode-plan', { features: ['mode picker', 'effort picker'],
              expect: 'In the row of buttons under the message box: the model pill with its effort after it in grey, and near the right end the mode, now Plan; the rest of the page is unchanged.',
              part: '#workbench\\.parts\\.editor' });
            await turn('Use the write tool to create a file named plan-test.txt containing the word hi. Then tell me in one line whether you could.', '04d');
            const planFile = path.join(p.folder, 'plan-test.txt');
            const inPlan = recorded();
            check(planShown && !fs.existsSync(planFile) && !!inPlan && inPlan.agent === 'plan', 'with Plan picked, the next turn runs as the plan agent and writes no file',
              { planShown, file: fs.existsSync(planFile), agent: inPlan && inPlan.agent });
            /* Build is Ask before edits ('build'), or Build itself ('build:bypass') while
               agentTower.chat.opencode.askPermissions is off, as it is by default. */
            const build = ((await pickers())[0].values || []).find((v) => v === 'build' || v === 'build:bypass') || 'build';
            await chat.selectOption('#mode', build);
            await until(async () => (await pickers())[0].value === build, 10000);
            await modelsOpen(true);
            /* Low pressed where a user presses it, on the slider at Low's mark. At OpenCode's Default no level is in use
               and the knob sits on the first, Low (chat/media/effort-slider.js), so the press lands on the knob, which
               takes the level under it, as the Claude Code panel's slider does. `pressed` is what is drawn there. */
            const lowAt = await chat.evaluate(() => {
              const s = document.querySelector('#modelMenu .model-effort-steps');
              const m = s && s.querySelector('.effort-step[data-effort="low"]');
              if (!s || !m) return null;
              const box = s.getBoundingClientRect(), mark = m.getBoundingClientRect();
              const x = mark.left + mark.width / 2, y = mark.top + mark.height / 2;
              const top = document.elementFromPoint(x, y);
              return { position: { x: x - box.left, y: y - box.top }, pressed: top ? String(top.className) : '' };
            });
            await chat.click('#modelMenu .model-effort-steps', lowAt ? { position: lowAt.position } : {});
            const lowShown = await until(async () => { const e = (await pickers())[1]; return e.value === 'low' && /^ low$/i.test(e.named) ? e : null; }, 10000);
            await modelsOpen(false);
            await turn('Reply with only the word four.', '04e');
            const fig = await chat.evaluate(() => { const f = [...document.querySelectorAll('#log .figures')].pop(); return f ? f.textContent : ''; });
            const inLow = recorded();
            check(lowShown && / low$/.test(fig) && !!inLow && inLow.agent === 'build' && !!inLow.model && inLow.model.variant === 'low',
              'with Build and effort Low picked, the next turn runs with both, and its figures name the effort',
              { pressed: lowAt && lowAt.pressed, fig, agent: inLow && inLow.agent, model: inLow && inLow.model });
            await shot('04e-effort-low', { features: ['effort in reply figures'],
              expect: 'The Plan turn says the file could not be written; then "Reply with only the word four." and the reply "four", whose figures end with the model name and "low"; under the message box the effort shows Low and the mode ' + (build === 'build:bypass' ? 'Bypass permissions.' : 'Ask before edits.'),
              part: '#workbench\\.parts\\.editor' });
          } catch (e) { await stopped(e); }

          if (await step('subagent')) try {
            // 3f. A subagent: its session stays out of the list, and the turn OpenCode starts when it finishes shows here.
            const notices = () => chat.evaluate(() => [...document.querySelectorAll('#log .notice')].map((e) => e.textContent));
            const activities = new Set();
            let clicked = 0, wentOn = false, runningShot = false, subCard = null;
            /* The subagent's request may come before the parent's turn is over, and its whole run with it, so this looks
               while that turn is awaited too. */
            const watch = async () => {
              const c = ((await ext('return api.test.conversations();')) || []).find((x) => x.sessionId === sessionId);
              /* Recorded only after the parent's own turn is over: the turn that matters is the one OpenCode starts after it. */
              if (c && (await figures()) > beforeSub) activities.add(c.activity);
              /* The agent map's card, and the Stop agent in the details a click on it shows, read without opening the
                 dialog, which would cover the permission buttons. */
              if (!subCard) {
                subCard = await chat.evaluate(() => {
                  const card = document.querySelector('#background .map-agents .map-card[data-detail]');
                  if (!card) return null;
                  const text = card.textContent.replace(/\u00a0/g, ' ');
                  /* How long it has run is at the card's right, as on the Claude Code panel's row. */
                  const ran = ((card.querySelector('.map-nums') || {}).textContent || '').replace(/\u00a0/g, ' ');
                  const onCard = !!document.querySelector('#background .map-agents .map-stop');
                  card.click();
                  const stop = document.querySelector('#background .map-sub .map-stop');
                  const got = stop ? { text, ran, onCard, label: stop.textContent, off: stop.getAttribute('aria-disabled') === 'true', why: stop.title,
                    pill: document.querySelector('#background > summary').textContent } : null;
                  const back = document.querySelector('#background .map-back');
                  if (back) back.click();
                  return got;
                });
              }
              if (!runningShot && await chat.$('#log .tool .child.state-running')) {
                runningShot = true;
                /* Once it has done something, so the box has a last line to show. */
                await until(() => chat.evaluate(() => { const l = document.querySelector('#log .tool .child.state-running .child-last'); return !!l && !!l.textContent; }), 5000);
                await shot('04f0-subagent-running', { features: ['subagent progress'],
                  expect: 'Under the subagent\'s task row a framed box: an IN row with the prompt it gave the subagent on one line (about running sleep 8), and an OUT row with the call\'s result (it started the subagent in the background). Below the box, not framed, "Subagent:" with the subagent\'s title, "Running…", and the last thing it did (such as a shell sleep command), maybe with "Its steps (n)"; a permission box for its shell command may be there too, tagged "#from subagent".',
                  part: '#workbench\\.parts\\.editor' });
              }
            };
            const beforeSub = await figures();
            await turn('Use the subagent tool to start one subagent whose task is: use the shell tool to run the command sleep 8, then reply finished. After launching it, end your response at once without waiting.', '04f', watch);
            const end = Date.now() + 150000;
            while (Date.now() < end) {
              await watch();
              for (const b of await chat.$$('button[data-decision="allowOnce"]')) if (await b.isVisible()) { await b.click(); clicked++; await sleep(500); }
              if ((await notices()).some((t) => /started this turn on its own/.test(t)) && (await status()) === 'idle') { wentOn = true; break; }
              await sleep(500);
            }
            check(wentOn && activities.has('working'), 'for the background subagent OpenCode went on without a message: the page says so, the conversation worked and went back to idle',
              { clicked, activities: [...activities], notices: await notices() });
            /* A turn that starts when background work ends counts as the user's, so Agent Tower announces its reply. */
            const told = await ext('return (await api.test.source.listConversations()).find((c) => c.sessionId === arg) || null;', sessionId);
            check(!!told && told.lastTurnByUser !== false, 'the source does not list this conversation with lastTurnByUser false', told);
            check(!!subCard && /\bsubagent\b/.test(subCard.pill) && /^\d+s\b/.test(subCard.ran) && !/started /.test(subCard.text) && !subCard.onCard && subCard.label === 'Stop agent' && subCard.off
              && /cannot stop one subagent on its own/.test(subCard.why),
              'while it ran, the agent map\'s card for the subagent showed how long it had run, as the Claude Code panel\'s does, and no Stop, and the Stop agent in its details was greyed out with the reason', subCard);
            let kinds = {};
            if (!real) kinds = gapCi.fakeParents(p.agentHome);
            else try { kinds = JSON.parse(fs.readFileSync(path.join(p.agentHome, 'opencode-sessions.json'), 'utf8')).parents || {}; } catch (_) { /* none */ }
            const children = Object.keys(kinds).filter((k) => kinds[k] === sessionId);
            const rowsNow = ((await ext('return api.test.sessions();')) || []).map((r) => r.id);
            check(children.length > 0 && rowsNow.includes(sessionId) && !children.some((k) => rowsNow.includes(k)), "the subagent's session is known as a child and left out of the conversations a page can link to",
              { children, rows: rowsNow });
            if (real) {
              const given = (await ext('return api.test.source.listSessions({ folders: [arg] });', p.folder)) || { sessions: [] };
              const kids = given.sessions.filter((x) => children.includes(x.sessionId));
              check(kids.length > 0 && kids.every((x) => x.kind === 'subagent' && x.parentId === sessionId),
                "Agent Tower's session list gets the subagent's session as a child of the conversation, hidden while background conversations are hidden", kids);
            }
            /* Its steps are drawn when the list is opened (a toggle event), so this looks again until they are there. */
            const card = await until(() => chat.evaluate(() => {
              const c = [...document.querySelectorAll('#log .tool .child')].pop();
              if (!c || !c.classList.contains('ended')) return null;
              const steps = c.querySelector('.child-steps');
              if (steps && !steps.open) { steps.open = true; return null; }
              const tools = [...c.querySelectorAll('.child-list .tool-name')].map((e) => e.textContent);
              const end = c.querySelector('.child-end'), body = document.querySelector('#log .msg.reply .md');
              const time = c.querySelector('.child-time');
              return tools.length ? { state: c.querySelector('.child-end-state').textContent, time: time && !time.hidden ? time.textContent : '',
                head: !!c.querySelector('.child-head'), stepsInLine: !!steps && steps.parentElement === end, steps: steps.querySelector('summary').textContent,
                hover: end.title, endSize: parseFloat(getComputedStyle(end).fontSize), textSize: body ? parseFloat(getComputedStyle(body).fontSize) : 0,
                endColor: getComputedStyle(end).color, textColor: body ? getComputedStyle(body).color : '',
                listBelow: c.querySelector('.child-list').getBoundingClientRect().top >= end.getBoundingClientRect().bottom - 1,
                lastShown: c.querySelector('.child-last').getClientRects().length > 0, tools } : null;
            }), 20000);
            const fromSub = await chat.evaluate(() => [...document.querySelectorAll('#log .permission .from-sub')].filter((e) => !e.hidden).map((e) => e.textContent));
            check(runningShot && !!card && card.tools.length > 0 && fromSub.length > 0,
              "the subagent's box showed it running and then done with its steps, and its request said it came from the subagent", { runningShot, card, fromSub });
            check(!!card && card.state === 'Finished' && /\d\d:\d\d:\d\d→\d\d:\d\d:\d\d/.test(card.time) && !card.head && card.stepsInLine && /^Its steps \(\d+\)$/.test(card.steps)
              && /^Subagent: ./.test(card.hover) && card.endSize < card.textSize && card.endColor !== card.textColor && card.listBelow && !card.lastShown,
            'ended, the subagent is a line of its start and end times and a smaller, lighter "Finished" line with Its steps after it, its steps listed right below (its last step not shown again); its title is on that line\'s hover', card);
            const promptBox = () => chat.evaluate(() => {
              const t = [...document.querySelectorAll('#log .tool.has-prompt')].pop();
              const pre = t && t.querySelector('.tool-body > .tool-in pre');
              const out = t && t.querySelector('.tool-body > .tool-out');
              return pre ? { prompt: pre.textContent, wrap: getComputedStyle(pre).whiteSpace, open: t.classList.contains('open'),
                shown: t.querySelector('.tool-body').getClientRects().length > 0, result: out.hidden ? '' : out.textContent } : null;
            });
            const folded = await promptBox();
            await chat.evaluate(() => { const t = [...document.querySelectorAll('#log .tool.has-prompt')].pop(); if (t) t.querySelector('.tool-body > .tool-in').click(); });
            const unfolded = await until(async () => { const v = await promptBox(); return v && v.open ? v : null; }, 5000);
            await chat.evaluate(() => { const t = [...document.querySelectorAll('#log .tool.has-prompt')].pop(); if (t) t.querySelector('.tool-head').click(); });
            const refolded = await until(async () => { const v = await promptBox(); return v && !v.open ? v : null; }, 5000);
            check(!!folded && !!folded.prompt && folded.wrap === 'nowrap' && !folded.open && folded.shown && !!folded.result
              && (real || (/sleep 8/.test(folded.prompt) && /Started the subagent/.test(folded.result))) && !!unfolded && unfolded.wrap === 'pre-wrap' && !!refolded && refolded.wrap === 'nowrap',
            "the subagent's call shows its prompt, folded to one line until clicked, and its result", { folded, unfolded, refolded });
            /* Opening the steps lengthens the log above its end and pushes the end below the view, so this takes two pictures. */
            await chat.evaluate(() => {
              const c = [...document.querySelectorAll('#log .tool .child')].pop();
              const log = document.getElementById('log');
              if (c) log.scrollTop += c.closest('.tool').getBoundingClientRect().top - log.getBoundingClientRect().top - 8;
            });
            await shot('04f-subagent', { features: ['subagent progress'],
              expect: 'The log scrolled up toward the subagent\'s task row, as far as it goes. The row\'s framed box shows the prompt after IN, on one line, and the call\'s result after OUT; below the box, not framed and with no "Subagent:" title line, the subagent\'s start and end times in small grey monospace, then a smaller, lighter line with a grey dot, "Finished ·" and "Its steps (n)" opened, its steps listed right below that line (a shell sleep command among them). Below it the short reply of that turn, then possibly the notice that OpenCode started a turn on its own and, in that turn, a shell row tagged "#from subagent …".',
              part: '#workbench\\.parts\\.editor' });
            await chat.evaluate(() => { const log = document.getElementById('log'); log.scrollTop = log.scrollHeight; });
            await shot('04f2-subagent-reply', { features: ['turn OpenCode started itself'],
              expect: 'The end of the conversation: the notice "OpenCode started this turn on its own, for a background subagent or command.", then the reply that the subagent has finished, its time followed by the figures; no Working line above the message box.',
              part: '#workbench\\.parts\\.editor' });

            // 3f2. The subagent filter: only this conversation's own output, the subagent's progress folded away.
            const subOn = await subagentView(chat);
            await pickSubView(chat, 'main').catch(() => {});
            const subOff = await until(async () => { const v = await subagentView(chat); return v.pressed === 'true' ? v : null; }, 5000);
            check(subOn.button && subOn.folded.length + subOn.cards.length > 0 && !!subOff && subOff.text === 'Show: Main'
              && subOff.folded.every((x) => x.card && !x.child) && subOff.cards.every((x) => !x) && subOff.hidden.every((x) => !x),
            "the filter's Main hides what the subagent did and folds the row of the call that started it, which stays", { subOn, subOff });
            const hiddenLines = await chat.evaluate(() => {
              const px = (v) => parseFloat(v) || 0;
              const runs = [];
              let run = [];
              const bad = [];
              /* As in the Claude Code panel's new look, steps that follow one another share a line; a reply has none, on an
                 OpenCode page the one line before a call included. */
              for (const n of document.getElementById('log').children) {
                if (!n.getClientRects().length) continue;
                if (n.classList.contains('tl') && (!n.matches('.msg.reply') || n.classList.contains('remark'))) run.push(n);
                else {
                  if (run.length) runs.push(run);
                  run = [];
                  if (n.matches('.msg.reply.tl') && getComputedStyle(n, '::after').display !== 'none') bad.push({ id: n.dataset.id, reply: 'line' });
                }
              }
              if (run.length) runs.push(run);
              for (const r of runs) {
                const a = getComputedStyle(r[0], '::after'), z = getComputedStyle(r[r.length - 1], '::after');
                const dot = (e) => { const b = getComputedStyle(e, '::before'); return px(b.top) + px(b.height) / 2; };
                if (r.length === 1) { if (a.display !== 'none') bad.push({ id: r[0].dataset.id, one: a.display }); continue; }
                if (Math.abs(px(a.top) - (dot(r[0]) + 7)) > 1) bad.push({ id: r[0].dataset.id, start: px(a.top), dot: dot(r[0]) });
                if (Math.abs(px(z.top) + px(z.height) - (dot(r[r.length - 1]) - 7)) > 1) bad.push({ id: r[r.length - 1].dataset.id, end: px(z.top) + px(z.height), dot: dot(r[r.length - 1]) });
              }
              return { runs: runs.length, bad };
            });
            check(hiddenLines.runs > 0 && !hiddenLines.bad.length, "with the subagents' rows hidden, each run of steps still has its line from 7px under its first shown dot to 7px over its last, and no reply has one", hiddenLines);
            /* With the subagents hidden, a folded call's row ends with its box. */
            const foldGaps = await chat.evaluate(() => [...document.querySelectorAll('#log .tool.sub-fold')].filter((t) => t.getClientRects().length).map((t) => {
              let n = t.nextElementSibling;
              while (n && !n.getClientRects().length) n = n.nextElementSibling;
              if (!n || !n.classList.contains('tl')) return null;
              const dot = n.getBoundingClientRect().top + (parseFloat(getComputedStyle(n, '::before').top) || 0) + 3.5;
              return { next: n.classList.contains('reply') ? 'reply' : 'row', gap: dot - t.querySelector('.tool-body').getBoundingClientRect().bottom, codex: document.body.dataset.agent === 'Codex' };
            }).filter(Boolean));
            /* How far below an open call's box the next row's dot sits: on a Codex page 50.5px for a reply and 34.5px
               for another row; on the other pages 45px for a reply (its words 26.5px under the box) and 24.1px for
               another row, where the Claude Code panel's new look starts such a row. */
            const underBox = (g) => (g.codex ? (g.next === 'reply' ? 50.5 : 34.5) : (g.next === 'reply' ? 45 : 24.1));
            if (!foldGaps.length) console.log('  note  no folded subagent call is followed by a row here, so the gap below its box is not checked');
            else check(foldGaps.every((g) => Math.abs(g.gap - underBox(g)) <= 1.5),
              "below a folded subagent call's box the next reply's dot and another row's are as far down as below an open call's box", foldGaps);
            await chat.evaluate(() => { const t = document.querySelector('#log .tool.sub-fold') || document.querySelector('#log .tool'), l = document.getElementById('log'); if (t) l.scrollTop += t.getBoundingClientRect().top - l.getBoundingClientRect().top - 8; });
            await shot('04f3-subagents-hidden', { features: ['subagent filter'],
              expect: 'Under the message box a lit pill "Show: Main". The log scrolled up toward the subagent\'s task row, as far as it goes: the row keeps its framed IN and OUT box, with no times, "Finished" line or steps under it; the subagent\'s shell row and its permission row are gone; the parent\'s own messages, replies and notice are there.',
              part: '#workbench\\.parts\\.editor' });
            await pickSubView(chat, 'all').catch(() => {});
            const subAgain = await until(async () => { const v = await subagentView(chat); return v.pressed === 'false' && v.folded.every((x) => x.child) && v.hidden.every(Boolean) ? v : null; }, 5000);
            check(!!subAgain, 'under All, what the subagent did shows again', subAgain || await subagentView(chat));
            await chat.evaluate(() => { const log = document.getElementById('log'); log.scrollTop = log.scrollHeight; });
          } catch (e) { await stopped(e); }
        }

        if (line >= 2) {
          if (await step('plan')) try {
            // 3c. The work plan: a row added with the plugin's tool, shown by Agent Tower's Work plan view.
            const planFile = path.join(plansDir, `${sessionId}.json`);
            const rows = () => {
              let plan = null;
              try { plan = JSON.parse(fs.readFileSync(planFile, 'utf8')); } catch (_) { return []; }
              const out = [];
              const walk = (ns) => { for (const n of ns || []) { out.push(n); walk(n.children); } };
              walk(plan && plan.nodes);
              return out;
            };
            if (real) {
              await turn("Call the add_row tool once, with state doing and title 'list the files'. Do nothing else, then reply with only ok.", '04b');
              const row = await until(() => rows().find((n) => n.title === 'list the files'), 20000);
              const tools = await chat.evaluate(() => [...document.querySelectorAll('#log .tool')].map((e) => e.textContent.replace(/\s+/g, ' ').slice(0, 60)));
              check(!!row, "the model added a row to the conversation's work plan with the add_row tool", { rows: rows(), tools: tools.slice(-3) });
              await shot('04b-plan-row', { features: ['plan tool call'],
                expect: 'The chat shows the request to call add_row, an add_row tool row (folded to one line; its result "row 1 added: doing" shows only when opened), and the reply "ok".',
                part: '#workbench\\.parts\\.editor' });
            } else {
              /* The fake backend has no plugin, so this writes the row the model would add to the plan. */
              gapCi.writePlan(planFile, [{ title: 'list the files', state: 'doing' }]);
            }

            // 3c0. The plan bar: Agent Tower's summary of the plan right above the input box; a click opens its Work plan view.
            const barNow = () => chat.evaluate(() => {
              const b = document.querySelector('[data-agent-tower-plan-bar]');
              if (!b || b.style.display === 'none') return null;
              const r = b.getBoundingClientRect(), f = document.getElementById('composer').getBoundingClientRect();
              return { text: b.textContent, label: b.getAttribute('aria-label'), gap: Math.round(f.top - r.bottom), width: Math.round(r.width), box: Math.round(f.width),
                bubbles: [...b.querySelectorAll('.apb-b')].map((x) => `${x.dataset.state} ${x.textContent}`) };
            });
            const bar = await until(barNow, 45000);
            check(!!bar && (bar.bubbles.join() === 'doing 1' || /All rows done/.test(bar.text)) && bar.gap >= 0 && bar.gap <= 12 && Math.abs(bar.width - bar.box) <= 2,
              'once the plan has a row, the plan bar counts it right above the input box, the same width as the box', bar);
            await shot('04b2-plan-bar', { features: ['plan bar'],
              expect: 'Right above the message box and the same width, a one-line bar: a list icon and "Work plan", one small rounded bubble with a blue triangle and "1" on a light blue tint (or a green check and "All rows done"), and an arrow at the right end.',
              part: '#workbench\\.parts\\.editor' });
            /* With agentTower.chat.planBar off the page drops the bar, and puts it back when the setting returns. */
            await setting('agentTower.chat.planBar', false);
            const barGone = await until(async () => ((await barNow()) ? null : true), 15000);
            await setting('agentTower.chat.planBar', undefined);
            const barBack = await until(barNow, 15000);
            check(!!barGone && !!barBack, 'with agentTower.chat.planBar off the plan bar goes, and it comes back when the setting is reset', { barGone, barBack });
            /* Archive Closed Rows on the bar's right-click menu: the plan's closed row goes to the archive beside it, a
               placeholder in its place, and the open row stays (src/plan-archive.js). A right click that opens no menu,
               as when the window lost the focus meanwhile, is tried once more. */
            if (!real) {
              gapCi.writePlan(planFile, [{ title: 'list the files', state: 'doing' }, { title: 'Read the notes', state: 'done', closed: new Date().toISOString() }]);
              await sleep(1500);
              const ARCHIVE = page.locator('.context-view .monaco-menu .action-label', { hasText: 'Archive Closed Rows' }).first();
              let offered = false;
              for (let i = 0; i < 2 && !offered; i++) {
                await chat.locator('[data-agent-tower-plan-bar]').first().click({ button: 'right' });
                offered = await ARCHIVE.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false);
                if (!offered) await page.keyboard.press('Escape');
              }
              check(offered, 'a right click on the plan bar offers Archive Closed Rows in the page\'s menu', offered);
              if (offered) {
                /* A click in the window, named after the command it runs, as ui.js's viaUi() names one; the menu takes a
                   click only once it has been drawn a moment (lib/menu-pick.js). */
                const viaUi = async (command, act) => { console.log(`  ui    ${command}`); return act(); };
                const picked = await viaUi('agentTower.chat.archiveClosedRows', () => pickMenuItem(page, ARCHIVE, { what: 'Archive Closed Rows' }));
                if (!picked) await page.keyboard.press('Escape');
                /* The modal dialog that asks first, with how many rows go and where. */
                const confirmBox = () => page.evaluate(() => {
                  const d = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent);
                  const part = (sel) => { const e = d && d.querySelector(sel); return e ? e.innerText.trim() : ''; };
                  return d ? { message: part('.dialog-message-text'), detail: part('.dialog-message-detail'),
                    buttons: [...d.querySelectorAll('.dialog-buttons .monaco-button')].map((b) => b.innerText.trim()) } : null;
                });
                const asked = picked ? await until(confirmBox, 10000) : null;
                check(!!asked && /^Archive 1 closed row of /.test(asked.message) && asked.detail.includes(path.join('closed', path.basename(planFile)))
                  && asked.detail.includes('The Work plan view still shows them in their places') && asked.buttons.includes('Archive'),
                'choosing it opens a modal dialog that asks first, with how many rows go and where', asked);
                if (asked) await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Archive$/ }).first().click({ timeout: 10000 });
                const readPlan = () => { try { return JSON.parse(fs.readFileSync(planFile, 'utf8')); } catch (_) { return null; } };
                const moved = await until(() => { const x = readPlan(); return x && x.nodes[1] && x.nodes[1].archived === true ? x : null; }, 15000);
                check(!!moved && moved.nodes[0].state === 'doing' && !moved.nodes[0].archived && moved.nodes[1].title === 'Read the notes',
                  'and Archive there moves the plan\'s closed row to the archive beside the plan, leaving a placeholder in its place and the open row as it was', readPlan());
              }
            }
            /* Rows in every state the bar counts, two of them waiting for the user's answer and one handed to another
               conversation, which has a bubble of its own before the clock. The bar is shot in each kind
               of theme, at a narrow width and with a bubble's list open; Agent Tower's status bar entry, which then says a
               conversation needs the user, is shot on a dark, a light and a blue status bar. */
            if (!real) {
              /* Agent Tower says a conversation needs the user only for a question asked after the user's last message. */
              const asked = new Date().toISOString();
              gapCi.writePlan(planFile, [{ title: 'list the files', state: 'doing' },
                { title: 'Wait for the build', state: 'waiting', waitingOn: 'build' },
                { title: 'Hand the docs over', state: 'waiting', waitingOn: 'session' },
                { title: 'Pick a name', state: 'waiting', waitingOn: 'user', question: 'Which name should the export command take?', asked },
                { title: 'Which month to default to', state: 'discussing' },
                { title: 'Colours', state: 'discussing', waitingOn: 'user', question: 'Amber or yellow for the warnings?', asked },
                { title: 'Docs', state: 'todo' }, { title: 'Tests', state: 'todo' }, { title: 'Refunds later', state: 'parked' }]);
              const parts = () => chat.evaluate(() => {
                const b = document.querySelector('[data-agent-tower-plan-bar]');
                const q = b && b.querySelector('.apb-q'), n = b && b.querySelector('.apb-name'), c = b && b.querySelector('.apb-chev');
                return b ? { compact: b.getAttribute('data-compact'), plan: !!n, name: n ? n.textContent : '', named: !!n && n.getClientRects().length > 0, chevron: !!c,
                  width: Math.round(b.getBoundingClientRect().width), over: b.scrollWidth - b.clientWidth, chevronIn: !!c && c.getBoundingClientRect().right <= b.getBoundingClientRect().right - 1,
                  bubbles: [...b.querySelectorAll('.apb-b')].map((x) => `${x.dataset.state} ${x.textContent}`), ask: q ? q.textContent : '' } : null;
              });
              const counted = await until(async () => { const p = await parts(); return p && p.ask === '2 to decide' && p.bubbles.length === 5 ? p : null; }, 20000);
              check(!!counted && counted.bubbles.join() === 'doing 1,handoff 1,waiting 1,discussing 1,todo 2' && counted.plan && counted.name === 'Work plan' && counted.named && counted.chevron,
                'the plan bar counts the two rows waiting for the answer only in "2 to decide", the row handed to another conversation in a bubble of its own before the clock, and the other doing, waiting, discussing and todo rows in a bubble per state', counted);
              const tabIcon = async (re) => (await until(async () => { const t = await tabOf(sessionId); const i = t ? await iconOf(t.label) : ''; return re.test(i) ? i : null; }, 10000))
                || `not ${re}: ${await iconOf((await tabOf(sessionId) || {}).label || '')}`;
              const askIcon = await tabIcon(/tab-waiting-dark-/);
              check(/tab-waiting-dark-/.test(askIcon), "the chat tab's icon has a red dot when no turn runs and the plan has a question asked after the user's last message", askIcon);
              /* The colours as drawn: for each bubble, how far its icon is from its state's theme colour, whether the
                 icon is grey, and its tint over the bar; how far "to decide"'s fill is from the amber of discussing, and
                 the contrast of its words. */
              const colours = () => chat.evaluate(() => {
                const parse = (c) => {
                  const n = (String(c).match(/[\d.]+/g) || []).map(Number);
                  const rgb = /^color\(/.test(c) ? n.slice(0, 3).map((x) => x * 255) : n.slice(0, 3);
                  return [...rgb, n.length > 3 ? n[3] : 1];
                };
                const probe = (css) => { const e = document.createElement('span'); e.style.color = css; document.body.appendChild(e); const c = getComputedStyle(e).color; e.remove(); return parse(c); };
                const over = (top, under) => top.slice(0, 3).map((x, i) => x * top[3] + under[i] * (1 - top[3]));
                /* The distance of two parsed colours, alpha included on the same 0 to 255 scale. */
                const off = (a, b) => Math.round(Math.hypot(...a.map((v, i) => (i === 3 ? 255 : 1) * (v - b[i]))));
                const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
                const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return Math.round(((x + 0.05) / (y + 0.05)) * 10) / 10; };
                const bar = document.querySelector('[data-agent-tower-plan-bar]');
                const under = parse(getComputedStyle(bar).backgroundColor);
                const theme = { doing: 'charts-blue', waiting: 'descriptionForeground', discussing: 'charts-yellow', todo: 'charts-purple' };
                /* The bubble of rows handed to another conversation is drawn in doing's colours (LIKE in plan-bar.js). */
                const tone = (s) => (s === 'handoff' ? 'doing' : s);
                const bubbles = {};
                for (const x of bar.querySelectorAll('.apb-b')) {
                  const s = x.dataset.state;
                  /* A bubble drawn as an outline has no fill: its edge is what stands out from the bar. */
                  const outline = x.hasAttribute('data-outline');
                  const fill = over(parse(outline ? getComputedStyle(x).borderTopColor : getComputedStyle(x).backgroundColor), under);
                  const glyph = x.querySelector('.apb-icon');
                  const icon = parse(getComputedStyle(glyph).color);
                  const drawn = over(icon, under);
                  /* In a light theme the plan bar mixes black into some icons, the percentage it sets in
                     --apb-deep-<state>. */
                  const deep = getComputedStyle(glyph).getPropertyValue(`--apb-deep-${tone(s)}`).trim() || '0%';
                  bubbles[s] = { icon: drawn.map(Math.round), off: off(icon, probe(`color-mix(in srgb, var(--vscode-${theme[tone(s)]}), black ${deep})`)), deep,
                    grey: Math.max(...drawn) - Math.min(...drawn) <= 16, outline,
                    number: outline ? off(parse(getComputedStyle(x).color), icon) : 0,
                    fill: fill.map(Math.round), apart: Math.round(Math.hypot(...fill.map((v, i) => v - under[i]))) };
                }
                const q = bar.querySelector('.apb-q');
                const qFill = parse(getComputedStyle(q).backgroundColor);
                const w = bubbles.waiting.fill, d = bubbles.discussing.fill;
                return { bubbles, ask: { off: off(qFill, probe('var(--vscode-charts-yellow)')), words: contrast(parse(getComputedStyle(q).color), qFill) },
                  waitingVsDiscussing: Math.round(Math.hypot(w[0] - d[0], w[1] - d[1], w[2] - d[2])) };
              });
              /* The contrast of Agent Tower's status bar entry with the status bar while a conversation needs the user. */
              const entry = () => page.evaluate(() => {
                const parse = (c) => (String(c).match(/[\d.]+/g) || []).map(Number).slice(0, 3);
                const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
                const item = [...document.querySelectorAll('.statusbar-item')].find((e) => /needs? you/.test(e.textContent));
                if (!item) return null;
                const label = item.querySelector('.statusbar-item-label') || item;
                const words = parse(getComputedStyle(label).color), under = parse(getComputedStyle(document.getElementById('workbench.parts.statusbar')).backgroundColor);
                const [x, y] = [lum(words), lum(under)].sort((p, q) => q - p);
                return { text: item.textContent.trim(), words, under, background: getComputedStyle(item).backgroundColor, contrast: Math.round(((x + 0.05) / (y + 0.05)) * 10) / 10 };
              });
              const looks = [];
              for (const [theme, cls, name, words, status] of [['Default Dark Modern', 'vs-dark', '04b3-plan-bar-bubbles-dark', 'the dark theme', true],
                ['Default Light Modern', 'vs', '04b4-plan-bar-bubbles-light', 'the light theme', true],
                ['Default High Contrast', 'hc-black', '04b5-plan-bar-bubbles-hc', 'the dark high contrast theme', false],
                ['Default High Contrast Light', 'hc-light', '04b6-plan-bar-bubbles-hc-light', 'the light high contrast theme', false],
                ['Default Dark+', 'vs-dark', '', 'Dark+, whose status bar is blue', true]]) {
                const themed = await setTheme(theme, cls);
                await sleep(800);
                const c = await colours();
                const e = status ? await until(entry, 10000) : null;
                const send = await chat.evaluate(() => { const s = getComputedStyle(document.getElementById('send')); return { width: s.borderTopWidth, colour: s.borderTopColor }; });
                /* The context ring's track and arc, with the text and page colours they are read against. */
                const ring = await chat.evaluate(() => {
                  const probe = (prop, v) => { const t = document.createElement('span'); t.style[prop] = v; document.body.append(t); const out = getComputedStyle(t)[prop]; t.remove(); return out; };
                  const r = document.getElementById('ring');
                  return { track: getComputedStyle(r.querySelector('.track')).stroke, fill: getComputedStyle(r.querySelector('.fill')).stroke,
                    text: probe('color', 'var(--vscode-foreground)'), page: probe('backgroundColor', 'var(--page-bg)'), high: r.classList.contains('high'),
                    accent: probe('color', 'var(--vscode-focusBorder)'), border: probe('color', 'var(--vscode-contrastBorder)') };
                });
                looks.push({ theme, themed: !!themed, colours: c, entry: e, send, ring });
                if (name) {
                  const hc = /High Contrast/.test(theme);
                  await shot(name, { features: ['plan bar', 'plan bar bubbles', ...(hc ? ['context ring in high contrast'] : [])],
                    expect: `In ${words}, the one-line bar right above the message box: a list icon, "Work plan", then five small rounded bubbles, each with an icon and a number: a blue triangle 1, an arrow leaving an open box and 1 both in that blue inside a thin blue outline with no fill, a grey clock 1, an amber speech bubble 1 and a purple circle 2, the four filled ones on a light tint of the icon's colour, the grey one's the palest. Far right a solid pill in the amber of the speech bubble, with a question mark and "2 to decide" in dark words (white in the light high contrast theme), then an arrow. In the light high contrast theme the amber of the speech bubble and of "to decide" is a deep brown; the other bubbles keep the theme's own colours, as in the light theme. The five bubbles must be easy to tell apart, the two blue ones by the outline and their icons, and only the speech bubble and "to decide" share the amber. In the tab row the chat tab's OpenCode mark has a red dot at its top right, for the plan's question to the user.${hc ? ' In the row of buttons under the message box, the context ring\'s used part, a short arc, is in the theme\'s accent colour, the edge of the focused message box (orange in the dark high contrast theme, blue in the light one); the rest of the circle is a thin line in the theme\'s contrast border colour.' : ''}`,
                    part: '#workbench\\.parts\\.editor' });
                }
                if (status) {
                  await shot(`04b7-status-entry-${cls === 'vs' ? 'light' : theme === 'Default Dark+' ? 'dark-plus' : 'dark'}`, { features: ['status bar entry'],
                    expect: `In ${words}, at the right of the status bar Agent Tower's entry "1 conversation needs you" with a speech-bubble icon, ${theme === 'Default Dark+'
                      ? 'its icon and words in the bar\'s own white like the entries beside it, as the theme\'s blue would not read on the blue bar'
                      : 'its icon and words in the theme\'s blue, while the entries beside it keep the bar\'s own colour'}: no yellow or red block behind it, and readable.`,
                    part: '#workbench\\.parts\\.statusbar' });
                }
              }
              await setTheme('Default Dark Modern', 'vs-dark');
              const good = (l) => l.themed && l.colours && Object.values(l.colours.bubbles).every((b) => b.off <= 2 && b.apart >= 12)
                && l.colours.bubbles.waiting.grey && !l.colours.bubbles.handoff.grey && l.colours.bubbles.handoff.outline && l.colours.bubbles.handoff.number <= 2
                && !l.colours.bubbles.doing.outline && !l.colours.bubbles.doing.grey && !l.colours.bubbles.discussing.grey
                && l.colours.ask.off <= 2 && l.colours.ask.words >= 4.5;
              check(looks.every((l) => !/High Contrast/.test(l.theme) || good(l)) && looks.filter((l) => !/High Contrast/.test(l.theme)).every(good),
                "each bubble's icon has its state's theme colour, darkened by the plan bar's share of black in a light theme (waiting's a neutral grey, the handed-off rows' the blue of doing, as an outline with no fill and its number in that blue), and its tint stands out from the bar, and \"to decide\" is the amber of discussing with text at a contrast of 4.5:1 or more, in every theme", looks.map((l) => [l.theme, l.colours]));
              check(looks.filter((l) => /High Contrast/.test(l.theme)).every((l) => parseFloat(l.send.width) > 0 && !/rgba\(0, 0, 0, 0\)|transparent/.test(l.send.colour)),
                'in the high contrast themes the send button has an outline, like VS Code\'s own buttons', looks.map((l) => [l.theme, l.send]));
              /* rgb() has channels of 0 to 255; color(srgb …), which color-mix() resolves to, has them from 0 to 1. */
              const lumOf = (col) => {
                const unit = /^color\(srgb /.test(String(col)) ? 1 : 255;
                const v = (String(col).replace(/^color\(srgb /, '').match(/[\d.]+/g) || []).map(Number).slice(0, 3).map((x) => { x /= unit; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
                return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
              };
              const ratioOf = (a, b) => { const [x, y] = [lumOf(a), lumOf(b)].sort((p, q) => q - p); return Math.round(((x + 0.05) / (y + 0.05)) * 10) / 10; };
              const hcRings = looks.filter((l) => /High Contrast/.test(l.theme)).map((l) => ({ theme: l.theme, ...l.ring,
                arcOnTrack: ratioOf(l.ring.fill, l.ring.track), arcOnPage: ratioOf(l.ring.fill, l.ring.page), trackOnPage: ratioOf(l.ring.track, l.ring.page) }));
              /* As the Claude Code panel's new look draws it in high contrast: the track the contrast border, the arc the
                 panel's working mark, which an OpenCode page draws in OpenCode's blue (its deeper blue in a light one), as a
                 Claude Code page draws Claude's orange. */
              const ocBlue = { 'Default High Contrast': palette.rgbText(palette.page('OpenCode', 'hc').mark), 'Default High Contrast Light': palette.rgbText(palette.page('OpenCode', 'hc-light').mark) };
              check(hcRings.length === 2 && hcRings.every((r) => r.fill === ocBlue[r.theme] && r.track === r.border && r.arcOnPage >= 3),
                'in the high contrast themes the context ring\'s arc is in OpenCode\'s blue and its track in the contrast border colour, the arc clear on the page', hcRings);
              const light = looks.find((l) => l.theme === 'Default Light Modern');
              check(!!light && light.colours.waitingVsDiscussing >= 10, 'in the light theme the waiting and the discussing bubbles have clearly different tints', light && light.colours);
              /* The entry's words are Agent Tower's attention colour, the theme's chart blue by default, on the grey bars of
                 Dark Modern and Light Modern; on a blue status bar such as Dark+'s, where the chart blue does not read, they
                 keep the bar's own text colour (src/status-bar-ink.js). */
              const barsJudged = looks.filter((l) => l.entry && l.theme !== 'Default Dark+');
              const blueBar = looks.find((l) => l.entry && l.theme === 'Default Dark+');
              check(looks.filter((l) => l.entry).length === 3 && looks.filter((l) => l.entry).every((l) => /rgba\(0, 0, 0, 0\)|transparent/.test(l.entry.background))
                && barsJudged.length === 2 && barsJudged.every((l) => l.entry.contrast >= 4.5) && !!blueBar && blueBar.entry.contrast >= 3,
                "Agent Tower's entry for a conversation that needs the user has no background of its own and is readable on dark and light status bars, Dark+'s blue one too", looks.map((l) => [l.theme, l.entry]));
              /* 410 pixels wide the bar is full, with no room for Work plan beside its five bubbles and "2 to decide": the
                 words give way, leaving the list icon, rather than the arrow being cut off at the bar's end. */
              await chat.evaluate(() => { document.querySelector('[data-agent-tower-plan-bar]').style.maxWidth = '410px'; });
              /* The bar fits itself to its new width in its ResizeObserver's callback, after the width is set: wait for that. */
              const tight = await until(async () => { const p = await parts(); return p && p.compact === '0' && p.width <= 411 && p.chevronIn && p.over <= 1 ? p : null; }, 10000)
                || await parts();
              check(!!tight && tight.compact === '0' && tight.chevron && tight.chevronIn && tight.over <= 1 && tight.bubbles.length === 5 && tight.ask === '2 to decide',
                '410 pixels wide the full bar runs past nothing: its arrow is whole inside it, Work plan giving way where it has no room', tight);
              await shot('04b8a-plan-bar-bubbles-410', { features: ['plan bar', 'plan bar bubbles'],
                expect: 'The bar above the message box, about 410 pixels wide: a list icon, then the five bubbles (blue 1, blue outlined arrow 1, grey clock 1, amber 1, purple 2), the solid amber pill with a question mark and "2 to decide", and the arrow at the right end, whole inside the bar\'s border. The words Work plan after the list icon are there only where the bar has room for them, whole. Nothing is cut off at the right.',
                part: '#workbench\\.parts\\.editor' });
              await chat.evaluate(() => { document.querySelector('[data-agent-tower-plan-bar]').style.maxWidth = '340px'; });
              const narrow = await until(async () => { const p = await parts(); return p && p.compact === '1' ? p : null; }, 10000);
              check(!!narrow && !narrow.plan && !narrow.chevron && narrow.bubbles.length === 5 && narrow.ask === '2',
                'narrower than 400 pixels the bar drops Work plan and the arrow, keeps its bubbles, and "to decide" keeps only its number', narrow);
              await shot('04b8-plan-bar-bubbles-narrow', { features: ['plan bar', 'plan bar bubbles'],
                expect: 'The bar above the message box, here only about 340 pixels wide: a list icon, then the five bubbles (blue 1, blue outlined arrow 1, grey clock 1, amber 1, purple 2) and at the right a solid amber pill with a question mark and "2"; no "Work plan" and no arrow.',
                part: '#workbench\\.parts\\.editor' });
              await chat.evaluate(() => { document.querySelector('[data-agent-tower-plan-bar]').style.maxWidth = ''; });
              await until(async () => { const p = await parts(); return p && p.compact === '0' ? p : null; }, 10000);
              await chat.hover('[data-agent-tower-plan-bar] .apb-b[data-state="waiting"]');
              const hovered = await until(() => chat.evaluate(() => { const l = document.querySelector('[data-agent-tower-plan-bar-list]'); return l ? l.textContent : null; }), 5000);
              check(!!hovered && /1 waiting/.test(hovered) && /Wait for the build/.test(hovered) && !/Pick a name/.test(hovered) && !/Hand the docs over/.test(hovered),
                "hovering a bubble lists that state's rows, without those waiting for the answer or handed to another conversation", hovered);
              await shot('04b9-plan-bar-bubble-hover', { features: ['plan bar', 'plan bar hover'],
                expect: 'Above the plan bar, a small framed list with "1 waiting" and under it one row, a grey clock and "2 Wait for the build"; while the pointer is on the bar, the bar\'s outline is in the focus colour (the picture does not show the pointer itself).',
                part: '#workbench\\.parts\\.editor' });
              await chat.hover('#input');
              await chat.hover('[data-agent-tower-plan-bar] .apb-b[data-state="handoff"]');
              const handed = await until(() => chat.evaluate(() => { const l = document.querySelector('[data-agent-tower-plan-bar-list]'); return l ? l.textContent : null; }), 5000);
              check(!!handed && /1 row handed to another conversation/.test(handed) && /Hand the docs over/.test(handed) && !/Wait for the build/.test(handed),
                "hovering the bubble of rows handed to another conversation lists those rows only", handed);
              await shot('04b9b-plan-bar-handoff-hover', { features: ['plan bar', 'plan bar hover'],
                expect: 'Above the plan bar, a small framed list with "1 row handed to another conversation" and under it one row, a blue arrow leaving an open box and "3 Hand the docs over"; the bubble under the pointer is the grey one with the same arrow, just left of the grey clock.',
                part: '#workbench\\.parts\\.editor' });
              /* Only the list icon and Work plan open the list of every open row: off the bubble onto the space between the
                 parts the list goes, and none opens there. */
              const listHead = () => chat.evaluate(() => { const h = document.querySelector('[data-agent-tower-plan-bar-list] .apb-head'); return h ? h.textContent : null; }).catch(() => null);
              const room = await require('./lib/plan-bar-hover').roomPoint(chat);
              if (room) await page.mouse.move(room.x, room.y);
              const offGone = await until(async () => ((await listHead()) === null ? true : null), 3000);
              await sleep(800);
              const offAfter = await listHead();
              await chat.hover('[data-agent-tower-plan-bar] .apb-plan');
              const onPlan = await until(async () => { const h = await listHead(); return h === '9 rows not done' ? h : null; }, 5000);
              check(!!room && !!offGone && offAfter === null && onPlan === '9 rows not done',
                "moved off the bubble onto the space between the bar's parts its list goes and no list opens there; the list icon and Work plan open the list of every open row", { room, offGone, offAfter, onPlan });
              await chat.hover('#input');

              await page.mouse.move(5, 5);
              await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");');
              const waitedId = await until(async () => {
                const u = await call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : null;');
                return u && u !== sessionId ? u : null;
              }, 30000);
              const toFront = async (id) => {
                await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id);
                return until(async () => { const t = await tabOf(id); return t && t.active ? t : null; }, 15000);
              };
              await toFront(sessionId);
              gapCi.writePlan(planFile, [{ title: 'list the files', state: 'doing' },
                { title: 'Ship it', state: 'waiting', waitingOn: 'other', awaits: { row: '1' } },
                { title: 'Merge the docs', state: 'waiting', waitingOn: 'session', awaits: { session: `opencode:${waitedId}`, title: 'Keeps a brief' } }]);
              const split = await until(async () => { const p = await parts(); return p && p.bubbles.join() === 'doing 1,handoff 1,waiting 1' ? p : null; }, 20000);
              check(!!split, 'the row waiting for another conversation is counted in its own bubble, the row waiting for another row under the clock', split || await parts());
              /* The page gets no event when the pointer leaves it, so the pointer moves to the input box first. The list
                 icon's part lists both waiting rows. */
              const waitWords = async () => {
                await chat.hover('#input');
                await chat.hover('[data-agent-tower-plan-bar] .apb-plan');
                return until(() => chat.evaluate(() => {
                  const ws = [...document.querySelectorAll('[data-agent-tower-plan-bar-list] .apb-wait')];
                  return ws.length === 2 ? ws.map((e) => ({ text: e.textContent, role: e.getAttribute('role'), row: e.getAttribute('data-row'), session: e.getAttribute('data-session'), lang: e.lang })) : null;
                }), 5000);
              };
              const en = await waitWords();
              const toRow = en && en.find((w) => w.row), toConv = en && en.find((w) => w.session);
              check(!!toRow && toRow.text === 'waiting for row 1 "list the files"' && toRow.role === 'link' && toRow.row === '1'
                && !!toConv && toConv.session === waitedId && /^waiting for ".+"$/.test(toConv.text) && toConv.role === 'link',
                "the list of open rows links what each waiting row waits for", en);
              const nowLine = await chat.evaluate(() => {
                const n = document.querySelector('[data-agent-tower-plan-bar-list] .apb-now');
                const h = n && n.querySelector('.apb-label'), head = document.querySelector('[data-agent-tower-plan-bar-list] .apb-head');
                return n ? { text: n.textContent, label: h ? h.textContent : null, head: head ? head.textContent : null,
                  grey: !!h && !!head && getComputedStyle(h).color === getComputedStyle(head).color } : null;
              });
              check(!!nowLine && nowLine.text === 'Now: 1 list the files' && nowLine.label === 'Now: ' && nowLine.head === '3 rows not done' && nowLine.grey,
                'the line over the rows names the current row after Now:, in the grey of the heading under it, which stays the list\'s first heading', nowLine);
              await shot('04b10-plan-bar-waits-for', { features: ['plan bar', 'plan bar hover', 'what a row waits for'],
                expect: `Above the plan bar, a small framed list: "Now: 1 list the files" on top, Now: in the grey of the heading under it, then "3 rows not done", then "1 list the files" with a blue triangle, "2 Ship it" with a grey clock and "3 Merge the docs" with a blue arrow leaving an open box. Under each waiting title, on its own line and aligned with the title, words in the link colour: under Ship it ${toRow ? toRow.text : 'waiting for row 1 "list the files"'}, under Merge the docs ${toConv ? toConv.text : 'waiting for "<the other conversation>"'}.`,
                part: '#workbench\\.parts\\.editor' });
              await call('await vscode.commands.executeCommand("workbench.view.explorer"); return true;').catch(() => {});
              await until(() => page.evaluate(() => !/Work plan/i.test(document.getElementById('workbench.parts.sidebar').textContent)), 5000);
              await chat.click('[data-agent-tower-plan-bar-list] .apb-wait[data-row="1"]', { timeout: 5000 }).catch(() => {});
              await chat.hover('#input');
              const selectedRow = () => page.evaluate(() => {
                const r = document.querySelector('[id="workbench.parts.sidebar"] .monaco-list-row.selected');
                return r ? r.textContent.replace(/\s+/g, ' ').trim() : '';
              });
              const rowShown = await until(async () => { const t = await selectedRow(); return /list the files/.test(t) ? t : null; }, 20000);
              check(!!rowShown, "a click on the row it waits for opens Agent Tower's Work plan view with that row selected", await selectedRow());
              await shot('04b11-plan-bar-waits-for-row', { features: ['what a row waits for', 'Agent Tower work plan'],
                expect: 'The side bar shows Agent Tower\'s Work plan view for this conversation with three rows, "1. list the files" (doing) selected, and the two waiting rows: "2. Ship it" with a grey clock and "3. Merge the docs", which waits for another conversation, with a blue arrow leaving an open box, as on the plan bar.',
                part: '#workbench\\.parts\\.sidebar' });
              await waitWords();
              await chat.click(`[data-agent-tower-plan-bar-list] .apb-wait[data-session="${waitedId}"]`, { timeout: 5000 }).catch(() => {});
              const broughtUp = await until(async () => { const t = await tabOf(waitedId); return t && t.active ? t : null; }, 15000);
              check(!!broughtUp, "a click on the conversation's line brings its tab to the front", broughtUp || await tabOf(waitedId));
              await toFront(sessionId);
              /* Each bubble lists its own waiting row: the clock the row waiting for another row, the arrow the row
                 waiting for another conversation. */
              const bubbleWaits = async (state) => {
                await chat.hover('#input');
                await chat.hover(`[data-agent-tower-plan-bar] .apb-b[data-state="${state}"]`);
                return until(() => chat.evaluate(() => {
                  const l = document.querySelector('[data-agent-tower-plan-bar-list]');
                  const h = l && l.querySelector('.apb-head');
                  return h ? { head: h.textContent, waits: [...l.querySelectorAll('.apb-wait')].map((e) => e.getAttribute('data-row') || e.getAttribute('data-session')) } : null;
                }), 5000);
              };
              const onClock = await bubbleWaits('waiting'), onArrow = await bubbleWaits('handoff');
              check(!!onClock && onClock.head === '1 waiting' && onClock.waits.join() === '1' && !!onArrow && onArrow.head === '1 row handed to another conversation'
                && onArrow.waits.join() === waitedId, "the clock's list has the row waiting for another row, the arrow's the row waiting for the conversation", { onClock, onArrow });
              const LANG = 'supervisorBadgeLanguage';
              const langWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect(arg).globalValue;', LANG);
              const setLang = (value) => setting('agentTower.chat.supervisorBadgeLanguage', value);
              await setLang('chinese');
              const zh = await until(async () => { const w = await waitWords(); return w && w.every((x) => /^在等/.test(x.text)) ? w : null; }, 15000);
              const zhRow = zh && zh.find((w) => w.row), zhConv = zh && zh.find((w) => w.session);
              check(!!zhRow && zhRow.text === '在等第 1 行「list the files」' && zhRow.lang === 'zh-CN'
                && !!zhConv && /^在等「.+」$/.test(zhConv.text) && zhConv.role === 'link',
                'with supervisorBadgeLanguage set to chinese, the lines under the waiting rows are in Chinese', zh);
              await shot('04b12-plan-bar-waits-for-zh', { features: ['plan bar', 'plan bar hover', 'what a row waits for'],
                expect: `The same list in Chinese, in a CJK font: "3 rows not done" and the three rows as before, and under the two waiting ones, in the link colour, ${zhRow ? zhRow.text : '在等第 1 行「list the files」'} and ${zhConv ? zhConv.text : '在等「<the other conversation>」'}. The count above the rows stays in English.`,
                part: '#workbench\\.parts\\.editor' });
              const zhArrow = await bubbleWaits('handoff');
              check(!!zhArrow && zhArrow.head === '交给别的对话 1 行', "in Chinese the arrow's list is headed 交给别的对话 1 行", zhArrow);
              await chat.hover('#input');
              await setLang(langWas);
              await call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.uri.path.split("/")[1] === arg);
                await vscode.window.tabGroups.close(tabs); return true;`, waitedId).catch(() => {});
              await until(async () => { const t = await tabOf(sessionId); return t && t.active ? t : null; }, 15000);
              await page.mouse.move(5, 5);
              gapCi.writePlan(planFile, [{ title: 'list the files', state: 'doing' }]);
              await until(async () => { const p = await parts(); return p && !p.ask && p.bubbles.join() === 'doing 1' ? p : null; }, 20000);
              const plainIcon = await tabIcon(/tab-stopped-dark-/);
              check(/tab-stopped-dark-/.test(plainIcon), "once the plan has no question for the user, the chat tab's icon is the plain logo again", plainIcon);
            }
            await call('await vscode.commands.executeCommand("workbench.view.explorer"); return true;').catch(() => {});
            await until(() => page.evaluate(() => !/Work plan/i.test(document.getElementById('workbench.parts.sidebar').textContent)), 5000);
            await chat.click('[data-agent-tower-plan-bar]');
            /* The page hears nothing of the pointer leaving it, so the pointer moves off the bar inside it, or the bar
               keeps its hover outline in the picture. */
            await chat.hover('#input');
            const barOpened = await until(() => page.evaluate(() => {
              const side = document.getElementById('workbench.parts.sidebar');
              return !!side && /Work plan/i.test(side.textContent) && side.textContent.includes('list the files');
            }), 20000);
            check(barOpened, "clicking the plan bar opens Agent Tower's Work plan view at this conversation");
            await call('await vscode.commands.executeCommand("agentTower.workPlan.focus"); return true;').catch(() => {});
            const inView = await until(() => page.evaluate(() => {
              const side = document.getElementById('workbench.parts.sidebar');
              return !!side && /Work plan/i.test(side.textContent) && side.textContent.includes('list the files');
            }), 30000);
            check(inView, "Agent Tower's Work plan view shows that row for this conversation");
            await shot('04c-work-plan-view', { features: ['Agent Tower work plan'],
              expect: 'The side bar shows Agent Tower\'s Work plan view for this conversation, with the row "list the files" (doing, or done if the model has already closed it), while the chat tab stays in the editor.',
              part: '#workbench\\.parts\\.sidebar' });

            // 3d. Token mode Interface: the plugin adds nothing and registers no tool from the next message. Behind the fake
            // backend no plugin runs, so only the switch is checked there.
            const plugin = () => {
              try { return fs.readFileSync(planLog, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return {}; } }); } catch (_) { return []; }
            };
            const injected = path.join(plansDir, `${sessionId}.injected`);
            const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch (_) { return 0; } };
            /* First a message the plan is injected into, which also leaves .injected beside the plan. */
            if (real) {
              await turn('Reply with only the word two.', '07b');
              const shown = plugin().filter((l) => l.kind === 'prompt' && l.sessionID === sessionId).pop();
              check(!!shown && shown.chars > 0 && mtime(injected) > 0, 'with the plan open, the next message gets the plan injected', { last: shown, injected: mtime(injected) });
            }
            await call('await vscode.workspace.getConfiguration("agentTower").update("tokenMode", "interface", vscode.ConfigurationTarget.Global); return true;');
            const off = await until(() => { try { const c = JSON.parse(fs.readFileSync(path.join(plansDir, 'config.json'), 'utf8')); return c.enabled === false && c.unloaded === true; } catch (_) { return false; } }, 10000);
            check(off, 'switching the token mode to Interface writes enabled: false and unloaded: true for the plugin at once');
            if (real) {
              const promptsBefore = plugin().filter((l) => l.kind === 'prompt' && l.sessionID === sessionId);
              const injectedBefore = mtime(injected);
              await turn('Reply with only the word three.', '08');
              await sleep(1500);
              const promptsAfter = plugin().filter((l) => l.kind === 'prompt' && l.sessionID === sessionId);
              const lastTools = plugin().filter((l) => l.kind === 'tools').pop();
              const withdrawn = !!lastTools && lastTools.registered === false && lastTools.quiet === true;
              const reply = await chat.evaluate(() => document.getElementById('log').textContent);
              /* The plugin still sees the message, and adds nothing to it. */
              const added = promptsAfter.slice(promptsBefore.length).filter((l) => l.chars > 0);
              check(promptsBefore.length > 0 && promptsAfter.length > promptsBefore.length && !added.length && injectedBefore > 0 && mtime(injected) === injectedBefore && withdrawn && /three/i.test(reply),
                'in Interface the plugin adds nothing to the next message and registers no tool, and the reply still comes',
                { promptsBefore: promptsBefore.length, promptsAfter: promptsAfter.length, added, injectedBefore, injectedAfter: mtime(injected), withdrawn });
              await shot('08-interface-mode', { features: ['token mode Interface'],
                expect: 'The chat shows "Reply with only the word three." and the reply "three", with no plan tool row in that turn.',
                part: '#workbench\\.parts\\.editor' });
            }
            await call('await vscode.workspace.getConfiguration("agentTower").update("tokenMode", undefined, vscode.ConfigurationTarget.Global); return true;').catch(() => {});

            // 3d2. In Custom each feature of the plugin follows its own setting (chat/src/host/work-plan.js): turned off,
            // the work plan, the brief and the time-zone note are written as off into the plugin's config.json.
            const hooks = () => { try { return JSON.parse(fs.readFileSync(path.join(plansDir, 'config.json'), 'utf8')); } catch (_) { return null; } };
            const FEATURES = ['agentTower.chat.workPlan', 'agentTower.chat.conversationBrief', 'agentTower.chat.tellOpenCodeYourTimeZone'];
            await setting('agentTower.tokenMode', 'custom');
            await setting('agentTower.chat.workPlan', false);
            await setting('agentTower.chat.conversationBrief', false);
            await setting('agentTower.chat.tellOpenCodeYourTimeZone', false);
            const customOff = await until(() => { const c = hooks(); return c && c.enabled === false && c.brief === false && c.tellTimeZone === false ? c : null; }, 15000);
            for (const key of FEATURES) await setting(key, undefined);
            const customOn = await until(() => { const c = hooks(); return c && c.enabled === true && c.brief === true && c.tellTimeZone === true ? c : null; }, 15000);
            await setting('agentTower.tokenMode', undefined);
            check(!!customOff && !!customOn, 'in Custom, workPlan, conversationBrief and tellOpenCodeYourTimeZone off write enabled, brief and tellTimeZone false into the plugin\'s config.json, and reset they are true again',
              { customOff, customOn });
          } catch (e) { await stopped(e); }

          /* How far the log is from its end, in pixels. */
          const logGap = () => chat.evaluate(() => { const l = document.getElementById('log'); return Math.round(l.scrollHeight - l.scrollTop - l.clientHeight); });
          if (await step('input')) try {
            // 3h. An image pasted into the box goes with the message; Claude Haiku 4.5 reads it, and the fake backend the
            // colour of its first pixel.
            const SEEING = real ? { id: HAIKU, name: 'Claude Haiku 4.5' } : { id: 'fake/fake-large', name: 'Fake Large' };
            await pickModel(chat, SEEING.id);
            const onHaiku = await until(() => chat.evaluate((id) => document.getElementById('model').dataset.current === id, SEEING.id), 15000);
            await chat.evaluate((b64) => {
              const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
              const dt = new DataTransfer();
              dt.items.add(new File([bytes], 'square.png', { type: 'image/png' }));
              const box = document.getElementById('input');
              box.focus();
              box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
            }, solidPng(30, 80, 230).toString('base64'));
            const thumbs = await until(() => chat.evaluate(() => document.querySelectorAll('#attachments .att-image img').length), 10000);
            check(onHaiku && thumbs === 1, `with ${SEEING.name} picked, a pasted image shows as a thumbnail in the box`, { onHaiku, thumbs });
            /* Drags over the conversation, a third of the way down the log, far from the message box: the whole page
               takes a drop, as the Claude Code panel does. Shift is held as VS Code wants for a drop into a page in an
               editor tab. VS Code's page around the webview reports each dragover of files to the window, which then
               keeps pointer events from the webview until a real drag ends, so the events made here stop at the
               document, after the page's own listeners. */
            await chat.evaluate((b64) => {
              const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
              const log = document.getElementById('log').getBoundingClientRect();
              const x = Math.round(log.left + log.width / 2), y = Math.round(log.top + log.height / 3);
              const stop = (e) => e.stopPropagation();
              window.testDrag = (type, { shift = true, image = false, uri = '' } = {}) => {
                const dt = new DataTransfer();
                if (image) dt.items.add(new File([bytes], 'dropped.png', { type: 'image/png' }));
                if (uri) dt.setData('application/vnd.code.uri-list', uri);
                const at = document.elementFromPoint(x, y);
                const ev = new DragEvent(type, { dataTransfer: dt, clientX: x, clientY: y, shiftKey: shift, bubbles: true, cancelable: true });
                document.addEventListener(type, stop);
                (at || document.body).dispatchEvent(ev);
                document.removeEventListener(type, stop);
                return { target: at ? (at.id || at.className || at.tagName) : '', inBottom: !!at && !!at.closest('#bottom'), allowed: ev.defaultPrevented };
              };
              window.testCover = () => {
                const c = document.getElementById('dropCover');
                const s = getComputedStyle(c);
                const r = c.getBoundingClientRect();
                const top = document.elementFromPoint(x, y);
                return { shown: !c.hidden && s.display !== 'none', pointer: s.pointerEvents, whole: r.width >= innerWidth - 1 && r.height >= innerHeight - 1,
                  through: !!top && !c.contains(top), label: c.textContent };
              };
            }, solidPng(30, 80, 230).toString('base64'));
            const unheld = await chat.evaluate(() => { window.testDrag('dragenter', { image: true, shift: false }); window.testDrag('dragover', { image: true, shift: false }); return window.testCover(); });
            const covered = await chat.evaluate(() => { window.testDrag('dragenter', { image: true }); window.testDrag('dragover', { image: true }); return window.testCover(); });
            check(!unheld.shown && covered.shown && covered.whole && covered.pointer === 'none' && covered.through && covered.label === 'Drop to attach as context',
              'an image dragged over the page with Shift held covers the whole page with "Drop to attach as context", which lets the pointer through; without Shift VS Code keeps the drag, and nothing covers the page', { unheld, covered });
            await shot('10a-drop-cover', { features: ['drop cover'],
              expect: 'The whole chat tab is covered with VS Code\'s drop colour (a translucent grey in Dark Modern), with no frame around it; in the middle, a small label "Drop to attach as context" in regular weight on a fill a little lighter than the page, with no shadow. Under the cover the conversation and the message box, with its square.png thumbnail, still show.',
              part: '#workbench\\.parts\\.editor' });
            const ends = await chat.evaluate(() => {
              window.testDrag('dragleave', { image: true });
              const left = window.testCover().shown;
              window.testDrag('dragenter', { image: true });
              const again = window.testCover().shown;
              document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 10, clientY: 10 }));
              return { left, again, moved: window.testCover().shown };
            });
            check(!ends.left && ends.again && !ends.moved, 'the cover hides when the drag leaves the window, and at the first pointer move after a cancelled drag', ends);
            const onLog = await chat.evaluate(() => {
              const over = window.testDrag('dragover', { image: true });
              const shown = window.testCover().shown;
              window.testDrag('drop', { image: true });
              return { over, shown, after: window.testCover().shown };
            });
            const dropped = await until(() => chat.evaluate(() => (document.querySelectorAll('#attachments .att-image img').length === 2 ? 2 : 0)), 10000);
            check(!!onLog.over.target && !onLog.over.inBottom && onLog.over.allowed && onLog.shown && !onLog.after && dropped === 2,
              'an image dropped on the conversation is attached to the message, and the cover hides', { onLog, dropped });
            const notesUri = require('url').pathToFileURL(path.join(p.folder, 'notes.txt')).href;
            const fromExplorer = await chat.evaluate((uri) => { const over = window.testDrag('dragover', { uri }); window.testDrag('drop', { uri }); return over; }, notesUri);
            const named = await until(() => chat.evaluate(() => { const v = document.getElementById('input').value; return /(^|\s)@notes\.txt\s/.test(v) ? v : null; }), 10000);
            check(fromExplorer.allowed && !!named, 'a file dragged from the Explorer and dropped on the conversation goes into the box as @notes.txt', { fromExplorer, named, box: await chat.inputValue('#input') });
            await chat.fill('#input', '');
            await chat.evaluate(() => { delete window.testDrag; delete window.testCover; });
            await chat.evaluate(() => { const x = [...document.querySelectorAll('#attachments button[data-remove^="img:"]')].pop(); if (x) x.click(); });
            await until(() => chat.evaluate(() => document.querySelectorAll('#attachments .att-image img').length === 1), 5000);
            await shot('10-pasted-image', { features: ['pasted image'],
              expect: `Inside the message box, above the empty text area, a small chip on a light fill, no taller than a line of text: a blue thumbnail about 24 by 18 pixels, the name square.png in small type and a × button; under the box the model's name ${SEEING.name}, unfilled.`,
              part: '#workbench\\.parts\\.editor' });
            await turn('What colour is this image? Answer with one word and do not use any tool.', '10b');
            const colour = await lastReply();
            const imgChips = await lastUserChips();
            check(/blue/i.test(colour) && imgChips.some((c) => c.kind === 'image'), 'the model answers the colour of the pasted image, and the message shows it had one', { colour, imgChips });
            /* The page draws the picture it sent from its own copy, small, above the message's words, as the Claude Code panel
               draws it. */
            const sentPic = await chat.evaluate(() => {
              const u = [...document.querySelectorAll('#log .msg.user')].pop();
              const att = u && u.querySelector('.user-att');
              const img = att && att.querySelector('.att-card.att-image img.att-img');
              const words = u && u.querySelector('.fold');
              return { thumb: !!img && /^data:image\/png;base64,/.test(img.getAttribute('src') || '') && img.naturalWidth > 0, chip: att ? att.textContent : '',
                above: !!(att && words && att.getBoundingClientRect().bottom <= words.getBoundingClientRect().top + 1) };
            });
            check(sentPic.thumb && sentPic.chip === 'Image' && sentPic.above, 'the sent message shows the image as a small thumbnail and Image above its words', sentPic);
            await pickModel(chat, MODEL);
            await until(() => chat.evaluate((id) => document.getElementById('model').dataset.current === id, MODEL), 15000);

            // 3i. @ lists the workspace's files; the one picked goes with the message.
            await chat.fill('#input', 'What is the code word in @codew');
            const atList = await until(async () => { const l = await menuItems(); return l.includes('codeword.txt') ? l : null; }, 20000);
            check(!!atList, 'typing @ lists the workspace files that match', atList || await menuItems());
            await shot('11-at-menu', { features: ['@ file list'],
              expect: 'Above the message box, which holds "What is the code word in @codew", a list from the box\'s left end, narrower than the box where the page is wide, with codeword.txt highlighted by a thin ring in the theme\'s accent colour round a light fill rather than a solid fill (a file at the top of the folder has no folder written after its name).',
              part: '#workbench\\.parts\\.editor' });
            await chat.press('#input', 'Enter');
            const withFile = await chat.inputValue('#input');
            await chat.type('#input', '? Answer with the code word only and do not use any tool.');
            const beforeFile = await figures();
            await chat.press('#input', 'Enter');
            await waitTurn(beforeFile, '11b');
            const word = await lastReply();
            const fileChips = await lastUserChips();
            const fileWords = await chat.evaluate(() => { const u = [...document.querySelectorAll('#log .msg.user')].pop(); return u ? [...u.querySelectorAll('.bubble .mention-chip')].map((e) => e.textContent) : []; });
            check(withFile === 'What is the code word in @codeword.txt ' && /KIWI-93/.test(word) && fileWords.includes('@codeword.txt') && !fileChips.some((c) => c.name === 'codeword.txt'),
              'picking it puts @codeword.txt in the box, the model answers from that file, and the sent message shows the file as a chip in its words, with no card of its own',
              { withFile, word, fileWords, fileChips });
            await shot('11b-sent-attachments', { features: ['attachments'],
              expect: 'Your two latest messages, each followed by its reply. The first, "What colour is this image? …", has above its words a small grey chip: a blue square thumbnail and "Image". The second, "What is the code word in @codeword.txt ? …", has "@codeword.txt" drawn in its words as a chip in the link colour on a faint blue ground, and no card of its own above or under the words.',
              part: '#workbench\\.parts\\.editor' });

            /* The box is as tall as its text, from one line up to 36% of the page's height for its words and its 11px
               paddings above and below them, past which it scrolls, as the Claude Code panel's box grows. */
            const boxSizes = [];
            for (const text of ['one line', 'line 1\nline 2\nline 3', Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join('\n'), '']) {
              await chat.fill('#input', text);
              boxSizes.push(await chat.evaluate(() => { const b = document.getElementById('input');
                return { height: Math.round(b.getBoundingClientRect().height), scrolls: b.scrollHeight > b.clientHeight + 1, most: Math.round((window.innerHeight * 0.36 + 22) * 10) / 10 }; }));
            }
            check(boxSizes[0].height >= 40 && boxSizes[1].height > boxSizes[0].height && Math.abs(boxSizes[2].height - boxSizes[2].most) <= 1 && boxSizes[2].scrolls && boxSizes[3].height === boxSizes[0].height,
              'the message box is as high with no text as with one line, higher with three, and with thirty as high as 36% of the page and its paddings and scrolling', boxSizes);

            // 3j. A selection in an editor: the page offers it, and it goes with the message.
            const gapBeforeSplit = await logGap();
            const colours = path.join(p.folder, 'colours.txt');
            /* Opened beside the chat without the focus, the editor was never active, so, as in the Claude Code panel,
               neither its file nor its selection goes with a message; once the user is in it, both do. */
            await call('const aside = await vscode.window.showTextDocument(vscode.Uri.file(arg), { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true }); aside.selection = new vscode.Selection(1, 0, 1, 33); return true;', colours);
            await sleep(2000);
            const pillAside = await chat.evaluate(() => { const c = document.getElementById('ctxPill'), b = document.getElementById('addSelection');
              const said = (x) => (x && !x.hidden ? `${x.textContent} ${x.title}` : '');
              return { pill: said(c), button: said(b) }; });
            check(!/colours/.test(pillAside.pill) && !/colours/.test(pillAside.button),
              'an editor opened beside the chat without the focus gives the message neither its file nor its selection', pillAside);
            await call(`const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(${JSON.stringify(colours)}));
              const ed = await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: false });
              ed.selection = new vscode.Selection(1, 0, 1, 33); return true;`);
            /* The button may name the file before the selection's lines reach the page. In the Claude Code panel's new look
               it counts the lines ("1 line selected"), its file and lines in its tooltip. */
            const selLabel = await until(() => chat.evaluate(() => { const b = document.getElementById('addSelection'); return b && !b.hidden && /:\d|lines? selected/.test(b.textContent) ? b.textContent : ''; }), 15000)
              || await chat.evaluate(() => { const b = document.getElementById('addSelection'); return b && !b.hidden ? b.textContent : ''; });
            const selTip = await chat.evaluate(() => { const b = document.getElementById('addSelection'); return b ? b.title : ''; });
            /* With agentTower.chat.attachSelection on, the selection goes with the message by itself; off, the open file does
               instead (agentTower.chat.attachOpenFile is on), and the selection waits to be added. */
            const pillNow = () => chat.evaluate(() => { const c = document.getElementById('ctxPill'), b = document.getElementById('addSelection');
              return c && !c.hidden ? { kind: /ctx-selection/.test(c.className) ? 'selection' : /ctx-file/.test(c.className) ? 'file' : '', goes: c.classList.contains('on'), label: b.textContent } : null; });
            const pillOn = await until(async () => { const v = await pillNow(); return v && v.kind === 'selection' && v.goes ? v : null; }, 10000);
            await setting('agentTower.chat.attachSelection', false);
            const pillOff = await until(async () => { const v = await pillNow(); return v && v.kind === 'file' && v.goes && !/:\d/.test(v.label) ? v : null; }, 10000);
            await setting('agentTower.chat.attachSelection', undefined);
            const pillBack = await until(async () => { const v = await pillNow(); return v && v.kind === 'selection' && v.goes ? v : null; }, 10000);
            check(!!pillOn && !!pillOff && !!pillBack,
              'with agentTower.chat.attachSelection on the selection goes with the message by itself; off, the open file goes instead, and reset the selection goes again', { pillOn, pillOff, pillBack });
            if (selLabel) await chat.click('#addSelection');
            const selChip = await until(() => chat.evaluate(() => [...document.querySelectorAll('#attachments .att-selection')].map((e) => e.textContent).join(' | ')), 10000);
            check(selLabel === '1 line selected' && /^Showing \w+ line 2 of colours\.txt\./.test(selTip || '') && /colours\.txt:2/.test(selChip || ''),
              'with text selected in an editor the page offers it as "1 line selected", its tooltip saying "Showing OpenCode line 2 of colours.txt" as Claude Code\'s panel words it, and adding it shows it in the box', { selLabel, selTip, selChip });
            if (gapBeforeSplit < 40) {
              const gapAfterSplit = await until(async () => { const g = await logGap(); return g < 40 ? g : null; }, 3000);
              check(gapAfterSplit !== null, 'a log at its end stays there when an editor opened beside the chat narrows it', { gapBeforeSplit, now: await logGap() });
            }
            /* With the editor beside it the log is narrow; the pinned copy of your message, like the log's own messages,
               has its time at the start of its first line, so its words start at its left
               edge and wrap under the time. */
            const pinNarrow = await chat.evaluate(() => {
              const p = document.getElementById('pinned');
              if (!p || p.hidden) return null;
              const t = p.querySelector('.time'), pt = p.querySelector('.pinned-text'), x = pt.getBoundingClientRect(), box = p.getBoundingClientRect();
              return { logWidth: document.getElementById('log').clientWidth, timeShown: !!t && t.getClientRects().length > 0,
                first: getComputedStyle(pt, '::before').content, textLeft: Math.round(x.left - box.left), textTop: Math.round(x.top - box.top) };
            });
            if (!pinNarrow) console.log('  note  no pinned copy over a narrow log at 11c, so its narrow layout is not checked');
            else check(!pinNarrow.timeShown && /^".+"$/.test(pinNarrow.first) && drawnLately(pinNarrow.first.slice(1, -1)) && pinNarrow.textLeft <= 20 && pinNarrow.textTop <= 14,
              "over a narrow log the pinned copy of your message has its time at the start of its first line, its words wrapping under it, as the log's own messages do", pinNarrow);
            /* An answered request that wraps puts its answer at the start of a line, where its dot falls in the strip
               the row cuts away left of its text. */
            const permWrap = await chat.evaluate(() => [...document.querySelectorAll('#log .permission.settled')].map((p) => {
              const r = p.querySelector('.perm-result'), t = p.querySelector('.perm-title');
              if (!r || !t || !r.textContent || !r.getClientRects().length) return null;
              const s = getComputedStyle(p), d = getComputedStyle(r, '::before');
              const rr = r.getBoundingClientRect(), textLeft = p.getBoundingClientRect().left + parseFloat(s.paddingLeft);
              return { wrapped: rr.top >= t.getBoundingClientRect().bottom - 1, fromStart: Math.round((rr.left - textLeft) * 10) / 10,
                dot: d.position, dotWidth: parseFloat(d.width), gap: parseFloat(s.columnGap), cut: s.clipPath !== 'none' };
            }).filter(Boolean));
            const wrapped = permWrap.filter((x) => x.wrapped);
            if (!wrapped.length) console.log(`  note  no answered request wraps in the narrow log at 11c (${JSON.stringify(permWrap)}), so its dot there is not checked`);
            else check(wrapped.every((x) => Math.abs(x.fromStart) <= 1 && x.dot === 'absolute' && Math.abs(x.dotWidth - x.gap) <= 0.5 && x.cut),
              'in a narrow log an answered request that wraps starts its next line with the answer, with no dot in front of it', wrapped);
            /* The strip an answered request cuts away lies in its left padding, clear of its first word. */
            const permIn = await chat.evaluate(() => [...document.querySelectorAll('#log .permission.settled')].map((p) => {
              const s = getComputedStyle(p), t = p.querySelector('.perm-title');
              return { pad: parseFloat(s.paddingLeft), strip: parseFloat(s.getPropertyValue('--perm-in')),
                word: t && t.getClientRects().length ? Math.round(t.getBoundingClientRect().left - p.getBoundingClientRect().left) : null, title: t ? t.textContent.slice(0, 30) : '' };
            }));
            if (!permIn.length) console.log('  note  no answered request in the log at 11c, so where its cut strip lies is not checked');
            else check(permIn.every((x) => x.pad === x.strip && (x.word === null || x.word >= x.strip)),
              "an answered request's cut strip lies in its left padding, so the first letter of its title shows", permIn);
            await shot('11c-selection', { features: ['selection button', 'pinned message in a narrow log'],
              expect: 'The editor is split: colours.txt on the right with line 2 selected. In the chat, the row of buttons under the message box has a pill "1 line selected" with a selection icon, and the box holds a chip "Selection colours.txt:2" with a × button. In a narrow chat the pill and the mode pill may be cut short with an ellipsis, such as "1 line s…", and the row stays one row, some buttons showing only their icons or left out. If a copy of your message is pinned at the top of the log, its time is in front of its words, as the messages in the log have theirs. Where an answered permission row too long for the log shows, it goes on with "Allowed once" at the start of the next line, with no dot in front of it and none at the end of the line above; the pinned copy may cover part of it.',
              part: '#workbench\\.parts\\.editor' });
            /* The row of buttons, with the selection pill in it, can wrap at these widths. The side bar is closed meanwhile,
               so that the chat beside the editor is wide enough for the widest box. On a small screen, such as the Windows
               runner's 1024 by 768, the chat is narrower than that even so; the window is then zoomed out two steps
               meanwhile, which gives the page more CSS pixels and leaves the sizes measured in them as they are. */
            const sideShown = await page.evaluate(() => { const s = document.getElementById('workbench.parts.sidebar'); return !!s && s.offsetWidth > 0; });
            if (sideShown) await call('await vscode.commands.executeCommand("workbench.action.closeSidebar"); return true;').catch(() => {});
            const pageWidth = () => chat.evaluate(() => document.documentElement.clientWidth);
            const ROOM = 640;
            const narrowWidth = await pageWidth();
            const zoomed = narrowWidth < ROOM
              ? await call('const v = vscode.workspace.getConfiguration("window").inspect("zoomLevel"); return { level: (v && v.globalValue) || 0 };') : null;
            if (zoomed) {
              console.log(`  note  the chat beside the editor is ${narrowWidth} pixels wide; the window is zoomed out two steps for the widths of the message box`);
              await setting('window.zoomLevel', zoomed.level - 2);
              await until(async () => (await pageWidth()) >= ROOM || null, 10000);
            }
            const sendEnds = [];
            for (const width of [400, 500, 600]) {
              await chat.evaluate((px) => document.body.style.setProperty('--dock', `${px}px`), width);
              await sleep(400);
              sendEnds.push(await chat.evaluate((px) => {
                const at = (el) => el.getBoundingClientRect();
                const box = at(document.getElementById('composer')), tools = at(document.getElementById('tools'));
                const send = at(document.getElementById('send')), mode = at(document.querySelector('.mode-pick:not(.channel-pick)'));
                /* The log beside it: its left padding at the message box's left edge, your last message from there to the
                   log's right padding, as the Claude Code panel lays out a transcript narrower than the page. */
                const page = document.getElementById('middle').clientWidth;
                const dock = at(document.getElementById('dock'));
                const mine = [...document.querySelectorAll('#log .msg.user:not(.queued-msg) .user-box')].filter((b) => b.getClientRects().length).pop();
                return { width: px, box: Math.round(box.width), fromRight: Math.round(box.right - send.right), fromBottom: Math.round(tools.bottom - send.bottom),
                  afterMode: Math.round(send.left - mode.right), rowHeight: Math.round(tools.height), page, dockLeft: Math.round(dock.left),
                  logLeft: parseFloat(getComputedStyle(document.getElementById('log')).paddingLeft),
                  mineLeft: mine ? Math.round(mine.getBoundingClientRect().left) : null, mineToEdge: mine ? Math.round(page - mine.getBoundingClientRect().right) : null,
                  sb: parseFloat(getComputedStyle(document.body).getPropertyValue('--sb')) || 0, rail: !/(^|\s)conversationNavigation(\s|$)/.test(document.body.dataset.off || '') };
              }, width));
            }
            await chat.evaluate(() => document.body.style.removeProperty('--dock'));
            if (zoomed) {
              await setting('window.zoomLevel', zoomed.level || undefined);
              await until(async () => (await pageWidth()) <= narrowWidth + 1 || null, 10000);
            }
            if (sideShown) await call('await vscode.commands.executeCommand("workbench.action.toggleSidebarVisibility"); return true;').catch(() => {});
            check(sendEnds.every((e) => Math.abs(e.box - e.width) <= 4 && e.fromRight <= 8 && e.fromBottom <= 8 && e.afterMode >= 0 && e.afterMode <= 8),
              'in a message box 400, 500 and 600px wide the send button is at the right end of the row of buttons, after the mode pill', sendEnds);
            /* The log ends as far from the page's right side as the box does, as the Claude Code panel's column does, but no
               nearer than the rail's 35px beside the scrollbar while the rail can show. */
            const mineEnd = (e) => Math.max(16, (e.page - e.width) / 2, e.rail ? 35 + e.sb : 0);
            check(sendEnds.every((e) => e.page < e.width + 40 || (Math.abs(e.dockLeft - Math.round((e.page - e.width) / 2)) <= 2 && Math.abs(e.logLeft - (e.page - e.width) / 2) <= 2
              && (e.mineLeft === null || (Math.abs(e.mineLeft - e.logLeft) <= 2 && Math.abs(e.mineToEdge - mineEnd(e)) <= 2)))),
              'with the message box narrower than the page, it is centred, the log starts at its left edge and your message runs from there to as far from the right side as the box ends, or the rail\'s room', sendEnds.map((e) => ({ ...e, mineEnd: mineEnd(e) })));
            await turn('What colour of the day does the attached selection name? One word, no tools.', '11d');
            const dayColour = await lastReply();
            const dayChips = await lastUserChips();
            check(/magenta/i.test(dayColour) && dayChips.some((c) => c.kind === 'selection' && c.name === 'colours.txt' && /(^|· )2$/.test(c.type)),
              'the model answers from the selection sent with the message, and the message shows it had colours.txt line 2', { dayColour, dayChips });
            /* The sent selection's card has the Claude Code panel's eye, Show the text that was sent, which opens the text
               that was sent in an editor named Attachment, and not the file. */
            const eye = await chat.evaluate(() => {
              const u = [...document.querySelectorAll('#log .msg.user')].pop();
              const card = u ? u.querySelector('.att-card.att-selection') : null;
              const e = card ? card.querySelector('.att-sent') : null;
              return e ? { title: e.title, label: e.getAttribute('aria-label'), shown: e.getClientRects().length > 0, inCard: card.getBoundingClientRect().right + 0.5 >= e.getBoundingClientRect().right,
                card: { role: card.getAttribute('role'), tab: card.tabIndex } } : null;
            });
            const attachmentTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => /^Attachment/.test(t.label) && t.input instanceof vscode.TabInputText)
              .map((t) => { const d = vscode.workspace.textDocuments.find((x) => x.uri.toString() === t.input.uri.toString()); return { label: t.label, text: d ? d.getText() : '' }; });`).then((x) => x || [], () => []);
            await chat.click('#log .msg.user >> nth=-1 >> .att-card.att-selection .att-sent', { timeout: 8000 }).catch(() => {});
            const sentShown = await until(async () => { const x = await attachmentTabs(); return x.some((d) => /MAGENTA/.test(d.text)) ? x : null; }, 10000) || await attachmentTabs();
            check(!!eye && eye.title === 'Show the text that was sent' && eye.label === 'Show the text that was sent' && eye.shown && eye.inCard && eye.card.role === 'button' && eye.card.tab === 0
              && sentShown.some((d) => /^Attachment/.test(d.label) && /The colour of the day is MAGENTA\./.test(d.text)),
              "the sent selection's card is a button with the eye at its end (Show the text that was sent), which opens the text that was sent in an editor named Attachment", { eye, sentShown });
            await call(`await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => /^Attachment/.test(t.label))); return true;`).catch(() => {});
            await call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputText && t.input.uri.toString() === vscode.Uri.file(${JSON.stringify(colours)}).toString());
              await vscode.window.tabGroups.close(tabs); return true;`).catch(() => {});

            // 3k. The question tool asks with a form in the page; the answer reaches the model.
            const beforeQuestion = await figures();
            await chat.fill('#input', 'Use the question tool to ask me whether I prefer red or blue (two options). Then reply with only the colour I chose.');
            await chat.press('#input', 'Enter');
            let form = null;
            const qEnd = Date.now() + 120000;
            while (!form && Date.now() < qEnd) {
              for (const b of await chat.$$('button[data-decision="allowOnce"]')) if (await b.isVisible()) { await b.click(); await sleep(500); }
              form = await chat.$('#log .question:not(.settled) input[type="radio"]');
              if (!form) await sleep(500);
            }
            const qWaiting = ((await ext('return api.test.conversations();')) || []).find((x) => x.sessionId === sessionId);
            const listedQ = ((await ext('return api.test.source.listConversations();')) || []).find((x) => x.sessionId === sessionId);
            check(!!form && !!qWaiting && qWaiting.activity === 'waiting' && !!listedQ && !!listedQ.waitingFor && listedQ.waitingFor.kind === 'question',
              "the question tool's form shows in the page, and the conversation waits for an answer to a question", { form: !!form, activity: qWaiting && qWaiting.activity, waitingFor: listedQ && listedQ.waitingFor });
            const askingRow = await chat.evaluate(() => {
              const seen = (e) => !!e && e.getClientRects().length > 0;
              const card = [...document.querySelectorAll('#log .question:not(.settled)')].pop();
              const rows = [...document.querySelectorAll('#log .tool.asking')].filter(seen);
              const r = rows[rows.length - 1];
              const reply = document.querySelector('#log .msg.reply.tl');
              const submit = card && card.querySelector('.q-submit'), other = card && card.querySelector('.q-other');
              return { rows: rows.length, name: r ? r.querySelector('.tool-name').textContent : '', time: r ? r.querySelector('.meta .time').textContent : '',
                above: !!r && !!card && !!(r.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING),
                rest: r ? [r.querySelector('.tool-summary'), r.querySelector('.tool-state'), r.querySelector('.tool-body')].filter(seen).length : -1,
                dot: r ? getComputedStyle(r, '::before').backgroundColor : '', replyDot: reply ? getComputedStyle(reply, '::before').backgroundColor : '',
                mark: r ? (() => { const d = document.createElement('div'); d.style.background = 'var(--cc-waiting-mark)'; r.append(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; })() : '',
                submit: submit ? Math.round(submit.getBoundingClientRect().width) : 0, other: other ? Math.round(other.getBoundingClientRect().width) : 0,
                idle: !!submit && submit.classList.contains('idle') };
            });
            check(askingRow.rows === 1 && askingRow.name === 'Question' && /\d\d:\d\d:\d\d/.test(askingRow.time) && askingRow.above && askingRow.rest === 0
              && !!askingRow.dot && !!askingRow.mark && askingRow.dot === askingRow.mark && askingRow.dot !== askingRow.replyDot && askingRow.idle && askingRow.submit > 0 && askingRow.submit < askingRow.other / 3,
            'while the question waits, the log keeps one row for it, its time and "Question" with the blue dot the Claude Code panel\'s new look gives a call that needs input, above the question box; Submit is a button, not a row as wide as the own-answer box', askingRow);
            const askingGap = await logGap();
            check(askingGap < 2, 'while the question waits, the log stays at its end', { askingGap });
            await shot('12-question', { features: ['question form', 'question row in the log'],
              expect: 'In the log, above the question box, a row with a grey dot, a small grey line with its time, its delay and the figures, then "Question" under it in grey, not in bold, and nothing after it; it is the turn\'s only row, so no line runs down from its dot, as in Claude Code. Above the message box (the plan bar may sit between them), a framed question box: a tab-like heading with the question\'s short name, the question about red or blue, each choice a row with a round button (Red, Blue), an own-answer box as wide as the question box, then a small faded grey Submit button with a Cancel button beside it, and a hint about Esc.',
              part: '#workbench\\.parts\\.editor' });
            if (form) {
              await chat.evaluate(() => {
                const card = [...document.querySelectorAll('#log .question:not(.settled)')].pop();
                const blue = [...card.querySelectorAll('label.q-option')].find((l) => /blue/i.test(l.textContent));
                if (blue) blue.querySelector('input').click();
                card.querySelector('.q-submit').click();
              });
              await waitTurn(beforeQuestion, '12b');
            }
            const chosen = await lastReply();
            const settledQ = await chat.evaluate(() => { const c = [...document.querySelectorAll('#log .question')].pop(); return c ? c.querySelector('.perm-result').textContent : ''; });
            check(/blue/i.test(chosen) && /^Answered: .*Blue/i.test(settledQ), 'after Submit the model gets the answer: it replies with the colour chosen, and the answered question shows the answer', { chosen, settledQ });
            const askedOnce = await chat.evaluate(() => {
              const c = [...document.querySelectorAll('#log .question')].pop();
              const calls = [...document.querySelectorAll('#log .tool')].filter((t) => t.getClientRects().length && /^question$/i.test((t.querySelector('.tool-name') || {}).textContent));
              return { calls: calls.length, asked: c ? c.querySelector('.perm-title .perm-summary').textContent : '', time: c ? c.querySelector('.meta .time').textContent : '' };
            });
            check(askedOnce.calls === 0 && /red|blue/i.test(askedOnce.asked) && /→/.test(askedOnce.time),
              "the question shows once, in place of the question tool's row, which goes once it is answered", askedOnce);
            /* On an OpenCode page the answered question is drawn as on the other pages, as the Claude Code panel draws
               it: "Question" alone on its title line, "Answered" and the arrow that folds the box at the right, and the
               question once, in its box. */
            const answeredLook = await chat.evaluate(() => {
              const c = [...document.querySelectorAll('#log .question.settled')].pop();
              const seen = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
              const asked = c && c.querySelector('.perm-title .perm-summary');
              const result = c && c.querySelector(':scope > .perm-result');
              const box = c && c.querySelector('.q-box');
              const state = c && c.querySelector('.q-state');
              const r = seen(result) ? result.getBoundingClientRect() : null;
              return { asked: seen(asked) ? asked.textContent : '', result: r ? result.textContent : '',
                under: !!r && seen(asked) && r.top >= asked.getBoundingClientRect().bottom - 1 && (!seen(box) || r.bottom <= box.getBoundingClientRect().top + 1),
                stateWords: state ? [...state.children].filter((x) => !x.classList.contains('chev') && seen(x)).map((x) => x.textContent) : null,
                arrow: !!state && seen(state) && seen(state.querySelector('.chev')) };
            });
            check(!answeredLook.asked && !answeredLook.result && Array.isArray(answeredLook.stateWords) && answeredLook.stateWords.join('|') === 'Answered' && answeredLook.arrow,
              'the answered question shows no question after "Question" and no "Answered: " line under its title, the question being in its box; its fold button says "Answered" with its arrow, as on the other pages', answeredLook);
            /* The answered question's row ends with its box, the form and Show all options in it, so the reply sits as
               far below that as below an open call's box. */
            const formGap = await chat.evaluate(() => {
              const c = [...document.querySelectorAll('#log .question.settled')].pop();
              let n = c && c.nextElementSibling;
              while (n && !n.getClientRects().length) n = n.nextElementSibling;
              const all = c && c.querySelector('.q-show-all');
              const end = (c && c.querySelector('.q-box')) || (all && !all.hidden && all.getClientRects().length ? all : c && c.querySelector('.q-form'));
              return n && n.classList.contains('tl') ? { next: n.classList.contains('reply') ? 'reply' : 'row', end: end.className, codex: document.body.dataset.agent === 'Codex',
                gap: n.getBoundingClientRect().top + (parseFloat(getComputedStyle(n, '::before').top) || 0) + 3.5 - end.getBoundingClientRect().bottom } : null;
            });
            /* The same distances as under an open call's box: on a Codex page 50.5px for a reply's dot and 34.5px for
               another row's, on the other pages 45px and 24.1px. */
            const formWant = !formGap ? 0 : formGap.codex ? (formGap.next === 'reply' ? 50.5 : 34.5) : (formGap.next === 'reply' ? 45 : 24.1);
            if (!formGap) console.log('  note  no row follows the answered question, so the gap below its form is not checked');
            else check(Math.abs(formGap.gap - formWant) <= 1.5,
              "below the answered question's box, the next reply's dot and another row's are as far down as below an open call's box", formGap);
            const answeredGap = await logGap();
            check(answeredGap < 2, 'once the question is answered, the log is at its end and shows the reply', { answeredGap });
            await shot('12b-answered', { features: ['question answered'],
              expect: 'The answered question appears once in the log, with no question tool row above it: its time on a line of its own (a start and an end time) with the figures after it, then "Question" in the text\'s own weight followed by the question about red or blue in grey and, at the right end of that line, a small grey down chevron with no word beside it; under that line a small grey line "Answered: " and the colour picked (Blue); under that a box on a slightly lighter fill, without a frame, holding the question about red or blue and both choices, Red faded with an empty round button and Blue with a filled blue one, neither in bold (with only one choice left out every choice shows, so there is no "Show all options"); no answer buttons; below it the reply "Blue" (or "blue"), its first line starting with its time and the figures in small grey type, and Copy and Bookmark under it.',
              part: '#workbench\\.parts\\.editor' });
          } catch (e) { await stopped(e); }

          if (await step('documents')) try {
            // 3h2. PDF and text files dropped on the page go with the message as chips of their names, where the agent
            // takes them: a file of no listed type when its start reads as text, and an empty or a binary file is named
            // in a banner at the top of the box in Claude Code's words, as Claude Code's panel shows it. Attach file
            // leaves out a zip file with the same banner, and sending the message takes the banner away. The fake backend
            // answers with what each file holds, a real model (Claude Haiku 4.5, which reads PDF files) with the code
            // words in them. A page whose agent takes no PDF or text files, as a Claude Code or Codex conversation's
            // until its engine says so, refuses both and says that only images work; the banner's × closes it, and the
            // next files left out bring it back.
            const docs = [
              { name: 'report.pdf', type: 'application/pdf', data: onePagePdf('The PDF code word is MANGO-42.').toString('base64') },
              { name: 'notes.md', type: 'text/markdown', data: Buffer.from('The text code word is KIWI-17.\n').toString('base64') },
              { name: 'NOTES', type: '', data: Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Plain notes, no extension.\n', 'utf16le')]).toString('base64') },
              { name: 'blob.bin', type: 'application/octet-stream', data: Buffer.from([0, 1, 2, 0xff, 0]).toString('base64') },
              { name: 'empty.txt', type: 'text/plain', data: '' },
            ];
            const dropDocs = (frame, list) => frame.evaluate((files) => {
              const dt = new DataTransfer();
              for (const f of files) dt.items.add(new File([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], f.name, { type: f.type }));
              const log = document.getElementById('log').getBoundingClientRect();
              const x = Math.round(log.left + log.width / 2), y = Math.round(log.top + log.height / 3);
              const at = document.elementFromPoint(x, y) || document.body;
              const stop = (e) => e.stopPropagation();
              let taken = false;
              for (const type of ['dragover', 'drop']) {
                const ev = new DragEvent(type, { dataTransfer: dt, clientX: x, clientY: y, shiftKey: true, bubbles: true, cancelable: true });
                document.addEventListener(type, stop);
                at.dispatchEvent(ev);
                document.removeEventListener(type, stop);
                taken = taken || ev.defaultPrevented;
              }
              return taken;
            }, list);
            /* The banner at the top of the message box that names the files left out: '' while it is hidden, or while
               the line over the box shows a note instead. */
            const boxNote = (frame) => frame.evaluate(() => {
              const b = document.querySelector('#composer > .att-banner');
              const n = document.getElementById('note');
              return b && !b.hidden && (!n || n.hidden || !n.textContent) ? b.querySelector('.att-banner-text').textContent : '';
            });
            /* Where the banner sits in the box and what it holds besides its words. */
            const bannerPlace = (frame) => frame.evaluate(() => {
              const b = document.querySelector('#composer > .att-banner');
              if (!b || b.hidden) return null;
              const box = document.getElementById('composer').getBoundingClientRect();
              const r = b.getBoundingClientRect();
              const x = b.querySelector('.att-banner-close');
              return { first: b === b.parentElement.firstElementChild, top: Math.round(r.top - box.top), left: Math.round(r.left - box.left),
                right: Math.round(box.right - r.right), sign: !!b.querySelector('.codicon-error'), close: x ? x.getAttribute('aria-label') : '',
                head: (b.querySelector('.att-banner-head') || {}).textContent || '' };
            });
            const SEEING = real ? { id: HAIKU, name: 'Claude Haiku 4.5' } : { id: 'fake/fake-large', name: 'Fake Large' };
            await pickModel(chat, SEEING.id);
            await until(() => chat.evaluate((id) => document.getElementById('model').dataset.current === id, SEEING.id), 15000);
            await chat.fill('#input', '');
            const took = await dropDocs(chat, docs);
            const chips = await until(() => chat.evaluate(() => { const c = [...document.querySelectorAll('#attachments .att-document .att-name')].map((e) => e.textContent); return c.length >= 3 ? c : null; }), 10000);
            const said = await until(() => boxNote(chat), 5000);
            check(took && JSON.stringify(chips) === JSON.stringify(['report.pdf', 'notes.md', 'NOTES'])
              && said === 'Couldn’t attach empty.txt because it’s empty. Add content and try again. Couldn’t attach blob.bin. Only PNG, JPG, GIF, WebP, PDF, and common text files work. You can use @ for a file in this project, or type its full path.',
            'a PDF, a Markdown file and a text file of no extension dropped on the page are chips in the box, and the banner over them names the empty and the binary file in Claude Code\'s words',
            { took, chips, said });
            const place = await bannerPlace(chat);
            check(!!place && place.first && place.top <= 2 && place.left <= 2 && place.right <= 2 && place.sign && place.close === 'Dismiss error'
              && place.head === 'Couldn’t attach empty.txt because it’s empty. ',
            'the banner is across the top of the message box, with an error sign, its first sentence brighter and a × named Dismiss error, as on Claude Code\'s panel', place);
            await shot('10d-documents', { features: ['attached documents'],
              expect: 'At the top inside the message box, across its full width and over a thin line, a banner on a dark red tint: a red circled × at its left, then in small type "Couldn’t attach empty.txt because it’s empty. Add content and try again. Couldn’t attach blob.bin. Only PNG, JPG, GIF, WebP, PDF, and common text files work. You can use @ for a file in this project, or type its full path.", its first sentence a little brighter than the rest, wrapping onto a second line where the box is narrow, and a grey × at its right end. Under the banner, above the empty text area, three small chips on a light fill, each a grey file icon, a name in small type and a × button: report.pdf, notes.md and NOTES. Nothing above the box.',
              part: '#workbench\\.parts\\.editor' });
            /* Attach file, in VS Code's own file dialog for the step, picks a file of a type no agent takes. */
            const pickDir = path.join(path.dirname(p.folder), 'picked');
            fs.mkdirSync(pickDir, { recursive: true });
            const zipFile = path.join(pickDir, 'bundle.zip');
            fs.writeFileSync(zipFile, Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0xff, 0x00, 0x01]));
            await call('await vscode.workspace.getConfiguration("files").update("simpleDialog.enable", true, vscode.ConfigurationTarget.Global); return true;');
            await chat.click('#attach');
            await chat.locator('#menu .menu-item', { hasText: 'Attach file' }).first().click();
            const dialogBox = page.locator('.quick-input-widget input.input').first();
            const opened = await dialogBox.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false);
            if (opened) {
              await dialogBox.fill(zipFile);
              await sleep(600);
              await dialogBox.press('Enter');
            }
            const pickedNote = await until(async () => { const t = await boxNote(chat); return /bundle\.zip/.test(t) ? t : null; }, 8000);
            const pickedBox = await chat.evaluate(() => document.getElementById('input').value);
            const pickedChips = await chat.evaluate(() => document.querySelectorAll('#attachments .att-document').length);
            check(opened && pickedNote === 'Couldn’t attach bundle.zip. Only PNG, JPG, GIF, WebP, PDF, and common text files work. You can use @ for a file in this project, or type its full path.'
              && !pickedBox.includes('@') && pickedChips === 3,
            'Attach file leaves out a zip file as Claude Code\'s panel does: the banner names it in place of the drop\'s note, and no @ reference goes into the box', { opened, pickedNote, pickedBox, pickedChips });
            await shot('10d2-attach-refused', { features: ['attached documents'],
              expect: 'The same message box: the banner at its top now reads "Couldn’t attach bundle.zip. Only PNG, JPG, GIF, WebP, PDF, and common text files work. You can use @ for a file in this project, or type its full path.", its first sentence brighter, with the red circled × and the grey ×; the three chips report.pdf, notes.md and NOTES stay under it, and the text area is empty, with no @ in it.',
              part: '#workbench\\.parts\\.editor' });
            await call('await vscode.workspace.getConfiguration("files").update("simpleDialog.enable", undefined, vscode.ConfigurationTarget.Global); return true;');
            documentsSent = real ? 'Reply with the code word in report.pdf and the one in notes.md, separated by a space, and nothing else. Do not use any tool.'
              : 'What do the attached files say?';
            await turn(documentsSent, '10e');
            const read = await lastReply();
            const docCards = await lastUserChips();
            const left = await chat.evaluate(() => document.querySelectorAll('#attachments .att-document').length);
            const bannerLeft = await chat.evaluate(() => { const b = document.querySelector('#composer > .att-banner'); return !!b && !b.hidden; });
            check((real ? /MANGO-42/.test(read) && /KIWI-17/.test(read)
              : /report\.pdf is a PDF of \d+ bytes/.test(read) && /notes\.md reads: The text code word is KIWI-17\./.test(read) && /NOTES reads: Plain notes, no extension\./.test(read))
              && JSON.stringify(docCards.map((c) => [c.kind, c.name])) === JSON.stringify([['document', 'report.pdf'], ['document', 'notes.md'], ['document', 'NOTES']]) && left === 0 && !bannerLeft,
            'the files go with the message: the answer reads them, the sent message has a card of each name, and the box is empty again, its banner gone', { read, docCards, left, bannerLeft });
            await shot('10e-sent-documents', { features: ['attached documents'],
              expect: 'The last message has three small cards above its words, each a file icon and a name: report.pdf, notes.md and NOTES; under it the reply, which names what the files hold (on a real model the two code words MANGO-42 and KIWI-17). The message box has no chip and no banner at its top.',
              part: '#workbench\\.parts\\.editor' });
            /* OpenCode takes at most 7 MB of files and images in a message together (src/opencode/index.js
               MAX_MESSAGE_BYTES): a file that would go past that is left out, the banner saying why, and the box keeps
               none of it. */
            const bigDoc = { name: 'big.txt', type: 'text/plain', data: Buffer.alloc(7 * 1024 * 1024 + 1, 0x61).toString('base64') };
            await dropDocs(chat, [bigDoc]);
            const tooBig = await until(async () => { const t = await boxNote(chat); return /big\.txt/.test(t) ? t : null; }, 8000);
            const bigChips = await chat.evaluate(() => document.querySelectorAll('#attachments .att-document').length);
            check(tooBig === 'Couldn’t attach big.txt because a message’s files and images can be at most 7 MB together for OpenCode, which loses the connection to its server on a larger one.'
              && bigChips === 0, 'a file that takes the message past the 7 MB of files and images OpenCode takes is left out, and the banner says why', { tooBig, bigChips });
            await chat.click('#composer > .att-banner .att-banner-close').catch(() => {});
            await pickModel(chat, MODEL);
            await until(() => chat.evaluate((id) => document.getElementById('model').dataset.current === id, MODEL), 15000);
            /* A page whose agent takes images only: the caps of a Claude Code conversation's until its engine takes PDF and
               text files, posted to a conversation of its own, as the extension posts them. */
            await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
            await sleep(1500);
            const bare = await frameWith(page, '#input', 20000);
            if (check(!!bare, 'a new conversation opens for a page that takes images only')) {
              await bare.evaluate(() => window.postMessage({ type: 'caps', images: true, files: true, selection: true, now: Date.now() }, '*'));
              await sleep(300);
              const tookBare = await dropDocs(bare, docs.slice(0, 2));
              const refused = await until(() => boxNote(bare), 5000);
              const none = await bare.evaluate(() => document.querySelectorAll('#attachments .att-document').length);
              check(tookBare && none === 0 && refused === 'Couldn’t attach report.pdf, notes.md. Only PNG, JPG, GIF, and WebP files work. You can use @ for a file in this project, or type its full path.',
                'where the agent takes no PDF or text files, both are refused, and the banner lists only the images that work', { tookBare, none, refused });
              await shot('10f-documents-refused', { features: ['attached documents'],
                expect: 'A new conversation\'s empty page; the message box has no chip, and at its top the red-tinted banner with its red circled × and grey ×: "Couldn’t attach report.pdf, notes.md. Only PNG, JPG, GIF, and WebP files work. You can use @ for a file in this project, or type its full path.", its first sentence brighter.',
                part: '#workbench\\.parts\\.editor' });
              await bare.click('#composer > .att-banner .att-banner-close');
              const closed = await until(async () => ((await boxNote(bare)) === '' ? true : null), 3000);
              await dropDocs(bare, docs.slice(0, 2));
              const back = await until(() => boxNote(bare), 5000);
              check(closed === true && back === refused, 'the banner\'s × closes it, and the next files left out bring it back', { closed, back });
              await call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;').catch(() => {});
              await sleep(800);
            }
          } catch (e) { await stopped(e); }

          if (await step('rename')) try {
            // 3l. Rename from the chat tab's menu: the tab, the page, the Conversations list, Agent Tower and OpenCode all show the
            // new title.
            const NEW_TITLE = 'Renamed by the window test';
            /* Its tab shows it shortened as Claude Code's panel shortens a title (agenttower-source.js tabTitle). */
            const NEW_TAB = NEW_TITLE.length > 25 ? `${NEW_TITLE.slice(0, 24)}\u2026` : NEW_TITLE;
            const r = await viaUi('agentTower.chat.renameConversation', async () => renameFromTab((await tabOf(sessionId) || {}).label || '', NEW_TITLE, () => shot('13-tab-menu', { features: ['rename from the tab'], expect: 'The context menu of the chat tab is open; among its entries is "Rename Conversation".' })));
            const renamed = await until(async () => {
              const t = await tabOf(sessionId);
              const pageTitle = await chat.evaluate(() => document.title);
              const rows = (await ext('return api.test.sessions();')) || [];
              const apRows = (await ext('return api.test.source.listConversations();')) || [];
              const inOc = recorded();
              const out = { tab: t && t.label, pageTitle, list: (rows.find((x) => x.id === sessionId) || {}).title,
                agentTower: (apRows.find((x) => x.sessionId === sessionId) || {}).title, opencode: inOc && inOc.title };
              return out.tab === NEW_TAB && Object.entries(out).every(([k, v]) => k === 'tab' || v === NEW_TITLE) ? out : null;
            }, 20000);
            check(r.renamed && !!renamed, "Rename in the chat tab's menu renames the conversation: the tab, the page, the Conversations list, Agent Tower's list and OpenCode's own record follow", { r, renamed });
            let titleRecord = null;
            try { titleRecord = JSON.parse(fs.readFileSync(path.join(plansDir, `${sessionId}.title.json`), 'utf8')); } catch (_) { /* none */ }
            check(!!titleRecord && titleRecord.format === 1 && titleRecord.title === NEW_TITLE && titleRecord.by === 'user' && titleRecord.at > 0,
              'the rename is recorded beside the plan as set by the user', titleRecord);
            const gapBeforePanel = await logGap();
            await call('await vscode.commands.executeCommand("agentTower.conversations.focus"); return true;').catch(() => {});
            const apView = await until(() => page.evaluate((t) => { const e = document.getElementById('workbench.parts.panel'); return !!e && e.textContent.includes(t); }, NEW_TITLE), 30000);
            check(apView, "Agent Tower's Conversations view shows the new title");
            if (gapBeforePanel < 40) {
              const gapAfterPanel = await until(async () => { const g = await logGap(); return g < 40 ? g : null; }, 3000);
              check(gapAfterPanel !== null, 'a log at its end stays there when the bottom panel opens under the chat', { gapBeforePanel, now: await logGap() });
            }
            await shot('13b-renamed', { features: ['renamed conversation'],
              expect: `The chat tab reads "${NEW_TAB}"; the panel below shows Agent Tower's Conversations view with a row "${NEW_TITLE}".` });
            await call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});

            // 3m. While it waits for an approval, a delivery through the source is refused with the reason; when the turn
            // ends, the latest reply is written beside the plan.
            let refused = null;
            const askText = 'Run the command `echo waiting-check` with the shell tool, then reply with only the word done.';
            const beforeAsk = await figures();
            await chat.fill('#input', askText);
            await chat.press('#input', 'Enter');
            /* Sent before waitTurn, which answers the request the moment it sees it. A model may think for minutes first. */
            const asked = await until(async () => {
              for (const b of await chat.$$('button[data-decision="allowOnce"]')) if (await b.isVisible()) return true;
              return null;
            }, 300000, 200);
            if (asked) refused = await ext('return api.test.source.deliverAnswer(arg, "a message from the steward", { deliveryId: "window-test-1" });', sessionId);
            await waitTurn(beforeAsk, '14');
            check(!!refused && refused.outcome === 'notReceived' && /^\S+ is waiting for approval in its window$/.test(refused.reason || ''),
              "while the conversation waits for an approval, the source's deliverAnswer refuses the message and names what it waits for", refused);
            const replyFile = path.join(plansDir, `${sessionId}.reply.json`);
            let latest = null;
            try { latest = JSON.parse(fs.readFileSync(replyFile, 'utf8')); } catch (_) { /* none */ }
            check(!!latest && latest.format === 1 && latest.said.length > 0 && latest.said[latest.said.length - 1].text === askText && /done/i.test(latest.reply)
              && !/a message from the steward/.test(JSON.stringify(latest)),
            'when the turn ends, the latest reply is written beside the plan: the message just sent and the reply to it, and not the refused one', { latest, shown: await lastReply() });

            // 3m2. A message delivered through the source while the user has typed text and not sent it.
            const draft = 'A note the user has typed but not sent';
            await chat.fill('#input', draft);
            const beforeDraft = await figures();
            const withDraft = await ext('return api.test.source.deliverAnswer(arg, "Reply with only the word four.", { deliveryId: "window-test-draft" });', sessionId);
            await waitTurn(beforeDraft, '14b');
            const kept = await chat.inputValue('#input');
            check(!!withDraft && withDraft.outcome === 'submitted' && (await figures()) > beforeDraft && kept === draft,
              'a message delivered through the source while the user has typed something runs as its own turn and leaves the message box as it was', { withDraft, kept });
            await chat.fill('#input', '');

            // 3n. A reply in a tab not in front: a bell after its title, gone once the tab comes to the front.
            await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");');
            const secondId = await until(async () => {
              const u = await call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? "agenttowerchat-session:/" + t.input.uri.path.split("/")[1] : null;');
              return u && u !== `agenttowerchat-session:/${sessionId}` ? u.replace(/^agenttowerchat-session:\//, '') : null;
            }, 30000);
            const delivered = await ext('return api.test.source.deliverAnswer(arg, "Reply with only the word five.", { deliveryId: "window-test-2" });', sessionId);
            const unread = await until(async () => {
              const sn = await ext('return api.test.snapshot(arg);', sessionId);
              const t = await tabOf(sessionId);
              return sn && sn.activity === 'stopped' && sn.unseen && t && t.label.endsWith('\u{1F514}') ? { label: t.label, active: t.active } : null;
            }, 180000);
            const apUnseen = ((await ext('return api.test.source.listConversations();')) || []).find((x) => x.sessionId === sessionId);
            check(!!secondId && !!delivered && delivered.outcome === 'submitted' && !!unread && !unread.active && !!apUnseen && apUnseen.unseen === true,
              'a reply in a tab not in front puts a bell after its title, and Agent Tower hears it is unseen', { secondId, delivered, unread, apUnseen });
            await shot('15-unread-envelope', { features: ['unread envelope', 'tab state dot'],
              expect: `Two chat tabs, each with the OpenCode mark as its icon and no dot (neither conversation is working or waiting): the one in front is a new, empty conversation; the other reads "${NEW_TAB} 🔔", the bell after its title. The mark is an upright rectangular frame, fainter in the lower half inside.`,
              part: '#workbench\\.parts\\.editor' });
            const all = (await ext('return api.test.source.listAllConversations();')) || [];
            let windowFile = null;
            try { windowFile = JSON.parse(fs.readFileSync(await ext('return api.test.windowFile;'), 'utf8')); } catch (_) { /* none */ }
            check(all.some((c) => c.sessionId === sessionId) && all.some((c) => c.sessionId === secondId) && !!windowFile && windowFile.conversations.some((c) => c.sessionId === sessionId),
              "listAllConversations gives both conversations, and this window's file holds them for the other windows",
              { all: all.map((c) => c.sessionId), file: windowFile && windowFile.conversations.map((c) => c.sessionId) });
            await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', sessionId);
            const seen = await until(async () => { const t = await tabOf(sessionId); return t && t.active && t.label === NEW_TAB ? t : null; }, 15000);
            check(!!seen, 'once that tab comes to the front, the bell is gone', seen || await tabOf(sessionId));
            await call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.uri.path.split("/")[1] === arg);
              await vscode.window.tabGroups.close(tabs); return true;`, secondId).catch(() => {});
            await sleep(1000);
            chat = await frameWith(page, '#input', 30000);
            await shot('15b-envelope-gone', { features: ['unread envelope'],
              expect: `One chat tab, "${NEW_TAB}", in front with no bell; its page ends with the reply "five".`,
              part: '#workbench\\.parts\\.editor' });
          } catch (e) { await stopped(e); }

          if (await step('rewind')) try {
            // 3o. A permission request answered from its diff's title bar; step 3p rewinds the files this turn changes.
            const notes = path.join(p.folder, 'notes.txt');
            const rewound = path.join(p.folder, 'rewind-me.txt');
            const REWIND_TEXT = 'Use the write tool to create a file named rewind-me.txt containing exactly v1, then use the edit tool to change notes.txt so that it contains exactly: Changed notes. Then reply with only the word done.';
            const beforeEdit = await figures();
            await chat.fill('#input', REWIND_TEXT);
            await chat.press('#input', 'Enter');
            let titled = null, viaTitle = false, busyMenu = null;
            await waitTurn(beforeEdit, '16', async () => {
              if (titled) return;
              const card = await chat.$('#log .permission:not(.settled) button.diff:not([hidden])');
              if (!card) return;
              /* While the turn waits, an earlier message's Fork or rewind menu holds only what does not take the
                 conversation back, as in the Claude Code panel: on OpenCode the fork from it alone, and no button where
                 the fork is not offered either. */
              busyMenu = await chat.evaluate((t) => {
                const msg = [...document.querySelectorAll('#log .msg.user')].reverse().find((m) => m.querySelector('.bubble').textContent !== t);
                const b = msg && msg.querySelector('button.msg-actions');
                if (!b || b.hidden) return { shown: false, acts: [] };
                b.click();
                const acts = [...document.querySelectorAll('.msg-menu:not([hidden]) .menu-item')].map((r) => r.dataset.act);
                b.click();
                return { shown: true, acts, closed: !document.querySelector('.msg-menu:not([hidden])') };
              }, REWIND_TEXT);
              titled = 'opened';
              await card.click();
              await focusDiff();
              const allow = await page.waitForSelector('.editor-actions [aria-label="Allow Once"]', { timeout: 15000 }).catch(() => null);
              if (!allow) return;
              const bar = await until(async () => { const l = await diffBarActions(); return answersFirst(l) ? l : null; }, 5000) || await diffBarActions();
              check(answersFirst(bar), "the request's diff shows Allow Once, Allow in This Project and Deny in its title bar, before Agent Tower's own buttons, none of them in its ... menu", bar);
              await shot('16-diff-title-bar', { features: ['diff title bar answers'],
                expect: 'A diff editor "… (proposed change)" for rewind-me.txt or notes.txt is open in a group to the right of the conversation; at the right end of its tab row a check, a double check and a cross icon (Allow Once, Allow in This Project, Deny) come first, before Agent Tower\'s other buttons and the usual editor actions.' });
              /* VS Code redraws the title bar as context keys change, so the button is looked up at the moment it is clicked. */
              await viaUi('agentTower.chat.diffAllowOnce', () => page.locator('.editor-actions [aria-label=\"Allow Once\"]').first().click());
              viaTitle = await until(() => call('return !vscode.window.tabGroups.all.flatMap((g) => g.tabs).some((t) => /proposed change/.test(t.label));'), 10000);
              /* The chat page was hidden behind the diff, so VS Code drew it again when the diff closed. */
              chat = await frameWith(page, '#input', 30000);
              titled = 'answered';
            });
            const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return null; } };
            const settledWords = await chat.evaluate(() => [...document.querySelectorAll('#log .permission .perm-result')].map((e) => e.textContent).filter(Boolean));
            check(titled === 'answered' && viaTitle && settledWords.includes('Allowed once'), "Allow Once in a diff's title bar answers the request it shows, and the diff closes", { titled, viaTitle, settledWords });
            check(!!busyMenu && (busyMenu.shown ? JSON.stringify(busyMenu.acts) === '["fork"]' && busyMenu.closed : !busyMenu.acts.length),
              'while the turn waits an earlier message offers no rewind of the conversation: its Fork or rewind menu has Fork session from here alone, or there is no menu', busyMenu);
            const endGap = () => chat.evaluate(() => { const l = document.getElementById('log'); return l.scrollHeight - l.scrollTop - l.clientHeight; }).catch(() => null);
            const atEnd = await until(async () => { const g = await endGap(); return g !== null && g < 40 ? { gap: g } : null; }, 5000);
            check(!!atEnd, 'the diff hid the page while the turn went on, and once it shows again the log still follows the turn to its last row', atEnd || { gap: await endGap() });
            check(read(rewound) === 'v1' && /^Changed notes\.?\s*$/.test(read(notes) || ''), 'the turn wrote rewind-me.txt and changed notes.txt', { rewound: read(rewound), notes: read(notes) });

            // 3p. Rewind to before that message, as OpenCode's own message actions offer it: Rewind to here asks whether
            // the code goes back with the conversation, listing the files while they stay as the turn left them, and is
            // cancelled first, then confirmed; then the request is sent again, and Rewind session to here takes back the
            // conversation alone without asking, as OpenCode's Revert (keep files) does. In the Claude Code panel's new
            // look these are rows of the message's Fork or rewind menu.
            /* The acts of the message's menu, opened; null when it has no menu. */
            const openMenu = () => chat.evaluate((t) => {
              const msg = [...document.querySelectorAll('#log .msg.user')].reverse().find((m) => m.querySelector('.bubble').textContent === t);
              const b = msg && msg.querySelector('button.msg-actions');
              if (!b || b.hidden) return null;
              if (!document.querySelector('.msg-menu:not([hidden])')) b.click();
              return [...document.querySelectorAll('.msg-menu:not([hidden]) .menu-item')].map((r) => r.dataset.act);
            }, REWIND_TEXT);
            const pickRow = (act) => chat.evaluate((a) => {
              const row = [...document.querySelectorAll('.msg-menu:not([hidden]) .menu-item')].find((r) => r.dataset.act === a);
              if (row) row.click();
              return !!row;
            }, act);
            const rewindOn = async (act) => (await openMenu()) !== null && pickRow(act);
            /* The rewind asks in a box at the top of the page, as the Claude Code panel's new look asks, its choices a
               list and its answers numbered rows. */
            const dialog = () => chat.evaluate(() => { const d = document.querySelector('.page-ask'); return d ? d.textContent : ''; });
            const askedChoices = () => chat.evaluate(() => [...document.querySelectorAll('.page-ask .ask-choice')].map((c) => `${c.dataset.label}${c.classList.contains('picked') ? ' (picked)' : ''}`));
            const clickDialog = (label) => chat.evaluate((l) => {
              const row = [...document.querySelectorAll('.page-ask .ask-answer')].find((r) => r.querySelector('.ask-label').textContent === l);
              if (row) row.click();
              return !!row;
            }, label);
            const asTheTurnLeftThem = () => read(rewound) === 'v1' && /^Changed notes\.?\s*$/.test(read(notes) || '');
            const storedTexts = () => {
              if (!real) return gapCi.fakeUserTexts(p.agentHome, sessionId);
              const exported = cp.spawnSync(OPENCODE, ['session', 'export', sessionId, '--standalone'], { env: { ...process.env, ...xdgEnv, OPENCODE_DISABLE_AUTOUPDATE: '1' }, encoding: 'utf8', timeout: 60000, maxBuffer: 64 << 20 });
              try { return JSON.parse(exported.stdout).messages.filter((m) => m.type === 'user').map((m) => m.text); } catch (_) { return null; }
            };
            const menuRows = await openMenu();
            check(!!menuRows && JSON.stringify(menuRows.filter((a) => a !== 'fork')) === '["rewind","rewind-session"]',
              "once the turn ends the message's Fork or rewind menu has Rewind to here, then Rewind session to here, as OpenCode lists Revert, then Revert (keep files)", menuRows);
            const sessionTip = await chat.evaluate(() => { const r = document.querySelector('.msg-menu .menu-item[data-act="rewind-session"]'); return r ? r.title : null; });
            check(sessionTip === 'Takes the conversation back to before this message without asking: your message goes back into the message box, and the files stay as they are.',
              'pointing at Rewind session to here says it goes back at once and leaves the files', sessionTip);
            await shot('17a-rewind-menu', { features: ['rewind menu'],
              expect: 'Under the user message "Use the write tool to create a file named rewind-me.txt…" its Fork or rewind menu is open: Rewind to here, then Rewind session to here, with Fork session from here and a line over them where the conversation forks from a message.',
              part: '#workbench\\.parts\\.editor' });
            /* When each file was last written: listing them must not write them, as a staging and its undoing would. */
            const written = () => [rewound, notes].map((f) => { try { return fs.statSync(f).mtimeMs; } catch (_) { return null; } });
            const writtenBefore = written();
            await pickRow('rewind');
            const asking = await until(dialog, 30000);
            const choices = asking ? await askedChoices() : [];
            const midway = { rewound: read(rewound), notes: read(notes), written: written(), writtenBefore };
            check(!!asking && /^Rewind/.test(asking) && JSON.stringify(choices) === '["Code and conversation (picked)","Conversation only"]' && /2 files will go back to how they were before this message/.test(asking) && /rewind-me\.txt/.test(asking) && /notes\.txt/.test(asking),
              'Rewind to here asks first, with the choices Code and conversation (picked) and Conversation only, listing the files that go back', { asking, choices, midway });
            check(asTheTurnLeftThem() && JSON.stringify(midway.written) === JSON.stringify(writtenBefore), 'while it asks nothing writes the files: they are as the turn left them, last written when it wrote them', midway);
            await shot('17-rewind-confirm', { features: ['rewind confirmation'],
              expect: 'A raised box at the top of the chat page, over the log: "Rewind" in bold and the message it is about quoted under it; a list of two choices, "Code and conversation" (picked, with a check) and "Conversation only", each with its words under it; then the line "2 files will go back to how they were before this message:", rewind-me.txt and notes.txt in a block under it, and a warning that these files are replaced or deleted; then the numbered rows 1 Rewind (filled) and 2 Cancel.' });
            if (asking) await clickDialog('Cancel');
            const closed = await until(async () => !(await dialog()), 10000);
            const stillThere = await chat.evaluate((t) => [...document.querySelectorAll('#log .msg.user .bubble')].some((b) => b.textContent === t), REWIND_TEXT);
            check(closed && asTheTurnLeftThem() && JSON.stringify(written()) === JSON.stringify(writtenBefore) && stillThere, 'Cancel leaves the files as the turn left them, unwritten, and the conversation is unchanged',
              { closed, stillThere, files: { rewound: read(rewound), notes: read(notes), written: written(), writtenBefore } });
            await sleep(1000);
            await rewindOn('rewind');
            const again = await until(dialog, 30000);
            if (again) await clickDialog('Rewind');
            let lastSeen = null;
            const after = await until(async () => {
              const gone = await chat.evaluate((t) => ![...document.querySelectorAll('#log .msg.user .bubble')].some((b) => b.textContent === t), REWIND_TEXT);
              const box = await chat.inputValue('#input');
              lastSeen = { gone, box };
              return gone && read(rewound) === null && read(notes) === 'Some notes.\n' && box === REWIND_TEXT ? { box } : null;
            }, 30000);
            const stored = storedTexts();
            check(!!after && after.box === REWIND_TEXT && !!stored && !stored.includes(REWIND_TEXT) && stored.length > 0,
              'after Rewind with Code and conversation the files are as before the message, the page and OpenCode no longer have it, and its text is back in the box', { after, lastSeen, stored: stored && stored.slice(-3), files: { rewound: read(rewound), notes: read(notes) } });
            const rewoundFigures = await chat.evaluate(() => [...document.querySelectorAll('#log .figures')].map((x) => x.textContent));
            check(rewoundFigures.some((x) => /ctx \d+%/.test(x)) && rewoundFigures.some((x) => /\$\d/.test(x)), 'after Rewind the turns drawn again show their context use and cost', rewoundFigures.slice(-4));
            const keptCtx = /ctx (\d+)%/.exec(rewoundFigures[rewoundFigures.length - 1] || '');
            /* The ring writes no share beside it; its share is in the name it is read out by ("15% context used. Opens
               the context breakdown", media/context-usage.js ringName). It is a share of where OpenCode compacts, at
               most the window, so at least the reply's share of the model's window. */
            const ringAfter = await chat.evaluate(() => { const r = document.getElementById('ring'); const said = r.getAttribute('aria-label') || ''; const m = /^(\d+)% context used\b/.exec(said); return { empty: r.classList.contains('empty'), label: m ? `${m[1]}%` : null, said }; });
            const ringPct = ringAfter.label ? Number(ringAfter.label.slice(0, -1)) : NaN;
            check(!!keptCtx && !ringAfter.empty && ringPct >= Number(keptCtx[1]) && ringPct <= 100, 'after Rewind the context ring stands for the context of the last turn kept: at least its ctx percentage of the window', { ringAfter, last: rewoundFigures.slice(-1) });
            const keptAnswers = await chat.evaluate(() => [...document.querySelectorAll('#log .question.settled.decision-answered')]
              .map((q) => ({ result: q.querySelector('.perm-result').textContent, picked: [...q.querySelectorAll('input:checked')].map((i) => i.value) })));
            if (keptAnswers.length) {
              check(keptAnswers.every((q) => /^Answered: /.test(q.result) && q.picked.length > 0), 'after Rewind an earlier answered question still shows its answer and the choice picked', keptAnswers);
            }
            await shot('17b-rewound', { features: ['rewound conversation'],
              expect: 'The conversation ends with the turn before the rewound message, the reply "five", and the turns above it are all there; the message box holds the rewound request ("Use the write tool to create a file named…"); the ring left of the model is filled to the last reply\'s ctx share.',
              part: '#workbench\\.parts\\.editor' });

            /* The request once more from the box, its edits allowed, then Rewind session to here. */
            const beforeAgain = await figures();
            await chat.press('#input', 'Enter');
            await waitTurn(beforeAgain, '17c');
            check(asTheTurnLeftThem(), 'the request sent again writes rewind-me.txt and changes notes.txt', { rewound: read(rewound), notes: read(notes) });
            const session = await rewindOn('rewind-session');
            let askedMeanwhile = '';
            const kept = await until(async () => {
              askedMeanwhile = askedMeanwhile || await dialog();
              const gone = await chat.evaluate((t) => ![...document.querySelectorAll('#log .msg.user .bubble')].some((b) => b.textContent === t), REWIND_TEXT);
              const box = await chat.inputValue('#input');
              lastSeen = { gone, box };
              return gone && box === REWIND_TEXT ? { box } : null;
            }, 30000);
            const storedAfter = storedTexts();
            check(session && !!kept && !askedMeanwhile && asTheTurnLeftThem() && !!storedAfter && !storedAfter.includes(REWIND_TEXT),
              'Rewind session to here asks nothing: the page and OpenCode no longer have the message, its text is back in the box, and the files stay as the turn left them',
              { session, kept, lastSeen, askedMeanwhile, stored: storedAfter && storedAfter.slice(-3), files: { rewound: read(rewound), notes: read(notes) } });
            /* The folder as it was before this step, for the steps after it. */
            fs.rmSync(rewound, { force: true });
            fs.writeFileSync(notes, 'Some notes.\n');
            await chat.fill('#input', '');
          } catch (e) { await stopped(e); }

          if (await step('replies')) try {
            // 3q. A reply that links a local image shows the image.
            const square = path.join(p.folder, 'red-square.png');
            fs.writeFileSync(square, solidPng(220, 40, 40, 48));
            await turn('Reply with exactly the following line and nothing else, and do not use any tool: ![red square](' + square + ')', '18');
            const img = await until(() => chat.evaluate(() => {
              const i = [...document.querySelectorAll('#log .msg.reply img.reply-image')].pop();
              return i && /^data:image\/png;base64,/.test(i.getAttribute('src') || '') && i.naturalWidth > 0 ? { w: i.naturalWidth, title: i.title } : null;
            }), 20000);
            check(!!img && img.w === 48, 'a reply that links a local image shows the image', img || await lastReply());
            await shot('18-reply-image', { features: ['images in replies'],
              expect: 'The last reply shows a red square image (48 by 48 pixels) instead of the markdown text; that row\'s time is followed by the figures.',
              part: '#workbench\\.parts\\.editor' });
            /* With agentTower.chat.replyImages off the image is its words and its path, and back on it is drawn again. */
            await setting('agentTower.chat.replyImages', false);
            const off = await until(() => chat.evaluate(() => {
              const r = [...document.querySelectorAll('#log .msg.reply')].pop();
              const box = r && r.querySelector('.image-missing.image-off');
              return box && !r.querySelector('img.reply-image') ? box.innerText : null;
            }), 15000);
            /* A drive path in a link reaches the page with forward slashes (driveSlashes in chat/media/composer.js). */
            const shownSquare = process.platform === 'win32' ? square.replace(/\\/g, '/') : square;
            check(!!off && /red square/.test(off) && off.includes(shownSquare), 'with agentTower.chat.replyImages off the image shows as its words and its path', { off });
            /* The reply's time and figures are a line of their own over its words (chat.js, on an OpenCode page as on
               every page): a box in the image's place starts the reply's words, at their edge, with the time line over it, and a
               paragraph's second line starts at the edge of the reply again. */
            const placed = await chat.evaluate(() => {
              const at = (e) => e.getBoundingClientRect();
              const r = [...document.querySelectorAll('#log .msg.reply')].pop();
              const box = r && r.querySelector('.image-missing.image-off');
              const meta = r && r.querySelector(':scope > .meta');
              /* A paragraph's lines from its text's boxes: two boxes are on one line when they overlap by more than half
                 the lower one's height. A run in another font, as 「」 drawn in a CJK font beside Latin words, has a box
                 whose top lies a few pixels off the words' on the same line, while two lines overlap by a pixel or two. */
              const lines = (p) => { const g = document.createRange(); g.selectNodeContents(p); const out = []; for (const q of g.getClientRects()) { if (!q.height) continue; const x = out.find((y) => Math.min(y.bottom, q.bottom) - Math.max(y.top, q.top) > Math.min(y.bottom - y.top, q.height) / 2); if (x) { x.left = Math.min(x.left, q.left); x.top = Math.min(x.top, q.top); x.bottom = Math.max(x.bottom, q.bottom); } else out.push({ top: q.top, bottom: q.bottom, left: q.left }); } return out.sort((a, b) => a.top - b.top); };
              const wrapped = [...document.querySelectorAll('#log .msg.reply > .md > p:first-child')].filter((p) => !p.querySelector('img, .image-missing')).map((p) => ({ p, l: lines(p) })).filter((x) => x.l.length > 1);
              const md = r && r.querySelector(':scope > .md');
              return box && meta && md ? { boxTop: Math.round(at(box).top), boxBottom: Math.round(at(box).bottom), boxLeft: Math.round(at(box).left), boxMargin: parseFloat(getComputedStyle(box).marginTop) || 0, mdTop: Math.round(at(md).top), mdLeft: Math.round(at(md).left),
                metaTop: Math.round(at(meta).top), metaBottom: Math.round(at(meta).bottom), textLeft: Math.round(at(box.querySelector('.image-note-text')).left), pathLeft: Math.round(at(box.querySelector('.image-note-path')).left),
                seconds: wrapped.map((x) => Math.round(x.l[1].left - at(x.p.parentElement).left)), wrapped: wrapped.map((x) => x.p.textContent.slice(0, 40)) } : null;
            });
            /* Nothing over the box in the reply's words but the box's own margin, whether or not it collapses through them. */
            check(!!placed && placed.boxTop >= placed.mdTop - 1 && placed.boxTop <= placed.mdTop + placed.boxMargin + 1 && Math.abs(placed.boxLeft - placed.mdLeft) <= 1 && placed.metaBottom <= placed.boxTop + 1
              && placed.textLeft === placed.pathLeft && placed.seconds.every((d) => Math.abs(d) <= 1),
              "the box in the image's place starts at the left edge of the reply's words, the reply's time line over it, the box's two lines share one left edge, and the second line of a wrapped first paragraph starts at the reply's edge", placed);
            await shot('18c-reply-image-off', { features: ['images in replies'],
              expect: 'The last reply shows, in place of the red square, a box with a dashed border holding "red square" and under it the image\'s path in the editor\'s font, dimmed, the two lines starting at one left edge; the reply\'s small time line is over the box, not under it.',
              part: '#workbench\\.parts\\.editor' });
            await setting('agentTower.chat.replyImages', undefined);
            const back = await until(() => chat.evaluate(() => {
              const i = [...document.querySelectorAll('#log .msg.reply img.reply-image')].pop();
              return i && /^data:image\/png;base64,/.test(i.getAttribute('src') || '') ? true : null;
            }), 20000);
            check(!!back, 'and turned on again the reply shows the image again', await lastReply());

            // 3r. A background shell command: the pill counts it while it runs, and its row in the agent map opens its
            // details, which have a Stop button.
            await turn('Use the shell tool to start the command "sleep 25; echo bg-done" in the background, without waiting for it to finish. Then reply with only the word started and end your response at once.', '19');
            const bgLine = await until(() => chat.evaluate(() => { const b = document.getElementById('background'); return b && !b.hidden ? b.querySelector('summary').textContent : null; }), 20000);
            /* The pill shows the agent map in the conversation's place, and the view's Table switch its tables
               (lib/map-dialog.js), where the command has a row under Background tasks; a click on the row shows its
               details beside the tables, as a click on its card does. */
            const bgOpen = bgLine ? await MAP_DIALOG.table(chat) : false;
            const bgRows = bgOpen && await until(() => chat.evaluate(() => {
              const cell = (tr, c) => ((tr.querySelector(`td.mv-col-${c}`) || {}).textContent || '').replace(/\u00a0/g, ' ');
              const rows = [...document.querySelectorAll('#mapView .mv-tables section[data-table="work"] tr.mv-row')].map((tr) => {
                const stop = tr.querySelector('.map-stop');
                return { key: tr.dataset.key, name: cell(tr, 'name'), details: cell(tr, 'details'),
                  stop: stop ? (stop.getAttribute('aria-disabled') === 'true' ? 'off' : 'on') : 'none', shown: tr.getClientRects().length > 0 };
              });
              return rows.some((r) => r.shown) ? { rows, view: document.body.classList.contains('map-view') } : null;
            }), 5000);
            const bgMine = ((bgRows && bgRows.rows) || []).find((r) => /sleep 25/.test(r.name) && r.shown);
            check(!!bgRows && bgRows.view, "the background pill shows the agent map in the conversation's place, and its Table switch the tables, with the command's row in sight", { bgLine, bgOpen, bgRows });
            check(/^1 command$/.test(bgLine || '') && !!bgMine && /^background task · /.test(bgMine.details) && bgMine.stop === (process.platform === 'linux' ? 'on' : 'off'),
              "a command moved to the background shows on the background pill under the input box, and in the map's Background tasks table as a row with what it runs, its kind, and a Stop, usable on Linux and greyed out elsewhere", { bgLine, bgOpen, bgRows });
            if (bgMine) await chat.click(`#mapView .mv-tables tr.mv-row[data-key="${bgMine.key}"] td.mv-col-name`);
            const bgDetail = bgMine && await until(() => chat.evaluate(() => {
              const d = document.querySelector('#background .map-task-detail');
              if (!d) return null;
              const stop = d.querySelector('.map-stop');
              const cmd = d.querySelector('.map-cmdline');
              return { text: d.textContent.replace(/\u00a0/g, ' '), cmd: cmd ? cmd.textContent : '', stop: stop ? (stop.getAttribute('aria-disabled') === 'true' ? 'off' : 'on') : 'none' };
            }), 5000);
            check(!!bgDetail && /^Running · background command/.test(bgDetail.text) && bgDetail.cmd === '$ sleep 25; echo bg-done',
              'a click on the row shows its details beside the tables: Running, its kind, and the command it runs after "$ "', bgDetail);
            check(!!bgDetail && bgDetail.stop === (process.platform === 'linux' ? 'on' : 'off'),
              'its details have a Stop button, usable where /proc tells this conversation\'s processes apart (Linux) and greyed out elsewhere', bgDetail);
            await shot('19-background', { features: ['background pill', 'agent map'],
              expect: 'The agent map\'s tables in the conversation\'s place, the Table cell of the switch at the right pressed: a "Background tasks" table whose one row, "sleep 25; echo bg-done", is selected and has a small framed "Stop" at its right end. Beside the tables at the right, a pane with, at its top, a back arrow, a green dot, the title "sleep 25; echo bg-done" and a × at the right; under it a line starting with a bold "Running", then "· background command · <n>s"; under that a framed box in a code font with "$ sleep 25; echo bg-done"; then a small framed "Stop" button. Under the message box the pill reads "1 command".',
              part: '#workbench\\.parts\\.editor' });
            /* The view covers the permission buttons clicked below: the pane closed, the picture again for the next visit,
               and the conversation in its place. A command that has ended by now took the map away with it. */
            if (bgLine) await MAP_DIALOG.leave(chat).catch(() => {});
            const bgGone = await until(async () => {
              for (const b of await chat.$$('button[data-decision="allowOnce"]')) if (await b.isVisible()) await b.click();
              return chat.evaluate(() => document.getElementById('background').hidden && document.body.dataset.status === 'idle');
            }, 120000, 1000);
            check(bgGone, 'once the command has ended (OpenCode goes on by itself), the background pill is gone');

            // 3s. Esc stops a turn.
            const beforeEsc = await figures();
            await chat.fill('#input', 'Use the shell tool to run the command "sleep 45" in the foreground (not in the background), then reply with only the word slept.');
            await chat.press('#input', 'Enter');
            const sleeping = (after) => until(async () => {
              for (const b of await chat.$$('button[data-decision="allowOnce"]')) if (await b.isVisible()) await b.click();
              if (await chat.evaluate(() => !!document.querySelector('#log .tool.state-running') && document.body.dataset.status === 'working')) return 'running';
              return (await status()) === 'idle' && (await figures()) > after ? 'answered' : null;
            }, 90000, 500);
            let running = (await sleeping(beforeEsc)) === 'running';
            /* A model may answer without running the command; it is asked once more. */
            if (!running) {
              console.log(`  note  the model answered without running sleep 45: ${JSON.stringify((await lastReply()).slice(0, 120))}; asking again`);
              const again = await figures();
              await chat.fill('#input', 'You did not run it. Call the shell tool now with the command "sleep 45", in the foreground, and wait for it to finish before you reply.');
              await chat.press('#input', 'Enter');
              running = (await sleeping(again)) === 'running';
            }
            await chat.focus('#input');
            await chat.press('#input', 'Escape');
            const stopped = await until(() => chat.evaluate(() => document.body.dataset.status === 'idle' && [...document.querySelectorAll('#log .interrupted-row')].some((n) => n.textContent === 'Interrupted')
              && ![...document.querySelectorAll('#log .notice')].some((n) => /^Stopped\.$/.test(n.textContent))), 20000);
            check(running && stopped && (await figures()) > beforeEsc, 'Esc stops the running turn', { running, stopped });
            await shot('20-esc-stopped', { features: ['Esc stops'],
              expect: real
                ? 'The shell row for "sleep 45" ends in an error OpenCode gave it (a red dot; opened, its OUT says the command was interrupted by the user); after its answered permission row (allowed once), an Interrupted row with a hollow grey dot and nothing after it, no figures; the square stop button under the message box is back to the send arrow.'
                : 'The shell row for "sleep 45" ends with the word "Stopped" in a faded row and is open on its box, "$ sleep 45" with nothing under it; after it an Interrupted row with a hollow grey dot and nothing after it, no figures; the square stop button under the message box is back to the send arrow.',
              part: '#workbench\\.parts\\.editor' });

            // 3t. The info box.
            await chat.click('#infoBtn');
            const info = await until(() => chat.evaluate(() => { const b = document.getElementById('infoBox'); return b && !b.hidden && b.querySelector('.info-row') ? [...b.querySelectorAll('.info-row')].map((r) => [r.querySelector('.info-label').textContent, r.querySelector('.info-value').textContent]) : null; }), 15000);
            const infoOf = Object.fromEntries(info || []);
            const runs = real ? { db: path.join(xdgEnv.XDG_DATA_HOME, 'opencode', 'opencode.db') } : { db: path.join(p.agentHome, 'fake-backend.json') };
            /* On Windows the folder's drive letter can come back upper or lower case. */
            const samePath = (a, b) => (process.platform === 'win32' ? String(a).toLowerCase() === String(b).toLowerCase() : a === b);
            const ranVersion = ((await ext('return api.test.backendInfo();')) || {}).version || {};
            check(!!info && info.map((r) => r[0]).join() === 'Session,Process,Version,Project,Transcripts' && infoOf.Session === sessionId && /^\d+$/.test(infoOf.Process || '')
              && !!infoOf.Version && infoOf.Version === ranVersion.text
              && samePath(infoOf.Project, p.folder) && samePath(infoOf.Transcripts || '', runs.db),
            "the info box shows the session, OpenCode's acp process, the version of that OpenCode, the folder and the session database, in that order", { infoOf, ranVersion });
            await shot('21-info', { features: ['session info'],
              expect: `A box with no heading, about 400 pixels wide, opened from the "ℹ" button under the message box and drawn 6 pixels above it, with Session, Process (a number), Version (${ranVersion.text || 'the version of OpenCode'}), Project and Transcripts (a path ending ${path.basename(runs.db)}), each a grey label and its value; no Copy all button.`,
              part: '#workbench\\.parts\\.editor' });
            await chat.press('#input', 'Escape');

            // 3u. The MCP servers that OpenCode 2's configuration sets, listed in an output channel without their state.
            const mcp = await exec('agentTower.chat.showMcpServers');
            /* The output view draws spaces as no-break spaces. */
            const mcpShown = await until(() => page.evaluate(() => { const e = document.getElementById('workbench.parts.panel'); return !!e && /No MCP servers are configured/.test(e.textContent.replace(/\u00a0/g, ' ')); }), 20000);
            check(/as its configuration sets them/.test(mcp || '') && /No MCP servers are configured/.test(mcp || '') && /whether one is connected is not shown/.test(mcp || '') && mcpShown,
              'Show MCP Servers lists the MCP servers OpenCode\'s configuration sets in an output channel, without their state', { mcp, mcpShown });
            await shot('22-mcp', { features: ['MCP servers'],
              expect: 'The panel at the bottom shows the output channel "Agent Tower: MCP Servers": "OpenCode\'s MCP servers for … as its configuration sets them (…)", "No MCP servers are configured.", a line saying each conversation connects them so their state is not shown, and a line on adding one with /mcp or opencode mcp add.',
              part: '#workbench\\.parts\\.panel' });
            await call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});
          } catch (e) { await stopped(e); }

          if (await step('fork')) try {
            // 3v. Fork from the chat tab's menu; Agent Tower's session list has both, open here.
            const items = await tabMenu((await tabOf(sessionId) || {}).label || '');
            let forked = '';
            if (items.includes('Fork Conversation')) {
              /* The menu takes a click on its items only a moment after it draws them: the item is clicked again while it
                 is still drawn (lib/menu-pick.js). */
              await viaUi('agentTower.chat.forkConversation', () => pickMenuItem(page, page.locator('.monaco-menu .action-label', { hasText: 'Fork Conversation' }).first(), { what: 'Fork Conversation' }));
              forked = await until(async () => {
                const u = await call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? "agenttowerchat-session:/" + t.input.uri.path.split("/")[1] : null;');
                return u && u !== 'agenttowerchat-session:/' + sessionId ? u.replace(/^agenttowerchat-session:\//, '') : null;
              }, 30000);
            } else await page.keyboard.press('Escape');
            const forkPage = forked && await frameWith(page, '#input', 30000);
            const copied = forkPage && await until(() => forkPage.evaluate(() => /列出工作目录下的文件/.test(document.getElementById('log').textContent) && /red square/.test(document.getElementById('log').textContent)), 30000);
            check(!!forked && !!copied, "Fork Conversation in the chat tab's menu opens a copy of the whole conversation in a new tab", { items, forked, copied });
            /* The fork's tab keeps the " (fork)" its title ends in where the title is cut to 25 characters
               (agenttower-source.js tabTitle), so that it does not read like the tab of the conversation it came from.
               The conversation was renamed to a title over 25 characters in the step before. */
            if (forked && (!picked || picked.has('rename'))) {
              const forkTab = await until(async () => { const t = await tabOf(forked); return t && / \(fork\)/.test(t.label) ? t : null; }, 10000) || await tabOf(forked);
              const label = forkTab ? String(forkTab.label).replace(/\s*[\u{1F4E9}\u231B]\s*$/u, '') : '';
              check(/\u2026 \(fork\)$/.test(label) && label.length <= 25 && label.startsWith('Renamed by the wi'),
                'the fork\'s tab cuts its long title to 25 characters with " (fork)" kept at its end, as in "Renamed by the wi… (fork)"', { tab: forkTab && forkTab.label });
            }
            if (copied) {
              const forkFigures = await forkPage.evaluate(() => [...document.querySelectorAll('#log .figures')].map((x) => x.textContent));
              check(forkFigures.some((x) => /ctx \d+%/.test(x)) && forkFigures.some((x) => /\$\d/.test(x)), "the fork's replayed turns show their context use and cost", forkFigures.slice(-4));
            }
            const slh = sessionList.create({ page, call, until, sleep });
            await slh.show();
            const both = slh.sl && forked && await slh.wait((r) => [sessionId, forked].every((id) => (slh.find(r, id, 'ungrouped') || {}).stripe === 'here'), 20000);
            check(!!both, "Agent Tower's session list has the conversation and its fork in Ungrouped, both open here with the solid stripe", both || (slh.sl && await slh.rows()));
            await shot('23-fork-rows', { features: ['fork', 'session list'],
              expect: 'The editor shows the fork in a new tab (the same conversation); Agent Tower\'s session list in the side bar has the conversation and its fork in UNGROUPED, each starting with a solid dark blue stripe and the OpenCode mark (an upright rectangular frame with the lower two thirds of its inside filled faintly).' });
            if (forked) {
              await call('const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.uri.path.split("/")[1] === arg); await vscode.window.tabGroups.close(tabs); return true;', forked).catch(() => {});
              await sleep(1000);
            }
            chat = await frameWith(page, '#input', 30000);

            // 3w. Links: the model names the fork by its session id; the page links it, and a click opens the fork.
            if (forked) {
              await turn(`Reply with exactly this line and nothing else: The copy is session ${forked}.`, '23b');
              const l = await until(async () => { const x = await convLinks(chat); return x.some((y) => y.session === forked) ? x : null; }, 20000);
              const own = await ownSource();
              check(!!l && l.every((y) => y.session !== sessionId && y.source === own), "a reply naming another conversation by its session id links it, and the page's own id is never linked",
                { links: l || await convLinks(chat), reply: await lastReply() });
              await shot('23b-conversation-link', { features: ['links to other conversations'],
                expect: 'The last reply reads "The copy is session ses_…" with the id drawn as a link (link colour, dotted underline); the rail of five small buttons on the right edge is there; no list is open over the log.',
                part: '#workbench\\.parts\\.editor' });
              const went = await followLink(chat, forked);
              check(!!went, 'a click on the link opens that conversation in its tab', { went, active: await activeUri() });
              await closeChat(forked);
              await sleep(1000);
              chat = await frameWith(page, '#input', 30000);
            }

            // 3x. After its tab closes, the fork is in Recently closed in Agent Tower's list.
            if (forked) {
              await slh.show();
              check(!!slh.sl && !!await slh.wait((r) => slh.find(r, forked, 'closed') && (slh.find(r, forked, 'ungrouped') || {}).stripe === 'closed', 15000),
                "after its tab closes, the fork is in Agent Tower's Recently closed section and is placed as closed in Ungrouped", slh.sl && await slh.rows());
            }
          } catch (e) { await stopped(e); }

          // 3z. The outline of the messages so far; the fake run went through it in its own steps.
          if (real && await step('outline')) try {
            await outlineStep(chat, () => shot('23e-outline', { features: ['conversation outline'], part: '#workbench\\.parts\\.editor',
              expect: 'Over the top right of the conversation a framed list lists every user message with its time, and its date only for another day ("列出工作目录下的文件" first), each cut to one line; the log is scrolled to the first message, which has a thin focus-coloured outline; the middle button of the rail on the right edge is pressed.' }));
          } catch (e) { await stopped(e); }

          if (await step('compact')) try {
            /* Last of these: the first message after compacting carries the work plan's reminder again, and a model may
               answer that instead of the message. */
            // 3g. Slash commands: / lists OpenCode's commands; /compact, picked from the list and sent, compacts the conversation.
            await chat.fill('#input', '/');
            const listedCmds = await until(async () => { const l = await menuItems(); return l.length ? l : null; }, 15000);
            check(!!listedCmds && listedCmds.includes('/compact'), 'typing / lists the slash commands OpenCode offers', listedCmds || []);
            /* The list stands over the conversation with its foot on the box's top, as the Claude Code panel's new look
               stands its menus over its box (lib/menu-float.js): the plan bar stays where it is, under the list, rather
               than between the list and the box. */
            const order = await chat.evaluate(() => {
              const r = (el) => (el ? el.getBoundingClientRect() : null);
              const barEl = document.querySelector('[data-agent-tower-plan-bar]'), menuEl = document.getElementById('menu');
              const bar = r(barEl), menu = r(menuEl), box = r(document.getElementById('composer'));
              if (!bar || !menu || !box) return null;
              const mid = (bar.top + bar.bottom) / 2, hit = document.elementFromPoint(menu.left + 10, mid);
              return { barTop: Math.round(bar.top), barBottom: Math.round(bar.bottom), menuTop: Math.round(menu.top), menuBottom: Math.round(menu.bottom), boxTop: Math.round(box.top),
                overBar: !!hit && menuEl.contains(hit) };
            });
            check(!!order && order.boxTop - order.menuBottom >= 0 && order.boxTop - order.menuBottom <= 12 && order.barTop < order.menuBottom && order.overBar,
              'the / list sits right above the input box, over the plan bar rather than above it, so that the plan bar is not between the list and the box', order);
            await shot('09-slash-menu', { features: ['slash command list'],
              expect: 'Right above the message box, which holds "/", and from its left end, a list laid out as the Claude Code panel\'s command menu: section names such as Context, Session, Model and Settings in small grey type with a line between sections, each row a name on the left (Attach file, Switch model with the model\'s name at the right; under Settings, which may be cut off at the list\'s bottom edge, Focus view with a switch at the right) and no icons; further down, out of view until the list scrolls, a Slash commands section lists commands such as /compact or /init with their descriptions. No row is highlighted before words are typed after the slash. The plan bar is not between the list and the box: the list stands over it, so the bar shows at most beside the list\'s right end where the box is wider than the list.',
              part: '#workbench\\.parts\\.editor' });
            await chat.type('#input', 'comp');
            const narrowed = await until(async () => { const l = await menuItems(); return l[0] === '/compact' ? l : null; }, 5000);
            /* The words typed are a good match for /compact, so the menu lights it, and Enter takes the row lit
               (chat.js slashEnter), as in Claude Code's panel: the command goes in the box rather than "/comp" to OpenCode. */
            const lit = await chat.evaluate(() => [...document.querySelectorAll('#menu .menu-item.active .menu-name')].map((e) => e.textContent));
            await shot('09a-slash-lit', { features: ['slash command list'],
              expect: 'Right above the message box, which holds "/comp", the list narrowed to the commands matching it, /compact first and its row lit with the list\'s highlight; no other row is lit.',
              part: '#workbench\\.parts\\.editor' });
            await chat.press('#input', 'Enter');
            const typed = await chat.inputValue('#input');
            check(!!narrowed && lit.length === 1 && lit[0] === '/compact' && typed === '/compact ',
              'typing narrows the list and lights /compact, and Enter takes the row lit: the command goes in the box', { narrowed, lit, typed });
            const beforeCompact = await figures();
            await chat.press('#input', 'Enter');
            await waitTurn(beforeCompact, '09b');
            const compaction = await until(() => chat.evaluate(() => {
              const c = [...document.querySelectorAll('#log .compaction')].pop();
              return c && c.classList.contains('status-completed') ? { label: c.querySelector('.compaction-label').textContent, summary: !c.querySelector('.compaction-summary').hidden } : null;
            }), 60000);
            check(!!compaction && compaction.summary, 'after /compact the page shows the compaction line, with the summary to unfold', compaction);
            /* The line as the Claude Code panel's new look draws it: 34px with its summary shut, a 7px wave each side of
               the words, the words 12/13 of the chat's size on 18px lines. */
            const drawn = await chat.evaluate(() => {
              const c = [...document.querySelectorAll('#log .compaction')].pop();
              const line = c.querySelector('.compaction-line');
              const b = getComputedStyle(line, '::before'), a = getComputedStyle(line, '::after'), l = getComputedStyle(c.querySelector('.compaction-label'));
              return { height: c.getBoundingClientRect().height, open: c.querySelector('.compaction-summary').open, wave: [b.height, a.height],
                mask: b.maskImage !== 'none' && a.maskImage !== 'none', edge: b.borderTopStyle, size: parseFloat(l.fontSize), lineHeight: l.lineHeight,
                chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13, px: 1 / window.devicePixelRatio };
            });
            /* In a zoomed-out window the lengths are laid on whole screen pixels and can be off by one (lib/screen-px.js). */
            const SP = require('./lib/screen-px');
            check(!drawn.open && SP.near(drawn.height, 34, drawn.px) && drawn.wave.every((h) => SP.near(parseFloat(h), 7, drawn.px, 0)) && drawn.mask && drawn.edge === 'none'
              && Math.abs(drawn.size - drawn.chat * 12 / 13) <= 0.5 && drawn.lineHeight === '18px',
            'the compaction line is 34px high, between two 7px waves, its words 12/13 of the chat\'s size on 18px lines', drawn);
            // The outline step left the list closed, and the page fills it only when it opens.
            if (!(await outlineOf(chat)).shown) await chat.click('#navBtn').catch(() => {});
            const marked = await until(async () => { const x = await outlineOf(chat); return x.shown && x.rows.some((r) => r.kind === 'compaction' && /Compacted/.test(r.text)) ? x : null; }, 10000);
            check(!!marked, 'the outline marks where the conversation was compacted', marked || await outlineOf(chat));
            if ((await outlineOf(chat)).shown) await chat.click('#navBtn').catch(() => {});
            await until(async () => !(await outlineOf(chat)).shown, 5000);
            // The clicks left hover and focus on the outline button; move both to the message box before the picture.
            await chat.hover('#input').catch(() => {});
            await chat.focus('#input').catch(() => {});
            await chat.evaluate(() => {
              const d = [...document.querySelectorAll('#log .compaction-summary')].pop();
              const log = document.getElementById('log');
              if (d) { d.open = true; log.scrollTop = d.closest('.compaction').offsetTop - log.offsetTop; }
            });
            await shot('09b-compacted', { features: ['compaction divider'],
              expect: 'The words "Conversation compacted" with a small downward arrow after them, centred between two thin wavy lines (not straight rules), scrolled as near the top as the log goes, and under it the summary OpenCode wrote, unfolded (headings such as Objective). No figures line follows for the /compact turn. The rail of five small buttons is on the right edge.',
              part: '#workbench\\.parts\\.editor' });
          } catch (e) { await stopped(e); }
        }
      }

    } catch (e) { await stopped(e); }

    if (await step('agent-tower')) try {
      // 4. Agent Tower took the source, and lists the conversation.
      const apState = await ext('await api.test.registered; return api.test.agentTower;');
      check(apState && apState.accepted === true, 'Agent Tower accepted the source', apState);
      const listed = await ext('return api.test.source.listConversations();');
      check(Array.isArray(listed) && listed.some((c) => c.sessionId === sessionId && c.running === true), 'the conversation is in the list given to Agent Tower', listed);
      const apTab = await ext('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return api.test.source.sessionForTab(t);');
      check(apTab === sessionId, 'sessionForTab names the conversation of the chat tab', apTab);
      await call('await vscode.commands.executeCommand("agentTower.conversations.focus"); return true;').catch(() => {});
      const firstWords = real ? '列出工作目录' : 'Hello there';
      const titleNow = async () => ((await ext('return (api.test.conversations()[0] || {}).title || "";')) || firstWords).slice(0, 20);
      const inAp = await until(async () => page.evaluate((t) => { const e = document.getElementById('workbench.parts.panel'); return !!e && e.textContent.includes(t); }, await titleNow()), 30000);
      check(inAp, "the conversation shows in Agent Tower's Conversations view");
      await shot('05-agent-tower', { features: ['Agent Tower conversations'],
        expect: 'The panel at the bottom shows Agent Tower\'s Conversations view, which lists this conversation by its title (possibly cut short) with no icon in front of it (Agent Tower draws a source\'s logo only once more than one source is registered) and no activity dot, since the conversation has stopped.',
        part: '#workbench\\.parts\\.panel' });

      // 4b. With a second source registered, Agent Tower draws an icon of this source on its rows, in each theme: the
      //     letter icon its tabs have when the source gives row icons (chat/src/host/logo.js, <prefix>tab-<state>-<theme>-
      //     <hash>.svg), otherwise its logo with the row's dot (src/sourceicons.js, under conversation-icons/).
      const second = await call(`const ap = vscode.extensions.getExtension('xnervwang.agent-tower').exports.agentTower;
        const r = ap.registerSource({ protocol: 1, id: 'look-second', label: 'Second source', listConversations: async () => [] });
        global.__lookSecond = r.registration; return r.accepted;`);
      const logoShown = () => until(() => page.evaluate(() => {
        const panel = document.getElementById('workbench.parts.panel');
        return !!panel && [...panel.querySelectorAll('.monaco-list-row *')].some((e) => /conversation-icons|tab-[A-Za-z]+-(?:light|dark)-/.test(e.style.backgroundImage || ''));
      }), 30000);
      check(second === true && await logoShown(), "with a second source registered, Agent Tower's rows of this source show the source's icon", { second });
      await page.mouse.move(800, 300);
      await shot('05b-agent-tower-logo-dark', { features: ['Agent Tower logo'],
        expect: 'Agent Tower\'s Conversations view in the dark theme: this conversation\'s row starts with OpenCode\'s icon, the letter O in a small square in OpenCode\'s blue, the same icon as its chat tab (framed, not filled, since the conversation\'s program has stopped), followed by the title.',
        part: '#workbench\\.parts\\.panel' });
      check(await setTheme('Default Light Modern', 'vs'), 'the window switches to the light theme');
      await logoShown();
      await page.mouse.move(800, 300);
      await shot('05c-agent-tower-logo-light', { features: ['Agent Tower logo'],
        expect: 'The same Conversations view in the light theme: the row still starts with OpenCode\'s letter icon, the O in a small square in OpenCode\'s blue, drawn for the light theme.',
        unchanged: 'The rows and their titles, apart from the colours of the theme.',
        part: '#workbench\\.parts\\.panel' });
      check(await setTheme('Default Dark Modern', 'vs-dark'), 'the window switches back to the dark theme');
      await call('if (global.__lookSecond) global.__lookSecond.dispose(); global.__lookSecond = null; return true;');
      await call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});
    } catch (e) { await stopped(e); }

    if (await step('sessions')) try {
      // 5. Agent Tower's session list: this extension's rows, their dots and stripes, the actions, Recently closed, Find
      //    Conversation, the New bar, Account & usage and the look (lib/session-list.js). With a real OpenCode, only that
      //    the conversation is there, open here.
      if (!real) {
        await sessionList.run({ page, call, ext, check, shot, until, sleep }, { sessionId, folder: p.folder, plans: plansDir, home: p.agentHome, setTheme });
        chat = await frameWith(page, '#input', 30000);
      } else {
        const slh = sessionList.create({ page, call, until, sleep });
        await slh.show();
        const mine = slh.sl && await slh.wait((r) => (slh.find(r, sessionId, 'ungrouped') || {}).stripe === 'here', 30000);
        check(!!mine, "Agent Tower's session list has the conversation in Ungrouped, open here", mine || (slh.sl && await slh.rows()));
        await page.mouse.move(5, 5);
        await shot('06-sessions', { features: ['session list'],
          expect: 'Agent Tower\'s session list in the side bar: this conversation in UNGROUPED with a solid dark blue stripe at its start, the OpenCode mark (an upright rectangular frame with the lower two thirds of its inside filled faintly) and its title, and a relative time at the right; above it a New bar and the chips All, Open, Running and Needs you.',
          part: '#workbench\\.parts\\.sidebar' });
      }
    } catch (e) { await stopped(e); }

    if (await step('reload')) try {
      // 6. A reload brings the tabs back with their history: this conversation's, one behind it and one in a split to the
      //    right (lib/gap-ci.js).
      const firstText = real ? '列出工作目录下的文件' : 'subtracted instead of adding';
      const reloadCtx = { page, call, ext, check, until };
      /* A write and an edit denied on their cards, for their rows once the conversation is reopened from OpenCode's
         history, which holds no requests: as while their turn ran, each ends in Declined, not Failed, and the edit keeps
         Open diff, as the Claude Code panel's row of a change you declined does (a write of a new file has Open in editor
         whatever its end, claude-write-open.js). Fake backend only: the fake asks before it writes. */
      const DENIED_WRITE = 'declined-on-card.txt', DENIED_EDIT = 'declined-edit.txt';
      const deniedRows = (names) => names.map((name) => {
        const row = [...document.querySelectorAll('#log .tool')].find((t) => ((t.querySelector('.tool-summary') || {}).textContent || '').includes(name));
        const state = row && row.querySelector('.tool-state');
        const diff = row && row.querySelector('.tool-open-diff');
        return row && state && state.textContent.trim()
          ? { name, state: state.textContent.trim(), declined: state.classList.contains('declined'), button: !!diff && !diff.hidden ? diff.title : '' } : null;
      });
      const bothRead = (f) => until(async () => { const r = await f.evaluate(deniedRows, [DENIED_WRITE, DENIED_EDIT]); return r.every(Boolean) ? r : null; }, 15000);
      const rowsDeclined = (r) => !!r && r.every((x) => x.state === 'Declined' && x.declined) && r[1].button === 'Open diff';
      let deniedLive = null;
      if (!real) {
        fs.writeFileSync(path.join(p.folder, DENIED_EDIT), 'before\n');
        const deniedPage = await gapCi.pageOf(reloadCtx, { id: sessionId, text: firstText });
        if (deniedPage) {
          const DENY = '#log .permission:not(.settled) .perm-actions > button[data-decision="deny"]:not([hidden])';
          const settled = () => deniedPage.evaluate(() => document.querySelectorAll('#log .permission.settled').length);
          const from = await settled();
          await deniedPage.fill('#input', `Use the write tool to create a file named ${DENIED_WRITE} containing exactly no, then use the edit tool to change ${DENIED_EDIT} so that it contains exactly: after Then reply with only the word declinedboth.`);
          await deniedPage.press('#input', 'Enter');
          for (let n = 1; n <= 2; n++) {
            const deny = await until(() => deniedPage.$(DENY), 30000);
            if (!deny) break;
            await deny.click();
            await until(async () => ((await settled()) >= from + n) || null, 10000);
          }
          await until(() => deniedPage.evaluate(() => (document.body.dataset.status === 'idle' && !document.querySelector('#log .permission:not(.settled)')) || null), 30000);
          deniedLive = await bothRead(deniedPage);
        }
        const kept = (() => { try { return fs.readFileSync(path.join(p.folder, DENIED_EDIT), 'utf8'); } catch (_) { return null; } })();
        check(rowsDeclined(deniedLive) && !fs.existsSync(path.join(p.folder, DENIED_WRITE)) && kept === 'before\n',
          'a write and an edit denied on their cards change nothing, and their rows end in Declined, the edit with Open diff', { rows: deniedLive, kept });
      }
      /* Opening a tab again under its conversation's title (extension.js retitleTab) is on for this check only: where VS
         Code names a tab after its resource alone, it replaces the page that the other steps hold. Turned on, it looks at
         the tab in front, which has had a title since before its resource could carry one; this VS Code shows the title
         the tab's panel gives, so the tab keeps its page and the draft in its box. */
      const DRAFT = 'A draft that stays in the box while the tab has its title';
      const firstPage = await gapCi.pageOf(reloadCtx, { id: sessionId, text: firstText });
      const originBefore = firstPage ? await firstPage.evaluate(() => performance.timeOrigin).catch(() => 0) : 0;
      if (firstPage) await firstPage.fill('#input', DRAFT);
      await ext('return api.test.retitleTabs(true);');
      /* The tab would be opened again 300 ms after a look at it, and a new page loaded well within this. */
      await sleep(3000);
      const titled = ((await ext('return api.test.snapshot(arg);', sessionId)) || {}).title || '';
      const named = await call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
        return t ? { label: t.label, name: t.input.uri.path.split("/").slice(2).join("/"), active: t.isActive, column: t.group.viewColumn } : null;`, sessionId);
      const kept = await gapCi.pageOf(reloadCtx, { id: sessionId, text: firstText }).catch(() => null);
      const pageNow = kept ? await kept.evaluate(() => ({ origin: performance.timeOrigin, box: document.getElementById('input').value })).catch(() => null) : null;
      check(!!titled && !!named && named.active && named.column === 1 && named.label.includes(titled.length > 25 ? `${titled.slice(0, 24)}\u2026` : titled) && !!pageNow && pageNow.origin === originBefore && pageNow.box === DRAFT,
        "once its conversation has a title, the tab in front shows it, shortened as Claude Code's panel shortens a title, on the page it had: the same performance.timeOrigin, and the draft in its message box", { titled, named, originBefore, pageNow });
      if (kept) await kept.fill('#input', '');
      await ext('return api.test.retitleTabs(false);');
      const reloadTabs = await gapCi.openTabs(reloadCtx, { id: sessionId, text: firstText });
      /* Records the log's entries by kind, each turn's figures, each answered question's answer and the choices checked
         in its form, and the question tool rows in view, to compare with the page after the reload. */
      const logShape = (f) => f.evaluate(() => {
        const kinds = {};
        for (const e of document.querySelectorAll('#log [data-id]')) {
          if (/-row$/.test(e.dataset.id) || (e.parentElement && e.parentElement.closest('#log [data-id]'))) continue;
          const c = e.classList;
          const k = ['user', 'subagent', 'tool', 'permission', 'question', 'compaction', 'figures', 'notice', 'reasoning'].find((x) => c.contains(x)) || (c.contains('msg') ? 'reply' : c[0] || '?');
          kinds[k] = (kinds[k] || 0) + 1;
        }
        const answered = [...document.querySelectorAll('#log .question.settled.decision-answered')]
          .map((q) => ({ result: q.querySelector('.perm-result').textContent, picked: [...q.querySelectorAll('input:checked')].map((i) => i.value) }));
        const questionRows = [...document.querySelectorAll('#log .tool')].filter((t) => t.getClientRects().length && /^question$/i.test((t.querySelector('.tool-name') || {}).textContent || '')).length;
        return { kinds, figures: [...document.querySelectorAll('#log .figures')].map((x) => x.textContent), answered, questionRows };
      });
      const beforeReload = await gapCi.pageOf(reloadCtx, { id: sessionId, text: firstText }).then((f) => (f ? logShape(f) : null)).catch(() => null);
      /* Each chat tab's name, and whether it is its group's active tab. */
      const labelsOf = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat")
        .map((t) => ({ id: t.input.uri.path.split("/")[1], label: t.label, active: t.isActive }));`);
      const labelsBefore = await labelsOf();
      await w.reload();
      await until(() => ext('return !!(api && api.test);'), 60000);
      /* Read the tabs before any of them is shown, since VS Code does not load the page of a tab behind another until
         it is brought to the front. A tab whose resource got its name before its conversation had a title is renamed
         after the title shortly after start-up (src/host/restored-names.js); api.test.startTabs waits for that. */
      await ext('return api.test.startTabs ? api.test.startTabs() : true;', undefined, 60000).catch(() => null);
      const labelsAfter = await labelsOf();
      const behind = (labelsAfter || []).filter((t) => !t.active);
      check(behind.length > 0 && behind.every((t) => { const b = (labelsBefore || []).find((x) => x.id === t.id); return !!b && t.label === b.label && !t.label.includes(t.id); }),
        "after a reload a chat tab behind another keeps its conversation's title, not its id, before it is shown", { before: labelsBefore, after: labelsAfter });
      /* Nor is it brought to the front by itself: well after the start, the tabs behind another still have no page. */
      await sleep(10000);
      const pagesLater = (await ext('return api.test.chatPages();')) || [];
      check(behind.length > 0 && behind.every((t) => !pagesLater.includes(t.id)),
        'ten seconds after a reload a chat tab behind another still has no page: it builds one once it is clicked', { behind: behind.map((t) => t.id), pages: pagesLater });
      const back = await until(() => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat").map((t) => "agenttowerchat-session:/" + t.input.uri.path.split("/")[1]);`), 30000);
      check(Array.isArray(back) && back.includes(`agenttowerchat-session:/${sessionId}`), 'after a reload the chat tab is back for the same conversation', back);
      const again = await gapCi.pageOf(reloadCtx, { id: sessionId, text: firstText });
      const history = again && await until(() => again.evaluate((re) => new RegExp(re).test(document.getElementById('log').textContent), firstText), 30000);
      check(!!history, 'the restored tab shows the conversation so far');
      if (!real) {
        const deniedAfter = again ? await bothRead(again) : null;
        check(rowsDeclined(deniedAfter),
          "reopened from OpenCode's history, the write and the edit denied on their cards still end in Declined, not Failed, and the edit keeps Open diff", { live: deniedLive, reopened: deniedAfter });
      }
      if (again && documentsSent) {
        const cards = await until(() => again.evaluate((words) => {
          const u = [...document.querySelectorAll('#log .msg.user')].find((m) => m.textContent.includes(words));
          const c = u ? [...u.querySelectorAll('.att-card.att-document .att-name')].map((e) => e.textContent) : [];
          return c.length ? c : null;
        }, documentsSent), 15000);
        check(JSON.stringify(cards) === JSON.stringify(['report.pdf', 'notes.md', 'NOTES']), 'after the reload the message sent with PDF and text files has a card of each name again', cards);
      }
      /* OpenCode's record of a session holds no requests and no stop reasons, so answered permission requests, a question
         left open when its turn stopped, notices and the Interrupted row of a turn stopped are not replayed. Nor is a /compact the user typed:
         OpenCode records only the compaction. An answered or dismissed question comes back from its call; every other
         entry comes back too. */
      const afterReload = again ? await logShape(again).catch(() => null) : null;
      const lost = beforeReload && afterReload ? Object.keys({ ...beforeReload.kinds, ...afterReload.kinds })
        .filter((k) => (beforeReload.kinds[k] || 0) !== (afterReload.kinds[k] || 0)).map((k) => `${k} ${beforeReload.kinds[k] || 0}->${afterReload.kinds[k] || 0}`) : null;
      if (lost && lost.length) console.log(`  note  entries before and after the reload differ in: ${lost.join(', ')}`);
      const compacted = beforeReload ? beforeReload.kinds.compaction || 0 : 0;
      const users = beforeReload ? beforeReload.kinds.user || 0 : 0;
      check(!!lost && lost.every((d) => /^(permission|question|notice|interrupted-row) /.test(d) || (real && compacted > 0 && d === `user ${users}->${users - compacted}`)),
        'after the reload the page has the same messages, replies, tool rows, subagent boxes and compaction lines as before', { before: beforeReload, after: afterReload && afterReload.kinds });
      if (beforeReload && beforeReload.answered.length) {
        check(!!afterReload && JSON.stringify(afterReload.answered) === JSON.stringify(beforeReload.answered) && afterReload.questionRows === beforeReload.questionRows,
          'after the reload each answered question shows the same card as before, with the answer and the checked choice, and no question tool row',
          { before: beforeReload.answered, after: afterReload && afterReload.answered, rows: [beforeReload.questionRows, afterReload && afterReload.questionRows] });
      }
      check(!!afterReload && afterReload.figures.some((x) => /ctx \d+%/.test(x)) && afterReload.figures.some((x) => /\$\d/.test(x)),
        "after the reload the replayed turns show their context use and cost", afterReload && afterReload.figures.slice(-4));
      const slr = sessionList.create({ page, call, until, sleep });
      await slr.show();
      const afterRows = slr.sl && await slr.wait((r) => !!slr.find(r, sessionId, 'ungrouped'), 30000);
      check(!!afterRows && !slr.find(afterRows, sessionId, 'closed'), "after the reload the conversation is listed again, and not in Recently closed: the reload did not count as closing its tab",
        afterRows && afterRows.filter((r) => r.id === sessionId));
      if (again && firstSentAt) {
        const reloadedAt = Date.now();
        const firstTime = await again.evaluate(() => { const t = document.querySelector('#log .msg.user .time'); return t ? t.textContent : ''; });
        const shownAt = pageTime(firstTime, firstSentAt);
        /* The page shows whole seconds; the reload comes well after the message on both OpenCode lines. */
        check(!!shownAt && Math.abs(shownAt - firstSentAt) <= 5000 && reloadedAt - shownAt >= 10000,
          'after the reload the first message keeps the time it was sent, from the export, not the moment of the reload',
          { firstTime, sent: new Date(firstSentAt).toISOString(), reloaded: new Date(reloadedAt).toISOString() });
      }
      if (real && line === 1) {
        await sleep(3000);
        const again2 = await toldV2();
        check(again2 === 0, 'after the reload the notice is not shown again', { told: again2 });
      }
      await gapCi.checkTabs(reloadCtx, reloadTabs);
      await shot('07-after-reload', { features: ['reload', 'restored history'],
        expect: 'After the reload the editor area is split in two again. On the left, two chat tabs; the one in front shows the same conversation as before: its messages, the tool rows on the line down the left and its last reply. The write of declined-on-card.txt and the edit of declined-edit.txt denied before the reload, where they are in view, each end in a grey "Declined", not a red "Failed". A question answered before the reload, where it is in view, is the same row as before: "Question" with "Answered" and a chevron at the right, and its box with the choice checked, and no plain "question" tool row. On the right, a third chat tab with "Reply with only the word charlie." and the reply "charlie".',
        part: '#workbench\\.parts\\.editor' });
      // 7b. Messages delivered while a turn runs wait behind it: a supervisor's for the user, one from another
      // conversation and a hand-off. A reload stops the turn; once the window is back, each is sent once, in the order
      // delivered, and gets its own answer. Fake backend only: its turn runs until it is stopped.
      if (!real) {
        let page7 = await gapCi.pageOf(reloadCtx, { id: sessionId, text: firstText });
        const kinds = [
          { asks: 'Reply with only the word alpha.', head: 'Sent by the supervisor "Window test" (opencode:ses_windowtestlead000000001) for the user:\n', reply: 'alpha' },
          { asks: 'Reply with only the word bravo.', head: 'Message from "Window test peer" (opencode:ses_windowtestpeer0000000001), not from the user:\n', reply: 'bravo' },
          { asks: 'Reply with only the word charlie.', head: 'Handoff from "Window test peer" (opencode:ses_windowtestpeer0000000001), not a message from the user:\n', reply: 'Noted.' },
        ];
        if (page7) { await page7.fill('#input', 'Use the shell tool to run the command "sleep 600" in the foreground.'); await page7.press('#input', 'Enter'); }
        const running = await until(async () => { const sn = await ext('return api.test.snapshot(arg);', sessionId); return sn && sn.activity === 'working' ? sn.activity : null; }, 30000, 300);
        const queued = [];
        for (const [i, k] of kinds.entries()) {
          if (running) queued.push(await ext('return api.test.source.deliverAnswer(arg.id, arg.text, { deliveryId: arg.key });', { id: sessionId, text: k.head + k.asks, key: `window-test-reload-${i}` }, 20000));
        }
        /* And one in the conversation of the tab behind the first: after the reload that conversation is sent it without
           the tab being shown, and the tab gets its page only once it is clicked. */
        const behind7 = reloadTabs[1] ? reloadTabs[1].id : '';
        const behindAsks = 'Reply with only the word delta.';
        let behindQueued = null;
        if (running && behind7) {
          await ext('await api.test.send(arg.id, arg.text); return true;', { id: behind7, text: 'Use the shell tool to run the command "sleep 600" in the foreground.' });
          const busy = await until(async () => { const sn = await ext('return api.test.snapshot(arg);', behind7); return sn && sn.activity === 'working' ? true : null; }, 30000, 300);
          if (busy) behindQueued = await ext('return api.test.source.deliverAnswer(arg.id, arg.text, { deliveryId: "window-test-reload-behind" });', { id: behind7, text: `Sent by the supervisor "Window test" for the user:\n${behindAsks}` }, 20000);
        }
        const reloadedAt = Date.now();
        await w.reload();
        await until(() => ext('return !!(api && api.test);'), 60000);
        /* Its turn ends with a reply after the reload, while no page of it is made. */
        const behindDone = behindQueued ? await until(async () => {
          const sn = await ext('return api.test.snapshot(arg);', behind7);
          return sn && sn.activity === 'stopped' && sn.lastReplyAt > reloadedAt ? sn : null;
        }, 60000, 500) : null;
        const behindPaged = behindQueued ? ((await ext('return api.test.chatPages();')) || []).includes(behind7) : null;
        await until(async () => (await call(`const g = vscode.window.tabGroups.all.find((x) => x.viewColumn === 1); const t = g && g.activeTab;
          return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : null;`)) === sessionId || null, 10000, 300);
        page7 = await gapCi.pageOf(reloadCtx, { id: sessionId, text: firstText });
        /* The page's messages and replies after the first of these, in order, once the conversation is idle again: a
           message as "> <which>", and a hand-off, folded to a line that names who sent it, as "~ <which> handoff". */
        const answered = !!page7 && await until(() => page7.evaluate((asks) => {
          if (document.body.dataset.status !== 'idle') return null;
          const rows = [...document.querySelectorAll('#log .msg.user, #log details.aside, #log .msg.reply')]
            .map((e) => ({ sent: !e.classList.contains('reply'), aside: e.classList.contains('aside'), text: e.textContent }));
          const from = rows.findIndex((r) => r.sent && r.text.includes(asks[0]));
          const after = from < 0 ? [] : rows.slice(from);
          const sent = (r) => {
            const which = asks.findIndex((a) => r.text.includes(a));
            return r.aside ? `~ ${which}${/Handoff from "Window test peer"/.test(r.text) ? ' handoff' : ''}` : `> ${which}`;
          };
          return after.length >= asks.length * 2 ? after.map((r) => (r.sent ? sent(r) : r.text.trim())) : null;
        }, kinds.map((k) => k.asks)), 60000, 500);
        const want = kinds.flatMap((k, i) => [i === 2 ? `~ ${i} handoff` : `> ${i}`, k.reply]);
        check(!!running && queued.length === kinds.length && queued.every((q) => q && q.outcome === 'submitted')
          && Array.isArray(answered) && answered.length === want.length && want.every((x, i) => answered[i] === x || (!/^[>~] /.test(x) && answered[i].includes(x))),
        'messages delivered while a turn runs (a supervisor\'s, another conversation\'s, a hand-off) are each sent once after a reload stops that turn, in their order, the hand-off folded to a line naming who sent it, and each gets its answer', { running, queued, answered, want });
        /* The reload withdrew them from the turn it stopped before they went again: none comes back to the message box,
           where Enter would send it a second time as the user's. */
        const boxHolds = page7 ? await page7.evaluate(() => document.getElementById('input').value).catch(() => null) : null;
        check(typeof boxHolds === 'string' && kinds.every((k) => !boxHolds.includes(k.asks)),
          'none of those messages is put back in the message box once the reload withdrew it, as they go again on their own', { boxHolds });
        if (behind7) {
          check(!!behindQueued && behindQueued.outcome === 'submitted' && !!behindDone && behindPaged === false,
            'a message queued in the conversation of a tab behind another is sent after a reload and answered, while that tab has no page',
            { behindQueued, behindDone, behindPaged });
          /* Clicked a few seconds later, the tab draws the conversation as it is now: the message and its answer, written
             at the time the answer came, not the time the page was made. */
          if (behindDone) await sleep(4000);
          const clickedAt = Date.now();
          const bp = behindDone ? await gapCi.pageOf(reloadCtx, { id: behind7, text: behindAsks }) : null;
          const behindAnswered = !!bp && await until(() => bp.evaluate((q) => {
            const log = document.getElementById('log').textContent;
            return document.body.dataset.status === 'idle' && log.includes(q) && /delta/.test(log.split(q).pop()) ? true : null;
          }, behindAsks), 30000, 500);
          check(!!behindAnswered, 'once that tab is clicked, its page shows the message sent after the reload and its answer', { behindAnswered });
          const replyTime = behindAnswered ? await bp.evaluate(() => {
            const r = [...document.querySelectorAll('#log .msg.reply')].filter((m) => /delta/.test(m.textContent)).pop();
            const t = r && r.querySelector(':scope > .meta .time');
            return t ? t.textContent : '';
          }).catch(() => '') : '';
          const repliedAt = behindDone ? pageTime(replyTime, behindDone.lastReplyAt) : 0;
          /* The page shows whole seconds. */
          check(!!repliedAt && Math.abs(repliedAt - behindDone.lastReplyAt) <= 2000 && clickedAt - repliedAt >= 2500,
            'and it writes that answer at the time it came, before the tab was clicked', { replyTime, answered: behindDone && new Date(behindDone.lastReplyAt).toISOString(), clicked: new Date(clickedAt).toISOString() });
        }
      }
      await gapCi.closeTabs(call, reloadTabs.slice(1));
      await sleep(800);

      // 6b. A reload while a turn waits on a permission request.
      await gapCi.pageOf(reloadCtx, { id: sessionId, text: firstText });
      await ext('await api.test.send(arg, "Run the command `echo held` with the shell tool, then reply with only the word held."); return true;', sessionId);
      const held = await until(async () => { const s = await ext('return api.test.snapshot(arg);', sessionId); return s && s.activity === 'waiting' ? s.activity : null; }, 30000);
      check(!!held, 'before the reload, the conversation in front has a turn waiting on a permission request', held);
      if (held) {
        await w.reload();
        await until(() => ext('return !!(api && api.test);'), 60000);
        const STOPPED = /Closing or reloading the window stopped a turn that was running in this conversation\. Send your message again to continue\./;
        const told = await until(async () => { const t = ((await ext('return api.test.told();')) || []).filter((x) => STOPPED.test(x)); return t.length ? t : null; }, 30000);
        const toast = await until(() => page.evaluate((re) => [...document.querySelectorAll('.notification-toast')].map((e) => e.textContent).find((t) => new RegExp(re).test(t)) || null, STOPPED.source), 10000);
        await sleep(2000);
        const toldOnce = ((await ext('return api.test.told();')) || []).filter((x) => STOPPED.test(x)).length;
        const after = await ext('return api.test.snapshot(arg);', sessionId);
        const idle = await until(async () => { const f = await frameWith(page, '#input', 5000); return f && await f.evaluate(() => document.body.dataset.status === 'idle').catch(() => false) ? true : null; }, 10000);
        check(!!told && toldOnce === 1 && !!toast && !!after && after.activity === 'stopped' && !!idle,
          'one notification says the reload stopped the running turn, and the conversation is idle', { told, toldOnce, toast, activity: after && after.activity, idle });
        await page.mouse.move(800, 600);
        if (toast) {
          await shot('07d-reload-stopped-turn', { features: ['turn stopped by a reload'],
            expect: 'A notification at the bottom right, with an information icon, starts "[<time>] Closing or reloading the window stopped a turn that" (the rest of the sentence may be cut off with an ellipsis). Behind it the chat tab is back with the conversation; its last message asks to run `echo held`. The only rows that may follow it are that command\'s tool row, which is not running, and the turn\'s figures (ctx, cost, model) on a line of their own. There is no Working line and no permission request above the message box, whose placeholder starts "Ask OpenCode", not "Queue another message…".' });
        }
        await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
      }
    } catch (e) { await stopped(e); }

    if (await step('title-mark')) try {
      // 7. Every editor's title bar has Agent Tower's button, which brings back the chat tab used last, as the Claude Code
      //    panel's Open does.
      const markAt = '.editor-actions [aria-label="Agent Tower: Open"]';
      const mark = await page.waitForSelector(markAt, { timeout: 15000 }).catch(() => null);
      check(!!mark, "the editor title bar has Agent Tower's button that opens the chat tab used last");
      /* Right after it, in the same bar, the hourglass button that starts a temporary conversation. */
      const tempAt = '.editor-actions [aria-label="Agent Tower: Open Temporary Conversation"]';
      const beside = await until(() => page.evaluate(([openAt, at]) => {
        const open = document.querySelector(openAt);
        const item = open && open.closest('.action-item');
        const next = item && item.nextElementSibling;
        if (!next || !next.querySelector(at.replace('.editor-actions ', ''))) return null;
        open.closest('.editor-actions').setAttribute('data-test-shot', 'title-actions');
        return true;
      }, [markAt, tempAt]).catch(() => null), 15000);
      check(!!beside, 'right after it, in the same title bar, is the hourglass button that starts a temporary conversation');
      await page.mouse.move(800, 600);
      await shot('07b-editor-title-mark-dark', { features: ['the last conversation from the editor title bar'],
        expect: 'At the right end of the chat tab\'s title bar, beside the split editor and "..." buttons, is a small light grey Agent Tower icon, the figure of its Marketplace icon drawn in outline: a panel on top with its lower corners cut off and two panels below it, left and right, with their inner upper corners cut off, the three joined by short lines. It is the same size and tone as the buttons next to it and the same shape as the Conversations icon in the activity bar, only smaller: the top panel wider than it is tall, the two below it about square, each with a slanted cut corner; it is not three circles beside long lines like a list. Right after it is a button of the same size and tone: an hourglass alone, a bar on top and one at the bottom, two curved sides that meet in the middle, and a little sand at the bottom.',
        part: '#workbench\\.parts\\.editor' });
      await shot('07d-editor-title-temp-dark', { features: ['a temporary conversation from the editor title bar'],
        expect: 'A close-up of the title bar\'s buttons. The Agent Tower button, the three panels joined by short lines, and right after it the hourglass button: an hourglass alone, with no panels, a bar on top and one at the bottom joined by two curved sides that meet in the middle, and a little sand piled at the bottom, about as tall as the Agent Tower button. Both are light grey like the buttons beside them, neither cut off nor touching the other.',
        part: '[data-test-shot="title-actions"]' });
      check(await setTheme('Default Light Modern', 'vs'), 'the window switches to the light theme for the title bar shots');
      await page.mouse.move(800, 600);
      await shot('07c-editor-title-mark-light', { features: ['the last conversation from the editor title bar'],
        expect: 'The same title bar in the light theme: the Agent Tower icon, the same three panels, is dark grey like the buttons beside it and readable on the light bar, its panels and the short lines between them distinct. So is the hourglass button right after it.',
        unchanged: 'The buttons and their order, apart from the colours of the theme.',
        part: '#workbench\\.parts\\.editor' });
      await shot('07e-editor-title-temp-light', { features: ['a temporary conversation from the editor title bar'],
        expect: 'The same close-up in the light theme: the Agent Tower button and the hourglass button after it are dark grey like the buttons beside them and readable on the light bar, the bars, sides and sand of the hourglass distinct.',
        unchanged: 'The buttons, their shapes and their order, apart from the colours of the theme.',
        part: '[data-test-shot="title-actions"]' });
      check(await setTheme('Default Dark Modern', 'vs-dark'), 'the window switches back to the dark theme');
      if (mark) {
        /* A file in front: the mark brings this conversation's tab back rather than starting another. */
        await call(`const d = await vscode.workspace.openTextDocument({ content: "" }); await vscode.window.showTextDocument(d, { preview: false }); return true;`);
        await page.waitForSelector(markAt, { timeout: 15000 }).catch(() => null);
        const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat").length;`);
        const before = await chatTabs();
        await viaUi('agentTower.chat.openLastConversation', () => page.locator(markAt).first().click());
        const back = await until(() => call(`const t = vscode.window.tabGroups.activeTabGroup.activeTab;
          return t && t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat" ? "agenttowerchat-session:/" + t.input.uri.path.split("/")[1] : null;`)
          .then((u) => (u === `agenttowerchat-session:/${sessionId}` ? u : null)), 30000);
        const after = await chatTabs();
        check(!!back && after === before, 'clicking the mark brings the chat tab used last back to the front, with no new conversation', { back, before, after });
      }
    } catch (e) { await stopped(e); }

    if (await step('split')) try {
      // 8. With a split to the right in front, a new conversation opens in a group of its own beside it, which is locked
      // (agentTower.chat.lockEditorGroups, on by default): a file opened from there goes to another group, and the next
      // conversation joins the first. With the setting off, conversations open in the main editor area and no split is added.
      const split = () => call(`const chats = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat");
        if (chats.length) await vscode.window.tabGroups.close(chats);
        for (const g of vscode.window.tabGroups.all.filter((x) => x.viewColumn > 2)) await vscode.window.tabGroups.close(g);
        global.__splitLeft = await vscode.workspace.openTextDocument({ content: "" });
        await vscode.window.showTextDocument(global.__splitLeft, { viewColumn: vscode.ViewColumn.One, preview: false });
        global.__splitRight = await vscode.workspace.openTextDocument({ content: "" });
        await vscode.window.showTextDocument(global.__splitRight, { viewColumn: vscode.ViewColumn.Two, preview: false });
        return true;`);
      const layout = () => call(`return { groups: vscode.window.tabGroups.all.length, active: vscode.window.tabGroups.activeTabGroup.viewColumn,
        chat: vscode.window.tabGroups.all.flatMap((g) => g.tabs.filter((t) => t.isActive && t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat").map(() => g.viewColumn)) };`);
      const chatsIn = (column) => call(`const g = vscode.window.tabGroups.all.find((x) => x.viewColumn === arg);
        return g ? g.tabs.filter((t) => t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat").length : 0;`, column);
      const newConversation = () => call('return vscode.commands.executeCommand("agentTower.chat.newConversation");');
      const showRight = () => call('await vscode.window.showTextDocument(global.__splitRight, { viewColumn: vscode.ViewColumn.Two, preview: false }); return true;');

      // 8a. On, as by default.
      await split();
      const before8 = await layout();
      check(before8.groups === 2 && before8.active === 2, 'the window has a split to the right, and it is the active group', before8);
      await newConversation();
      const first8 = await until(async () => { const l = await layout(); return l.chat.length ? l : null; }, 30000);
      check(!!first8 && first8.groups === 3 && first8.chat[0] === 3, 'a new conversation opens in a group of its own beside the split in front', first8);
      const file8 = await call(`const d = await vscode.workspace.openTextDocument({ content: "" });
        await vscode.window.showTextDocument(d, { preview: false });
        global.__splitFile = d;
        return { column: vscode.window.tabGroups.activeTabGroup.viewColumn, groups: vscode.window.tabGroups.all.length };`);
      check(!!file8 && file8.column !== 3 && file8.groups === 3, 'that group is locked: a file opened from it goes to another group', file8);
      await call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputText && x.input.uri.toString() === global.__splitFile.uri.toString());
        if (t) await vscode.window.tabGroups.close(t);
        return true;`);
      await showRight();
      await newConversation();
      const second8 = await until(async () => ((await chatsIn(3)) === 2 ? 2 : null), 30000);
      const after8 = await layout();
      check(second8 === 2 && after8.groups === 3, 'with the split in front again, the next conversation joins the first in that group', { second8, after8 });
      await page.mouse.move(800, 600);
      await shot('08-chat-group', { features: ['conversations open in a locked editor group of their own'],
        expect: 'Three editor groups side by side. The left and the middle one each have an untitled text tab; the right one has two chat tabs and a lock in its title bar, and the chat tab in front shows an empty conversation.',
        part: '#workbench\\.parts\\.editor' });

      // 8b. Off.
      await setting('agentTower.chat.lockEditorGroups', false);
      await split();
      const before8b = await layout();
      check(before8b.groups === 2 && before8b.active === 2, 'with the setting off, the window has the split to the right again, in front', before8b);
      await newConversation();
      const first8b = await until(async () => { const l = await layout(); return l.chat.length ? l : null; }, 30000);
      check(!!first8b && first8b.groups === 2 && first8b.chat[0] === 1, 'then a new conversation opens in the main editor area, and no split is added', first8b);
      await showRight();
      await newConversation();
      const second8b = await until(async () => ((await chatsIn(1)) === 2 ? 2 : null), 30000);
      const after8b = await layout();
      check(second8b === 2 && after8b.groups === 2, 'with the split in front again, the next conversation joins the first one in the main editor area', { second8b, after8b });
      await page.mouse.move(800, 600);
      await shot('08-main-editor-area', { features: ['conversations open in the main editor area'],
        expect: 'Two editor groups side by side. The left one is the main editor area, with untitled text tabs (one for each time the split step ran) and two chat tabs; the chat tab in front shows an empty conversation. The right one has only untitled text tabs.',
        part: '#workbench\\.parts\\.editor' });
      await setting('agentTower.chat.lockEditorGroups', undefined);
    } catch (e) { await stopped(e); }

    if (await step('tab-switch')) try {
      // 9. No frame shows a black disc while chat tabs are switched or a new one opens.
      const editorBox = await page.evaluate(() => { const r = document.querySelector('#workbench\\.parts\\.editor').getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height, page: window.innerWidth }; });
      const cdp = await page.context().newCDPSession(page);
      /* Captures the frames the window draws from just before `action` until `ms` after it. */
      const record = async (action, ms = 2000) => {
        const frames = [];
        const onFrame = (f) => { frames.push({ data: f.data, at: f.metadata.timestamp }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); };
        cdp.on('Page.screencastFrame', onFrame);
        await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
        await sleep(500);
        const from = frames.length;
        await action();
        await sleep(ms);
        await cdp.send('Page.stopScreencast').catch(() => {});
        cdp.off('Page.screencastFrame', onFrame);
        return frames.slice(from);
      };
      /* Counts the black or nearly black pixels in each frame's editor area. The dark theme paints that area #1f1f1f. It also
         counts the pixels in that area's lowest quarter that differ from the background: the page's input box is drawn there. */
      const paintOf = (frames) => page.evaluate(async ({ frames, box }) => {
        const counts = [];
        for (const { data } of frames) {
          const img = new Image();
          img.src = `data:image/png;base64,${data}`;
          await img.decode();
          const k = img.naturalWidth / box.page;
          const c = document.createElement('canvas');
          c.width = Math.round(box.width * k); c.height = Math.round(box.height * k);
          const g = c.getContext('2d');
          g.drawImage(img, box.x * k, box.y * k, c.width, c.height, 0, 0, c.width, c.height);
          const px = g.getImageData(0, 0, c.width, c.height).data;
          let black = 0, drawn = 0;
          const low = Math.floor(c.height * 0.75) * c.width * 4;
          for (let i = 0; i < px.length; i += 4) {
            if (px[i] <= 10 && px[i + 1] <= 10 && px[i + 2] <= 10) black++;
            if (i >= low && (Math.abs(px[i] - 31) > 12 || Math.abs(px[i + 1] - 31) > 12 || Math.abs(px[i + 2] - 31) > 12)) drawn++;
          }
          counts.push({ black: Math.round(black / (k * k)), drawn: Math.round(drawn / (k * k)) });
        }
        return counts;
      }, { frames, box: editorBox });
      /* A frame as a screenshot in look.json, like shot() makes. */
      const keepFrame = (name, data, entry) => {
        const full = path.join(shots, `${name}-full.png`);
        fs.writeFileSync(full, Buffer.from(data, 'base64'));
        const head = fs.readFileSync(full);
        steps.push({ name, features: entry.features, expect: entry.expect, unchanged: null, image: path.basename(full), full: path.basename(full),
          previous: previous ? path.basename(previous) : null, width: head.readUInt32BE(16), height: head.readUInt32BE(20), log: [] });
        previous = full;
        fs.writeFileSync(path.join(shots, 'look.json'), JSON.stringify(steps, null, 2));
      };
      /* The unstyled ring fills the page's width, some 200,000 black pixels here. */
      const DISC = 1500;
      const uris9 = await chatUris();
      check(uris9.length === 2, 'two chat tabs are open', uris9);
      if (uris9.length === 2) {
        await front(uris9[1]);
        let chat9 = await frameWith(page, '#input', 20000);
        check(!!chat9 && await chat9.evaluate(() => { window.__tabSwitchMark = 9; return true; }), 'a mark is set on the chat page in front');
        const bare = chat9 ? await chat9.evaluate(() => {
          const sheets = [...document.styleSheets];
          for (const s of sheets) s.disabled = true;
          const size = (el) => { const r = el.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; };
          const ring = document.querySelector('#ring svg');
          const out = { ring: ring ? size(ring) : 'none', fills: ring ? [...ring.querySelectorAll('circle')].map((c) => getComputedStyle(c).fill) : [],
            oversized: [...document.querySelectorAll('svg')].filter((v) => {
              const r = v.getBoundingClientRect();
              const w = Number(v.getAttribute('width')), h = Number(v.getAttribute('height'));
              return !(w && h) || Math.round(r.width) > w || Math.round(r.height) > h;
            }).map(size) };
          for (const s of sheets) s.disabled = false;
          return out;
        }) : null;
        check(!!bare && bare.ring === '16x16' && bare.fills.length === 2 && bare.fills.every((f) => f === 'none') && !bare.oversized.length,
          'with the stylesheet off, the ring stays 16 by 16 and unfilled, and every svg keeps the size written on it', bare);
        await front(uris9[0]);
        await sleep(1000);
        const back = await record(() => front(uris9[1]));
        const backPaint = await paintOf(back);
        const backBlack = backPaint.map((x) => x.black);
        check(back.length > 0 && Math.max(...backBlack) < DISC, 'while switching back to a chat tab, no frame shows a black disc in the editor area', { frames: back.length, black: backBlack });
        const shownAt = backPaint.findIndex((x) => x.drawn > 500);
        console.log(`  note  switching back: ${back.length} frames; the page shows in frame ${shownAt + 1}${shownAt >= 0 ? `, ${Math.round((back[shownAt].at - back[0].at) * 1000)} ms after the first` : ''}`);
        chat9 = await frameWith(page, '#input', 20000);
        const kept = chat9 ? await chat9.evaluate(() => window.__tabSwitchMark === 9) : false;
        check(kept, 'switching back shows the same page, mark and all');
        if (back.length) keepFrame('09-tab-switch-first-frame', back[0].data, { features: ['switching chat tabs'],
          expect: 'The first frame after switching back to an empty conversation: its tab is in front, and the chat area may still be the plain editor background. No black disc anywhere.' });
        if (shownAt >= 0) keepFrame('09b-tab-switch-page-shown', back[shownAt].data, { features: ['switching chat tabs'],
          expect: 'The first frame that shows the conversation\'s page: the empty-page hint in the middle and the message box at the bottom, with the model pill and the small ring in the row of buttons under its text. No unstyled controls.' });
        const hiddenText = 'Written while this tab was hidden.';
        await front(uris9[0]);
        await sleep(800);
        const hiddenId = uris9[1].replace(/^agenttowerchat-session:\//, '');
        const activity = async () => (((await ext('return api.test.conversations();')) || []).find((x) => x.sessionId === hiddenId) || {}).activity;
        /* The hidden tab's page, found by the mark set on it above: what its log says and how many rows it has. */
        const hiddenLog = async () => {
          for (const fr of page.frames()) {
            const r = await fr.evaluate((t) => (window.__tabSwitchMark === 9 && document.querySelector('#log')
              ? { said: document.querySelector('#log').textContent.includes(t), rows: document.querySelector('#log').children.length } : null), hiddenText).catch(() => null);
            if (r) return r;
          }
          return null;
        };
        const rowsBefore = ((await hiddenLog()) || { rows: -1 }).rows;
        await ext('await api.test.send(arg.id, arg.text); return true;', { id: hiddenId, text: `Say: ${hiddenText}` });
        await until(async () => ((await activity()) !== 'stopped' ? true : null), 10000);
        const endedHidden = await until(async () => ((await activity()) === 'stopped' ? true : null), 120000);
        check(!!endedHidden, 'the turn in the hidden tab ends before the tab is shown again');
        /* VS Code keeps the hidden tab's page, and the host goes on posting to it: the message and the reply's row are on it
           before it is shown. The reply's words are laid out in a frame of the page's, which an iframe out of sight does
           not get, so they are looked for once the tab is in front. */
        let seen = null;
        const held = await until(async () => { seen = await hiddenLog(); return seen && seen.said && seen.rows >= rowsBefore + 2 ? true : null; }, 5000);
        console.log(`  note  the hidden tab's page before it is shown: ${JSON.stringify({ rowsBefore, ...(seen || {}) })}`);
        check(!!held, 'the hidden tab\'s page holds the message and its reply\'s row before the tab is shown again', { rowsBefore, seen });
        await front(uris9[1]);
        chat9 = await frameWith(page, '#input', 20000);
        /* Once in the user message and once in the reply. */
        const late = chat9 ? await until(() => chat9.evaluate((t) => (document.querySelector('#log').textContent.split(t).length - 1 >= 2) || null, hiddenText), 10000) : null;
        check(!!late, 'the hidden tab\'s reply shows when the tab is back in front');
        const opened = await record(() => call('return vscode.commands.executeCommand("agentTower.chat.newConversation");'), 3000);
        const openedBlack = (await paintOf(opened)).map((x) => x.black);
        check(opened.length > 0 && Math.max(...openedBlack) < DISC, 'a new conversation opens without a black disc in any frame', { frames: opened.length, black: openedBlack });
      }
      await cdp.detach().catch(() => {});
    } catch (e) { await stopped(e); }

    if (await step('show-logs')) try {
      // 10. Show Logs, saving edited files before a message goes, the new-conversation key in a chat tab, and VS Code
      //     reopening a closed chat tab.
      await call('return vscode.commands.executeCommand("agentTower.chat.showLogs");');
      const logShown = await until(() => call(`return vscode.workspace.textDocuments.some((d) => d.uri.scheme === "output" && decodeURIComponent(d.uri.toString()).includes(arg)) || null;`, ID), 10000);
      check(!!logShown, "Show Logs opens the extension's log in the Output panel");
      await shot('10-show-logs', { features: ['show logs'], part: '#workbench\\.parts\\.panel',
        expect: 'The Output panel at the bottom shows the channel "Agent Tower Chat" with the chat pages\' log: lines with a time and [info], such as the source id and "activated" with the version.' });
      /* The panel would take a third of the window from the pictures of the steps that follow. */
      await call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});
      const chats10 = await chatUris();
      const folder10 = await call('return vscode.workspace.workspaceFolders[0].uri.fsPath;');
      const unsaved = path.join(folder10, 'autosave-me.txt');
      fs.writeFileSync(unsaved, 'as on disk\n');
      const dirty = await call(`const d = await vscode.workspace.openTextDocument(arg);
        const e = await vscode.window.showTextDocument(d, { viewColumn: vscode.ViewColumn.Two, preview: false });
        await e.edit((b) => b.replace(new vscode.Range(0, 0, d.lineCount, 0), "as in the editor\\n"));
        return d.isDirty;`, unsaved);
      check(dirty === true, 'a file edited in the editor is not saved yet', dirty);
      if (chats10.length) {
        await front(chats10[chats10.length - 1]);
        const chat10 = await frameWith(page, '#input', 20000);
        if (chat10) {
          await chat10.fill('#input', 'Reply with only the words: Sent once the files were saved. Use no tool.');
          await chat10.press('#input', 'Enter');
          await until(() => chat10.evaluate(() => document.querySelector('#log').textContent.includes('Sent once the files were saved.') || null), 20000);
          /* Lets the turn end, denying any request it makes, so that no conversation is still waiting during the later steps. */
          await until(async () => {
            const deny = await chat10.$('#log .permission:not(.settled) button[data-decision="deny"]');
            if (deny && await deny.isVisible()) await deny.click().catch(() => {});
            return (await chat10.evaluate(() => document.body.dataset.status)) === 'idle' ? true : null;
          }, real ? 180000 : 30000, 500);
        }
        const after = await call('const d = vscode.workspace.textDocuments.find((x) => x.uri.fsPath === vscode.Uri.file(arg).fsPath); return { dirty: !!d && d.isDirty };', unsaved);
        check(!after.dirty && fs.readFileSync(unsaved, 'utf8') === 'as in the editor\n', 'sending a message saves the edited file first, so OpenCode reads what the editor shows', after);
        /* With agentTower.chat.autosave off a message goes with the edited file left unsaved. */
        await setting('agentTower.chat.autosave', false);
        const dirtyAgain = await call(`const d = vscode.workspace.textDocuments.find((x) => x.uri.fsPath === vscode.Uri.file(arg).fsPath);
          const e = await vscode.window.showTextDocument(d, { viewColumn: vscode.ViewColumn.Two, preview: false });
          await e.edit((b) => b.replace(new vscode.Range(0, 0, d.lineCount, 0), "edited and not saved\\n"));
          return d.isDirty;`, unsaved);
        await front(chats10[chats10.length - 1]);
        const chat10b = await frameWith(page, '#input', 20000);
        if (chat10b) {
          await chat10b.fill('#input', 'Say: Sent with the file unsaved.');
          await chat10b.press('#input', 'Enter');
          await until(async () => (await chat10b.evaluate(() => document.body.dataset.status)) === 'idle'
            && await chat10b.evaluate(() => /Sent with the file unsaved\./.test(document.getElementById('log').textContent)) || null, real ? 180000 : 30000, 500);
        }
        const unsavedAfter = await call('const d = vscode.workspace.textDocuments.find((x) => x.uri.fsPath === vscode.Uri.file(arg).fsPath); return { dirty: !!d && d.isDirty };', unsaved);
        check(dirtyAgain === true && unsavedAfter.dirty && fs.readFileSync(unsaved, 'utf8') === 'as in the editor\n',
          'with agentTower.chat.autosave off a message goes without saving the edited file', { dirtyAgain, unsavedAfter });
        await setting('agentTower.chat.autosave', undefined);
        /* Put back as on disk, so that no window is left with an unsaved file. */
        await call(`const d = vscode.workspace.textDocuments.find((x) => x.uri.fsPath === vscode.Uri.file(arg).fsPath);
          if (d) { await vscode.window.showTextDocument(d, { viewColumn: vscode.ViewColumn.Two, preview: false }); await vscode.commands.executeCommand("workbench.action.files.revert"); }
          return true;`, unsaved).catch(() => {});
        if (process.platform !== 'win32') {
          await front(chats10[chats10.length - 1]);
          await sleep(500);
          const before = (await chatUris()).length;
          const key = process.platform === 'darwin' ? 'Meta+Shift+Escape' : 'Control+Shift+Escape';
          await viaUi('agentTower.chat.newConversationFromPage', () => page.keyboard.press(key));
          const more = await until(async () => ((await chatUris()).length > before ? true : null), 15000);
          check(!!more, `${key.replace(/Escape$/, 'Esc')} in a chat tab starts a new conversation`, { before, after: (await chatUris()).length });
        } else {
          console.log('  note  the new-conversation key is not pressed on Windows');
        }
        const reopen = chats10[0];
        await call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && "agenttowerchat-session:/" + x.input.uri.path.split("/")[1] === arg);
          await vscode.window.tabGroups.close(t); return true;`, reopen);
        await until(async () => (!(await chatUris()).includes(reopen) ? true : null), 10000);
        await call('await vscode.commands.executeCommand("workbench.action.reopenClosedEditor"); return true;');
        const back10 = await until(async () => ((await chatUris()).includes(reopen) ? true : null), 15000);
        const page10 = back10 ? await frameWith(page, '#input', 20000) : null;
        check(!!back10 && !!page10, "VS Code's Reopen Closed Editor brings a closed chat tab back with its page", { back: !!back10, page: !!page10 });
      }
    } catch (e) { await stopped(e); }
    await stepFiles.before('host-detach');
    if (!real && await step('host-detach')) try {
      /* A window of its own on the same home for lib/host-detach.js, which quits it and opens it again on the same
         folders: extensions, user data and control folders of its own, Agent Tower installed in it as in this one. */
      const ownWindow = (settings = {}) => {
        const q = { exts: path.join(root, 'exts-detach'), user: path.join(root, 'user-detach'), folder: p.folder, control: path.join(root, 'ctl-detach') };
        let installed = false;
        return {
          open: async () => {
            if (!installed) {
              for (const dir of [q.exts, q.user, q.control]) fs.mkdirSync(dir, { recursive: true });
              const r = code(['--install-extension', vsix, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], env);
              if (r.status !== 0) throw new Error(`installing ${vsix} for another window failed: ${r.out}`);
              writeSettings(q.user, { 'agentTower.chat.openCodeNewConversationModel': MODEL, 'agentTower.chat.engine': 'opencode', ...settings });
              installed = true;
            }
            const two = await open({ exe, profile: q, env, playwright, log: path.join(OUT, `vscode-detach-${Date.now()}.log`) });
            const ext2 = (body, arg, ms) => two.call(`${CHAT} ${body}`, arg, ms);
            await until(() => ext2('return !!(api && api.test);').catch(() => false), 60000);
            return { ...two, ext: ext2 };
          },
        };
      };
      if (process.platform === 'win32' || process.platform === 'darwin') await require('./lib/host-detach').run({ check, until, sleep, frameWith, home: p.home, chatHome: p.agentHome, root, window: ownWindow });
      else console.log('  note  host-detach runs on Windows and macOS; agent-host checks with its reloads that the host outlives the extension host here');
    } catch (e) { await stopped(e); }
    await stepFiles.before('tab-icons');
    if (!real && await step('tab-icons')) try {
      /* Windows of their own for lib/tab-icons.js, one after the other, on a home, a chat home and a Codex home of their
         own, so that its conversations stay out of this window's. */
      const homes = { home: path.join(root, 'home-icons'), chat: path.join(root, 'agent-home-icons'), codex: path.join(root, 'codex-home-icons') };
      const own = cleanEnv(homes.home, {});
      const qEnv = { ...env, AGENT_TOWER_CHAT_HOME: homes.chat, CODEX_HOME: homes.codex,
        ...Object.fromEntries(['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA'].filter((k) => k in own && k in env).map((k) => [k, own[k]])) };
      for (const k of ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'AGENT_TOWER_CHAT_HOME', 'CODEX_HOME']) if (qEnv[k]) fs.mkdirSync(qEnv[k], { recursive: true });
      /* A window named `name` with Agent Tower and the .vsix files `more` installed in a profile of its own. */
      const openOwn = async (name, more = []) => {
        const q = { exts: path.join(root, `exts-${name}`), user: path.join(root, `user-${name}`), folder: p.folder, control: path.join(root, `ctl-${name}`) };
        for (const dir of [q.exts, q.user, q.control]) fs.mkdirSync(dir, { recursive: true });
        for (const x of [vsix, ...more]) {
          const r = code(['--install-extension', x, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], qEnv);
          if (r.status !== 0) throw new Error(`installing ${x} for window ${name} failed: ${r.out}`);
        }
        /* With the Marketplace in reach, VS Code puts Claude Code's own release in the place of its stand-in a few seconds
           after the start, with its updates turned off as well: the window gets a proxy that answers nothing. */
        writeSettings(q.user, { 'agentTower.chat.openCodeNewConversationModel': MODEL, 'agentTower.chat.engine': 'opencode', 'agentTower.chat.runInBackground': false,
          'http.proxy': 'http://127.0.0.1:9', 'http.proxySupport': 'override', 'http.noProxy': ['127.0.0.1', 'localhost'] });
        const two = await open({ exe, profile: q, env: qEnv, playwright, log: path.join(OUT, `vscode-icons-${name}.log`) });
        const ext2 = (body, arg, ms) => two.call(`${CHAT} ${body}`, arg, ms);
        await until(() => ext2('return !!(api && api.test);').catch(() => false), 60000);
        return { ...two, ext: ext2 };
      };
      await require('./lib/tab-icons').run({ check, shot, until, sleep, own: openOwn, dir: path.join(root, 'stand-ins-icons') });
    } catch (e) { await stopped(e); }
    if (!real && await step('agent-logos')) try {
      /* A window of its own for lib/agent-logos.js, on a home, a chat home and a Codex home of its own, so that its
         conversations of each agent stay out of this window's; the stand-ins are its agents' channels from the start. */
      const logos = require('./lib/agent-logos');
      const homes = cleanEnv(path.join(root, 'home-logos'), {});
      const qEnv = { ...env, AGENT_TOWER_CHAT_HOME: path.join(root, 'agent-home-logos'), CODEX_HOME: path.join(root, 'codex-home-logos'),
        ...Object.fromEntries(['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA'].filter((k) => k in homes && k in env).map((k) => [k, homes[k]])) };
      for (const k of ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'AGENT_TOWER_CHAT_HOME', 'CODEX_HOME']) if (qEnv[k]) fs.mkdirSync(qEnv[k], { recursive: true });
      const q = { exts: path.join(root, 'exts-logos'), user: path.join(root, 'user-logos'), folder: p.folder, control: path.join(root, 'ctl-logos') };
      for (const dir of [q.exts, q.user, q.control]) fs.mkdirSync(dir, { recursive: true });
      const r = code(['--install-extension', vsix, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], qEnv);
      if (r.status !== 0) throw new Error(`installing ${vsix} for the logos' window failed: ${r.out}`);
      writeSettings(q.user, { 'agentTower.chat.openCodeNewConversationModel': MODEL, 'agentTower.chat.engine': 'opencode', 'agentTower.chat.runInBackground': false,
        'http.proxy': 'http://127.0.0.1:9', 'http.proxySupport': 'override', 'http.noProxy': ['127.0.0.1', 'localhost'], ...logos.settings(root) });
      const two = await open({ exe, profile: q, env: qEnv, playwright, log: path.join(OUT, 'vscode-logos.log') });
      const ext2 = (body, arg, ms) => two.call(`${CHAT} ${body}`, arg, ms);
      await until(() => ext2('return !!(api && api.test);').catch(() => false), 60000);
      try { await logos.run({ check, shot, until, sleep, window: { ...two, ext: ext2 }, folder: p.folder }); } finally {
        try { fs.cpSync(path.join(q.user, 'logs'), path.join(OUT, 'vscode-logs-logos'), { recursive: true }); } catch (e) { console.log(`  note  the logos window's logs were not copied: ${e.message}`); }
      }
    } catch (e) { await stopped(e); }
    if (!real && await step('new-entries')) try {
      /* lib/new-entries.js gets its own window on its own folder, as agent-logos does, with the stand-ins as the
         agents' channels. agentTower.chat.engine is auto and agentTower.chat.openCodeNewConversationModel a model,
         which picks no agent: before anything is picked on the New bar, the bar and every way of starting a
         conversation use Claude Code, the first agent found. */
      const logos = require('./lib/agent-logos');
      const entries = require('./lib/new-entries');
      const homes = cleanEnv(path.join(root, 'home-entries'), {});
      const qEnv = { ...env, AGENT_TOWER_CHAT_HOME: path.join(root, 'agent-home-entries'), CODEX_HOME: path.join(root, 'codex-home-entries'),
        ...Object.fromEntries(['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA'].filter((k) => k in homes && k in env).map((k) => [k, homes[k]])) };
      for (const k of ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'AGENT_TOWER_CHAT_HOME', 'CODEX_HOME']) if (qEnv[k]) fs.mkdirSync(qEnv[k], { recursive: true });
      const own = entries.prepare(path.join(root, 'folder-entries'));
      const q = { exts: path.join(root, 'exts-entries'), user: path.join(root, 'user-entries'), folder: own.folder, control: path.join(root, 'ctl-entries') };
      for (const dir of [q.exts, q.user, q.control]) fs.mkdirSync(dir, { recursive: true });
      const r = code(['--install-extension', vsix, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], qEnv);
      if (r.status !== 0) throw new Error(`installing ${vsix} for the new entries' window failed: ${r.out}`);
      writeSettings(q.user, { 'agentTower.chat.openCodeNewConversationModel': MODEL, 'agentTower.chat.engine': 'auto', 'agentTower.chat.runInBackground': false,
        'http.proxy': 'http://127.0.0.1:9', 'http.proxySupport': 'override', 'http.noProxy': ['127.0.0.1', 'localhost'], ...logos.settings(root) });
      const two = await open({ exe, profile: q, env: qEnv, playwright, log: path.join(OUT, 'vscode-entries.log') });
      const ext2 = (body, arg, ms) => two.call(`${CHAT} ${body}`, arg, ms);
      await until(() => ext2('return !!(api && api.test);').catch(() => false), 60000);
      try { await entries.run({ check, shot, until, sleep, window: { ...two, ext: ext2 }, folder: own.folder, file: own.file }); } finally {
        try { fs.cpSync(path.join(q.user, 'logs'), path.join(OUT, 'vscode-logs-entries'), { recursive: true }); } catch (e) { console.log(`  note  the new entries' window's logs were not copied: ${e.message}`); }
        try { await two.close(); } catch (_) { /* gone */ }
      }
    } catch (e) { await stopped(e); }
    if (!real && await step('restored-reveal')) try {
      /* A window of its own for lib/restored-reveal.js, which quits it and opens it again on the same folders: a home,
         a chat home and a Codex home of its own as well, so that its conversations stay out of this window's. */
      const q = { exts: path.join(root, 'exts-reveal'), user: path.join(root, 'user-reveal'), folder: p.folder, control: path.join(root, 'ctl-reveal') };
      const homes = cleanEnv(path.join(root, 'home-reveal'), {});
      const qEnv = { ...env, AGENT_TOWER_CHAT_HOME: path.join(root, 'agent-home-reveal'), CODEX_HOME: path.join(root, 'codex-home-reveal'),
        ...Object.fromEntries(['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA'].filter((k) => k in homes && k in env).map((k) => [k, homes[k]])) };
      for (const k of ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'AGENT_TOWER_CHAT_HOME', 'CODEX_HOME']) if (qEnv[k]) fs.mkdirSync(qEnv[k], { recursive: true });
      let installed = false;
      const own = async () => {
        if (!installed) {
          for (const dir of [q.exts, q.user, q.control]) fs.mkdirSync(dir, { recursive: true });
          const r = code(['--install-extension', vsix, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], qEnv);
          if (r.status !== 0) throw new Error(`installing ${vsix} for another window failed: ${r.out}`);
          writeSettings(q.user, { 'agentTower.chat.openCodeNewConversationModel': MODEL, 'agentTower.chat.engine': 'opencode', 'agentTower.chat.runInBackground': false });
          installed = true;
        }
        const two = await open({ exe, profile: q, env: qEnv, playwright, log: path.join(OUT, `vscode-reveal-${Date.now()}.log`) });
        const ext2 = (body, arg, ms) => two.call(`${CHAT} ${body}`, arg, ms);
        await until(() => ext2('return !!(api && api.test);').catch(() => false), 60000);
        /* For a failed check: the chat's record of its tabs (chat/src/host/tab-record.js) and the end of its log. */
        const seen = () => {
          const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return ''; } };
          const ws = path.join(q.user, 'User', 'workspaceStorage');
          const records = (fs.existsSync(ws) ? fs.readdirSync(ws) : []).map((d) => read(path.join(ws, d, ID, 'chat-tabs.json'))).filter(Boolean);
          /* Every session folder's windows, as lib/key-times.js reads the log: the newest folder by name may be one a
             later launch left with no window in it. */
          const logs = path.join(q.user, 'logs');
          const windows = (dir) => { try { return fs.readdirSync(dir).filter((d) => d.startsWith('window')); } catch (_) { return []; } };
          const chatLog = fs.existsSync(logs) ? fs.readdirSync(logs).sort().flatMap((s) => windows(path.join(logs, s)).map((d) => read(path.join(logs, s, d, 'exthost', ID, 'Agent Tower Chat.log')))).join('\n') : '';
          return { records, log: chatLog.split(/\r?\n/).slice(-15) };
        };
        return { ...two, ext: ext2, open: own, seen,
          /* VS Code's Quit command, as the user quits it; then only the DevTools connection goes, since close() would end
             the tree of a process id that may be another's by now. */
          quit: async () => {
            await two.call('setTimeout(() => vscode.commands.executeCommand("workbench.action.quit"), 200); return true;').catch(() => {});
            const gone = await until(() => (two.proc.exitCode !== null || two.proc.signalCode !== null ? true : null), 60000, 500);
            try { await two.browser.close(); } catch (_) { /* gone */ }
            return !!gone;
          } };
      };
      await require('./lib/restored-reveal').run({ page, call, ext, check, shot, until, sleep, reload: w.reload, own, second, plans: path.join(p.agentHome, 'plans') });
    } catch (e) { await stopped(e); }
    await stepFiles.before('old-settings');
    if (!real && await step('old-settings')) try {
      /* A window of its own for lib/old-settings.js, on a home, a chat home and a Codex home of its own, that starts with
         the replaced extensions' settings in its user settings, so that Agent Tower carries them over as it first starts. */
      /* A folder of its own, whose settings hold values of the old extensions' window settings (lib/old-settings.js WORKSPACE). */
      const oldFolder = path.join(root, 'folder-old-settings');
      const q = { exts: path.join(root, 'exts-old-settings'), user: path.join(root, 'user-old-settings'), folder: oldFolder, control: path.join(root, 'ctl-old-settings') };
      const homes = cleanEnv(path.join(root, 'home-old-settings'), {});
      const qEnv = { ...env, AGENT_TOWER_CHAT_HOME: path.join(root, 'agent-home-old-settings'), CODEX_HOME: path.join(root, 'codex-home-old-settings'),
        ...Object.fromEntries(['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA'].filter((k) => k in homes && k in env).map((k) => [k, homes[k]])) };
      for (const k of ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'AGENT_TOWER_CHAT_HOME', 'CODEX_HOME']) if (qEnv[k]) fs.mkdirSync(qEnv[k], { recursive: true });
      const oldSettings = require('./lib/old-settings');
      const own = async () => {
        for (const dir of [q.exts, q.user, q.control]) fs.mkdirSync(dir, { recursive: true });
        fs.mkdirSync(path.join(oldFolder, '.vscode'), { recursive: true });
        fs.writeFileSync(path.join(oldFolder, '.vscode', 'settings.json'), `${JSON.stringify(oldSettings.WORKSPACE, null, 2)}\n`);
        const r = code(['--install-extension', vsix, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], qEnv);
        if (r.status !== 0) throw new Error(`installing ${vsix} for another window failed: ${r.out}`);
        /* Breadcrumbs would put this run's temporary folders in the picture of the settings file. */
        writeSettings(q.user, { 'agentTower.chat.openCodeNewConversationModel': MODEL, 'agentTower.chat.engine': 'opencode', 'agentTower.chat.runInBackground': false, 'breadcrumbs.enabled': false, ...oldSettings.OLD });
        const two = await open({ exe, profile: q, env: qEnv, playwright, log: path.join(OUT, 'vscode-old-settings.log') });
        const ext2 = (body, arg, ms) => two.call(`${CHAT} ${body}`, arg, ms);
        await until(() => ext2('return !!(api && api.test);').catch(() => false), 60000);
        return { ...two, ext: ext2 };
      };
      await oldSettings.run({ check, shot, until, sleep, frameWith, own, settingsFile: path.join(q.user, 'User', 'settings.json'), folder: oldFolder, home: homes.HOME });
    } catch (e) { await stopped(e); }
    if (!real && await step('official-move')) try {
      /* A window of its own for lib/official-move.js, on a home, a chat home and a Codex home of its own, that first
         starts with a stand-in of Claude Code Plus installed beside Agent Tower and uninstalls it later. */
      const om = require('./lib/official-move');
      const q = { exts: path.join(root, 'exts-official-move'), user: path.join(root, 'user-official-move'), folder: p.folder, control: path.join(root, 'ctl-official-move') };
      const homes = cleanEnv(path.join(root, 'home-official-move'), {});
      const qEnv = { ...env, AGENT_TOWER_CHAT_HOME: path.join(root, 'agent-home-official-move'), CODEX_HOME: path.join(root, 'codex-home-official-move'),
        ...Object.fromEntries(['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA'].filter((k) => k in homes && k in env).map((k) => [k, homes[k]])) };
      for (const k of ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'AGENT_TOWER_CHAT_HOME', 'CODEX_HOME']) if (qEnv[k]) fs.mkdirSync(qEnv[k], { recursive: true });
      for (const dir of [q.exts, q.user, q.control]) fs.mkdirSync(dir, { recursive: true });
      const standIn = require('./lib/tab-icons').pack(path.join(root, 'stand-ins-official-move'), om.OLD_ID, {});
      for (const x of [vsix, standIn]) {
        const r = code(['--install-extension', x, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], qEnv);
        if (r.status !== 0) throw new Error(`installing ${x} for the official tabs' window failed: ${r.out}`);
      }
      /* No Marketplace, so that VS Code puts no release of Claude Code Plus in the place of its stand-in. */
      writeSettings(q.user, { 'agentTower.chat.openCodeNewConversationModel': MODEL, 'agentTower.chat.engine': 'opencode', 'agentTower.chat.runInBackground': false,
        'http.proxy': 'http://127.0.0.1:9', 'http.proxySupport': 'override', 'http.noProxy': ['127.0.0.1', 'localhost'] });
      const two = await open({ exe, profile: q, env: qEnv, playwright, log: path.join(OUT, 'vscode-official-move.log') });
      const ext2 = (body, arg, ms) => two.call(`${CHAT} ${body}`, arg, ms);
      try {
        await until(() => ext2('return !!(api && api.test);').catch(() => false), 60000);
        await om.run({ check, shot, until, sleep, window: { ...two, ext: ext2 } });
      } finally {
        try { fs.cpSync(path.join(q.user, 'logs'), path.join(OUT, 'vscode-logs-official-move'), { recursive: true }); } catch (e) { console.log(`  note  the official tabs' window's logs were not copied: ${e.message}`); }
        await two.close().catch(() => {});
      }
    } catch (e) { await stopped(e); }
    await stepFiles.before('host-autostop');
    if (!real && await step('host-autostop')) try {
      /* A window of its own for lib/host-autostop.js, which quits it and opens it again on the same folders: a home, a
         chat home and a Codex home of its own, so that its conversation host and its Claude Code folder are its own, its
         Claude Code channel the stand-in claude program, and the processes idle sooner (AGENT_TOWER_CHAT_TEST_PROC_IDLE_MS). */
      const q = { exts: path.join(root, 'exts-autostop'), user: path.join(root, 'user-autostop'), folder: p.folder, control: path.join(root, 'ctl-autostop') };
      const homeA = path.join(root, 'home-autostop');
      const homes = cleanEnv(homeA, {});
      const qEnv = { ...env, AGENT_TOWER_CHAT_HOME: path.join(root, 'agent-home-autostop'), CODEX_HOME: path.join(root, 'codex-home-autostop'), AGENT_TOWER_CHAT_TEST_PROC_IDLE_MS: '15000',
        ...Object.fromEntries(['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA'].filter((k) => k in homes && k in env).map((k) => [k, homes[k]])) };
      for (const k of ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'AGENT_TOWER_CHAT_HOME', 'CODEX_HOME']) if (qEnv[k]) fs.mkdirSync(qEnv[k], { recursive: true });
      const standInLog = path.join(root, 'autostop-stand-in.jsonl');
      let installed = false;
      const ownWindow = async () => {
        if (!installed) {
          for (const dir of [q.exts, q.user, q.control]) fs.mkdirSync(dir, { recursive: true });
          const r = code(['--install-extension', vsix, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], qEnv);
          if (r.status !== 0) throw new Error(`installing ${vsix} for the host-autostop window failed: ${r.out}`);
          writeSettings(q.user, { 'agentTower.chat.openCodeNewConversationModel': MODEL, 'agentTower.chat.engine': 'opencode', 'agentTower.chat.runInBackground': true,
            'agentTower.chat.claude.channels': [{ name: 'Stand-in', program: process.execPath, args: [path.join(__dirname, 'helper', 'claude-stand-in.js')], env: { CLAUDE_STAND_IN_LOG: standInLog } }] });
          installed = true;
        }
        const two = await open({ exe, profile: q, env: qEnv, playwright, log: path.join(OUT, `vscode-autostop-${Date.now()}.log`) });
        const ext2 = (body, arg, ms) => two.call(`${CHAT} ${body}`, arg, ms);
        await until(() => ext2('return !!(api && api.test);').catch(() => false), 60000);
        return { ...two, ext: ext2 };
      };
      await require('./lib/host-autostop').run({ check, shot, until, sleep, frameWith, open: ownWindow, home: homeA, folder: p.folder, env: qEnv, log: standInLog,
        termLog: path.join(root, 'autostop-terminal.jsonl'), out: OUT });
    } catch (e) { await stopped(e); }
    await stepFiles.before('host-autostop-reload');
    if (!real && await step('host-autostop-reload')) try {
      /* A window of its own for lib/host-autostop-reload.js, which reloads it: a home, a chat home and a Codex home of its
         own, as for host-autostop, its Claude Code channel the stand-in claude program, and the processes idle sooner
         (AGENT_TOWER_CHAT_TEST_PROC_IDLE_MS). */
      const q = { exts: path.join(root, 'exts-autostop-reload'), user: path.join(root, 'user-autostop-reload'), folder: p.folder, control: path.join(root, 'ctl-autostop-reload') };
      const homeR = path.join(root, 'home-autostop-reload');
      const homes = cleanEnv(homeR, {});
      const qEnv = { ...env, AGENT_TOWER_CHAT_HOME: path.join(root, 'agent-home-autostop-reload'), CODEX_HOME: path.join(root, 'codex-home-autostop-reload'), AGENT_TOWER_CHAT_TEST_PROC_IDLE_MS: '15000',
        ...Object.fromEntries(['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA'].filter((k) => k in homes && k in env).map((k) => [k, homes[k]])) };
      for (const k of ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'AGENT_TOWER_CHAT_HOME', 'CODEX_HOME']) if (qEnv[k]) fs.mkdirSync(qEnv[k], { recursive: true });
      const standInLog = path.join(root, 'autostop-reload-stand-in.jsonl');
      let installed = false;
      const ownWindow = async () => {
        if (!installed) {
          for (const dir of [q.exts, q.user, q.control]) fs.mkdirSync(dir, { recursive: true });
          const r = code(['--install-extension', vsix, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], qEnv);
          if (r.status !== 0) throw new Error(`installing ${vsix} for the host-autostop-reload window failed: ${r.out}`);
          writeSettings(q.user, { 'agentTower.chat.openCodeNewConversationModel': MODEL, 'agentTower.chat.engine': 'opencode', 'agentTower.chat.runInBackground': true,
            'agentTower.chat.claude.channels': [{ name: 'Stand-in', program: process.execPath, args: [path.join(__dirname, 'helper', 'claude-stand-in.js')], env: { CLAUDE_STAND_IN_LOG: standInLog } }] });
          installed = true;
        }
        const two = await open({ exe, profile: q, env: qEnv, playwright, log: path.join(OUT, `vscode-autostop-reload-${Date.now()}.log`) });
        const ext2 = (body, arg, ms) => two.call(`${CHAT} ${body}`, arg, ms);
        await until(() => ext2('return !!(api && api.test);').catch(() => false), 60000);
        return { ...two, ext: ext2 };
      };
      await require('./lib/host-autostop-reload').run({ check, shot, until, sleep, frameWith, open: ownWindow, home: homeR, folder: p.folder, env: qEnv, log: standInLog,
        termLog: path.join(root, 'autostop-reload-terminal.jsonl'), out: OUT });
    } catch (e) { await stopped(e); }
    if (!real && await step('host-wake')) try {
      /* lib/host-wake.js gets a window of its own, as temp-close does, with its conversations in the conversation host
         and its own home, chat home and Codex home; Claude Code runs on the stand-in claude program, Codex on the
         stand-in app-server and OpenCode on the fake backend with no demo turns. */
      const q = { exts: path.join(root, 'exts-hostwake'), user: path.join(root, 'user-hostwake'), folder: p.folder, control: path.join(root, 'ctl-hostwake') };
      const homeW = path.join(root, 'home-hostwake');
      const homes = cleanEnv(homeW, {});
      const qEnv = { ...env, AGENT_TOWER_CHAT_HOME: path.join(root, 'agent-home-hostwake'), CODEX_HOME: path.join(root, 'codex-home-hostwake'), AGENT_TOWER_CHAT_FAKE_PLAIN: '1',
        ...Object.fromEntries(['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA'].filter((k) => k in homes && k in env).map((k) => [k, homes[k]])) };
      for (const k of ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'AGENT_TOWER_CHAT_HOME', 'CODEX_HOME']) if (qEnv[k]) fs.mkdirSync(qEnv[k], { recursive: true });
      const standInLog = path.join(root, 'hostwake-stand-in.jsonl');
      const codexLog = path.join(root, 'hostwake-codex.jsonl');
      let installed = false, last = null;
      const ownWindow = async () => {
        if (!installed) {
          for (const dir of [q.exts, q.user, q.control]) fs.mkdirSync(dir, { recursive: true });
          const r = code(['--install-extension', vsix, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], qEnv);
          if (r.status !== 0) throw new Error(`installing ${vsix} for the host-wake window failed: ${r.out}`);
          writeSettings(q.user, { 'agentTower.chat.openCodeNewConversationModel': MODEL, 'agentTower.chat.engine': 'opencode', 'agentTower.chat.runInBackground': true,
            'agentTower.chat.claude.channels': [{ name: 'Stand-in', program: process.execPath, args: [path.join(__dirname, 'helper', 'claude-stand-in.js')], env: { CLAUDE_STAND_IN_LOG: standInLog, CLAUDE_STAND_IN_TRANSCRIPT: '1' } }],
            'agentTower.chat.codex.channels': [{ name: 'Codex stand-in', program: process.execPath, args: [path.join(ROOT, 'test', 'fake-codex-app-server.js')],
              env: { FAKE_CODEX_LOG: codexLog, FAKE_CODEX_EXTRA: path.join(ROOT, 'test', 'fake-codex', 'host-wake.js'), FAKE_CODEX_WAKE_FILE: path.join(root, 'hostwake-codex-threads.json') } }] });
          installed = true;
        }
        const two = await open({ exe, profile: q, env: qEnv, playwright, log: path.join(OUT, `vscode-hostwake-${Date.now()}.log`) });
        const ext2 = (body, arg, ms) => two.call(`${CHAT} ${body}`, arg, ms);
        await until(() => ext2('return !!(api && api.test);').catch(() => false), 60000);
        last = { ...two, ext: ext2 };
        return last;
      };
      try {
        await require('./lib/host-wake').run({ check, shot: (name, o) => shot(name, Object.assign({ on: last && last.page }, o)), until, sleep, open: ownWindow, home: homeW, standInLog, codexLog });
      } finally {
        try { fs.cpSync(path.join(q.user, 'logs'), path.join(OUT, 'vscode-logs-hostwake'), { recursive: true }); } catch (e) { console.log(`  note  the host-wake window's logs were not copied: ${e.message}`); }
        for (const f of [standInLog, codexLog]) { try { fs.copyFileSync(f, path.join(OUT, path.basename(f))); } catch (_) { /* none written */ } }
      }
    } catch (e) { await stopped(e); }
    if (!real && await step('scheduled-map')) try {
      /* lib/scheduled-map.js gets a window of its own, as host-wake does, with its conversations in the conversation host,
         which keeps the scheduled tasks, its own home and chat home, agentTower.chat.scheduledTasks on, and OpenCode on
         the fake backend with no demo turns. */
      const q = { exts: path.join(root, 'exts-schedmap'), user: path.join(root, 'user-schedmap'), folder: p.folder, control: path.join(root, 'ctl-schedmap') };
      const homeS = path.join(root, 'home-schedmap');
      const homes = cleanEnv(homeS, {});
      const qEnv = { ...env, AGENT_TOWER_CHAT_HOME: path.join(root, 'agent-home-schedmap'), AGENT_TOWER_CHAT_FAKE_PLAIN: '1',
        ...Object.fromEntries(['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA'].filter((k) => k in homes && k in env).map((k) => [k, homes[k]])) };
      for (const k of ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'AGENT_TOWER_CHAT_HOME']) if (qEnv[k]) fs.mkdirSync(qEnv[k], { recursive: true });
      let installed = false, last = null;
      const ownWindow = async () => {
        if (!installed) {
          for (const dir of [q.exts, q.user, q.control]) fs.mkdirSync(dir, { recursive: true });
          const r = code(['--install-extension', vsix, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], qEnv);
          if (r.status !== 0) throw new Error(`installing ${vsix} for the scheduled-map window failed: ${r.out}`);
          writeSettings(q.user, { 'agentTower.chat.openCodeNewConversationModel': MODEL, 'agentTower.chat.engine': 'opencode', 'agentTower.chat.runInBackground': true, 'agentTower.chat.scheduledTasks': true });
          installed = true;
        }
        const two = await open({ exe, profile: q, env: qEnv, playwright, log: path.join(OUT, `vscode-schedmap-${Date.now()}.log`) });
        const ext2 = (body, arg, ms) => two.call(`${CHAT} ${body}`, arg, ms);
        await until(() => ext2('return !!(api && api.test);').catch(() => false), 60000);
        last = { ...two, ext: ext2 };
        return last;
      };
      try {
        await require('./lib/scheduled-map').run({ check, shot: (name, o) => shot(name, Object.assign({ on: last && last.page }, o)), until, sleep, open: ownWindow, home: homeS });
      } finally {
        try { fs.cpSync(path.join(q.user, 'logs'), path.join(OUT, 'vscode-logs-schedmap'), { recursive: true }); } catch (e) { console.log(`  note  the scheduled-map window's logs were not copied: ${e.message}`); }
      }
    } catch (e) { await stopped(e); }
    if (!real && await step('temp-close')) try {
      /* lib/temp-close.js gets a window of its own, with its conversations in the conversation host and its own home,
         chat home and Codex home; Claude Code runs on the stand-in claude program, Codex on the stand-in app-server and
         OpenCode on the fake backend with no demo turns. */
      const q = { exts: path.join(root, 'exts-tempclose'), user: path.join(root, 'user-tempclose'), folder: p.folder, control: path.join(root, 'ctl-tempclose') };
      const homeT = path.join(root, 'home-tempclose');
      const homes = cleanEnv(homeT, {});
      const qEnv = { ...env, AGENT_TOWER_CHAT_HOME: path.join(root, 'agent-home-tempclose'), CODEX_HOME: path.join(root, 'codex-home-tempclose'), AGENT_TOWER_CHAT_FAKE_PLAIN: '1',
        ...Object.fromEntries(['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA'].filter((k) => k in homes && k in env).map((k) => [k, homes[k]])) };
      for (const k of ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'AGENT_TOWER_CHAT_HOME', 'CODEX_HOME']) if (qEnv[k]) fs.mkdirSync(qEnv[k], { recursive: true });
      const standInLog = path.join(root, 'tempclose-stand-in.jsonl');
      const codexLog = path.join(root, 'tempclose-codex.jsonl');
      const extras = [path.join(ROOT, 'test', 'fake-codex', 'cxtemprename.js'), path.join(ROOT, 'test', 'fake-codex', 'tempclose.js')].join(path.delimiter);
      let installed = false, last = null;
      const ownWindow = async () => {
        if (!installed) {
          for (const dir of [q.exts, q.user, q.control]) fs.mkdirSync(dir, { recursive: true });
          const r = code(['--install-extension', vsix, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], qEnv);
          if (r.status !== 0) throw new Error(`installing ${vsix} for the temp-close window failed: ${r.out}`);
          writeSettings(q.user, { 'agentTower.chat.openCodeNewConversationModel': MODEL, 'agentTower.chat.engine': 'opencode', 'agentTower.chat.runInBackground': true,
            'agentTower.chat.claude.channels': [{ name: 'Stand-in', program: process.execPath, args: [path.join(__dirname, 'helper', 'claude-stand-in.js')], env: { CLAUDE_STAND_IN_LOG: standInLog, CLAUDE_STAND_IN_TRANSCRIPT: '1', CLAUDE_STAND_IN_PROFILE: 'tempclose' } }],
            'agentTower.chat.codex.channels': [{ name: 'Codex stand-in', program: process.execPath, args: [path.join(ROOT, 'test', 'fake-codex-app-server.js')], env: { FAKE_CODEX_LOG: codexLog, FAKE_CODEX_EXTRA: extras } }] });
          installed = true;
        }
        const two = await open({ exe, profile: q, env: qEnv, playwright, log: path.join(OUT, `vscode-tempclose-${Date.now()}.log`) });
        const ext2 = (body, arg, ms) => two.call(`${CHAT} ${body}`, arg, ms);
        await until(() => ext2('return !!(api && api.test);').catch(() => false), 60000);
        last = { ...two, ext: ext2 };
        return last;
      };
      try {
        await require('./lib/temp-close').run({ check, shot: (name, o) => shot(name, Object.assign({ on: last && last.page }, o)), until, sleep, open: ownWindow, standInLog });
      } finally {
        try { fs.cpSync(path.join(q.user, 'logs'), path.join(OUT, 'vscode-logs-tempclose'), { recursive: true }); } catch (e) { console.log(`  note  the temp-close window's logs were not copied: ${e.message}`); }
        for (const f of [standInLog, codexLog]) { try { fs.copyFileSync(f, path.join(OUT, path.basename(f))); } catch (_) { /* none written */ } }
      }
    } catch (e) { await stopped(e); }
    if (!real && await step('temp-mark')) try {
      /* lib/temp-mark.js gets a window of its own, as temp-close does, with its conversations in the conversation host
         and its own home, chat home and Codex home; Claude Code runs on the stand-in claude program (writing its
         transcript, so that a rename is kept), Codex on the stand-in app-server (which lists the threads sent a message
         and plays a rename from the shell) and OpenCode on the fake backend with no demo turns. The window quits and
         opens again in the step, on the same profile. */
      const q = { exts: path.join(root, 'exts-tempmark'), user: path.join(root, 'user-tempmark'), folder: p.folder, control: path.join(root, 'ctl-tempmark') };
      const homeT = path.join(root, 'home-tempmark');
      const homes = cleanEnv(homeT, {});
      const qEnv = { ...env, AGENT_TOWER_CHAT_HOME: path.join(root, 'agent-home-tempmark'), CODEX_HOME: path.join(root, 'codex-home-tempmark'), AGENT_TOWER_CHAT_FAKE_PLAIN: '1',
        ...Object.fromEntries(['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA'].filter((k) => k in homes && k in env).map((k) => [k, homes[k]])) };
      for (const k of ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'AGENT_TOWER_CHAT_HOME', 'CODEX_HOME']) if (qEnv[k]) fs.mkdirSync(qEnv[k], { recursive: true });
      const standInLog = path.join(root, 'tempmark-stand-in.jsonl');
      const codexLog = path.join(root, 'tempmark-codex.jsonl');
      const extras = [path.join(ROOT, 'test', 'fake-codex', 'cxtemprename.js'), path.join(ROOT, 'test', 'fake-codex', 'tempmark.js')].join(path.delimiter);
      let installed = false, last = null;
      const ownWindow = async () => {
        if (!installed) {
          for (const dir of [q.exts, q.user, q.control]) fs.mkdirSync(dir, { recursive: true });
          const r = code(['--install-extension', vsix, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], qEnv);
          if (r.status !== 0) throw new Error(`installing ${vsix} for the temp-mark window failed: ${r.out}`);
          writeSettings(q.user, { 'agentTower.chat.openCodeNewConversationModel': MODEL, 'agentTower.chat.engine': 'opencode', 'agentTower.chat.runInBackground': true,
            'agentTower.chat.claude.channels': [{ name: 'Stand-in', program: process.execPath, args: [path.join(__dirname, 'helper', 'claude-stand-in.js')], env: { CLAUDE_STAND_IN_LOG: standInLog, CLAUDE_STAND_IN_TRANSCRIPT: '1' } }],
            'agentTower.chat.codex.channels': [{ name: 'Codex stand-in', program: process.execPath, args: [path.join(ROOT, 'test', 'fake-codex-app-server.js')], env: { FAKE_CODEX_LOG: codexLog, FAKE_CODEX_EXTRA: extras } }] });
          installed = true;
        }
        const two = await open({ exe, profile: q, env: qEnv, playwright, log: path.join(OUT, `vscode-tempmark-${Date.now()}.log`) });
        const ext2 = (body, arg, ms) => two.call(`${CHAT} ${body}`, arg, ms);
        await until(() => ext2('return !!(api && api.test);').catch(() => false), 60000);
        last = { ...two, ext: ext2 };
        return last;
      };
      try {
        await require('./lib/temp-mark').run({ check, shot: (name, o) => shot(name, Object.assign({ on: last && last.page }, o)), until, sleep, open: ownWindow });
      } finally {
        try { fs.cpSync(path.join(q.user, 'logs'), path.join(OUT, 'vscode-logs-tempmark'), { recursive: true }); } catch (e) { console.log(`  note  the temp-mark window's logs were not copied: ${e.message}`); }
        /* The conversation hosts' own logs and state (each instance's host.log, the lock's instance.json), which say
           which host ran when the window opened again and why a host it started did or did not take over. */
        try {
          fs.cpSync(path.join(homeT, '.agent-tower', 'run'), path.join(OUT, 'host-run-tempmark'), { recursive: true,
            filter: (src) => { try { return fs.statSync(src).isDirectory() || /\.(log|json)$/.test(src); } catch (_) { return false; } } });
        } catch (e) { console.log(`  note  the temp-mark window's conversation host logs were not copied: ${e.message}`); }
        for (const f of [standInLog, codexLog]) { try { fs.copyFileSync(f, path.join(OUT, path.basename(f))); } catch (_) { /* none written */ } }
      }
    } catch (e) { await stopped(e); }
    if (!real && await step('retitle-shells')) try {
      /* lib/retitle-shells.js gets a window of its own, with its own home, chat home and Codex home, and with its
         conversations in the conversation host, as by default: Claude Code on the stand-in claude program and Codex on
         the stand-in app-server, which plays a rename from a shell's command line and lists the threads it renamed. */
      const q = { exts: path.join(root, 'exts-retitle-shells'), user: path.join(root, 'user-retitle-shells'), folder: p.folder, control: path.join(root, 'ctl-retitle-shells') };
      const homeR = path.join(root, 'home-retitle-shells');
      const homes = cleanEnv(homeR, {});
      const qEnv = { ...env, AGENT_TOWER_CHAT_HOME: path.join(root, 'agent-home-retitle-shells'), CODEX_HOME: path.join(root, 'codex-home-retitle-shells'), AGENT_TOWER_CHAT_FAKE_PLAIN: '1',
        ...Object.fromEntries(['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA'].filter((k) => k in homes && k in env).map((k) => [k, homes[k]])) };
      for (const k of ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'AGENT_TOWER_CHAT_HOME', 'CODEX_HOME']) if (qEnv[k]) fs.mkdirSync(qEnv[k], { recursive: true });
      const standInLog = path.join(root, 'retitle-shells-stand-in.jsonl');
      const codexLog = path.join(root, 'retitle-shells-codex.jsonl');
      const extras = [path.join(ROOT, 'test', 'fake-codex', 'cxtemprename.js'), path.join(ROOT, 'test', 'fake-codex', 'retitle-lines.js')].join(path.delimiter);
      let last = null;
      const ownWindow = async () => {
        for (const dir of [q.exts, q.user, q.control]) fs.mkdirSync(dir, { recursive: true });
        const r = code(['--install-extension', vsix, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], qEnv);
        if (r.status !== 0) throw new Error(`installing ${vsix} for the retitle-shells window failed: ${r.out}`);
        writeSettings(q.user, { 'agentTower.chat.openCodeNewConversationModel': MODEL, 'agentTower.chat.engine': 'opencode', 'agentTower.chat.runInBackground': true,
          'agentTower.chat.claude.channels': [{ name: 'Stand-in', program: process.execPath, args: [path.join(__dirname, 'helper', 'claude-stand-in.js')], env: { CLAUDE_STAND_IN_LOG: standInLog, CLAUDE_STAND_IN_TRANSCRIPT: '1' } }],
          'agentTower.chat.codex.channels': [{ name: 'Codex stand-in', program: process.execPath, args: [path.join(ROOT, 'test', 'fake-codex-app-server.js')], env: { FAKE_CODEX_LOG: codexLog, FAKE_CODEX_EXTRA: extras } }] });
        const two = await open({ exe, profile: q, env: qEnv, playwright, log: path.join(OUT, `vscode-retitle-shells-${Date.now()}.log`) });
        const ext2 = (body, arg, ms) => two.call(`${CHAT} ${body}`, arg, ms);
        await until(() => ext2('return !!(api && api.test);').catch(() => false), 60000);
        last = { ...two, ext: ext2 };
        return last;
      };
      try {
        await require('./lib/retitle-shells').run({ check, shot: (name, o) => shot(name, Object.assign({ on: last && last.page }, o)), until, sleep, open: ownWindow });
      } finally {
        try { fs.cpSync(path.join(q.user, 'logs'), path.join(OUT, 'vscode-logs-retitle-shells'), { recursive: true }); } catch (e) { console.log(`  note  the retitle-shells window's logs were not copied: ${e.message}`); }
        try {
          fs.cpSync(path.join(homeR, '.agent-tower', 'run'), path.join(OUT, 'host-run-retitle-shells'), { recursive: true,
            filter: (src) => { try { return fs.statSync(src).isDirectory() || /\.(log|json)$/.test(src); } catch (_) { return false; } } });
        } catch (e) { console.log(`  note  the retitle-shells window's conversation host logs were not copied: ${e.message}`); }
        for (const f of [standInLog, codexLog]) { try { fs.copyFileSync(f, path.join(OUT, path.basename(f))); } catch (_) { /* none written */ } }
      }
    } catch (e) { await stopped(e); }
    await stepFiles.before('claude-mode-line-kept');
    /* An auto mode line closed on a Claude Code page stays closed for the user on this computer: on a new page, after a
       reload, after VS Code is quit and opened again with the pages' own storage emptied, and in another VS Code on the
       same home folder, on the stand-in claude program (lib/claude-mode-line-kept.js). Its windows are its own, on a
       home, a chat home and a Codex home of their own; `own(name)` opens the window of profile `name`, each profile with
       its own user data folder. */
    if (!real && await step('claude-mode-line-kept')) try {
      const homes = cleanEnv(path.join(root, 'home-mode-kept'), {});
      const kEnv = { ...env, AGENT_TOWER_CHAT_HOME: path.join(root, 'agent-home-mode-kept'), CODEX_HOME: path.join(root, 'codex-home-mode-kept'),
        ...Object.fromEntries(['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA'].filter((k) => k in homes && k in env).map((k) => [k, homes[k]])) };
      for (const k of ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'AGENT_TOWER_CHAT_HOME', 'CODEX_HOME']) if (kEnv[k]) fs.mkdirSync(kEnv[k], { recursive: true });
      const installed = new Set();
      const own = async (name) => {
        const q = { exts: path.join(root, `exts-mode-kept-${name}`), user: path.join(root, `user-mode-kept-${name}`), folder: p.folder, control: path.join(root, `ctl-mode-kept-${name}`) };
        if (!installed.has(name)) {
          for (const dir of [q.exts, q.user, q.control]) fs.mkdirSync(dir, { recursive: true });
          const r = code(['--install-extension', vsix, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], kEnv);
          if (r.status !== 0) throw new Error(`installing ${vsix} for the mode line's window failed: ${r.out}`);
          writeSettings(q.user, { 'agentTower.chat.openCodeNewConversationModel': MODEL, 'agentTower.chat.engine': 'opencode', 'agentTower.chat.runInBackground': false });
          installed.add(name);
        }
        const two = await open({ exe, profile: q, env: kEnv, playwright, log: path.join(OUT, `vscode-mode-kept-${name}-${Date.now()}.log`) });
        const ext2 = (body, arg, ms) => two.call(`${CHAT} ${body}`, arg, ms);
        await until(() => ext2('return !!(api && api.test);').catch(() => false), 60000);
        return { ...two, ext: ext2,
          /* VS Code's Quit command, as the user quits it; then only the DevTools connection goes. */
          quit: async () => {
            await two.call('setTimeout(() => vscode.commands.executeCommand("workbench.action.quit"), 200); return true;').catch(() => {});
            const gone = await until(() => (two.proc.exitCode !== null || two.proc.signalCode !== null ? true : null), 60000, 500);
            try { await two.browser.close(); } catch (_) { /* gone */ }
            return !!gone;
          } };
      };
      await require('./lib/claude-mode-line-kept').run({ check, shot, until, sleep, frameWith, folder: p.folder, root, own, chatHome: kEnv.AGENT_TOWER_CHAT_HOME });
    } catch (e) { await stopped(e); }
    await stepFiles.before('cx-standbysign');
    /* The chat sidebar of a window of its own whose conversations run in the conversation host, new conversations
       Codex's and Codex signed out, opened while the window is not connected to a host: Codex's sign-in page and no
       conversation waiting for its first message, on the stand-in app-server (lib/cx-standbysign.js). A home, a chat
       home and a Codex home of its own, as for host-autostop, so that its host is its own. */
    if (!real && await step('cx-standbysign')) try {
      const q = { exts: path.join(root, 'exts-standbysign'), user: path.join(root, 'user-standbysign'), folder: p.folder, control: path.join(root, 'ctl-standbysign') };
      const homeS = path.join(root, 'home-standbysign');
      const homes = cleanEnv(homeS, {});
      const qEnv = { ...env, AGENT_TOWER_CHAT_HOME: path.join(root, 'agent-home-standbysign'), CODEX_HOME: path.join(root, 'codex-home-standbysign'),
        ...Object.fromEntries(['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA'].filter((k) => k in homes && k in env).map((k) => [k, homes[k]])) };
      for (const k of ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'AGENT_TOWER_CHAT_HOME', 'CODEX_HOME']) if (qEnv[k]) fs.mkdirSync(qEnv[k], { recursive: true });
      const log = path.join(root, 'standbysign-codex.jsonl');
      const sb = require('./lib/cx-standbysign');
      const ownWindow = async () => {
        for (const dir of [q.exts, q.user, q.control]) fs.mkdirSync(dir, { recursive: true });
        const r = code(['--install-extension', vsix, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], qEnv);
        if (r.status !== 0) throw new Error(`installing ${vsix} for the cx-standbysign window failed: ${r.out}`);
        writeSettings(q.user, sb.settings(log));
        const two = await open({ exe, profile: q, env: qEnv, playwright, log: path.join(OUT, `vscode-standbysign-${Date.now()}.log`) });
        const ext2 = (body, arg, ms) => two.call(`${CHAT} ${body}`, arg, ms);
        await until(() => ext2('return !!(api && api.test);').catch(() => false), 60000);
        return { ...two, ext: ext2 };
      };
      await sb.run({ check, shot, until, sleep, open: ownWindow, home: homeS, log });
    } catch (e) { await stopped(e); }
    /* A Codex conversation started in a window of its own whose conversations run in the conversation host, answered,
       its tab closed while the host keeps it and opened again with no message sent, from its id and with Reopen Closed
       Conversation: its last activity stays that of its last reply, on the stand-in app-server (lib/cx-hostreopen.js). A
       home, a chat home and a Codex home of its own, as for cx-standbysign, so that its host is its own. The same in a
       window that runs its conversations itself (cx-hostreopen-off). hostReopen() gives the step what it runs with. */
    const hostReopen = (hrStep, inHost) => {
      const hr = require('./lib/cx-hostreopen');
      const q = { exts: path.join(root, `exts-${hrStep}`), user: path.join(root, `user-${hrStep}`), folder: p.folder, control: path.join(root, `ctl-${hrStep}`) };
      const homeH = path.join(root, `home-${hrStep}`);
      const homes = cleanEnv(homeH, {});
      const qEnv = { ...env, AGENT_TOWER_CHAT_HOME: path.join(root, `agent-home-${hrStep}`), CODEX_HOME: path.join(root, `codex-home-${hrStep}`),
        ...Object.fromEntries(['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA'].filter((k) => k in homes && k in env).map((k) => [k, homes[k]])) };
      for (const k of ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'AGENT_TOWER_CHAT_HOME', 'CODEX_HOME']) if (qEnv[k]) fs.mkdirSync(qEnv[k], { recursive: true });
      const log = path.join(root, `${hrStep}-codex.jsonl`);
      const ownWindow = async () => {
        for (const dir of [q.exts, q.user, q.control]) fs.mkdirSync(dir, { recursive: true });
        const r = code(['--install-extension', vsix, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], qEnv);
        if (r.status !== 0) throw new Error(`installing ${vsix} for the ${hrStep} window failed: ${r.out}`);
        writeSettings(q.user, hr.settings(log, inHost));
        const two = await open({ exe, profile: q, env: qEnv, playwright, log: path.join(OUT, `vscode-${hrStep}-${Date.now()}.log`) });
        const ext2 = (body, arg, ms) => two.call(`${CHAT} ${body}`, arg, ms);
        await until(() => ext2('return !!(api && api.test);').catch(() => false), 60000);
        return { ...two, ext: ext2 };
      };
      return { check, shot, until, sleep, frameWith, open: ownWindow, home: homeH, inHost };
    };
    /* A conversation of another project, opened from this window, opens in that project's window, or asks where to open
       when there is no such window; with the conversation host off and on (lib/window-route.js). */
    const routeArgs = { page, call, check, shot, until, sleep, openWindow: w.openWindow, reload: w.reload, browser: w.browser, folder: p.folder, root, exe, user: p.user, control: p.control };
    await stepFiles.before('claude-other-process');
    if (!real && await step('claude-other-process')) try {
      /* A window of its own for lib/claude-other-process.js: a home, a chat home and a Codex home of its own, its Claude
         Code channel the stand-in claude program, which writes the transcripts, its conversations run in the window; there a claude -p run's time in
         the session list's hover, and Stop the old process with a terminal's claude that has an inbox socket. */
      const q = { exts: path.join(root, 'exts-other-process'), user: path.join(root, 'user-other-process'), folder: p.folder, control: path.join(root, 'ctl-other-process') };
      const homeO = path.join(root, 'home-other-process');
      const homes = cleanEnv(homeO, {});
      const qEnv = { ...env, AGENT_TOWER_CHAT_HOME: path.join(root, 'agent-home-other-process'), CODEX_HOME: path.join(root, 'codex-home-other-process'),
        ...Object.fromEntries(['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA'].filter((k) => k in homes && k in env).map((k) => [k, homes[k]])) };
      for (const k of ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'AGENT_TOWER_CHAT_HOME', 'CODEX_HOME']) if (qEnv[k]) fs.mkdirSync(qEnv[k], { recursive: true });
      const standInLog = path.join(root, 'other-process-stand-in.jsonl');
      let installed = false;
      const ownWindow = async () => {
        if (!installed) {
          for (const dir of [q.exts, q.user, q.control]) fs.mkdirSync(dir, { recursive: true });
          const r = code(['--install-extension', vsix, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], qEnv);
          if (r.status !== 0) throw new Error(`installing ${vsix} for the claude-other-process window failed: ${r.out}`);
          writeSettings(q.user, { 'agentTower.chat.openCodeNewConversationModel': MODEL, 'agentTower.chat.engine': 'opencode', 'agentTower.chat.runInBackground': false,
            'agentTower.chat.claude.channels': [{ name: 'Stand-in', program: process.execPath, args: [path.join(__dirname, 'helper', 'claude-stand-in.js')], env: { CLAUDE_STAND_IN_LOG: standInLog, CLAUDE_STAND_IN_TRANSCRIPT: '1' } }] });
          installed = true;
        }
        const two = await open({ exe, profile: q, env: qEnv, playwright, log: path.join(OUT, `vscode-other-process-${Date.now()}.log`) });
        const ext2 = (body, arg, ms) => two.call(`${CHAT} ${body}`, arg, ms);
        await until(() => ext2('return !!(api && api.test);').catch(() => false), 60000);
        return { ...two, ext: ext2 };
      };
      await require('./lib/claude-other-process').run({ check, shot, until, sleep, frameWith, open: ownWindow, home: homeO, folder: p.folder, env: qEnv, log: standInLog });
    } catch (e) { await stopped(e); }
    /* The rows the Claude Code engine gives the session list, from made-up transcripts of the window's folder
       (lib/claude-list-rows.js): a conversation of another working tree of the folder's repository with the tree's name,
       one made here and named long before still the user's, one whose last message carries a large image with that
       message's time, a claude --bg session indented below the conversation that started it, and one Claude Code's
       panel of another window has open, open in that window. */
    const listRows = { page, call, check, shot, until, sleep, folder: p.folder, root, home: p.home, user: p.user };
    await stepFiles.before('claude-list-data-dir');
    if (!real && await step('claude-list-data-dir')) try {
      /* A window of its own whose engine starts for the first time with the storage folders of two VS Code profiles
         already holding its files (lib/claude-list-rows.js runDataDir): a home, a chat home and a Codex home of its own. */
      const q = { exts: path.join(root, 'exts-list-data'), user: path.join(root, 'user-list-data'), folder: p.folder, control: path.join(root, 'ctl-list-data') };
      const homeD = path.join(root, 'home-list-data');
      const homes = cleanEnv(homeD, {});
      const dEnv = { ...env, AGENT_TOWER_CHAT_HOME: path.join(root, 'agent-home-list-data'), CODEX_HOME: path.join(root, 'codex-home-list-data'),
        ...Object.fromEntries(['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA'].filter((k) => k in homes && k in env).map((k) => [k, homes[k]])) };
      for (const k of ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'AGENT_TOWER_CHAT_HOME', 'CODEX_HOME']) if (dEnv[k]) fs.mkdirSync(dEnv[k], { recursive: true });
      for (const dir of [q.exts, q.user, q.control]) fs.mkdirSync(dir, { recursive: true });
      const r = code(['--install-extension', vsix, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`, '--force'], dEnv);
      if (r.status !== 0) throw new Error(`installing ${vsix} for the claude-list-data-dir window failed: ${r.out}`);
      writeSettings(q.user, { 'agentTower.chat.openCodeNewConversationModel': MODEL, 'agentTower.chat.engine': 'opencode', 'agentTower.chat.runInBackground': false });
      const openD = () => open({ exe, profile: q, env: dEnv, playwright, log: path.join(OUT, `vscode-list-data-${Date.now()}.log`) });
      await require('./lib/claude-list-rows').runDataDir({ check, shot, until, sleep, folder: p.folder, home: homeD, user: q.user, open: openD });
    } catch (e) { await stopped(e); }
    /* Each state of a Claude Code conversation pictured in Claude Code's own panel and in Agent Tower's page, joined side
       by side in <out>/cc-compare (lib/cc-compare.js): cc-compare every state once, the others the grid of one place. */
    const ccT = { page, call, check, shot, out: OUT, prepared: ccPrepared, stepsBefore: () => stepsStarted - 1 };

    /*
     * The steps on a conversation corpus (--corpus, test/vscode/lib/corpus.js), each in a VS Code of its own with Agent
     * Tower's settings as a user has them (the conversation host on), as a user's VS Code with several windows:
     * corpus-windows opens three windows on the corpus home, two on the same folder and one on another, with a
     * conversation open in one and one working in the conversation host with no tab (lib/corpus-windows.js); the steps
     * after it look at those windows. corpus-history opens Session History in the sidebar of a VS Code with Codex's
     * extension, on a copy of the corpus of its own without the record of its session lists, and searches it
     * (lib/corpus-history.js). corpus-switch goes from the replaced extensions, installed from the marketplaces
     * at their last full releases with their data written by themselves, to Agent Tower, on a copy of the corpus of its
     * own (lib/corpus-switch.js), and corpus-closed-carry looks at what came over; corpus-switch-shells goes the same
     * way with the old extensions updated to their newest releases, the shells, before Agent Tower starts, and looks at
     * what came over on that way. Without a corpus each says so and runs nothing.
     */
    /* A VS Code of its own named `name` on home `home` with the environment `extra` adds to this run's: its own
       extensions, user data and control folders, Agent Tower installed unless `tower` is false and each of `install`
       (an id, id@version or a .vsix) before it, `settings` added to the user settings, opened on `folder`. Resolves with
       open()'s window and ext(), and `code`, the command line tool with its folders. */
    const instance = async (name, { home = p.home, folder = p.folder, extra = {}, settings = {}, install = [], tower = true } = {}) => {
      const q = { exts: path.join(root, `exts-${name}`), user: path.join(root, `user-${name}`), folder, control: path.join(root, `ctl-${name}`) };
      for (const dir of [q.exts, q.user, q.control, folder]) fs.mkdirSync(dir, { recursive: true });
      const qEnv = { ...env, ...extra };
      const tool = (argv) => code([...argv, `--extensions-dir=${q.exts}`, `--user-data-dir=${q.user}`], qEnv);
      for (const x of [...install, ...(tower ? [vsix] : [])]) {
        const r = tool(['--install-extension', x, '--force']);
        if (r.status !== 0) throw new Error(`installing ${x} for VS Code ${name} failed${officialPackage.missing(x)}: ${r.out}`);
      }
      /* Codex's extension, installed here or brought by one that depends on it, and any release of it put in while the
         VS Code runs, go through the guard too. */
      const codexHome = qEnv.CODEX_HOME || path.join(qEnv.HOME || home, '.codex');
      const own = windowOf(guardCodex(q.exts, codexHome, folder).bare, qEnv, settings);
      writeSettings(q.user, own.settings);
      const rewrap = setInterval(() => {
        try { for (const f of guardCodex(q.exts, codexHome, folder).fresh) console.log(`  note  codex-net-guard: ${f} came while VS Code ${name} ran and was stood in for then`); } catch (e) { console.log(`  note  codex-net-guard: ${e.message}`); }
      }, 1000);
      rewrap.unref();
      const v = await open({ exe, profile: q, env: own.env, playwright, log: path.join(OUT, `vscode-${name}.log`) });
      const ext2 = (body, arg, ms) => v.call(`${CHAT} ${body}`, arg, ms);
      if (tower) await until(() => ext2('return !!(api && api.test);').catch(() => false), 60000);
      /* Its logs, every window's, go to <out>/vscode-logs-<name> as it closes. */
      const close = async () => {
        clearInterval(rewrap);
        await v.close();
        try { fs.cpSync(path.join(q.user, 'logs'), path.join(OUT, `vscode-logs-${name}`), { recursive: true }); } catch (e) { console.log(`  note  the logs of VS Code ${name} were not copied: ${e.message}`); }
      };
      return { ...v, close, ext: ext2, code: tool, profile: q, env: qEnv, home };
    };
    const corpusT = { check, shot, until, sleep, frameWith, root, out: OUT, corpus, corpusDir, instance, env, folder: p.folder, home: p.home, vsix, real,
      note: (what) => console.log(`  note  ${what}`) };
    let side = null, switched = null;
    try {
      await stepFiles.before('corpus-windows');
      if (!real && await step('corpus-windows')) try { side = await require('./lib/corpus-windows').run(corpusT); } catch (e) { await stopped(e); }
      if (!real && await step('corpus-list-time')) try { await require('./lib/corpus-list-time').run({ ...corpusT, side }); } catch (e) { await stopped(e); }
      if (!real && await step('corpus-empty-rows')) try { await require('./lib/corpus-empty-rows').run({ ...corpusT, side }); } catch (e) { await stopped(e); }
    } finally { if (side) await side.close().catch(() => {}); }
    try {
      await stepFiles.before('corpus-switch');
      if (!real && await step('corpus-switch')) try { switched = await require('./lib/corpus-switch').run(corpusT); } catch (e) { await stopped(e); }
      if (!real && await step('corpus-closed-carry')) try { await require('./lib/corpus-closed-carry').run({ ...corpusT, switched }); } catch (e) { await stopped(e); }
    } finally { if (switched) await switched.close().catch(() => {}); }
    /* The same switch after the marketplaces updated the old extensions to their newest releases, the shells that keep
       only their settings, and what came over on that way (lib/corpus-switch.js, lib/corpus-closed-carry.js). */
    let shelled = null;
    try {
      if (!real && await step('corpus-switch-shells')) try {
        shelled = await require('./lib/corpus-switch').run(corpusT, { shells: true });
        if (shelled) await require('./lib/corpus-closed-carry').run({ ...corpusT, switched: shelled, step: 'corpus-switch-shells' });
      } catch (e) { await stopped(e); }
    } finally { if (shelled) await shelled.close().catch(() => {}); }
    /* The Codex rows of the conversation list on the corpus, read with OpenAI's codex program through a proxy that writes
       down each request (lib/corpus-cx-list.js). */
    let cxList = null;
    try {
      await stepFiles.before('corpus-cx-list');
      if (!real && await step('corpus-cx-list')) try { cxList = await require('./lib/corpus-cx-list').run(corpusT); } catch (e) { await stopped(e); }
    } finally { if (cxList) await cxList.close().catch(() => {}); }
    await stepFiles.rest();
  } catch (e) {
    check(false, 'the window steps ran to their end', (e && e.stack) || String(e));
    try { await shot('99-failure', { expect: 'The window as it was when the run failed.', note: String(e && e.message) }); } catch (_) { /* no window */ }
  } finally {
    await closeWindow();
    finishNetGuard();
    if (compared) compared.stop();
    if (real) console.log(`  note  ${stopLeftovers(xdgEnv.XDG_STATE_HOME)}`);
    await stopLeft();
    /* Each run's folders, VS Code's profile among them, take tens of megabytes; a failed run's stay for its logs. */
    if (failed) console.log(`  note  the temporary root is kept for its logs: ${root}`);
    else { try { fs.rmSync(root, { recursive: true, force: true }); } catch (e) { console.log(`  note  the temporary root was not removed: ${e.message}`); } }
  }
  console.log(`\nVS Code window: ${passed} passed, ${failed} failed, ${skipped} skipped; screenshots in ${shots}`);
  process.exitCode = failed ? 1 : 0;
}

main().then(afterRun).catch((e) => { console.error((e && e.stack) || e); process.exitCode = 1; })
  .finally(() => deadline.exitWithin({ stop: () => deadline.stopRun({ window: LIVE.window, root: LIVE.root }), say: (line) => console.log(line) }));
