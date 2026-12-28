// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's transcript replayed as the AgentEvents of src/engines/contract.js.
 *
 * The transcript is read from its end, CHUNK bytes at a time and without blocking, and only the records the replay uses
 * are parsed; a record longer than LINE_MAX is read for its first HEAD_KEEP bytes only. historyOf() opens a
 * conversation as Claude Code's panel does: a transcript of up to WHOLE_MAX bytes (5 MiB) whole, its compactions and
 * the turns before them too, and of a longer one what follows its last compaction, from that compact_boundary record
 * on; one with no compaction in its last READ_MAX bytes whole up to that size, and beyond it as its last TURNS turns
 * (or `turns`, when asked for). When the transcript holds more, the replay begins with { type: 'earlierHistory', before
 * }, and historyOf(file, { before }) gives the turns before that point as the panel's Show older messages reads them:
 * back to the start of the turn in which EARLIER_MESSAGES user or assistant records, or EARLIER_BYTES bytes, are
 * behind, so that a long turn comes whole; never past a compaction, whose compact_boundary record such a page begins
 * with; and no further back than EARLIER_MAX bytes, where the page begins within a turn, at a record after which no
 * tool result is cut off from its call. The messages a compaction kept (preservedMessages) come where the transcript
 * has them, before its compact_boundary record, as in the replay of the whole. A replay that begins within a turn gives
 * the rest of that turn as a turn the agent did not begin on its own.
 *
 * Each typed message starts a turn that runs to the next one; a turn the user stopped ends as aborted. A turn's
 * figures, the context in use after its last model call with its window and the cost, come as a `usage` event before
 * its turnEnd, as a turn run here has them, for two kinds of turn only (settle()). A turn kept here (`figures`,
 * reply-figures.js), found by the uuid of any of its replies, has the figures it showed when it ended. The newest turn
 * that called the model has what is worked out now for what was not kept: the context of its last call, the context
 * window where it is known (windowOf), and the session's total. Every other turn has none, as Claude Code's panel shows
 * a reply from before anything was kept: in the transcript a terminal's turns look like this engine's. A turn whose
 * last model call a copy took from the conversation it copies (fork.js forkedFrom) is not the newest: the copy made no
 * such call, so in the copy that reply has no figures. A copy's record that carries the time of the copy (fork.js) is
 * replayed at the time it had in the original where one was kept for it (`figures`' `at`), so that the reply it ends
 * shows its own time and how long it took.
 *
 * The cost comes from the transcript's last cost-state record, which Claude Code writes as a session goes on and
 * restores on --resume: for each model it holds the cost so far and the tokens it was for, which give the model's price
 * per token (WEIGHTS); a turn costs the tokens of its model calls, its subagents' included, at that price. A page adds
 * up the costUsd of the usage events for the conversation's cost so far, so a turn's own usage event has what the turn
 * cost, and the rest of the cost up to a turn with figures comes just before that turn begins, in a usage event with no
 * tokens outside any turn: the cost the turn shows is then the conversation's as it was kept, and the session's total
 * for the newest. A replay of part of a transcript begins, after its earlierHistory event, with such an event for the
 * cost so far where its turns begin, as the last cost-state record before them has it, and the replay of the turns
 * before an earlierHistory event ends with one up to the cost so far where they end: the page puts those turns in
 * front (chat/src/host/history.js withEarlier), and the cost then adds up as the replay of the whole would.
 *
 * Records not typed by the user are not shown as typed (originOf): the notice of a background task that finished
 * (task-notification), a message from another conversation (peer, sent with SendMessage), a subagent's report handed
 * back (subagent-report) and the prompt of a scheduled wake-up (scheduled: ScheduleWakeup, /loop, CronCreate). Each is
 * a userMessage as mapper.js syntheticMessage() makes it, with `synthetic: true` and `origin` naming which it is: a
 * scheduled one with `wakeup` naming what set it, a subagent's report with the report as its text and the subagent's
 * title as `from`. One that comes while the turn before it is still at work (its last model call asked for tools, or
 * the model has not answered yet) goes into that turn; otherwise it begins a turn the agent began on its own
 * (`unsolicited`), once the model answers: its turnStart carries the `origin` and the time of the last of them before
 * that answer. One the model answered with nothing (the notice of a subagent whose report came as a message) begins no
 * turn: it goes into the turn the next answer begins, or comes in no turn before a typed message or at the end, and the
 * page puts it in the turn that follows.
 *
 * What a subagent of the conversation told it while running (subagent-message, its SendMessage to the main
 * conversation) is such a message too, with the subagent's title as `from`; it and a subagent's report carry `agentId`,
 * the id of the call that started the subagent, which its `subagent` events have as `childId`. A message of another
 * conversation's or a subagent's that the program took up while a turn ran is kept as a queued_command attachment
 * where the model read it, after the tool results it came with (mapper.js queuedUserOf): it goes into that turn, at the
 * time it came. So is a message the user sent while a turn ran, one of no origin (sent on the program's stream-json
 * input, as this engine sends one) or of kind human (sent from Claude Code's panel), as a prompt: it is the userMessage
 * of a typed message (typedMessage()), in that turn where the model read it, at the time it came, as the running
 * conversation gives it once the program takes it up; one the model read once the turn was over begins a turn, as a
 * typed message does. A message kept both ways, an attachment whose source_uuid is a user record's uuid, is given once,
 * as the record, and one kept as two attachments once, as the first.
 *
 * What a running conversation gives besides (mapper.js) is replayed the same way: each text, reasoning and toolCall
 * event, a subagent's too, with the `replyId` of the model's reply it is part of, the message.id its record keeps; each
 * thinking block as a reasoning event, one of a signature and no words too, with how long the model thought; a turn
 * whose last reply is the one the program made up for a model call that failed as a turn that ended in that error, its
 * words the error; ExitPlanMode's plan card, an AskUserQuestion call's question answered with the answers given or
 * declined (question-answer.js), what became of a declined or stopped call, the lines an Edit changed numbered as in
 * the file (`display.patch`), a local command's output as a line in its command's turn (that of a command the program
 * ran outside a message, such as the switch a set_model request made, as a line between turns that names the command
 * and its arguments, as mapper.js gives it), a message a hook blocked as a
 * turn of its own, and a compaction with its trigger, size and summary at the time it ended, put after the /compact
 * that asked for it. The line of
 * an informational record Claude Code's panel shows (mapper.js noticeLine) comes where the record is, as it came while
 * the program ran: the refusal of a model the program started on a message with, which the transcript has before that
 * message, follows the message, and the refusal of a switch made once a turn was over comes after that turn.
 *
 * A conversation rewound to before one of its messages (`claude --resume <id> --resume-session-at <uuid>`) goes on
 * from there in the same transcript: the next typed message has the same parent as the one rewound to, and the records
 * in between belong to the abandoned branch, which the replay leaves out (activeBranch). Two processes that had the
 * conversation open at once, such as Claude Code's panel and Agent Tower, can each write a turn after the same place,
 * which branches the transcript the same way, their records mixed in the file. The program goes on from the record
 * that the last last-prompt record names (lastLeafOf), so the replay keeps that record's branch and leaves out the
 * other, with everything that process wrote on it; with no such record, it keeps the later message's branch, as after a
 * rewind.
 *
 * A subagent's records are in a transcript of its own, <session>/subagents/agent-<id>.jsonl, beside a .meta.json that
 * names the tool call that started it (toolUseId). Its steps follow that call as `subagent` events shaped as a running
 * conversation gives them (mapper.js), each marked `replayed`, and the call's result ends it: done, failed, or stopped
 * when its metadata says it did not finish, one done carrying its report as its result gives it (subagent-report.js
 * callReport()). A subagent started in the background (run_in_background) goes on after its call's result, which says
 * it was launched: it ends with the notice of its task (<task-notification>, its record or, for one the program took up
 * while a turn ran and kept only as a queued_command attachment, that), done, failed or stopped as that says, its
 * `subagent` event carrying the report it handed back before, as the running conversation's does (mapper.js); a report
 * handed back after its end is the summary of that end, which a replay gives at once. One the transcript does not end
 * is stopped at its end. Its events other than its steps carry, as a running conversation's do, its transcript where
 * the file is there, its model and its tokens: the count its end gave (its call's totalTokens, the <subagent_tokens> of
 * its task's notice), else what its own transcript's last model call used (subagent-data.js); and each has the time of
 * the record it comes from (`at`), its call's for its start and its end's for its end, and the time of its call
 * (`startedAt`), from which the agent map tells how long it ran.
 *
 * A command or a monitor run in the background (a Bash, PowerShell or Monitor call whose result names its task) ends,
 * as while it ran (background.js), with a `background` event of status 'done' under the id of its call, with its kind,
 * title, task id, command, output file and `outcome`: 'completed', 'failed' or 'stopped' as the notice of its task
 * (<task-notification>, a user record or, for one the program took up while a turn ran, often only a queued_command
 * attachment) says in its <status> ('killed' is 'stopped'), or 'stopped' at the result of the TaskStop
 * (KillShell, KillBash) call that stopped it, for which the program writes no notice. A task neither says ended has no
 * such event.
 *
 * Records of subagents kept in the main transcript (isSidechain) and the ones Claude Code adds for the model only
 * (isMeta) are not part of the conversation shown. The new problems an edit
 * brought, which the editor's tools gave the model as a hook's additional context (ide-tools.js) and the program keeps
 * only as an attachment record, show as the Editor problems line they were while the turn ran.
 */
const fs = require('fs');
const path = require('path');
const { userText, resultText, usageOf, PROVIDER, NOTICE_HEAD, PLAN_TOOL, syntheticOrigin, syntheticMessage, queuedUserOf, resultOutcome, planOf, localCommandOf,
  promptBlockedOf, noticeLine, restrictionAt, compactionFields, ideContextOf, fetchedOf, thoughtOf, thoughtMarkOf, besideWordsOf, failedCall, errorOf, forClaudeOf, forClaudePartsOf, inBlocksOf, transcriptResultMeta, failureOf,
  rowEndOf, ranOutcome, skillFileOf } = require('./mapper');
const { patchOf, uncountedWrite } = require('./edit-patch');
const { readLinesOf } = require('./read-lines');
const { searchCountOf } = require('./search-count');
const { webSearchOf, replayedAccount, trustedVersion } = require('./web-search-hits');
const { problemsFound, problemsOfContext } = require('./ide-tools');
const { decorate, fieldsOf, tokensOf, modelOf, subagentFile } = require('./subagent-data');
const { imageAttachmentsOf, documentAttachmentsOf, withoutNamedFiles, addedFilesOf, pastesRestored } = require('./attachments');
const { splitEnd } = require('../../../chat/src/notices');
const { ASK_TOOL, settledQuestion, questionForm, earlierAnswers } = require('./question-answer');
const { withEnding, TASK_OUTCOMES, TASK_TOOLS, MAX_LABEL } = require('./background');
const { callReport, handedReport } = require('./subagent-report');
const { agentStopped, createCallRuns, callEnd, unansweredOf } = require('./call-end');

/* A transcript record's account of its call (toolUseResult) where the Claude Code panel trusts what it says of how the
   call ran: written by a program from web-search-hits.js TRUSTED_FROM on, for a result no plugin rewrote, and not
   saying it may have been rewritten; null otherwise. */
function trustedAccount(r) {
  const rec = r && typeof r === 'object' ? r : {};
  const a = rec.toolUseResult && typeof rec.toolUseResult === 'object' ? rec.toolUseResult : null;
  return a && !rec.toolResultRewritten && trustedVersion(rec.version) && a.mayBeRewritten !== true ? a : null;
}

const INTERRUPTED = '[Request interrupted by user';
const CHUNK = 4 << 20;
const LINE_MAX = 16 << 20;
const HEAD_KEEP = 64 << 10;
/* Opening: a transcript up to WHOLE_MAX bytes (5 MiB, the size Claude Code's panel reads whole) is given whole; a
   longer one from its last compaction, looked for back to READ_MAX bytes; one with none there, whole up to READ_MAX
   bytes, else its last TURNS turns, read back to READ_MAX bytes at most once there is one. */
const WHOLE_MAX = 5 << 20;
const TURNS = 60;
const READ_MAX = 128 << 20;
/* The page of turns before an earlierHistory event's place: to the start of the turn in which EARLIER_MESSAGES user or
   assistant records, or EARLIER_BYTES bytes, are behind; EARLIER_MAX bytes back at most. */
const EARLIER_MESSAGES = 200;
const EARLIER_BYTES = 4 << 20;
const EARLIER_MAX = 64 << 20;
/* A subagent's transcript is read for at most its last SUB_MAX bytes. */
const SUB_MAX = 8 << 20;
/* How far back from the end a cost-state record is looked for when the turns read hold none. */
const COST_SCAN_MAX = 256 << 20;
/* How far back from the end a rename (custom-title) is looked for when the last records hold none. */
const TITLE_SCAN_MAX = 16 * 1024 * 1024;
const WINDOW_LONG = 1000000;
const WINDOW = 200000;
/* The price of a token of each kind, as a share of an input token's; Anthropic's prices keep these ratios. */
const WEIGHTS = Object.freeze({ input: 1, output: 5, cacheRead: 0.1, cache5m: 1.25, cache1h: 2 });
const AGENT_TOOLS = new Set(['Task', 'Agent']);
/* The calls that stop a background task; a result whose JSON says "Successfully stopped …" names the task it stopped. */
const STOP_TOOLS = new Set(['TaskStop', 'KillShell', 'KillBash']);
const STOPPED = /^Successfully stopped/;
/* The task a command's or a monitor's result says runs in the background, when the result has no account of the call. */
const TASK_STARTED = /^(?:Command running in background with ID: |Monitor started \(task )([\w-]{1,40})[.,)\s]/;
/* How the notice of a subagent's task names its end, and the <result> it has when the report came as a message. */
const TASK_ENDS = Object.freeze({ completed: 'done', failed: 'failed', killed: 'stopped', stopped: 'stopped' });
const AGENT_ENDED = /^Agent "([\s\S]*)" (?:finished|failed|was stopped)/;
/* The summary of the notice of a background task the previous session left running, which the program writes once the
   conversation is taken up again. */
const LEFT_RUNNING = /\bdidn['\u2019]t finish before the previous session ended$/;
const REPORT_ELSEWHERE = /^This agent's report was delivered to you as a message/;
/* What a record holds when the replay reads it; other records are skipped unparsed. */
const WANTED = ['"type":"user"', '"type":"assistant"', '"type":"system"', '"type":"custom-title"', '"type":"ai-title"', '"type":"cost-state"', '"type":"queued_command"'];

const parse = (l) => { try { return JSON.parse(l); } catch (_) { return null; } };
const timeOf = (rec) => { const t = rec && Date.parse(rec.timestamp); return t > 0 ? t : 0; };
/* The time kept for record `rec` in `figures` (historyOf), 0 when none was. */
const keptTimeOf = (figures, rec) => {
  if (!figures || !figures.size || !rec || typeof rec.uuid !== 'string') return 0;
  const k = figures.get(rec.uuid.toLowerCase());
  return k && typeof k.at === 'number' && k.at > 0 ? k.at : 0;
};
const contentOf = (rec) => (rec && rec.message ? rec.message.content : undefined);
/* Whether record `rec` was copied in from another conversation (fork.js forkedFrom): a model call the copy did not make. */
const copiedIn = (rec) => !!rec && !!rec.forkedFrom && typeof rec.forkedFrom === 'object' && typeof rec.forkedFrom.sessionId === 'string'
  && rec.forkedFrom.sessionId !== '' && rec.forkedFrom.sessionId !== rec.sessionId;
/* The model's reply an assistant record's message `m` is part of (src/engines/contract.js replyId), as mapper.js gives
   it while the conversation runs: { replyId } with its message.id, {} when it has none. */
const replyOf = (m) => (m && typeof m.id === 'string' && m.id ? { replyId: m.id } : {});
const hasToolResult = (rec) => Array.isArray(contentOf(rec)) && contentOf(rec).some((b) => b && b.type === 'tool_result');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/*
 * What a user record is: 'typed', 'interrupted' (the note a stopped turn leaves), 'result' (tools' results),
 * 'compact' (the summary that carries a conversation on after compaction), one of the origins above, or '' for a
 * record that is not shown (a subagent's, a model-only one, not a user record).
 */
function originOf(rec) {
  if (!rec || rec.type !== 'user' || rec.isSidechain === true) return '';
  if (rec.isCompactSummary === true) return 'compact';
  if (hasToolResult(rec)) return 'result';
  const synthetic = syntheticOrigin(rec);
  if (synthetic) return synthetic;
  if (rec.isMeta) return '';
  /* A model change the program carried out for the chat page, recorded as if /model had been typed. */
  if (rec.noCommandRan === true) return '';
  return userText(contentOf(rec)).startsWith(INTERRUPTED) ? 'interrupted' : 'typed';
}

/* What a typed user record shows: a slash command as `/name args`, nothing for a local command's output, and the words
   without the line of a file they mention (attachments.js withoutNamedFiles()). */
function shownText(text) {
  const t = String(text || '');
  if (/^\s*<local-command-(?:stdout|stderr|caveat)>/.test(t)) return '';
  const name = /<command-name>([^<]*)<\/command-name>/.exec(t);
  if (name) {
    const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(t);
    const cmd = name[1].trim().replace(/^\/?/, '/');
    return args && args[1].trim() ? `${cmd} ${args[1].trim()}` : cmd;
  }
  return withoutNamedFiles(t);
}

/* The command a record of a command names (<command-name>, <command-args>) as the program's local_command_run gives it
   while it runs: { command, args }, the name without its slash; null for a record that names none. */
function commandRunOf(text) {
  const t = String(text || '');
  const name = /<command-name>([^<]*)<\/command-name>/.exec(t);
  const command = name ? name[1].trim().replace(/^\//, '') : '';
  if (!command) return null;
  const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(t);
  return { command, args: args ? args[1].trim() : '' };
}

/* The images of a user record, as the message showed them while it ran (attachments.js): the transcript keeps each one
   whole, though not its name. */
function imagesOf(rec) {
  return imageAttachmentsOf(contentOf(rec));
}

/* A user record's content as its message is shown: a long paste in it as a Pasted text document, and each other paste
   as its text alone (attachments.js pastesRestored()). */
const shownContentOf = (rec) => pastesRestored(contentOf(rec));

/* The PDFs and text files of a user record, as the message showed them while it ran (attachments.js
   documentAttachmentsOf()): named by their titles, with their media types and sizes; a Pasted text with its text
   (shownContentOf()). */
function documentsOf(rec) {
  return documentAttachmentsOf(shownContentOf(rec));
}

/* The files and selections added after the words of a user record, which the live conversation showed as cards
   (attachments.js addedFilesOf()). */
function addedOf(rec) {
  return addedFilesOf(userText(shownContentOf(rec))).added;
}

/* Whether a typed record starts a turn: it shows text, an image, a document or a file that went with it. */
const startsTurn = (rec) => !!shownText(userText(shownContentOf(rec))).trim() || imagesOf(rec).length > 0 || documentsOf(rec).length > 0 || addedOf(rec).length > 0;
/* What activeBranch() asks of a user record: its origin (originOf()) and, for a typed one, whether it starts a turn. A
   record may carry it worked out already under TURN, as the index of a transcript a copy reads (fork.js) keeps none of
   a message's content. */
const TURN = Symbol('turn');
const turnOf = (rec) => { const origin = originOf(rec); return { origin, starts: origin === 'typed' && startsTurn(rec) }; };
const SYNTHETIC = new Set(['task-notification', 'peer', 'subagent-message', 'subagent-report', 'scheduled', 'event']);
/* What a message the program took up while a turn ran is replayed for: another conversation's or a subagent's words,
   and a task's notice (a background command's or subagent's end, a monitor's event), which the Claude Code panel draws
   as a line of its own where the model read it when it opens the transcript. */
const SPOKEN = new Set(['peer', 'subagent-message', 'subagent-report', 'task-notification']);

/*
 * Whether `q`, queued_command attachment `rec` as mapper.js queuedUserOf() gives it, is a message the user sent while a
 * turn ran: of no origin or of kind human, sent as a prompt, and one a typed record of it would show (originOf(),
 * startsTurn()). One the program adds for the model only (isMeta) is not.
 */
function sentWhileRunning(rec, q) {
  const o = q.origin;
  const mode = rec.attachment.commandMode;
  return (o === undefined || o === null || (typeof o === 'object' && o.kind === 'human')) && (mode === undefined || mode === 'prompt')
    && originOf(q) === 'typed' && startsTurn(q);
}

/*
 * The userMessage of typed record `rec` at `at`, as the running conversation gives the message (conversation.js
 * shownMessage()): what it shows (shownText(), without the pastes shownContentOf() makes documents of), with the file
 * open in the editor or the lines selected in it that it carried (mapper.js ideContextOf), then its images, its
 * documents and the files and selections added after its words (addedOf()) as its attachments, as they came while it
 * ran; a notice the engine sent (mapper.js NOTICE_HEAD) is one nobody typed.
 */
function typedMessage(rec, at) {
  const said = userText(shownContentOf(rec));
  const shown = shownText(said);
  const ev = { type: 'userMessage', text: shown, at, messageId: rec.uuid || undefined };
  if (shown.startsWith(NOTICE_HEAD)) ev.synthetic = true;
  /* A slash command the program recorded as one it ran (<command-name>): the page draws its name as a command's even
     before it knows the program's commands, as Claude Code's panel goes by the record first. */
  else if (shown.startsWith('/') && commandRunOf(said)) ev.command = true;
  const attached = [...ideContextOf(contentOf(rec)), ...imagesOf(rec), ...documentsOf(rec), ...addedFilesOf(said).added];
  if (attached.length) ev.attachments = attached;
  return ev;
}

/*
 * The AskUserQuestion calls of `out` the transcript keeps no result of (`asks`: { input, at } by id), as when the
 * program was stopped while the question waited: one the user answered since with a message in Claude Code's panel's
 * words (question-answer.js earlierAnswers) is answered with that message's answers, its question settled just before
 * it; the last one with no message of the user's after it waits for an answer again, as the panel offers its card again
 * for it: its question, `earlier` (the answer goes as such a message, conversation.js respondQuestion) and not
 * `blocking`, since no program waits on it. Any other stays a call with no result.
 */
function earlierAsks(out, asks) {
  const typedAfter = (from) => out.findIndex((e, k) => k > from && e && e.type === 'userMessage' && !e.synthetic && typeof e.text === 'string' && e.text.trim() && !e.text.startsWith('<'));
  let waits = null;
  for (const [id, ask] of asks) {
    const i = out.findIndex((e) => e && e.type === 'toolCall' && e.id === id);
    if (i < 0) continue;
    const qs = ask.input && Array.isArray(ask.input.questions) ? ask.input.questions : [];
    const j = typedAfter(i);
    if (j < 0) { waits = { id, ask, qs }; continue; }
    const answers = earlierAnswers(out[j].text, qs);
    const asked = answers ? settledQuestion(id, ask.input, { account: { questions: qs, answers } }, ask.at) : null;
    if (asked) out.splice(j, 0, asked);
  }
  if (waits && waits.qs.length) {
    const form = questionForm(waits.ask.input);
    out.push({ type: 'question', requestId: `ask:${waits.id}`, message: form.message, schema: form.schema, toolId: waits.id, blocking: false, earlier: true, questions: waits.qs, at: waits.ask.at });
  }
}

/* A model's name as the price table and the context windows know it: without a provider's prefix, the [1m] mark or a
   version suffix (global.anthropic.claude-x-1-v1:0 and claude-x-1[1m] are both claude-x-1). */
function baseModel(m) {
  return String(m || '').toLowerCase().replace(/\[[^\]]*\]$/, '').replace(/^.*?(?=claude-)/, '').replace(/-v\d+(?::\d+)?$/, '').replace(/@.*$/, '');
}

/* Model `m` with the [1m] mark of `pick`, the model the conversation runs on, when `m` is that model, which is how
   a reply's model is named: the program writes no mark in the names it records or reports (on Bedrock the long context
   is a request header), so whether a reply came from the 1M model is a fact about the pick. Another model stays as it
   is. */
function withMillionMark(m, pick) {
  const name = String(m || ''), p = String(pick || '');
  if (!/\[1m\]$/i.test(p) || /\[1m\]$/i.test(name) || !baseModel(name) || baseModel(name) !== baseModel(p)) return name;
  return `${name}[1m]`;
}

/* How far back from a transcript's end restrictionOf() looks. */
const RESTRICTION_SCAN_MAX = 8 << 20;
const bareName = (m) => String(m || '').toLowerCase().replace(/\[[^\]]*\]$/, '');

/*
 * The model the program ran on in place of `pick`, the model the conversation runs on, as transcript `file` last
 * recorded it: the effective model of its newest modelRestriction record (the program writes one where the
 * organization's settings refused the model it was started with or switched to), when that record refused `pick`
 * and no reply after it was asked of `pick` itself (its requestedModel); '' otherwise. A refused switch to another
 * model left the program on the model it ran on, so the records before it are looked at. The last RESTRICTION_SCAN_MAX
 * bytes are read.
 */
async function restrictionOf(file, pick) {
  const want = bareName(pick);
  if (!file || !want) return '';
  let fh;
  try {
    fh = await fs.promises.open(file, 'r');
    const end = (await fh.stat()).size;
    const from = Math.max(0, end - RESTRICTION_SCAN_MAX);
    let found = '';
    await eachLineBack(fh, end, (line, offset) => {
      if (offset < from) return false;
      if (line.indexOf('"modelRestriction"') < 0) {
        if (line.indexOf('"type":"assistant"') < 0 || line.indexOf('"isSidechain":true') >= 0) return true;
        /* The record's own fields come after its message. */
        const at = line.lastIndexOf('"requestedModel":"');
        const close = at >= 0 ? line.indexOf(0x22, at + 18) : -1;
        return !(close > 0 && bareName(line.subarray(at + 18, close).toString('utf8')) === want);
      }
      const r = parse(line.toString('utf8'));
      const m = r && r.modelRestriction;
      if (!m || typeof m.effectiveModel !== 'string' || !m.effectiveModel) return true;
      if (bareName(m.requestedModel) === want) found = m.effectiveModel;
      else if (m.at === 'switch') return true;
      return false;
    });
    return found;
  } catch (_) { return ''; } finally { if (fh) await fh.close().catch(() => {}); }
}

/* A model call's tokens, priced in input tokens. */
function weightOf(u) {
  if (!u || typeof u !== 'object') return 0;
  const cc = u.cache_creation && typeof u.cache_creation === 'object' ? u.cache_creation : null;
  const long = cc ? num(cc.ephemeral_1h_input_tokens) : 0;
  const short = cc ? num(cc.ephemeral_5m_input_tokens) + Math.max(0, num(u.cache_creation_input_tokens) - num(cc.ephemeral_5m_input_tokens) - long) : num(u.cache_creation_input_tokens);
  return num(u.input_tokens) * WEIGHTS.input + num(u.output_tokens) * WEIGHTS.output + num(u.cache_read_input_tokens) * WEIGHTS.cacheRead
    + short * WEIGHTS.cache5m + long * WEIGHTS.cache1h;
}

/* The price of an input token of each model in a cost-state record, by baseModel(); models whose name in the record
   has the [1m] mark are in `long`. */
function pricesOf(costState) {
  const prices = new Map(), long = new Set();
  const usage = costState && costState.modelUsage && typeof costState.modelUsage === 'object' ? costState.modelUsage : {};
  const sums = new Map();
  for (const [name, u] of Object.entries(usage)) {
    if (!u || typeof u !== 'object') continue;
    const base = baseModel(name);
    if (!base) continue;
    if (/\[1m\]$/i.test(name)) long.add(base);
    const long1h = num(u.cacheCreationEphemeral1hInputTokens);
    const w = num(u.inputTokens) * WEIGHTS.input + num(u.outputTokens) * WEIGHTS.output + num(u.cacheReadInputTokens) * WEIGHTS.cacheRead
      + (num(u.cacheCreationInputTokens) - long1h) * WEIGHTS.cache5m + long1h * WEIGHTS.cache1h;
    const s = sums.get(base) || { cost: 0, w: 0 };
    s.cost += num(u.costUSD); s.w += w;
    sums.set(base, s);
  }
  for (const [base, s] of sums) if (s.w > 0 && s.cost >= 0) prices.set(base, s.cost / s.w);
  return { prices, long };
}

/*
 * The context window of a turn's last model call: the one a turn run here reported for that model (`windows`), else a
 * million for a model named with the [1m] mark or one whose context is already past WINDOW, else unknown (0).
 */
function windowOf(model, requested, used, windows, long) {
  const base = baseModel(model || requested);
  if (windows && Number(windows[base]) > 0) return Number(windows[base]);
  if (/\[1m\]/i.test(String(requested || '')) || /\[1m\]/i.test(String(model || '')) || (long && long.has(base))) return WINDOW_LONG;
  return used > WINDOW ? WINDOW_LONG : 0;
}

/*
 * Calls take(line, offset, cut, length) for each line of `fh` before byte `end`, the last one first; `line` is a Buffer
 * without its line end, `offset` where it starts, and `cut` says it is only the first HEAD_KEEP bytes of a line of
 * `length` bytes, longer than LINE_MAX. take() returns false to stop.
 */
async function eachLineBack(fh, end, take) {
  let pos = end;
  /* The part of a line that the pieces read so far hold: from the start of the last piece to the line's end. */
  let carry = null, carryLen = 0;
  const join = (head, tail, len) => (len > LINE_MAX ? Buffer.concat([head, tail]).subarray(0, HEAD_KEEP) : Buffer.concat([head, tail]));
  while (pos > 0) {
    const n = Math.min(CHUNK, pos);
    const buf = Buffer.allocUnsafe(n);
    let got = 0;
    while (got < n) {
      const { bytesRead } = await fh.read(buf, got, n - got, pos - n + got);
      if (!bytesRead) break;
      got += bytesRead;
    }
    const start = pos - n;
    pos = start;
    let idx = got;
    let nl = buf.lastIndexOf(0x0a, idx - 1);
    if (carry !== null && nl >= 0) {
      const head = buf.subarray(nl + 1, idx);
      const whole = carryLen + head.length;
      if (take(join(head, carry, whole), start + nl + 1, whole > LINE_MAX, whole) === false) return;
      carry = null; carryLen = 0;
      idx = nl;
      nl = idx > 0 ? buf.lastIndexOf(0x0a, idx - 1) : -1;
    }
    while (nl >= 0 && carry === null) {
      const line = buf.subarray(nl + 1, idx);
      if (line.length && take(line, start + nl + 1, false, line.length) === false) return;
      idx = nl;
      nl = idx > 0 ? buf.lastIndexOf(0x0a, idx - 1) : -1;
    }
    const rest = buf.subarray(0, idx);
    /* Each piece is a buffer of its own, so the lines and the carried part can be views of it. */
    if (carry === null) { carry = rest; carryLen = rest.length; } else {
      carryLen += rest.length;
      carry = join(rest, carry, carryLen);
    }
    if (pos === 0 && carryLen > 0 && take(carry, 0, carryLen > LINE_MAX, carryLen) === false) return;
  }
}

/* Calls take(line) for each line of `file`, first to last, reading CHUNK bytes at a time; resolves at the end. */
async function eachLine(file, take) {
  const fh = await fs.promises.open(file, 'r');
  try {
    let carry = Buffer.alloc(0), pos = 0;
    const buf = Buffer.allocUnsafe(CHUNK);
    for (;;) {
      const { bytesRead } = await fh.read(buf, 0, CHUNK, pos);
      if (!bytesRead) break;
      pos += bytesRead;
      let data = carry.length ? Buffer.concat([carry, buf.subarray(0, bytesRead)]) : buf.subarray(0, bytesRead);
      let at = 0, nl;
      while ((nl = data.indexOf(0x0a, at)) >= 0) {
        if (nl > at) take(data.subarray(at, nl));
        at = nl + 1;
      }
      data = data.subarray(at);
      carry = data.length > LINE_MAX ? data.subarray(0, HEAD_KEEP) : Buffer.from(data);
    }
    if (carry.length) take(carry);
  } finally {
    await fh.close().catch(() => {});
  }
}

const wanted = (line) => WANTED.some((w) => line.indexOf(w) >= 0);
/* The uuid of the record on `line` without parsing it: the program writes a record's own uuid as its last "uuid" key,
   after what the record holds. '' for a line with none. */
const UUID_KEY = Buffer.from('"uuid":"');
function uuidIn(line) {
  const i = line.lastIndexOf(UUID_KEY);
  if (i < 0) return '';
  const from = i + UUID_KEY.length, to = line.indexOf(0x22, from);
  return to > from ? line.toString('latin1', from, to) : '';
}
/* An attachment record of a hook's additional context that holds the problems an edit brought (ide-tools.js), which the
   program writes to the transcript alone: the other hooks' contexts, often many, are not read. */
const hookProblems = (line) => line.indexOf('"hook_additional_context"') >= 0 && line.indexOf('<ide_diagnostics>') >= 0;

/* The Editor problems line of attachment record `r`, as conversation.js gives it while the turn runs (the problems
   PostToolUse's additional context gave the model after an edit), at `at`; null for any other record. */
function problemsLineOf(r, at) {
  const a = r && r.type === 'attachment' && r.isSidechain !== true && r.attachment && typeof r.attachment === 'object' ? r.attachment : null;
  if (!a || a.type !== 'hook_additional_context') return null;
  const parts = Array.isArray(a.content) ? a.content : [a.content];
  const rows = parts.flatMap((p) => (typeof p === 'string' ? problemsOfContext(p) : []));
  if (!rows.length) return null;
  const toolId = typeof a.toolUseID === 'string' ? a.toolUseID : '';
  const found = problemsFound(rows);
  return { ...found, type: 'other', id: `${found.kind}:${toolId || r.uuid || ''}`, detail: { ...found.detail, toolId }, at };
}

/* The record of a line cut at HEAD_KEEP: a user record's tool result, told by its size, is all that is kept. */
function cutRecord(head, size) {
  const t = head.toString('utf8');
  if (!/"type":"user"/.test(t) || /"isSidechain":true/.test(t)) return null;
  const id = /"tool_use_id":"([^"]+)"/.exec(t);
  if (!id) return null;
  const ts = /"timestamp":"([^"]+)"/.exec(t);
  const mb = Math.max(1, Math.round(size / (1 << 20)));
  return { type: 'user', timestamp: ts ? ts[1] : undefined, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id[1], content: `[This result is about ${mb} MB; it is too long to show here.]` }] } };
}

