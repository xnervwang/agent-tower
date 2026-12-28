// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * One Claude Code conversation (a Conversation of src/engines/contract.js) driven through the claude program, as Claude
 * Code's VS Code extension drives it: one process per conversation, stream-json both ways (protocol.js), its messages
 * turned into agent events (mapper.js).
 *
 * The process starts with the first message, or with start(); a new conversation gets its session id here
 * (--session-id), so it has one before the program answers, and an existing one is resumed (--resume). The process
 * ends with dispose(), when it fails, or once no window has shown the conversation for IDLE_STOP_MS while it had
 * nothing to do (setShown(), from the conversation host); the next message starts it again on the same session.
 * dispose() closes the program's input. If a turn is running and was not stopped (abort()), the program finishes it
 * before it exits and is not killed meanwhile. The exception is a turn in which a permission prompt or an MCP server's
 * form waits, which no one could answer: the program is killed once it has refused the call, or once it has given a
 * call its result, as Claude Code's own extension ends its programs when the window closes. A program that runs no
 * turn is killed the same way while a background subagent's prompt waits. One that runs no turn but has work going,
 * such as a subagent in the background, is killed if it has not exited two seconds after its input closed. The
 * engine's processes file marks a program left to finish as let go of (processes.js letGo()). A window that opens the
 * conversation meanwhile then follows that program the same way it follows one an earlier window left (below),
 * whether or not the extension host or the conversation host that started it still runs.
 * Before each start the conversation is looked for in other processes (sessions.js): one open in a terminal or Claude
 * Code's own panel is not started here, since two processes would write one transcript.
 *
 * A message sent while a turn runs goes to the program at once, as Claude Code's own panel sends it. The program
 * replays a message (--replay-user-messages) when it takes it. It takes one that comes while it waits for a tool or a
 * permission into the same turn, after that tool's result; one that comes while the model writes waits for the turn's
 * end, and the program then begins the next turn with it, and with every other message that waited, as one message to
 * the model. It keeps messages that waited across an interrupted turn and across the end of its input, and runs them
 * before it exits. Each message is sent with an id of its own (uuid), which the program's replay and its transcript
 * keep; a replay of several messages that waited carries the id of the last, and each message still shows as it was
 * sent. send() resolves when the turn that took the message ends. A turn begun here for a message ends with the
 * result that answers it: the result of what the program does of its own before it starts on the message
 * (ownResult()), such as the notice of a command the last session left running that it takes up as it goes on with
 * the transcript, leaves the turn running.
 *
 * Each message sent gives its userMessage (messageId its uuid) as it is written to the program, and not before: one
 * that begins a turn once, then; one written while a turn runs, or while the program has messages it has not taken
 * yet, `held`, and again, with the same messageId and no `held`, once the program takes it up: at its command_lifecycle
 * `started` or its replay, whichever comes first, together with every message written before it that still waited, in
 * the order written, and at the time the replay gives when the replay comes first (takeUp()); the program's word that
 * it completed or refused one it had not started takes it up too. A replay that gives another time than the one a
 * message was given without `held` gives it that time, the one the transcript keeps, in a userMessageTime (recorded()).
 * A message that begins a turn is the program's only
 * once it takes it up so, too, or a model request names it, or, from a program whose init does not name the lifecycle,
 * once it replies in the main thread: until then it is in the turn begun for it, given and not taken. A message that does not reach the model is withdrawn instead (userMessageWithdrawn, withdraw()): `takenBack`
 * when the program cancels it (takeBack(), or its own command_lifecycle `cancelled`), `discarded` when the program drops
 * it (after an interrupt), `unsent` when it was never written (the program could not start, or the conversation was let
 * go first) or the conversation was let go before the program took it. An interrupt or the program's exit gives nothing
 * for the messages that wait: the program runs them next, and a message the program had not taken when it exited is
 * written again to the next process, under its uuid, unless the conversation was let go (dispose()). A turn begun for a
 * message the program exited before taking does not end: the next process runs the message in it. That is done once,
 * so that a program that exits on each start does not start again and again: a turn whose message two processes in a
 * row exited without taking ends as the program's exit. A message sent while the program's output has ended and it has
 * not exited yet waits for its exit, for EXIT_WAIT_MS at most, and goes to the next process.
 *
 * leaveRunning() is the conversation host's hand-over (the engine's suspend()). A program in a runner
 * (src/agent-host/runners.js) that has answered initialize and has something going (a turn, messages it was sent, a
 * prompt or a dialog open, work in the background, a prompt it scheduled) is left as it runs, its input open: its
 * runner is kept with a checkpoint of the byte this conversation read its output to, the requests it had not answered
 * and what it holds of the turn and the messages, and let go of. The conversation the next host opens takes the program
 * on (takeOver(), the engine's adopt()): it reads the program's output again from its start, muted, up to that byte,
 * which gives it what this one had learnt of the background work, the subagents, the prompts scheduled and the turn so
 * far, asks again the permission prompts and questions not answered, takes on the rest from the checkpoint, and once
 * its host has it (goOn()) reads on: the turn's tool results and reply, a prompt that comes later, the end of what runs
 * in the background and the next message all go on in the same program. Any other program that runs a turn, or that has
 * messages it was sent and has not started on, finishes them without the conversation, which tells nothing more of it:
 * its input is closed, as dispose() closes it, and it is kept in its runner with the checkpoint { engine, sessionId,
 * finishing: true }; Claude Code runs the messages that waited before it exits. A program with nothing going is
 * stopped, so that the next message starts one as the next host's build starts it. Either way none of the messages the
 * program has is withdrawn, and the send() of each resolves with nothing, the turn that takes it ending where no one
 * here hears. unsent() lists the messages never written to the program, oldest first, as send() was given them:
 * [{ text, extra, running }], `running` on the one its turn was begun for; once the conversation was left so they stay
 * unwritten, their send() unresolved, for whoever sends them again.
 *
 * A program in a runner keeps such a checkpoint while it runs here, not only when the host hands over, so that a host
 * that stops without handing over (killed, or failed) leaves it for the next host too (saveLive()). Once the program
 * has answered initialize and while it is not starting, the conversation writes it, of format LIVE_RUNNING, as it
 * writes a message to the program, as a turn begins or ends, as the program asks for a permission or asks a question
 * and once the answer is written, as work in the background begins or ends, and after any event of its own (one the
 * program's output does not give, such as a turn it ends itself or the history given again), each before the next
 * line of the output is handled; after any other change within LIVE_SAVE_MS, so that not every word of a reply writes
 * one. It writes none while the conversation is read again (reload()), but LIVE_SAVE_MS after. With the byte read to,
 * each holds where the host's journal of the conversation stood (`mark`, ctx.journalMark(id), null from a host without
 * it), both taken while the protocol is steady (protocol.js): the events the host had heard then are those of the
 * output before that byte and of the engine's own. The hand-over's checkpoint holds the mark as well. A runner that
 * does not keep one is said in the log once, and the next change writes it again. A checkpoint so kept is behind what
 * the host heard after it: the program taken on from it (takeOver()) tells again what it said after that byte, which
 * the host, cutting its journal at the mark (the engine's adopt()), no longer has.
 *
 * The file open in the editor, or the lines selected in it, that a message takes by itself (a
 * file marked `opened`) goes as Claude Code's own panel sends it: a block saying where it is, only when it differs from
 * the one sent last, and not with a slash command (contentOf()). A file the words of a message name with @ goes with the
 * words alone, as in that panel, since the program reads it from the mention.
 *
 * abort() asks the program to stop the turn; one still running after STOP_WAIT_MS is ended here and the process
 * stopped. A permission prompt (can_use_tool) becomes a `permission` event and AskUserQuestion's prompt a `question`
 * event; respondPermission() and respondQuestion() answer them, an answered question's questionSettled carrying the
 * answer given, which a replay of the transcript gives again (history.js). The model, the effort and the permission
 * mode are changed in the running process and kept for the next start. A change of channel stops the process, and the next
 * message resumes the conversation on the new channel.
 *
 * Once started, and after the model or the effort changes, the program is asked which model and effort it applies
 * (get_settings): a turn names them in its turnStart when none was chosen here, and the effort option's Default says
 * the level. A turn that has to start the program therefore begins once the program has answered, or after
 * ANNOUNCE_WAIT_MS, whichever comes first. While no program runs, the effort option shows the level a program of the
 * conversation last applied to the model. runInBackground() moves a call running in the foreground to the background,
 * contextUsage() says what fills the context window, and stopBackground() stops what the conversation left running
 * (stop.js).
 *
 * Another process can go on with the conversation while this one is idle: a terminal that resumed it. Its turns are in
 * the transcript and not in what this conversation has shown, nor in the program it runs, which knows the conversation
 * only as far as it wrote it. catchUp() looks for them once no other process has the conversation open: the program,
 * if one runs, is stopped, so that the next message resumes the conversation from its transcript, and the turns are
 * given in the same form as the replay (history.js), so that a chat page shows them after the ones it had. A message
 * such a process sends while a turn runs here splits the transcript into two branches. The program goes on from the
 * branch whose process last recorded where it is, which a process does as it ends a turn or exits (history.js
 * lastLeafOf). So the program here goes on with its own branch until the other process writes after that turn. Then
 * catchUp() gives that process's turns, including the one its message began, once the replay goes on with them
 * (sentElsewhere).
 *
 * A program an earlier window left finishing a turn of the conversation (processes.js left(), dispose() below) goes on
 * writing the transcript while a window that opens the conversation has no output of it to read. While no program runs
 * here, history() then gives the replay with that turn running, and the conversation follows the program
 * (left-turn.js): its status is 'working', what the program writes to the transcript is given as it comes, and once the
 * program exits the rest is given with the turn's end and the status goes back to idle. abort() stops that program as
 * a session list's Stop the old process does (process-stop.js), and the turn ends as stopped. A message sent meanwhile
 * waits for the program to exit and then begins its turn in a program of this window; dispose() stops following, and
 * leaves the program to finish. A program another window or the conversation host let go of with a turn running is
 * followed the same way. A program an earlier conversation host left in its runner, its input still open, that no host
 * took on (processes.js inputHeld()) does not exit at the end of its turn, and nothing here can write to it: while
 * the conversation follows it, its status and the end of each of its turns are what that program's session record
 * says (left-turn.js `stays`), as steward-peek.js says from the same record; a message sent meanwhile is held at once
 * with a line that names that program (sendWait reason 'left'), whose Switch now stops it (switchNow()), and
 * wouldWait() names it, so that the conversation host takes nothing handed on from elsewhere for it.
 *
 * The model and effort the program first says it applies (get_settings) go to `onApplied(applied)`, so that the engine
 * can keep the ones the conversation was shown with. A message that is only `/model <name>` is the program's own model
 * command, which applies to this process; once its turn has ended the program is asked again, and the model it then
 * applies is the conversation's, told to `onModelCommand(name)`. A message that is only `/effort <words>` is its effort
 * command, after whose turn the effort option shows the one the program then applies (afterEffortCommand()). A turn run
 * here ends with the effort its last reply was sent with, as the transcript says it (turnEnd's `effort`), when it says
 * one, which may differ from the one the turn began with.
 *
 * ExitPlanMode's prompt is a `permission` whose request offers the choices of Claude Code's own plan card
 * (planRequest()), and the conversation waits for a 'plan' meanwhile; an accepting choice switches the program's mode
 * before the call is allowed. The mode option follows the mode the program says it runs in; before the program starts
 * it shows the mode the settings start it in, and a mode chosen here that the started program does not run in is sent
 * to it again. A slash command shows as it is written, as any message does, before what the program says of it.
 * sendNotice() sends a notice of the engine's own as a turn the user did not ask for.
 *
 * A new conversation asks the program for a title (generate_session_title) with the user's first typed message, and with
 * the next ones until it has one, TITLE_ASKS times at most, as Claude Code's own panel does; the program keeps it in the
 * transcript. A conversation renamed, or with a title in its transcript, asks no more. At the end of each turn the
 * transcript's title, a rename or one Claude Code gave the conversation, is the conversation's (a `title` event).
 *
 * Bypass permissions is always offered, and every program starts with --allow-dangerously-skip-permissions
 * (launch.js argsFor()), without which it refuses the switch and which does not start it in that mode. A switch to it
 * is taken with { confirmed: true } (setOption(), answerBypassSwitch()), which a chat tab passes once its window's
 * warning is confirmed or the conversation has been in the mode (chat/src/ui/chat-panel.js). setOption() takes one
 * without it, as another conversation asks through the conversation host's module api, once the conversation has been
 * in the mode, as the mode menu does; before that it refuses, saying what the user has to do (bypassUnconfirmed()).
 * The conversation keeps
 * the mode it has, Bypass permissions too, as Claude Code's panel keeps a session's: the mode it is made or opened
 * again with (the window's initial mode, the mode kept for it, a copy's), the settings files' defaultMode, which the
 * program starts in, and the mode the program says it runs in. Once it has been in the mode its mode option says so
 * (`bypassAgreed`), and its mode menu and Shift+Tab take it again without the warning, as Claude Code's panel asks
 * nothing once the mode is allowed. A running program that still refuses the switch leaves the mode as it was, the
 * conversation says so in the panel's words (BYPASS_REFUSED_LINE), and the mode option says that this program refused
 * it (`bypassRefused`), so that Shift+Tab goes on from it to the default mode, as the panel's does, until the program
 * starts again.
 *
 * A message the program keeps waiting while a turn runs is queued, as its command_lifecycle says (`queued`, from a
 * program whose init names lifecycle_idle_v1): a `queue` event lists the ids (uuid) of the messages queued, in the order
 * sent, whenever that changes, after the userMessage or userMessageWithdrawn that changes it, and queued() gives them
 * with their text. The whole history() ends with the messages given held and not taken up nor withdrawn since, each as
 * that held userMessage again, then the queue, so that a page that attaches while the turn runs has them (heldTail()).
 * takeBack(id) takes one back before the program starts on it (cancel_async_message), as Claude Code's
 * own Remove from queue and Edit do: it is withdrawn, and its send() resolves with null.
 * sendNow(id) has the program stop what it does and start on it (interrupt with send_now), where its init names
 * interrupt_send_now_v1. Each resolves to whether the program did it. restartCarrying(restart) restarts the program
 * without losing the messages it keeps queued: it takes each back first, as takeBack() does, and writes them to the
 * next program in the order sent; meanwhile they stay held and queued for the pages.
 *
 * Three switches of Claude Code's own model menu are options too, each 'on' or 'off', offered when the program says it
 * has them: Ultracode (`ultracode`, where get_settings says ultracodeAvailable; for this conversation only, as a flag
 * setting the next start applies again), Thinking (`thinking`, unless the model's entry says supportsThinkingOff
 * false: off starts the program with --thinking=disabled and sets the thinking budget to 0 while it runs, on starts it
 * and sets it again with the budget Claude Code's panel gives, launch.js THINKING_BUDGET) and `switchModelsOnFlag`,
 * Switch models when a message is flagged, Claude Code's user setting of that name, on unless it says false, written to
 * the user's settings.json.
 *
 * While a permission prompt or a question waits, waitingTool names its tool and waitingInput what the call is about: its
 * command, its file, its address or pattern, or the question asked ('' when its input names none).
 *
 * A turn names the model the program runs it on, and a replayed turn the model its replies name, either with the [1m]
 * mark of the model the conversation runs on when it is that model (history.js withMillionMark): the one the program
 * says it runs on in place of the one it was given, else the one chosen here, else the one the program says it applies,
 * else the one Claude Code's settings start it with. Each usage event of a model call names the model its reply came
 * from (its message.model), with that mark the same way and named as turnStart names one (claude/<model>), and says
 * `fast` when the program said its fast mode was on, or cooling down, as it made it (fast_mode_state). A
 * replayed turn's usage event without a context window gets the one `windowOf` gives for its model; when the newest
 * one still has none and
 * the engine learns that window later (windowsChanged()), a usage event outside any turn gives it.
 *
 * A switch of model may change the window the program counts the context in, as between a model and its [1m] version.
 * Once the program runs the new model (setModel(), or the turn of a `/model` message that changed it), its account in
 * brief (get_context_usage with detail 'summary', which asks the model nothing) gives that window and the point where
 * the program compacts at once, in a `context` event that counts nothing, { type: 'context', window, autoCompactAt,
 * model, modelId } (readWindow(); chat/src/ui/view-model.js), `modelId` naming the model as turnStart names one. A
 * switch made while no program runs is counted by the next turn.
 *
 * The organization's settings may refuse the model the program is started with or switched to; the program then runs
 * on another and says so (an informational message with model_restriction, or a set_model error restricted_by_org
 * naming the model it keeps). Until the model changes again or the program exits, the conversation's model is that one:
 * getModel(), its turns and the effort option name it, and the [1m] mark follows it. A program given a model named in
 * full that applies another (get_settings) has run into the same before its first turn says so. While no program
 * runs, the replay goes by the transcript's record of the refusal (history.js restrictionOf).
 *
 * What the program tells the user rather than the model (an informational message, mapper.js `notice`) goes to the log;
 * the line of one Claude Code's panel shows goes to the chat page too, once the conversation shows anything (the panel's
 * few shown anytime, at once). The program says it refused the model as it starts on the turn's message, before it
 * replays that message: the line follows the message, as the panel shows it after the message it sent.
 *
 * As a turn run here ends, the figures under its reply go to `figures` (keepFigure()): the uuid of the turn's last reply,
 * the context and window its usage reports, what the turn cost, and the conversation's cost so far, which is what the
 * transcript had when the program started and what each turn here cost since, as a page adds them up. The history is
 * replayed with the replies kept so (history.js `figures`), and the figures it works out for the newest reply, when none
 * were kept for it, are kept as they are shown (history.js onNewest).
 *
 * `lastReplyAt` is when the conversation last replied with words the page shows: a turn, or the part of one after a
 * message sent during it, that ends with a quiet reply, a dash or [[quiet]] after its last tool call (quiet-reply.js),
 * leaves it where it was before that turn, as the transcript's summary does (sessions.js summarize). `lastSaidAt` is
 * when it last replied at all, quiet replies too.
 *
 * The transcript and the processes that have the conversation open are looked for in its channel's Claude Code folder
 * (the extension's environment with the channel's on top), so a channel that sets CLAUDE_CONFIG_DIR has a folder of
 * its own. Once the conversation has a transcript, it cannot move to a channel with another folder. A conversation
 * that names no channel follows the first one until the program says it started the session (its init message), and
 * then keeps the channel it started on; one given or picked a channel keeps it from then on; a change to the list of
 * channels leaves either where it is (channel-pin.js). Each start tells `onChannel(name)` the channel it runs on.
 */
const childProcess = require('child_process');
const { startLink, adoptLink } = require('./link');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launchOf, pick } = require('../channels');
const { foreignNote } = require('../foreign-path');
const pin = require('./channel-pin');
const { argsFor, cleanEnv, EFFORTS, MODES, SESSION_ID, NOT_FOUND, notInstalledError, THINKING_BUDGET, extensionPrograms, givenExtension, PANEL_SESSION_VAR, wrapperMissing, missingStartPath } = require('./launch');
const { createProtocol } = require('./protocol');
/* One folder reached by two paths (through a link to it or to a folder above it) holds the same program. The file's own
   name is kept: one program can act by the name it is run under (a toolbox's shims are links to it), so another name
   is another program. A value that is not an absolute path, or whose folder is not there, is taken as it
   is. */
const realFile = (p) => {
  if (typeof p !== 'string' || !p || !path.isAbsolute(p)) return p;
  try { return path.join(fs.realpathSync(path.dirname(p)), path.basename(p)); } catch (_) { return p; }
};
/* How a channel starts the program: its program, arguments and variables, and whether through Claude Code's process
   wrapper; the program and each argument that is an absolute path passed through realFile(). */
const launchKey = (c) => JSON.stringify([realFile(String((c && c.program) || '').trim()), Array.isArray(c && c.args) ? c.args.map(realFile) : [],
  (c && c.env) || {}, !!(c && c.wrapper)]);
/* What differs between two launchKey()s, for the log: the program, the arguments, the names of the variables whose
   values differ (not the values, which can hold keys), the process wrapper. */
function launchChange(was, now) {
  let a = [], b = [];
  try { a = JSON.parse(was); b = JSON.parse(now); } catch (_) { return 'not known'; }
  const out = [];
  const prog = (x) => x || 'the program Agent Tower finds';
  if (a[0] !== b[0]) out.push(`program ${prog(a[0])} -> ${prog(b[0])}`);
  if (JSON.stringify(a[1]) !== JSON.stringify(b[1])) out.push(`arguments ${JSON.stringify(a[1])} -> ${JSON.stringify(b[1])}`);
  const ea = a[2] || {}, eb = b[2] || {};
  const vars = [...new Set([...Object.keys(ea), ...Object.keys(eb)])].filter((k) => ea[k] !== eb[k]).sort();
  if (vars.length) out.push(`variables ${vars.join(', ')}`);
  if (!!a[3] !== !!b[3]) out.push(b[3] ? "now through Claude Code's process wrapper" : "no longer through Claude Code's process wrapper");
  return out.join('; ') || 'not known';
}
const RELAUNCH = 'the program its channel starts changed';
const STALE = 'another process added to its transcript';
/* How long a process that is to go (launchChanged) is kept once the work it left running in the background has ended:
   its program may begin a turn of its own for that end, as Claude Code tells the model that a background command or a
   subagent ended, and that turn ends first. */
const RELAUNCH_SETTLE_MS = 5000;
/* How long a record in the transcript that the running program has not printed waits before it counts as another
   process's (catchUp() settleStale()): the program writes its transcript apart from its output, and a turn it begins by
   itself (the notice of a command that ended) can reach the transcript before its output says anything of that turn. */
const STALE_SETTLE_MS = 5000;
const { versionOf, startFailure } = require('./program');
const { userSetting } = require('./choices');
const { createMapper, permissionOf, grantOffer, grantOf, commandsOf, errorOf, userText, syntheticOrigin, selectionSaid, PROVIDER, PLAN_TOOL, planOf } = require('./mapper');
const notes = require('./program-notes');
const { withFileChange } = require('./edit-preview');
const { createJobs, sessionJobsOf, listedJobs } = require('./background');
const { stopWork } = require('./stop');
const sessions = require('./sessions');
const { withMillionMark, restrictionOf, baseModel, replyEffortOf, originOf, startsTurn } = require('./history');
const { switchedWords } = require('./program-dialogs');
const { imageAttachmentsOf, documentBlockOf, documentAttachmentOf, wireContentOf, mentions, withoutNamedFiles } = require('./attachments');
const { approvalOf } = require('./cloud');
const { SUBAGENT_REFUSED } = require('./call-end');
const { questionForm, earlierMessage } = require('./question-answer');
const { createReplyTail } = require('./quiet-reply');
const { createLeftTurn } = require('./left-turn');
const { programLayers, lookup, methodOfAccount } = require('./account');

const INIT_TIMEOUT_MS = 60000;
/* While the program says it is running its sign-in command, the clock for its answer to initialize stops, for this
   long at most, as Claude Code's extension allows (program-notes.js createStartClock()). */
const SIGN_IN_GRACE_MS = 600000;
/* The variable that has the program make prompt suggestions where it makes none by default. */
const SUGGESTION_VAR = 'CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION';
/* The variables with which the program uses a third-party provider, as Claude Code's extension lists them. */
const THIRD_PARTY_VARS = Object.freeze(['CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_FOUNDRY', 'CLAUDE_CODE_USE_ANTHROPIC_AWS',
  'CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD', 'CLAUDE_CODE_USE_MANTLE', 'CLAUDE_CODE_USE_VERTEX']);
const envOn = (v) => /^(1|true|yes|on)$/i.test(String(v === undefined || v === null ? '' : v).trim());
/*
 * Whether Claude Code's panel shows no prompt suggestions for this program: its program makes none with a third-party
 * provider (Amazon Bedrock, Google Vertex AI, Microsoft Foundry and the like) unless SUGGESTION_VAR is on where the
 * program reads it. `layers` are the variables the program reads (account.js programLayers()); `answer` is its answer
 * to initialize, null before it. The provider is the one the answer names (`account.apiProvider`, firstParty for
 * Anthropic's own API), else the one the variables choose (THIRD_PARTY_VARS).
 */
function suggestionsWithheld(layers, answer) {
  const value = (name) => { const v = lookup(Array.isArray(layers) ? layers : [], name); return v ? v.value : ''; };
  if (envOn(value(SUGGESTION_VAR))) return false;
  const a = answer && typeof answer === 'object' ? answer.account : null;
  const provider = a && typeof a.apiProvider === 'string' ? a.apiProvider : '';
  if (provider) return provider !== 'firstParty';
  return THIRD_PARTY_VARS.some((name) => envOn(value(name)));
}
/* How many times a new conversation asks the program for a title, and how long the program has to answer. */
const TITLE_ASKS = 3;
const TITLE_WAIT_MS = 60000;
/* How much of a waiting call's subject waitingInput gives. */
const SUBJECT_MAX = 200;
/* How long the program has to say which model and effort it applies (get_settings), which older ones do not answer. */
const SETTINGS_WAIT_MS = 5000;
/* The effort levels the user settings keep for new sessions (effortLevel); Max is not among them. */
const SAVED_EFFORTS = Object.freeze(['low', 'medium', 'high', 'xhigh']);
/* How long the program has to say the window it counts in after a switch of model (readWindow()). */
const WINDOW_WAIT_MS = 10000;
/* How long a turn that starts the program waits to name its model, the program's answer, before it begins without. A
   program can take two seconds and more to answer initialize and get_settings; the page shows the conversation busy
   meanwhile (setStatus), so the wait costs nothing but the turn's start. */
const ANNOUNCE_WAIT_MS = 10000;
const STOP_WAIT_MS = 10000;
/* The checkpoint of a program left running for the next conversation host as it runs (leaveRunning()), and how long
   that host waits for its output to come again up to where the host before read it (takeOver()). LIVE_RUNNING is the
   format of the checkpoint kept while the program runs here (saveLive()), which may be behind what the host has heard:
   a build that does not know it lets the program finish rather than take it on as handed over. LIVE_SAVE_MS: how soon
   after a change that calls for none at once that checkpoint is written. */
const LIVE_FORMAT = 1;
const LIVE_RUNNING = 2;
const LIVE_SAVE_MS = 500;
const TAKE_OVER_MS = 60000;
/* The events after which the checkpoint kept while the program runs is written before the next line of its output is
   handled, whether that output gave them or the engine: a turn's start and end, a message written, taken up or
   withdrawn, a prompt asked or settled, work in the background begun or over, the queue, and the history given again. */
const LIVE_NOW = new Set(['turnStart', 'turnEnd', 'userMessage', 'userMessageTaken', 'userMessageWithdrawn', 'permission', 'permissionSettled',
  'question', 'questionSettled', 'pending', 'background', 'queue', 'historyReplaced']);
const EXIT_WAIT_MS = 3000;
/* The session list's Stop... (stopAll()): what the log says stopped the program, the most background items it is asked
   to stop at once, and how long it waits for a program an earlier conversation host left to be gone once asked to stop
   it (process-stop.js waits up to 8 s for one). */
const STOPPED_FROM_LIST = 'the user stopped it from the session list';
const MAX_STOP_WORK = 50;
const LEFT_STOP_MS = 15000;
/* How long a let-go program has after its input closes before it is killed anyway (stopAsked()). A program let go of
   while a permission prompt or an MCP server's form waits has this long to give the call that waited its result; one
   let go of with work going and no turn to finish has this long to exit. Claude Code's own extension waits as long
   before it kills a program whose input it closed. */
const ASKED_STOP_MS = 2000;
/* After that kill, the longest conv.stopping() waits for such a program to exit. */
const ASKED_EXIT_MS = 1000;
/* While the conversation is open in another process, how often a waiting message checks again whether it still is,
   besides each time the processes that have conversations open change (catchUp()). */
const ELSEWHERE_LOOK_MS = 3000;
/* How long a message waits for another process to let the conversation go before the line over the message offers
   Open here anyway (openHereAnyway()). Claude Code's panel waits as long before it shows its notice. */
const HELD_NOTICE_MS = 2000;
/* How long Switch now (switchNow()) waits for the stale program to end the turn it stopped; after that the program
   is let go whatever it is doing. */
const SWITCH_WAIT_MS = 5000;
/* How long after the program says it has started work of its own (mapper.js opening) it counts as busy, until that
   turn shows (quietNow()). */
const OPENING_HOLD_MS = 10 * 60 * 1000;
/* How long the program of a conversation no window shows, with nothing to do, goes on before it is stopped (setShown). */
const IDLE_STOP_MS = 5 * 60 * 1000;
/* What the log says stopped a program as its conversation was let go, when dispose() is given no reason. */
const CLOSED = 'the conversation was closed';
/* Whether program message `msg` holds the result of one of the calls in `ids`, a Set of tool use ids. With `ids` null,
   any call's result counts. */
const answersCall = (msg, ids) => !!msg && msg.type === 'user' && !!msg.message && Array.isArray(msg.message.content)
  && msg.message.content.some((b) => !!b && b.type === 'tool_result' && (ids === null || ids.has(String(b.tool_use_id || ''))));
/* How often the records of a `claude --bg` session the conversation started are read while it has not ended. */
const JOB_CHECK_MS = 5000;
const STDERR_KEPT = 8192;
/* How many of the ids of the messages it wrote a conversation keeps, to know them in its transcript. */
const WROTE_KEPT = 1000;
/* How many ids of the messages its programs printed a conversation keeps (the newest), so that it recognizes them in
   its transcript, as it does the ones it wrote (WROTE_KEPT). */
const HEARD_KEPT = 4000;
/* What Claude Code's own card answers a call the user declines without saying what to do instead: the program's own
   sentence for such a call, which is also what the model reads in its place. */
const DENIED = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.';
/* What Claude Code's own card adds to a denial the user gave on it, with which the program records the call as refused
   (call_ended, toolCallEnded in the transcript); Esc there adds BY_ESCAPE as well. */
const USER_REJECT = Object.freeze({ decisionClassification: 'user_reject' });
const BY_ESCAPE = Object.freeze({ byEscape: true });
/* What Claude Code's own prompt tells the model when the user declines a call and says what to do instead; the user's
   words follow it after a space of their own, as the panel joins them, so that two spaces stand after its colon. */
const DECLINED_BECAUSE = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). The user provided the following reason for the rejection: ';
/* What Claude Code's own plan card tells the model when the user keeps it planning without saying why. */
const PLAN_KEEP = 'User chose to stay in plan mode and continue planning';
/* How a page's denial that carries only comments on the plan begins; Claude Code's card sends those after PLAN_KEEP. */
const PLAN_COMMENTS = /^Comments on the plan:/;
/* The answers of an ExitPlanMode request (planRequest()), and the permission mode each accepting one runs on in. */
const PLAN_MODES = Object.freeze({ acceptAuto: 'auto', acceptEdits: 'acceptEdits', acceptManual: 'default' });
/* How Claude Code's /model says a model it set was not kept for new sessions, and how it says one was. */
const SESSION_ONLY = / for this session only$/;
const SAVED = ' and saved as your default for new sessions';
/* The program's answer to background_tasks in a session that runs nothing in the background. */
const NO_BACKGROUND = 'Background tasks are disabled in this session.';
/* How long the program has to say what a command running in the foreground printed (commandOutput), and how many
   such commands are remembered at most. */
const COMMAND_OUTPUT_MS = 5000;
const FOREGROUND_KEPT = 50;
/* The effort levels as Claude Code's own panel names them; with none set, it says Auto. */
const EFFORT_NAMES = Object.freeze({ low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' });
const EFFORT_UNSET = 'Auto';
/* The words of Claude Code's own model menu for its three switches. */
const SWITCHES = Object.freeze({
  ultracode: { name: 'Ultracode', description: 'Run dynamic workflows on every task (this session only)' },
  thinking: { name: 'Thinking', description: 'Toggle extended thinking mode' },
  switchModelsOnFlag: { name: 'Switch models when a message is flagged', description: 'When safeguards flag a message, automatically switch to a different model to keep chatting. When off, your session will pause instead.' },
});
const ON_OFF = Object.freeze([{ value: 'on', name: 'On' }, { value: 'off', name: 'Off' }]);
/* How many characters of one line of the program's error output go to the log. */
const LOGGED_LINE = 2000;
const MODE_NAMES = Object.freeze({
  default: 'Ask before edits', acceptEdits: 'Edit automatically', plan: 'Plan mode', auto: 'Auto mode', dontAsk: 'Don’t ask', bypassPermissions: 'Bypass permissions',
});
/* The line Claude Code's panel adds to the conversation when the running program refuses to switch to Bypass permissions. */
const BYPASS_REFUSED_LINE = 'Couldn’t switch to bypass permissions · if you just allowed it, start a new session';
/* Why a switch to Bypass permissions that no window confirmed is refused, for conversation `who` (its title, else its
   id), which has not been in the mode: what another conversation that asked for it is told, within the 200 characters
   the module api passes on (src/agent-host/module-api.js setOption). */
const bypassUnconfirmed = (who) => `"${String(who).slice(0, 50)}" has not been in Bypass permissions: ask the user to pick it once in that conversation's mode menu and confirm the warning, then switch it.`;

/*
 * Why `command`, a path, cannot be started: 'does not exist', 'is a folder' or 'is not executable'; '' when it can be,
 * and for a bare name, which the system looks for on PATH. Windows does not say whether a file is executable.
 */
function unusable(command, { platform = process.platform } = {}) {
  const c = String(command || '');
  if (!c || !/[\\/]/.test(c)) return '';
  let st;
  try { st = fs.statSync(c); } catch (_) { return 'does not exist'; }
  if (st.isDirectory()) return 'is a folder';
  if (platform === 'win32') return '';
  try { fs.accessSync(c, fs.constants.X_OK); } catch (_) { return 'is not executable'; }
  return '';
}

const modelName = (m) => {
  const id = String(typeof m === 'string' ? m : (m && (m.invokeId || m.id)) || '');
  return id.startsWith(`${PROVIDER}/`) ? id.slice(PROVIDER.length + 1) : id;
};
/* A model named as turnStart's modelId names one, `claude/<model>`: the page takes a usage event's model in its place. */
const asModelId = (m) => (m.startsWith(`${PROVIDER}/`) ? m : `${PROVIDER}/${m}`);

/* What Claude Code's own panel tells the model of the editor, after what it says the user opened or selected. */
const IDE_TAIL = 'This may or may not be related to the current task.';

/*
 * The block Claude Code's own panel sends for the editor's file `f` that goes with a message by itself (`opened`): the
 * file open in the editor, or with `text` the lines selected in it.
 */
function ideBlockOf(f) {
  if (typeof f.text === 'string') {
    const lines = f.startLine ? `the lines ${f.startLine} to ${f.endLine || f.startLine} ` : '';
    return { type: 'text', text: `<ide_selection>The user selected ${lines}from ${f.path}:\n${f.text}\n\n${IDE_TAIL}</ide_selection>` };
  }
  return { type: 'text', text: `<ide_opened_file>The user opened the file ${f.path} in the IDE. ${IDE_TAIL}</ide_opened_file>` };
}

/* The whitespace and the CJK punctuation before which Claude Code's panel takes an @ to begin a mention. */
const MENTION_GAP = /[\s。、？！]@/;
/*
 * The @ mention of file `p` as Claude Code's panel writes one: @<path> when the program reads the path to its end
 * unquoted, else @"<path>", such as for a path with a space or a colon; null for a path a mention cannot name, one the
 * program would read as another mention (with a quote, a #, an @ after a space, leading or trailing spaces, or ~).
 */
function mentionOf(p) {
  const s = String(p || '');
  if (!s || s.includes('"') || MENTION_GAP.test(s) || /@terminal:|@browser(?=[:\s]|$)/.test(s) || s.includes('#') || /^\s|\s$/.test(s)
    || s === '~' || s.startsWith('~/') || s.endsWith(' (agent)')) return null;
  const bare = !/[\s:]/.test(s) && !s.startsWith('agent-') && s !== 'browser' && /[A-Za-z0-9_]$/.test(s.replace(/\/+$/, ''))
    && (!/\/$/.test(s) || !/^[\\/]/.test(s));
  return bare ? `@${s}` : `@"${s}"`;
}

/* The lines of file `f` that a message sends, as a mention names them after #L: 3-5, or 3 for one line; '' for a whole
   file, and for a selection without lines. */
function linesOf(f) {
  const from = typeof f.text === 'string' ? Math.floor(Number(f.startLine) || 0) : 0;
  if (!from) return '';
  const to = Math.max(from, Math.floor(Number(f.endLine) || from));
  return `${from}${to > from ? `-${to}` : ''}`;
}

/*
 * Whether the words `text` name file `f` (for lines of a file, those lines) by a mention the program reads as it: its
 * path, or its path from `cwd`, the folder the program runs in, as mentionOf() writes it, with #L<lines> after it for
 * lines, as Claude Code's panel writes them. The mention starts the words or follows whitespace, and ends them or comes
 * before whitespace or a . , ; : ! ? or ).
 */
function readFromText(text, f, cwd) {
  const t = String(text || '');
  const lines = linesOf(f);
  if (typeof f.text === 'string' && !lines) return false;
  const rel = cwd ? path.relative(cwd, f.path) : '';
  const names = new Set([f.path]);
  if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) { names.add(rel); names.add(rel.split(path.sep).join('/')); }
  for (const n of names) {
    for (const p of lines ? [n] : [n, `${n}/`]) {
      const m = mentionOf(p);
      const token = !m ? '' : !lines ? m : m.startsWith('@"') ? `@"${p}#L${lines}"` : `${m}#L${lines}`;
      for (let i = token ? t.indexOf(token) : -1; i >= 0; i = t.indexOf(token, i + 1)) {
        const after = t.charAt(i + token.length);
        if ((i === 0 || /\s/.test(t.charAt(i - 1))) && (after === '' || /[\s.,;:!?)]/.test(after))) return true;
      }
    }
  }
  return false;
}

/*
 * The content blocks of a message: its text, its images, its documents (extra.documents, a PDF or a text file each,
 * as a document block of Claude Code's panel: attachments.js documentBlockOf(); a paste's goes to the program as text
 * when the message is written, attachments.js wireContentOf()), and for each file the text does not name for the
 * program to read (readFromText()) a line the program reads it from: its mention (mentionOf()), or its path alone when
 * no mention can name it; lines of a file go as their text. As in Claude Code's own panel, a file the text names goes
 * with the words alone. A file marked `opened` is the editor's, which went with the message without the user adding it
 * (the file open in the editor, or with `text` the lines selected there): as in Claude Code's own panel it is a block
 * of its own before the text, which says only where it is, and the program does not read it. The blocks go in the
 * panel's order: the editor's, then the images, then the documents in the order given, then the text.
 *
 * `attachments` are what a page draws for the message: an image with its media type and data (attachments.js), a
 * document with its name, media type and size and none of the file, but a paste with its whole text, and a file, or
 * lines of one with the lines they are, unless the text mentions it, which then shows in the words. `shown` is the
 * message's words as typed, without the lines and blocks added after them for its files (withoutNamedFiles()); a page
 * shows those files and selections only as cards, as Claude Code's panel and a replay do.
 */
function contentOf(text, extra, { cwd = '' } = {}) {
  const ex = Array.isArray(extra) ? { images: extra } : extra || {};
  const all = Array.isArray(ex.files) ? ex.files.filter((f) => f && typeof f.path === 'string' && f.path) : [];
  const opened = all.filter((f) => f.opened === true);
  const files = all.filter((f) => f.opened !== true);
  const images = (Array.isArray(ex.images) ? ex.images : []).filter((i) => i && typeof i.data === 'string' && typeof i.mediaType === 'string');
  const parts = [String(text || '')];
  /* What went to the program for each selection the user added, for its card's Show the text that was sent. */
  const said = new Map();
  for (const f of files) {
    if (readFromText(text, f, cwd)) continue;
    if (typeof f.text === 'string') {
      const lines = f.startLine ? `:${f.startLine}${f.endLine && f.endLine !== f.startLine ? `-${f.endLine}` : ''}` : '';
      const part = `${f.path}${lines}:\n\`\`\`\n${f.text}\n\`\`\``;
      said.set(f, part);
      parts.push(`\n\n${part}`);
    } else parts.push(`\n\n${mentionOf(f.path) || f.path}`);
  }
  const imageBlocks = images.map((img) => ({ type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.data } }));
  const documents = (Array.isArray(ex.documents) ? ex.documents : []).map((d) => ({ d, block: documentBlockOf(d) })).filter((x) => x.block);
  const before = [...opened.map(ideBlockOf), ...imageBlocks, ...documents.map((x) => x.block)];
  /* The words go last; as Claude Code's panel sends a message, a message of only images or documents has no empty text
     block after them. */
  const words = parts.join('');
  const blocks = words.trim() !== '' || !before.length || before.some((b) => b.type === 'text') ? [...before, { type: 'text', text: words }] : before;
  const nameOf = (f) => f.name || f.path.split(/[\\/]/).pop();
  const attachments = [
    ...opened.map((f) => (typeof f.text === 'string'
      ? { kind: 'selection', name: nameOf(f), path: f.path, ...(f.startLine ? { startLine: f.startLine, endLine: f.endLine || f.startLine } : {}), opened: true, text: selectionSaid(ideBlockOf(f).text) }
      : { kind: 'file', name: nameOf(f), path: f.path, opened: true })),
    ...imageAttachmentsOf(imageBlocks, images.map((i) => i.name)),
    ...documents.map((x) => documentAttachmentOf(x.d, x.block)),
    ...files.filter((f) => !mentions(text, f.path, linesOf(f))).map((f) => (typeof f.text === 'string'
      ? { kind: 'selection', name: nameOf(f), path: f.path, ...(f.startLine ? { startLine: f.startLine, endLine: f.endLine || f.startLine } : {}), ...(said.has(f) ? { text: said.get(f) } : {}) }
      : { kind: 'file', name: nameOf(f), path: f.path })),
  ];
  return { blocks, attachments, shown: withoutNamedFiles(userText(blocks)) };
}

