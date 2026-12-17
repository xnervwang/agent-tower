// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code conversation gives the page for a command the program ran by itself, so that the page draws it as
 * the Claude Code panel does. The line's detail carries the form the program gave the command's answer in (`form`:
 * its commandRun in a transcript, local_command_run live), from which the page draws a note
 * (src/engines/claude/mapper.js localCommandOf, history.js). It also carries how the command came out and whether a
 * plugin started it, so that the page draws the answer of a command with no form as a reply of its own. A message the
 * transcript records as a slash command it ran is marked `command`, so that the page draws its name in the command font
 * before it knows the program's commands (history.js typedMessage). The view model holds them as `noteForm` on the
 * line and `command` on the message, with the /clear a new session shows after one (chat/src/ui/view-model.js
 * ui.cleared). The transcript is shaped as Claude Code 2.1.347 writes a /rename; the ids are made up.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const SID = 'b4b4b4b4-1111-4222-8333-555555555555';
  const u = (n) => `0000000${n}-dddd-4eee-8fff-${String(n).padStart(12, '0')}`;
  const at = (s) => `2026-12-05T09:00:${String(s).padStart(2, '0')}.000Z`;
  const base = (n, parent, s) => ({ uuid: u(n), parentUuid: parent ? u(parent) : null, timestamp: at(s), cwd: '/w', sessionId: SID, isSidechain: false });
  const typed = (n, parent, content, s, extra = {}) => ({ type: 'user', ...base(n, parent, s), message: { role: 'user', content }, ...extra });
  const said = (n, parent, text, s) => ({ type: 'assistant', ...base(n, parent, s),
    message: { model: 'claude-x', id: `msg-${n}`, role: 'assistant', content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 900, output_tokens: 5 } } });
  const printedBy = (n, parent, content, s, commandRun) => ({ type: 'system', subtype: 'local_command', ...base(n, parent, s), content, level: 'info', isMeta: false,
    ...(commandRun ? { commandRun } : {}) });
  const RENAME = '<command-name>/rename</command-name>\n            <command-message>rename</command-message>\n            <command-args>Noted name</command-args>';
  const write = (name, recs) => {
    const dir = path.join(tmp(`command-notes-${name}`), 'projects', 'p');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${SID}.jsonl`);
    fs.writeFileSync(file, `${recs.map((r) => JSON.stringify(r)).join('\n')}\n`);
    return file;
  };
  const events = async (file) => { const h = await H.historyOf(file, {}); return Array.isArray(h) ? h : h.events; };
  const lineOf = (evs) => evs.find((e) => e.type === 'other' && e.kind === 'localCommand') || null;
  const head = [typed(1, 0, 'Say one word', 1), said(2, 1, 'Word', 3),
    typed(3, 2, '<local-command-caveat>The command below was run directly in Claude Code.</local-command-caveat>', 9, { isMeta: true }), typed(4, 3, RENAME, 9)];

  /* ---------- a transcript's /rename ---------- */
  const noted = await events(write('note', [...head, printedBy(5, 4, '<local-command-stdout>Session renamed to: Noted name</local-command-stdout>', 9,
    { command: 'rename', args: 'Noted name', form: 'note' })]));
  const line = lineOf(noted);
  eq(line && [line.title, line.status, line.detail], ['Session renamed to: Noted name', 'done', { command: 'rename', args: 'Noted name', form: 'note' }],
    'what /rename printed is a line whose detail carries the form of the program\'s answer, "note"');
  const msgs = noted.filter((e) => e.type === 'userMessage').map((e) => [e.text, e.command === true]);
  eq(msgs, [['Say one word', false], ['/rename Noted name', true]],
    'a /rename the transcript records as a command the program ran is a message marked command; the words typed before it are not');

  const columns = lineOf(await events(write('columns', [...head, printedBy(5, 4, '<local-command-stdout>Total cost: $0.10\nTotal duration: 2s</local-command-stdout>', 9,
    { command: 'cost', args: '', form: 'columns' })])));
  eq(columns && columns.detail, { command: 'cost', args: '', form: 'columns' }, 'a command answered in columns has that form');

  const odd = lineOf(await events(write('odd', [...head, printedBy(5, 4, '<local-command-stdout>Session renamed to: Noted name</local-command-stdout>', 9,
    { command: 'rename', args: 'Noted name', form: 'banner' })])));
  eq(odd && odd.detail, { command: 'rename', args: 'Noted name' }, 'a form the page cannot draw is left out');

  const older = lineOf(await events(write('older', [...head, printedBy(5, 4, '<local-command-stdout>Session renamed to: Noted name</local-command-stdout>', 9,
    { command: 'rename', args: 'Noted name' })])));
  eq(older && older.detail, { command: 'rename', args: 'Noted name' }, 'a program that names no form gives the line no form');

  /* ---------- a command's answer with no note form ---------- */
  const usage = lineOf(await events(write('usage', [...head, printedBy(5, 4, '<local-command-stdout>Estimated cost:        $0.0467\nTotal duration (API):  3s</local-command-stdout>', 9,
    { command: 'usage', args: '' })])));
  eq(usage && [usage.title, usage.detail], ['Estimated cost:        $0.0467', { command: 'usage', args: '' }], 'the line for a command\'s answer with no form names the command but no form');
  const headless = { ...printedBy(5, 4, '<local-command-stdout>/release-notes isn\'t available in this environment.</local-command-stdout>', 9), commandOutcome: { kind: 'unavailable_headless' } };
  const unavailable = lineOf(await events(write('headless', [...head, headless])));
  eq(unavailable && unavailable.detail, { command: '', args: '', outcome: 'unavailable_headless' }, 'one the program says could not run here names how it came out, with no command');
  const plugged = lineOf(await events(write('plugin', [...head, printedBy(5, 4, '<local-command-stdout>Done by a plugin</local-command-stdout>', 9,
    { command: 'tool', args: '', plugin: 'some-plugin' })])));
  eq(plugged && plugged.detail, { command: 'tool', args: '', plugin: true }, 'one a plugin started says so');
  const bare = lineOf(await events(write('bare', [...head, printedBy(5, 4, '<local-command-stdout>Something the program said</local-command-stdout>', 9)])));
  eq(bare && bare.detail, undefined, 'a line that names no command and no outcome has no detail');

  /* ---------- live ---------- */
  const T0 = Date.parse('2026-12-05T10:00:00.000Z');
  let seq = 0;
  const m = M.createMapper({ now: () => T0, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '' });
  m.startTurn('t1');
  const printed = 'Session renamed to: Live name';
  const live = [{ type: 'system', subtype: 'init', session_id: SID, model: 'claude-x', tools: [], cwd: '/w' },
    { type: 'assistant', message: { model: '<synthetic>', id: 'syn-1', role: 'assistant', content: [{ type: 'text', text: printed }] }, parent_tool_use_id: null,
      local_command_source: `<local-command-stdout>${printed}</local-command-stdout>`, local_command_run: { command: 'rename', args: 'Live name', form: 'note' }, session_id: SID, uuid: 'out-1' }]
    .flatMap((x) => m.feed(x));
  const liveLine = lineOf(live);
  const m2 = M.createMapper({ now: () => T0, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '' });
  m2.startTurn('t2');
  const said2 = '/add-dir isn\'t available in this environment.';
  const live2 = lineOf([{ type: 'system', subtype: 'init', session_id: SID, model: 'claude-x', tools: [], cwd: '/w' },
    { type: 'assistant', message: { model: '<synthetic>', id: 'syn-2', role: 'assistant', content: [{ type: 'text', text: said2 }] }, parent_tool_use_id: null,
      local_command_source: `<local-command-stdout>${said2}</local-command-stdout>`, local_command_outcome: { kind: 'unavailable_headless' }, session_id: SID, uuid: 'out-2' }]
    .flatMap((x) => m2.feed(x)));
  eq(live2 && live2.detail, { command: '', args: '', outcome: 'unavailable_headless' }, 'live, one the program says could not run here names how it came out');
  eq(liveLine && [liveLine.title, liveLine.detail], [printed, { command: 'rename', args: 'Live name', form: 'note' }],
    'live, what /rename printed is a line whose detail carries the form the program sends with it');

  /* ---------- the view ---------- */
  const view = (evs) => evs.reduce((s, ev) => VM.reduce(s, ev, T0), VM.initialState());
  const other = (detail, status = 'done') => ({ type: 'other', kind: 'localCommand', id: `local:${status}`, title: printed, text: printed, status, detail, at: T0 });
  const lineItem = (s) => s.items.find((it) => it.kind === 'other') || null;
  eq(lineItem(view([{ type: 'turnStart', turnId: 'v1', at: T0 }, other({ command: 'rename', args: 'x', form: 'note' })])).noteForm, 'note',
    'the line of a command answered as a note takes the note form');
  eq(lineItem(view([other({ command: 'cost', args: '', form: 'columns' })])).noteForm, 'columns', 'and one answered in columns takes that form');
  eq(lineItem(view([other({ command: 'rename', args: 'x' })])).noteForm, undefined, 'a line without a form gets no note form');
  eq(lineItem(view([other({ command: 'rename', args: 'x', form: 'note' }, 'failed')])).noteForm, undefined, 'nor does what a command wrote as an error');
  const answerOf = (detail, status) => { const it = lineItem(view([other(detail, status)])); return [it.noteForm, it.commandAnswer]; };
  eq(answerOf({ command: 'usage', args: '' }), [undefined, true], 'a line of a command in no form is a command\'s answer');
  eq(answerOf({ command: '', args: '', outcome: 'unavailable_headless' }), [undefined, true], 'and so is one the program says could not run here');
  eq(answerOf({ command: 'rename', args: 'x', form: 'note' }), ['note', undefined], 'a note is not');
  eq(answerOf({ command: 'usage', args: '', outcome: 'failed' }), [undefined, undefined], 'nor one that failed');
  eq(answerOf({ command: 'tool', args: '', plugin: true }), [undefined, undefined], 'nor one a plugin started');
  eq(answerOf({ command: 'usage', args: '' }, 'failed'), [undefined, undefined], 'nor what a command wrote as an error');
  eq(lineItem(view([{ type: 'other', kind: 'localCommand', id: 'local:bare', title: 'Bypass on', text: 'Bypass on', status: 'done', at: T0 }])).commandAnswer, undefined,
    'nor a line from the program that names no command');
  const typedItems = view([{ type: 'userMessage', text: '/p9-zz some words', at: T0, messageId: u(7), command: true }, { type: 'userMessage', text: 'plain words', at: T0, messageId: u(8), command: true }])
    .items.filter((it) => it.kind === 'user').map((it) => [it.text, it.command === true]);
  eq(typedItems, [['/p9-zz some words', true], ['plain words', false]], 'a message the program recorded as a command it ran is marked command, one that starts with no slash is not');

  const note = 'The text after /clear wasn’t sent.';
  const cleared = view([{ type: 'ui.cleared', words: '  hello there ', note, at: T0 }]).items.map((it) => (it.kind === 'user'
    ? ['user', it.text, it.turn, it.command === true, it.cleared === true, it.messageId === undefined]
    : [it.kind, it.otherKind, it.title, it.turn, it.noteForm, it.cleared === true, it.state]));
  eq(cleared, [['user', '/clear hello there', null, true, true, true], ['other', 'localCommand', note, null, 'note', true, 'done']],
    'the new session a /clear opened shows the /clear as a message outside any turn, sent nowhere, with its note under it in the note form');
  eq(view([{ type: 'ui.cleared', words: 'hello', note: '  ', at: T0 }]).items.length, 0, 'with no note it shows nothing');
  const s = view([{ type: 'ui.cleared', words: 'hello', note, at: T0 }]);
  eq([s.turn, s.loose, (s.sending || []).length], [null, null, 0], 'and it begins no turn and waits for none');
};
