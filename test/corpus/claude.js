// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code part of the test corpus (test/corpus/generate.js): the conversations of plan.js written as Claude
 * Code 2.1.346 writes them under <home>/.claude, the shape Agent Tower reads them in (src/engines/claude/sessions.js,
 * history.js, background.js, subagent-data.js).
 *
 *   projects/<project name>/<session id>.jsonl      a conversation's transcript, in the project folder named after the
 *                                                   folder it started in (sessions.js projectName); its modification
 *                                                   time is its last record's
 *   projects/<...>/<session id>/subagents/agent-<agent id>.jsonl and .meta.json
 *                                                   a subagent's transcript, its records isSidechain, and the call that
 *                                                   started it (toolUseId)
 *   jobs/<job id>/state.json                         the record of a `claude --bg` session, whose own transcript is a
 *                                                   conversation of its own with sessionKind 'bg'
 *
 * Records carry what the program writes: parentUuid chaining each to the one before, cwd, sessionId, version,
 * gitBranch, entrypoint ('claude-vscode' for Claude Code's panel, 'cli' for a terminal, 'sdk-cli' for `claude -p` and
 * `claude --bg`), timestamp and uuid. A typed prompt has origin { kind: 'human' }, as every prompt typed in a panel or
 * a terminal has since 2.1.234; a prompt without it from such a version is read as a `claude -p` one. Each content
 * block of a reply is a record of its own sharing the reply's message.id, as the program streams them.
 *
 * Shapes (plan.js turnsOf has the steps):
 *   plain, text-tool-short, long-compacted (compact_boundary records each followed by the summary, isCompactSummary),
 *   stop-hook (after the reply a stop_hook_summary system record and the hook's feedback as a model-only user record,
 *   then a short reply), mid-turn (an enqueue queue-operation when the user typed, and the message as a queued_command
 *   attachment after the tool result where the model read it), subagent, bg-job (a Bash call whose result says
 *   `backgrounded · <job id>`, the session's transcript and its job record), print-run (`claude -p`: entry point
 *   sdk-cli, prompt of no origin), commands-only (slash commands that sent the model nothing, so no title), empty (no
 *   transcript: Claude Code writes one with the first message; the conversation is known only to the program that
 *   started it, which for Agent Tower is its engine's unsent.json, written by generate.js).
 * Titles: an ai-title record after the first reply where the plan says the title is Claude Code's, a custom-title
 * record where it is a rename (half of them early, so that in a long transcript the rename lies before the tail
 * Agent Tower reads first), else the first prompt.
 */
const fs = require('fs');
const path = require('path');
const { rng } = require('./words');
const { turnsOf } = require('./plan');

const VERSION = '2.1.346';
const MODEL = 'claude-sonnet-4-5-20250929';
const TOOL_NAMES = { bash: 'Bash', read: 'Read', edit: 'Edit', grep: 'Grep' };
const projectName = (cwd) => String(cwd).replace(/[^a-zA-Z0-9]/g, '-');
const iso = (ms) => new Date(Math.round(ms)).toISOString();

/* The ids of conversation `conv`: its session id, and for a subagent its agent id. */
function idsOf(conv, seed) {
  const r = rng(seed, 'claude', conv.n, conv.parent ? `id-${conv.kind}` : 'id');
  return { sessionId: r.uuid(), agentId: `a${r.hex(16)}`, jobId: r.hex(8) };
}

/*
 * Writes `convs` (plan.js headers of agent 'claude') under `config` (<home>/.claude). Returns { files, bytes, transcripts:
 * Map of key to { id, file }, unsent: [{ id, cwd, at }] for the empty ones }.
 */
function writeClaude({ config, convs, seed }) {
  const byKey = new Map(convs.map((c) => [c.key, c]));
  const ids = new Map(convs.map((c) => [c.key, idsOf(c, seed)]));
  const out = { files: 0, bytes: 0, transcripts: new Map(), unsent: [] };
  const write = (file, text, at) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    if (at) { const t = new Date(Math.round(at)); fs.utimesSync(file, t, t); }
    out.files++;
    out.bytes += Buffer.byteLength(text);
  };
  for (const conv of convs) {
    const id = ids.get(conv.key);
    if (conv.shape === 'empty') { out.unsent.push({ key: conv.key, id: id.sessionId, cwd: conv.folder, at: conv.createdAt }); continue; }
    if (conv.kind === 'subagent') continue;
    const r = rng(seed, 'claude', conv.n, conv.parent ? 'records-child' : 'records');
    const lines = recordsOf(conv, { r, seed, id, ids, byKey });
    const file = path.join(config, 'projects', projectName(conv.folder), `${id.sessionId}.jsonl`);
    write(file, lines.join('\n') + '\n', conv.updatedAt);
    out.transcripts.set(conv.key, { id: id.sessionId, file });
    /* Its subagents' transcripts, beside it. */
    for (const ch of conv.children.filter((c) => c.kind === 'subagent')) {
      const child = byKey.get(ch.key);
      const cid = ids.get(ch.key);
      const cr = rng(seed, 'claude', child.n, 'records-sub');
      const sub = recordsOf(child, { r: cr, seed, id: { ...cid, sessionId: id.sessionId }, ids, byKey, sidechain: cid.agentId });
      const dir = path.join(config, 'projects', projectName(conv.folder), id.sessionId, 'subagents');
      const subFile = path.join(dir, `agent-${cid.agentId}.jsonl`);
      write(subFile, sub.join('\n') + '\n', child.updatedAt);
      write(path.join(dir, `agent-${cid.agentId}.meta.json`), JSON.stringify({ toolUseId: toolUseIdOf(conv.key, ch.key, seed), agentType: 'general-purpose', description: child.prompt.split(' ').slice(0, 4).join(' ') }) + '\n', child.updatedAt);
      out.transcripts.set(ch.key, { id: cid.agentId, file: subFile, parentId: id.sessionId });
    }
    /* A background session's record. */
    if (conv.kind === 'background' && conv.parent) {
      const job = jobIdOf(conv, seed, byKey);
      const st = { state: 'done', detail: '', needs: null, tokens: 1000 + (conv.n % 9000), name: conv.prompt.split(' ').slice(0, 5).join(' '), intent: conv.prompt,
        output: { result: 'Finished.' }, sessionId: id.sessionId, linkScanPath: file, createdAt: Math.round(conv.createdAt), updatedAt: Math.round(conv.updatedAt),
        firstTerminalAt: Math.round(conv.updatedAt), lastTerminalAt: Math.round(conv.updatedAt) };
      write(path.join(config, 'jobs', job, 'state.json'), JSON.stringify(st, null, 2) + '\n', conv.updatedAt);
      out.transcripts.get(conv.key).jobId = job;
    }
  }
  return out;
}

