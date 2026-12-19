// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The turns of the stand-in claude program (../claude-stand-in.js) for the reply width probe of lib/cc-probe.js, the
   same on Claude Code's own panel and on Agent Tower's Claude Code page. Each paragraph starts with one of MARKS and goes
   on in one-letter words, so that each of its lines ends within a letter of the room the page gives it.
   - `[turn:cc-reply-width]`: the model answers once with PLAIN, words alone (three paragraphs and a list), and the
     turn ends.
   - `[turn:cc-reply-width] call`: the model's answer is LEAD and a Bash call in one message; after the call's result
     it answers with AFTER, and the turn ends.
   - `[turn:cc-reply-width] think`: the model's answer is a thought and THOUGHT in one message, and the turn ends. The
     message is streamed here, a thinking block as the program streams one.
   - `[turn:cc-reply-width] agent`: the model starts a subagent (AGENT), which answers with SUB; after the call's result
     the model answers with DONE, and the turn ends.
   The marks have no hyphen or other mark a long word may break at (media/claude-word-breaks.js), so that each stays
   whole in one text node on both pages. */
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');
const words = (n, from = 0) => Array.from({ length: n }, (_, i) => LETTERS[(i + from) % LETTERS.length]).join(' ');
const MARKS = Object.freeze({ one: 'RWONE', two: 'RWTWO', list: 'RWLIST', three: 'RWTHREE', lead: 'RWLEAD', after: 'RWAFTER', thought: 'RWTHINK', sub: 'RWSUB', done: 'RWDONE' });
const PLAIN = [`${MARKS.one} ${words(240)}`, '', `${MARKS.two} ${words(240, 7)}`, '', `- ${MARKS.list} ${words(160, 3)}`, '', `${MARKS.three} ${words(240, 11)}`].join('\n');
const LEAD = `${MARKS.lead} ${words(240, 5)}`;
const AFTER = `${MARKS.after} ${words(240, 9)}`;
const THOUGHT = `${MARKS.thought} ${words(240, 13)}`;
const SUB = `${MARKS.sub} ${words(240, 17)}`;
const DONE = `${MARKS.done} ${words(240, 19)}`;
/* The subagent's call, whose row the probe opens by its description. */
const AGENT = Object.freeze({ description: 'Write the letters out', prompt: 'Write the letters out, one to a word.', type: 'general-purpose' });
const THINKING = 'The reply is letters, one to a word.';
const COMMAND = 'echo done';

/* One message of the model with a thinking block and then a text block, streamed and sent whole, each block a record of
   the transcript, as ctx.answer() does for text and calls. */
function thinkAndSay(ctx, thinking, text) {
  const msgId = ctx.id('msg');
  const blocks = [{ type: 'thinking', thinking, signature: 'stand-in' }, { type: 'text', text }];
  const message = (content, extra = {}) => ({ model: ctx.model, id: msgId, type: 'message', role: 'assistant', content, ...extra });
  const stream = (event) => ctx.out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: msgId, ...ctx.base() });
  stream({ type: 'message_start', message: message([], { usage: ctx.usage }) });
  stream({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } });
  stream({ type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking } });
  stream({ type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'stand-in' } });
  ctx.out({ type: 'assistant', message: message([blocks[0]]), parent_tool_use_id: null, ...ctx.base() });
  stream({ type: 'content_block_stop', index: 0 });
  stream({ type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } });
  stream({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text } });
  ctx.out({ type: 'assistant', message: message([blocks[1]]), parent_tool_use_id: null, ...ctx.base() });
  stream({ type: 'content_block_stop', index: 1 });
  stream({ type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: ctx.usage });
  stream({ type: 'message_stop' });
  blocks.forEach((b, i) => ctx.keep({ type: 'assistant', message: message([b], { stop_reason: i === blocks.length - 1 ? 'end_turn' : null, stop_sequence: null, usage: ctx.usage }) }));
}

async function play(ctx, said) {
  const how = String(said || '').trim();
  if (how === 'call') {
    const bash = ctx.id('toolu');
    ctx.answer([{ type: 'text', text: LEAD }, { type: 'tool_use', id: bash, name: 'Bash', input: { command: COMMAND, description: 'Say done' } }], 'tool_use');
    ctx.result(bash, 'done', { stdout: 'done', stderr: '', interrupted: false, isImage: false });
    ctx.answer([{ type: 'text', text: AFTER }], 'end_turn');
    ctx.end(AFTER, { num_turns: 2 });
    return;
  }
  if (how === 'agent') {
    const agent = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id: agent, name: 'Agent', input: { description: AGENT.description, prompt: AGENT.prompt, subagent_type: AGENT.type } }], 'tool_use');
    ctx.answer([{ type: 'text', text: SUB }], 'end_turn', agent);
    const said = [{ type: 'text', text: 'Wrote the letters out.' }];
    ctx.result(agent, said, { status: 'completed', prompt: AGENT.prompt, content: said });
    ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
    ctx.end(DONE, { num_turns: 2 });
    return;
  }
  if (how === 'think') {
    thinkAndSay(ctx, THINKING, THOUGHT);
    ctx.end(THOUGHT);
    return;
  }
  ctx.answer([{ type: 'text', text: PLAIN }], 'end_turn');
  ctx.end(PLAIN);
}

module.exports = { play, MARKS, AGENT, PLAIN, LEAD, AFTER, THOUGHT, SUB, DONE };