/* The last cost-state record before byte `end`, looked for back to COST_SCAN_MAX bytes from it. */
async function lastCostBefore(fh, end) {
  let found = null;
  const from = Math.max(0, end - COST_SCAN_MAX);
  await eachLineBack(fh, end, (line, offset) => {
    if (offset < from) return false;
    if (line.indexOf('"type":"cost-state"') >= 0) { const r = parse(line.toString('utf8')); if (r && r.type === 'cost-state') { found = r; return false; } }
    return true;
  });
  return found;
}

/* The total cost of the session so far as its transcript last recorded it (the cost a --resume starts from), or null. */
async function costSoFar(file) {
  let fh;
  try {
    fh = await fs.promises.open(file, 'r');
    const r = await lastCostBefore(fh, (await fh.stat()).size);
    return r && typeof r.totalCostUSD === 'number' ? r.totalCostUSD : null;
  } catch (_) {
    return null;
  } finally {
    if (fh) await fh.close().catch(() => {});
  }
}

/* The titles given last in the transcript's tail: { custom, ai }, a rename's and Claude Code's own, '' where none. */
async function tailTitles(fh, size) {
  let custom = '', ai = '';
  /* A rename counts wherever it is, as Claude Code lets no generated title replace one: without one near the end, the
     search goes on back, TITLE_SCAN_MAX bytes at most, the latest generated title kept meanwhile. */
  const from = Math.max(0, size - TITLE_SCAN_MAX);
  await eachLineBack(fh, size, (line, offset) => {
    if (offset < from) return false;
    if (!custom && line.indexOf('"type":"custom-title"') >= 0) { const r = parse(line.toString('utf8')); if (r && typeof r.customTitle === 'string') custom = r.customTitle.trim(); }
    if (!ai && line.indexOf('"type":"ai-title"') >= 0) { const r = parse(line.toString('utf8')); if (r && typeof r.aiTitle === 'string') ai = r.aiTitle.trim(); }
    return !custom;
  });
  return { custom, ai };
}