/*
 * What a call that waits for the user is about (waitingInput): a command's command, else the path a read outside the
 * project asks for, its command, file, address, pattern or task, the first question asked; '' when its input names none. One line, at most
 * SUBJECT_MAX characters.
 */
function callSubject(req) {
  const input = req && req.input && typeof req.input === 'object' ? req.input : {};
  const first = Array.isArray(input.questions) && input.questions[0] ? input.questions[0].question : '';
  /* A command's request names the command, even when it also asks for lasting access to a folder (blocked_path). */
  const shell = req && (req.tool_name === 'Bash' || req.tool_name === 'PowerShell') ? input.command : '';
  const found = [shell, req && req.blocked_path, input.command, input.file_path, input.notebook_path, input.url, input.pattern, input.path, input.description, first]
    .find((v) => typeof v === 'string' && v.trim());
  const line = found ? found.trim().split('\n')[0] : '';
  return line.length > SUBJECT_MAX ? `${line.slice(0, SUBJECT_MAX)}…` : line;
}

/*
 * The PermissionRequest of an ExitPlanMode call: the plan (`plan`, and `path` the file the program keeps it in), and as
 * `choices` the answers Claude Code's own plan card gives: accept and go on in auto mode where the program offers it
 * (auto_mode_offered), else with edits accepted; accept and approve each edit; or stay in plan mode. The plan itself
 * shows as its own card, from the call (mapper.js planOf()).
 */
function planRequest(req) {
  const input = req && req.input && typeof req.input === 'object' ? req.input : {};
  const plan = typeof input.plan === 'string' ? input.plan : '';
  const first = req && req.auto_mode_offered === true
    ? { id: 'acceptAuto', label: 'Yes, and use auto mode', description: 'Claude starts on the plan in auto mode' }
    : { id: 'acceptEdits', label: 'Yes, and auto-accept edits', description: 'Claude starts on the plan and makes its edits without asking' };
  const out = {
    kind: 'other', tool: PLAN_TOOL, summary: plan.trim() ? 'Accept this plan?' : 'Exit plan mode?', plan,
    choices: [first,
      { id: 'acceptManual', label: 'Yes, and manually approve edits', description: 'Claude starts on the plan and asks before each edit' },
      { id: 'deny', label: 'No, keep planning', description: 'Claude stays in plan mode; words given with it go to Claude as feedback' }],
  };
  if (typeof input.planFilePath === 'string' && input.planFilePath) out.path = input.planFilePath;
  return out;
}

/*
 * The permission mode Claude Code's settings start a conversation in folder `cwd` with (permissions.defaultMode): the
 * project's local settings, then its shared ones, then the user's in Claude Code folder `home`, as the program reads
 * them; '' when none names a mode. Managed settings are not read.
 */
function settingsMode(cwd, home) {
  const files = [cwd && path.join(cwd, '.claude', 'settings.local.json'), cwd && path.join(cwd, '.claude', 'settings.json'), home && path.join(home, 'settings.json')];
  for (const file of files.filter(Boolean)) {
    let d;
    try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { continue; }
    const m = d && typeof d === 'object' && d.permissions && typeof d.permissions === 'object' ? d.permissions.defaultMode : undefined;
    if (MODES.includes(m)) return m;
  }
  return '';
}

/* Where Claude Code keeps the managed settings on `platform`. */
const managedFolder = (platform = process.platform) => (platform === 'darwin' ? '/Library/Application Support/ClaudeCode' : platform === 'win32' ? 'C:\\Program Files\\ClaudeCode' : '/etc/claude-code');

/*
 * Whether a settings file turns Bypass permissions off for a conversation in folder `cwd`
 * (permissions.disableBypassPermissionsMode 'disable'): the managed settings (managed-settings.json and the files of
 * managed-settings.d), the project's local and shared settings, the user's in Claude Code folder `home`. A file that
 * cannot be read sets nothing.
 */
function bypassDisabled(cwd, home, { managed = managedFolder() } = {}) {
  let dropIns = [];
  try { dropIns = fs.readdirSync(path.join(managed, 'managed-settings.d')).filter((n) => n.endsWith('.json')).map((n) => path.join(managed, 'managed-settings.d', n)); } catch (_) { dropIns = []; }
  const files = [...dropIns, path.join(managed, 'managed-settings.json'), cwd && path.join(cwd, '.claude', 'settings.local.json'), cwd && path.join(cwd, '.claude', 'settings.json'), home && path.join(home, 'settings.json')];
  return files.filter(Boolean).some((file) => {
    let d;
    try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return false; }
    return !!d && typeof d === 'object' && !!d.permissions && typeof d.permissions === 'object' && d.permissions.disableBypassPermissionsMode === 'disable';
  });
}

/* The model Claude Code starts a conversation in folder `cwd` with when none is passed: ANTHROPIC_MODEL in `env`, else
   the `model` of the settings settingsMode() reads, in its order; '' when none names one. */
function settingsModel(cwd, home, env = {}) {
  if (typeof env.ANTHROPIC_MODEL === 'string' && env.ANTHROPIC_MODEL.trim()) return env.ANTHROPIC_MODEL.trim();
  const files = [cwd && path.join(cwd, '.claude', 'settings.local.json'), cwd && path.join(cwd, '.claude', 'settings.json'), home && path.join(home, 'settings.json')];
  for (const file of files.filter(Boolean)) {
    let d;
    try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { continue; }
    if (d && typeof d === 'object' && typeof d.model === 'string' && d.model.trim()) return d.model.trim();
  }
  return '';
}

/* The work plan plugin's count of its notes in a transcript (chat/src/claude-workplan/injections.js planCategory), read
   when the context is asked for. A copy of the engine that does not carry that file adds no category for it. */
const planCounter = () => require('../../../chat/src/claude-workplan/injections').planCategory;

const CONTEXT_KINDS = new Set(['used', 'free', 'buffer', 'deferred']);
/* The kind of a category from a program that names no kinds, by its name, as Claude Code's own box tells them. */
const NAMED_KINDS = Object.freeze({ 'Free space': 'free', 'Autocompact buffer': 'buffer', 'Compact buffer': 'buffer' });

/*
 * The program's get_context_usage answer as contextUsage() gives it; null when it is not one. When the program will
 * lower the window to compact sooner (autoWindowAhead), that window is the one the share is of, and the free space is
 * less by the difference, as Claude Code's own box counts them.
 *
 * `modelWindow`, only where the window counted in is not the model's own: the model's window while the program is yet
 * to lower it, and 0 once it has, when its window (autoWindow) is the raw one of the answer, as Claude Code's panel
 * tells a lowered compaction point; the model's window then comes with the turn's usage.
 */
function contextOf(u) {
  if (!u || typeof u !== 'object' || !Array.isArray(u.categories)) return null;
  const n = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
  const raw = n(u.rawMaxTokens) || n(u.maxTokens);
  const ahead = n(u.autoWindowAhead);
  const max = ahead || raw;
  const lowered = n(u.autoWindow) > 0 && n(u.autoWindow) === (n(u.loadRaise && u.loadRaise.fromWindow) || raw);
  const modelWindow = lowered ? 0 : max !== raw ? raw : null;
  const total = n(u.totalTokens);
  const categories = u.categories.filter((c) => c && typeof c.name === 'string' && c.name).map((c) => {
    const kind = CONTEXT_KINDS.has(c.kind) ? c.kind : c.isDeferred === true ? 'deferred' : NAMED_KINDS[c.name] || 'used';
    const tokens = kind === 'free' ? Math.max(0, n(c.tokens) - (raw - max)) : n(c.tokens);
    return { id: typeof c.id === 'string' && c.id ? c.id : c.name.toLowerCase().replace(/[^a-z0-9]+/g, '_'), name: c.name, tokens, kind };
  });
  return {
    model: typeof u.model === 'string' ? u.model : '',
    totalTokens: total,
    maxTokens: max,
    ...(modelWindow === null ? {} : { modelWindow }),
    percentage: ahead && max ? Math.round((total / max) * 100) : n(u.percentage),
    autoCompactAt: u.isAutoCompactEnabled === false ? 0 : n(u.autoCompactThreshold),
    categories,
    memoryFiles: (Array.isArray(u.memoryFiles) ? u.memoryFiles : []).filter((f) => f && typeof f.path === 'string' && f.path)
      .map((f) => ({ path: f.path, type: String(f.type || ''), tokens: n(f.tokens) })),
    agents: (Array.isArray(u.agents) ? u.agents : []).filter((a) => a && (a.agentType || a.name))
      .map((a) => ({ name: String(a.agentType || a.name), tokens: n(a.tokens) })),
  };
}

/*
 * `folder` as the information box writes it, as in ~/.claude/projects/<name>: under the home
 * folder, "~" followed by the rest of the path in the separators it has; elsewhere, as when CLAUDE_CONFIG_DIR names a
 * folder outside home, the path as it is. Home is the folder the Claude Code folder is found under when
 * CLAUDE_CONFIG_DIR is not set (sessions.js claudeDir), matched by its real path too, since CLAUDE_CONFIG_DIR may name
 * either; on Windows letters match in either case and either slash separates. A home that is the root of a drive or of
 * the file system shortens nothing.
 */
