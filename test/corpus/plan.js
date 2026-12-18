// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The plan of the test corpus (test/corpus/generate.js): which conversations each agent gets, of which shape, in which
 * folder, when, with which title, as one model that the writers of each agent (claude.js, codex.js, opencode.js) turn
 * into that agent's own files.
 *
 * A conversation's header is made at once for the whole corpus (planAgent): { agent, key, n, shape, kind, parent,
 * children, folder, createdAt, updatedAt, title, titleFrom, archivedAt, times }. Its turns, which hold the text, are
 * made only when its writer asks (turnsOf), so that a corpus of gigabytes is never in memory at once. Both come from
 * generators fixed by the seed, the agent and the conversation's number (words.js rng), so each conversation is the
 * same whatever the counts of the others.
 *
 * turnsOf(conv) gives [{ at, user, origin, endAt, compaction, steps }]: `origin` 'typed' or 'command' (a slash command
 * that sent nothing to the model), `compaction` { summary, trigger, preTokens, at } for one made before the turn, and
 * `steps` in order, each with its time `at`:
 *   { type: 'thinking', text }                     the model's reasoning
 *   { type: 'text', text }                         a reply
 *   { type: 'tool', tool, input, output, endAt }   a call: tool 'bash' | 'read' | 'edit' | 'grep'; `output` its result
 *   { type: 'interject', text }                    a message the user typed while the turn ran, taken up mid-turn
 *   { type: 'hook', text }                         what a Stop hook said after the reply, which sent the model on
 *   { type: 'agent', childKey, description, prompt, report, endAt }   a subagent the model started, with the child's
 *                                                                     description and prompt
 *   { type: 'background', childKey, command, prompt }                 a background session the model started
 * A child conversation (kind 'subagent' or 'background') has `parent`, the parent's key, and `spawn`, the step's
 * place, so that the child's times fall within its parent's call.
 */
const path = require('path');
const { rng, bigOutput } = require('./words');

const DAY = 86400e3;

/* Each agent's shapes and their default share of its conversations. A shape names what a conversation looks like on
   disk; generate.js documents each one. Children (a subagent's transcript, a background session) come with their
   parents and are not counted here. A shape whose share is 0 comes only when --mix gives it one. */
const SHAPES = Object.freeze({
  claude: { plain: 0.5, 'print-run': 0.14, 'prose-tool-tail': 0.08, 'stop-hook-tail': 0.07, 'mid-turn': 0.05, subagent: 0.05, 'compacted': 0.04,
    'bg-job': 0.03, 'commands-only': 0.02, empty: 0.02, long: 0 },
  codex: { plain: 0.45, 'prose-tool-tail': 0.1, 'stop-hook-tail': 0.08, 'mid-turn': 0.07, subagent: 0.08, exec: 0.08, 'compacted': 0.05,
    archived: 0.06, empty: 0.03 },
  opencode: { plain: 0.5, 'prose-tool-tail': 0.12, subagent: 0.12, 'compacted': 0.08, archived: 0.1, empty: 0.08 },
});

/* Counts per shape for `total` conversations with shares `mix`, by largest remainder, so that they add up exactly. */
function apportion(total, mix) {
  const names = Object.keys(mix).filter((k) => mix[k] > 0);
  const sum = names.reduce((s, k) => s + mix[k], 0);
  if (!sum || total <= 0) return {};
  const raw = names.map((k) => ({ k, v: (total * mix[k]) / sum }));
  const out = {};
  let left = total;
  for (const e of raw) { out[e.k] = Math.floor(e.v); left -= out[e.k]; }
  raw.sort((a, b) => (b.v - Math.floor(b.v)) - (a.v - Math.floor(a.v)) || a.k.localeCompare(b.k));
  for (let i = 0; i < left; i++) out[raw[i % raw.length].k]++;
  return out;
}

/* The folder a conversation starts in: one of the window's folders (`folders`), at times a folder below it or a
   Claude Code worktree of it, else one of `others`. */