/* The subagents of a transcript: Map of the id of the call that started each to { file, meta }. */
async function subagentsOf(file) {
  const dir = path.join(file.replace(/\.jsonl$/, ''), 'subagents');
  const out = new Map();
  let names = [];
  try { names = await fs.promises.readdir(dir); } catch (_) { return out; }
  for (const n of names) {
    if (!n.endsWith('.meta.json')) continue;
    let meta = null;
    try { meta = JSON.parse(await fs.promises.readFile(path.join(dir, n), 'utf8')); } catch (_) { meta = null; }
    if (!meta || typeof meta.toolUseId !== 'string' || !meta.toolUseId) continue;
    out.set(meta.toolUseId, { file: path.join(dir, n.replace(/\.meta\.json$/, '.jsonl')), meta });
  }
  return out;
}

/* The records of a subagent's transcript, in order, from its last SUB_MAX bytes. */
async function subagentRecords(file) {
  let fh;
  try {
    fh = await fs.promises.open(file, 'r');
    const size = (await fh.stat()).size;
    const back = [];
    const from = Math.max(0, size - SUB_MAX);
    await eachLineBack(fh, size, (line, offset, cut) => {
      if (offset < from) return false;
      if (!cut && (line.indexOf('"type":"user"') >= 0 || line.indexOf('"type":"assistant"') >= 0)) {
        const r = parse(line.toString('utf8'));
        if (r) back.push(r);
      }
      return true;
    });
    return back.reverse();
  } catch (_) {
    return [];
  } finally {
    if (fh) await fh.close().catch(() => {});
  }
}

/* The parent of the record on `line` without parsing it, from its first "parentUuid" key: '' for none or null. */
const PARENT_KEY = Buffer.from('"parentUuid":"');
function parentIn(line) {
  const i = line.indexOf(PARENT_KEY);
  if (i < 0) return '';
  const from = i + PARENT_KEY.length, to = line.indexOf(0x22, from);
  return to > from ? line.toString('latin1', from, to) : '';
}
/* Notes the parent of the record on `line` in `parents`, for a line no record is parsed from, such as an attachment
   between a message and its reply (activeBranch). */
function noteParent(parents, line) {
  if (line.indexOf(PARENT_KEY) < 0) return;
  const id = uuidIn(line);
  if (id && !parents.has(id)) parents.set(id, parentIn(line));
}
const LEAF_MARK = Buffer.from('"type":"last-prompt"');
const LEAF_TAIL = 256 << 10;
/* The record a resumed program goes on from: the leafUuid of the last last-prompt record, which the program writes
   as a turn starts or ends and as it exits; null for a line that is not such a record. */
function leafOn(line) {
  if (line.indexOf(LEAF_MARK) < 0) return null;
  const r = parse(line.toString('utf8'));
  return r && r.type === 'last-prompt' ? (typeof r.leafUuid === 'string' ? r.leafUuid : '') : null;
}
/* That record for the transcript open in `fh` (`size` bytes long), looked for only in its last LEAF_TAIL bytes; '' when
   those hold none. historyOf(), when it reads from the transcript's end, finds it on the way instead. */
async function lastLeafOf(fh, size) {
  try {
    const n = Math.min(size, LEAF_TAIL);
    const buf = Buffer.allocUnsafe(n);
    let got = 0;
    while (got < n) {
      const { bytesRead } = await fh.read(buf, got, n - got, size - n + got);
      if (!bytesRead) break;
      got += bytesRead;
    }
    const text = buf.subarray(0, got);
    for (let at = text.lastIndexOf(LEAF_MARK); at >= 0;) {
      const from = text.lastIndexOf(0x0a, at) + 1;
      const to = text.indexOf(0x0a, at);
      const leaf = leafOn(text.subarray(from, to < 0 ? text.length : to));
      if (leaf !== null) return leaf;
      at = from > 0 ? text.lastIndexOf(LEAF_MARK, from - 1) : -1;
    }
  } catch (_) { /* unread */ }
  return '';
}

/*
 * `records` (in file order) without the abandoned branches. Two typed messages that each begin a turn after the same
 * place are two branches. The place a message follows is the last record of the turn before it. That is its parent,
 * unless records that come between turns (attachments, the notes and output of a local command such as a model switch,
 * records the replay does not parse) sit in between; then it is the record those follow. The branch kept is the one
 * with `leaf` (lastLeafOf()). When neither branch has it, the later message's branch is kept, and the records from the
 * earlier message to it are dropped. A branch that is left loses every record that descends from one of its records,
 * including those written after the other branch began, and the records between its message and the place it follows.
 * `parents` gives the parent of each record read that is not in `records`, by uuid; `dropped`, a Set, gets the uuids of
 * the records left out.
 */
