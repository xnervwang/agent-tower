// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-p9-notes]`, for the window test of a
   command's answer drawn as a note and of a recorded command's name (lib/claude-p9-notes.js). The turn is a command the
   program ran by itself and nothing else: live, its answer comes as a reply of the program's own making with the
   command and the form the program gives the answer in (local_command_run, form "note"), and the turn ends; the
   transcript gets what Claude Code 2.1.347 writes for such a command: the caveat, the command message (a name no list
   of commands has) and what the command printed with its commandRun, so that a copy of the conversation has them.
   With the words "answer" it plays a command whose answer comes in no form of a note instead (P9_NOTES.answer), with
   "more" one whose answer is a note in the form note_and_more (P9_NOTES.more). */
const P9_NOTES = Object.freeze({
  command: 'p9-zz',
  args: 'P9 words',
  printed: 'P9 note words',
  /* For `[turn:claude-p9-notes] answer`: a command whose answer comes in no form of a note, two lines lined up. */
  answer: Object.freeze({ command: 'p9-usage', printed: 'P9 cost:      $0.01\nP9 duration:  3s' }),
  /* For `[turn:claude-p9-notes] more`: a note in the form note_and_more, its more after the first " · ". */
  more: Object.freeze({ command: 'p9-more', head: 'P9 done', more: 'P9 more words', printed: 'P9 done \u00b7 P9 more words' }),
});

async function play(ctx, words) {
  const which = String(words || '').trim();
  if (which === 'answer' || which === 'more') {
    const { command, printed } = P9_NOTES[which];
    const run = which === 'more' ? { command, args: '', form: 'note_and_more' } : { command, args: '' };
    ctx.out({ type: 'assistant', message: { model: '<synthetic>', id: ctx.id('syn'), type: 'message', role: 'assistant', content: [{ type: 'text', text: printed }], stop_reason: 'end_turn' },
      parent_tool_use_id: null, local_command_source: `<local-command-stdout>${printed}</local-command-stdout>`, local_command_run: run, ...ctx.base() });
    ctx.end(printed);
    ctx.keep({ type: 'system', subtype: 'local_command', content: `<local-command-stdout>${printed}</local-command-stdout>`, level: 'info', isMeta: false, commandRun: run });
    return;
  }
  const { command, args, printed } = P9_NOTES;
  const run = { command, args, form: 'note' };
  ctx.out({ type: 'assistant', message: { model: '<synthetic>', id: ctx.id('syn'), type: 'message', role: 'assistant', content: [{ type: 'text', text: printed }], stop_reason: 'end_turn' },
    parent_tool_use_id: null, local_command_source: `<local-command-stdout>${printed}</local-command-stdout>`, local_command_run: run, ...ctx.base() });
  ctx.end(printed);
  ctx.keep({ type: 'user', isMeta: true, message: { role: 'user', content: '<local-command-caveat>The command below was run directly in Claude Code, not sent to you as a request.</local-command-caveat>' } });
  ctx.keep({ type: 'user', message: { role: 'user', content: `<command-name>/${command}</command-name>\n            <command-message>${command}</command-message>\n            <command-args>${args}</command-args>` } });
  ctx.keep({ type: 'system', subtype: 'local_command', content: `<local-command-stdout>${printed}</local-command-stdout>`, level: 'info', isMeta: false, commandRun: run });
}

module.exports = { play, P9_NOTES };