function homeShown(folder, { home = os.homedir(), platform = process.platform, realpath = fs.realpathSync } = {}) {
  const f = String(folder || '');
  const win = platform === 'win32';
  const norm = (s) => (win ? s.replace(/\//g, '\\').toLowerCase() : s);
  const isSep = (c) => c === '/' || (win && c === '\\');
  const homes = [String(home || '')];
  try { homes.push(String(realpath(homes[0]))); } catch (_) { /* as given */ }
  for (const given of homes) {
    const h = given.replace(win ? /[\\/]+$/ : /\/+$/, '');
    if (!h || (win && /^[A-Za-z]:$/.test(h))) continue;
    const rest = f.slice(h.length);
    if (norm(f.slice(0, h.length)) === norm(h) && (rest === '' || isSep(rest[0]))) return `~${rest}`;
  }
  return f;
}

/*
 * opts:
 *   ctx              the engine's context (channels(), env, log)
 *   cwd              the folder the conversation works in
 *   sessionId        an existing conversation's id; without one a new conversation is started
 *   unsent           with sessionId: the conversation has no transcript yet, so it starts as a new one under that id
 *   rewound()        optional: { at, before } of the last rewind, while no message has been sent after it; the
 *                    engine keeps it across windows. keepRewound(r) stores a rewind, or with null clears it
 *   model, effort, channel, permissionMode   to start with
 *   onChannel(name)  optional: called with the channel each start runs on, and with one picked (setOption), which
 *                    the conversation keeps from then on
 *   program()        Promise of the program to start when the channel names none
 *   elsewhere(id)    the process that has the conversation open, or null (sessions.openElsewhere)
 *   ownPids()        the processes the engine started, which do not count as elsewhere
 *   trust()          optional: the start settings that follow from the folder's trust, read again at each start
 *                    (trust.js startOf()):
 *                    { sources, env, workspaceTrust? }, the setting sources it reads (launch.js argsFor()), the variables
 *                    added to its environment, and the initialize field for a folder trusted for its session only
 *   processes        optional: processes.js createProcesses(), which records each process started. Before a start,
 *                    the conversation waits while a process an earlier window left is still finishing one of its
 *                    turns, and history() follows such a process (left-turn.js)
 *   leftPollMs       for checks: how often a process an earlier window left is polled, else left-turn.js POLL_MS
 *   onChange()       called when the status changes
 *   onModels(models, locked, account)   gets the models from the program's answer to initialize, the ones it lists
 *                    as unavailable to the account, and the account it answers for; true when that changes the list the
 *                    engine gives (listModels()), which the conversation then reports with a modelsChanged event
 *   onApplied(a)     optional: called with { model, effort } the first time the program says what it applies
 *   onModelCommand(name, typed)   optional: after a `/model` message the user sent, called with the model the
 *                    conversation is on and the name the user typed for it ('' when the program did not say)
 *   onPickUndone()   optional: called when the program undoes the last model pick (its model-pick-undone notice)
 *   onMode(mode)     optional: called with a permission mode the program switched to by itself (a plan accepted,
 *                    plan mode entered)
 *   onWorkStopped(id, work, pid)   optional: after handOver(), gets the background work that ended when process
 *                    `pid` exited (mapper.js stoppedWork(): [{ id, type, description, command }], maybe none)
 *   onMessage(msg), onProtocol(proto), initialize()   optional: hear each message of the program's, get its control
 *                    channel at each start, and give fields of the initialize request (extras.js)
 *   planCategory(file)   optional: Promise of how much of the context the work plan plugin's notes take in transcript
 *                    `file`, a category contextUsage() adds; without this option, planCounter() gives it when that
 *                    file is there
 *   figures          optional: { of(), keep(f) } of reply-figures.js for the conversation: of() gives the replies kept,
 *                    a Map by uuid, and keep(f) stores one, { id, contextUsed, contextWindow, costUsd, turnCostUsd }
 *   windowOf(model)  optional: the context window of `model` the engine knows, 0 when it knows none; it fills the
 *                    replayed usage events that have none
 *   onJobProcess(p)  optional: gets the process of each `claude --bg` session the conversation follows (background.js
 *                    createJobs onProcess)
 *   peerOf(pid, procStart)   optional: the session id of a `claude --bg` session by its process, once the process's own
 *                    record is gone, for the messages it sent (mapper.js peerSession())
 *   spawn            optional: starts the program as child_process.spawn does; else ctx.spawn, which the conversation
 *                    host gives so that one of its runner processes holds the program's input and output, else
 *                    child_process.spawn
 *   onProcess()      optional: called when the program starts or exits, which changes whether running() is true
 *   now              for checks
 *   exitWaitMs       for checks: how long a process has to exit after stop() before it is killed, else EXIT_WAIT_MS
 *   askedStopMs      for checks: how long a let-go process has before it is killed (stopAsked()): to answer the call
 *                    a permission prompt waited for, or to exit when it has work going; else ASKED_STOP_MS
 *   idleStopMs       for checks: how long a program with nothing to do runs while no window shows its conversation,
 *                    before it is stopped (setShown), else IDLE_STOP_MS
 *   relaunchSettleMs for checks: how long a process that launchChanged() marked to go is kept once its background
 *                    work has ended, else RELAUNCH_SETTLE_MS
 *   switchWaitMs     for checks: how long switchNow() gives a stale program to end its turn, else SWITCH_WAIT_MS
 *   elsewhereLookMs  for checks: how often a message held for another process checks again whether that process
 *                    still has the conversation open, else ELSEWHERE_LOOK_MS
 *   heldNoticeMs     for checks: how long such a message waits before its line offers Open here anyway, else
 *                    HELD_NOTICE_MS
 */
function createConversation(opts) {
  const { ctx = {}, cwd, now = Date.now, program = async () => '', onChange = () => {} } = opts;
  const spawn = opts.spawn || (typeof ctx.spawn === 'function' ? ctx.spawn : childProcess.spawn);
  const exitWait = opts.exitWaitMs > 0 ? opts.exitWaitMs : EXIT_WAIT_MS;
  const askedWait = opts.askedStopMs > 0 ? opts.askedStopMs : ASKED_STOP_MS;
  const idleStopMs = opts.idleStopMs > 0 ? opts.idleStopMs : IDLE_STOP_MS;
  const relaunchSettleMs = opts.relaunchSettleMs > 0 ? opts.relaunchSettleMs : RELAUNCH_SETTLE_MS;
  const switchWait = opts.switchWaitMs > 0 ? opts.switchWaitMs : SWITCH_WAIT_MS;
  const elsewhereLook = opts.elsewhereLookMs > 0 ? opts.elsewhereLookMs : ELSEWHERE_LOOK_MS;
  const heldNotice = opts.heldNoticeMs > 0 ? opts.heldNoticeMs : HELD_NOTICE_MS;
  const toldProcess = () => { try { if (typeof opts.onProcess === 'function') opts.onProcess(); } catch (_) { /* the engine's own */ } };
  const env = ctx.env || process.env;
  const channelsOf = () => (typeof ctx.channels === 'function' ? ctx.channels() : [{ name: 'Claude Code', program: '', args: [], env: {} }]);
  const envOf = (name) => ({ ...env, ...(pick(channelsOf(), name).env || {}) });
  const homeOfChannel = (c) => sessions.homeOf({ ...env, ...((c && c.env) || {}) });
  /* The channel it runs on now (channel-pin.js current): the one it keeps, the first while it keeps none. */
  const mine = () => pin.current(channelsOf(), channel, { home: lastHome, homeOf: homeOfChannel });
  const here = () => ({ ...env, ...(mine().env || {}) });
  const elsewhere = opts.elsewhere || ((sid) => sessions.openElsewhere(sid, { env: here(), ownPids: opts.ownPids ? opts.ownPids() : [] }));
  const existing = SESSION_ID.test(String(opts.sessionId || ''));
  const id = existing ? opts.sessionId : crypto.randomUUID();
  /* Runs fn() with the channels and settings of the window the conversation is in, as the conversation host has them
     (ctx.inConversation); as it is where there is no such function, as in a window and with an older host. */
  const inOwnWindow = (fn) => (typeof ctx.inConversation === 'function' ? ctx.inConversation(id, fn) : fn());
  /* Whether the conversation host says it knows no window for the conversation (ctx.windowOfConversation gives ''), as
     for a process taken over from an earlier host that no window has opened yet: what inOwnWindow() reads then is the
     machine's, which says nothing of how its process was started. False where there is no such function. */
  const windowUnknown = () => {
    try { return typeof ctx.windowOfConversation === 'function' && ctx.windowOfConversation(id) === ''; } catch (_) { return false; }
  };
  /* A rewind to before a message (rewindTo()): the next start goes on from `at`, and until a message follows, the history
     ends before `before`. */
  let rewound = null;
  try { const r = typeof opts.rewound === 'function' ? opts.rewound() : null; if (r && SESSION_ID.test(String(r.at || '')) && SESSION_ID.test(String(r.before || ''))) rewound = { at: r.at, before: r.before }; } catch (_) { rewound = null; }
  const keepRewound = (r) => { rewound = r; try { if (typeof opts.keepRewound === 'function') opts.keepRewound(r); } catch (_) { /* kept here only */ } };
  /* Set when a start goes on from a rewind: the rewind is forgotten once a turn has begun on it. */
  let goesOnFromRewind = false;
  let pendingTitle = '';
  let model = modelName(opts.model || '');
  let effort = EFFORTS.includes(opts.effort) ? opts.effort : '';
  let mode = MODES.includes(opts.permissionMode) ? opts.permissionMode : '';
  /* Whether the conversation has been in Bypass permissions since it was opened: switched to it with its warning
     confirmed, or in it as the mode it was made or opened again with or the program says it runs in. Its mode menu
     and Shift+Tab then take the mode without the warning (bypassAgreed in options()), and plan mode counts as running
     unasked (runsUnasked()). */
  let bypassAgreed = mode === 'bypassPermissions';
  /* The permission mode the program's init message gives, for runsUnasked() while none was asked for here. */
  let initMode = '';
  /* Whether the mode the program starts in is still the engine's to decide (holdMode()), until a mode is picked. */
  let modeHeld = false;
  /* The latest mode picked ({ value, n }) while the program has yet to answer its set_permission_mode, else null. The
     options name it meanwhile, as Claude Code's panel shows a mode from the moment it is picked, so that the answer to
     an earlier pick (Shift+Tab pressed again before the program answered) does not bring the earlier mode back.
     `modePicks` numbers the picks and `modeAnswered` is the number of the latest one whose answer set `mode`. */
  let modeAsked = null;
  let modePicks = 0;
  let modeAnswered = 0;
  /* The model and effort the running program applies as its settings stand (get_settings), '' when it has not said:
     what a turn runs with when none was chosen here. */
  let applied = { model: '', effort: '', ultracode: false, ultracodeAvailable: false, switchModelsOnFlag: true };
  /* The protocol of the program that has answered get_settings, or failed to: until the running program has, the effort
     option is `pending` (options()). */
  let appliedBy = null;
  /* The effort a program of the conversation last said it applies to each model, by channel and model (the same with
     its context window named or not), '' for none: what the effort option shows while no program runs, such as after a
     program exited or once the model changed while none ran. */
  const appliedEfforts = new Map();
  const effortKey = () => `${mine().name}\n${modelName(conv.getModel()).replace(/\[[^\]]*\]$/, '')}`;
  /* An effort level to save as Claude Code's own default (saveEffortDefault), waiting for a program to start. */
  let effortDefaultLater = '';
  /* The switches chosen here: Ultracode for this conversation (null: as the program has it), thinking off. */
  let ultracodeWanted = null;
  let thinkingOff = opts.thinking === 'off';
  /* The effort a turn names while it runs: the one chosen here, which the program is given and writes on each reply's
     record. With none chosen, none: a reply's effort is written only where its record names an effort, and the
     program's own level is not written there; the turn's end names the record's (replyEffort). */
  const effortNow = () => effort;
  let filed = existing && opts.unsent !== true;
  /* The channel the conversation keeps (channel-pin.js), '' while it follows the first one: the one given, else for a
     conversation with a transcript the first one now; and the Claude Code folder it last ran in, for a kept channel the
     list no longer has. */
  let channel = pin.given(channelsOf(), opts.channel) || (filed ? (channelsOf()[0] || {}).name || '' : '');
  let lastHome = '';
  lastHome = homeOfChannel(mine());
  /* Keeps channel `c` from now on, and says so. */
  const keep = (c) => {
    if (!c || !c.name) return;
    channel = c.name;
    lastHome = homeOfChannel(c);
    try { if (typeof opts.onChannel === 'function') opts.onChannel(c.name); } catch (_) { /* the engine's own */ }
  };
  /* The mode Claude Code's settings files start a conversation in (settingsMode()), the folder's own only while Claude
     Code trusts it, as its program reads them. */
  const settingsModeNow = () => {
    let projectOk = true;
    try { projectOk = typeof opts.projectTrusted !== 'function' || opts.projectTrusted() !== false; } catch (_) { projectOk = true; }
    return settingsMode(projectOk ? cwd : '', sessions.homeOf(here()));
  };
  /* The control channel of the program that refused to switch to Bypass permissions, while that program runs. */
  let bypassRefusedBy = null;
  let proc = null, proto = null, starting = null, info = null, commands = [];
  /* How many programs the conversation has started or taken on; the one running now is number `runs`, part of its
     pickHeldBy() key. */
  let runs = 0;
  /* Whether a program has begun a turn of the conversation since it was opened (its init message). */
  let turnBegun = false;
  /* Whether the process running now is let go for another window that takes the conversation over (handOver()). */
  let handedOver = false;
  /* How long the transcript was when the running program started: what it holds up to there, the program read as it
     went on from it (catchUp()). */
  let procKnows = -1;
  let stderr = '';
  /* The program the conversation last started, for its information box. */
  let started = '';
  /* How far the transcript was when this conversation last saw it whole (its replay, the end of a turn of its own), and
     the turns it has shown; catchUp() gives the turns another process added after that. */
  let known = -1;
  const shownTurns = new Set();
  let appliedTold = false;
  /* The applied model as the settings name it, with its context window (readApplied). */
  let appliedName = '';
  /* The model the settings name, as get_settings last gave it ('' for none), else as modelSelection() read them; null
     until either. */
  let settingsNamed = null;
  /* The model the running program says it runs on in place of the one it was started with or switched to, which the
     organization's settings refused; '' while it runs the one it was given. */
  let ranOn = '';
  /* The model the conversation had before the last pick, made here or by a /model message. When the program undoes that
     pick (its model-pick-undone notice), the conversation goes back to it. '' stands for the model the settings start
     it with; null means there is no pick to undo. `picking` counts the picks still on their way (actOnNotice()). */
  let undoTo = null;
  let picking = 0;
  /* The program's sign-in command as last reported to the page (authStatus()). */
  let signIn = notes.NO_AUTH;
  let startClock = null;
  /* Tracks fast mode being turned off for want of usage credits, as Claude Code's panel does. `pending` is set while
     that is under way or done, until fast mode is on again; `noticeShown` and `failureShown` say whether the
     notification of it, or of its failure, was shown; `offSeen` says whether the program has since said its fast mode
     is off. */
  const fastOff = { pending: false, noticeShown: false, failureShown: false, offSeen: false };
  /* Whether the notification that usage credits pay for Fable was shown. It is shown once per conversation, the first
     time the program says credits are in use (a rate_limit_event's overageInUse) while it runs on a Fable model;
     Claude Code's panel likewise shows it once per session. */
  let fableCreditsSaid = false;
  const noteFableCredits = (ev) => {
    if (fableCreditsSaid || !ev.info || ev.info.overageInUse !== true || !notes.onFable(pickNow())) return;
    fableCreditsSaid = true;
    emit({ type: 'notify', level: 'warning', text: notes.FABLE_CREDITS, id: `fable-credits:${conv.id}` });
  };
  const ranOnNow = (m) => {
    const next = typeof m === 'string' ? m.trim() : '';
    if (!next || next === ranOn) return;
    ranOn = next;
    mapper.switchedTo(next);
    emit({ type: 'options', options: conv.options() });
  };
  /*
   * What Claude Code's panel does with a notice of the program's queue (program-notes.js noticeOf()), followed by the
   * notification the panel shows, as a `notify` event { level, text, id }. A model pick the program undid goes back to
   * the model before it, unless another pick is on its way, and the applied model is read again. When fast mode is
   * refused for want of usage credits, it is turned off in the user settings and in the program, once until fast mode
   * is on again, and the notification says whether that worked. A change of the hybrid connection is only reported.
   */
  const actOnNotice = (n) => {
    const say = (level, text) => { if (text) emit({ type: 'notify', level, text, id: n.id || `${n.key}:${now()}` }); };
    if (n.key === notes.NOTICE_KEYS.pickUndone) {
      if (!picking) { model = undoTo === null ? '' : undoTo; undoTo = null; ranOn = ''; mapper.switchedTo(model); }
      try { if (typeof opts.onPickUndone === 'function') opts.onPickUndone(); } catch (_) { /* the engine's own */ }
      readApplied().then(() => { readWindow(); emit({ type: 'options', options: conv.options() }); });
      say('error', n.text);
    } else if (n.key === notes.NOTICE_KEYS.fastOff) {
      if (fastOff.pending) return;
      fastOff.pending = true;
      const p = proto;
      Promise.resolve().then(() => {
        notes.writeFastModeOff(sessions.homeOf(here()));
        if (!p || p.closed) throw new Error('Claude Code is not running.');
        return p.request('apply_flag_settings', { settings: { fastMode: false } }, { timeout: SETTINGS_WAIT_MS });
      }).then(() => {
        fastOff.failureShown = false;
        if (fastState === 'off') fastOff.offSeen = true;
        if (fastOff.noticeShown) return;
        fastOff.noticeShown = true;
        say('error', notes.fastOffWords(n.text));
      }, (e) => {
        fastOff.pending = false;
        try { if (ctx.log) ctx.log(`fast mode could not be turned off: ${(e && e.message) || e}`); } catch (_) { /* not logged */ }
        if (fastOff.failureShown) return;
        fastOff.failureShown = true;
        say('error', notes.FAST_STILL_ON);
      });
    } else if (n.key === notes.NOTICE_KEYS.hybrid) say('warning', notes.hybridWords(n.text));
  };
  /* Notes fast mode coming back on after it was turned off for want of credits, so that the next refusal turns it
     off and reports it again. */
  const noteFastBackOn = (msg) => {
    const told = msg && ((msg.type === 'system' && msg.subtype === 'init') || (msg.type === 'result' && typeof msg.fast_mode_state === 'string'));
    if (!told) return;
    const st = msg.type === 'system' ? (typeof msg.fast_mode_state === 'string' && msg.fast_mode_state ? msg.fast_mode_state : 'off') : msg.fast_mode_state;
    if (st === 'off' && (fastOff.noticeShown || fastOff.failureShown)) fastOff.offSeen = true;
    else if (st === 'on' && fastOff.offSeen) Object.assign(fastOff, { pending: false, noticeShown: false, failureShown: false, offSeen: false });
  };
  /* The `/model` message whose turn runs, for the model it leaves, and the name it was given, as the program's line on
     it says. */
  let modelCommand = false;
  let modelTyped = '';
  const listeners = new Set();
  const pendingAsks = new Map();
  /* The questions at the transcript's end that waited when their program was stopped (history.js earlierAsks), by
     request id: { questions }, offered again while no program runs; answered, the answers go as a message
     (respondQuestion), and any other message sent puts them away (send()), as Claude Code's panel does. */
  const earlierAsked = new Map();
  /* Settles each such question still offered with `action`, as the page's card goes then. */
  const putEarlierAway = (action) => {
    for (const rid of [...earlierAsked.keys()]) { earlierAsked.delete(rid); emit({ type: 'questionSettled', requestId: rid, action, at: now() }); }
  };
  /* The messages the program says it keeps queued, by uuid in the order sent, and what its init says it can do with
     them. */
  const queuedIds = new Set();
  let queueKnown = false, canSendNow = false;
  /* The messages held back from the program (waitToWrite()), in the order sent. */
  const waiting = new Set();
  /* The messages a restart takes back from the program for the next one (restartCarrying()), in the order sent, from
     when it asks for them back until it has written them again; each it was given back is `back`. And, while the
     restart goes on, the promise every other message waits for before it is written. */
  const carried = new Set();
  let carrying = null;
  /* The held messages takeBack() can act on, in the order sent: those a restart took back for the next program, those
     the program keeps queued, then those shown as held while they wait to be written. */
  const queueIds = () => {
    const ids = [...carried].filter((e) => !e.withdrawn && !e.shown && !e.taken).map((e) => e.uuid);
    for (const u of queuedIds) if (!ids.includes(u)) ids.push(u);
    for (const e of waiting) if (e.held && !e.shown && !e.withdrawn && !ids.includes(e.uuid)) ids.push(e.uuid);
    return ids;
  };
  /* What waits for the program's word on a message it was sent (untilLife()): each is looked at again as the program
     says what became of one (command_lifecycle), as one is taken up or withdrawn, and as the program exits. */
  const lifeWaits = new Set();
  const noteLife = () => { for (const f of [...lifeWaits]) f(); };
  /* Resolves once test() holds, or after `ms`. */
  const untilLife = (test, ms) => new Promise((resolve) => {
    if (test()) { resolve(); return; }
    let t = null;
    const look = () => { if (!test()) return; clearTimeout(t); lifeWaits.delete(look); resolve(); };
    t = setTimeout(() => { lifeWaits.delete(look); resolve(); }, ms);
    if (t.unref) t.unref();
    lifeWaits.add(look);
  });
  const queueChanged = () => emit({ type: 'queue', messageIds: queueIds() });
  const unqueue = (uuid) => { if (queuedIds.delete(uuid)) queueChanged(); };
  const peerOf = typeof opts.peerOf === 'function' ? opts.peerOf : null;
  const mapper = createMapper({ now, newTurnId: () => `own-${crypto.randomUUID()}`,
    jobs: createJobs({ dir: () => sessions.homeOf(here()), now, onProcess: typeof opts.onJobProcess === 'function' ? opts.onJobProcess : null }),
    transcript: (sid) => sessions.transcriptOf(sid, { cwd, env: here() }), peerOf });
  /* The figures of each reply (opts.figures): the replies kept, and keeping one. */
  const keptFigures = () => { try { return opts.figures && typeof opts.figures.of === 'function' ? opts.figures.of() : null; } catch (_) { return null; } };
  const keepFigure = (f) => { try { if (opts.figures && typeof opts.figures.keep === 'function') opts.figures.keep(f); } catch (_) { /* not kept */ } };
  /* The model the conversation runs on, as its name carries the [1m] mark: the one chosen here, else the one the
     program applies, else the one its settings start it with (a folder Claude Code does not trust has its own unread). */
  const pickNow = () => {
    if (ranOn) return ranOn;
    if (model) return model;
    if (appliedName) return appliedName;
    let projectOk = true;
    try { projectOk = typeof opts.projectTrusted !== 'function' || opts.projectTrusted() !== false; } catch (_) { projectOk = true; }
    return settingsModel(projectOk ? cwd : '', sessions.homeOf(here()), here());
  };
  /* A turnStart's model with the [1m] mark of `pick`, pickNow() unless given, when it is that model. */
  const markModel = (ev, pick) => {
    if (!ev || ev.type !== 'turnStart' || typeof ev.modelId !== 'string' || !ev.modelId) return ev;
    const name = modelName(ev.modelId);
    const marked = withMillionMark(name, modelName(pick === undefined ? pickNow() : pick));
    if (marked !== name) ev.modelId = `${PROVIDER}/${marked}`;
    return ev;
  };
  const windowOf = (m) => { try { return typeof opts.windowOf === 'function' ? Number(opts.windowOf(m)) || 0 : 0; } catch (_) { return 0; } };
  /* The newest replayed turn that shows its context with no window: { model, contextUsed }, until a turn begins; and
     the figures the replay last handed over for keeping, which a window learned later completes. */
  let unwindowed = null, newestKept = null;
  /* True while catchUp() gives replayed events. */
  let replaying = false;
  const keepNewest = (f) => { newestKept = f; keepFigure(f); };
  /* Replayed events with their turns' models marked and their usage events given the windows windowOf() knows; with
     `whole`, the replay of the conversation up to now, whose newest context with no window is kept in `unwindowed`. */
  const ownReplay = (events, whole, pick = pickNow()) => {
    if (!Array.isArray(events)) return events;
    let turnModel = '', last = null;
    for (const ev of events) {
      if (!ev) continue;
      if (ev.type === 'turnStart') { markModel(ev, pick); turnModel = modelName(ev.modelId || ''); last = null; }
      else if (ev.type === 'turnEnd') turnModel = '';
      else if (ev.type === 'usage') {
        if (typeof ev.model === 'string' && ev.model) ev.model = asModelId(withMillionMark(ev.model, modelName(pick)));
        if (!turnModel) continue;
        if (!(ev.contextWindow > 0)) { const w = windowOf(turnModel); if (w > 0) ev.contextWindow = w; }
        if (ev.contextUsed > 0) last = { model: turnModel, contextUsed: ev.contextUsed, contextWindow: ev.contextWindow || 0 };
      }
    }
    if (whole) unwindowed = last && !last.contextWindow ? { model: last.model, contextUsed: last.contextUsed } : null;
    return events;
  };
  /* The reply of the turn the program runs: the mapper's id of that turn and the uuids of its last main assistant
     message, one of the <synthetic> model apart; and the conversation's cost so far, as a page adds it up. */
  let reply = { turn: '', id: '', synthetic: '' };
  let costHere = 0;
  /* What the turn that runs has cost in the usage events readCost() gave, which its result's usage leaves out. */
  let turnCostRead = 0;
  /* The program's fast mode as it last said it ('on', 'cooldown', 'off'): in its system init message and its results,
     else in its answer to initialize; '' while it has not said. */
  let fastState = '';
  const noteFast = (msg) => {
    if (!msg) return;
    if (msg.type === 'system' && msg.subtype === 'init') fastState = typeof msg.fast_mode_state === 'string' && msg.fast_mode_state ? msg.fast_mode_state : 'off';
    else if (msg.type === 'result' && typeof msg.fast_mode_state === 'string' && msg.fast_mode_state) fastState = msg.fast_mode_state;
  };
  /* Whether a reply made now is made in fast mode: the state is any but off. */
  const fastNow = () => {
    const s = fastState || (info && typeof info.fast_mode_state === 'string' ? info.fast_mode_state : '');
    return !!s && s !== 'off';
  };
  /* Keeps a turn's figures when its turnEnd comes with its usage, from the program's message `msg` and its events. */
  const noteFigures = (msg, evs) => {
    let usage = null;
    for (const ev of evs) {
      if (ev.type === 'usage') {
        usage = ev;
        if (typeof ev.costUsd === 'number') costHere = Math.round((costHere + ev.costUsd) * 1e6) / 1e6;
      } else if (ev.type === 'turnEnd') {
        const id = reply.turn === ev.turnId ? reply.id || reply.synthetic : '';
        if (id && usage && !muted) keepFigure({ id, contextUsed: usage.contextUsed, contextWindow: usage.contextWindow, costUsd: costHere,
          turnCostUsd: typeof usage.costUsd === 'number' ? Math.round((usage.costUsd + turnCostRead) * 1e6) / 1e6 : null });
        usage = null;
      }
    }
    if (!msg || msg.type !== 'assistant' || msg.parent_tool_use_id || typeof msg.uuid !== 'string' || !msg.uuid) return;
    if (reply.turn !== mapper.turnId) reply = { turn: mapper.turnId, id: '', synthetic: '' };
    if (msg.message && msg.message.model === '<synthetic>') reply.synthetic = msg.uuid; else reply.id = msg.uuid;
  };
  /* The order messages are written in; a message waits only for the one before it to be written. */
  let queue = Promise.resolve();
  /* The turn in progress: { turnId, waiters, aborting, stopTimer, sent, opener, begun, again }, `waiters` resolving with
     its turnEnd; a turn begun here for a message has that message as its `opener`, and is `begun` once the program has
     started on a message of it (ownResult()); `again` is its message while that goes to the next process (resume()). */
  let current = null;
  /* What started the running process (launchKey), and whether it is to go once its turn and its background work have
     ended (launchChanged); and the channel it was started on. */
  let ranLaunch = '';
  let relaunch = false;
  let ranChannel = null;
  /* Why launchChanged() last kept a process whose start changed, and the launchKey() of that start, which the log has
     said: `window:<key>` with its window not known, `gone:<key>` with a path not there. */
  let keptSaid = '';
  /* The messages written to the program and not yet in a turn that ended, by their uuid, in the order written:
     { uuid, blocks, text, attachments, finish, taken, shown, held, withdrawn, turn, lost, sent }, `text` the words as a
     page shows them (contentOf()'s `shown`), `shown` once its userMessage without `held` was given, `held` once its
     held one was, `turn` the turn it is in (the one begun for it, before the program takes it), `lost` how many
     processes exited without taking it, `sent` what send() was given ({ text, extra }). */
  const inbox = new Map();
  /* The messages sent and not written to the program yet: let go with the conversation, they are withdrawn. */
  const unwritten = new Set();
  let disposed = false;
  /* The program an earlier window left finishing a turn, while the conversation follows it (followLeft()). */
  let leftTurn = null;
  /* Set once leaveRunning() left the program to finish without the conversation: nothing is written or withdrawn from
     then on. */
  let suspended = false;
  /* True while the conversation reads again the output of a program it took on from an earlier host (takeOver()),
     up to where that host had read it: what it learns rebuilds its state, and nothing goes to its listeners. The
     program's exit, should it come meanwhile, waits for goOn() (exitLater). */
  let muted = false;
  let exitLater = null;
  /*
   * The checkpoint kept while the program runs (see the header). While a program of a runner (link.js keeps) runs here,
   * has answered initialize, has not been left, stopped or let go of, and is not starting nor read again (takeOver()),
   * its runner keeps { engine, sessionId, live: LIVE_RUNNING, cut, open, mark, cwd, state }: the fields of the one
   * leaveRunning() keeps, and `mark`, what the host says of its journal of the conversation (ctx.journalMark(id); null
   * from a host without it). `cut` and `mark` are taken together while the protocol is steady (protocol.js), so that
   * the events told up to `mark` are what the output before `cut` gave and what the engine gave of its own. liveMust()
   * has it written before the next line of the output is handled, in a microtask at the latest; liveSoon()
   * LIVE_SAVE_MS later. `liveOwed` while one is due, `liveQueued` while that microtask is, `liveCancel` cancels the
   * later one, `liveRefused` once the runner did not keep one, which the log says once until one is kept again;
   * `reloading` counts the reloads in progress and the LIVE_SAVE_MS after each (reload()). `answering`: the program's
   * requests answered here whose answer the protocol has not written yet; meanwhile a checkpoint would list them open
   * with their prompts settled.
   */
  let liveOwed = false, liveQueued = false, liveCancel = null, liveRefused = false, reloading = 0;
  const answering = new Set();
  const saveLater = typeof opts.saveLater === 'function' ? opts.saveLater
    : (fn, ms) => { const t = setTimeout(fn, ms); if (t.unref) t.unref(); return () => clearTimeout(t); };
  /* What the host says of its journal of the conversation now (ctx.journalMark), null when it says nothing. */
  const markNow = () => {
    try { const m = typeof ctx.journalMark === 'function' ? ctx.journalMark(id) : null; return m === undefined ? null : m; } catch (_) { return null; }
  };
  const liveKept = () => !!proc && proc.keeps === true && typeof proc.checkpoint === 'function';
  const liveReady = () => liveKept() && !suspended && !disposed && proc !== ending && proc !== finishing && !!info && !!proto && !proto.closed && !proto.frozen;
  /* What holds the checkpoint back for a while: the program starting, read again, or the conversation reloading. */
  const liveLater = () => !!starting || muted || reloading > 0;
  const liveSteady = () => {
    if (proto.steady === false) return false;
    if (answering.size) { const open = proto.openRequests(); for (const r of [...answering]) if (!open.includes(r)) answering.delete(r); }
    return answering.size === 0;
  };
  const saveLive = () => {
    liveOwed = false;
    if (liveCancel) { liveCancel(); liveCancel = null; }
    const cut = proto.position;
    const mark = markNow();
    const kept = { engine: conv.engine, sessionId: id, live: LIVE_RUNNING, cut, open: proto.openRequests(), mark, cwd, state: liveState(relaunch, true) };
    const done = proc.checkpoint(kept) === true;
    if (!done && !liveRefused) say(`claude (pid ${proc.pid}): its checkpoint as it runs, read to byte ${cut}, was not kept by its runner; it is written again at the next change`);
    liveRefused = !done;
  };
  const liveFlush = () => {
    if (!liveOwed) return;
    if (!liveReady()) { liveOwed = false; return; }
    if (liveLater()) { liveSoon(); return; }
    if (liveSteady()) saveLive();
  };
  const liveSoon = () => {
    if (liveCancel || !liveKept()) return;
    liveCancel = saveLater(() => { liveCancel = null; liveOwed = true; liveFlush(); }, LIVE_SAVE_MS);
  };
  const liveMust = () => {
    if (!liveKept()) return;
    liveOwed = true;
    if (liveQueued) return;
    liveQueued = true;
    queueMicrotask(() => { liveQueued = false; liveFlush(); });
  };
  const liveStop = () => { liveOwed = false; answering.clear(); if (liveCancel) { liveCancel(); liveCancel = null; } };
  /* After event `ev` reached the listeners: one of LIVE_NOW, or one the output being handled did not give, is followed
     by a checkpoint at once; any other within LIVE_SAVE_MS. */
  const liveChanged = (ev) => {
    if (!proc || muted || !liveKept()) return;
    if (proto && proto.handling === true && !LIVE_NOW.has(ev.type)) liveSoon(); else liveMust();
  };
  /* What the transcript said the session cost when the running program started: the mapper counts each turn's cost
     from it (begin()), and a host that takes the program on reads its output again from there. */
  let costAtStart = null;
  /* What the log says stopped the program as the conversation was let go (dispose()). */
  let closedWhy = CLOSED;
  /* While a `claude --bg` session the conversation started has not ended, its records are read again every JOB_CHECK_MS. */
  let jobTimer = null;
  const checkJobs = () => {
    for (const ev of mapper.check()) emit(ev);
    if (jobTimer && !mapper.watching()) { clearInterval(jobTimer); jobTimer = null; }
  };
  const watchJobs = () => {
    if (jobTimer || disposed || !mapper.watching()) return;
    jobTimer = setInterval(checkJobs, JOB_CHECK_MS);
    if (jobTimer.unref) jobTimer.unref();
  };

  const conv = { id, engine: PROVIDER, cwd, title: '', status: 'idle', waitingTool: '', waitingInput: '', waitingKind: '', lastUserAt: 0, lastReplyAt: 0, lastSaidAt: 0 };
  /* What the turn in progress has said since its last tool call (quiet-reply.js), and the value lastReplyAt had before
     the turn began, or before a message sent during the turn when the rest of the turn answers that message. A turn
     that ends quietly restores that value. While the words so far could still be the turn's quiet end (a quiet reply
     so far, or the start of [[quiet]] as it streams), they do not move lastReplyAt; `heldAt` is when they came. The
     conversation host writes lastReplyAt as it goes, and a session list that read it then would mark the conversation
     unread until the turn ends. Once more words, a tool call or a turn that does not end quietly show that the words
     are meant to be read, they count as the last reply. */
  let replyTail = createReplyTail();
  let replyBefore = 0;
  let heldAt = 0;
  const release = () => { if (heldAt) conv.lastReplyAt = Math.max(conv.lastReplyAt, heldAt); heldAt = 0; };
  const noteReply = (ev) => {
    if (ev.type === 'turnStart') {
      replyTail = createReplyTail();
      replyBefore = conv.lastReplyAt;
      heldAt = 0;
    } else if (ev.type === 'userMessage') {
      /* A message that comes during the turn, the user's or another conversation's, a task's end or a timer's, starts
         what the rest of the turn answers, as such a record starts a turn in the transcript (quiet-reply.js). */
      if (replyTail.quiet()) heldAt = 0;
      else { release(); replyBefore = conv.lastReplyAt; }
      replyTail = createReplyTail();
    } else if (ev.type === 'text') {
      replyTail.text(ev.delta);
      conv.lastSaidAt = ev.at || now();
      if (replyTail.mayBeQuiet()) heldAt = conv.lastSaidAt;
      else { heldAt = 0; conv.lastReplyAt = conv.lastSaidAt; }
    } else if (ev.type === 'reasoning') replyTail.thinking();
    else if (ev.type === 'toolCall' || ev.type === 'toolResult') { release(); replyTail.call(); }
    else if (ev.type === 'turnEnd') {
      if (replyTail.quiet()) { heldAt = 0; conv.lastReplyAt = replyBefore; } else release();
      replyTail = createReplyTail();
      replyBefore = conv.lastReplyAt;
    }
  };
  /* A message that begins a turn has a userMessageTaken as the program takes it (take()). */
  Object.defineProperty(conv, 'takenSignal', { value: true, enumerable: true });
  /* What the program waits on the user for besides a prompt (conv.waitsOn(), extras.js): a dialog to choose in
     ('choice'), a message from another session held for review ('heldMessage'), by key, the last added last. They
     last while the program that asks runs. */
  const otherWaits = new Map();
  /* The keys of the waits the program takes as cancelled once its input closes, going on with its turn: an MCP server's
     form, whose call gets its result while the model goes on (stopAsked()). For Claude Code's own dialogs the program
     ends the turn by itself. */
  const goesOnWaits = new Set();
  const setStatus = (status, kind = '', tool = '', input = '') => {
    if (!proto || proto.closed) { otherWaits.clear(); goesOnWaits.clear(); }
    /* While no prompt waits, the conversation waits for such a choice whether a turn runs or not. */
    if (status !== 'waiting' && otherWaits.size) { kind = [...otherWaits.values()].pop(); status = 'waiting'; tool = ''; input = ''; }
    const changed = conv.status !== status || conv.waitingKind !== kind || conv.waitingTool !== tool || conv.waitingInput !== input;
    conv.status = status; conv.waitingKind = kind; conv.waitingTool = tool; conv.waitingInput = input;
    if (changed && !muted) { try { onChange(); } catch (_) { /* heard */ } }
    reviewIdle();
  };
  /* After a prompt was answered: the one still waiting, last asked, else another wait (otherWaits), else the turn at
     work. */
  const stillWaiting = () => {
    const last = [...pendingAsks.values()].pop();
    if (last) setStatus('waiting', last.isQuestion ? 'question' : last.isPlan ? 'plan' : 'permission', String(last.req.tool_name || ''), callSubject(last.req));
    else if (conv.status === 'waiting' || otherWaits.size) setStatus(current ? 'working' : 'idle');
  };
  /* Records that the program waits on the user for `kind` ('choice', 'heldMessage') under `key`; a later call for `key`
     with no kind ends the wait. With `o.goesOn`, the key goes into goesOnWaits. */
  conv.waitsOn = (key, kind, o) => {
    const k = String(key || '');
    if (!k) return;
    if (kind && o && o.goesOn === true) goesOnWaits.add(k); else goesOnWaits.delete(k);
    if (kind) { otherWaits.delete(k); otherWaits.set(k, String(kind)); } else if (!otherWaits.delete(k)) return;
    if (!pendingAsks.size) stillWaiting();
  };
  /* Whether the conversation has a title of its own (a rename, one the program gave it), and how many times it asked the
     program for one: only a new conversation asks. */
  const fresh = !existing || opts.unsent === true;
  let titled = false;
  let titleAsks = 0;
  /* Moves on with each rename, so that a title asked for before one is not taken. */
  let titleEpoch = 0;
  const askTitle = (e) => {
    if (!fresh || titled || titleAsks >= TITLE_ASKS || e.notice || /^\s*\//.test(e.text) || !String(e.text || '').trim() || sessions.notByUser(e.text) || !proto || proto.closed) return;
    titleAsks += 1;
    const epoch = titleEpoch;
    proto.request('generate_session_title', { description: e.text, persist: true }, { timeout: TITLE_WAIT_MS }).then((r) => {
      const t = r && typeof r.title === 'string' ? r.title.trim() : '';
      if (!t || titled || epoch !== titleEpoch) return;
      titled = true;
      emit({ type: 'title', title: t });
    }, () => {});
  };
  /* The title the transcript holds, a rename or Claude Code's own, read at the end of a turn. */
  const titleOfTranscript = () => {
    const file = ownTranscript();
    const s = file ? sessions.summarize(file) : null;
    if (!s || (s.titleFrom !== 'custom' && s.titleFrom !== 'ai') || !s.title) return;
    titled = true;
    if (s.title !== conv.title) emit({ type: 'title', title: s.title });
  };

  /* The lines the program gave as it started on the turn's message before that message showed, which follow it. A line
     is given the time it shows: the time the program gives it is when it began, which can be well before the message. */
  let linesAfter = [];
  const showLine = (l) => emit({ ...l, at: now() });
  const lineUp = () => { const held = linesAfter; linesAfter = []; for (const l of held) showLine(l); };
  /* Whether the conversation shows anything yet: a turn, a message on its way, or the transcript it was opened with. */
  const showsAnything = () => shownTurns.size > 0 || !!current || inbox.size > 0 || (existing && opts.unsent !== true);
  const messageToShow = () => !!current && [...inbox.values()].some((e) => e.turn === current && !e.shown);
  /* The variables the program of the channel it runs on reads in this folder. */
  const programVars = () => { try { return programLayers({ env, channel: ranChannel || mine(), cwd }).layers; } catch (_) { return []; } };
  /* Whether the program that answered initialize makes no prompt suggestions here (suggestionsWithheld()), decided once
     for each answer. */
  let withheldFor = { answer: null, withheld: false };
  const suggestionsHeld = () => {
    if (!info) return false;
    if (withheldFor.answer !== info) withheldFor = { answer: info, withheld: suggestionsWithheld(programVars(), info) };
    return withheldFor.withheld;
  };

  /* The task each call running in the foreground became, by the call's id: the program's task_started for a call it
     runs in the foreground names both (commandOutput()). */
  const foregroundTasks = new Map();
  const noteForeground = (msg) => {
    if (!msg || msg.type !== 'system' || msg.subtype !== 'task_started' || msg.is_backgrounded !== false) return;
    if (typeof msg.task_id !== 'string' || !msg.task_id || typeof msg.tool_use_id !== 'string' || !msg.tool_use_id) return;
    foregroundTasks.delete(msg.tool_use_id);
    foregroundTasks.set(msg.tool_use_id, msg.task_id);
    if (foregroundTasks.size > FOREGROUND_KEPT) foregroundTasks.delete(foregroundTasks.keys().next().value);
  };

  /* The last sendWait event that said why the messages held back from the program wait, as JSON; '' before the
     first. */
  let waitNote = '';
  const emit = (ev) => {
    if (!ev) return;
    /* A prompt suggestion the program sends where Claude Code's panel would show none is not shown. */
    if (ev.type === 'promptSuggestion' && suggestionsHeld()) return;
    /* A turn that ends before its message showed still shows the lines that waited for it. */
    if (ev.type === 'turnEnd' && linesAfter.length) lineUp();
    /* A replayed event (catchUp()) has its model marked already, by the replay's pick. */
    if (ev.type === 'turnStart') { if (!replaying) markModel(ev); unwindowed = null; }
    if (ev.type === 'usage' && !replaying && typeof ev.model === 'string' && ev.model) ev.model = asModelId(withMillionMark(ev.model, modelName(pickNow())));
    /* The figures of a reply made in fast mode say so (`fast`); a replayed turn's say it as its record does (history.js). */
    if (ev.type === 'usage' && !replaying && current && fastNow()) ev.fast = true;
    if (ev.type === 'turnStart' && ev.turnId) shownTurns.add(String(ev.turnId));
    /* After noteFigures(), which runs before a message's events are given. */
    if (ev.type === 'turnEnd') turnCostRead = 0;
    if (ev.type === 'turnEnd' && !muted) { noteKnown(); if (modelCommand) { modelCommand = false; afterModelCommand(); } }
    if (ev.type === 'turnEnd' && !muted && current && current.turnId === ev.turnId) {
      const said = [...inbox.values()].filter((e) => e.turn === current && e.effortCommand).pop();
      if (said) afterEffortCommand(said.effortCommand);
    }
    if (ev.type === 'turnEnd' && !replaying && !muted) replyEffort(ev);
    if (ev.type === 'pending') pendingList = Array.isArray(ev.items) ? ev.items : [];
    if (ev.type === 'background' || ev.type === 'pending') watchJobs();
    /* The permission mode the program says it runs in (mapper.js): the mode option follows it. */
    if (ev.type === 'permissionMode') { modeSeen(ev.mode); return; }
    /* The program's sign-in command, kept for a page that opens while it runs (authStatus()). */
    if (ev.type === 'authStatus') { const { type, ...st } = ev; signIn = st; }
    /* A refusal the program ran again on a fallback model: the conversation runs on that model from now on, but for a
       subagent's or a side question's answer (scope 'local'), which leaves the session's model as it was. */
    if (ev.type === 'refusalFallback' && !replaying && !muted && ev.scope !== 'local') ranOnNow(ev.fallbackModel);
    if (ev.type === 'refusalFallback') ev.words = notes.refusalWords(ev, info && Array.isArray(info.models) ? info.models : []);
    /* A notice of the program's queue that Claude Code's panel acts on: what it does, then the notification it shows
       (`notify`). */
    if (ev.type === 'programNotice') { if (!replaying && !muted) actOnNotice(ev); return; }
    /* When usage credits pay for Fable, a notification (`notify`) says so once. The usage event goes on to the page
       with `busy`, whether a turn was in progress when it came, which the page uses to word a grace period at the
       limit. */
    if (ev.type === 'rateLimit' && !replaying && !muted) noteFableCredits(ev);
    if (ev.type === 'rateLimit') ev.busy = !!current;
    /* What the program tells the user (`notice`, mapper.js) goes to the log, and its line, when it has one, to the page. */
    if (ev.type === 'notice') {
      try { if (ctx.log && !muted) ctx.log(`Claude Code: ${ev.text}`); } catch (_) { /* not logged */ }
      if (!ev.line || !(ev.anytime || showsAnything())) return;
      if (ev.onStart && messageToShow()) linesAfter.push(ev.line);
      else showLine(ev.line);
      return;
    }
    if (ev.type === 'userMessage' && !ev.synthetic) conv.lastUserAt = ev.at || now();
    /* Until Claude Code names the conversation, its first message does, as Claude Code's own list shows it. */
    if (ev.type === 'userMessage' && !ev.synthetic && !conv.title && typeof ev.text === 'string' && ev.text.trim()) conv.title = ev.text.trim().split('\n')[0].slice(0, 80);
    noteReply(ev);
    /* The program has taken the first message after a rewind: the transcript goes on from there by itself. */
    if (ev.type === 'userMessage' && ev.synthetic !== true && !ev.held && goesOnFromRewind && rewound) { goesOnFromRewind = false; keepRewound(null); }
    if (ev.type === 'turnStart') {
      /* A turn that names no effort gets the one chosen here (effortNow), for its rows' time lines. */
      if (effortNow() && !ev.effort) ev.effort = effortNow();
      /* A turn the program began on its own is the turn in progress too: a message sent during it joins it. */
      if (!current || current.turnId !== ev.turnId) current = { turnId: ev.turnId, waiters: [], aborting: false, stopTimer: null, sent: true };
      setStatus('working');
    }
    if (ev.type === 'turnEnd') {
      /* A prompt that still waits once the turn is over (a background subagent's, which can come before the turn's
         result) keeps the conversation waiting for the user. */
      if (pendingAsks.size) stillWaiting(); else setStatus('idle');
      if (current && current.turnId === ev.turnId) {
        const c = current;
        current = null;
        clearTimeout(c.stopTimer);
        for (const [uuid, e] of inbox) if (e.turn === c) inbox.delete(uuid);
        for (const done of c.waiters.splice(0)) done(ev);
      }
    }
    if (ev.type === 'commands') commands = ev.commands;
    if (ev.type === 'title') conv.title = ev.title;
    if (!muted) for (const l of [...listeners]) { try { l(ev); } catch (_) { /* one listener's error does not stop the others */ } }
    liveChanged(ev);
    if (ev.type === 'userMessage' && linesAfter.length) lineUp();
    if (ev.type === 'turnEnd' && !muted) { try { titleOfTranscript(); } catch (_) { /* the title stays */ } }
    reviewRelaunch();
    reviewIdle();
    if ((waiting.size || waitNote) && ev.type !== 'sendWait') noteWait();
  };

  /* Ends the turn the program was running when it stopped; send() ends a turn whose message never reached the
     program. `ended`, given when the program exited: its exit code or signal, and its error output, which is then the
     message; an exited error carries the three, as its words alone no longer say how the program ended. */
  const failTurn = (message, ended = null) => {
    const turnId = mapper.turnId;
    if (!turnId || (current && !current.sent)) return;
    for (const [rid, ask] of pendingAsks) { pendingAsks.delete(rid); emit(ask.settled(ask.isQuestion ? 'cancel' : 'deny')); }
    /* What the mapper keeps for the turn's result, which will not come: the end of a thinking block's estimate, and a
       failed call's words, which are a reply of the turn. */
    for (const ev of mapper.endingTurn()) emit(ev);
    mapper.startTurn('');
    const aborting = current && current.aborting;
    /* The program stopping while a turn runs is said as such (exited), unless what it said names a cause such as
       signing in. */
    const said = errorOf({ result: message });
    const how = ended && ended.stderr ? {
      ...(Number.isInteger(ended.code) ? { exitCode: ended.code } : {}), ...(ended.signal ? { signal: String(ended.signal) } : {}), stderr: ended.stderr,
    } : {};
    const error = said.kind === 'unavailable' ? { kind: 'exited', message, ...how } : said;
    emit({ type: 'turnEnd', turnId, reason: aborting ? 'aborted' : 'error', at: now(), ...(aborting ? {} : { error }) });
  };

  const stderrTail = () => stderr.trim().split('\n').slice(-5).join('\n');
  /* Each line of a program's error output goes to the log as it comes, as Claude Code's own panel logs it; the part of a
     line not ended yet waits for its end, or for the program's exit (`flush`). */
  const errorLines = new WeakMap();
  /* Why the engine stopped each process it stopped (conv.stop()), for the line its exit logs. */
  const stopReasons = new WeakMap();
  const say = (line) => { try { if (ctx.log) ctx.log(line); } catch (_) { /* not logged */ } };
  const logErrorOutput = (child, d, flush = false) => {
    const lines = ((errorLines.get(child) || '') + String(d || '')).split(/\r?\n/);
    const rest = flush ? '' : lines.pop();
    errorLines.set(child, rest.slice(-STDERR_KEPT));
    for (const line of lines) {
      if (!line.trim()) continue;
      try { if (ctx.log) ctx.log(`claude (pid ${child.pid}) stderr: ${line.length > LOGGED_LINE ? `${line.slice(0, LOGGED_LINE)}…` : line}`); } catch (_) { /* not logged */ }
    }
  };

  /* A turn begun for a message is named after the message's uuid, which the program keeps in its transcript, so that
     history.js names the same turn the same way. A turn the program begins on its own gets no such name: what the
     program writes when it begins one (a task_notification) does not carry the uuid of the record that begins the turn
     in the transcript. */
  const turnOf = (e) => `turn-${e.uuid}`;

  /* Begins a turn here for message `e`, which the program took while none was in progress. */
  const openTurn = (e) => {
    const turnId = turnOf(e);
    current = { turnId, waiters: [], aborting: false, stopTimer: null, sent: true };
    mapper.startTurn(turnId);
    emit({ type: 'turnStart', turnId, at: now(), modelId: conv.getModel() || undefined, effort: effortNow() || undefined, ...(e.notice ? { unsolicited: true } : {}) });
  };

  /* The userMessage of message `e` at `at`, `held` or not. */
  const messageEvent = (e, at, held) => {
    const ev = { type: 'userMessage', text: e.text, at, messageId: e.uuid };
    if (e.attachments.length) ev.attachments = e.attachments;
    if (e.notice) ev.synthetic = true;
    if (held) ev.held = true;
    /* Held before it can be written at all (waitToWrite()). */
    if (held && e.waits) ev.waiting = true;
    return ev;
  };
  /* The messages given held and not yet taken up nor withdrawn, by uuid in the order written; each keeps the time its
     held userMessage was given (`heldAt`), which the whole history() gives it again. */
  const heldNow = new Map();
  /* The userMessage of message `e` sent here, shown once; `held` while the program has it and has not taken it into a
     turn, which is given once too. */
  const shownMessage = (e, at, held = false) => {
    const ev = messageEvent(e, at || now(), held);
    if (held) { e.held = true; e.heldAt = ev.at; heldNow.set(e.uuid, e); } else { e.shown = true; e.shownAt = ev.at; heldNow.delete(e.uuid); }
    return ev;
  };
  /* The program's replay of message `e`, shown here, says when the program recorded it (`timestamp`), the time its
     transcript keeps: the message's time from then on, given once it differs from the one shown (userMessageTime), as
     Claude Code's panel takes the replay's time for the message it showed as it sent it. A replay without a time
     changes nothing. */
  const recorded = (e, msg) => {
    const at = Date.parse((msg && msg.timestamp) || '');
    if (!(at > 0) || !e || !e.shown || e.withdrawn || e.shownAt === at) return;
    e.shownAt = at;
    emit({ type: 'userMessageTime', messageId: e.uuid, at });
  };
  /* Message `e` does not reach the model (`reason`, as userMessageWithdrawn says it): withdrawn once, then the queue
     without it; its send() resolves with nothing, unless `finish` is false (the turn begun for it ends it). Once the
     conversation was left running (leaveRunning()) nothing is withdrawn: what it did not write goes to whoever sends it
     again (unsent()). */
  const withdraw = (e, reason, finish = true) => {
    if (!e || e.withdrawn || suspended) return;
    e.withdrawn = true;
    heldNow.delete(e.uuid);
    unwritten.delete(e);
    if (inbox.get(e.uuid) === e) inbox.delete(e.uuid);
    ideLost(e);
    emit({ type: 'userMessageWithdrawn', messageId: e.uuid, reason });
    const listed = queuedIds.delete(e.uuid);
    if (carried.delete(e) || listed) queueChanged();
    if (finish) e.finish(null);
    noteLife();
  };

  /* The program says it runs in mode `m`: the conversation's mode from then on. */
  const modeSeen = (m) => {
    if (!MODES.includes(m)) return;
    if (m === 'bypassPermissions') bypassAgreed = true;
    initMode = m;
    if (m === mode) return;
    mode = m;
    try { if (typeof opts.onMode === 'function') opts.onMode(m); } catch (_) { /* the engine's own */ }
    emit({ type: 'options', options: conv.options() });
  };

  /* Switches the running program to mode `next`, or to `fallback` when it refuses that one; the program says the mode it
     then runs in (modeSeen). */
  const switchMode = async (next, fallback = '') => {
    if (!proto || proto.closed) return;
    try { await proto.request('set_permission_mode', { mode: next }); mode = next; } catch (e) {
      if (!fallback) return;
      try { await proto.request('set_permission_mode', { mode: fallback }); mode = fallback; } catch (_) { /* the mode stays as the program has it */ }
    }
    emit({ type: 'options', options: conv.options() });
  };

  /*
   * Asks the program which model and effort it applies, after it started and after either changes; the options are
   * sent again when that changes their names. An older program that does not answer leaves them unknown.
   */
  const readApplied = () => {
    if (!proto || proto.closed) return Promise.resolve();
    const from = proto;
    return proto.request('get_settings', {}, { timeout: SETTINGS_WAIT_MS }).then((r) => {
      appliedBy = from;
      const a = r && r.applied && typeof r.applied === 'object' ? r.applied : {};
      const eff = r && r.effective && typeof r.effective === 'object' ? r.effective : {};
      applied = { model: typeof a.model === 'string' ? a.model : '', effort: EFFORTS.includes(a.effort) ? a.effort : '',
        ultracode: a.ultracode === true, ultracodeAvailable: a.ultracodeAvailable === true, switchModelsOnFlag: eff.switchModelsOnFlag !== false };
      /* The applied model has no context-window suffix; the settings' one ([1m]) is the same model with its window. */
      const e = r && r.effective && typeof r.effective.model === 'string' ? r.effective.model : '';
      settingsNamed = e;
      appliedName = e && applied.model && e.replace(/\[[^\]]*\]$/, '') === applied.model ? e : applied.model;
      /* A model chosen here by its full name that the program does not apply: another model stands in for it. A name
         with its provider's prefix applies as it is, the [1m] mark apart; one without may apply with a prefix or a date
         added; an alias (sonnet, opus) applies as a model of another name. */
      const bare = (m) => modelName(m).toLowerCase().replace(/\[[^\]]*\]$/, '');
      const asked = baseModel(model), got = baseModel(applied.model);
      const full = bare(model) !== asked;
      if (/claude-/.test(asked) && got && (full ? bare(applied.model) !== bare(model)
        : got !== asked && !got.startsWith(`${asked}-`) && !asked.startsWith(`${got}-`))) ranOnNow(applied.model);
      if (!model && applied.model) mapper.state.model = applied.model;
      appliedEfforts.set(effortKey(), applied.effort);
      if (!appliedTold && (applied.model || applied.effort) && typeof opts.onApplied === 'function') {
        appliedTold = true;
        try { opts.onApplied({ model: appliedName, effort: applied.effort }); } catch (_) { /* the engine's own */ }
      }
    }, () => { appliedBy = from; });
  };
  /* After the turn of a `/model` message: the program says the model it now applies, which is the conversation's. */
  const afterModelCommand = () => {
    readApplied().then(() => {
      const next = modelName(appliedName);
      if (!next) return;
      ranOn = '';
      mapper.switchedTo(next);
      if (next !== model) { undoTo = model; model = next; readWindow(); emit({ type: 'options', options: conv.options() }); }
      const typed = modelTyped;
      modelTyped = '';
      try { if (typeof opts.onModelCommand === 'function') opts.onModelCommand(next, typed); } catch (_) { /* the engine's own */ }
    });
  };
  /* After a switch of model, the window the program now counts the context in and where it compacts, as a `context`
     event that counts nothing, before a turn on that model reports them. Claude Code's panel sends the same request
     after a switch once the first reply on the new model comes; here it goes at once. Nothing when the model switched
     again before the answer, or the program does not answer (an older one). */
  let windowReads = 0;
  const readWindow = () => {
    if (!proto || proto.closed) return;
    const asked = ++windowReads;
    proto.request('get_context_usage', { detail: 'summary' }, { timeout: WINDOW_WAIT_MS }).then((u) => {
      if (disposed || asked !== windowReads) return;
      const r = contextOf(u);
      if (!r || !(r.maxTokens > 0)) return;
      emit({ type: 'context', window: r.maxTokens, ...(r.modelWindow === undefined ? {} : { modelWindow: r.modelWindow }), autoCompactAt: r.autoCompactAt,
        ...(r.model ? { model: r.model } : {}), modelId: conv.getModel() });
    }, () => {});
  };
  /*
   * After the turn of an `/effort <said>` message, the program's own effort command for this session: the effort option
   * shows what the program then applies. A level it applies is the conversation's, as one chosen in the option is; after
   * `auto` none is chosen here and the program's own applies; after `ultracode on|off` the Ultracode switch follows the
   * program. Told to `onEffortCommand(effort)`, the level chosen here now ('' for none).
   */
  const afterEffortCommand = (said) => {
    const word = String(said || '').trim().toLowerCase().split(/\s+/)[0];
    readApplied().then(() => {
      const before = effort;
      if (EFFORTS.includes(word) && applied.effort === word) effort = word;
      else if (word === 'auto') effort = '';
      else if (word === 'ultracode') ultracodeWanted = null;
      emit({ type: 'options', options: conv.options() });
      if (effort !== before) { try { if (typeof opts.onEffortCommand === 'function') opts.onEffortCommand(effort); } catch (_) { /* the engine's own */ } }
    });
  };
  /* A turn of this process ends: its effort is the one the transcript says its last reply was sent with, when it says one
     (history.js replyEffortOf), which may differ from the one the turn began with. */
  const replyEffort = (ev) => {
    const uuid = reply.turn === ev.turnId ? reply.id : '';
    if (!uuid) return;
    let said = '';
    try { said = replyEffortOf(ownTranscript(), uuid); } catch (_) { said = ''; }
    if (EFFORTS.includes(said)) ev.effort = said;
  };

  /* A message the program has taken belongs to the turn in progress, or to one begun for it; the one a turn was begun
     for is in that turn already. That one was given as it was written; the program taking it is said then, for whoever
     handed it on (src/delivery-receipt.js). */
  const take = (e) => {
    if (e.taken) return;
    e.taken = true;
    if (e.shown) emit({ type: 'userMessageTaken', messageId: e.uuid });
    if (e.turn && e.turn === current) return;
    if (!current) openTurn(e);
    e.turn = current;
    current.waiters.push(e.finish);
  };
  /* The program has started on message `e`: the turn it is in is under way (ownResult()). */
  const begun = (e) => { if (e && e.turn) e.turn.begun = true; };
  /*
   * Whether result `msg` is of something the program did of its own before it started on the message the turn in
   * progress was begun for here (`opener`): the notice of a command the last session left running, which a program
   * going on with the transcript takes up once that message has come, or a turn it runs by itself meanwhile. The
   * result says so by an origin other than the user's, or by naming only other messages as the ones it answers
   * (user_message_uuids). Such a result does not end the turn, which goes on until the one that answers its message.
   */
  const ownResult = (msg) => {
    const c = current;
    if (!c || !c.opener || c.begun || c.aborting || !msg || msg.type !== 'result') return false;
    const named = Array.isArray(msg.user_message_uuids) ? msg.user_message_uuids.map(String)
      : typeof msg.user_message_uuid === 'string' && msg.user_message_uuid ? [msg.user_message_uuid] : [];
    if (named.some((u) => { const e = inbox.get(u); return u === c.opener.uuid || (!!e && e.turn === c); })) return false;
    const origin = msg.origin && typeof msg.origin === 'object' ? String(msg.origin.kind || '') : '';
    return (!!origin && origin !== 'human') || named.length > 0;
  };

  /*
   * The message a replay is of: the one it names by its uuid, or, for a replay without a known uuid, the one its text
   * ends with, the text being what was sent of the messages not taken yet, the first of them or several together; null
   * when the replay is not of a message sent here.
   */
  const flat = (t) => String(t || '').replace(/\s+/g, '');
  const replayed = (msg) => {
    const hit = inbox.get(String(msg.uuid || ''));
    if (hit) return hit;
    const want = flat(userText(msg.message && msg.message.content));
    let got = '';
    for (const e of inbox.values()) {
      if (e.taken) continue;
      got += flat(userText(e.blocks));
      if (got === want) return e;
      if (!want.startsWith(got)) break;
    }
    return null;
  };
  /*
   * The program takes message `hit` up (at `at`, the time it says, else now): it and every message written before it
   * that it had not taken are in the turn from then on, each given its userMessage, not held, in the order written,
   * then the queue without them; the one a turn was begun for was given as it was written. A message it says it
   * completed or refused without starting on it (`joins`) joins the turn in progress, or none: no turn is begun for it.
   */
  const takeUp = (hit, at, { joins = false } = {}) => {
    const up = [];
    for (const e of inbox.values()) {
      if (!e.taken && !e.withdrawn) up.push(e);
      if (e === hit) break;
    }
    if (!up.length) return;
    for (const e of up) {
      if (joins && !current) { e.taken = true; inbox.delete(e.uuid); if (!e.shown) emit(shownMessage(e, at)); e.finish(null); continue; }
      take(e);
      begun(e);
      if (!e.shown) emit(shownMessage(e, at));
    }
    let changed = false;
    for (const e of up) if (queuedIds.delete(e.uuid)) changed = true;
    if (changed) queueChanged();
    noteLife();
  };

  /* The line of a /model the engine keeps as the default of new conversations (onModelCommand) says so, as Claude
     Code's own panel words it. */
  const savedModel = (ev) => {
    const d = ev && ev.type === 'other' && ev.kind === 'localCommand' && ev.detail ? ev.detail : null;
    if (!d || d.command !== 'model' || !String(d.args || '').trim() || typeof opts.onModelCommand !== 'function' || !SESSION_ONLY.test(ev.title)) return ev;
    modelTyped = String(d.args).trim();
    return { ...ev, title: ev.title.replace(SESSION_ONLY, SAVED), text: String(ev.text || '').replace(SESSION_ONLY, SAVED) };
  };

  /* The uuids of the messages written to the program, which its transcript keeps on their records: none of those is
     another process's (messagesAfter()). The newest WROTE_KEPT. */
  const wrote = new Set();
  /* The uuids of the user and assistant messages the conversation's programs printed, which the transcript keeps on
     their records too: none of those is another process's either (messagesAfter()). The program writes its transcript
     in batches, which can land seconds after it printed what they hold, so a record of a turn of its own can come after
     the end of that turn, which is as far as `known` reaches. The newest HEARD_KEPT. */
  const heard = new Set();
  const hear = (msg) => {
    if (!msg || (msg.type !== 'user' && msg.type !== 'assistant') || typeof msg.uuid !== 'string' || !msg.uuid) return;
    heard.delete(msg.uuid);
    heard.add(msg.uuid);
    if (heard.size > HEARD_KEPT) heard.delete(heard.values().next().value);
  };
  const write = (e) => {
    if (!proto) return false;
    wrote.delete(e.uuid);
    wrote.add(e.uuid);
    if (wrote.size > WROTE_KEPT) wrote.delete(wrote.values().next().value);
    /* A paste goes as text that the message lists in inline_pastes, as Claude Code's panel sends one. */
    const { content, pastes } = wireContentOf(e.blocks);
    const sent = proto.send({ type: 'user', message: { role: 'user', content }, ...(pastes.length ? { inline_pastes: pastes } : {}), parent_tool_use_id: null, session_id: id, uuid: e.uuid });
    /* The checkpoint kept while the program runs has the message once it is written (saveLive()). */
    if (sent) liveMust();
    return sent;
  };

  const onExit = (code, signal) => {
    const switched = !!switching && switching === proc;
    switching = null;
    releaseStale();
    const tail = stderrTail();
    const message = tail || `Claude Code exited${code !== null && code !== undefined ? ` with code ${code}` : ` on ${signal}`}.`;
    const pid = proc ? proc.pid : 0;
    proc = null;
    liveStop();
    if (proto) proto.close();
    proto = null;
    starting = null;
    /* The next process says again what it applies, maybe on another channel, and what it runs on in place of that. */
    applied = { ...applied, model: '', effort: '', ultracode: false, ultracodeAvailable: false };
    ranOn = '';
    /* The messages written to it that it did not take; the one the turn in progress was begun for, among them, goes on
       in that turn in the next process, the first time a process exits without taking it. */
    const untaken = [...inbox.values()].filter((e) => !e.taken && !e.withdrawn);
    for (const e of untaken) e.lost = (e.lost || 0) + 1;
    const c = current;
    const own = c && c.sent && !c.aborting ? untaken.find((e) => e.turn === c) : null;
    if (own && own.lost < 2 && !disposed && !suspended) { c.sent = false; c.again = own; } else failTurn(message, { code, signal, stderr: tail });
    for (const ev of mapper.processEnded()) emit(ev);
    if (rewound && !disposed && !suspended) { const file = transcript(); if (file) waitingPrompts(file); }
    if (switched) switchedWork(pid);
    /* Told directly: the listeners went with dispose() before the process exited. */
    if (handedOver) {
      handedOver = false;
      if (typeof opts.onWorkStopped === 'function') { try { opts.onWorkStopped(id, mapper.stoppedWork(), pid); } catch (_) { /* the engine's own */ } }
    }
    /* The turn's own message is gone from the inbox once its turn ended above. */
    const left = [...inbox.values()].filter((e) => !e.taken && !e.withdrawn);
    if (disposed) for (const e of left) withdraw(e, 'unsent');
    inbox.clear();
    if (queuedIds.size) { queuedIds.clear(); queueChanged(); }
    if (!disposed && !suspended) for (const e of left) deliver(e);
    noteLife();
  };

  const askPermission = (req, { requestId, signal }) => new Promise((resolve) => {
    const isQuestion = req.tool_name === 'AskUserQuestion';
    const isPlan = req.tool_name === PLAN_TOOL;
    /* The request and its settling carry the times they happen: a page drawn again later from the events counts the
       turn's waits for the user from them (chat/src/ui/view-model.js turnWaits). */
    const settled = (decision, choice) => (isQuestion ? { type: 'questionSettled', requestId, action: decision, at: now() }
      : { type: 'permissionSettled', requestId, decision, ...(choice ? { choice } : {}), at: now() });
    const askedAt = now();
    /* `again`: asked as the output is read again (takeOver()), a request the host before had not answered by its
       checkpoint; it may have answered it after (answeredBefore()). */
    pendingAsks.set(requestId, { req, resolve, settled, isQuestion, isPlan, again: muted });
    setStatus('waiting', isQuestion ? 'question' : isPlan ? 'plan' : 'permission', String(req.tool_name || ''), callSubject(req));
    signal.addEventListener('abort', () => {
      if (!pendingAsks.delete(requestId)) return;
      emit(settled(isQuestion ? 'cancel' : 'deny'));
      stillWaiting();
    });
    const toolId = req.tool_use_id ? String(req.tool_use_id) : undefined;
    if (isQuestion) {
      const form = questionForm(req.input);
      /* The second answer the panel's question card offers under Submit answer ("Yes, and don't ask again"), on the
         same terms as a permission request's (grantOffer()). The program suggests nothing to keep for this tool, so a
         card has it only for a request that brings suggestions. */
      const grant = grantOffer(req);
      emit({ type: 'question', requestId, message: form.message, schema: form.schema, toolId, ...(grant ? { grant } : {}), at: askedAt });
      return;
    }
    /* The program's ExitPlanMode call carries no input of its own; the plan is in this request's, so its card is put
       from here, under the id the call's own would have (mapper.js planOf()). */
    if (isPlan && toolId) { const plan = planOf(toolId, req.input, new Date().toISOString()); if (plan) emit(plan); }
    emit({ type: 'permission', requestId, request: isPlan ? planRequest(req) : withFileChange(permissionOf(req), req, { cwd }), toolId, at: askedAt });
  });

  /*
   * A prompt asked again as the output was read again (takeOver(): `again`) that the host before answered after its
   * last checkpoint, which is behind what that host did when it stopped without handing over: the program gave the
   * call its result, in `msg`, so it had the answer. The prompt is settled here as the result says (an error as a
   * denial or a cancelled question), its request dropped unanswered (protocol.js forget()), so that the conversation
   * does not wait for an answer the program no longer asks for.
   */
  const answeredBefore = (msg) => {
    if (!msg || msg.type !== 'user' || msg.isReplay || !pendingAsks.size || !msg.message || !Array.isArray(msg.message.content)) return;
    for (const b of msg.message.content) {
      if (!b || b.type !== 'tool_result' || typeof b.tool_use_id !== 'string') continue;
      for (const [rid, ask] of [...pendingAsks]) {
        if (!ask.again || String((ask.req && ask.req.tool_use_id) || '') !== b.tool_use_id) continue;
        pendingAsks.delete(rid);
        if (proto) proto.forget(rid);
        ask.resolve(undefined);
        say(`${id}: the ${ask.isQuestion ? 'question' : 'permission request'} ${rid} was answered by the host before, after its last checkpoint; its call has its result`);
        emit(ask.settled(b.is_error === true ? (ask.isQuestion ? 'cancel' : 'deny') : (ask.isQuestion ? 'accept' : 'allowOnce')));
        stillWaiting();
      }
    }
  };
  const settle = (requestId, decision, response, choice) => {
    const ask = pendingAsks.get(requestId);
    if (!ask) return false;
    pendingAsks.delete(requestId);
    if (proto && proto.openRequests().includes(String(requestId))) answering.add(String(requestId));
    ask.resolve(response);
    emit(ask.settled(decision, choice));
    stillWaiting();
    readCost();
    return true;
  };

  /*
   * While a reply is the newest, its line carries the panel's cost, and a call that waited for its answer gets the
   * count the program gives once it is answered, which by then has the reply that made the call. So the program is
   * asked for its figures when a request is answered, and the count is taken as what the turn has cost so far (mapper
   * costReport()) unless that turn has ended by the time it comes. It is taken as its line is read (the request's
   * onAnswer), in its place among the program's messages: the reply the program sends next, which may come in the same
   * read, is not yet on the page. Not with a claude.ai account, for which Claude Code's host does not read the
   * session's figures.
   */
  const readCost = () => {
    const turnId = mapper.turnId;
    if (!turnId || muted || replaying || !proto || proto.closed) return;
    const way = info && info.account ? methodOfAccount(info.account) : null;
    if (!way || way.method === 'claudeAi' || way.method === 'none') return;
    const took = (r) => {
      const s = r && typeof r === 'object' && r.session && typeof r.session === 'object' ? r.session : null;
      if (!s || muted) return;
      for (const ev of mapper.costReport(s.total_cost_usd, turnId)) {
        costHere = Math.round((costHere + ev.costUsd) * 1e6) / 1e6;
        turnCostRead = Math.round((turnCostRead + ev.costUsd) * 1e6) / 1e6;
        emit(ev);
      }
    };
    proto.request('get_usage', { skip_behaviors: true }, { timeout: 10000, onAnswer: took }).catch(() => { /* the turn's result has the cost */ });
  };


  /* The prompts of its session that program `pid` took up as it started, as its answer to initialize lists them
     (background.js listedJobs()), for mapper.js programStarted(). Null for an older program, which lists none, and for
     a list in a form not known here, which the log reports; the prompts are then read from the transcript. */
  const listedIn = (answer, pid) => {
    const crons = listedJobs(answer);
    if (crons.odd) say(`claude (pid ${pid}): its answer to initialize lists its session's scheduled prompts (work_in_flight.session_cron_list) in a form not known here (${crons.odd}); they are read from the transcript`);
    return crons.jobs;
  };

  /* The program's exit and its error output (begin(), takeOver()). An exit that comes while the conversation reads
     again a program it took on, muted, is taken once it goes on (goOn()). */
  const watch = (child) => {
    child.onExit((code, signal) => {
      logErrorOutput(child, '', true);
      const by = stopReasons.get(child);
      say(`claude (pid ${child.pid}) exited ${code !== null && code !== undefined ? `with code ${code}` : `on ${signal}`}${by ? `, stopped by the engine: ${by}` : ', not stopped by the engine'}`);
      if (opts.processes && Number.isInteger(child.pid)) opts.processes.ended(child.pid);
      if (proc !== child) { reviewIdle(); return; }
      if (muted) { exitLater = () => { if (proc === child) { onExit(code, signal); toldProcess(); } reviewIdle(); }; return; }
      onExit(code, signal);
      toldProcess();
      reviewIdle();
    });
    child.onErrorOutput((d) => { stderr = (stderr + d).slice(-STDERR_KEPT); logErrorOutput(child, d); });
  };
  /* The protocol over the program's input and output, the requests the program sends and the MCP servers of the
     engine's own (begin(), takeOver()); `offset` and `replay` as protocol.js takes them. Returns the hooks that
     initialize gives the program. */
  const wire = (child, { offset = 0, replay = null } = {}) => {
    answering.clear();
    let made = null;
    proto = made = createProtocol({
      output: child.output, input: child.input, offset, replay,
      /* The checkpoint kept while the program runs, due before the next line (saveLive()), once the protocol is steady;
         and once an answer of the program's request is written. */
      beforeLine: () => { if (liveOwed && proto === made) liveFlush(); },
      onServed: () => { if (liveOwed && proto === made) liveFlush(); },
      onDone: (rid) => { answering.delete(String(rid)); if (proto === made) liveMust(); },
      onMessage: (msg) => {
        if (askedStop && askedStop.child === child && !askedStop.work && answersCall(msg, askedStop.ids)) askedStop.kill(askedStop.form ? 'it gave a call its result' : 'it gave the call that waited its result');
        if (typeof opts.onMessage === 'function') { try { opts.onMessage(msg); } catch (_) { /* the engine's own */ } }
        hear(msg);
        if (msg.type === 'auth_status' && startClock) startClock.signingIn(msg.isAuthenticating === true);
        noteFastBackOn(msg);
        /* The organization's settings refused the model: the program runs on the one it names instead. */
        const refused = msg.type === 'system' && msg.subtype === 'informational' && msg.model_restriction && typeof msg.model_restriction === 'object' ? msg.model_restriction : null;
        if (refused) ranOnNow(refused.effective_model);
        if (msg.type === 'system' && msg.subtype === 'init') {
          filed = true;
          turnBegun = true;
          /* The session is the program's from now on: a conversation that followed the first channel keeps the one its
             program started on. */
          if (!channel && ranChannel) keep(ranChannel);
          const caps = Array.isArray(msg.capabilities) ? msg.capabilities : [];
          queueKnown = caps.includes('lifecycle_idle_v1');
          canSendNow = caps.includes('interrupt_send_now_v1');
          if (typeof msg.permissionMode === 'string') initMode = msg.permissionMode;
          if (initMode === 'bypassPermissions') bypassAgreed = true;
          if (pendingTitle) { const t = pendingTitle; pendingTitle = ''; proto.request('rename_session', { title: t, source: 'host', session_id: id }).catch(() => {}); }
        }
        /* The program says when it starts on a message it was sent; that one is in the turn from then on. */
        if (msg.type === 'command_lifecycle') {
          const e = inbox.get(String(msg.command_uuid || ''));
          /* The message a turn was begun for is that turn's, not one that waits: the program says it queued it before
             it starts on it, and the turn's end says what became of it. */
          const waits = !!e && !e.taken && !e.turn;
          if (waits && msg.state === 'queued' && !queuedIds.has(e.uuid)) { queuedIds.add(e.uuid); queueChanged(); }
          /* A message taken back (takeBack, or the program's own word) or dropped after an interrupt is not run: it is
             withdrawn, and its send() resolves with nothing. One a restart asks back goes to the next program
             (restartCarrying()). */
          if (waits && msg.state === 'cancelled') { if (e.asked) e.gaveBack = true; else withdraw(e, 'takenBack'); }
          else if (waits && msg.state === 'discarded') withdraw(e, 'discarded');
          else if (e && msg.state === 'started') { begun(e); takeUp(e, now()); }
          else if (e && !e.taken && (msg.state === 'completed' || msg.state === 'refused')) takeUp(e, now(), { joins: true });
          if (e && msg.state !== 'queued') unqueue(e.uuid);
          /* A timer or a wake-up that fires says so here (mapper.js). */
          for (const ev of mapper.feed(msg)) emit(ev);
          noteLife();
          return;
        }
        /* The model request the program makes names the messages it is for: it has started on them, the one the turn
           was begun for among them. */
        if (msg.type === 'system' && msg.subtype === 'status' && Array.isArray(msg.user_message_uuids)) {
          for (const u of msg.user_message_uuids) {
            const e = inbox.get(String(u));
            begun(e);
            if (e && e.turn && e.turn === current && !e.taken) take(e);
          }
        }
        /* A program whose init does not name the lifecycle says neither when it starts on a message nor, maybe, its
           replay: what it replies in the main thread answers the message the turn was begun for, which it took then.
           One that names it says so (started), and may reply first to something of its own (ownResult()). */
        if (current && !queueKnown && (msg.type === 'assistant' || msg.type === 'stream_event') && !msg.parent_tool_use_id) {
          const own = [...inbox.values()].find((e) => e.turn === current && !e.taken);
          if (own) take(own);
        }
        noteForeground(msg);
        answeredBefore(msg);
        const mine = msg.type === 'user' && msg.isReplay && !msg.isSynthetic ? replayed(msg) : null;
        const evs = mapper.feed(msg, { aside: ownResult(msg) }).map(savedModel);
        noteFast(msg);
        noteFigures(msg, evs);
        if (!mine) { for (const ev of evs) emit(ev); return; }
        /* The replay of a message sent here: it takes the message up, if its started has not; the message was given
           as it was written, so the replay's own userMessage is not. */
        const echo = evs.find((ev) => ev.type === 'userMessage');
        begun(mine);
        takeUp(mine, echo && echo.at);
        recorded(mine, msg);
        for (const ev of evs) if (ev.type !== 'userMessage') emit(ev);
      },
    });
    proto.handle('can_use_tool', askPermission);
    if (typeof opts.onProtocol === 'function') opts.onProtocol(proto);
    /* The editor's tools and any other MCP server of the engine's own (protocol.js serveMcp), which initialize names,
       with the hooks a server has (ide-tools.js: the problems an edit brings), which initialize gives the program and
       the program calls back with hook_callback. What a hook has for the page comes as an `other` event with the id
       of the tool call it is about (`detail.toolId`): the program's output does not carry a hook's context. The hooks
       of no server, opts.hooks() (extras.js: the snapshots that tell the files a command changed), go with them. */
    let hooks = null;
    const sets = [];
    if (typeof opts.mcpServers === 'function') {
      try {
        const servers = opts.mcpServers() || {};
        proto.serveMcp(servers);
        for (const s of Object.values(servers)) if (s && s.hooks) sets.push(s.hooks);
      } catch (_) { /* started without them */ }
    }
    if (typeof opts.hooks === 'function') {
      try { sets.push(...(opts.hooks() || [])); } catch (_) { /* started without them */ }
    }
    const hooked = sets.filter((h) => h && h.payload && typeof h.call === 'function');
    if (hooked.length) {
      hooks = {};
      for (const h of hooked) for (const [event, list] of Object.entries(h.payload)) hooks[event] = (hooks[event] || []).concat(list);
      proto.handle('hook_callback', (req, { signal }) => {
        const h = hooked.find((x) => typeof x.owns !== 'function' || x.owns(req.callback_id));
        const toolId = typeof req.tool_use_id === 'string' ? req.tool_use_id : '';
        const found = (ev) => emit({ ...ev, type: 'other', id: `${ev.kind}:${toolId || req.callback_id}`, detail: { ...(ev.detail || {}), toolId }, at: now() });
        return h ? h.call(req.callback_id, req.input || {}, { signal, found }) : { continue: true };
      });
    }
    return hooks;
  };

  const begin = async () => {
    /* A process an earlier window left goes on with its turn: this one starts after it, so that one process runs the
       conversation. */
    if (opts.processes) {
      let still = [], waited = false;
      try { still = await opts.processes.settle(id, { waiting: () => { waited = true; setStatus('working'); } }); } catch (_) { still = []; }
      /* The conversation was working for that process only: a start that no message asked for (a page that opens it)
         leaves it idle again, unless the turn that process ran is still being followed (followLeft()). */
      if (waited && !current && !leftTurn && conv.status === 'working') setStatus('idle');
      if (still.length) {
        throw Object.assign(new Error(`A Claude Code process that an earlier window started (pid ${still.join(', ')}) is still running this conversation's turn; it goes on there, and this tab can continue the conversation once it ends.`),
          { code: 'elsewhere', where: 'a Claude Code process an earlier window started', left: true });
      }
    }
    /* The channel it starts on (channel-pin.js startOn): one with a transcript, on a channel whose folder has it. */
    const ch = pin.startOn(channelsOf(), channel, { filed, home: lastHome, homeOf: homeOfChannel,
      has: (c) => !!sessions.transcriptOf(id, { cwd, env: { ...env, ...(c.env || {}) } }) });
    if (channel && ch.name !== channel) {
      say(`Claude Code: ${id} starts on the ${ch.name} channel, as its ${channel} channel ${channelsOf().some((c) => c.name === channel) ? 'keeps no transcript of it in its folder' : 'is no longer in the channels'}`);
    }
    if (channel) keep(ch);
    ranChannel = ch;
    const other = elsewhere(id);
    if (!other) openedHere = false;
    else if (!openedHere) {
      const where = whereOf(other);
      throw Object.assign(new Error(`This conversation is open in ${where}; close it there to continue it here.`), { code: 'elsewhere', where });
    } else say(`${id}: its program starts here though the conversation is open in ${whereOf(other)}: the user chose Open here anyway`);
    const own = ch.program ? '' : await program();
    const session = filed ? { resume: id, ...(rewound ? { at: rewound.at } : {}) } : { id };
    goesOnFromRewind = filed && !!rewound;
    /* --resume carries the session's cost on: the first result's total includes what the transcript last recorded. */
    if (filed && mapper.state.costSoFar === null) {
      const so = await sessions.costSoFar(transcript());
      if (typeof so === 'number') mapper.state.costSoFar = so;
    }
    costHere = mapper.state.costSoFar !== null ? mapper.state.costSoFar : 0;
    costAtStart = mapper.state.costSoFar;
    /* The folder's own settings only once Claude Code trusts the folder (trust.js startOf()). */
    let trust = null;
    try { trust = typeof opts.trust === 'function' ? opts.trust() : null; } catch (_) { trust = null; }
    const args = argsFor({ session, model, effort, permissionMode: mode, settingSources: trust ? trust.sources : '', thinking: thinkingOff ? 'off' : 'on' });
    const l = launchOf(ch, { program: own, args, baseEnv: { ...cleanEnv(env), [PANEL_SESSION_VAR]: id, ...((trust && trust.env) || {}) } });
    ranLaunch = launchKey(ch);
    relaunch = false;
    /* None found, or the one found cannot be run, is Claude Code not installed (launch.js notInstalledError); a program
       the channel names or the process wrapper that is not there is a setting to mend. */
    if (!l) throw notInstalledError();
    /* A program that is not there is said before a start (a spawn given in opts, for checks, starts what it is given). */
    const missing = opts.spawn ? '' : unusable(l.command);
    if (missing && ch.wrapper) throw Object.assign(new Error(wrapperMissing(l.command, ch.wrapperSetting)), { code: 'notFound' });
    if (missing && !ch.program) throw notInstalledError(`Claude Code could not be started: ${l.command} ${missing}. ${NOT_FOUND}`);
    if (missing) {
      /* A path that does not exist may be another machine's, brought here with the user settings (foreign-path.js). */
      const elsewhereNote = missing === 'does not exist' ? foreignNote(l.command) : '';
      throw Object.assign(new Error(`Claude Code could not be started: ${l.command} ${missing}. Set "program" in the ${ch.name} channel of the agentTower.chat.claude.channels setting to the path of the claude program, or remove it to use the one Agent Tower finds.${elsewhereNote ? ` ${elsewhereNote}` : ''}`),
        { code: 'notFound' });
    }
    stderr = '';
    started = l.command;
    let child;
    try { child = startLink(l, { cwd, spawn }); } catch (e) { throw Object.assign(new Error(`Claude Code could not be started: ${e.message}`), { code: 'spawn' }); }
    proc = child;
    runs++;
    toldProcess();
    { const f = ownTranscript(); procKnows = f ? sizeOf(f) : -1; }
    /* Recorded once the process has its pid, which a runner's child gets only after it started. */
    let recorded = false;
    /* The lines about the process name its pid alone; the one written here, once the pid is known, ties it to the
       conversation. */
    const record = () => {
      if (recorded || !Number.isInteger(child.pid)) return;
      recorded = true;
      say(`claude (pid ${child.pid}) runs ${conv.id}`);
      if (opts.processes) opts.processes.started(child.pid, id);
    };
    record();
    await new Promise((resolve, reject) => {
      let failed = false;
      child.onError((e) => {
        if (failed) return;
        failed = true;
        if (proc === child) { proc = null; if (proto) proto.close(); proto = null; toldProcess(); }
        reject(Object.assign(new Error(`Claude Code could not be started: ${e.message}`), { code: 'spawn' }));
      });
      watch(child);
      const hooks = wire(child);
      /* The clock for the program's answer, paused while the program says it is running its sign-in command. */
      const giveUp = new AbortController();
      const clock = notes.createStartClock({ limitMs: INIT_TIMEOUT_MS, graceMs: SIGN_IN_GRACE_MS,
        onExpire: () => giveUp.abort(new Error('Claude Code did not answer the initialize request in time.')) });
      startClock = clock;
      const clockDone = () => { clock.stop(); if (startClock === clock) startClock = null; };
      proto.request('initialize', { hooks, ...(trust && trust.workspaceTrust ? { workspaceTrust: trust.workspaceTrust } : {}),
        ...suggestionFields(),
        ...(typeof opts.initialize === 'function' ? opts.initialize() : {}) }, { timeout: 0, signal: giveUp.signal }).then((r) => {
        clockDone();
        info = r || {};
        tellSuggestions();
        if (Array.isArray(info.commands)) emit({ type: 'commands', commands: commandsOf(info.commands) });
        const def = Array.isArray(info.models) ? info.models.find((m) => m && m.value === 'default') : null;
        if (!model && def && def.resolvedModel) mapper.state.model = def.resolvedModel;
        const current = typeof info.current_permission_mode === 'string' && MODES.includes(info.current_permission_mode) ? info.current_permission_mode : '';
        /* A mode chosen here after the program's options were made is sent again; the program's own is the mode
           otherwise. */
        if (current === 'bypassPermissions') bypassAgreed = true;
        if (current && !mode) mode = current;
        else if (current && mode !== current) {
          const want = mode;
          proto.request('set_permission_mode', { mode: want }).catch(() => { if (mode === want) { mode = current; emit({ type: 'options', options: conv.options() }); } });
        }
        if (current) initMode = current;
        /* When the list differs from the one the pages have (listModels(), which until then gives only the aliases), or
           the models the account cannot use (unavailable_models) differ, the conversation emits modelsChanged so that
           the pages list the models again. */
        if (Array.isArray(info.models) && typeof opts.onModels === 'function') {
          let fresh = false;
          try { fresh = opts.onModels(info.models, Array.isArray(info.unavailable_models) ? info.unavailable_models : [], info.account) === true; } catch (_) { /* the start does not depend on it */ }
          if (fresh) emit({ type: 'modelsChanged' });
        }
        /* The default model's entry does not know a model the settings choose; the applied one does. Ultracode chosen
           here is a flag of the session, which a new process takes again. */
        const flags = ultracodeWanted === null ? Promise.resolve() : proto.request('apply_flag_settings', { settings: { ultracode: ultracodeWanted ? true : null } }).catch(() => {});
        /* A level picked while no program ran is saved as the default now (saveEffortDefault). */
        const later = effortDefaultLater;
        effortDefaultLater = '';
        const saved = later ? flags.then(() => saveEffortNow(proto, later)) : flags;
        return saved.then(() => readApplied()).then(() => {
          emit({ type: 'options', options: conv.options() });
          /* The first list of what it waits for, empty or with the durable timers it keeps, which it took up as it
             started, before any init message. */
          mapper.programStarted(id, cwd, { at: goesOnFromRewind && rewound ? rewound.at : '', listed: listedIn(info, child.pid) });
          emit(mapper.pendingNow());
          resolve();
        });
      }, (e) => {
        clockDone();
        if (failed) return;
        failed = true;
        /* A program that exits at once can close its output before its error output has been read: what it said is
           taken once it has exited (link.js reads both to their end first), or after EXIT_WAIT_MS. */
        let done = false;
        const fail = () => {
          if (done) return;
          done = true;
          /* No transcript of it in its channel's folder is said as Claude Code's panel says it (channel-pin.js). */
          const said = pin.resumeFailure(stderrTail() || e.message);
          /* A program older than the one the engine was checked with is often one that does not know its arguments. */
          /* Through a process wrapper, the version is that of the program it was given, not the wrapper's. */
          versionOf(ch.wrapper && ch.args[0] ? ch.args[0] : l.command).then((v) => startFailure(l.command, said, v), () => said)
            .then((m) => reject(Object.assign(new Error(m), { code: 'initialize' })));
          conv.stop('it did not answer initialize');
        };
        if (e && e.code === 'closed') {
          child.onExit(fail);
          const t = setTimeout(fail, EXIT_WAIT_MS);
          if (t.unref) t.unref();
        } else fail();
      });
    });
    record();
  };

  /* A process whose input was closed (stop(), dispose()) is not used again: the next start waits for it to exit and
     starts anew. */
  let ending = null;
  /* The process dispose() let go with a turn running, which finishes that turn and exits by itself. */
  let finishing = null;
  /* The process that dispose() ends because a permission prompt or an MCP server's form waited, or because it had work
     going with no turn to finish (stopAsked()): { child, ids, form, work, kill }, where `ids` are the calls that waited
     and kill(why) kills it once. askedExit is the promise that resolves once it has exited. */
  let askedStop = null;
  let askedExit = null;

  /*
   * A conversation no window shows (setShown(false), which the conversation host calls on each change of its state)
   * stops its program once it has had nothing to do for idleStopMs: no turn runs or waits to start, no message waits to
   * be written or taken up, no prompt, question or dialog waits for the user, no side question is asked, and the
   * program's latest `pending` list is empty (no command, monitor or subagent left running, no `claude --bg` session it
   * follows, no timer, loop or wake-up). Each of those coming back, and a window that shows it, stops the count; the
   * conversation stays as it is, and the next message resumes it in a program started anew. One never told is taken as
   * shown, as in a window, where it is never stopped so.
   */
  let shown = true;
  let idleTimer = null;
  /* The items of the latest `pending` event, and how many side questions are being asked. */
  let pendingList = [];
  let sideAsks = 0;
  /* Whether the program has nothing to do, which an engine's own stop waits for (the idle stop below, and the
     stop of a process its channel would now start otherwise, launchChanged()), so that it cuts off nothing. */
  const quietNow = (heldBack = false) => !disposed && !!proc && proc !== ending && !starting && !current && conv.status === 'idle'
    && !inbox.size && (heldBack || !unwritten.size) && !queuedIds.size && !pendingAsks.size && !otherWaits.size && !pendingList.length && !sideAsks && !openedNow();
  /* Whether the program said it started on something of its own whose turn has not shown yet (mapper.js opening).
     Once OPENING_HOLD_MS have passed with nothing since, it no longer counts. */
  const openedNow = () => {
    const at = typeof mapper.opening === 'function' ? Number(mapper.opening()) || 0 : 0;
    return at > 0 && now() - at < OPENING_HOLD_MS;
  };
  const idleNow = () => !shown && quietNow();
  const idleWords = () => `no window showed it for ${idleStopMs >= 60000 ? `${Math.round(idleStopMs / 60000)} min` : `${Math.round(idleStopMs / 1000)} s`} and it had nothing to do`;
  /* Starts the count when the conversation has become idle with no window, and stops it once it is not. */
  const reviewIdle = () => {
    const idle = idleNow();
    if (idle && !idleTimer) {
      idleTimer = setTimeout(() => { idleTimer = null; if (idleNow()) quietStop(idleWords()); }, idleStopMs);
      if (idleTimer.unref) idleTimer.unref();
    } else if (!idle && idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  };
  /* Whether a window shows the conversation now, as the conversation host tells it. */
  conv.setShown = (on) => { shown = !!on; reviewIdle(); };
  let relaunchTimer = null;
  /* Set while the program does not know what another process added to the transcript and still runs work of its own
   (catchUp()): { waiters }, the messages held back until it goes. */
  let stale = null;
  const releaseStale = () => { const s = stale; stale = null; if (s) for (const resolve of s.waiters.splice(0)) resolve(); if (waiting.size || waitNote) noteWait(); };
  /*
   * Whether a stale program can go now: no turn runs or starts, it has taken every message written to it, and no prompt,
   * question, dialog or side question waits for the user. Nothing else the program has pending keeps it running: some
   * of that never ends, and the conversation can neither take the turns another process added nor be written to until
   * the program goes. Its own scheduled prompts are kept in its transcript and the next program takes them up again;
   * what runs outside its process (detached commands, `claude --bg` sessions it follows) goes on; what ran in it
   * (background commands, monitors, subagents) ends with it. The program records that in the transcript, and the page
   * is told (switchedWork()).
   */
  const staleQuiet = () => !disposed && !!proc && proc !== ending && !starting && !current && conv.status === 'idle'
    && !inbox.size && !queuedIds.size && !pendingAsks.size && !otherWaits.size && !sideAsks && !openedNow();
  const relaunchNow = () => (relaunch || !!stale) && !muted && (stale ? staleQuiet() : quietNow());
  /* Stops the process that was to go: a stale one at once, letting the messages held back for the next
     program go; any other one only if its channel, as the settings of its own window now say (inOwnWindow()), no longer
     starts the program as it did, the host knows its window (windowUnknown()), and it would start the program from
     paths that are there. This runs from whatever last made the
     conversation idle, which can be another window's request or a program taken over from an earlier host, so it does
     not read the settings of the scope it runs in. */
  const relaunchGo = () => {
    if (stale) { relaunch = false; switching = proc; quietStop(STALE); releaseStale(); return; }
    relaunch = false;
    if (!proc || !ranLaunch) return;
    const ch = inOwnWindow(() => mine());
    if (launchKey(ch) === ranLaunch) { say(`claude (pid ${proc.pid}): kept: its channel starts the program as it did again`); return; }
    if (windowUnknown()) { say(`claude (pid ${proc.pid}): kept: its window is not known here, so the settings read are the machine's`); return; }
    const gone = missingStartPath(ch);
    if (gone) { say(`claude (pid ${proc.pid}): kept: its channel would now start the program with ${gone}, and ${gone} is not there`); return; }
    quietStop(RELAUNCH);
  };
  /* The process stopped as stale (relaunchGo(), switchNow()), until it has exited: its session's prompts stay for the
     next program, and onExit reports the work that ended with it. */
  let switching = null;
  /*
   * Why the messages not yet written are held, in the form of the sendWait event a page gets. Reason 'stale' means a
   * program that does not know the whole transcript has to go first; `waitsFor` is then 'turn', 'answer' (a prompt or
   * question waits for the user) or '' (the program is already on its way out), and `canSwitch` is set while
   * switchNow() can let it go at once. Reason 'elsewhere' means the conversation is open in another process, which
   * `where` names, until it is closed there; `openHere` is set once a message has waited HELD_NOTICE_MS for that, and
   * from then on openHereAnyway() can start the program here. Reason '' means no message waits. Each change is given
   * once, and whole histories end with the one in force (heldTail()).
   */
  function waitNow() {
    const list = [...waiting].filter((e) => !e.withdrawn && !e.shown);
    if (!list.length || suspended) return { type: 'sendWait', reason: '' };
    const left = list.find((e) => e.left);
    if (left) return { type: 'sendWait', reason: 'left', where: left.left, canSwitch: !!leftTurn && leftTurn.stays };
    const away = list.find((e) => e.away);
    if (away) return { type: 'sendWait', reason: 'elsewhere', where: away.away, ...(list.some((e) => e.away && e.offered) ? { openHere: true } : {}) };
    const busy = current ? 'turn' : pendingAsks.size || otherWaits.size || sideAsks ? 'answer' : '';
    return { type: 'sendWait', reason: 'stale', waitsFor: busy, canSwitch: !!stale && !!proc && proc !== ending && !!busy };
  }
  function noteWait() {
    const ev = waitNow();
    const key = JSON.stringify(ev);
    if (key === waitNote || (!waitNote && !ev.reason)) return;
    waitNote = ev.reason ? key : '';
    if (ev.reason) say(`${id}: ${waiting.size} message(s) wait to be written: ${ev.reason === 'left' ? `the conversation goes on in ${ev.where}, which has to be stopped first` : ev.reason === 'elsewhere' ? `the conversation is open in ${ev.where}` : ev.waitsFor ? `the stale program's ${ev.waitsFor === 'turn' ? 'turn' : 'prompt for the user'} has to end first` : 'the stale program is going'}`);
    emit({ ...ev, at: now() });
  }
  /* Where another process has the conversation open, in the words of the page's line. */
  const whereOf = (other) => (other.machine ? 'a Claude Code process on another machine that shares this home folder' : other.entrypoint === 'claude-vscode' ? 'Claude Code\'s panel'
    : other.entrypoint === 'cli' ? 'a terminal' : 'another Claude Code process');
  /* Resolves when it is time to check again whether another process has the conversation open: after ELSEWHERE_LOOK_MS,
     or as the processes that have conversations open change (catchUp()), or at once when message `e` is taken back
     (e.wake). */
  const lookers = new Set();
  const lookAgain = (e) => new Promise((resolve) => {
    const done = () => { clearTimeout(t); lookers.delete(done); e.wake = null; resolve(); };
    const t = setTimeout(done, elsewhereLook);
    if (t.unref) t.unref();
    lookers.add(done);
    e.wake = done;
  });
  /* Set once the user chooses Open here anyway (openHereAnyway()), and cleared when a start finds no other process has
     the conversation open. While it is set, the program starts here even though another process has the conversation
     open, as Claude Code's panel opens a session held elsewhere once its user chooses to. */
  let openedHere = false;
  /* Message `e` waits for another process `where`. HELD_NOTICE_MS after the first such wait, the line over the message
     offers Open here anyway (`e.offered`), except for a program an earlier window left (`offer` false). The timer sets
     the mark itself instead of the wait being measured again, since a timer may fire a millisecond early by the
     clock. */
  const awayFrom = (e, where, offer = true) => {
    if (e.away !== where) { e.away = where; noteWait(); }
    if (!offer || e.awaySince > 0) return;
    const since = now();
    e.awaySince = since;
    const t = setTimeout(() => { if (e.awaySince === since && e.away && !e.withdrawn && !e.shown) { e.offered = true; noteWait(); } }, heldNotice);
    if (t.unref) t.unref();
  };
  /* Puts message `e` among the waiting ones, so that a page that attaches later shows it at the end of its log. From
     then on the queue lists it, so that the page offers Remove from queue for it. */
  const hold = (e) => {
    const added = !waiting.has(e);
    waiting.add(e);
    if (!e.held) { e.waits = true; emit(shownMessage(e, now(), true)); }
    if (added) queueChanged();
    noteWait();
  };
  /* Message `e` no longer waits to be written. */
  const unwait = (e) => { if (waiting.delete(e)) queueChanged(); };
  /*
   * Takes back message `e`, which was shown as held while it waits to be written (takeBack()). The message is not
   * written and its send() resolves with nothing, as Claude Code's panel drops a queued message its user removes. Its
   * wait ends at once.
   */
  const takeBackWaiting = (e) => {
    if (e.withdrawn || e.shown || !e.held || suspended) return false;
    waiting.delete(e);
    withdraw(e, 'takenBack');
    queueChanged();
    noteWait();
    if (typeof e.wake === 'function') e.wake();
    return true;
  };
  /*
   * Waits until message `e` can be written. It cannot while a stale program has not gone (staleQuiet()), nor while
   * records the running program has not printed are still being looked at (settleStale()), nor, when no
   * program runs here, while another process has the conversation open, which would refuse the program's start. A
   * program that runs here goes stale once that process writes to the transcript (catchUp()), even while it keeps the
   * conversation open, so the two never both write it. Once that process has let it go, or the user chose Open here
   * anyway (openHereAnyway()), the turns that process added are given before the message is written. False when,
   * meanwhile, the message was withdrawn or the conversation was closed or suspended.
   */
  const waitToWrite = async (e) => {
    let away = false;
    for (;;) {
      if (e.withdrawn || suspended || disposed) { unwait(e); noteWait(); return false; }
      /* The program's start for this message was refused because another process has the conversation open: the
         message waits until lookAgain() resolves before it tries again. */
      if (e.refused) {
        const where = e.refused;
        e.refused = '';
        awayFrom(e, where, !e.refusedLeft);
        hold(e);
        away = true;
        await lookAgain(e);
        continue;
      }
      if (stale && proc && proc !== ending) {
        hold(e);
        reviewRelaunch();
        await new Promise((resolve) => { e.wake = resolve; stale.waiters.push(resolve); });
        e.wake = null;
        continue;
      }
      /* Records the running program has not printed are being looked at again (settleStale()): the message waits for
         that look, so that a program that turns out not to know what another process wrote never takes it, and one
         that printed them meanwhile takes it as before. */
      if (staleLook && proc && proc !== ending) {
        await new Promise((resolve) => { e.wake = resolve; lookWaiters.push(resolve); });
        e.wake = null;
        continue;
      }
      /* Another process that has the conversation open matters when the message would start a program here: the start
         would be refused. A program that runs here and knows the whole transcript takes it as it is. */
      const starts = !proc || proc === ending || !proto || proto.closed;
      let other = null;
      if (starts) { try { other = elsewhere(id); } catch (_) { other = null; } }
      if (starts && !other) openedHere = false;
      if (other && !openedHere) {
        awayFrom(e, whereOf(other));
        hold(e);
        away = true;
        await lookAgain(e);
        continue;
      }
      if (away) {
        away = false;
        e.away = null;
        e.awaySince = 0;
        e.offered = false;
        noteWait();
        try { await conv.catchUp(); } catch (_) { /* given with the next look */ }
        continue;
      }
      break;
    }
    unwait(e);
    /* The pages saw the message as held while it waited. deliver() shows it as held again when it writes the message
       into a turn, as it does for every message. */
    if (e.waits) { e.waits = false; e.reheld = true; }
    noteWait();
    return true;
  };
  const reviewRelaunch = () => {
    if (relaunchNow()) {
      if (relaunchTimer) return;
      /* Looked at again after each wait, as nothing else may come to say that a program that started on something
         gave up on it. */
      const look = () => {
        relaunchTimer = null;
        if (relaunchNow()) { relaunchGo(); return; }
        if ((relaunch || stale) && !disposed && proc && proc !== ending) {
          relaunchTimer = setTimeout(look, relaunchSettleMs);
          if (relaunchTimer.unref) relaunchTimer.unref();
        }
      };
      relaunchTimer = setTimeout(look, relaunchSettleMs);
      if (relaunchTimer.unref) relaunchTimer.unref();
    } else if (relaunchTimer) {
      clearTimeout(relaunchTimer);
      relaunchTimer = null;
    }
  };

  conv.start = () => {
    if (proc && !starting && proc !== ending) return Promise.resolve();
    if (!starting) {
      starting = (async () => {
        const old = proc;
        if (old && old === ending) await new Promise((resolve) => old.onExit(() => resolve()));
        return begin();
      })().finally(() => { starting = null; reviewIdle(); });
      reviewIdle();
    }
    return starting;
  };

  conv.on = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
  /* An event of the engine's own parts (extras.js), sent as the conversation's. */
  conv.emitOwn = (ev) => emit(ev);

  /* What a turn whose program could not start ends with: notInstalled, naming the engine, for a program that is not
     installed (launch.js notInstalledError), in the error's words; else what the program said, when that names a cause
     such as signing in, else notStarted, since no model was asked anything. */
  const notStartedOf = (err) => {
    if (err && err.notInstalled === true) return { kind: 'notInstalled', notInstalled: true, engine: 'claude', message: err.message };
    const said = errorOf({ result: err.message });
    return err.code === 'elsewhere' ? { kind: 'permission', message: err.message } : said.kind === 'unavailable' ? { kind: 'notStarted', message: err.message } : said;
  };

  /*
   * Writes message `e`, the one the turn in progress was begun for, to the next process: the one it was written to
   * exited before taking it. The turn goes on, neither begun nor given the message again. A program that cannot start
   * ends the turn as a first start does, the message staying above what went wrong; a turn stopped meanwhile (abort())
   * or let go of (dispose()) ends as stopped. In each, the message is not written.
   */
  const resume = async (e) => {
    const c = current;
    try {
      try { await conv.start(); } catch (err) {
        if (suspended || current !== c) return;
        unwritten.delete(e);
        mapper.startTurn('');
        emit({ type: 'turnEnd', turnId: c.turnId, reason: 'error', at: now(), error: notStartedOf(err) });
        return;
      }
      if (suspended || current !== c) return;
      if (e.withdrawn || c.aborting) {
        unwritten.delete(e);
        clearTimeout(c.stopTimer);
        mapper.startTurn('');
        emit({ type: 'turnEnd', turnId: c.turnId, reason: 'aborted', at: now() });
        if (disposed && proc && proc !== ending && !turnGoesOn()) conv.stop('the conversation was closed');
        return;
      }
      inbox.set(e.uuid, e);
      c.sent = true;
      if (!proto || proto.closed || !write(e)) { withdraw(e, 'unsent', false); failTurn('Claude Code is not running.'); return; }
      unwritten.delete(e);
      askTitle(e);
    } finally {
      c.again = null;
    }
  };

  /*
   * Writes a message: into the turn in progress, or while the program has messages it has not taken yet, at once (they
   * begin the program's next turn); else it begins a turn here, starting the program first if it does not run. One a
   * restart took back (`first`, restartCarrying()) is written at once, ahead of the messages that wait, and the promise
   * returned settles once it is.
   */
  const deliver = (e, first = false) => {
    unwritten.add(e);
    /* A message sent while an earlier one waits to be written, or while a stale program has not gone, waits too. It is
       shown as held at once, so that it can be taken back as well. */
    if (!e.withdrawn && !suspended && ([...waiting].some((x) => !x.withdrawn && !x.shown) || (!!stale && !!proc && proc !== ending))) hold(e);
    const enqueue = () => { queue = queue.then(run, run).then(() => {}, () => {}); };
    reviewIdle();
    const run = async () => {
      /* A message withdrawn before its turn to be written (dispose()) is not written, nor is any once the conversation
         was left running (leaveRunning()). */
      if (e.withdrawn || suspended) return;
      /* A program an earlier window left goes on with its turn: the message begins a turn here once it has exited and
         that turn has ended (followLeft()). One that stays does not end by itself: the message is held at once, with
         the line that names that program and offers Switch now (waitNow()). */
      while (leftTurn) {
        const t = leftTurn;
        if (t.stays && !e.withdrawn) { e.left = leftWhere(); hold(e); }
        await t.done;
      }
      if (e.left) { e.left = ''; unwait(e); noteWait(); }
      if (e.withdrawn || suspended) return;
      if (!(await waitToWrite(e))) return;
      for (;;) {
        /* While the program is restarted with the messages it had not taken up (restartCarrying()), the message waits:
           those go to the next program first. */
        while (carrying && !first) await carrying;
        /* A program whose input was closed finishes the turn it is in and exits, and one whose output has ended is
           going: the message goes to the next one. One whose output ended is waited for EXIT_WAIT_MS at most. */
        const old = proc;
        if (old && old === ending) await new Promise((resolve) => old.onExit(() => resolve()));
        else if (old && proto && proto.closed) {
          await new Promise((resolve) => {
            const t = setTimeout(resolve, EXIT_WAIT_MS);
            if (t.unref) t.unref();
            old.onExit(() => { clearTimeout(t); resolve(); });
          });
        }
        if (e.withdrawn || suspended) return;
        if (!carrying || first) break;
      }
      /* The message of the turn in progress, which the program exited before taking, goes to the next process in that
         turn; one sent before that exit and not written yet follows it. */
      if (current && current.again === e) { await resume(e); return; }
      if (current && current.again) { enqueue(); return; }
      if (proto && !proto.closed && proc !== ending && (current ? current.sent : [...inbox.values()].some((x) => !x.taken))) {
        inbox.set(e.uuid, e);
        /* Given held once, as it is first written: before the write, since what the program says of it can come at once.
           When the program is gone, its exit sends the message again. */
        if (!e.held || e.reheld) { e.reheld = false; emit(shownMessage(e, e.heldAt || now(), true)); }
        if (write(e)) { unwritten.delete(e); askTitle(e); }
        return;
      }
      const turnId = turnOf(e);
      const c = { turnId, waiters: [e.finish], aborting: false, stopTimer: null, sent: false, announce: null, opener: e, begun: false };
      current = c;
      mapper.startTurn(turnId);
      /* A turn that has to start the program begins once the program has said which model and effort it runs with,
         so that its reply names them; one whose program is slow to answer begins without, after ANNOUNCE_WAIT_MS. */
      const at = now();
      let timer = null;
      c.announce = () => {
        if (!c.announce) return;
        c.announce = null;
        clearTimeout(timer);
        emit({ type: 'turnStart', turnId, at, modelId: conv.getModel() || undefined, effort: effortNow() || undefined, ...(e.notice ? { unsolicited: true } : {}) });
      };
      if (proc && !starting) c.announce();
      else {
        setStatus('working');
        timer = setTimeout(() => { if (c.announce) c.announce(); }, ANNOUNCE_WAIT_MS);
        if (timer.unref) timer.unref();
      }
      try { await conv.start(); } catch (err) {
        if (suspended) return;
        /* Another process took the conversation up while it started: the message waits again (waitToWrite()), its turn
           gone, rather than being refused. */
        if (err && err.code === 'elsewhere' && current === c && !e.withdrawn && !disposed) {
          c.waiters = [];
          mapper.startTurn('');
          current = null;
          if (c.announce) { c.announce = null; clearTimeout(timer); setStatus('idle'); } else emit({ type: 'turnEnd', turnId, reason: 'aborted', at: now() });
          say(`${id}: a message waits again: ${err.message}`);
          e.refused = String(err.where || 'another Claude Code process');
          /* A program an earlier window left belongs to this extension, and Open here anyway does not start a program
             past it. */
          e.refusedLeft = err.left === true;
          deliver(e);
          return;
        }
        if (c.announce) c.announce();
        /* The message never reached the program: withdrawn as unsent; its send() resolves with the turn's end. */
        withdraw(e, 'unsent', false);
        mapper.startTurn('');
        /* The program could not start, or quit before it was ready. */
        emit({ type: 'turnEnd', turnId, reason: 'error', at: now(), error: notStartedOf(err) });
        return;
      }
      /* Let go while the program started (dispose()): the turn begun for the message ends, shown or not, and a program
         started for nothing else stops. */
      if (e.withdrawn) {
        if (current === c) {
          mapper.startTurn('');
          if (c.announce) { c.announce = null; clearTimeout(timer); current = null; } else emit({ type: 'turnEnd', turnId, reason: 'aborted', at: now() });
        }
        if (disposed && proc && proc !== ending && !turnGoesOn()) conv.stop(closedWhy);
        return;
      }
      if (suspended) return;
      if (c.announce) c.announce();
      /* The turn begun for it ended while the program started (abort()): it is not written. */
      if (current !== c) { withdraw(e, 'unsent'); return; }
      /* In the turn from now on; the program's, once it says it started on it or replays it (takeUp()). */
      e.turn = c;
      inbox.set(e.uuid, e);
      c.sent = true;
      /* Given as it is written, before the write, since what the program says of it can come at once; a program whose
         input is closed by then does not get it. */
      if (!proto || proto.closed) { withdraw(e, 'unsent', false); failTurn('Claude Code is not running.'); return; }
      emit(shownMessage(e));
      if (!write(e)) { withdraw(e, 'unsent', false); failTurn('Claude Code is not running.'); return; }
      unwritten.delete(e);
      askTitle(e);
    };
    if (first) return run();
    enqueue();
    return undefined;
  };

  /*
   * The editor's file a message takes by itself (`opened`, contentOf()) goes with it only when it differs from the one
   * the conversation sent last, or while the message that last took it waits in the program's queue, where it can
   * still be taken back, as Claude Code's own panel sends it; a slash command takes none. `extra` without the one that
   * does not go, and the key of the one that does (null for none).
   */
  let ideSent = '';
  /* The message that last took the editor's file. */
  let ideCarrier = null;
  const withIde = (text, extra) => {
    const ex = Array.isArray(extra) ? { images: extra } : extra || {};
    const files = Array.isArray(ex.files) ? ex.files : [];
    const opened = files.filter((f) => f && f.opened === true && typeof f.path === 'string' && f.path);
    if (!opened.length) return { extra: ex, ide: null };
    const f = opened[0];
    const rest = files.filter((x) => !opened.includes(x));
    const key = JSON.stringify([f.path, f.startLine || 0, f.endLine || 0, typeof f.text === 'string' ? f.text : null]);
    const waits = !!ideCarrier && !ideCarrier.taken && queuedIds.has(ideCarrier.uuid);
    if (/^\s*\//.test(String(text || '')) || (key === ideSent && !waits)) return { extra: { ...ex, files: rest }, ide: null };
    ideSent = key;
    return { extra: { ...ex, files: [f, ...rest] }, ide: key };
  };
  /* The message that last took the editor's file did not reach the program, or was taken back: the next message takes
     it again. */
  const ideLost = (e) => { if (e && e === ideCarrier) { ideSent = ''; ideCarrier = null; } };

  conv.send = (text, extra) => new Promise((finish) => {
    if (earlierAsked.size) putEarlierAway('cancel');
    const { extra: ex, ide } = withIde(text, extra);
    const { blocks, attachments, shown } = contentOf(text, ex, { cwd });
    /* `/model` and `/effort` are read as the command only when no image, file or document goes with them. */
    const alone = !((ex.images && ex.images.length) || (ex.files && ex.files.length) || (ex.documents && ex.documents.length));
    if (/^\s*\/model\s+\S+\s*$/.test(String(text || '')) && alone) modelCommand = true;
    const e = { uuid: crypto.randomUUID(), blocks, text: shown, attachments, finish, taken: false, shown: false, sent: { text, extra } };
    /* `/effort <words>`: the turn that takes it reads back the effort it leaves (afterEffortCommand()). */
    const effortTyped = /^\s*\/effort\s+(\S[^\n]*?)\s*$/.exec(String(text || ''));
    if (effortTyped && alone) e.effortCommand = effortTyped[1];
    if (ide) ideCarrier = e;
    deliver(e);
  });

  /*
   * Sends `text`, a notice of the engine's own that begins with NOTICE_HEAD (notices.js), as send() does: a turn it
   * begins is `unsolicited`, and its userMessage `synthetic`, since the user did not send it. Resolves with the turn's
   * end.
   */
  conv.sendNotice = (text) => new Promise((finish) => {
    const { blocks, attachments } = contentOf(text);
    deliver({ uuid: crypto.randomUUID(), blocks, text: userText(blocks), attachments, finish, taken: false, shown: false, notice: true });
  });

  /* The messages the program keeps queued: [{ messageId, text, attachments }], in the order sent. */
  conv.queued = () => [...queuedIds].map((uuid) => inbox.get(uuid)).filter(Boolean).map((e) => ({ messageId: e.uuid, text: e.text, attachments: e.attachments.slice() }));
  /* Takes queued message `messageId` back before the program starts on it, or one that waits to be written at all
     (waitToWrite()); false when it has started or is neither. */
  conv.takeBack = async (messageId) => {
    /* One a restart took back for the next program, which no program has now, is withdrawn here. */
    const back = [...carried].find((x) => x.uuid === String(messageId || '') && x.back && inbox.get(x.uuid) !== x);
    if (back) { if (back.withdrawn || back.shown || suspended) return false; withdraw(back, 'takenBack'); return true; }
    const w = [...waiting].find((x) => x.uuid === String(messageId || ''));
    if (w) return takeBackWaiting(w);
    const e = inbox.get(String(messageId || ''));
    if (!e || e.taken || !queuedIds.has(e.uuid) || !proto || proto.closed) return false;
    let r;
    try { r = await proto.request('cancel_async_message', { message_uuid: e.uuid }, { timeout: STOP_WAIT_MS }); } catch (_) { return false; }
    if (!r || r.cancelled !== true) return false;
    /* Withdrawn once: the program may have said so already (command_lifecycle cancelled). */
    if (!e.taken) withdraw(e, 'takenBack');
    unqueue(e.uuid);
    return true;
  };
  /* Has the program stop the turn it runs and start on queued message `messageId`; false when it cannot or there is
     nothing of it waiting. */
  conv.sendNow = async (messageId) => {
    const e = inbox.get(String(messageId || ''));
    if (!e || e.taken || !queuedIds.has(e.uuid) || !canSendNow || !proto || proto.closed) return false;
    const c = current;
    let r;
    try { r = await proto.request('interrupt', { send_now: true, message_uuid: e.uuid }, { timeout: STOP_WAIT_MS }); } catch (_) { return false; }
    const done = !!r && r.send_now !== undefined && r.send_now !== 'nothing_waiting';
    /* The turn the program stopped for it ends as stopped, not as failed. */
    if (done && r.send_now === 'stopped' && c && current === c) { c.aborting = true; mapper.interrupted(); }
    return done;
  };
  /* Whether the program keeps messages queued that takeBack() and sendNow() can act on, as its init says. */
  conv.queueActions = () => ({ takeBack: queueKnown, sendNow: queueKnown && canSendNow });
  /*
   * Restarts the program with the messages sent to it that it has not taken up (extras.js restartProgram()):
   * `restart()` ends the program and starts the next. Each of those messages is first taken back from the program
   * (cancel_async_message, as takeBack() takes one back), the newest first, so that the program runs none of them as it
   * ends. Each stays held and listed in the queue meanwhile, takeBack() withdraws it, and its send() goes on. Once
   * `restart()` has settled they are written, in the order sent, to the program that then runs, and only then any
   * message sent meanwhile, which waits for them. One the program takes up meanwhile is in the turn `restart()` stops.
   * Resolves with true once `restart()` has; false, without calling it, when the program cannot give one back: its init
   * does not say it keeps a queue, it does not say it queued one within STOP_WAIT_MS, or it keeps one it has not started
   * on. The ones it gave back by then are written to it again, so that it holds them all in the order sent. A program
   * whose input has closed is asked for nothing: its exit sends what it did not take to the next one.
   */
  conv.restartCarrying = async (restart) => {
    while (carrying) await carrying;
    let open = () => {};
    carrying = new Promise((resolve) => { open = resolve; });
    /* The ones given back come first among the messages not written (unsent()), in the order sent. */
    const backFirst = () => {
      const back = [...carried].filter((e) => e.back && !e.withdrawn);
      const rest = [...unwritten].filter((e) => !back.includes(e));
      unwritten.clear();
      for (const e of [...back, ...rest]) unwritten.add(e);
    };
    try {
      const untaken = () => [...inbox.values()].filter((e) => !e.taken && !e.withdrawn && !(current && e.turn === current));
      const live = () => !!proto && !proto.closed && !!proc && proc !== ending;
      if (untaken().length && live()) {
        if (!queueKnown) return false;
        await untilLife(() => !live() || untaken().every((e) => queuedIds.has(e.uuid)), STOP_WAIT_MS);
        const list = live() ? untaken() : [];
        if (list.some((e) => !queuedIds.has(e.uuid))) return false;
        for (const e of list) carried.add(e);
        for (const e of [...list].reverse()) {
          if (e.taken || e.withdrawn) { carried.delete(e); continue; }
          e.asked = true;
          let r = null;
          try { r = await proto.request('cancel_async_message', { message_uuid: e.uuid }, { timeout: STOP_WAIT_MS }); } catch (_) { r = null; }
          e.asked = false;
          const gave = (!!r && r.cancelled === true) || e.gaveBack === true;
          e.gaveBack = false;
          if (gave && !e.taken && !e.withdrawn) {
            /* No program has it now: it is among the messages not written, and the queue lists it from `carried`. */
            e.back = true;
            if (inbox.get(e.uuid) === e) inbox.delete(e.uuid);
            queuedIds.delete(e.uuid);
            unwritten.add(e);
            backFirst();
            continue;
          }
          carried.delete(e);
          if (e.taken || e.withdrawn) continue;
          return false;
        }
      }
      await restart();
      return true;
    } finally {
      for (const e of [...carried]) {
        if (!e.back || e.withdrawn || disposed || suspended) continue;
        try { await deliver(e, true); } catch (_) { /* its turn says what went wrong */ }
      }
      for (const e of carried) e.back = false;
      carried.clear();
      carrying = null;
      open();
      reviewIdle();
    }
  };

  conv.abort = () => {
    /* The turn a program an earlier window left goes on with: that program is stopped (followLeft()). */
    if (leftTurn) { leftTurn.stop(); return; }
    if (!current) return;
    /* A turn stopped before it began still begins, so that its end has a turn to end. */
    if (current.announce) current.announce();
    current.aborting = true;
    mapper.interrupted();
    /* A request still waiting is left to the program, as Claude Code's panel leaves it: the program withdraws the
       requests the interrupt makes needless (control_cancel_request), and askPermission settles each one as the
       program withdraws it; one it still wants, such as a background subagent's, keeps waiting for the user. */
    const c = current;
    if (proto) proto.request('interrupt', {}, { timeout: STOP_WAIT_MS }).catch(() => {});
    /* The program may end the turn before the request returns. */
    if (current !== c) return;
    c.stopTimer = setTimeout(() => {
      if (current !== c) return;
      const turnId = mapper.turnId || c.turnId;
      mapper.startTurn('');
      emit({ type: 'turnEnd', turnId, reason: 'aborted', at: now() });
      conv.stop(`its turn had not stopped ${STOP_WAIT_MS / 1000} s after it was interrupted`);
    }, STOP_WAIT_MS);
  };

  conv.setModel = async (m) => {
    const next = modelName(m);
    if (!next) return;
    picking += 1;
    try {
      if (proto && !proto.closed) {
        await proto.request('set_model', { model: next }).catch((e) => {
          /* If the organization's settings refuse the model, the program keeps running on the model its error names. */
          if (e && e.code === 'restricted_by_org') ranOnNow(e.model);
          throw new Error(e.message);
        });
        /* A turn the program begins by itself before its next init, for a scheduled prompt for instance, runs on this
           model. */
        mapper.switchedTo(next);
      }
      ranOn = '';
      if (next !== model) undoTo = model;
      model = next;
      /* The new model may apply a different effort and have a different context window. */
      await readApplied();
      readWindow();
      emit({ type: 'options', options: conv.options() });
    } finally { picking -= 1; }
  };
  /* The program's sign-in command now (program-notes.js authStatusOf()): { state: 'running', output, error },
     { state: 'failed', error, source } or { state: '' }. */
  conv.authStatus = () => ({ ...signIn });

  conv.getModel = () => {
    const m = ranOn || model || mapper.state.model;
    return m ? `${PROVIDER}/${m}` : '';
  };
  /* The model the conversation runs on as its turns' [1m] mark goes by (pickNow()): unlike getModel(), it names the
     model its settings start it with, mark and all, which the program's own names leave out. */
  conv.pickedModel = () => modelName(pickNow());
  /* The model the conversation's model list checks, as Claude Code's panel checks it: the one chosen here, kept for it
     or started with, else the one its settings name, else the program's Default; as `claude/<model>`. Unlike
     getModel(), Default stays Default when the model it resolves to has a row of its own in the list. Before a program
     has said, the settings are read once (a folder Claude Code does not trust has its own unread). */
  const namedBySettings = () => {
    if (settingsNamed === null) {
      let projectOk = true;
      try { projectOk = typeof opts.projectTrusted !== 'function' || opts.projectTrusted() !== false; } catch (_) { projectOk = true; }
      settingsNamed = settingsModel(projectOk ? cwd : '', sessions.homeOf(here()));
    }
    return settingsNamed;
  };
  conv.modelSelection = () => {
    if (model) return `${PROVIDER}/${model}`;
    return `${PROVIDER}/${namedBySettings() || 'default'}`;
  };
  /* The model the settings name, else Default, as `claude/<model>`: the row Claude Code's panel keeps out of its model
     menu's More models fold, with the one it checks, whatever was chosen here. */
  conv.savedModel = () => `${PROVIDER}/${namedBySettings() || 'default'}`;
  /* A key naming the run of the program that holds the conversation's choice of model (modelSelection()). There is one
     while a program runs and the choice is the conversation's own, a model chosen here, kept for it or started with, or
     the settings' once a program has begun a turn on it, as Claude Code's panel holds a pick that is no longer
     provisional; '' while no program runs or the choice is still the settings' alone. Another run gives another key, so
     a page's model list keeps the row of the choice only while the program it was made on runs (chat-panel.js
     postModels). */
  conv.pickHeldBy = () => (proc && (model || turnBegun) ? `${proc.pid || 0}:${runs}` : '');

  conv.options = () => {
    const models = info && Array.isArray(info.models) ? info.models : [];
    const shownModel = ranOn || model;
    const now_ = models.find((x) => x && (x.value === shownModel || x.resolvedModel === (shownModel || mapper.state.model))) || models.find((x) => x && x.value === 'default');
    const out = [];
    const chans = channelsOf();
    if (chans.length > 1) out.push({ id: 'channel', name: 'Channel', value: mine().name, values: chans.map((c) => ({ value: c.name, name: c.name })) });
    /* As Claude Code's own panel shows an effort: for a listed model that says it takes one (supportsEffort true), none
       for one that says it does not or leaves the field out; before the program has listed its models, all the levels. */
    if (!now_ || now_.supportsEffort === true) {
      const levels = now_ && Array.isArray(now_.supportedEffortLevels) ? now_.supportedEffortLevels.filter((e) => EFFORTS.includes(e)) : EFFORTS.slice();
      /* As Claude Code's own panel offers them: the levels, the one chosen here or else the one the program applies
         from its settings lit; while no program runs, the one a program last applied to the model. Until a program has
         said which it applies, with none chosen, the effort is Auto, a value of its own that goes once the program says.
         Choosing '' still clears a level chosen here. */
      const value = effort || applied.effort || (proto && !proto.closed ? '' : appliedEfforts.get(effortKey()) || '');
      const values = levels.map((e) => ({ value: e, name: EFFORT_NAMES[e] }));
      if (value && !levels.includes(value)) values.push({ value, name: EFFORT_NAMES[value] || value });
      /* `pending` while that Auto stands only because no program has said yet: the running one has not answered
         get_settings (readApplied()), or, while none runs, none has said for this model, as before the first start.
         The page's model button keeps the words it last showed meanwhile, as Claude Code's panel keeps its pill's
         (media/claude-start-pills.js heldEffort). */
      const said = proto && !proto.closed ? appliedBy === proto : appliedEfforts.has(effortKey());
      const unsaid = !value && !said;
      out.push({ id: 'effort', name: 'Effort', value, values: value ? values : [{ value: '', name: EFFORT_UNSET }, ...values], ...(unsaid ? { pending: true } : {}) });
    }
    /* Before the program has said, the mode its settings start it in (settingsModeNow()). A mode picked is shown from
       the pick on, before the program has answered it (modeAsked). */
    const named = (modeAsked && modeAsked.value) || mode || initMode;
    const shown = named || settingsModeNow() || 'default';
    /* As Claude Code's mode menu and Shift+Tab go through them: Don't ask only while the conversation is in it, Auto
       mode unless the program says it cannot run here (extras.js autoMode()), which the option then names in
       `unavailable` with the reason its menu gives, and Bypass permissions, marked `bypassRefused` while the program
       that runs has refused it. Where no model is marked as supporting auto mode (supportsAutoMode), the menu leaves
       Auto out and gives no reason. `bypassAgreed` once the conversation has been in Bypass permissions, or shows it as
       the mode its settings start it in. */
    let auto = null;
    try { auto = typeof conv.autoMode === 'function' ? conv.autoMode() : null; } catch (_) { auto = null; }
    const autoOff = !!auto && (auto.available === 'settings' || auto.available === 'model') && shown !== 'auto';
    const offered = MODES.filter((m) => (m !== 'dontAsk' || shown === m) && (m !== 'auto' || !autoOff));
    const refused = !!proto && !proto.closed && bypassRefusedBy === proto;
    /* `pending` until a mode is picked (the window's initial mode among them) or the program says, and while the engine
       is still to decide it (holdMode()), as Claude Code's panel shows "Mode" until then: a settings file's mode is
       the value meanwhile, but the program may run in another (auto mode where the model cannot run it). */
    out.push({ id: 'mode', name: 'Permission mode', value: shown, values: offered.map((m) => ({ value: m, name: MODE_NAMES[m] })),
      ...(named && !modeHeld ? {} : { pending: true }),
      ...(autoOff && auto.unavailable ? { unavailable: [{ value: 'auto', name: MODE_NAMES.auto, reason: auto.unavailable }] } : {}),
      ...(refused ? { bypassRefused: true } : {}),
      ...(bypassAgreed || shown === 'bypassPermissions' ? { bypassAgreed: true } : {}) });
    const toggle = (id, on) => ({ id, name: SWITCHES[id].name, description: SWITCHES[id].description, value: on ? 'on' : 'off', values: ON_OFF.slice() });
    if (applied.ultracodeAvailable) out.push(toggle('ultracode', ultracodeWanted === null ? applied.ultracode : ultracodeWanted));
    /* As Claude Code's panel offers Thinking in its command menu: unless the model's row says supportsThinkingOff:
       false, so also before the program has listed its models. The panel's model menu has no Thinking, nor has the
       page's. */
    if (!now_ || now_.supportsThinkingOff !== false) out.push(toggle('thinking', !thinkingOff));
    if (info) out.push(toggle('switchModelsOnFlag', applied.switchModelsOnFlag));
    return out;
  };

  /*
   * Whether the program runs tools without asking (contract.js): true in bypassPermissions; in plan mode, which can lead
   * into bypassing, as Claude Code counts it: true once the conversation has been in Bypass permissions and while no
   * settings file turns it off (permissions.disableBypassPermissionsMode, bypassDisabled()), false otherwise; null
   * before the mode is known; false in the other modes.
   */
  conv.runsUnasked = () => {
    const m = mode || initMode;
    if (!m) return null;
    if (m === 'plan') {
      let projectOk = true;
      try { projectOk = typeof opts.projectTrusted !== 'function' || opts.projectTrusted() !== false; } catch (_) { projectOk = true; }
      return bypassAgreed && !bypassDisabled(projectOk ? cwd : '', sessions.homeOf(here()));
    }
    return m === 'bypassPermissions';
  };

  /* `o.confirmed`, with Bypass permissions as the mode: a window that shows the conversation confirmed its warning, or
     takes the mode without it for a conversation that has been in it. A conversation that has been in it is switched
     without it too, as another conversation asks through the conversation host's module api. */
  conv.setOption = async (optionId, value, o = {}) => {
    if (optionId === 'effort') {
      if (value !== '' && !EFFORTS.includes(value)) throw new Error(`Unknown effort: ${value}`);
      /* Choosing '' clears the level set here, also one the program was started with, and the program's own applies;
         a program that does not take that clears it at its next start. */
      if (proto && !proto.closed) {
        if (value) await proto.request('apply_flag_settings', { settings: { effortLevel: value } });
        else await proto.request('apply_flag_settings', { settings: { effortLevel: null } }).catch(() => {});
      }
      effort = value;
      await readApplied();
    } else if (optionId === 'mode') {
      if (!MODES.includes(value)) throw new Error(`Unknown permission mode: ${value}`);
      if (value === 'bypassPermissions' && !(o && o.confirmed === true) && !bypassAgreed) {
        throw new Error(bypassUnconfirmed((typeof conv.title === 'string' && conv.title.trim()) || id));
      }
      if (value === 'bypassPermissions') bypassAgreed = true;
      let took = true;
      const pick = { value, n: ++modePicks };
      if (proto && !proto.closed) {
        const asked = proto;
        modeAsked = pick;
        try { await asked.request('set_permission_mode', { mode: value }); } catch (e) {
          if (modeAsked === pick) modeAsked = null;
          if (value !== 'bypassPermissions') throw e;
          /* Refused, as by a program started without allowing it: the mode stays, and unless "Switch to bypass
             permissions?" is on offer the conversation says so, as Claude Code's panel does. */
          took = false;
          let offer = null;
          try { const a = typeof conv.autoMode === 'function' ? conv.autoMode() : null; offer = a && a.bypassSwitch; } catch (_) { offer = null; }
          if (!offer) {
            bypassRefusedBy = asked;
            emit({ type: 'other', kind: 'localCommand', id: `bypass-refused:${crypto.randomUUID()}`, title: BYPASS_REFUSED_LINE, text: BYPASS_REFUSED_LINE, status: 'done', at: now() });
          }
        }
      }
      if (modeAsked === pick) modeAsked = null;
      /* A mode picked ends the engine's hold on it (holdMode()). An answer that comes after a later pick's answer does
         not undo that pick. */
      if (took && pick.n > modeAnswered) { modeAnswered = pick.n; mode = value; modeHeld = false; }
    } else if (optionId === 'ultracode' || optionId === 'thinking' || optionId === 'switchModelsOnFlag') {
      if (value !== 'on' && value !== 'off') throw new Error(`${SWITCHES[optionId].name} is on or off, not ${value}`);
      const on = value === 'on';
      const running = proto && !proto.closed;
      if (optionId === 'ultracode') {
        if (running) await proto.request('apply_flag_settings', { settings: { ultracode: on ? true : null } });
        ultracodeWanted = on;
      } else if (optionId === 'thinking') {
        if (running) await proto.request('set_max_thinking_tokens', { max_thinking_tokens: on ? THINKING_BUDGET : 0 });
        thinkingOff = !on;
        if (typeof opts.onThinking === 'function') { try { opts.onThinking(value); } catch (_) { /* the engine's own */ } }
      } else {
        if (!userSetting(sessions.homeOf(here()), 'switchModelsOnFlag', on) && applied.switchModelsOnFlag !== on) {
          const file = path.join(sessions.homeOf(here()), 'settings.json');
          throw new Error(`The setting could not be written to ${file}.`);
        }
        if (running) await proto.request('apply_flag_settings', { settings: { switchModelsOnFlag: on } }).catch(() => {});
        applied.switchModelsOnFlag = on;
      }
      await readApplied();
      if (optionId === 'switchModelsOnFlag') applied.switchModelsOnFlag = on;
    } else if (optionId === 'channel') {
      if (!channelsOf().some((c) => c.name === value)) throw new Error(`Unknown channel: ${value}`);
      if (current) throw new Error('Wait for the turn to end before changing the channel.');
      if (sessions.homeOf(envOf(value)) !== sessions.homeOf(here()) && (filed || transcript())) {
        throw new Error(`The ${value} channel keeps its conversations in another folder (CLAUDE_CONFIG_DIR).`);
      }
      /* Another channel stops the program, so it is refused while the program has something to do, which would end
         with it. */
      if (value !== mine().name && conv.hasWork()) throw new Error('This conversation still has work in the background, messages it was sent or a question for you. Wait for that to end, or stop it, before changing the channel.');
      /* A channel picked is kept, the one it runs on now included. */
      const was = mine().name;
      keep(channelsOf().find((c) => c.name === value));
      if (value !== was) conv.stop(`its channel changed to ${value}`);
    } else throw new Error(`Unknown option: ${optionId}`);
    emit({ type: 'options', options: conv.options() });
  };

  /* The permission mode the conversation is in, '' before it is known. */
  conv.permissionMode = () => mode || initMode || '';
  /* With `on`, the mode option stays pending (options()) while the engine decides which mode the program is to run in
     once it has started (index.js startInAuto); a mode picked meanwhile ends it. Ended, the options are sent again. */
  conv.holdMode = (on) => {
    const was = modeHeld;
    modeHeld = on === true;
    if (was && !modeHeld) emit({ type: 'options', options: conv.options() });
  };
  /* Whether "Switch to bypass permissions?" was answered by switching back (answerBypassSwitch()): it is not asked
     again in this conversation. */
  let switchAnswered = false;
  conv.bypassSwitchAnswered = () => switchAnswered;
  /*
   * Answers Claude Code's "Switch to bypass permissions?" (extras.js autoMode().bypassSwitch, asked when Bypass
   * permissions is chosen while the program started in another mode in place of the one the settings ask for) with one
   * of its choices' ids: bypass_now and bypass_always switch the program back to Bypass permissions and tell it which
   * (answers_bypass_switch_back: for the offer's days, or whenever the settings ask for it); auto, plan and manual
   * switch to that mode; stay keeps the mode. The two that switch back are taken only with `o.confirmed`, a window that
   * shows the conversation having confirmed the mode's warning, as setOption() takes Bypass permissions, and are
   * refused otherwise. A running program is told which, as the panel tells it. Resolves to { outcome, line }:
   * 'applied', 'unchanged' or 'refused', and what Claude Code's panel says then, which shows as a line of the
   * conversation too. Rejects for an answer that is not one of the choices.
   */
  conv.answerBypassSwitch = async (answer, o = {}) => {
    let auto = null;
    try { auto = typeof conv.autoMode === 'function' ? conv.autoMode() : null; } catch (_) { auto = null; }
    const sw = auto && auto.bypassSwitch;
    const choice = sw && Array.isArray(sw.choices) ? sw.choices.find((c) => c.id === answer) : null;
    if (!choice) throw new Error(`Not an answer to Switch to bypass permissions?: ${answer}`);
    const from = mode || initMode || 'default';
    const to = choice.mode || from;
    const back = answer === 'bypass_now' || answer === 'bypass_always';
    let outcome = 'unchanged';
    if (to !== from) {
      try {
        if (back && !(o && o.confirmed === true)) throw new Error(bypassUnconfirmed((typeof conv.title === 'string' && conv.title.trim()) || id));
        if (back && proto && !proto.closed) {
          bypassAgreed = true;
          await proto.request('set_permission_mode', { mode: 'bypassPermissions', answers_bypass_switch_back: answer });
          mode = 'bypassPermissions';
        } else await conv.setOption('mode', to, back ? { confirmed: true } : {});
        if (back) switchAnswered = true;
        outcome = 'applied';
      } catch (_) { outcome = 'refused'; }
    }
    const line = switchedWords(answer, { pauseDays: sw.pauseDays, from, to, outcome });
    emit({ type: 'other', kind: 'localCommand', id: `bypass-switch:${crypto.randomUUID()}`, title: line, text: line, status: 'done', at: now() });
    emit({ type: 'options', options: conv.options() });
    return { outcome, line };
  };

  conv.commands = () => commands.slice();
  conv.attachments = () => ({ images: true, files: true, selection: true, pdf: true, text: true });

  /*
   * What the slash commands Claude Code's panel runs itself ask the program, over its control channel, started first
   * when it does not run, as the panel starts it for them. Each rejects with the program's error, such as a login that
   * offers no spend tags.
   */
  const programNow = async () => {
    if (!proto || proto.closed) await conv.start();
    if (!proto || proto.closed) throw new Error('Claude Code is not running.');
    return proto;
  };
  /* The session's plan (get_plan), for /plan: { exists, content, path }, `exists` false while none was written. */
  conv.readPlan = async () => {
    const r = await (await programNow()).request('get_plan', {});
    const ok = !!r && r.exists === true && typeof r.content === 'string' && !!r.content;
    return { exists: ok, content: ok ? r.content : '', path: ok && typeof r.path === 'string' ? r.path : '' };
  };
  /* The session's spend tags, for /tags (get_spend_tags): `find` is { search, keys } to look values up, { owed: true }
     for the keys the organization asks for, or nothing for what the dialog first shows. Resolves to the program's
     answer as it gives it. */
  conv.spendTags = async (find) => {
    const f = find && typeof find === 'object' ? find : null;
    const keys = f && Array.isArray(f.keys) ? f.keys.filter((k) => k && typeof k.key_id === 'string').slice(0, 100).map((k) => ({ key_id: k.key_id, name: String(k.name || '') })) : null;
    const fields = !f ? {} : f.owed === true ? { owed: true } : { search: String(f.search || '').slice(0, 500), ...(keys ? { keys } : {}) };
    return (await programNow()).request('get_spend_tags', fields);
  };
  /* Sets the session's spend tags to `wire`, the dialog's choices as the panel writes them; '' or null clears them. */
  conv.setSpendTags = async (wire) => {
    await (await programNow()).request('set_spend_tags', { spend_tags: typeof wire === 'string' && wire ? wire.slice(0, 10000) : null });
    return true;
  };
  /* The output styles the program offers, as it said when it started or, since then, last loaded them
     (reload_output_styles: { info, list }, `info` the start's answer to initialize). */
  let reloadedStyles = null;
  const stylesNow = () => (reloadedStyles && reloadedStyles.info === info ? reloadedStyles.list : info && Array.isArray(info.available_output_styles) ? info.available_output_styles : [])
    .filter((s) => typeof s === 'string' && s);
  /*
   * Claude Code's Output styles dialog: { outputStyle, availableStyles, userDir }, the style the settings name ('' for
   * the default), the ones the program offers and the folder of the user's own, which the program names when it starts
   * (else output-styles in Claude Code's folder).
   */
  conv.outputStyles = async () => {
    const p = await programNow();
    const s = await p.request('get_settings', {}, { timeout: SETTINGS_WAIT_MS });
    const eff = s && s.effective && typeof s.effective === 'object' ? s.effective : {};
    const said = info && typeof info.user_output_styles_dir === 'string' ? info.user_output_styles_dir : '';
    const userDir = said && path.isAbsolute(said) && path.resolve(said) === said && path.basename(said) === 'output-styles' ? said : path.join(sessions.homeOf(here()), 'output-styles');
    return { outputStyle: typeof eff.outputStyle === 'string' ? eff.outputStyle : '', availableStyles: stylesNow(), userDir };
  };
  /* Saves effort `level` in the user settings for the conversations started after it, as Claude Code's panel saves a
     level picked in it: the running program writes it (update_settings), keeping it for the model it runs on, and a
     new session starts at that model's level. A program that refuses the request has the level written to the user
     settings.json of the conversation's Claude Code folder, as the panel writes it then. With no program running it is
     saved once one starts. Max is not saved, as the panel does not save it; nor is anything but the levels the
     settings take. */
  const saveEffortNow = async (p, level) => {
    try {
      await p.request('update_settings', { source: 'userSettings', settings: { effortLevel: level } }, { timeout: SETTINGS_WAIT_MS });
      return;
    } catch (e) {
      try { if (ctx.log) ctx.log(`the program did not save the effort ${level} (${(e && e.message) || e}); writing the user settings`); } catch (_) { /* not logged */ }
    }
    try { userSetting(sessions.homeOf(here()), 'effortLevel', level); } catch (e) {
      try { if (ctx.log) ctx.log(`the effort ${level} could not be saved: ${(e && e.message) || e}`); } catch (_) { /* not logged */ }
    }
  };
  conv.saveEffortDefault = async (level) => {
    if (!SAVED_EFFORTS.includes(level)) return false;
    if (!proto || proto.closed) { effortDefaultLater = level; return true; }
    await saveEffortNow(proto, level);
    return true;
  };
  /* Picks output style `name` for this folder, in its local settings, as the panel's picker writes it. */
  conv.setOutputStyle = async (name) => {
    const n = typeof name === 'string' ? name.trim() : '';
    if (!n || n.length > 200) throw new Error('Not an output style.');
    await (await programNow()).request('update_settings', { source: 'localSettings', settings: { outputStyle: n } });
    return conv.outputStyles();
  };
  /* Has the program read the output style files again, after one was saved: resolves to the styles it then offers. */
  conv.reloadOutputStyles = async () => {
    const r = await (await programNow()).request('reload_output_styles', {});
    if (r && Array.isArray(r.available_output_styles)) reloadedStyles = { info, list: r.available_output_styles.slice() };
    return stylesNow();
  };

  /*
   * `opts`, with a denial, is { message }: what the user tells Claude to do instead (a string is taken as the message
   * too). As with Claude Code's own No and a reason,
   * the model reads it in place of the call's result and the turn goes on. Without one the turn stops there and waits
   * for what the user says next, but for a subagent's request, which the subagent reads as refused and goes on from
   * (wordless()); `opts.byEscape` says the user declined it with Esc. A denial carries USER_REJECT, as
   * one the user gives on Claude Code's own card does. allowSession applies what the request's allowSession names (mapper.js grantOf()),
   * kept where `opts.destination` says when it is one of the request's `places` (localSettings, userSettings,
   * projectSettings, session), as Claude Code's prompt keeps it where the user moved it with the arrow keys.
   * With an allowing decision, `opts.input` changes the call's input before it runs, its fields over the call's own
   * (updatedInput): a part of an edit accepted, its new_string or content the part kept.
   */
  conv.respondPermission = (requestId, decision, opts) => {
    const ask = pendingAsks.get(requestId);
    if (!ask || ask.isQuestion) return false;
    if (ask.isPlan) return answerPlan(requestId, ask, decision, opts);
    const edited = opts && typeof opts === 'object' && opts.input && typeof opts.input === 'object' && !Array.isArray(opts.input) ? opts.input : null;
    const input = { ...(ask.req.input || {}), ...(edited || {}) };
    /* What an allow adds for a call whose message the user had to read to its end (cloud.js approvalOf); {} for any other. */
    const approved = approvalOf(ask.req.tool_name, ask.req.input, { readToEnd: !!(opts && typeof opts === 'object' && opts.readToEnd === true), edited: !!edited });
    if (decision === 'allowOnce') return settle(requestId, decision, { behavior: 'allow', updatedInput: input, ...approved });
    if (decision === 'allowSession') {
      const at = opts && typeof opts === 'object' && typeof opts.destination === 'string' ? opts.destination : '';
      return settle(requestId, decision, { behavior: 'allow', updatedInput: input, updatedPermissions: grantOf(ask.req.permission_suggestions, at), ...approved });
    }
    const message = opts && typeof opts === 'object' ? opts.message : opts;
    const instead = typeof message === 'string' ? message.trim() : '';
    if (instead) return settle(requestId, 'deny', { behavior: 'deny', message: `${DECLINED_BECAUSE} ${instead}`, interrupt: false, ...USER_REJECT });
    declinedHere(ask);
    return settle(requestId, 'deny', { ...wordless(ask, DENIED), ...escaped(opts), ...USER_REJECT });
  };
  /* A denial with no reason given marks the call as declined by the user (mapper.js declinedHere()), as Claude Code's
     panel records its own No. A subagent's call is marked too. */
  const declinedHere = (ask) => { if (ask && ask.req && ask.req.tool_use_id) mapper.declinedHere(String(ask.req.tool_use_id)); };
  /* Whether a request is a subagent's: the program names the subagent that asks (agent_id), as Claude Code's panel
     tells one apart. */
  const fromSubagent = (ask) => !!ask && !!ask.req && typeof ask.req.agent_id === 'string' && ask.req.agent_id !== '';
  /*
   * What the program is told for a denial without words, as Claude Code's panel sends it: `words` for the main
   * conversation, whose turn stops there to wait for what the user says next; for a subagent the program's words for a
   * subagent's refused call (a plan it presents keeps `words`), and nothing stops, so the subagent goes on and may try
   * another way.
   */
  const wordless = (ask, words) => (fromSubagent(ask)
    ? { behavior: 'deny', message: ask.isPlan ? words : SUBAGENT_REFUSED, interrupt: false }
    : { behavior: 'deny', message: words, interrupt: true });
  /* BY_ESCAPE for a denial the user gave with Esc (`opts.byEscape`), which carries no words. */
  const escaped = (opts) => (opts && typeof opts === 'object' && opts.byEscape === true ? BY_ESCAPE : {});

  /*
   * Answers an ExitPlanMode request with one of its choices (planRequest()), or with a common decision from a page that
   * draws none: allowSession as the first choice, allowOnce as acceptManual. An accepting choice switches the program to
   * its mode first, as Claude Code's own card does; auto mode, when the program refuses it, falls back to accepting
   * edits. A denial keeps the model planning: given the user's words it reads them and goes on; given none, the turn
   * stops (a subagent goes on: wordless());
   * with only comments on the plan it goes on planning with them, as after Claude Code's card. A conversation switched
   * out of plan mode while the plan waited (the mode menu, Shift+Tab) goes back to it first, as after Claude Code's card,
   * whose screen reader then says "Back in plan mode": its permissionSettled event says `backToPlan`.
   */
  const answerPlan = (requestId, ask, decision, opts) => {
    const input = ask.req.input || {};
    if (decision === 'deny') {
      const message = opts && typeof opts === 'object' ? opts.message : opts;
      const instead = typeof message === 'string' ? message.trim() : '';
      const denial = { ...(PLAN_COMMENTS.test(instead) ? { behavior: 'deny', message: `${PLAN_KEEP}\n\n${instead}`, interrupt: false }
        : instead ? { behavior: 'deny', message: `${DECLINED_BECAUSE} ${instead}`, interrupt: false } : wordless(ask, PLAN_KEEP)), ...escaped(opts), ...USER_REJECT };
      const back = (mode || initMode) !== 'plan' && !!proto && !proto.closed;
      if (back) ask.settled = ((was) => (d, c) => ({ ...was(d, c), backToPlan: true }))(ask.settled);
      if (!instead) declinedHere(ask);
      return settle(requestId, 'deny', back ? switchMode('plan').then(() => denial) : denial, 'deny');
    }
    const choice = decision === 'allowSession' ? planRequest(ask.req).choices[0].id : decision === 'allowOnce' ? 'acceptManual' : decision;
    const next = PLAN_MODES[choice];
    if (!next) return false;
    const response = switchMode(next, choice === 'acceptAuto' ? 'acceptEdits' : '').then(() => (next === 'default'
      ? { behavior: 'allow', updatedInput: input, updatedPermissions: [{ type: 'setMode', mode: 'default', destination: 'session' }] }
      : { behavior: 'allow', updatedInput: input }));
    return settle(requestId, decision === 'allowSession' ? 'allowSession' : 'allowOnce', response, choice);
  };

  conv.respondQuestion = (requestId, answer) => {
    const ask = pendingAsks.get(requestId);
    /* A question offered again from the transcript (earlierAsked): its answers go as the user's message in Claude
       Code's panel's words, which starts a turn; declined or cancelled, the card goes and nothing is sent. */
    if (!ask && earlierAsked.has(String(requestId))) {
      const { questions } = earlierAsked.get(String(requestId));
      earlierAsked.delete(String(requestId));
      const accepted = !!answer && answer.action === 'accept';
      const given = accepted && answer.content && typeof answer.content === 'object' && !Array.isArray(answer.content) ? answer.content : {};
      const text = accepted ? earlierMessage(questions, answersOf(questions, given)) : '';
      emit({ type: 'questionSettled', requestId, action: accepted && text ? 'accept' : answer && answer.action === 'decline' ? 'decline' : 'cancel', ...(accepted && text ? { answer: { ...given } } : {}), at: now() });
      if (text) conv.send(text).catch(() => { /* its turn says what went wrong */ });
      return true;
    }
    if (!ask || !ask.isQuestion) return false;
    /* Cancel and decline on a question's card answer the program as Claude Code's panel does when its card is closed
       with Esc or the close button: a denial with the message sent when the user turns a call down without a reason, an
       interrupt, and a decision classed as the user's rejection; a subagent's question gets the denial the panel gives
       a subagent's request without words (wordless()). The program decides how the turn ends. If it stops the turn, the
       turn ends with its stopped mark ("[Request interrupted by user for tool use]"); if it goes on, the turn ends as
       usual, and no Interrupted row is added here. */
    if (!answer || answer.action !== 'accept') {
      declinedHere(ask);
      return settle(requestId, answer && answer.action === 'decline' ? 'decline' : 'cancel', { ...wordless(ask, DENIED), ...USER_REJECT });
    }
    const input = ask.req.input || {};
    const answers = answersOf(input.questions, answer.content);
    /* The answer goes with its settling, by property as the page gave it: a page drawn again from the events the
       conversation host keeps shows the form as it was filled in. */
    const given = answer.content && typeof answer.content === 'object' && !Array.isArray(answer.content) ? answer.content : {};
    ask.settled = ((was) => (d, c) => ({ ...was(d, c), answer: { ...given } }))(ask.settled);
    /* The card's second answer (`answer.always`, offered as the question's `grant`) allows with whatever answers were
       given so far, even none, and keeps what the request suggests, where `answer.destination` says when it is one of
       the grant's `places`, as Claude Code's card does: with no answers given, the call's input goes unchanged. */
    const always = answer.always === true && !!grantOffer(ask.req);
    const updatedInput = always && !Object.keys(answers).length ? input : { ...input, answers };
    if (!always) return settle(requestId, 'accept', { behavior: 'allow', updatedInput });
    const at = typeof answer.destination === 'string' ? answer.destination : '';
    return settle(requestId, 'accept', { behavior: 'allow', updatedInput, updatedPermissions: grantOf(ask.req.permission_suggestions, at) });
  };

  /* The answers ({ <question>: <answer> }) the page's form values `content` (question-answer.js questionForm's q<i> and
     q<i>_custom) give `questions`: an answer of the user's own (Other) stands for the question when no option was
     chosen, and joins the chosen ones of a question with several answers. */
  function answersOf(questions, content) {
    const answers = {};
    (Array.isArray(questions) ? questions : []).forEach((q, i) => {
      const v = content ? content[`q${i}`] : undefined;
      const own = content && typeof content[`q${i}_custom`] === 'string' ? content[`q${i}_custom`].trim() : '';
      const chosen = Array.isArray(v) ? v.map(String).filter(Boolean) : v === undefined || v === null || v === '' ? [] : [String(v)];
      const all = Array.isArray(v) || (q && q.multiSelect) ? [...chosen, ...(own ? [own] : [])] : chosen.length ? chosen : own ? [own] : [];
      if (all.length && q && q.question) answers[q.question] = all.join(', ');
    });
    return answers;
  }

  /* The conversation's transcript, '' while it has none: a new conversation no message has reached yet. A copy has one
     from the start (fork.js). */
  const ownTranscript = () => sessions.transcriptOf(id, { cwd, env: here() });
  const transcript = ownTranscript;
  /* Where the history it shows ends, as historyOf() options: before the message a rewind went back to, until a message
     follows. */
  const ends = () => (rewound ? { upTo: rewound.before } : {});
  /*
   * What the whole history ends with while the program holds messages it has not taken up: each message given held and
   * neither taken up nor withdrawn since, as the held userMessage it was given (same messageId, words, attachments and
   * time), in the order written, unless `events` hold a userMessage of it already (the transcript has it); then, while
   * the program keeps some queued, the queue as a `queue` event gives it. A page that attaches while the turn runs
   * shows them from these, as one attached all along does. Nothing is marked or given to the listeners.
   */
  const heldTail = (events) => {
    const had = new Set();
    for (const ev of events) if (ev && ev.type === 'userMessage' && typeof ev.messageId === 'string') had.add(ev.messageId);
    const out = [];
    for (const e of heldNow.values()) {
      if (!e.held || e.shown || e.withdrawn || had.has(e.uuid)) continue;
      const ev = messageEvent(e, e.heldAt, true);
      if (ev.attachments) ev.attachments = ev.attachments.slice();
      out.push(ev);
    }
    const ids = queueIds();
    if (ids.length) out.push({ type: 'queue', messageIds: ids });
    if (waitNote) out.push({ ...JSON.parse(waitNote), at: now() });
    return out;
  };
  /* `opts.before` asks for the turns before an earlierHistory event's place (sessions.js historyOf); without it the
     history ends with the messages the program holds (heldTail()). */
  /* While no program runs the conversation, the scheduled prompts its transcript holds wait for the next program, which
     takes them up as it starts (background.js sessionJobsOf()). After a rewind that no message has followed yet, they
     are read from the record the rewind went back to, since the next program goes on from there (--resume-session-at).
     They are read when a page opens the conversation, when a rewind lands, and once the program a rewind stopped has
     exited; until the next program starts they are pending, not delivered. If a rewind lands during a read, the read
     is done again from the rewind's record. */
  let readingJobs = null;
  const waitingPrompts = (file) => {
    if (readingJobs) return;
    const at = rewound ? rewound.at : '';
    let again = false;
    readingJobs = sessionJobsOf(file, { at }).then((list) => {
      if (disposed || proc || starting) return;
      if ((rewound ? rewound.at : '') !== at) { again = true; return; }
      for (const ev of mapper.untilNext(list)) emit(ev);
    }, () => {}).finally(() => {
      readingJobs = null;
      const next = again ? transcript() : '';
      if (next) waitingPrompts(next);
    });
  };
  conv.history = (opts) => {
    const whole = !opts || opts.before === undefined;
    /* While the conversation follows a program an earlier window left, the history is the replay given so far, with
       the turn that program runs open (followLeft()). */
    if (whole && leftTurn) return Promise.resolve(leftTurn.events());
    const file = transcript();
    if (whole && file && !proc && !starting) waitingPrompts(file);
    const size = whole && file ? sizeOf(file) : -1;
    /* The newest reply's figures are kept as shown once its turn is over: not while a turn runs here. */
    const kept = { figures: keptFigures(), ...(whole && file && !current ? { onNewest: keepNewest } : {}) };
    if (kept.onNewest) newestKept = null;
    return Promise.all([file ? sessions.historyOf(file, { ...(opts || {}), ...ends(), ...kept, peerOf }) : [], replayPick(file)]).then(([events, pick]) => {
      ownReplay(events, whole && !current, pick);
      if (whole && file) {
        if (size >= 0) known = Math.max(known, size);
        for (const ev of Array.isArray(events) ? events : []) if (ev && ev.type === 'turnStart' && ev.turnId) shownTurns.add(String(ev.turnId));
      }
      if (!whole) return events;
      let list = Array.isArray(events) ? events : [];
      /* A question offered again is one no program waits on: while one runs, its own requests stand. */
      earlierAsked.clear();
      if (list.some((ev) => ev && ev.type === 'question' && ev.earlier === true)) {
        if (proc || starting) list = list.filter((ev) => !(ev && ev.type === 'question' && ev.earlier === true));
        else for (const ev of list) if (ev && ev.type === 'question' && ev.earlier === true) earlierAsked.set(String(ev.requestId), { questions: Array.isArray(ev.questions) ? ev.questions : [] });
      }
      const held = heldTail(list);
      return followLeft(held.length ? [...list, ...held] : events);
    });
  };
  /*
   * The history `shown` as it is, or, when a program an earlier window left goes on with a turn of the conversation
   * (processes.js left()) while nothing runs here, with that turn open, the conversation following the program
   * (left-turn.js): its status is 'working' until the program has exited and the rest of what it wrote is given. The
   * events given are replayed ones, as catchUp() gives them; the turn's end sets `known`, so that catchUp() does not
   * give that turn again.
   */
  const followLeft = async (shown) => {
    const idleHere = () => !proc && !current && !starting && !inbox.size && !suspended;
    if (leftTurn) return leftTurn.events();
    if (!opts.processes || typeof opts.processes.left !== 'function' || !idleHere()) return shown;
    if (typeof opts.processes.look === 'function') { try { await opts.processes.look(id); } catch (_) { /* as far as known */ } }
    if (leftTurn) return leftTurn.events();
    let pids = [];
    try { pids = opts.processes.left(id) || []; } catch (_) { pids = []; }
    if (!pids.length || !idleHere()) return shown;
    const read = async (last) => {
      const file = ownTranscript();
      if (!file) return null;
      const events = await sessions.historyOf(file, { ...ends(), figures: keptFigures(), peerOf, ...(last ? { onNewest: keepNewest } : {}) });
      ownReplay(events, last, await replayPick(file));
      return events;
    };
    const give = (events) => {
      replaying = true;
      try {
        for (const ev of events) {
          if (!ev || ev.type === 'earlierHistory') continue;
          if (ev.type === 'userMessage' && !ev.synthetic && ev.at) conv.lastUserAt = Math.max(conv.lastUserAt, ev.at);
          if (ev.type === 'turnEnd' && ev.at) { conv.lastReplyAt = Math.max(conv.lastReplyAt, ev.at); conv.lastSaidAt = Math.max(conv.lastSaidAt, ev.at); }
          emit(ev);
        }
      } finally { replaying = false; }
    };
    /* The process the processes file names may be a launcher (a wrapper script): what is stopped is the claude process
       at or under it that has the conversation open (sessions.js openProcesses), as Stop the old process stops one. */
    const stopLeft = (pid) => {
      const { descendsFrom } = require('./processes');
      let open = [];
      try { open = (sessions.openProcesses({ env: here(), ids: new Set([id]) }).get(id) || []).filter((p) => !p.machine && (p.pid === pid || descendsFrom(p.pid, [pid]))); } catch (_) { open = []; }
      const deps = { homes: [{ dir: sessions.homeOf(here()) }], conversations: [], transcript: () => ownTranscript(), log: say };
      const stopOne = require('./process-stop').stopProcess;
      return Promise.all((open.length ? open : [{ pid }]).map((p) => stopOne(id, { pid: p.pid, ...(p.startedAt ? { startedAt: p.startedAt } : {}) }, deps)))
        .then((answers) => answers.find((a) => a && a.stopped) || answers[0]);
    };
    /* A program whose runner still holds its input goes on after its turn: what its session record says decides the
       conversation's status meanwhile, as steward-peek.js reads it from that record. */
    const staysNow = () => {
      if (typeof opts.processes.inputHeld !== 'function') return false;
      try { return pids.some((p) => opts.processes.inputHeld(p) === true); } catch (_) { return false; }
    };
    const stays = staysNow();
    const idleThere = () => sessions.statusOfPids(id, pids, { env: here() }) === 'idle';
    const t = createLeftTurn({
      pids, events: Array.isArray(shown) ? shown : [], replay: read, give, log: say, stop: stopLeft, stays: staysNow, idle: idleThere,
      onIdle: (idle) => { if (leftTurn === t && !current && !proc && !starting) setStatus(idle ? 'idle' : 'working'); },
      size: () => { const file = ownTranscript(); return file ? sizeOf(file) : -1; },
      onEnd: ({ stopped }) => {
        if (leftTurn !== t) return;
        leftTurn = null;
        const file = ownTranscript();
        const size = file ? sizeOf(file) : -1;
        if (size >= 0) known = Math.max(known, size);
        /* The next program carries the session's cost on from the transcript as that one left it. */
        mapper.state.costSoFar = null;
        for (const pid of pids) { try { opts.processes.ended(pid); } catch (_) { /* pruned later */ } }
        say(`claude process ${pids.join(', ')}, which an earlier window started, ${stopped ? 'was stopped' : 'exited'}; the turn it ran has ended here`);
        if (!current) setStatus('idle');
      },
      ...(opts.leftPollMs > 0 ? { pollMs: opts.leftPollMs } : {}),
    });
    leftTurn = t;
    if (stays) say(`claude process ${pids.join(', ')}, which an earlier conversation host left running, goes on with ${id} in a runner that still holds its input and that no host here reaches: it does not end by itself, and the conversation says what its session record says until that process is stopped`);
    else say(`claude process ${pids.join(', ')}, which an earlier window started, goes on with a turn of ${id}: the turn is shown running, from its transcript, until that process exits`);
    setStatus('working');
    return t.events();
  };
  /* Where a program an earlier host left goes on, while the conversation follows one that stays (followLeft()), in the
     words of the page's line and of what the conversation host answers for a message handed on; '' otherwise. */
  const leftWhere = () => (leftTurn && leftTurn.stays ? `Claude Code process ${leftTurn.pids.join(', ')}, which an earlier Agent Tower background process left running` : '');
  /* The model a replay marks its turns by (pickNow()): until the running program has said what it runs on in place of
     the one it was given, the one the transcript last recorded running on in place of it. */
  function replayPick(file) {
    const p = pickNow();
    if (ranOn || !file) return Promise.resolve(p);
    return restrictionOf(file, modelName(p)).then((m) => m || p, () => p);
  }
  /* The transcript's size now, -1 when it is not there. */
  function sizeOf(file) { try { return fs.statSync(file).size; } catch (_) { return -1; } }
  /* The typed messages that another process with the conversation open sent while a turn of this conversation ran;
     the end of that turn counts them as seen (noteKnown()). The two programs then wrote two branches, and the program
     goes on with the branch whose process last recorded where it is, as it ends a turn or exits (history.js
     lastLeafOf). While that is this process's branch, the program here goes on with it. Once another process writes
     after it, catchUp() gives the turn such a message begins, when the replay goes on with it. Holds the newest
     WROTE_KEPT. */
  const sentElsewhere = new Set();
  /* Called when a turn of this conversation's own program ends: what the transcript holds so far counts as seen, and
     the messages another process sent meanwhile are noted in sentElsewhere. */
  function noteKnown() {
    const file = ownTranscript();
    const s = file ? sizeOf(file) : -1;
    if (s < 0) return;
    if (known >= 0) {
      for (const u of messagesAfter(file, known, { typed: true })) {
        sentElsewhere.add(u);
        if (sentElsewhere.size > WROTE_KEPT) sentElsewhere.delete(sentElsewhere.values().next().value);
      }
    }
    known = s;
  }
  /* The uuids of the messages another process wrote to the conversation's transcript `file` from byte `from` on. Left
     out are the messages this conversation wrote to its program, which the program keeps under their own uuids
     (`wrote`), and those its programs printed (`heard`). With `ownWork`, so are the records the running program writes
     for its background work and as it starts (catchUp()). With `typed`, only the typed messages that begin a turn
     count (history.js), not the records a model switch or another local command writes. */
  function messagesAfter(file, from, { ownWork = false, typed = false } = {}) {
    const out = new Set();
    let fd;
    try {
      fd = fs.openSync(file, 'r');
      const size = fs.fstatSync(fd).size;
      if (size <= from) return out;
      const b = Buffer.alloc(Math.min(size - from, 8 << 20));
      const n = fs.readSync(fd, b, 0, b.length, from);
      for (const l of b.toString('utf8', 0, n).split('\n')) {
        if (!l || l[0] !== '{' || (!l.includes('"type":"user"') && !l.includes('"type":"assistant"'))) continue;
        let r;
        try { r = JSON.parse(l); } catch (_) { continue; }
        if (!r || (r.type !== 'user' && r.type !== 'assistant') || r.isSidechain === true || r.isMeta) continue;
        if (r.type === 'user' && wrote.has(String(r.uuid || ''))) continue;
        if (heard.has(String(r.uuid || ''))) continue;
        if (typed && !(originOf(r) === 'typed' && startsTurn(r))) continue;
        if (ownWork && r.type === 'user' && syntheticOrigin(r)) continue;
        /* The reply Claude Code writes itself, with no model, for a turn it does not go on with ("No response
           requested."), which a program going on from the transcript writes as it starts. */
        if (ownWork && r.type === 'assistant' && r.message && r.message.model === '<synthetic>') continue;
        out.add(String(r.uuid || ''));
      }
      return out;
    } catch (_) { return out; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch (_) { /* closed */ } }
  }
  /*
   * Gives the turns another process added to the transcript since this conversation last saw it, once no process has
   * the conversation open, this one runs no turn, and it has seen the transcript once. A running program is stopped
   * first, since it does not know those turns, once what it has not printed of them is still not heard staleSettleMs
   * later (settleStale()). Resolves to the number of turns given. What the conversation's own
   * program writes for its background work while no turn runs does not count as another process's: the notice of a
   * task that ended, which the program may keep without a turn, a subagent's report, another conversation's message, a
   * scheduled prompt that fired. Neither does a message this conversation sent, which the program can write into the
   * transcript after the turn's result. When the replay no longer has a turn shown here, as when the other process
   * wrote last on a branch of its own (history.js activeBranch), the other process's turns are given and then the
   * whole replay, in a historyReplaced event, as Claude Code's panel reads the whole transcript again when it catches
   * up.
   */
  /* The records `first` a running program had not printed when catchUp() found them in transcript `file` after byte
     `from`: they count as another process's, and the program goes, only if they are still not heard staleSettleMs
     later (STALE_SETTLE_MS), when what the program printed of them meanwhile has been read. One look at a time. */
  let staleLook = null;
  /* The messages that wait for that look to end before they are written (waitToWrite()), woken once no look is left. */
  const lookWaiters = [];
  const lookDone = () => { if (!staleLook) for (const wake of lookWaiters.splice(0)) wake(); };
  /* The program goes, as one that does not know what another process wrote. */
  const goStale = () => {
    if (staleQuiet()) { switching = proc; quietStop(STALE); }
    else {
      stale = { waiters: [] };
      say(`claude (pid ${proc.pid}): ${STALE}; it goes once no turn runs in it and nothing waits for the user, and a message sent meanwhile waits for the next program`);
      reviewRelaunch();
    }
  };
  function settleStale(file, from, first) {
    if (stale || staleLook) return;
    /* staleSettleMs 0 (for the checks of what follows): at once. */
    const ms = Number.isFinite(opts.staleSettleMs) && opts.staleSettleMs >= 0 ? opts.staleSettleMs : STALE_SETTLE_MS;
    if (!ms) { goStale(); return; }
    const p = proc;
    staleLook = setTimeout(() => {
      staleLook = null;
      try {
        if (disposed || stale || proc !== p || !proc || proc === ending) return;
        const still = messagesAfter(file, from, { ownWork: true });
        if (![...first].some((u) => still.has(u))) {
          if (still.size) settleStale(file, from, still);
          return;
        }
        goStale();
      } finally { lookDone(); }
    }, ms);
    if (typeof staleLook.unref === 'function') staleLook.unref();
  }
  let catching = null;
  conv.catchUp = () => {
    for (const look of [...lookers]) look();
    if (catching) return catching;
    catching = (async () => {
      /* What a program an earlier window left writes is given as it comes (followLeft()). */
      if (known < 0 || current || inbox.size || starting || leftTurn) return 0;
      const file = ownTranscript();
      const size = file ? sizeOf(file) : -1;
      if (size <= known) { if (size >= 0) known = size; return 0; }
      const running = !!proc && proc !== ending;
      const added = messagesAfter(file, known, { ownWork: running });
      if (!added.size) { known = size; return 0; }
      /* The program is stopped only for what another process wrote after it started: what was there before (the turns
         an earlier window's program finished before this one went on from the transcript), it read as it started. */
      if (running) {
        const from = Math.max(known, procKnows);
        const other = messagesAfter(file, from, { ownWork: true });
        if (other.size) settleStale(file, from, other);
      }
      /* While that process still has the conversation open, the turns it added are given only after it lets the
         conversation go, and messages sent meanwhile wait until then (waitToWrite()), unless the user chose Open here
         anyway. */
      if (!openedHere && elsewhere(id)) return 0;
      /* The next process carries the session's cost on from the transcript as it is now. */
      mapper.state.costSoFar = null;
      const dropped = new Set();
      const events = await sessions.historyOf(file, { ...ends(), figures: keptFigures(), onNewest: keepNewest, dropped });
      const pick = await replayPick(file);
      if (current) return 0;
      known = Math.max(known, size);
      const list = Array.isArray(events) ? events : [];
      /* The turns shown here whose message is on a branch the program no longer continues. */
      const gone = [...shownTurns].filter((t) => dropped.has(String(t).replace(/^turn-/, '')));
      /* The replay names each turn after the record that begins it (history.js). The other process's turns start at the
         first turn whose record was written after `known`, or whose message another process sent while a turn ran here
         (sentElsewhere). */
      const from = list.findIndex((ev) => ev && ev.type === 'turnStart' && !shownTurns.has(String(ev.turnId))
        && (added.has(String(ev.turnId).replace(/^turn-/, '')) || sentElsewhere.has(String(ev.turnId).replace(/^turn-/, ''))));
      if (from < 0 && !gone.length) return 0;
      let turns = 0;
      const given = from < 0 ? [] : ownReplay(list.slice(from), false, pick);
      replaying = true;
      try {
        for (const ev of given) {
          if (ev && ev.type === 'turnStart') turns++;
          if (ev && ev.type === 'userMessage' && !ev.synthetic && ev.at) conv.lastUserAt = Math.max(conv.lastUserAt, ev.at);
          /* emit() puts lastReplyAt back for a turn that ended quietly (noteReply). */
          if (ev && ev.type === 'turnEnd' && ev.at) { conv.lastReplyAt = Math.max(conv.lastReplyAt, ev.at); conv.lastSaidAt = Math.max(conv.lastSaidAt, ev.at); }
          if (ev && ev.type !== 'earlierHistory') emit(ev);
        }
      } finally { replaying = false; }
      /* Its turns are the newest now: whether the last of them shows its context with no window. */
      if (!current) ownReplay(given, true, pick);
      if (gone.length) {
        /* The turns before the newly given ones are marked as the replay of the whole conversation. */
        ownReplay(from < 0 ? list : list.slice(0, from), from < 0 && !current, pick);
        for (const t of gone) shownTurns.delete(t);
        for (const ev of list) if (ev && ev.type === 'turnStart' && ev.turnId) shownTurns.add(String(ev.turnId));
        say(`${id}: the replay no longer has ${gone.length} turn(s) shown here, which are on a branch Claude Code does not go on with; the conversation is drawn again from its transcript`);
        emit({ type: 'historyReplaced', events: [...list, ...heldTail(list)], at: now() });
      }
      /* A turn the other process did not finish, killed in the middle, ends here as stopped. */
      if (current && current.sent && !inbox.size) emit({ type: 'turnEnd', turnId: current.turnId, reason: 'aborted', at: now() });
      return turns;
    })().finally(() => { catching = null; });
    return catching;
  };
  conv.userMessages = () => {
    const file = transcript();
    return Promise.resolve(file ? sessions.userMessagesOf(file, ends()) : []);
  };
  /*
   * Rewinds the conversation, but not the files, to before its message `before`. At its next start the program goes
   * on from `at`, the record before that message (--resume-session-at), so a running program is stopped; until a new
   * message follows, the history ends before `before`. Refused while a turn runs. Until the next start, the session's
   * pending prompts are those the next program takes up from `at` (waitingPrompts()).
   */
  conv.rewindTo = ({ at, before } = {}) => {
    if (!SESSION_ID.test(String(at || '')) || !SESSION_ID.test(String(before || ''))) throw new Error('Not a message of this conversation.');
    if (current) throw Object.assign(new Error('Stop the turn that runs before rewinding the conversation.'), { code: 'busy' });
    if (conv.hasWork()) throw Object.assign(new Error('This conversation still has work in the background, messages it was sent or a question for you. Wait for that to end, or stop it, before rewinding the conversation.'), { code: 'busy' });
    keepRewound({ at, before });
    if (proc && proc !== ending) conv.stop('the conversation was rewound');
    else if (!proc && !starting) { const file = transcript(); if (file) waitingPrompts(file); }
  };
  /*
   * Has the program put the files back as they were before the user's message `messageId`, from its checkpoints of
   * them (its rewind_files request), or with `dryRun` only say what that would change. Resolves with the program's
   * answer (rewind.js says what it holds). A program that does not run is started first, without a message: it reads
   * the checkpoints from the transcript and its file-history folder. While a turn runs the request goes to the program
   * as it is, as Claude Code's panel sends it then: the program answers at once, even while the turn runs a command,
   * and the turn goes on from the files as the rewind left them.
   */
  conv.rewindFiles = async (messageId, { dryRun = false } = {}) => {
    if (!SESSION_ID.test(String(messageId || ''))) throw new Error('Not a message of this conversation.');
    await conv.start();
    if (!proto || proto.closed) throw Object.assign(new Error('Claude Code is not running.'), { code: 'closed' });
    return proto.request('rewind_files', { user_message_id: messageId, ...(dryRun ? { dry_run: true } : {}) });
  };

  /*
   * Renames the conversation as Claude Code's own rename does: through the program when it runs, else with a
   * custom-title record at the end of the transcript, else (no message sent yet) once the program has started.
   */
  conv.rename = async (title) => {
    const t = String(title || '').trim();
    if (!t) throw new Error('A title cannot be empty.');
    titled = true;
    titleEpoch += 1;
    if (proto && !proto.closed && filed) await proto.request('rename_session', { title: t, source: 'host', session_id: id });
    else {
      const file = sessions.transcriptOf(id, { cwd, env: here() });
      if (file) { if (!sessions.appendTitle(file, id, t)) throw new Error('The title could not be written to the conversation\'s transcript.'); }
      else pendingTitle = t;
    }
    emit({ type: 'title', title: t });
  };
  /* As history(), for the conversation host, which gives the conversation's journal a new epoch once it is done: the
     checkpoint kept while the program runs is not written meanwhile, its mark being of the epoch before, and is written
     LIVE_SAVE_MS after. */
  conv.reload = (o) => {
    reloading += 1;
    const over = () => { saveLater(() => { reloading -= 1; liveOwed = true; liveFlush(); }, LIVE_SAVE_MS); };
    let read;
    try { read = Promise.resolve(conv.history(o)); } catch (e) { over(); throw e; }
    return read.finally(over);
  };
  conv.checkBackground = () => { checkJobs(); watchJobs(); };
  /*
   * Stops one item of what the conversation left running (stop.js): a command or a monitor in the background (the id of
   * its `background` event), a subagent in the background (its `subagent` events' childId) or a `claude --bg` session
   * (its job id). Promise of { ok, said }, `said` a sentence for the user when nothing was stopped. A session's end is
   * read from its record at once, so that its `background` event follows.
   */
  conv.stopBackground = async (itemId) => {
    /* A process wrapper is not asked to stop a session: it takes its first argument for the program to run. */
    const ch = mine();
    let own = ch.wrapper ? '' : ch.program || '';
    if (!own) { try { own = await program(); } catch (_) { own = ''; } }
    const r = await stopWork(String(itemId || ''), {
      find: (k) => mapper.stoppable(k),
      request: (subtype, fields, o) => (proto && !proto.closed ? proto.request(subtype, fields, o)
        : Promise.reject(Object.assign(new Error('Claude Code is not running.'), { code: 'closed' }))),
      home: sessions.homeOf(here()),
      env: here(),
      programs: [own, ...extensionPrograms({ given: givenExtension(ctx) })],
      log: (line) => { try { if (ctx.log) ctx.log(`Claude Code: stopping ${itemId}: ${line}`); } catch (_) { /* not logged */ } },
    });
    checkJobs();
    return r;
  };

  /*
   * The window's channels or Claude Code's process wrapper changed (index.js): a process its channel would now start
   * otherwise (another program, arguments or variables, or through the wrapper or not) is let go once it has nothing to
   * do (quietNow()), so that the next message starts the program as the settings now say rather than going on in one
   * that, say, cannot sign in. A turn running now ends first, and so does whatever else it has to do,
   * which would end with the process (reviewRelaunch()). Paths are compared with their folders resolved to real paths
   * (realFile()), so the same program reached by another path is no change. What changed goes to the log. A
   * conversation that keeps its channel is not moved by channels added, removed or reordered around it
   * (channel-pin.js). A process is not let go for a start whose program, or the claude program it is given, is not on
   * disk (launch.js missingStartPath()): such a start fails, while the process it would replace works; the log names
   * the path, once for each such start. The settings read are those of the scope it is called in, which the engine
   * makes the conversation's own window's (index.js relaunchOpen); where the host knows no window for the conversation
   * (windowUnknown()) they are the machine's, and the process is neither let go nor marked for them, which the log says
   * once for each such start. True when the process is to go.
   */
  conv.launchChanged = () => {
    if (!proc || !ranLaunch) return false;
    const ch = mine();
    const now = launchKey(ch);
    if (ranLaunch === now) return false;
    if (proc === ending) return true;
    const what = launchChange(ranLaunch, now);
    if (windowUnknown()) {
      if (keptSaid !== `window:${now}`) say(`claude (pid ${proc.pid}): ${RELAUNCH} (${what}) in the machine's settings, but its window is not known here: it keeps running`);
      keptSaid = `window:${now}`;
      return false;
    }
    const gone = missingStartPath(ch);
    if (gone) {
      if (keptSaid !== `gone:${now}`) say(`claude (pid ${proc.pid}): ${RELAUNCH} (${what}), but ${gone} is not there: it keeps running`);
      keptSaid = `gone:${now}`;
      return false;
    }
    if (!quietNow()) {
      if (!relaunch) say(`claude (pid ${proc.pid}): ${RELAUNCH} (${what}); it goes once it has nothing to do`);
      relaunch = true;
      reviewRelaunch();
      return true;
    }
    say(`claude (pid ${proc.pid}): ${RELAUNCH} (${what})`);
    relaunch = false;
    quietStop(RELAUNCH);
    return true;
  };
  /* The window's channels changed (index.js): the options say again which channels there are and the one the
     conversation runs on now (channel-pin.js current), so that a page that shows it draws its channel button as the
     list now stands: there with two channels or more, gone with one. */
  conv.channelsChanged = () => { emit({ type: 'options', options: conv.options() }); };

  /* Closes the process's input; `reason`, what stops it, goes to the log with the process id, as does its exit (onExit).
     With `kill`, a process that has not exited after the exit wait is killed; with `quiet` as well, one that began a
     turn since its input closed is not, and finishes that turn before it exits, as a turn going on at dispose() does. */
  const endInput = (reason, kill, quiet) => {
    const child = proc;
    if (!child) return;
    ending = child;
    reviewIdle();
    stopReasons.set(child, String(reason));
    if (!kill) {
      finishing = child;
      say(`claude (pid ${child.pid}): the engine stops it: ${reason}; not killed: it finishes the turn it runs, then exits`);
      child.end();
      return;
    }
    say(`claude (pid ${child.pid}): the engine stops it: ${reason}`);
    child.end();
    const t = setTimeout(() => {
      if (quiet && proc === child && (current || openedNow())) {
        finishing = child;
        say(`claude (pid ${child.pid}): not killed: it began a turn after its input closed, which it finishes before it exits`);
        return;
      }
      say(`claude (pid ${child.pid}): killed, since it had not exited ${exitWait / 1000} s after its input closed`);
      child.kill();
    }, exitWait);
    if (t.unref) t.unref();
    child.onExit(() => clearTimeout(t));
  };
  /* Ends the process: its input closes, and it is killed if it has not exited after the exit wait. */
  conv.stop = (reason = 'asked to stop') => endInput(reason, true);
  /* What the session list's Stop... would stop here (stopAll()): `pid`, the program this conversation runs, 0 for none;
     `left`, the pids of the program an earlier conversation host left whose turn it follows (followLeft()); `held`, the
     messages no turn has taken up that takeBack() can act on, [{ messageId, text }] in the order sent. */
  conv.stopInfo = () => {
    const byId = new Map();
    for (const e of [...carried, ...waiting, ...inbox.values()]) if (e && !byId.has(e.uuid)) byId.set(e.uuid, e);
    return {
      pid: proc ? Number(proc.pid) || 0 : 0,
      left: leftTurn ? leftTurn.pids.slice() : [],
      held: queueIds().map((u) => ({ messageId: u, text: String((byId.get(u) || {}).text || '') })),
    };
  };
  /*
   * The session list's Stop... (chat/src/host/conversation-stop.js). With `discard` the messages stopInfo() lists are
   * taken back first. Then the turn that runs is stopped, the items `work` names (ids of its `background` and
   * `subagent` events, as stopBackground() takes them) are stopped, and the program is ended as stop() ends it. Without
   * `discard` those messages stay the conversation's: they are taken back from the program and written to the next
   * one once it has gone (restartCarrying()), which starts it again. A conversation that follows a program an earlier
   * conversation host left has that program stopped instead, as abort() stops it, and the shells under it go with it
   * (process-stop.js). Promise of { ok, said }, `said` the sentences of the stops that did not go; never rejects.
   */
  conv.stopAll = async (o = {}) => {
    const discard = !!o && o.discard === true;
    const work = (o && Array.isArray(o.work) ? o.work : []).filter((w) => typeof w === 'string' && w).slice(0, MAX_STOP_WORK);
    const said = [];
    const answer = () => ({ ok: !said.length, said: said.join(' ') });
    say(`${id}: ${STOPPED_FROM_LIST}${discard ? ', with the messages waiting to go in discarded' : ''}`);
    if (discard) {
      for (const u of queueIds()) {
        let back = false;
        try { back = await conv.takeBack(u); } catch (_) { back = false; }
        if (!back) say(`${id}: message ${u} could not be taken back; the stop of its turn ends it`);
      }
    }
    const t = leftTurn;
    if (t) {
      t.stop();
      for (let waited = 0; leftTurn === t && waited < LEFT_STOP_MS; waited += 100) await new Promise((r) => setTimeout(r, 100));
      if (leftTurn === t) said.push(`The claude process ${t.pids.join(', ')} that runs its turn has not stopped yet.`);
      return answer();
    }
    const end = async () => {
      if (current) conv.abort();
      /* Its background work runs in its program: with none running there is none to stop. */
      const stops = !proc ? [] : await Promise.all(work.map((w) => Promise.resolve().then(() => conv.stopBackground(w))
        .catch((e) => ({ ok: false, said: String((e && e.message) || e) }))));
      for (const r of stops) if (r && r.ok === false && r.said) said.push(String(r.said));
      const child = proc;
      if (!child) return;
      const gone = new Promise((resolve) => child.onExit(() => resolve()));
      if (child !== ending) endInput(STOPPED_FROM_LIST, true);
      let timer = null;
      await Promise.race([gone, new Promise((r) => { timer = setTimeout(r, exitWait + STOP_WAIT_MS); })]);
      clearTimeout(timer);
      if (proc === child) said.push(`Claude Code's program (pid ${child.pid}) has not exited yet.`);
    };
    try {
      let ran = false;
      const go = async () => { ran = true; await end(); };
      if (discard || !proc) await go();
      else if (!(await conv.restartCarrying(go)) && !ran) await go();
    } catch (e) { said.push(String((e && e.message) || e)); }
    return answer();
  };
  /* Ends the process that dispose() lets go of while refusedWaits() is true. Claude Code's own extension ends its
     programs this way when the window closes, answering none of what waits. Closing the input makes the program refuse
     each call whose permission prompt waited (a tool call's or a plan's, from the main agent or a subagent) and cancel
     an MCP server's form. The process is killed once it has given one of those calls that result, or after
     ASKED_STOP_MS; with a form, whose call the program does not name, any call's result counts. This way neither the
     model nor a subagent goes on with something no one can answer. With `work`, the words from busyWords(), the process
     is ended for that instead, and killed if it has not exited once ASKED_STOP_MS has passed. The program does not exit
     while its background commands and subagents run: it goes on with them, and with the main agent's turn that the end
     of one begins, with no one to see it. With `atOnce`, for a question that waits, the process is killed at once with
     its input left open, so that it answers nothing and the transcript keeps the call without a result. */
  const stopAsked = (reason, work = '', atOnce = false) => {
    const child = proc;
    if (!child) return;
    const form = !atOnce && !work && goesOnWaits.size > 0;
    const ids = work || form ? null : new Set([...pendingAsks.values()].filter((a) => !a.isQuestion).map((a) => String(a.req.tool_use_id || '')).filter(Boolean));
    ending = child;
    reviewIdle();
    stopReasons.set(child, String(reason));
    say(`claude (pid ${child.pid}): the engine stops it: ${reason}; ${atOnce ? 'a question for the user waited, so it is killed now and the call keeps no result'
      : work ? `it has ${work} going, so it is killed if it has not exited ${askedWait / 1000} s after its input closed`
        : form ? "an MCP server's form waited, so it is killed once a call it runs has its result" : 'a permission prompt waited, so it is killed once it has refused the call'}`);
    let t = null;
    const stop = {
      child, ids, form, work: !!work,
      kill: (why) => {
        if (askedStop !== stop) return;
        askedStop = null;
        clearTimeout(t);
        say(`claude (pid ${child.pid}): killed, since ${why}`);
        child.kill();
      },
    };
    askedStop = stop;
    askedExit = new Promise((resolve) => {
      child.onExit(() => { clearTimeout(t); if (askedStop === stop) askedStop = null; resolve(); });
      const cap = setTimeout(resolve, askedWait + ASKED_EXIT_MS);
      if (cap.unref) cap.unref();
    });
    if (atOnce) { stop.kill('a question for the user waited'); return; }
    child.end();
    t = setTimeout(() => stop.kill(work ? `it had not exited ${askedWait / 1000} s after its input closed`
      : form ? `it had given no call its result ${askedWait / 1000} s after its input closed` : `it had not refused the call ${askedWait / 1000} s after its input closed`), askedWait);
    if (t.unref) t.unref();
  };
  /* Resolves once the process that stopAsked() ended has exited, and at the latest ASKED_EXIT_MS after it was due to be
     killed; at once when there is no such process. The engine's dispose() waits for this, and VS Code waits for
     dispose() when the window closes. That keeps the extension host from exiting first and leaving the program to go
     on with the turn or its work. */
  conv.stopping = () => askedExit || Promise.resolve();
  /* The engine's own stop of a process with nothing to do (quietNow()): the idle stop, and that of a process its
     channel would now start otherwise. */
  const quietStop = (reason) => endInput(reason, true, true);
  /* Whether its program runs and has something to do (quietNow()), which a stop would cut off: a turn, one it started
     and has shown nothing of yet, messages it was sent, a prompt or question for the user, a side question, work in the
     background. */
  conv.hasWork = () => !!proc && proc !== ending && !quietNow();
  /* Of what hasWork() counts, what a restart of the program would end with it (extras.js restartProgram()): work its
     program runs in the background, its latest `pending` list (commands, monitors, subagents, `claude --bg` sessions,
     timers, loops and wake-ups). The messages it has not taken up go to the next program (restartCarrying()). */
  conv.workInBackground = () => !!proc && proc !== ending && pendingList.length > 0;
  conv.stopIfQuiet = (reason) => { if (!quietNow()) return false; quietStop(String(reason || 'asked to stop')); return true; };
  /*
   * The page's Switch now, on its line over the messages that wait for a stale program: the turn the program runs is
   * stopped, as Stop does, and the program is let go when that turn ends, or after SWITCH_WAIT_MS at the latest, even
   * with a prompt still waiting for the user. False when no message waits for a stale program.
   */
  conv.switchNow = () => {
    /* Messages held for a program an earlier host left that stays (followLeft()): that program is stopped, as Stop
       stops it, and the messages go once it has exited. */
    if (leftTurn && leftTurn.stays && [...waiting].some((e) => e.left && !e.withdrawn)) {
      say(`claude process ${leftTurn.pids.join(', ')}: the user asked to stop it, for the messages held for it`);
      leftTurn.stop();
      return true;
    }
    if (!stale || !proc || proc === ending || !waiting.size) return false;
    const child = proc;
    say(`claude (pid ${child.pid}): the user asked for a new program now (${STALE})`);
    if (current) conv.abort();
    if (staleQuiet()) { relaunchGo(); return true; }
    const t = setTimeout(() => {
      if (!stale || proc !== child || proc === ending) return;
      relaunch = false;
      switching = child;
      endInput(`${STALE}; the user asked for a new program now`, true);
      releaseStale();
    }, switchWait);
    if (t.unref) t.unref();
    return true;
  };
  /* Whether a message sent now would wait to be written (waitToWrite()), and why: { reason: 'left', where, pids } while
     the conversation follows a program an earlier host left that does not end by itself (followLeft()), { reason:
     'stale' } while a stale program has not gone, { reason: 'elsewhere', where } while no program runs here and another
     process has the conversation open, else null. For what the conversation host hands on from elsewhere
     (module-api.js deliver()), whose senders have other ways to reach such a conversation. */
  conv.wouldWait = () => {
    if (leftTurn && leftTurn.stays) return { reason: 'left', where: leftWhere(), pids: leftTurn.pids.slice() };
    if (stale && proc && proc !== ending) return { reason: 'stale' };
    if (proc && proc !== ending && proto && !proto.closed) return null;
    let other = null;
    try { other = elsewhere(id); } catch (_) { other = null; }
    return other && !openedHere ? { reason: 'elsewhere', where: whereOf(other) } : null;
  };
  /*
   * Open here anyway, on the line over messages that wait while another process has the conversation open (sendWait's
   * `openHere`): the program starts here and the waiting messages are written, as Claude Code's panel starts its
   * program for a session held elsewhere once its user chooses that button. Both programs then have the conversation
   * open. False when no message waits for another process.
   */
  conv.openHereAnyway = () => {
    const list = [...waiting].filter((e) => e.away && e.awaySince > 0 && !e.withdrawn && !e.shown);
    if (!list.length || suspended || disposed) return false;
    openedHere = true;
    say(`${id}: Open here anyway: ${list.length} message(s) go though the conversation is open in ${list[0].away}`);
    for (const e of list) if (typeof e.wake === 'function') e.wake();
    return true;
  };
  /* The program stopped as stale (`pid`) has exited: the background commands, monitors and subagents that ran in it ended
     with it, which the next program reads from the transcript; the page gets a line that names them. */
  function switchedWork(pid) {
    const gone = mapper.stoppedWork();
    if (!gone.length) return;
    const kinds = { command: 'command', monitor: 'monitor', subagent: 'subagent' };
    const named = gone.map((w) => `${w.description || w.command || w.id} (${kinds[w.type] || 'task'})`);
    say(`claude (pid ${pid}): it went as ${STALE}; what ran in it ended with it: ${named.join(', ')}`);
    emit({ type: 'other', kind: 'claudeSwitched', id: `claudeSwitched:${pid}`, status: 'done', at: now(),
      title: `Started a new Claude Code process: another process had added to this conversation. Stopped with the old one: ${named.join(', ')}`,
      text: named.join('\n') });
  }

  /* The window's settings for Claude Code changed (ctx.onDidChangeSettings): the options say again what they offer
     now. */
  conv.settingsChanged = () => {
    emit({ type: 'options', options: conv.options() });
  };

  /* Resolves when the process exits, or right away when none runs. */
  conv.stopped = () => (proc ? new Promise((resolve) => proc.onExit(() => resolve())) : Promise.resolve());
  /* Another window takes the conversation over and this one lets it go: once its process has exited, the background work
     that ended with it is told to opts.onWorkStopped(id, work, pid), so that the window taking it up can say so. False
     when no process runs, which leaves nothing to tell. */
  conv.handOver = () => { handedOver = !!proc; return handedOver; };
  /* Whether the process runs a turn that goes on once its input closes: one begun and not stopped (abort()), or a
     message it was sent and has not started on, which it runs before it exits. */
  const turnGoesOn = () => !!proc && proc !== ending && (current ? current.sent && !current.aborting : [...inbox.values()].some((e) => !e.taken));
  /* Whether the program waits on the user for a permission prompt of a call other than AskUserQuestion, or for an MCP
     server's form: once its input closes, the program goes on past these (stopAsked()). For a question, and for Claude
     Code's own dialogs, the program ends the turn by itself. */
  const refusedWaits = () => goesOnWaits.size > 0 || [...pendingAsks.values()].some((a) => !a.isQuestion);
  /* Notes in the engine's processes file that the program `child` is let go of, finishing its turn by itself (`on`), or
     taken up again. */
  const noteLetGo = (child, on) => {
    if (!opts.processes || typeof opts.processes.letGo !== 'function' || !child || !Number.isInteger(child.pid)) return;
    try { opts.processes.letGo(child.pid, on); } catch (_) { /* the entry stays as it was */ }
  };
  /*
   * A running turn that was not stopped is not killed: the program finishes it with its input closed and exits. The
   * window letting it go may take longer than the exit wait to be gone (VS Code gives its extensions up to 5 s to
   * deactivate), and a window that opens the conversation meanwhile waits for the process (begin). If a permission
   * prompt (a tool call's or a plan's) or an MCP server's form waits in that turn, the process is ended instead
   * (stopAsked()), since the program would take the prompt as refused or the form as cancelled and the model would go
   * on with no one to answer it. The same happens to a process that runs no turn while a background subagent's
   * permission prompt waits: the subagent would go on past the prompt, and then so would the main agent's turn for its
   * end. Its stop() would kill it only after the exit wait, which the window does not wait for. A process with no turn
   * to finish but something else going (busyWords()), such as a subagent or a command in the background, or a turn it
   * began by itself, is ended too, and killed if it has not exited once ASKED_STOP_MS has passed, since it would go
   * on with that work (stopAsked()). A process with nothing else going exits as its input closes, or once it has ended
   * the turn it was told to stop, and stop() ends it. When the window closes the engine disposes the conversation
   * again, which changes nothing.
   * Its process ends either way, so a stop launchChanged() left for the turn's end is dropped. `o.why`, when given, is
   * what the log says stopped the process (the conversation host's reason for letting the conversation go); otherwise
   * the log says the conversation was closed, unless an earlier dispose() gave a reason. A process already stopping
   * (its input closed) is not stopped again, as when the engine disposes its conversations after the host let them go.
   */
  conv.dispose = (o) => {
    const why = o && typeof o.why === 'string' && o.why.trim() ? o.why.trim() : '';
    closedWhy = why || (disposed ? closedWhy : CLOSED);
    disposed = true;
    if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
    /* A message not written to the program yet is not written: withdrawn while the conversation still has listeners. */
    for (const e of [...unwritten]) withdraw(e, 'unsent');
    relaunch = false;
    if (relaunchTimer) { clearTimeout(relaunchTimer); relaunchTimer = null; }
    releaseStale();
    if (jobTimer) { clearInterval(jobTimer); jobTimer = null; }
    if (proc && proc !== finishing && proc !== ending) {
      /* A question waits for the user: the program is stopped at once, as Claude Code's panel stops its program, so
         that it gives the call no result and the transcript keeps the question unanswered, offered again once the
         conversation is opened again (history.js earlierAsks). Its input closed, it would end the turn by itself. */
      if (!refusedWaits() && !(current && current.aborting) && [...pendingAsks.values()].some((a) => a.isQuestion)) stopAsked(closedWhy, '', true);
      else if ((turnGoesOn() || !current) && refusedWaits()) stopAsked(closedWhy);
      else if (turnGoesOn()) { const child = proc; endInput(closedWhy, false); noteLetGo(child, true); } else {
        const busy = busyWords();
        if (busy) stopAsked(closedWhy, busy); else conv.stop(closedWhy);
      }
    }
    /* A program an earlier window left goes on unfollowed; a page that opens the conversation again follows it anew. */
    if (leftTurn) {
      const t = leftTurn;
      leftTurn = null;
      t.close();
      if (!proc && !current && !starting) setStatus('idle');
    }
    listeners.clear();
  };
  /* A tab opens the conversation again after one let it go: messages left when its process exits are sent again, and a
     program it let go of finishing a turn is its own again in the processes file. Until the conversation host says
     otherwise, a window shows it. */
  conv.reuse = () => { disposed = false; shown = true; if (proc && proc === finishing) noteLetGo(proc, false); };
  /* The messages sent and never written to the program, oldest first, as send() was given them; `running` marks the one
     the turn in progress was begun for. A notice of the engine's own is not one. */
  conv.unsent = () => [...unwritten].filter((e) => !e.withdrawn && !e.notice && e.sent).map((e) => ({
    text: e.sent.text, ...(e.sent.extra !== undefined ? { extra: e.sent.extra } : {}),
    ...(current && !current.sent && current.turnId === turnOf(e) ? { running: true } : {}),
  }));
  /*
   * The conversation host hands over (the engine's suspend()). A program in a runner (link.js leaves) that has answered
   * initialize and has something going (goingOn()) goes on as it is for the next host: the protocol is frozen where it
   * has read the program's output to (protocol.js freeze()), and the runner is let go of with the checkpoint { engine,
   * sessionId, live: LIVE_FORMAT, cut, open, mark, state }, its input open: `cut` that byte, `open` the program's
   * requests not answered yet (a permission prompt, a question), `mark` where the host's journal of the conversation
   * stands (markNow()), `state` what the next host's conversation takes on (liveState()). Nothing more is written to the program or told of it here, and the prompts stay open, for the next
   * host to answer. Any other program that runs a turn, or has messages it was sent and has not started on, finishes
   * them without this conversation: its input closed, as dispose() closes it, it is kept in its runner with the
   * checkpoint { engine, sessionId, finishing: true } (link.js leave()); one with nothing to finish is stopped, as is
   * one with nothing going. Either way the send() of each message the program has resolves now with nothing, and what
   * was never written stays unwritten (unsent()). Resolves whether a program was kept.
   */
  conv.leaveRunning = async () => {
    suspended = true;
    liveStop();
    const relaunching = relaunch;
    relaunch = false;
    if (jobTimer) { clearInterval(jobTimer); jobTimer = null; }
    const child = proc;
    if (!child) return false;
    const letGo = () => {
      /* Its exit, which a runner let go of does not report here, is the next host's. */
      if (proc === child) { proc = null; ending = null; finishing = null; if (proto && !proto.frozen) proto.close(); proto = null; }
      /* The send() of each message the program has resolves now, with nothing: the turns that take them end where no one
         here hears, and a window that sent one is answered before its host goes, so that it does not send it again to
         the next one. */
      for (const e of [...inbox.values()]) if (!e.withdrawn) e.finish(null);
      if (current) for (const done of current.waiters.splice(0)) done(null);
    };
    if (child !== ending && !starting && info && proto && !proto.closed && child.leaves === true && goingOn()) {
      const open = proto.openRequests();
      const cut = proto.freeze();
      const mark = markNow();
      stopReasons.set(child, 'the conversation host handed over');
      const kept = { engine: conv.engine, sessionId: id, live: LIVE_FORMAT, cut, open, mark, cwd, state: liveState(relaunching) };
      if (await child.leave(kept, { keepInput: true })) {
        say(`claude (pid ${child.pid}): left to the next conversation host as it runs, its input open, read to byte ${cut}`);
        letGo();
        return true;
      }
      /* Not kept: it finishes what it runs with its input closed, its output read by no one. */
      endInput('the conversation host handed over', false);
      return false;
    }
    const goesOn = child === finishing || turnGoesOn();
    if (!goesOn) { conv.stop('the conversation host handed over'); return false; }
    stopReasons.set(child, 'the conversation host handed over');
    const left = typeof child.leave === 'function' ? await child.leave({ engine: conv.engine, sessionId: id, finishing: true }) : false;
    if (!left) { if (child !== finishing) endInput('the conversation host handed over', false); return false; }
    say(`claude (pid ${child.pid}): left to the next conversation host, its input closed: it finishes what it runs, then exits`);
    /* Let go of with its input closed, as the processes file says of a program that ends by itself (inputHeld()). */
    noteLetGo(child, true);
    letGo();
    return true;
  };
  /* Whether leaveRunning() would leave the program to the next host as it runs, its input open, with nothing of the
     conversation left behind: it has answered initialize, is not starting or on its way out, runs in a runner, has
     something going, and no message waits to be written to it (unsent()), which only this conversation holds. For a
     host that hands its conversations over one at a time (the engine's leaveOne()). */
  conv.leavesRunning = () => {
    const child = proc;
    if (suspended || disposed || !child || child === ending || starting || !info || !proto || proto.closed || child.leaves !== true) return false;
    if (leftTurn || carrying || [...unwritten].some((e) => !e.withdrawn)) return false;
    return goingOn();
  };
  /* Whether the program has something going that stopping it would cut off: a turn, messages it was sent, a prompt or
     a dialog open, work in the background or a prompt it scheduled. */
  const goingOn = () => !!current || inbox.size > 0 || pendingAsks.size > 0 || otherWaits.size > 0 || sideAsks > 0 || mapper.pendingNow().items.length > 0;
  /* Describes for the log what the program has going besides a turn and the messages it was sent: what goingOn()
     counts apart from those two, and a turn the program said it began by itself (openedNow()). '' when it has none of
     these. */
  const busyWords = () => {
    const kinds = { subagent: 'a subagent in the background', command: 'a command in the background', monitor: 'a monitor', timer: 'a scheduled prompt', loop: 'a scheduled prompt', wakeUp: 'a scheduled prompt' };
    const what = mapper.pendingNow().items.map((i) => kinds[i.kind] || 'work in the background');
    if (openedNow()) what.push('a turn it began by itself');
    const asks = [...pendingAsks.values()];
    if (asks.some((a) => !a.isQuestion)) what.push('a permission prompt');
    if (asks.some((a) => a.isQuestion)) what.push('a question for the user');
    if (otherWaits.size) what.push('a dialog for the user');
    if (sideAsks) what.push('a side question');
    const words = [...new Set(what)];
    return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words.join('');
  };
  /* What the conversation holds that the program's output does not say, for the host that takes the program on
     (takeOver()): the turn in progress and the mapper's, the messages written that are not in a turn that ended, the
     program's answer to initialize and what it said it applies, the choices made here, and how the program was
     started. */
  /* `slim` for the checkpoint kept while the program runs, written again and again: the messages the program has taken
     up keep no content, which nothing reads once taken (write(), replayed()) and which can hold images. */
  const liveState = (relaunching, slim = false) => ({
    channel: (ranChannel || mine()).name, model, effort, mode, initMode, bypassAgreed, ultracodeWanted,
    turn: current ? { id: current.turnId, sent: current.sent !== false, aborting: !!current.aborting, begun: !!current.begun, opener: current.opener ? current.opener.uuid : '' } : null,
    mapperTurn: mapper.turnId, stopped: mapper.stopped,
    inbox: [...inbox.values()].filter((e) => !e.withdrawn).map((e) => ({ uuid: e.uuid, blocks: slim && e.taken ? [] : e.blocks, text: e.text,
      attachments: slim && e.taken && e.shown ? [] : e.attachments, taken: !!e.taken, shown: !!e.shown,
      held: !!e.held, heldAt: e.heldAt || 0, notice: !!e.notice, effortCommand: e.effortCommand || '', lost: e.lost || 0, inTurn: !!current && e.turn === current })),
    queued: [...queuedIds],
    info, applied, appliedName, ranOn, queueKnown, canSendNow, fastState, reply, costHere, costAtStart,
    titled, titleAsks, ideSent, ideCarrier: ideCarrier ? ideCarrier.uuid : '', relaunch: relaunching, goesOnFromRewind,
    procKnows, known, wrote: [...wrote], launch: ranLaunch, started,
  });
  /* liveState() `st` taken on, once the output has been read again up to where the host before had read it. */
  const restore = (st) => {
    const str = (v, d = '') => (typeof v === 'string' ? v : d);
    const t = st.turn && typeof st.turn === 'object' && st.turn.id ? st.turn : null;
    if (t) {
      if (!current || current.turnId !== String(t.id)) current = { turnId: String(t.id), waiters: [], aborting: false, stopTimer: null, sent: true };
      current.sent = t.sent !== false;
      current.aborting = t.aborting === true;
      current.begun = t.begun === true;
    } else current = null;
    mapper.resumeTurn(str(st.mapperTurn), st.stopped === true);
    inbox.clear();
    heldNow.clear();
    for (const x of Array.isArray(st.inbox) ? st.inbox : []) {
      if (!x || typeof x.uuid !== 'string' || !x.uuid) continue;
      const e = { uuid: x.uuid, blocks: Array.isArray(x.blocks) ? x.blocks : [], text: str(x.text), attachments: Array.isArray(x.attachments) ? x.attachments : [],
        finish: () => {}, taken: x.taken === true, shown: x.shown === true, held: x.held === true, lost: Number(x.lost) || 0 };
      if (x.heldAt) e.heldAt = Number(x.heldAt) || 0;
      if (x.notice === true) e.notice = true;
      if (x.effortCommand) e.effortCommand = str(x.effortCommand);
      if (x.inTurn === true && current) e.turn = current;
      inbox.set(e.uuid, e);
      if (e.held && !e.shown) heldNow.set(e.uuid, e);
    }
    if (t && current) current.opener = (t.opener && inbox.get(String(t.opener))) || null;
    queuedIds.clear();
    for (const u of Array.isArray(st.queued) ? st.queued : []) if (inbox.has(u)) queuedIds.add(u);
    if (st.info && typeof st.info === 'object') { info = st.info; commands = commandsOf(info.commands); }
    if (st.applied && typeof st.applied === 'object') applied = { ...applied, ...st.applied };
    appliedName = str(st.appliedName, appliedName);
    ranOn = str(st.ranOn);
    model = str(st.model, model);
    effort = EFFORTS.includes(st.effort) ? st.effort : '';
    if (MODES.includes(st.mode)) mode = st.mode;
    if (MODES.includes(st.initMode)) initMode = st.initMode;
    bypassAgreed = bypassAgreed || st.bypassAgreed === true;
    ultracodeWanted = st.ultracodeWanted === true || st.ultracodeWanted === false ? st.ultracodeWanted : null;
    queueKnown = st.queueKnown === true;
    canSendNow = st.canSendNow === true;
    fastState = str(st.fastState, fastState);
    if (st.reply && typeof st.reply === 'object') reply = { turn: str(st.reply.turn), id: str(st.reply.id), synthetic: str(st.reply.synthetic) };
    if (typeof st.costHere === 'number') costHere = st.costHere;
    titled = titled || st.titled === true;
    titleAsks = Math.max(titleAsks, Number(st.titleAsks) || 0);
    ideSent = str(st.ideSent);
    ideCarrier = (st.ideCarrier && inbox.get(st.ideCarrier)) || null;
    relaunch = st.relaunch === true;
    goesOnFromRewind = st.goesOnFromRewind === true;
    if (Number.isFinite(st.procKnows)) procKnows = st.procKnows;
    if (Number.isFinite(st.known)) known = Math.max(known, st.known);
    for (const u of Array.isArray(st.wrote) ? st.wrote : []) if (typeof u === 'string') wrote.add(u);
    ranLaunch = str(st.launch);
    started = str(st.started, started);
    filed = true;
    if (pendingAsks.size) stillWaiting(); else setStatus(current ? 'working' : 'idle');
  };
  /*
   * Takes on a program an earlier conversation host left running for it, as it handed over (leaveRunning()) or by the
   * checkpoint kept while it ran (saveLive()), whichever was last: `child` the runner's
   * (src/agent-host/runners.js inventory(): its `kept` the checkpoint, follow(from) to read its output), `kept` the
   * checkpoint. The program's output is read again from its start, muted, up to `kept.cut`, where the host before had
   * read it: what the conversation learns of it, its background work, its subagents, the prompts it scheduled, its turn
   * so far, is what that host had learnt, and a permission prompt or a question that host had not answered is asked
   * again; then the state that host kept is taken on (restore()). Nothing goes to the listeners meanwhile, and what the
   * program says after `cut` waits for goOn(). Resolves true once read so far, false when the program cannot be taken
   * on (one runs here already, its output cannot be asked for, or it did not come within TAKE_OVER_MS); one it took and
   * could not read on has its input closed, and finishes what it runs before it exits, not killed. Output the runner no
   * longer keeps is skipped, and what it told is not learnt.
   */
  conv.takeOver = (child, kept) => new Promise((resolve) => {
    const st = kept && kept.state && typeof kept.state === 'object' ? kept.state : {};
    if (proc || disposed || !child || typeof child.follow !== 'function') { resolve(false); return; }
    /* The program runs on the channel that host kept, which this conversation keeps too; with none named there, on the
       one it keeps here, else the first. */
    const keptThere = pin.given(channelsOf(), typeof st.channel === 'string' ? st.channel : '');
    keep(keptThere ? channelsOf().find((c) => c.name === keptThere) : mine());
    ranChannel = mine();
    const link = adoptLink(child);
    const cut = Math.max(0, Number(kept && kept.cut) || 0);
    proc = link;
    runs++;
    toldProcess();
    filed = true;
    muted = true;
    costAtStart = typeof st.costAtStart === 'number' ? st.costAtStart : null;
    mapper.state.costSoFar = costAtStart;
    if (Number.isInteger(link.pid)) {
      say(`claude (pid ${link.pid}) runs ${conv.id}`);
      if (opts.processes) opts.processes.started(link.pid, id);
    }
    say(`claude (pid ${link.pid}): taken on from an earlier conversation host; reading its output again up to byte ${cut}`);
    /* The session's prompts the program took up as it started, as listed in the answer to initialize it gave the
       earlier host. What it scheduled and cancelled since comes again with its output. For a program that lists none,
       they are read from the transcript once that output gives a turn's init message. */
    { const listed = listedIn(st.info, link.pid); if (listed) mapper.programStarted(id, cwd, { listed }); }
    watch(link);
    let done = false;
    let timer = null;
    const finish = (ok) => { if (done) return; done = true; clearTimeout(timer); resolve(ok); };
    wire(link, { offset: 0, replay: { to: cut, open: Array.isArray(kept && kept.open) ? kept.open : [], done: () => { restore(st); finish(true); } } });
    /* The runner sends the output a chunk at a time, and a segment of it removed meanwhile is one more gap. */
    if (typeof child.on === 'function') {
      child.on('gap', (g) => {
        say(`claude (pid ${link.pid}): its output before byte ${g && g.at} is no longer kept; what it told there is not learnt`);
        if (proto) proto.skipTo(g && g.at);
      });
    }
    timer = setTimeout(() => {
      if (done) return;
      say(`claude (pid ${link.pid}): its output did not come up to byte ${cut} within ${TAKE_OVER_MS / 1000} s; its input is closed and it is left to finish its work`);
      muted = false;
      exitLater = null;
      endInput('it could not be taken on from the earlier conversation host', false);
      finish(false);
    }, opts.takeOverMs > 0 ? opts.takeOverMs : TAKE_OVER_MS);
    if (timer.unref) timer.unref();
    try { child.follow(0); } catch (e) {
      say(`claude (pid ${link.pid}): its output could not be asked for again (${(e && e.message) || e}); its input is closed and it is left to finish its work`);
      muted = false;
      exitLater = null;
      endInput('it could not be taken on from the earlier conversation host', false);
      finish(false);
    }
  });
  /* The conversation goes on with the program it took on (takeOver()), heard by its listeners from now on: what the
     options and the pending work are, then what the program said after the byte the host before read it to, and its
     exit if it came meanwhile. */
  conv.goOn = () => {
    if (!muted) return;
    muted = false;
    try { onChange(); } catch (_) { /* heard */ }
    emit({ type: 'options', options: conv.options() });
    emit(mapper.pendingNow());
    watchJobs();
    if (proto) proto.resume();
    if (exitLater) { const x = exitLater; exitLater = null; x(); }
    /* Once it has said, an effort option that was pending is sent again (options()). */
    else readApplied().then(() => emit({ type: 'options', options: conv.options() }));
  };
  /* The program's answer to initialize (models, account, version), or null before it. */
  conv.programInfo = () => info;
  /* The version that answer gives (contract.js programVersion), '' before it; read in the conversation host after each
     event for the windows' copies (remoteFields). */
  conv.programVersion = () => (info && typeof info.claude_code_version === 'string' ? info.claude_code_version : '');
  /* While the conversation follows a program an earlier host left that does not end by itself (followLeft()): { where,
     pids }, as wouldWait() names it; else null. Among the remoteFields, so that a window that shows a conversation the
     host runs takes nothing handed on for it either (chat/src/host/engine-source.js deliver()). */
  conv.leftHeld = () => (leftTurn && leftTurn.stays ? { where: leftWhere(), pids: leftTurn.pids.slice() } : null);
  /* Whether the turn shown runs in a process this conversation did not start (followLeft()) and it has no program of
     its own: letting it go cuts nothing off, as that process goes on and whatever opens the conversation next follows
     it anew. */
  conv.followsOnly = () => !!leftTurn && !proc && !current && !starting;
  /* wouldWait() among them too: a window or a newer host that has the conversation through the host reads it as a field,
     so that what it hands on to one whose turn runs in another process is answered not received there as well
     (chat/src/host/engine-source.js and src/agent-host/module-api.js deliver()), not as sent. */
  conv.remoteFields = [...new Set([...(Array.isArray(conv.remoteFields) ? conv.remoteFields : []), 'programVersion', 'leftHeld', 'wouldWait'])];
  /* The engine knows more of its models' windows (opts.windowOf): while no turn has begun since, the newest replayed
     turn that showed its context with no window has it now, in a usage event outside any turn; and the newest reply
     kept without a window, shown with none or with a million for the [1m] mark, is kept with the one its model now has,
     as for a reply whose window was known when it was replayed. */
  conv.windowsChanged = () => {
    if (unwindowed && !current) {
      const w = windowOf(unwindowed.model);
      if (w > 0) {
        const u = unwindowed;
        unwindowed = null;
        emit({ type: 'usage', input: 0, output: 0, cacheRead: 0, cacheWrite: 0, contextUsed: u.contextUsed, contextWindow: w });
      }
    }
    const f = newestKept;
    /* Its model with the mark of the pick, as the replay showed it (ownReplay()). */
    const kept = f && f.contextUsed > 0 && !(f.contextWindow > 0) && f.model ? windowOf(withMillionMark(f.model, modelName(pickNow()))) : 0;
    if (kept > 0) { newestKept = null; keepFigure({ ...f, contextWindow: kept }); }
  };
  /* The program's get_usage answer: under `session`, the session's cost (total_cost_usd), time in API calls and in all
     (total_api_duration_ms, total_duration_ms), lines added and removed, and each model's figures (model_usage); null
     when no process runs or it does not answer. */
  conv.usage = () => (proto && !proto.closed
    ? proto.request('get_usage', { skip_behaviors: true }, { timeout: 10000 }).catch(() => null)
    : Promise.resolve(null));

  /*
   * A side question (/btw), as Claude Code's own panel asks one: the model answers `question` about the conversation
   * beside it, in no turn, so that a turn that runs goes on (the program's side_question request). `o.history` is the
   * thread of side questions answered before, [{ question, response, fallbackNotice? }], which the model reads first.
   * One is asked at a time: a newer one withdraws the one before, as aborting `o.signal` does, and so does the program
   * not answering within SIDE_QUESTION_MS, the five minutes Claude Code's panel waits (`opts.sideQuestionMs` for
   * checks). A program that does not run is started first, without a message. Resolves, never rejects, with
   *   { response, synthetic, fallbackNotice? }   `response` the answer, null when the program gave none; `synthetic` true
   *                                             when the program wrote it rather than the model (an error worded as a
   *                                             reply); `fallbackNotice` what the program says when the model refused and
   *                                             another model answered
   *   { error, code }                            when none came: code 'superseded', 'cancelled' or 'timeout' for a
   *                                             question withdrawn, 'empty' for no question, else what kept the program
   *                                             from starting or answering ('elsewhere', 'closed', the program's own code,
   *                                             or 'failed')
   */
  const SIDE_QUESTION_MS = 300000;
  let sideAsking = null;
  const sideStop = (message, code) => Object.assign(new Error(message), { code });
  conv.sideQuestion = async (question, o = {}) => {
    const q = typeof question === 'string' ? question.trim() : '';
    if (!q) return { error: 'A side question cannot be empty.', code: 'empty' };
    if (disposed) return { error: 'The conversation is closed.', code: 'closed' };
    if (sideAsking) sideAsking.abort(sideStop('Side question superseded by a newer one', 'superseded'));
    const ctl = new AbortController();
    sideAsking = ctl;
    const outer = o && o.signal && typeof o.signal.addEventListener === 'function' ? o.signal : null;
    const onOuter = () => ctl.abort(sideStop('Side question cancelled', 'cancelled'));
    if (outer) { if (outer.aborted) onOuter(); else outer.addEventListener('abort', onOuter, { once: true }); }
    const timer = setTimeout(() => ctl.abort(sideStop('Side question timed out', 'timeout')), opts.sideQuestionMs > 0 ? opts.sideQuestionMs : SIDE_QUESTION_MS);
    if (timer.unref) timer.unref();
    const withdrawn = () => {
      const r = ctl.signal.reason;
      return { error: r && r.message ? r.message : 'Side question cancelled', code: r && r.code ? r.code : 'cancelled' };
    };
    const gone = new Promise((resolve) => { if (ctl.signal.aborted) resolve(); else ctl.signal.addEventListener('abort', resolve, { once: true }); });
    const history = (o && Array.isArray(o.history) ? o.history : [])
      .filter((h) => h && typeof h.question === 'string' && typeof h.response === 'string')
      .map((h) => ({ question: h.question, response: h.response, ...(typeof h.fallbackNotice === 'string' && h.fallbackNotice ? { fallback_notice: h.fallbackNotice } : {}) }));
    sideAsks += 1;
    try {
      if (!proto || proto.closed || proc === ending || starting) {
        const started = conv.start();
        started.catch(() => {});
        try { await Promise.race([started, gone]); } catch (e) {
          /* A start that waited for an earlier window's process says the conversation works meanwhile. */
          if (!current && conv.status === 'working') setStatus('idle');
          return ctl.signal.aborted ? withdrawn() : { error: e.message, code: e.code || 'notStarted' };
        }
      }
      if (ctl.signal.aborted) return withdrawn();
      if (!proto || proto.closed) return { error: 'Claude Code is not running.', code: 'closed' };
      let r;
      try {
        r = await proto.request('side_question', { question: q, ...(history.length ? { history } : {}) }, { timeout: 0, signal: ctl.signal });
      } catch (e) { return ctl.signal.aborted ? withdrawn() : { error: e.message, code: e.code || 'failed' }; }
      const fb = r && r.refusal_fallback && typeof r.refusal_fallback.content === 'string' ? r.refusal_fallback.content : '';
      return { response: r && typeof r.response === 'string' ? r.response : null, synthetic: !!(r && r.synthetic === true), ...(fb ? { fallbackNotice: fb } : {}) };
    } finally {
      clearTimeout(timer);
      if (outer) outer.removeEventListener('abort', onOuter);
      if (sideAsking === ctl) sideAsking = null;
      sideAsks -= 1;
      reviewIdle();
    }
  };

  /*
   * Prompt suggestions, as Claude Code's own panel has them: a program started with them on (initialize
   * promptSuggestions, from ctx.claudeSettings().promptSuggestions, on unless false) may send, after a turn, the message
   * it expects the user to type next, a `promptSuggestion` event { suggestion } (mapper.js; '' takes one back).
   * pauseSuggestions(true) has the program stop making them, as Claude Code's panel has it while the panel cannot be
   * seen (set_prompt_suggestions_paused), and pauseSuggestions(false) has it go on; the setting turned off pauses them
   * too, from the next call or start. The state is kept for the next process, which is told it as it starts, and a
   * process is told only what differs from what it was told last. A program that does not know the request refuses it,
   * which changes nothing. With a third-party provider Claude Code's panel shows none (suggestionsWithheld()): a
   * program whose variables choose one is started with them off, which then makes none, and one whose answer to
   * initialize names one is paused once it answers; what it sends all the same is not shown (emit()).
   */
  let suggestionsPaused = false;
  /* The process last told whether suggestions pause, and what it was told; a process started with them on starts with
     them going, one started with them off makes none, as if paused. */
  let suggestionsTold = { to: null, paused: false };
  /* The process started with them off for its provider, which is not told to pause them or go on. */
  let startedWithheld = null;
  const suggestionsOn = () => {
    try { const s = typeof ctx.claudeSettings === 'function' ? ctx.claudeSettings() : null; return !(s && s.promptSuggestions === false); } catch (_) { return true; }
  };
  const tellSuggestions = () => {
    const p = proto;
    if (!p || p.closed || startedWithheld === p) return;
    const paused = suggestionsPaused || !suggestionsOn() || suggestionsHeld();
    const told = suggestionsTold.to === p ? suggestionsTold.paused : false;
    suggestionsTold = { to: p, paused };
    if (told === paused) return;
    p.request('set_prompt_suggestions_paused', { paused }, { timeout: 10000 }).catch(() => {});
  };
  /* The initialize field of the process starting; once the request is written, the process is told when suggestions
     pause. */
  const suggestionFields = () => {
    const withheld = suggestionsWithheld(programVars(), null);
    const on = suggestionsOn() && !withheld;
    suggestionsTold = { to: proto, paused: !on };
    startedWithheld = withheld ? proto : null;
    Promise.resolve().then(tellSuggestions);
    return { promptSuggestions: on };
  };
  conv.pauseSuggestions = (paused) => { suggestionsPaused = paused === true; tellSuggestions(); };

  /*
   * Moves tool call `toolId`, a command or a subagent running in the foreground, to the background, as Claude Code's
   * own Run in background does (the program's background_tasks request): the call's result comes at once and says so,
   * the turn goes on, and the work shows as a `background` event until it ends. Resolves to 'moved'; 'notFound' when
   * nothing of that call runs in the foreground (it has not run for long enough to be a task yet, it has ended, or the
   * program is not running); 'disabled' when the session runs nothing in the background; 'failed' when the program
   * did not answer.
   */
  conv.runInBackground = async (toolId) => {
    const id = typeof toolId === 'string' ? toolId : '';
    if (!id || !proto || proto.closed) return 'notFound';
    try {
      const r = await proto.request('background_tasks', { tool_use_id: id }, { timeout: 10000 });
      return r && r.backgrounded === false ? 'notFound' : 'moved';
    } catch (e) {
      return String((e && e.message) || '').includes(NO_BACKGROUND) ? 'disabled' : 'failed';
    }
  };

  /*
   * What command `toolId`, running in the foreground long enough to be a task of the program's (noteForeground), has
   * printed so far, as Claude Code's own panel shows it under the call's card while it runs (the program's
   * get_task_output): { output, totalBytes, truncated }, `output` the end of it when `truncated`. Null when the call is
   * no such task, the program is not running or it does not answer, as one too old to know the request does not.
   */
  conv.commandOutput = async (toolId) => {
    const task = typeof toolId === 'string' ? foregroundTasks.get(toolId) : undefined;
    if (!task || !proto || proto.closed) return null;
    try {
      const r = await proto.request('get_task_output', { task_id: task }, { timeout: COMMAND_OUTPUT_MS });
      if (!r || typeof r.output !== 'string') return null;
      return { output: r.output, totalBytes: Number(r.total_bytes) || 0, truncated: r.truncated === true };
    } catch (_) {
      return null;
    }
  };

  /*
   * What fills the context window, as Claude Code's own context usage box shows it (the program's get_context_usage),
   * or null when the program does not answer. A conversation whose program is not running starts it first, as Claude
   * Code's own panel does to ask; one another process has open is not started (start()) and answers null:
   *   { model, totalTokens, maxTokens, percentage, autoCompactAt, categories, memoryFiles, agents }
   * `categories` are [{ id, name, tokens, kind }] in the program's order, `kind` 'used', 'free' (the space left),
   * 'buffer' (kept free for compacting) or 'deferred' (tools loaded only when used, not counted), each with its name as
   * the program gives it (System prompt, Messages, Skills, Memory files, Free space, ...); `memoryFiles` are
   * [{ path, type, tokens }] (CLAUDE.md files and rules), `agents` [{ name, tokens }]; `autoCompactAt` is the number of
   * tokens at which the program compacts the conversation, or 0 when it does not. With `estimate`, the program counts
   * the files itself instead of asking the model's token count, which is quicker and less exact.
   */
  conv.contextUsage = async (o) => {
    if (disposed) return null;
    if (!proto || proto.closed || proc === ending || starting) {
      /* A start that waited for an earlier window's process says the conversation works meanwhile; one that failed leaves
         an idle conversation idle. */
      try { await conv.start(); } catch (_) { if (!current && conv.status === 'working') setStatus('idle'); return null; }
    }
    if (!proto || proto.closed) return null;
    let u;
    try { u = await proto.request('get_context_usage', o && o.estimate === true ? { detail: 'summary' } : {}, { timeout: 30000 }); } catch (_) { return null; }
    const r = contextOf(u);
    /* The work plan plugin's notes, a part of the messages (kind 'part'), which the total already counts. */
    let plan = null;
    try {
      const of = typeof opts.planCategory === 'function' ? opts.planCategory : planCounter();
      plan = r && typeof of === 'function' ? await of(transcript()) : null;
    } catch (_) { plan = null; }
    if (plan && typeof plan === 'object') r.categories.push(plan);
    return r;
  };
  /*
   * The rows of the conversation's information box (contract.js info): the program's process, the folder that keeps
   * the transcript (written from ~ when under the home folder, homeShown), and the size on disk of the transcript with
   * the conversation's folder beside it (its subagents and tool results). The box copies a value as it shows it.
   */
  conv.info = async () => {
    const file = ownTranscript();
    const size = (p) => {
      let st;
      try { st = fs.statSync(p); } catch (_) { return 0; }
      if (!st.isDirectory()) return st.size;
      let n = 0;
      try { for (const e of fs.readdirSync(p)) n += size(path.join(p, e)); } catch (_) { /* unreadable */ }
      return n;
    };
    const bytes = file ? size(file) + size(file.replace(/\.jsonl$/, '')) : 0;
    const shown = bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
    const version = info && info.claude_code_version ? `Claude Code ${info.claude_code_version}` : '';
    return [
      ...(started ? [{ label: 'Program', value: version ? `${started} (${version})` : started }] : []),
      { label: 'Process', value: proc ? `pid ${proc.pid}` : 'not running' },
      { label: 'Transcripts', value: file ? homeShown(path.dirname(file)) : 'none yet' },
      { label: 'On disk', value: file ? shown : 'nothing yet' },
    ];
  };
  conv.running = () => !!proc;
  conv.pid = () => (proc ? proc.pid : 0);
  conv.channel = () => mine().name;

  if (existing) {
    const file = sessions.transcriptOf(id, { cwd, env: here() });
    const s = file ? sessions.summarize(file) : null;
    /* A transcript whose replies are all quiet has no reply the page shows. */
    if (s) { conv.title = s.title; conv.lastReplyAt = s.lastReplyAt || (s.saidAt ? 0 : s.lastActiveAt); conv.lastSaidAt = s.saidAt || 0; replyBefore = conv.lastReplyAt; conv.lastUserAt = s.lastUserAt; titled = s.titleFrom === 'custom' || s.titleFrom === 'ai'; }
  }
  return conv;
}

module.exports = { createConversation, contentOf, questionForm, suggestionsWithheld, SUGGESTION_VAR, contextOf, homeShown, modelName, planRequest, settingsMode, settingsModel, unusable, callSubject, EFFORT_NAMES, TITLE_ASKS, STOP_WAIT_MS, IDLE_STOP_MS, ANNOUNCE_WAIT_MS, DECLINED_BECAUSE, DENIED, USER_REJECT, PLAN_KEEP, LIVE_FORMAT, LIVE_RUNNING };