const WALK_MAX = 256;
function activeBranch(records, { leaf = '', parents = null, dropped = null } = {}) {
  const byId = new Map();
  for (const x of records) if (x.r && typeof x.r.uuid === 'string' && x.r.uuid) byId.set(x.r.uuid, x.r);
  const known = (u) => byId.has(u) || (!!parents && parents.has(u));
  const up = (u) => {
    const r = byId.get(u);
    if (r) return typeof r.parentUuid === 'string' ? r.parentUuid : '';
    return parents && parents.has(u) ? parents.get(u) : '';
  };
  const originHere = (r) => (r[TURN] ? r[TURN].origin : originOf(r));
  const startsHere = (r) => (r[TURN] ? r[TURN].starts : startsTurn(r));
  const beginsTurn = (r) => r.isSidechain !== true && originHere(r) === 'typed' && startsHere(r);
  /* A record a turn is made of: a reply, a tool's result, a message that begins a turn or one the program sent in the
     user's place, a compaction's summary, the note of a stopped turn. */
  const ofTurn = (r) => {
    if (r.type === 'assistant') return true;
    if (r.type !== 'user') return false;
    const o = originHere(r);
    return o === 'result' || o === 'compact' || o === 'interrupted' || SYNTHETIC.has(o) || (o === 'typed' && startsHere(r));
  };
  /* For a message whose parent is `p`: the place it follows, and the records passed on the way there. */
  const placeOf = (p) => {
    const between = [];
    let u = p;
    for (let n = 0; u && n < WALK_MAX; n++) {
      const r = byId.get(u);
      if ((r && ofTurn(r)) || !known(u)) break;
      const next = up(u);
      if (!next) break;
      between.push(u);
      u = next;
    }
    return { place: u, between };
  };
  /* The records from `leaf` back, past a compaction to the record before it. */
  const onLeaf = new Set();
  for (let u = leaf, n = 0; u && !onLeaf.has(u) && n <= byId.size + (parents ? parents.size : 0); n++) {
    onLeaf.add(u);
    const r = byId.get(u);
    u = up(u) || (r && typeof r.logicalParentUuid === 'string' ? r.logicalParentUuid : '');
  }
  const out = [];
  const typedAt = new Map();
  const left = new Set();
  /* Whether record `u` follows a record of a branch that was left. The records walked go into `left` when it does and
     into `fine` when it does not; `fine` is emptied each time another branch is left. */
  const fine = new Set();
  const followsLeft = (u) => {
    const path = [];
    let hit = false;
    for (let v = u, n = 0; v && n < WALK_MAX; n++) {
      if (left.has(v)) { hit = true; break; }
      if (fine.has(v) || onLeaf.has(v)) break;
      path.push(v);
      v = up(v);
    }
    for (const w of path) if (hit) left.add(w); else fine.add(w);
    return hit;
  };
  for (const x of records) {
    const r = x.r;
    const u = r && typeof r.uuid === 'string' ? r.uuid : '';
    const p = r && typeof r.parentUuid === 'string' ? r.parentUuid : '';
    if (p && left.size && followsLeft(p)) { if (u) left.add(u); continue; }
    if (p && beginsTurn(r)) {
      const { place, between } = placeOf(p);
      if (typedAt.has(place)) {
        const was = typedAt.get(place);
        /* The earlier message's branch is the program's: this message is left, with the records between it and the
           place that are its own. */
        if (onLeaf.has(was.uuid) && !onLeaf.has(u)) {
          if (u) left.add(u);
          for (const w of between) if (!onLeaf.has(w)) left.add(w);
          fine.clear();
          continue;
        }
        /* The records from the earlier message on are dropped, but for those of the program's branch, which a process
           writing at the same time may have put among them. */
        for (const y of out.splice(was.at)) {
          const id = y.r && typeof y.r.uuid === 'string' ? y.r.uuid : '';
          if (id && onLeaf.has(id)) out.push(y);
          else if (id) left.add(id);
        }
        fine.clear();
        for (const [k, v] of [...typedAt]) if (v.at >= was.at) typedAt.delete(k);
      }
      typedAt.set(place, { at: out.length, uuid: u });
    }
    out.push(x);
  }
  if (dropped) for (const u of left) dropped.add(u);
  return left.size ? out.filter((x) => !(x.r && typeof x.r.uuid === 'string' && left.has(x.r.uuid))) : out;
}

/* `records` without those a model_refusal_fallback record took back (its retracted_message_uuids): the reply the model
   refused, which the program ran again on a fallback model, as Claude Code's panel leaves it out when it reads the
   transcript again. A copy's record (neutralizedByFork, fork.js) takes nothing back: its uuids are the copy's own. */
function withoutRetracted(records) {
  const gone = new Set();
  for (const { r } of records) {
    if (!r || r.type !== 'system' || r.subtype !== 'model_refusal_fallback' || r.neutralizedByFork === true) continue;
    const ids = Array.isArray(r.retracted_message_uuids) ? r.retracted_message_uuids : Array.isArray(r.retractedMessageUuids) ? r.retractedMessageUuids : [];
    for (const id of ids) if (typeof id === 'string' && id) gone.add(id);
  }
  return gone.size ? records.filter((x) => !(x.r && typeof x.r.uuid === 'string' && gone.has(x.r.uuid))) : records;
}

/* `records` up to the one with uuid `upTo`, which is left out with everything after it, or up to and with the one with
   uuid `through`; all of them without either, or when the record is not among them. */
function upToRecord(records, upTo, through = '') {
  const end = upTo || through;
  if (!end) return records;
  const i = records.findIndex((x) => x.r && x.r.uuid === end);
  return i < 0 ? records : records.slice(0, upTo ? i : i + 1);
}

/*
 * The replay of `file`. opts:
 *   turns     how many of the last turns to give; without, the conversation as it opens (the comment at the top)
 *   before    a byte offset from an earlierHistory event: the page of turns before it
 *   windows   { [model]: context window } reported by turns run here, by baseModel()
 *   upTo      the uuid of a record: the replay stops before it (a copy made from before that message, or a rewind to
 *             before it that no message has followed yet)
 *   through   the uuid of a record: the replay stops after it (a copy of the whole conversation, made when that record
 *             was its last)
 *   figures   the replies kept here (reply-figures.js), a Map of uuid to { contextUsed, contextWindow, costUsd,
 *             turnCostUsd }, each null when not kept: the turns they end show those figures; with `at`, the record of
 *             that uuid is replayed at that time instead of its own (one with no figure besides counts as not kept)
 *   onNewest  called with the newest turn's figures as worked out here, { id, contextUsed, contextWindow, costUsd,
 *             turnCostUsd, model }, `id` the uuid of its last reply, when none were kept for it and it has ended: its last
 *             model call asked for no tool and a cost-state record follows it. Its window is there only where it is known
 *             rather than guessed; `model` names the model of its last call, whose window may be known elsewhere.
 *   peerOf    the session id of a `claude --bg` session by the pid and start time of its process, for the messages it
 *             sent once its record is gone (mapper.js peerSession())
 *   dropped   a Set that gets the uuids of the records read that are on a branch the program does not go on with
 *             (activeBranch), whose turns the replay leaves out
 */
async function historyOf(file, { turns, before, windows = null, upTo = '', through = '', figures = null, onNewest = null, peerOf = null, dropped = null } = {}) {
  let fh;
  try { fh = await fs.promises.open(file, 'r'); } catch (_) { return []; }
  try {
    const size = (await fh.stat()).size;
    const end = Number.isInteger(before) && before >= 0 && before <= size ? before : size;
    const asked = Number.isInteger(turns) && turns > 0;
    const older = !asked && before !== undefined;
    const whole = !asked && !older && size <= WHOLE_MAX;
    const back = [];
    let firstAt = -1, cost = null, costAt = -1, custom = '', ai = '';
    /* Reading back from `end`, the replay is made to begin at a record, which it holds, and the records read after it
       are let go: kept, the length `back` had when that record was read. */
    const beginAt = (offset, kept = back.length) => { back.length = kept; firstAt = offset; return false; };
    let starts = 0, messages = 0, due = false;
    /* The TURNS-th turn from the end, where an opening with no compaction begins when the transcript is longer than
       READ_MAX; and the last record read after which every tool result read has its call, where a page that reaches
       EARLIER_MAX begins: { offset, kept }. */
    let tail = null, intact = null;
    const awaited = new Set();
    /* An opening begins at a compaction only once the record `upTo` or `through` names, if any, has been read, and each
       typed message read has had its parent read too: one whose parent is before the compaction was sent after a rewind
       to before it, and the compaction is on the branch the rewind left (activeBranch). The uuids of the records read,
       those not parsed too, and the parents of typed messages not read yet. */
    const opening = !asked && !older && !whole;
    const mark = upTo || through;
    let marked = !mark;
    const seen = new Set(), parents = new Set();
    /* For activeBranch: `unparsed`, the parent of each record read but not parsed, and `leaf`, the leaf named by the
       last last-prompt record read from the transcript's end. */
    const unparsed = new Map();
    let leaf = null;
    await eachLineBack(fh, end, (line, offset, cut, length) => {
      const r = cut ? cutRecord(line, length) : wanted(line) || hookProblems(line) ? parse(line.toString('utf8')) : null;
      if (opening) {
        const id = r && !cut ? r.uuid : uuidIn(line);
        if (typeof id === 'string' && id) { seen.add(id); parents.delete(id); if (id === mark) marked = true; }
      }
      if (!r && !cut) {
        noteParent(unparsed, line);
        if (leaf === null && end === size) leaf = leafOn(line);
      }
      if (!r) return true;
      if (r.type === 'cost-state') { if (!cost) { cost = r; costAt = offset; } return true; }
      if (r.type === 'custom-title') { if (!custom && typeof r.customTitle === 'string') custom = r.customTitle.trim(); return true; }
      if (r.type === 'ai-title') { if (!ai && typeof r.aiTitle === 'string') ai = r.aiTitle.trim(); return true; }
      back.push({ r, offset });
      if (whole) return true;
      const o = originOf(r);
      const begins = (o === 'typed' && startsTurn(r)) || SYNTHETIC.has(o);
      const behind = end - offset;
      if (asked) return begins && (++starts >= turns || behind >= READ_MAX) ? beginAt(offset) : true;
      const boundary = r.type === 'system' && r.subtype === 'compact_boundary' && r.isSidechain !== true;
      if (!older) {
        if (o === 'typed' && begins && typeof r.parentUuid === 'string' && r.parentUuid && !seen.has(r.parentUuid)) parents.add(r.parentUuid);
        if (boundary && marked && !parents.size) return behind >= READ_MAX && tail ? beginAt(tail.offset, tail.kept) : beginAt(offset);
        if (begins && ++starts === TURNS) tail = { offset, kept: back.length };
        if (begins && behind >= READ_MAX) return tail ? beginAt(tail.offset, tail.kept) : beginAt(offset);
        return true;
      }
      if ((r.type === 'user' || r.type === 'assistant') && r.isSidechain !== true) {
        messages += 1;
        for (const b of Array.isArray(contentOf(r)) ? contentOf(r) : []) {
          if (b && b.type === 'tool_result' && b.tool_use_id) awaited.add(String(b.tool_use_id));
          else if (b && b.type === 'tool_use' && b.id) awaited.delete(String(b.id));
        }
        if (!awaited.size) intact = { offset, kept: back.length };
      }
      /* A page stops at a compaction once it holds a message: one read from just after the compaction (its summary, or
         a place no message follows before it) goes on past it. */
      if (boundary && messages > 0) return beginAt(offset);
      if (messages >= EARLIER_MESSAGES || behind >= EARLIER_BYTES) due = true;
      if (begins && due) return beginAt(offset);
      if (behind >= EARLIER_MAX) return intact ? beginAt(intact.offset, intact.kept) : beginAt(offset);
      return true;
    });
    if (!cost) cost = await lastCostBefore(fh, firstAt > 0 ? firstAt : end);
    /* The cost so far where the turns read begin, when they are not the first. */
    const from = firstAt > 0 ? await lastCostBefore(fh, firstAt) : null;
    /* A rename, else a title the user gave in Agent Tower (sessions.js userTitleOf), else Claude Code's own. */
    let named = '';
    if (before === undefined) {
      const tail = custom ? { custom, ai } : await tailTitles(fh, size);
      named = custom || tail.custom || require('./sessions').userTitleOf(file) || tail.ai || ai;
    }
    /* A page of older turns stops before the transcript's end, so its leaf comes from the last-prompt record near the
       end of the file. */
    if (leaf === null) leaf = end === size ? '' : await lastLeafOf(fh, size);
    const records = upToRecord(withoutRetracted(activeBranch(back.reverse(), { leaf, parents: unparsed, dropped })), upTo, through);
    return await replay(file, records, { firstAt, cost, costAt, costFrom: from && typeof from.totalCostUSD === 'number' ? from.totalCostUSD : null, title: named, windows,
      carry: before === undefined, figures, onNewest, peerOf });
  } catch (_) {
    return [];
  } finally {
    await fh.close().catch(() => {});
  }
}