function folderOf(r, folders, others, inFolders) {
  if (folders.length && (r.chance(inFolders) || !others.length)) {
    const f = folders.length > 1 && r.chance(0.25) ? folders[1 + r.int(0, folders.length - 2)] : folders[0];
    const below = r.next();
    if (below < 0.08) return path.join(f, r.pick(['src', 'docs', 'test']));
    if (below < 0.12) return path.join(f, '.claude', 'worktrees', `${r.word()}-${r.word()}`);
    return f;
  }
  return r.pick(others);
}

/* How a conversation's turns are laid out in time: [{ at, endAt }], from `start`, with the turn count `turns`. */
function timesOf(r, start, turns, longTurns = false) {
  const out = [];
  let t = start;
  for (let i = 0; i < turns; i++) {
    const len = Math.round(r.exp(longTurns ? 240e3 : 60e3, 1800e3)) + 2000;
    out.push({ at: t, endAt: t + len });
    t += len + Math.round(r.exp(i % 7 === 6 ? 3600e3 : 180e3, 6 * 3600e3)) + 5000;
  }
  return out;
}

/* `times` moved back, whole, so that the last turn ends by `limit`: nothing in a corpus is newer than the time it is
   made as of. Where that would take the first turn before `floor` (a child's, which starts within its parent's turn),
   the turns are pressed into [floor, limit] instead. */
function fitBefore(times, limit, floor = -Infinity) {
  if (!times.length) return times;
  const end = times[times.length - 1].endAt;
  if (end <= limit) return times;
  const shift = end - limit;
  if (times[0].at - shift >= floor) return times.map((t) => ({ at: t.at - shift, endAt: t.endAt - shift }));
  const from = times[0].at, k = (limit - floor) / Math.max(1, end - from);
  return times.map((t) => ({ at: floor + (t.at - from) * k, endAt: floor + (t.endAt - from) * k }));
}

/* How many turns a shape has, drawn with `r`. */
function turnCount(r, shape) {
  switch (shape) {
    case 'compacted': return r.int(40, 140);
    case 'long': return r.int(150, 260);
    case 'prose-tool-tail': case 'print-run': case 'exec': return 1;
    case 'commands-only': return r.int(1, 3);
    case 'empty': return 0;
    case 'stop-hook-tail': case 'subagent': case 'bg-job': return r.int(1, 4);
    case 'mid-turn': return r.int(2, 5);
    default: return r.int(1, 6);
  }
}

/* The headers of `count` conversations of `agent` (see the top of this file). `opts`: { seed, now, mix, folders,
   others, inFolders, days, size }, `size` a factor on the length of every tool call's output (1 by default). */