/* The id of the tool call in `parentKey` that started child `childKey`. */
const toolUseIdOf = (parentKey, childKey, seed) => `toolu_${rng(seed, 'claude', parentKey, childKey, 'call').hex(24)}`;
/* The job id of background session `conv`, as its parent's Bash call printed it. */
const jobIdOf = (conv, seed, byKey) => rng(seed, 'claude', byKey.get(conv.parent).key, conv.key, 'job').hex(8);

/* The JSON lines of conversation `conv`'s transcript (or, with `sidechain`, of the subagent with that agent id). */
function recordsOf(conv, { r, seed, id, byKey, sidechain = '' }) {
  const lines = [];
  const turns = turnsOf(conv, seed);
  const sdk = conv.shape === 'print-run' || conv.kind === 'background';
  const entrypoint = sdk ? 'sdk-cli' : r.chance(0.6) ? 'claude-vscode' : 'cli';
  const branch = r.pick(['main', 'main', 'dev', `feature/${r.word()}`, 'HEAD']);
  const cwd = conv.folder;
  let parent = null;
  let first = true;
  const uuid = () => r.uuid();
  const head = (type, at, extra = {}) => {
    const rec = { parentUuid: parent, isSidechain: !!sidechain, userType: 'external', cwd, sessionId: id.sessionId, version: VERSION, gitBranch: branch, entrypoint,
      ...(sidechain ? { agentId: sidechain } : {}), type, ...extra, uuid: uuid(), timestamp: iso(at) };
    if (first && conv.kind === 'background' && conv.parent && !sidechain) rec.sessionKind = 'bg';
    first = false;
    parent = rec.uuid;
    return rec;
  };
  const push = (rec) => lines.push(JSON.stringify(rec));
  const usage = () => ({ input_tokens: r.int(3, 40), cache_creation_input_tokens: r.int(0, 3000), cache_read_input_tokens: r.int(10000, 120000), output_tokens: r.int(20, 2500),
    service_tier: 'standard' });
  const reply = (blocks, at, stop) => {
    const mid = `msg_${r.hex(24)}`;
    const req = `req_${r.hex(24)}`;
    const u = usage();
    blocks.forEach((b, i) => push(head('assistant', at, { message: { id: mid, type: 'message', role: 'assistant', model: MODEL, content: [b],
      stop_reason: i === blocks.length - 1 ? stop : null, stop_sequence: null, usage: u }, requestId: req })));
  };
  const renameEarly = conv.titleFrom === 'custom' && r.chance(0.5);
  let titled = false;
  const titleRecord = () => {
    if (titled || sidechain) return;
    if (conv.titleFrom === 'ai') push({ type: 'ai-title', aiTitle: conv.title, sessionId: id.sessionId });
    if (conv.titleFrom === 'custom' && renameEarly) push({ type: 'custom-title', customTitle: conv.title, sessionId: id.sessionId });
    titled = true;
  };
  for (const t of turns) {
    if (t.compaction) {
      const c = t.compaction;
      const before = parent;
      parent = null;
      push(head('system', c.at, { subtype: 'compact_boundary', content: 'Conversation compacted', isMeta: false, level: 'info', logicalParentUuid: before,
        compactMetadata: { trigger: c.trigger, preTokens: c.preTokens } }));
      push(head('user', c.at + 1, { message: { role: 'user', content: c.summary }, isVisibleInTranscriptOnly: true, isCompactSummary: true }));
    }
    if (t.origin === 'command') {
      push(head('user', t.at, { message: { role: 'user', content: `<command-name>${t.user}</command-name>\n<command-message>${t.user.slice(1)}</command-message>\n<command-args></command-args>` },
        origin: { kind: 'human' } }));
      push(head('user', t.at + 50, { message: { role: 'user', content: `<local-command-stdout>${r.sentence(4, 9)}</local-command-stdout>` } }));
      continue;
    }
    const prompt = sidechain ? { message: { role: 'user', content: t.user } } : sdk ? { message: { role: 'user', content: t.user } }
      : { message: { role: 'user', content: t.user }, origin: { kind: 'human' }, permissionMode: 'default' };
    if (!sdk && !sidechain) prompt.promptId = r.uuid();
    push(head('user', t.at, prompt));
    let pending = [];
    for (const s of t.steps) {
      if (s.type === 'thinking') pending.push({ type: 'thinking', thinking: s.text, signature: r.hex(64) });
      else if (s.type === 'text') {
        pending.push({ type: 'text', text: s.text });
        const last = s === t.steps[t.steps.length - 1];
        const next = t.steps[t.steps.indexOf(s) + 1];
        if (last || (next && next.type === 'hook')) { reply(pending, s.at, 'end_turn'); pending = []; titleRecord(); }
      } else if (s.type === 'tool' || s.type === 'agent' || s.type === 'background') {
        const callId = s.type === 'agent' ? toolUseIdOf(conv.key, s.childKey, seed) : `toolu_${r.hex(24)}`;
        const child = s.childKey ? byKey.get(s.childKey) : null;
        let input, result, extra;
        if (s.type === 'tool') {
          input = s.input;
          result = s.output;
          extra = s.tool === 'bash' ? { stdout: s.output, stderr: '', interrupted: false, isImage: false } : s.tool === 'read'
            ? { type: 'text', file: { filePath: s.input.file_path, content: s.output, numLines: s.output.split('\n').length, startLine: 1, totalLines: s.output.split('\n').length } }
            : { filenames: [], numFiles: 0, content: s.output };
        } else if (s.type === 'agent') {
          input = { description: s.description, prompt: child ? child.prompt : s.prompt, subagent_type: 'general-purpose' };
          result = [{ type: 'text', text: s.report }];
          extra = { status: 'completed', prompt: input.prompt, agentId: idsOf(child, seed).agentId, content: result, totalDurationMs: Math.round(s.endAt - s.at),
            totalTokens: r.int(5000, 60000), totalToolUseCount: r.int(1, 12) };
        } else {
          const job = jobIdOf(child, seed, byKey);
          input = { command: `claude --bg ${JSON.stringify(child.prompt)}`, description: 'Start a background session' };
          result = `backgrounded · ${job}\nRun \`claude attach ${job}\` to watch it, or \`claude jobs\` to list background sessions.`;
          extra = { stdout: result, stderr: '', interrupted: false, isImage: false };
        }
        pending.push({ type: 'tool_use', id: callId, name: s.type === 'agent' ? 'Agent' : s.type === 'background' ? 'Bash' : TOOL_NAMES[s.tool], input });
        reply(pending, s.at, 'tool_use');
        pending = [];
        const asked = parent;
        push(head('user', s.endAt || s.at + 500, { message: { role: 'user', content: [{ tool_use_id: callId, type: 'tool_result', content: result, is_error: false }] },
          toolUseResult: extra, sourceToolAssistantUUID: asked }));
        titleRecord();
      } else if (s.type === 'interject') {
        /* Typed while the turn ran: queued at once, read by the model after the tool result before it. */
        push({ type: 'queue-operation', operation: 'enqueue', timestamp: iso(s.at - 3000), sessionId: id.sessionId, content: s.text });
        push({ type: 'queue-operation', operation: 'dequeue', timestamp: iso(s.at), sessionId: id.sessionId });
        push(head('attachment', s.at, { attachment: { type: 'queued_command', prompt: s.text, commandMode: 'prompt', timestamp: iso(s.at - 3000), source_uuid: r.uuid() } }));
      } else if (s.type === 'hook') {
        push(head('system', s.at, { subtype: 'stop_hook_summary', hookCount: 1, hookInfos: [{ command: 'python3 "$CLAUDE_PROJECT_DIR"/.claude/hooks/stop-check.py' }], hookErrors: [],
          preventedContinuation: false, stopReason: '', hasOutput: true, level: 'suggestion', toolUseID: r.uuid() }));
        push(head('user', s.at + 20, { message: { role: 'user', content: [{ type: 'text', text: `Stop hook feedback:\n[python3 "$CLAUDE_PROJECT_DIR"/.claude/hooks/stop-check.py]: ${s.text}` }] },
          isMeta: true }));
      }
    }
    if (pending.length) { reply(pending, t.endAt, 'end_turn'); titleRecord(); }
  }
  if (conv.titleFrom === 'custom' && !renameEarly && !sidechain) push({ type: 'custom-title', customTitle: conv.title, sessionId: id.sessionId });
  return lines;
}

module.exports = { writeClaude, projectName, idsOf, VERSION };