async function replay(file, records, { firstAt, cost, costAt = -1, costFrom = null, title, windows, carry, figures = null, onNewest = null, peerOf = null }) {
  const { prices, long } = pricesOf(cost);
  const priceOf = (model) => (model && model !== '<synthetic>' ? prices.get(baseModel(model)) : undefined);
  const out = [];
  if (firstAt > 0) out.push({ type: 'earlierHistory', before: firstAt });
  let agents = null;
  let open = null, lastAt = 0;
  /* Messages nobody typed that came once the turn before them was over, waiting for the model's answer to begin a
     turn: [{ ev, at, offset, origin }]. */
  let held = [];
  /* The lines of informational records the program wrote as it started on a message, waiting for that message. A line
     comes no earlier than what comes before it: the time the program gives one it wrote as it started is when it
     began, which can be well before the message. */
  let waiting = [];
  const lineUp = (after) => { for (const l of waiting) out.push({ ...l, at: Math.max(l.at || 0, after || 0) }); waiting = []; };
  /* The Claude Code folder the transcript is in (<folder>/projects/<project>/<session>.jsonl). */
  const dir = path.dirname(path.dirname(path.dirname(file)));
  /* A subagent's title by its agent id, from the metadata beside its transcript. */
  const titleOf = (agentId) => {
    for (const a of agents ? agents.values() : []) if (path.basename(a.file) === `agent-${agentId}.jsonl` && a.meta && typeof a.meta.description === 'string') return a.meta.description;
    return '';
  };
  /* The id of the call that started a subagent, by its agent id, from the metadata beside its transcript. */
  const callOf = (agentId) => {
    for (const [id, a] of agents || []) if (path.basename(a.file) === `agent-${agentId}.jsonl`) return id;
    return '';
  };
  /* The uuids of the messages nobody typed given so far, and of the user records the replay holds: a message kept as a
     queued_command attachment and as a user record is given once, as the record. */
  const heard = new Set();
  const recordIds = new Set(records.map((x) => (x.r && x.r.type === 'user' && typeof x.r.uuid === 'string' ? x.r.uuid : '')).filter(Boolean));
  /* The turn in progress: its last main model call, the calls counted for its cost, whether the model has answered
     and whether its last call asked for tools. */
  let turnUsage = null, turnModel = '', turnRequested = '', costSum = 0, costKnown = true, priced = new Set(), answered = false, working = false;
  /* Whether the turn's last main model call was copied in from another conversation (copiedIn()). */
  let turnCopied = false;
  /* The uuids of the turn's replies, its main assistant records with the last one not of the <synthetic> model last, and
     where the last of them is; each ended turn as settle() takes it. */
  let replies = [], replyAt = -1;
  /* The reply the program made up for a model call of the turn that failed (mapper.js failedCall()), while nothing the
     model said came after it: { ev, words, status, call }, `call` its `error` (mapper.js errorOf()). null for none. */
  let failed = null;
  const ended = [];
  const callsOpen = new Map();
  /* The subagents started in the background that have not ended, by the id of their call: { title }; and the reports
     subagents handed back, by their agent id. */
  const inBackground = new Map();
  const reports = new Map();
  /* The end events of the subagents that ended, by the id of their call, and the calls of subagents by their agent id
     as their call's result names it: a report one hands back after its end is that end's summary. */
  const endsOf = new Map();
  const callsByAgent = new Map();
  /* The call that started the subagent `taskId`, as its call's result or the metadata beside its transcript names it. */
  const callOfTask = (taskId) => callsByAgent.get(taskId) || callOf(taskId);
  /* A subagent's report handed back as a message, the record `rec`: kept for the end of its subagent to come, and the
     summary of the end it had when it finished. */
  const handed = (rec) => {
    const { report, taskId, named } = handedReport(rec);
    if (!report) return;
    reports.set(taskId, report);
    const id = [callsByAgent.get(taskId), callOf(taskId), named].find((x) => x && endsOf.has(x));
    const end = id ? endsOf.get(id) : null;
    if (end && end.status === 'done') end.summary = report;
  };
  /* What each subagent's events carry, by the id of its call: { tokens, transcript, model, resolved, asked, startedAt }. */
  const subData = new Map();
  const dataOf = (id) => { if (!subData.has(id)) subData.set(id, { tokens: 0, transcript: '', model: '', resolved: '', asked: '', startedAt: 0 }); return subData.get(id); };
  const isFile = (f) => fs.promises.stat(f).then((s) => s.isFile(), () => false);
  /* When a subagent's event happened, the time of the record it comes from, which the agent map's times go by. */
  const when = (t) => (t > 0 ? { at: t } : {});
  /* What the result of subagent call `id` says of it, `account` the call's toolUseResult. */
  const fromResult = async (id, account) => {
    if (!account || typeof account !== 'object') return;
    const d = dataOf(id);
    if (num(account.totalTokens) > 0) d.tokens = account.totalTokens;
    if (typeof account.resolvedModel === 'string' && account.resolvedModel.trim()) d.resolved = account.resolvedModel.trim();
    const f = d.transcript ? '' : subagentFile(file, account.agentId);
    if (f && await isFile(f)) d.transcript = f;
  };
  const tagOf = (text, name) => { const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(text); return m ? m[1].trim() : ''; };
  /* The `subagent` event that ends a subagent from the notice of its task, the record `r`; null for another task's. */
  const backgroundEnd = (r, prior = 0) => {
    const text = userText(contentOf(r));
    const toolId = tagOf(text, 'tool-use-id');
    const known = inBackground.get(toolId);
    const summary = tagOf(text, 'summary');
    const named = AGENT_ENDED.exec(summary);
    if (!toolId || (!known && !named)) return null;
    inBackground.delete(toolId);
    const status = TASK_ENDS[tagOf(text, 'status')] || 'done';
    const result = tagOf(text, 'result');
    const report = reports.get(tagOf(text, 'task-id')) || (result && !REPORT_ELSEWHERE.test(result) ? result : '');
    /* A subagent the program reports, once the conversation is taken up again, as not finished before the previous
       session ended is given `prior`, the time of the record before the notice, as its end: it ended with that session.
       */
    const left = prior > 0 && LEFT_RUNNING.test(summary);
    const ev = { type: 'subagent', childId: toolId, title: known ? known.title : named[1], status, toolId, ...when(left ? prior : timeOf(r) || lastAt) };
    if (report) ev.summary = report;
    if (status === 'failed' && (report || summary)) ev.error = report || summary;
    endsOf.set(toolId, ev);
    const tokens = Number(tagOf(text, 'subagent_tokens'));
    if (tokens > 0) dataOf(toolId).tokens = tokens;
    /* How long the program says it ran: the <duration_ms> of its notice. A running conversation's end carries the same
       value (subagent-data.js `progress.durationMs`), and the Claude Code panel uses it for the row of a conversation
       it read from its transcript. */
    const ran = Number(tagOf(text, 'duration_ms'));
    if (Number.isFinite(ran) && ran > 0) ev.progress = { durationMs: Math.round(ran) };
    return ev;
  };

  const addCost = (key, model, usage) => {
    if (!usage || priced.has(key)) return;
    priced.add(key);
    const p = priceOf(model);
    if (p === undefined) { if (model !== '<synthetic>') costKnown = false; return; }
    costSum += p * weightOf(usage);
  };
  /* `at`: the time of the turn's last record, not of the message that begins the next one. */
  const end = (reason = 'endTurn', at = lastAt) => {
    if (!open) return;
    /* A turn whose last reply is the one the program made up for a failed model call ended in that error, as the
       program said while it ran (mapper.js failure): its words are the turn's error and not a reply. */
    let error = null;
    if (failed && reason === 'endTurn') {
      const i = out.lastIndexOf(failed.ev);
      if (i >= 0) out.splice(i, 1);
      reason = 'error';
      error = errorOf({ api_error_status: failed.status, result: failed.words }, failed.call);
    }
    failed = null;
    for (const [id, c] of callsOpen) out.push({ type: 'subagent', childId: id, title: c.title, status: 'stopped', toolId: id, ...when(at) });
    callsOpen.clear();
    /* Where the turn's usage event goes, which settle() fills or leaves out. */
    const slot = { type: 'usage' };
    out.push(slot);
    /* A turn whose last model call ran at fast speed (its usage's `speed`) was answered in fast mode. */
    const t = { slot, start: open, replies, offset: replyAt, done: answered && !working, computed: null, own: null, known: false, model: turnModel,
      fast: !!turnUsage && turnUsage.speed === 'fast', copied: !!turnUsage && turnCopied };
    if (turnUsage) {
      const u = usageOf(turnUsage);
      const w = windowOf(turnModel, turnRequested, u.contextUsed, windows, long);
      t.computed = w ? { ...u, contextWindow: w } : u;
      t.known = w > 0 && windowKnown(turnModel, turnRequested, windows, long);
      if (costKnown && priced.size) t.own = Math.round(costSum * 1e6) / 1e6;
    }
    ended.push(t);
    out.push({ type: 'turnEnd', turnId: open.turnId, reason, at, ...(error ? { error } : {}) });
    open = null;
  };
  /* `origin` names what began a turn the agent began on its own, '' for one begun with no message at all. A turn begun
     by a message the user wrote is named after its uuid, as the conversation names the turn it begins for a message
     (conversation.js turnOf); a uuid seen before, and a turn begun otherwise, take the turn's place in the file. */
  const named = new Set();
  /* Whether no turn has begun yet in a replay of part of the transcript: what comes first then without a message is the
     rest of a turn begun before it (one compacted as it ran, or a page cut at EARLIER_MAX), which the agent did not
     begin on its own. */
  let within = firstAt > 0;
  const start = (at, offset, origin, unsolicited = !!origin, uuid = '') => {
    within = false;
    const id = uuid && !named.has(uuid) ? `turn-${uuid}` : `replay-${offset}`;
    if (uuid) named.add(uuid);
    open = { type: 'turnStart', turnId: id, at };
    if (unsolicited) open.unsolicited = true;
    if (origin) open.origin = origin;
    out.push(open);
    turnUsage = null; turnModel = ''; turnRequested = ''; costSum = 0; costKnown = true; priced = new Set(); answered = false; working = false;
    turnCopied = false;
    replies = []; replyAt = -1; failed = null;
  };
  /* The held messages, in no turn; the page puts them in the turn that follows. */
  const release = () => { for (const h of held) out.push(h.ev); held = []; };
  /* A compaction waits for the /compact that asked for it, which the transcript writes after it, so that the command
     shows first as it does live; anything else that comes lets it go where it is. */
  let compaction = null;
  const flushCompaction = () => { if (compaction) { out.push(compaction); compaction = null; } };
  /* The tool of each call, by its id, for what its result says (mapper.js resultOutcome()). */
  const tools = new Map();
  /* Whether each refused call ran, and the calls of each reply (call-end.js createCallRuns()); and the results of the
     refused calls it tracks (`refusedResults`), whose outcomes are set after the last record. */
  const runs = createCallRuns({ most: Infinity });
  const refusedResults = [];
  /* The input of each WebSearch call by its id, for web-search-hits.js webSearchOf() to read with the call's result. */
  const searchInputs = new Map();
  /* The calls that may run a command or a monitor in the background, by id: { kind, title, command, taskId, output,
     ended }; and those whose result named their task, by the task's id. */
  const taskCalls = new Map();
  const taskTools = new Map();
  const label = (s) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > MAX_LABEL ? `${t.slice(0, MAX_LABEL - 1)}…` : t; };
  /* The `background` event that ends the task of call `toolId`, `status` as the program wrote it; null for a call that
     ran no task in the background, one already ended, or a status that is not an end. */
  const taskEnd = (toolId, { status, summary = '', taskId = '', output = '', at: t = 0 } = {}) => {
    const c = taskCalls.get(toolId);
    if (!c || c.ended || !TASK_OUTCOMES[status] || (!c.taskId && !taskId)) return null;
    c.ended = true;
    const ev = { type: 'background', id: toolId, kind: c.kind, title: c.title, status: 'done', ...when(t || lastAt), taskId: c.taskId || taskId };
    if (c.command) ev.command = c.command;
    if (c.output || output) ev.output = c.output || output;
    return withEnding(ev, status, summary);
  };
  /* The ends of commands and monitors a task notice `r` tells of, each <task-notification> in it. */
  const noticedEnds = (r) => {
    const found = [];
    for (const whole of userText(contentOf(r)).split('<task-notification>').slice(1)) {
      const part = whole.split('</task-notification>')[0];
      const taskId = tagOf(part, 'task-id');
      const toolId = tagOf(part, 'tool-use-id') || taskTools.get(taskId) || '';
      const ev = taskEnd(toolId, { status: tagOf(part, 'status'), summary: tagOf(part, 'summary'), taskId, output: tagOf(part, 'output-file'), at: timeOf(r) });
      if (ev) found.push(ev);
    }
    return found;
  };
  /* The task the result of a TaskStop call says it stopped, from the JSON of its text; '' for none. */
  const stoppedTask = (text) => {
    let d = null;
    try { d = JSON.parse(String(text || '')); } catch (_) { return ''; }
    return d && typeof d === 'object' && STOPPED.test(String(d.message || '')) && typeof d.task_id === 'string' ? d.task_id : '';
  };
  /* The AskUserQuestion calls without a result yet, by id: { input, at }. */
  const asks = new Map();
  /* What a record that is a local command's output shows: a line in the turn of the command. */
  const localLine = (ev, offset) => { if (!ev) return; if (!open) start(ev.at, offset, '', !within); out.push(ev); };
  /* The command of the record before this one when that record is of a command the program ran without its being typed
     (noCommandRan): { command, args }, commandRunOf(); null otherwise. */
  let carriedOut = null;
  /* The command the last typed record named ('compact' for /compact), until the model's next reply. */
  let typedCommand = '';

  for (const { r, offset } of records) {
    const at = keptTimeOf(figures, r) || timeOf(r) || lastAt;
    if (r.type === 'system') {
      if (r.subtype === 'compact_boundary') {
        flushCompaction();
        compaction = { type: 'compaction', status: 'completed', id: r.uuid || undefined, ...compactionFields(r.compactMetadata), at };
      } else if (r.subtype === 'local_command' && r.isSidechain !== true) {
        const run = r.commandRun && typeof r.commandRun === 'object' ? r.commandRun : {};
        flushCompaction();
        lastAt = at;
        /* What /compact said when the program refused it (a compaction that ran leaves its compact_boundary instead):
           a reply in the turn of the command, as it came while the program ran (mapper.js refusedCompaction) and as the
           Claude Code panel draws it again. */
        const refused = open && (run.command || typedCommand) === 'compact' && /^\s*<local-command-stdout>/.test(String(r.content || ''))
          ? String(r.content).replace(/<\/?local-command-stdout>/g, '').trim() : '';
        typedCommand = '';
        if (refused) { out.push({ type: 'text', delta: refused, at }); answered = true; } else localLine(localCommandOf(r.content, { command: run.command, args: run.args, form: run.form, outcome: r.commandOutcome, plugin: run.plugin, id: r.uuid, at }), offset);
      } else if (r.subtype === 'model_refusal_fallback' && r.isSidechain !== true && typeof r.content === 'string' && r.content.trim()) {
        /* The model refused and the program ran the turn again on a fallback model: its words, a warning line in the
           turn, as mapper.js gives it live. */
        flushCompaction();
        const words = r.content.trim().slice(0, 4000);
        out.push({ type: 'other', kind: 'localCommand', id: `refusal-fallback:${r.uuid || at}`, title: words, text: words, status: 'done', level: 'warning', at: Math.max(at, lastAt) });
      } else if (r.subtype === 'informational' && r.isSidechain !== true) {
        /* A message a hook stopped is not kept: its line is a turn of its own, as the turn begun for it ran live. */
        const ev = promptBlockedOf(r.content, r.promptSubmitEnding, { id: r.uuid, at });
        if (ev) {
          flushCompaction();
          end('endTurn', lastAt);
          release();
          start(at, offset, '');
          out.push(ev);
          lineUp(at);
          lastAt = at;
          end('endTurn', at);
        } else {
          const line = noticeLine(r, { at });
          const when = line ? restrictionAt(r) : '';
          if (when === 'start') waiting.push(line);
          else if (line) {
            flushCompaction();
            if (when === 'switch' && open && answered && !working) end('endTurn', lastAt);
            out.push({ ...line, at: Math.max(at, lastAt) });
          }
        }
      }
      continue;
    }
    /* The problems an edit brought, shown in the turn of the edit as they were while it ran: the line names the edit's
       call by its id (`detail.toolId`), wherever in the turn the transcript writes it. */
    if (r.type === 'attachment') {
      const line = open ? problemsLineOf(r, at) : null;
      if (line) { out.push(line); continue; }
      /* A message the user, another conversation or a subagent sent that the program took up while a turn ran: where
         the model read it, at the time it came. */
      const q = queuedUserOf(r);
      const own = !!q && !q.isSidechain && sentWhileRunning(r, q);
      const qo = q && !q.isSidechain ? originOf(q) : '';
      /* A task's notice the program took up while a turn ran, often kept only so: the commands and monitors it ends, and
         the background subagent it ends, unless the notice's own record, which gives that end, is in the transcript;
         then the notice itself (SPOKEN). */
      if (qo === 'task-notification') {
        out.push(...noticedEnds(q));
        const done = recordIds.has(q.uuid) ? null : backgroundEnd(q, lastAt);
        if (done) out.push(done);
      }
      if ((!own && !SPOKEN.has(qo)) || heard.has(q.uuid) || (q.uuid !== r.uuid && recordIds.has(q.uuid))) continue;
      heard.add(q.uuid);
      flushCompaction();
      const came = timeOf(q) || at;
      if (own) {
        const ev = typedMessage(q, came);
        if (open && !(answered && !working)) { out.push(ev); continue; }
        end('endTurn', lastAt);
        release();
        start(came, offset, '', ev.synthetic === true, q.uuid);
        out.push(ev);
        lineUp(came);
        lastAt = came;
        continue;
      }
      if (qo !== 'peer' && !agents) agents = await subagentsOf(file);
      if (qo === 'subagent-report') handed(q);
      const ev = syntheticMessage(q, qo, came, { title: titleOf, callOf: callOfTask, dir, peerOf });
      if (open && !(answered && !working)) { out.push(ev); continue; }
      end('endTurn', lastAt);
      held.push({ ev, at: came, offset, origin: qo });
      continue;
    }
    if (r.type !== 'user' && r.type !== 'assistant') continue;
    if (r.isSidechain === true) continue;
    /* The record the program adds after a Skill call's result, which gives the folder of the skill it loaded and names
       the call (sourceToolUseID): the call's SKILL.md, as it came while the program ran (mapper.js skillFileOf). */
    if (r.type === 'user' && r.isMeta === true && typeof r.sourceToolUseID === 'string' && tools.get(r.sourceToolUseID) === 'Skill') {
      const file = open ? skillFileOf(contentOf(r)) : '';
      if (file) out.push({ type: 'toolSkill', id: r.sourceToolUseID, file, at });
      continue;
    }
    /* A command the program ran for the chat page outside a message (the model a set_model request switched to) is
       kept as if it had been typed, then its output: the output is the command's line, between turns, as it came while
       the program ran (mapper.js), with the command and its arguments that record names. */
    const ran = carriedOut;
    carriedOut = null;
    if (r.type === 'user' && r.noCommandRan === true) { carriedOut = commandRunOf(userText(contentOf(r))); continue; }
    const o = r.type === 'user' ? originOf(r) : '';
    if (o === 'compact') {
      const last = compaction || out[out.length - 1];
      const summary = userText(contentOf(r));
      if (last && last.type === 'compaction' && !last.summary) last.summary = summary;
      else { flushCompaction(); out.push({ type: 'compaction', status: 'completed', summary, at }); }
      continue;
    }
    if (r.type === 'user' && !o) continue;
    if (r.type === 'assistant' && r.isMeta) continue;
    const before = lastAt;
    lastAt = at;
    if (o === 'interrupted') { flushCompaction(); end('aborted'); continue; }
    if (o === 'typed') {
      const said = userText(contentOf(r));
      const shown = shownText(said);
      if (shown.trim()) typedCommand = (commandRunOf(said) || {}).command || '';
      if (!shown.trim() && !imagesOf(r).length && !documentsOf(r).length && !addedOf(r).length) {
        /* A local command's output; /compact's own word is the compaction's line. */
        if (/^\s*<local-command-(?:stdout|stderr)>/.test(said) && !/^\s*<local-command-stdout>\s*Compacted\b/.test(said)) {
          flushCompaction();
          /* The words of a refused /compact, which an older program kept as a reply, as above. */
          const refused = open && (ran ? ran.command : typedCommand) === 'compact' && /^\s*<local-command-stdout>/.test(said)
            ? said.replace(/<\/?local-command-stdout>/g, '').trim() : '';
          typedCommand = '';
          if (refused) { out.push({ type: 'text', delta: refused, at }); answered = true; } else if (ran) {
            /* It ends a turn that is over at that turn's last record, and goes into one still at work. */
            if (open && answered && !working) end('endTurn', before);
            const ev = localCommandOf(said, { command: ran.command, args: ran.args, id: r.uuid, at });
            if (ev) out.push(ev);
          } else localLine(localCommandOf(said, { id: r.uuid, at, typed: true }), offset);
        }
        continue;
      }
      const compacted = compaction && /^\/compact(?:\s|$)/.test(shown.trim()) ? compaction : null;
      /* A compaction the program made as this message (not a /compact) was sent goes between the previous turn and this
         one. Claude Code's panel draws its line there, and a replay that starts from that compaction puts it after the
         page of older turns. */
      end('endTurn', before);
      release();
      if (!compacted) flushCompaction();
      /* A notice the engine sent (mapper.js NOTICE_HEAD) is a message nobody typed, and the turn it began the
         conversation's own, as they were while it ran; unless the program joined words the user typed meanwhile after
         its end line (chat/src/notices.js splitEnd), when the turn is the user's. */
      start(at, offset, '', shown.startsWith(NOTICE_HEAD) && !splitEnd(shown)[1], typeof r.uuid === 'string' ? r.uuid : '');
      out.push(typedMessage(r, at));
      lineUp(at);
      if (compacted) { out.push(compacted); compaction = null; }
      continue;
    }
    if (SYNTHETIC.has(o)) {
      flushCompaction();
      if ((o === 'subagent-report' || o === 'subagent-message') && !agents) agents = await subagentsOf(file);
      if (typeof r.uuid === 'string' && r.uuid && heard.has(r.uuid)) continue;
      if (typeof r.uuid === 'string' && r.uuid) heard.add(r.uuid);
      if (o === 'subagent-report') handed(r);
      if (o === 'task-notification') { const done = backgroundEnd(r, before); if (done) out.push(done); out.push(...noticedEnds(r)); }
      const ev = syntheticMessage(r, o, at, { title: titleOf, callOf: callOfTask, dir, peerOf });
      /* It goes into a turn still at work; else it waits for the model's answer to begin one. */
      if (open && !(answered && !working)) { out.push(ev); continue; }
      end('endTurn', before);
      held.push({ ev, at, offset, origin: o });
      continue;
    }
    const content = contentOf(r);
    if (!Array.isArray(content)) continue;
    flushCompaction();
    if (!open && held.length) {
      const last = held[held.length - 1];
      start(last.at, last.offset, last.origin);
      for (const h of held) out.push(h.ev);
      held = [];
      lineUp(last.at);
    } else if (!open) { start(at, offset, '', !within); lineUp(at); }
    if (r.type === 'assistant') {
      typedCommand = '';
      const m = r.message || {};
      const model = typeof m.model === 'string' ? m.model : '';
      if (model && model !== '<synthetic>' && !open.modelId) open.modelId = `${PROVIDER}/${model}`;
      /* The turn's effort is the one its last reply was sent with, as the program wrote it (effortOfRecord()). */
      const said = model !== '<synthetic>' ? effortOfRecord(r) : '';
      if (said) open.effort = said;
      if (typeof r.uuid === 'string' && r.uuid) {
        if (model === '<synthetic>') replies.unshift(r.uuid); else replies.push(r.uuid);
        replyAt = offset;
      }
      if (m.usage && model !== '<synthetic>') {
        turnUsage = m.usage; turnModel = model; turnRequested = typeof r.requestedModel === 'string' ? r.requestedModel : '';
        turnCopied = copiedIn(r);
        addCost(m.id || r.requestId || r.uuid || `${offset}`, model, m.usage);
      }
      answered = true;
      working = m.stop_reason === 'tool_use';
      /* What the model says after a failed call carries the turn on: the failure stays a reply. */
      const failing = failedCall(r);
      if (!failing) failed = null;
      const reply = replyOf(m);
      const beside = besideWordsOf(content);
      for (const b of content) {
        if (!b) continue;
        if (b.type === 'text' && b.text) {
          const ev = { type: 'text', delta: String(b.text), at, ...reply };
          out.push(ev);
          if (failing) failed = { ev, words: String(b.text), status: num(r.apiErrorStatus), call: typeof r.error === 'string' ? r.error : '' };
        } else if (b.type === 'thinking') {
          /* A thought with words in a record that holds words of the model's too stays in view with them, as a call
             there does (besideWordsOf). */
          const words = typeof b.thinking === 'string' ? b.thinking : '';
          out.push({ type: 'reasoning', delta: words, at, ...thoughtOf(r.thinkingDurationMs, content), ...thoughtMarkOf(b), ...reply, ...(words ? beside : {}) });
        } else if (b.type === 'tool_use') {
          const input = b.input && typeof b.input === 'object' ? b.input : {};
          out.push({ type: 'toolCall', id: String(b.id), name: String(b.name), input, at, ...reply, ...beside });
          tools.set(String(b.id), String(b.name));
          runs.call(b.id, b.name, typeof m.id === 'string' ? m.id : '');
          if (b.name === 'WebSearch') searchInputs.set(String(b.id), input);
          if (TASK_TOOLS[b.name]) {
            const command = typeof input.command === 'string' ? input.command : '';
            taskCalls.set(String(b.id), { kind: TASK_TOOLS[b.name], title: label(typeof input.description === 'string' && input.description.trim() ? input.description : command),
              command: command.trim() ? command : '', taskId: '', output: '', ended: false });
          }
          if (b.name === ASK_TOOL) asks.set(String(b.id), { input, at });
          if (b.name === PLAN_TOOL) { const plan = planOf(String(b.id), input, at); if (plan) out.push(plan); }
          if (AGENT_TOOLS.has(b.name)) {
            if (!agents) agents = await subagentsOf(file);
            const title = String(input.description || input.subagent_type || 'Subagent');
            const id = String(b.id);
            out.push({ type: 'subagent', childId: id, title, status: 'running', toolId: id, ...when(at) });
            const a = agents.get(id);
            callsOpen.set(id, { title, meta: a ? a.meta : null });
            const d = dataOf(id);
            d.startedAt = at;
            if (typeof input.model === 'string') d.asked = input.model.trim();
            if (a && a.meta && typeof a.meta.model === 'string') d.resolved = a.meta.model.trim();
            if (a && await isFile(a.file)) d.transcript = a.file;
            const seen = (m) => { if (tokensOf(m.usage)) d.tokens = tokensOf(m.usage); if (modelOf(m)) d.model = modelOf(m); };
            if (a) for (const ev of await subagentEvents(a.file, (k, mdl, u) => addCost(`${id}:${k}`, mdl, u), seen, a.meta)) out.push({ type: 'subagent', childId: id, title, status: 'running', toolId: id, event: ev, replayed: true });
          }
        }
      }
    } else {
      failed = null;
      for (const b of content) {
        if (!b || b.type !== 'tool_result') continue;
        const id = String(b.tool_use_id || '');
        const ev = { type: 'toolResult', id, content: resultText(b.content), isError: b.is_error === true, at };
        /* A result that came as blocks of text, as while it ran (mapper.js inBlocksOf). */
        Object.assign(ev, inBlocksOf(tools.get(id) || '', b.content));
        const single = content.filter((x) => x && x.type === 'tool_result').length === 1;
        /* What the transcript keeps of the program's tool_result_meta (mapper.js transcriptResultMeta). */
        const entry = single ? transcriptResultMeta(r) : null;
        const how = resultOutcome(ev.content, { isError: ev.isError, meta: single ? r.toolUseResult : null, tool: tools.get(id) || '', entry });
        if (how) Object.assign(ev, how);
        /* For a refused call, whether it ran (createCallRuns()). */
        if (ev.isError) {
          runs.result(id, { text: ev.content, entry });
          if (runs.tracked(id)) refusedResults.push({ ev, tool: tools.get(id) || '', entry });
        }
        /* The words at its row's end beyond the user's answer, as while it ran (mapper.js rowEndOf), with the call's
           account taken only where the panel trusts the transcript's (trustedAccount). */
        Object.assign(ev, rowEndOf({ tool: tools.get(id) || '', text: ev.content, isError: ev.isError, entry, account: single ? trustedAccount(r) : null, decided: !!how }));
        /* A failed call whose words are for the model, as while it ran (mapper.js forClaudeOf), from what the transcript keeps of
           the program's tool_result_meta. */
        const notes = forClaudeOf(entry, { tool: tools.get(id) || '', isError: ev.isError });
        if (notes) Object.assign(ev, notes);
        /* What a failed shell call's result holds for the model alone, which its row leaves out, as while it ran
           (mapper.js forClaudePartsOf), from the transcript's toolResultForClaude. */
        const forModel = forClaudePartsOf(entry, { tool: tools.get(id) || '', isError: ev.isError });
        if (forModel) ev.forClaudeParts = forModel;
        /* Why a file tool turned the call down, as while it ran (mapper.js failureOf). */
        const why = failureOf(single ? transcriptResultMeta(r) : null, ev.isError);
        if (why) Object.assign(ev, why);
        /* A call that ran with input other than its own, failed or not, as while it ran (mapper.js). */
        if (entry && entry.input_changed === true) ev.inputChanged = true;
        /* What a WebSearch's result says beyond its words (whether it failed, its pages and its query), as while it ran
           (mapper.js), from its account as the Claude Code panel reads it from the transcript (web-search-hits.js
           replayedAccount()). */
        const web = tools.get(id) === 'WebSearch'
          ? webSearchOf({ text: ev.content, meta: single ? replayedAccount(r) : null, input: searchInputs.get(id), entries: entry, isError: ev.isError })
          : null;
        if (web && web.failed) ev.failed = true;
        /* Whether a WebFetch call got the page, as while it ran (mapper.js fetchedOf); the transcript keeps the call's
           account (toolUseResult) and not what a plugin did to the result, so a 2xx answer counts unless the account
           says it may have been rewritten. */
        if (tools.get(id) === 'WebFetch' && !ev.isError) {
          const got = fetchedOf(ev.content, single ? r.toolUseResult : null, null);
          if (got !== null) ev.fetched = got;
        }
        /* The transcript keeps whether a plugin screened the result as toolResultScreened (edit-patch.js). */
        const patch = ev.isError || !single ? null : patchOf(tools.get(id), r.toolUseResult, r.toolResultScreened === true);
        if (patch) ev.display = { patch };
        /* A Write whose result tells no lines it added or removed, as while it ran (edit-patch.js uncountedWrite). */
        else if (!ev.isError && single && uncountedWrite(tools.get(id), r.toolUseResult, patch)) ev.uncounted = true;
        /* The lines a Read gave, as while it ran (read-lines.js). */
        const lines = readLinesOf(tools.get(id), ev.content, single ? r.toolUseResult : null, ev.isError);
        if (lines) ev.display = { ...ev.display, lines };
        /* What a Grep or a Glob found, as while it ran (search-count.js), or for a WebSearch the pages it found and its
           query. */
        const search = web ? web.search : searchCountOf(tools.get(id), ev.content, single ? r.toolUseResult : null, ev.isError);
        if (search) ev.display = { ...ev.display, search };
        if (web && web.query) ev.display = { ...ev.display, query: web.query };
        /* An AskUserQuestion call answered or declined: its question, in its place from when it was asked, as while
           it ran; an answered one filled in as the transcript's account of the call says. */
        const ask = asks.get(id);
        if (ask) {
          asks.delete(id);
          const asked = settledQuestion(id, ask.input, { isError: ev.isError, content: ev.content, account: single ? r.toolUseResult : null }, ask.at);
          if (asked) out.push(asked);
        }
        out.push(ev);
        /* A command or a monitor that goes on in the background: the task its result names, and the file of its output. */
        const tc = ev.isError ? null : taskCalls.get(id);
        if (tc && !tc.taskId) {
          const account = single && r.toolUseResult && typeof r.toolUseResult === 'object' ? r.toolUseResult : {};
          const said = [account.backgroundTaskId, account.taskId].find((x) => typeof x === 'string' && x.trim());
          const named = said ? '' : (TASK_STARTED.exec(ev.content) || [])[1] || '';
          tc.taskId = said ? said.trim() : named;
          if (tc.taskId) taskTools.set(tc.taskId, id);
          if (typeof account.backgroundOutputPath === 'string' && account.backgroundOutputPath.trim()) tc.output = account.backgroundOutputPath.trim();
          if (tc.taskId) tc.result = ev;
        }
        /* A TaskStop call that stopped one of them ends it, stopped: the program writes no notice of that task. */
        if (!ev.isError && STOP_TOOLS.has(tools.get(id))) {
          const stopped = taskEnd(taskTools.get(stoppedTask(ev.content)) || '', { status: 'stopped', at });
          if (stopped) out.push(stopped);
        }
        const c = callsOpen.get(id);
        if (c) {
          callsOpen.delete(id);
          if (single) await fromResult(id, r.toolUseResult);
          const agentId = single && r.toolUseResult && typeof r.toolUseResult === 'object' && typeof r.toolUseResult.agentId === 'string' ? r.toolUseResult.agentId : '';
          if (agentId) callsByAgent.set(agentId, id);
          const launched = single && r.toolUseResult && typeof r.toolUseResult === 'object' && (r.toolUseResult.status === 'async_launched' || r.toolUseResult.isAsync === true);
          if (launched && b.is_error !== true) inBackground.set(id, { title: c.title });
          else {
            /* A subagent whose call the user declined, or whose call was cut short, ends stopped, as the Claude Code
               panel's agent map counts it (call-end.js agentStopped()). */
            const status = b.is_error === true ? (agentStopped(ev.content) ? 'stopped' : 'failed') : c.meta && c.meta.finished === false ? 'stopped' : 'done';
            const done = { type: 'subagent', childId: id, title: c.title, status, toolId: id, ...when(at) };
            /* One that finished ends with its report: the call's result, else a report it handed back as a message. */
            const report = status === 'done' ? callReport(single ? r.toolUseResult : null, ev.content) || reports.get(agentId) || '' : '';
            if (report) done.summary = report;
            /* No end line, as in a live conversation (mapper.js): the transcript reports the subagent's end to the
               model only in the call's result. */
            out.push(done);
            endsOf.set(id, done);
          }
        }
      }
    }
  }
  flushCompaction();
  lineUp(lastAt);
  end();
  release();
  /* Once every record is read, each refused call gets the outcome mapper.js ranOutcome() gives from whether it and the
     other calls of its reply ran, as the panel draws a conversation it read from its transcript. */
  for (const { ev, tool, entry } of refusedResults) {
    const ran = ranOutcome(runs, ev.id, tool, entry);
    if (!ran) continue;
    delete ev.reason; delete ev.unrecorded;
    Object.assign(ev, ran);
  }
  for (const [id, c] of inBackground) out.push({ type: 'subagent', childId: id, title: c.title, status: 'stopped', toolId: id, ...when(lastAt) });
  /* A command or a monitor that went on in the background and whose end the transcript does not record (the app stopped
     it, or the session ended while it ran: the program then writes no record of its notice) has its result marked
     endUnknown: the Claude Code panel draws such a task as ended without saying how. No `background` event
     says it ended: its program may still be running it. */
  for (const c of taskCalls.values()) if (c.taskId && !c.ended && c.result) c.result.endUnknown = true;
  if (asks.size) earlierAsks(out, asks);
  decorate(out, (id) => fieldsOf(subData.get(id)));
  const recorded = cost && typeof cost.totalCostUSD === 'number' ? cost.totalCostUSD : null;
  const shown = settle(out, ended, { total: carry ? recorded : null, newest: carry, lead: firstAt > 0, from: costFrom, until: carry ? null : recorded, figures, costAt, onNewest });
  if (title) shown.push({ type: 'title', title });
  return shown;
}