function planAgent(agent, count, opts) {
  const { seed, now, folders, others, inFolders = 0.75, days = 30, size = 1 } = opts;
  const mix = opts.mix || SHAPES[agent];
  const counts = apportion(count, mix);
  /* The shapes in a drawn order, so that each kind of conversation is spread through time. */
  const order = [];
  for (const k of Object.keys(counts)) for (let i = 0; i < counts[k]; i++) order.push(k);
  const shuffle = rng(seed, agent, 'order');
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(shuffle.next() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const out = [];
  const pad = (n) => String(n).padStart(5, '0');
  for (let n = 0; n < order.length; n++) {
    const shape = order[n];
    const r = rng(seed, agent, n, 'head');
    const key = `${agent}-${pad(n)}`;
    const age = r.exp(days * DAY / 4, days * DAY);
    const turns = turnCount(r, shape);
    const start = Math.round(now - age - (shape === 'compacted' ? r.exp(3 * DAY, 10 * DAY) : 0));
    const times = fitBefore(timesOf(r, start, turns, shape === 'compacted'), now - 60e3);
    const first = rng(seed, agent, n, 'first');
    const prompt = promptOf(first, true);
    const hasAi = agent === 'claude' && !['print-run', 'commands-only', 'empty'].includes(shape) && r.chance(0.7);
    /* A conversation never sent a message has no title, but for Codex, which writes one down only once it is named. */
    const renamed = shape === 'empty' ? agent === 'codex' : !['print-run', 'commands-only'].includes(shape) && r.chance(0.12);
    const named = renamed ? first.title() : hasAi ? first.title() : '';
    const conv = {
      agent, key, n, shape, kind: shape === 'print-run' || shape === 'exec' ? 'background' : 'user', parent: null, children: [],
      folder: folderOf(r, folders, others, inFolders),
      createdAt: times.length ? times[0].at : start, updatedAt: times.length ? times[times.length - 1].endAt : start,
      prompt, title: named || (shape === 'commands-only' || shape === 'empty' ? '' : prompt.split('\n')[0]),
      titleFrom: renamed ? 'custom' : hasAi ? 'ai' : shape === 'commands-only' || shape === 'empty' ? '' : 'prompt',
      archivedAt: 0, times, size,
    };
    if (shape === 'archived') conv.archivedAt = Math.min(now - 30e3, conv.updatedAt + Math.round(r.exp(DAY, 5 * DAY)));
    out.push(conv);
    if ((shape === 'subagent' || shape === 'bg-job') && times.length) {
      const at = r.int(0, times.length - 1);
      const kind = shape === 'subagent' ? 'subagent' : 'background';
      const span = times[at];
      const cstart = span.at + Math.round((span.endAt - span.at) * 0.2);
      const cr = rng(seed, agent, n, 'child');
      const ctimes = fitBefore(timesOf(cr, cstart, kind === 'background' ? cr.int(1, 2) : 1), now - 30e3, span.at);
      if (kind === 'subagent') ctimes[0].endAt = Math.min(ctimes[0].endAt, span.endAt - 1000);
      const child = {
        agent, key: `${key}-${kind === 'subagent' ? 'sub' : 'bg'}`, n, shape: kind === 'subagent' ? 'subagent-child' : 'bg-session', kind, parent: key, spawn: at,
        children: [], folder: conv.folder, createdAt: ctimes[0].at, updatedAt: ctimes[ctimes.length - 1].endAt,
        prompt: promptOf(cr, true), title: '', titleFrom: 'prompt', archivedAt: 0, times: ctimes, size, nickname: cr.pick(['Bolt', 'Ivy', 'Moss', 'Rook', 'Juniper', 'Wren']),
      };
      child.description = cr.title().split(' ').slice(0, 4).join(' ');
      /* What the agent's list calls a subagent: Codex its nickname, OpenCode the task's description; a Claude Code
         subagent is no row of the list, and a background session is named by its prompt. */
      child.title = kind === 'subagent' && agent === 'codex' ? child.nickname : kind === 'subagent' && agent === 'opencode' ? child.description : child.prompt.split('\n')[0];
      conv.children.push({ key: child.key, kind, turn: at, description: child.description, prompt: child.prompt });
      out.push(child);
    }
  }
  return out;
}

/* A first message: a sentence or two, at times with a short code block. */
function promptOf(r, first = false) {
  const s = r.chance(0.3) ? `${r.sentence(5, 12)} ${r.sentence(4, 10)}` : r.sentence(4, 14);
  /* A later message may carry code; a first one is one line, so that the title a list makes of it is the message. */
  return !first && r.chance(0.12) ? `${s}\n\n\`\`\`\n${r.code()}\`\`\`` : s;
}

const TOOLS = ['bash', 'read', 'edit', 'grep'];
/* A tool call drawn with `r`, its output of about `bytes` bytes. */
function toolOf(r, seed, bytes) {
  const tool = r.pick(TOOLS);
  const file = r.file();
  const input = tool === 'bash' ? { command: r.pick(['npm test', `node ${file}`, `ls -la ${path.dirname(file)}`, `git diff --stat`, `grep -rn ${r.word()} src`, `make ${r.word()}`]), description: r.words(3, 6) }
    : tool === 'read' ? { file_path: file } : tool === 'grep' ? { pattern: r.ident(), path: path.dirname(file) }
      : { file_path: file, old_string: r.code().split('\n')[0], new_string: r.code().split('\n')[0] };
  const output = tool === 'edit' ? `The file ${file} has been updated.` : bigOutput(r, seed, bytes);
  return { tool, input, output };
}

/* The turns of conversation `conv` (see the top of this file), made from the seed. */
function turnsOf(conv, seed) {
  const r = rng(seed, conv.agent, conv.n, conv.kind === 'user' || conv.kind === 'background' && !conv.parent ? 'turns' : `turns-${conv.kind}`);
  const first = rng(seed, conv.agent, conv.n, conv.parent ? 'child' : 'first');
  const out = [];
  const big = conv.shape === 'compacted';
  const scale = (n) => Math.max(1, Math.round(n * (conv.size || 1)));
  let sinceCompact = 0;
  conv.times.forEach((span, i) => {
    const t = { at: span.at, endAt: span.endAt, user: i === 0 ? (conv.parent ? conv.prompt : promptOf(first, true)) : promptOf(r), origin: 'typed', compaction: null, steps: [] };
    if (conv.shape === 'commands-only') {
      t.origin = 'command';
      t.user = r.pick(['/model', '/status', '/cost', '/config', '/doctor']);
      out.push(t);
      return;
    }
    sinceCompact++;
    if (big && i > 0 && sinceCompact > r.int(28, 50)) {
      t.compaction = { summary: `This session is being continued from a previous conversation. ${r.paragraph(4, 9)}`, trigger: r.chance(0.8) ? 'auto' : 'manual',
        preTokens: r.int(140000, 190000), at: span.at - 4000 };
      sinceCompact = 0;
    }
    const steps = [];
    const n = span.endAt - span.at;
    let k = 0;
    const at = () => span.at + Math.round((n * ++k) / 12);
    if (conv.shape === 'prose-tool-tail') {
      steps.push({ type: 'text', text: [r.paragraph(3, 6), r.paragraph(3, 6), r.paragraph(2, 5), `\`\`\`\n${r.code()}\`\`\``, r.paragraph(2, 4)].join('\n\n'), at: at() });
      steps.push({ type: 'tool', ...toolOf(r, seed, scale(r.int(300, 4000))), at: at(), endAt: at() });
      steps.push({ type: 'text', text: r.words(2, 6).replace(/^./, (c) => c.toUpperCase()) + '.', at: at() });
    } else {
      if (r.chance(0.4)) steps.push({ type: 'thinking', text: r.paragraph(1, 3), at: at() });
      const calls = conv.shape === 'print-run' || conv.shape === 'exec' ? r.int(0, 2) : r.int(big ? 1 : 0, big ? 5 : 3);
      for (let c = 0; c < calls; c++) {
        if (r.chance(0.5)) steps.push({ type: 'text', text: r.sentence(), at: at() });
        steps.push({ type: 'tool', ...toolOf(r, seed, scale(big ? r.int(1000, 20000) : r.int(120, 9000))), at: at(), endAt: at() });
        if (conv.shape === 'mid-turn' && i === conv.times.length - 1 && c === 0) steps.push({ type: 'interject', text: r.sentence(4, 10), at: at() });
      }
      if (conv.shape === 'mid-turn' && i === conv.times.length - 1 && calls === 0) {
        steps.push({ type: 'tool', ...toolOf(r, seed, scale(800)), at: at(), endAt: at() });
        steps.push({ type: 'interject', text: r.sentence(4, 10), at: at() });
      }
      for (const ch of conv.children.filter((c) => c.turn === i)) {
        if (ch.kind === 'subagent') steps.push({ type: 'agent', childKey: ch.key, description: ch.description, prompt: ch.prompt, report: r.paragraph(1, 3), at: at(), endAt: span.endAt - 500 });
        else steps.push({ type: 'background', childKey: ch.key, command: `claude --bg ${JSON.stringify(ch.prompt)}`, prompt: ch.prompt, at: at() });
      }
      steps.push({ type: 'text', text: conv.shape === 'print-run' ? r.words(1, 4) : r.paragraph(1, big ? 4 : 3), at: at() });
      if (conv.shape === 'stop-hook-tail' && i === conv.times.length - 1) {
        steps.push({ type: 'hook', text: r.pick(['The work plan has a row still in progress; finish it or close it before ending the turn.', 'Tests were not run after the last edit; run them before you stop.',
          'Reply in the user\'s language before ending the turn.']), at: at() });
        steps.push({ type: 'text', text: r.words(2, 6).replace(/^./, (c) => c.toUpperCase()) + '.', at: at() });
      }
    }
    for (const s of steps) if (s.at > span.endAt) s.at = span.endAt;
    t.steps = steps;
    out.push(t);
  });
  return out;
}

module.exports = { SHAPES, DAY, apportion, planAgent, turnsOf };