/* Whether windowOf() knows a turn's window, rather than taking a context past WINDOW for one of a million. */
function windowKnown(model, requested, windows, long) {
  const base = baseModel(model || requested);
  return !!(windows && Number(windows[base]) > 0) || /\[1m\]/i.test(String(requested || '')) || /\[1m\]/i.test(String(model || '')) || !!(long && long.has(base));
}

const round6 = (v) => Math.round(v * 1e6) / 1e6;
/* A usage event with a cost and no tokens, given outside any turn. */
const costEvent = (costUsd) => ({ type: 'usage', input: 0, output: 0, cacheRead: 0, cacheWrite: 0, contextUsed: 0, costUsd });

/*
 * The replay's events `out` with each turn's usage event settled. `ended` holds the turns as replay() ended them:
 * { slot, start, replies, offset, done, computed, own, known, model }, `slot` standing where the turn's usage event goes,
 * `start` its turnStart, `computed` the figures of its last model call and `own` what its calls cost, null when not
 * known. A turn kept here (`figures`) shows what it was kept with, and the newest turn that called the model, when
 * `newest`, shows what is worked out now for what was not kept, `total` being the session's cost. Every other slot is
 * left out.
 *
 * A turn's own usage event has what the turn cost; the rest of the cost it shows comes in an event just before its
 * turnStart. With `lead`, a replay that begins after an earlierHistory event, the cost so far before its turns comes
 * first, as one event after the earlierHistory event: `from`, else what `total` leaves when its turns are taken away.
 * `until`, the cost so far where a replay of earlier turns ends, comes last, less what came before it. A turn whose
 * cost so far is less than what comes before it shows what comes before it.
 */
function settle(out, ended, { total, newest, lead, from = null, until = null, figures, costAt, onNewest }) {
  /* An entry kept only for its time has no figure. */
  const figured = (k) => !!k && (k.contextUsed != null || k.costUsd != null || k.turnCostUsd != null);
  const keptOf = (t) => {
    if (!figures || !figures.size) return null;
    for (let i = t.replies.length - 1; i >= 0; i--) { const k = figures.get(String(t.replies[i]).toLowerCase()); if (figured(k)) return k; }
    return null;
  };
  const ownOf = (t, k) => (k && typeof k.turnCostUsd === 'number' ? k.turnCostUsd : t.own);
  let last = null;
  if (newest) for (const t of ended) if (t.computed && !t.copied) last = t;
  const slots = new Set(ended.map((t) => t.slot));
  const fill = new Map(), before = new Map(), head = [];
  let sum = 0;
  if (lead) {
    const rest = from !== null ? from : total !== null ? round6(total - ended.reduce((n, t) => n + (ownOf(t, keptOf(t)) || 0), 0)) : 0;
    if (rest > 0) { head.push(costEvent(rest)); sum = rest; }
  }
  for (const t of ended) {
    const k = keptOf(t);
    const newestHere = t === last;
    if (!k && !newestHere) continue;
    let used = 0, win = 0;
    if (k && k.contextUsed > 0) { used = k.contextUsed; win = k.contextWindow || 0; } else if (newestHere) { used = t.computed.contextUsed; win = t.computed.contextWindow || 0; }
    const own = ownOf(t, k);
    let to = k && typeof k.costUsd === 'number' ? k.costUsd : null;
    if (to === null && newestHere) to = total !== null ? total : own !== null ? round6(sum + own) : null;
    if (!used && to === null) continue;
    const { contextWindow, ...tokens } = t.computed || { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    /* `replayed`: the rows of a reopened turn show no figures of it, only the delay and the model over them; its reply
       keeps the figures. */
    const ev = { type: 'usage', ...tokens, contextUsed: used, ...(win ? { contextWindow: win } : {}), ...(t.model ? { model: t.model } : {}), ...(t.fast ? { fast: true } : {}), replayed: true };
    if (to !== null) {
      const ahead = round6(to - sum - (own || 0));
      if (own === null) {
        if (round6(to - sum) > 0) { before.set(t.start, costEvent(round6(to - sum))); sum = to; }
      } else if (ahead >= 0) {
        if (ahead > 0) before.set(t.start, costEvent(ahead));
        ev.costUsd = own;
        sum = round6(sum + ahead + own);
      } else {
        ev.costUsd = Math.max(0, round6(to - sum));
        sum = round6(sum + ev.costUsd);
      }
    }
    fill.set(t.slot, ev);
    if (newestHere && !k && onNewest && t.done && costAt > t.offset && t.replies.length) {
      try {
        onNewest({ id: t.replies[t.replies.length - 1], contextUsed: used > 0 ? used : null, contextWindow: t.known && win > 0 ? win : null,
          costUsd: to === null ? null : round6(to), turnCostUsd: own, model: t.model });
      } catch (_) { /* not kept */ }
    }
  }
  const shown = [];
  let i = 0;
  if (head.length && out[0] && out[0].type === 'earlierHistory') { shown.push(out[0]); i = 1; }
  shown.push(...head);
  for (; i < out.length; i++) {
    const e = out[i];
    if (before.has(e)) shown.push(before.get(e));
    if (!slots.has(e)) shown.push(e);
    else if (fill.has(e)) shown.push(fill.get(e));
  }
  if (until !== null && round6(until - sum) > 0) shown.push(costEvent(round6(until - sum)));
  return shown;
}

/*
 * The program's entry for subagent transcript record `r` that holds a single result, as Claude Code's host gives it
 * when its getSubagentTranscript is asked to include declined calls: what the record says of the call
 * (transcriptResultMeta()). permission_decision is kept only for a user-rejected call that the settings refused
 * (permission_decision { decision 'reject', source 'config' }), and before_run only for the call `lastRefused` names
 * (subagentLastRefused()). null for none.
 */
function subagentResultMeta(r, lastRefused = '') {
  const entry = transcriptResultMeta(r);
  if (!entry) return null;
  const { permission_decision: decided, before_run: never, ...rest } = entry;
  const d = r && r.permissionDecision && typeof r.permissionDecision === 'object' ? r.permissionDecision : {};
  const content = contentOf(r);
  const id = Array.isArray(content) && content[0] ? String(content[0].tool_use_id || '') : '';
  return { ...rest,
    ...(rest.non_execution_kind === 'user-rejected' && d.decision === 'reject' && d.source === 'config' && !d.reasonType ? { permission_decision: { decision: 'reject', source: 'config' } } : {}),
    ...(lastRefused && id === lastRefused ? { before_run: true } : {}) };
}

/* The refusal kinds for which Claude Code's host reads toolDenialBeforeRun on a subagent's transcript record. */
const DENIAL_KINDS = new Set(['user-rejected', 'interrupted', 'cancelled']);

/*
 * The call of a subagent run in the background whose result says it never ran, as Claude Code's host reads it from the
 * subagent's records `recs` and its metadata `meta` (.meta.json): only for a subagent asked for in the background
 * (requestShape 'background') that the user did not stop (no stoppedByUser), one of whose results is a call the user
 * turned down; the first call of its last reply (the assistant records of its last model message) whose result is a
 * refusal (DENIAL_KINDS), when that result says it never ran (toolDenialBeforeRun). '' for none.
 */
function subagentLastRefused(recs, meta) {
  const m = meta && typeof meta === 'object' ? meta : {};
  if (m.requestShape !== 'background' || m.stoppedByUser !== undefined) return '';
  const single = (r) => r && r.type === 'user' && Array.isArray(contentOf(r)) && contentOf(r).filter((b) => b && b.type === 'tool_result').length === 1;
  if (!recs.some((r) => single(r) && r.toolDenialKind === 'user-rejected')) return '';
  const never = new Map();
  for (const r of recs) {
    const c = r && r.type === 'user' ? contentOf(r) : null;
    const id = Array.isArray(c) && c[0] ? c[0].tool_use_id : undefined;
    if (DENIAL_KINDS.has(r.toolDenialKind) && id !== undefined) never.set(String(id), r.toolDenialBeforeRun === true);
  }
  const replies = recs.filter((r) => r && r.type === 'assistant').map((r) => r.message || {});
  const last = replies.length ? replies[replies.length - 1].id : undefined;
  const call = replies.filter((x) => x.id === last).flatMap((x) => (Array.isArray(x.content) ? x.content : [])).find((b) => !!b && never.has(String(b.id)));
  return call && never.get(String(call.id)) ? String(call.id) : '';
}

/* A subagent's steps as events: its text, reasoning, tool calls and their results, each result of an error with the
   word its call ended with (call-end.js callEnd()) where not Done; `priced(key, model, usage)` hears each of its model
   calls, and `seen(message)` each of its assistant messages, in order; `meta` is its .meta.json. */
async function subagentEvents(file, priced, seen = () => {}, meta = null) {
  const out = [];
  let lastAt = 0;
  /* The tool of each of its calls, by the call's id, for the lines an Edit changed (patchOf()). */
  const tools = new Map();
  /* WebSearch inputs by call id (webSearchOf()). */
  const searchInputs = new Map();
  const recs = await subagentRecords(file);
  const lastRefused = subagentLastRefused(recs, meta);
  for (const r of recs) {
    const at = timeOf(r) || lastAt;
    lastAt = at;
    const content = contentOf(r);
    if (!Array.isArray(content)) continue;
    if (r.type === 'assistant') {
      const m = r.message || {};
      if (m.usage) priced(m.id || r.requestId || r.uuid || `${at}`, typeof m.model === 'string' ? m.model : '', m.usage);
      seen(m);
      const reply = replyOf(m);
      for (const b of content) {
        if (!b) continue;
        if (b.type === 'text' && b.text) out.push({ type: 'text', delta: String(b.text), at, ...reply });
        else if (b.type === 'thinking') out.push({ type: 'reasoning', delta: typeof b.thinking === 'string' ? b.thinking : '', at, ...thoughtOf(r.thinkingDurationMs, content), ...thoughtMarkOf(b), ...reply });
        else if (b.type === 'tool_use') {
          tools.set(String(b.id), String(b.name));
          if (b.name === 'WebSearch') searchInputs.set(String(b.id), b.input && typeof b.input === 'object' ? b.input : {});
          out.push({ type: 'toolCall', id: String(b.id), name: String(b.name), input: b.input && typeof b.input === 'object' ? b.input : {}, at, ...reply });
        }
      }
    } else if (r.type === 'user' && !r.isMeta) {
      const results = content.filter((b) => b && b.type === 'tool_result');
      for (const b of results) {
        const ev = { type: 'toolResult', id: String(b.tool_use_id || ''), content: resultText(b.content), isError: b.is_error === true, at };
        const patch = ev.isError || results.length !== 1 ? null : patchOf(tools.get(ev.id), r.toolUseResult);
        if (patch) ev.display = { patch };
        const lines = readLinesOf(tools.get(ev.id), ev.content, results.length === 1 ? r.toolUseResult : null, ev.isError);
        if (lines) ev.display = { ...ev.display, lines };
        /* A WebSearch's result is read as for the conversation's own calls (webSearchOf()), except for the query its
           first line names: the Claude Code panel reads that only for the conversation's own calls. */
        const web = tools.get(ev.id) === 'WebSearch' ? webSearchOf({ text: ev.content, meta: results.length === 1 ? replayedAccount(r) : null,
          input: searchInputs.get(ev.id), entries: results.length === 1 ? transcriptResultMeta(r) : null, own: false, isError: ev.isError }) : null;
        if (web && web.failed) ev.failed = true;
        const search = web ? web.search : searchCountOf(tools.get(ev.id), ev.content, results.length === 1 ? r.toolUseResult : null, ev.isError);
        if (search) ev.display = { ...ev.display, search };
        /* How the call ended, as for a result that came while the subagent ran, from the entry Claude Code's host gives
           a subagent's transcript, which carries none of the program's account of the call. */
        const end = callEnd({ tool: tools.get(ev.id) || '', text: ev.content, isError: ev.isError, entry: results.length === 1 ? subagentResultMeta(r, lastRefused) : null,
          failed: ev.failed === true, unanswered: unansweredOf(r) });
        if (end !== 'Done') ev.end = end;
        out.push(ev);
      }
    }
  }
  return out;
}

/*
 * The messages the user typed, first to last: [{ messageId, text, at }], read through the whole transcript, without
 * those of the branches a rewind left (activeBranch); `upTo`, `through` and the times kept in `figures` as historyOf()'s.
 * `text` is what the message's userMessage shows (typedMessage()).
 */
async function userMessagesOf(file, { upTo = '', through = '', figures = null } = {}) {
  if (!through) return typedLately(file, { upTo, figures });
  const typed = [];
  /* `through` may name a record that is not a typed message: the messages after its line are left out. */
  const last = through ? `"uuid":"${through}"` : '';
  let past = false;
  /* For activeBranch: the parents of the other records, and the leaf the last last-prompt record names. */
  const parents = new Map();
  let leaf = '';
  try {
    await eachLine(file, (line) => {
      const named = leafOn(line);
      if (named !== null) leaf = named;
      if (past) return;
      if (last && line.indexOf(last) >= 0) past = true;
      noteParent(parents, line);
      if (line.indexOf('"type":"user"') < 0 || line.indexOf('"type":"tool_result"') >= 0) return;
      const r = parse(line.toString('utf8'));
      if (originOf(r) !== 'typed' || !startsTurn(r)) return;
      typed.push({ r });
    });
  } catch (_) { /* gone */ }
  return typedOut(typed, { leaf, parents, upTo, figures });
}

/* What userMessagesOf() gives of typed records `typed`, as read with `leaf` and `parents`. */
function typedOut(typed, { leaf, parents, upTo, figures }) {
  const out = upToRecord(activeBranch(typed, { leaf, parents }), upTo).map(({ r }) => ({ messageId: r.uuid || '',
    text: typeof r[SHOWN] === 'string' ? r[SHOWN] : shownText(userText(shownContentOf(r))), at: keptTimeOf(figures, r) || timeOf(r) }));
  let at = 0;
  for (const m of out) { if (m.at) at = m.at; else m.at = at; }
  return out;
}

/*
 * What userMessagesOf() reads of each transcript read lately without `through`, so that one that has grown is read
 * only from where the last reading stopped: by file, the file's dev, ino, size and mtimeMs then, the offset `pos` after
 * the last line end read (a last line still being written is left for the next reading), the offset `from` that
 * reading began at, the TAIL_BYTES bytes before `pos`, and the typed records, parents and leaf gathered up to `pos`. A
 * transcript grows only by lines added at its end; one that is another file now (a rewind or a copy writes a new one),
 * shorter, changed without growing, or whose bytes before `pos` differ (written again in place) is read again from its
 * start. The latest TYPED_KEEP files are kept. Readings of one file wait for each other, so that two cannot add the
 * same lines.
 */
const TYPED_KEEP = 4;
const TAIL_BYTES = 256;
const typedRead = new Map();
const typedTurns = new Map();
/* A typed record kept between readings holds only what activeBranch() and typedOut() read, so that it does not keep a
   message's images: its text as shown is under SHOWN. */
const SHOWN = Symbol('shown');
function slimTyped(r) {
  const out = { type: 'user', uuid: r.uuid, parentUuid: r.parentUuid, timestamp: r.timestamp };
  if (typeof r.logicalParentUuid === 'string') out.logicalParentUuid = r.logicalParentUuid;
  out[TURN] = { origin: 'typed', starts: true };
  out[SHOWN] = shownText(userText(shownContentOf(r)));
  return out;
}

/* Calls take(line) for each line of `file` from offset `from` that ends before offset `size`; resolves with the offset
   after the last of those line ends, `from` when there is none. A line longer than LINE_MAX is cut as eachLine() cuts
   it. */
async function linesUpTo(file, from, size, take) {
  const fh = await fs.promises.open(file, 'r');
  try {
    let carry = Buffer.alloc(0), pos = from, done = from;
    const buf = Buffer.allocUnsafe(CHUNK);
    while (pos < size) {
      const { bytesRead } = await fh.read(buf, 0, Math.min(CHUNK, size - pos), pos);
      if (!bytesRead) break;
      const start = pos, kept = carry.length;
      pos += bytesRead;
      const data = kept ? Buffer.concat([carry, buf.subarray(0, bytesRead)]) : buf.subarray(0, bytesRead);
      let at = 0, nl;
      while ((nl = data.indexOf(0x0a, at)) >= 0) {
        if (nl > at) take(data.subarray(at, nl));
        at = nl + 1;
        done = start + (nl - kept) + 1;
      }
      const rest = data.subarray(at);
      carry = rest.length > LINE_MAX ? rest.subarray(0, HEAD_KEEP) : Buffer.from(rest);
    }
    return done;
  } finally {
    await fh.close().catch(() => {});
  }
}

/* The `n` bytes of `file` from offset `from`, or fewer at its end. */
async function bytesAt(file, from, n) {
  const fh = await fs.promises.open(file, 'r');
  try {
    const buf = Buffer.alloc(n);
    let got = 0;
    while (got < n) {
      const { bytesRead } = await fh.read(buf, got, n - got, from + got);
      if (!bytesRead) break;
      got += bytesRead;
    }
    return buf.subarray(0, got);
  } finally {
    await fh.close().catch(() => {});
  }
}

/* The TAIL_BYTES bytes of `file` before offset `pos`, as latin1; '' at the start. */
const tailBefore = async (file, pos) => (pos > 0 ? (await bytesAt(file, pos - Math.min(TAIL_BYTES, pos), Math.min(TAIL_BYTES, pos))).toString('latin1') : '');

function typedLately(file, opts) {
  const run = (typedTurns.get(file) || Promise.resolve()).then(() => readTypedLately(file, opts));
  const settled = run.then(() => {}, () => {});
  typedTurns.set(file, settled);
  settled.then(() => { if (typedTurns.get(file) === settled) typedTurns.delete(file); });
  return run;
}

/* For the tests: where the last reading of `file` began and stopped, and the size it saw, or null for one not kept. */
function typedReadOf(file) {
  const c = typedRead.get(file);
  return c ? { from: c.from, pos: c.pos, size: c.size } : null;
}

async function readTypedLately(file, { upTo, figures }) {
  let st;
  try { st = await fs.promises.stat(file); } catch (_) { typedRead.delete(file); return []; }
  let c = typedRead.get(file);
  let same = !!c && c.dev === st.dev && c.ino === st.ino && st.size >= c.size && !(st.size === c.size && st.mtimeMs !== c.mtimeMs);
  if (same && st.size > c.pos && c.pos > 0) same = await tailBefore(file, c.pos).then((t) => t === c.tail, () => false);
  if (!same) c = { dev: st.dev, ino: st.ino, size: 0, mtimeMs: 0, pos: 0, from: 0, tail: '', typed: [], parents: new Map(), leaf: '' };
  typedRead.delete(file);
  let whole = true;
  if (st.size > c.pos) {
    c.from = c.pos;
    try {
      c.pos = await linesUpTo(file, c.pos, st.size, (line) => {
        const named = leafOn(line);
        if (named !== null) c.leaf = named;
        noteParent(c.parents, line);
        if (line.indexOf('"type":"user"') < 0 || line.indexOf('"type":"tool_result"') >= 0) return;
        const r = parse(line.toString('utf8'));
        if (originOf(r) !== 'typed' || !startsTurn(r)) return;
        c.typed.push({ r: slimTyped(r) });
      });
      c.tail = await tailBefore(file, c.pos);
    } catch (_) { whole = false; }
  }
  if (whole) {
    Object.assign(c, { size: st.size, mtimeMs: st.mtimeMs });
    typedRead.set(file, c);
    while (typedRead.size > TYPED_KEEP) typedRead.delete(typedRead.keys().next().value);
  }
  /* A last line with no line end after it that is a whole record counts in this reading, as in eachLine()'s, and is
     read again with its line end next time; one still being written does not parse. */
  let { typed, leaf, parents } = c;
  if (whole && st.size > c.pos && st.size - c.pos <= LINE_MAX) {
    const tail = await bytesAt(file, c.pos, st.size - c.pos).catch(() => null);
    const r = tail && tail.length ? parse(tail.toString('utf8')) : null;
    if (r && typeof r === 'object') {
      const named = leafOn(tail);
      if (named !== null) leaf = named;
      const extra = new Map();
      noteParent(extra, tail);
      if (extra.size) {
        const base = c.parents;
        parents = { has: (u) => extra.has(u) || base.has(u), get: (u) => (extra.has(u) ? extra.get(u) : base.get(u)), size: base.size + extra.size };
      }
      if (tail.indexOf('"type":"user"') >= 0 && tail.indexOf('"type":"tool_result"') < 0 && originOf(r) === 'typed' && startsTurn(r)) typed = typed.concat([{ r: slimTyped(r) }]);
    }
  }
  return typedOut(typed, { leaf, parents, upTo, figures });
}

/*
 * The uuid of the last user or assistant record of the conversation in `file`, not a subagent's: where a copy of the
 * whole conversation made now goes on from (--resume-session-at), so that what the conversation says after it is not
 * copied. '' when it has none. A record longer than LINE_MAX, whose uuid is past the part read, is passed over.
 */
async function lastRecordOf(file) {
  let fh;
  try { fh = await fs.promises.open(file, 'r'); } catch (_) { return ''; }
  let found = '';
  try {
    await eachLineBack(fh, (await fh.stat()).size, (line, offset, cut) => {
      if (cut || (line.indexOf('"type":"user"') < 0 && line.indexOf('"type":"assistant"') < 0)) return true;
      const r = parse(line.toString('utf8'));
      if (!r || (r.type !== 'user' && r.type !== 'assistant') || r.isSidechain === true || typeof r.uuid !== 'string' || !r.uuid) return true;
      found = r.uuid;
      return false;
    });
  } catch (_) {
    found = '';
  } finally {
    await fh.close().catch(() => {});
  }
  return found;
}

/*
 * The effort a reply's record `r` says its request was sent with: its perTurnEffort, the level of that one request,
 * when the record has one, else its effort; '' when it names none.
 */
function effortOfRecord(r) {
  if (!r || typeof r !== 'object') return '';
  if (typeof r.perTurnEffort === 'string' && r.perTurnEffort) return r.perTurnEffort;
  return typeof r.effort === 'string' ? r.effort : '';
}

/* How much of a transcript's end replyEffortOf() reads. */
const REPLY_TAIL = 1 << 20;
/*
 * The effort (effortOfRecord()) of reply `uuid`, a main assistant record among the last `tail` bytes of `file`, read at
 * once, as a turn ends: the program has written the reply by the time it ends the turn. '' when that part of the file
 * has no such record.
 */
function replyEffortOf(file, uuid, tail = REPLY_TAIL) {
  if (!file || !uuid) return '';
  const key = `"uuid":"${uuid}"`;
  let fd = null;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const n = Math.min(size, Math.max(0, tail));
    const buf = Buffer.allocUnsafe(n);
    let got = 0;
    while (got < n) {
      const read = fs.readSync(fd, buf, got, n - got, size - n + got);
      if (!read) break;
      got += read;
    }
    const lines = buf.subarray(0, got).toString('utf8').split('\n');
    /* The first line of a part that does not begin the file is cut. */
    for (let i = lines.length - 1; i >= (n < size ? 1 : 0); i--) {
      if (lines[i].indexOf(key) < 0) continue;
      const r = parse(lines[i]);
      if (r && r.uuid === uuid && r.type === 'assistant' && r.isSidechain !== true) return effortOfRecord(r);
    }
  } catch (_) {
    return '';
  } finally {
    if (fd !== null) { try { fs.closeSync(fd); } catch (_) { /* closed */ } }
  }
  return '';
}

/* The record of `file` whose uuid is `uuid`, read through the whole transcript; null when it has none. */
async function recordOf(file, uuid) {
  let found = null;
  const key = `"uuid":"${String(uuid || '')}"`;
  if (!uuid) return null;
  try {
    await eachLine(file, (line) => {
      if (found || line.indexOf(key) < 0) return;
      const r = parse(line.toString('utf8'));
      if (r && r.uuid === uuid) found = r;
    });
  } catch (_) { /* gone */ }
  return found;
}

module.exports = { historyOf, userMessagesOf, typedReadOf, recordOf, lastRecordOf, effortOfRecord, replyEffortOf, activeBranch, TURN, turnOf, withoutRetracted, lastLeafOf, costSoFar, originOf, startsTurn, shownText, imagesOf, documentsOf, baseModel, withMillionMark, restrictionOf, weightOf, pricesOf, windowOf, eachLineBack,
  TURNS, WHOLE_MAX, READ_MAX, EARLIER_MESSAGES, EARLIER_BYTES, EARLIER_MAX, CHUNK, LINE_MAX, HEAD_KEEP, WEIGHTS };
