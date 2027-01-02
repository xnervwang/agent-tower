// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a Claude Code page puts the rows of its log, matching the Claude Code panel's new look
 * (chat/media/claude-log-gaps.css); the line /copy leaves in the log (chat/src/host/transcript.js copiedLine); and what
 * executeCode says when it cannot reach the Jupyter extension (chat/src/host/claude-ide.js).
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ ok, bad, eq, root, tmp }) => {
  const { STYLES } = require(path.join(root, 'chat', 'src', 'ui', 'page-files'));
  const order = STYLES.map((e) => e[1]);
  const at = (f) => order.indexOf(f);
  const gaps = at('claude-log-gaps.css');
  if (gaps < 0) bad('the page loads claude-log-gaps.css');
  else {
    eq(['chat.css', 'retry-note.css'].filter((f) => !(at(f) >= 0 && at(f) < gaps)), [],
      'claude-log-gaps.css loads after the sheets whose rules for these rows it overrides');
  }

  const css = fs.readFileSync(path.join(root, 'chat', 'media', 'claude-log-gaps.css'), 'utf8')
    + fs.readFileSync(path.join(root, 'chat', 'media', 'switch-line.css'), 'utf8');
  /* The declarations of the rules outside @media whose selector list has `sel` among its selectors, as
     { property: value }; where two rules set a property, the later one wins. */
  const rule = (sel) => {
    const re = /([^{}]+)\{([^{}]*)\}/g;
    const flat = css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, '');
    let out = null;
    for (let m; (m = re.exec(flat));) {
      if (!m[1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((x) => x.trim()).includes(sel)) continue;
      out = out || {};
      for (const d of m[2].split(';')) {
        const i = d.indexOf(':');
        if (i > 0) out[d.slice(0, i).trim()] = d.slice(i + 1).trim();
      }
    }
    return out;
  };
  const has = (sel, want, what) => {
    const got = rule(sel) || {};
    const off = Object.keys(want).filter((k) => got[k] !== want[k]);
    eq(off.map((k) => `${k}: ${got[k]}`), [], what);
  };
  has('body[data-look="panel"] .switch-line', { 'margin-top': '2px' },
    'the switched-model line sits 2px lower under the row above, as in the panel\'s message box');
  has('body[data-look="panel"] .switch-line:has(+ .switch-line)', { 'margin-bottom': '2px' },
    'and two such lines in a row stay 4px apart');
  has('body[data-look="panel"] .switch-label.openable', { 'padding-block': '4px', 'margin-block': '-4px' },
    'its shortened label is a 26px-high button that does not make the line taller');
  has('body[data-look="panel"] .switch-label.openable:hover', { color: 'var(--at-fg)' },
    'and they turn the chat\'s ink under the pointer');
  /* Only before a reply that is not a remark on the call, and specific enough to override the room claude-box-foot.css
     leaves under a call's box. */
  has('body[data-look="panel"] .tool.open:not(.has-prompt):has(.started-line)[data-next="reply"]:not(:has(+ .msg.reply.remark))', { 'padding-bottom': '5px' },
    'a command in the background keeps 5px under its box before a reply');
  has('body[data-look="panel"] #log > .msg.user + #status[data-retry-note]', { 'margin-top': '12.75px' },
    'the retry line stands further under your message');
  has('body[data-look="panel"] #log > #status[data-compacting]', { 'margin-top': '11px' },
    'so does the Compacting line');
  has('body[data-look="panel"] #log > .msg.user + .notice.turn-error.tl', { 'margin-top': '9.5px' },
    'so does a failed reply');
  has('body[data-look="panel"] #log > .msg.user + .compaction', { 'margin-top': '6.5px' },
    'so does a finished compaction\'s line');
  has('body[data-look="panel"] .turn-error .error-way', { padding: '0 8px', height: '24px', 'font-size': 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)' },
    'Try again is 24px high, its text at 12/13 of the chat\'s font size with no padding above or below');
  has('body[data-look="panel"] .turn-error.tl .error-ways', { 'margin-left': '-5px', gap: '4px' }, 'its row starts 15px in from the log\'s edge, its buttons 4px apart');
  has('body[data-look="panel"] .turn-error.tl .error-ways > .error-copy', { width: '24px', height: '24px' }, 'Copy in that row is 24px square');
  has('body.vscode-high-contrast[data-look="panel"] #worktreeBar', { color: 'color-mix(in oklab, var(--at-ink-quiet) 65%, var(--at-ink-strong))' },
    'in a high contrast theme the worktree bar\'s text takes more of the strong ink in its mix');
  has('body.vscode-light[data-look="panel"] .turn-error .error-way', { background: 'var(--vscode-button-secondaryBackground, transparent)' },
    'and on the secondary button\'s ground in a light theme');
  has('body[data-look="panel"] .notice.prompt-blocked', { 'padding-top': '5px', 'padding-bottom': '5px' }, 'a hook\'s block has its title 7px under its top and 5px under its last line');
  has('body[data-look="panel"] #log > .msg.user + .notice.prompt-blocked', { 'margin-top': '6.5px' }, 'the block stands 14.5px under your message');
  has('body[data-look="panel"] .notice.level-warning .blocked-head .codicon', { 'align-self': 'flex-start', width: '15px', 'font-size': '15px', 'margin-left': '-1px',
    'margin-top': 'calc((var(--vscode-chat-font-size, 13px) * 1.5 - 15px) / 2)' },
  'its warning sign is 15px, 1px out to the left, on the title\'s line, so the title starts 20px in');
  has('body[data-look="panel"] .notice.prompt-blocked .blocked-source', { 'margin-left': '20px' }, 'the hook\'s name under the title starts 20px in too');
  has('body[data-look="panel"] #worktreeBar', { margin: '8px 16px 4px', 'border-radius': '12px', 'min-height': '36px',
    background: 'var(--page-bg, var(--vscode-editor-background, transparent))', color: 'color-mix(in oklab, var(--at-ink-quiet) 75%, var(--at-ink-strong))' },
    'the worktree bar is a card 16px in from each side with 12px corners on the page\'s own ground');
  has('body[data-look="panel"] #worktreeBar .worktree-open', { height: '24px', 'font-weight': '500', 'border-radius': '6px', padding: '0 8px', 'margin-right': '5px',
    background: 'var(--at-fill-control, var(--at-fill-hover))', color: 'var(--at-ink-read, var(--at-ink-strong))' },
    'its Open button is 24px high with 6px corners on the controls\' faint fill');
  if (/bar\.append\(icon\(LOOK === 'codex' \? 'repo-forked' : 'git-branch'\), el\('span', 'worktree-words', 'In worktree'\)/.test(require(path.join(root, 'chat', 'test', 'ui', 'page-text.js')).script()))
    ok('the worktree bar carries the branch icon on a Claude Code or OpenCode page');
  else bad('the worktree bar carries the branch icon on a Claude Code or OpenCode page');
  /* The sign is the panel's GitBranch drawing (webview/index.js, its 16px shapes), stroked like the new look's other
     icons. It is in the quiet ink at the panel's icon size, 8px before the words (a 6px gap and a 2px margin). */
  const SIGN = 'body[data-look="panel"] #worktreeBar > .codicon-git-branch';
  has(SIGN, { width: 'var(--wt-sign)', height: 'var(--wt-sign)', 'margin-right': '2px', color: 'var(--at-ink-quiet)', 'background-color': 'currentColor',
    '--wt-sign': 'clamp(16px, round(down, var(--vscode-chat-font-size, 13px) + 3px, 2px), 20px)' },
  'the worktree bar\'s sign is in the quiet ink at the panel\'s icon size, 8px before its words');
  has(`${SIGN}::before`, { content: 'none' }, 'and the codicon glyph under it is not drawn');
  const sign = rule(SIGN) || {};
  const drawing = decodeURIComponent((/url\("data:image\/svg\+xml,([^"]+)"\)/.exec(sign.mask || '') || [])[1] || '');
  eq((sign['-webkit-mask'] || '') === (sign.mask || '') && !!sign.mask, true, 'the sign\'s mask is the same with and without the prefix');
  const shapes = [...drawing.matchAll(/<(circle|path) ([^>]*?)\/>/g)].map((m) => m[1] === 'path' ? (/d='([^']+)'/.exec(m[2]) || [])[1]
    : ['cx', 'cy', 'r'].map((k) => (new RegExp(`${k}='([^']+)'`).exec(m[2]) || [])[1]).join(' '));
  eq(shapes, ['4.25 4.25 1.625', '11.75 4.25 1.625', '4.25 11.75 1.625',
    'M4.25 5.875L4.25 8M4.25 8L4.25 10.125M4.25 8L9.625 8C10.207 8 10.498 8 10.732 7.92C11.174 7.77 11.52 7.424 11.67 6.982C11.75 6.748 11.75 6.457 11.75 5.875'],
  'the sign is the panel\'s GitBranch drawing, three rings and the joining line');
  eq(['viewBox=\'0 0 16 16\'', 'fill=\'none\'', 'stroke-width=\'1.25\'', 'stroke-linecap=\'round\'', 'stroke-linejoin=\'round\''].filter((a) => !drawing.includes(a)), [],
    'drawn on a 16-unit square in lines 1.25 wide with round ends and joins, nothing filled');
  if (/Claude Code branch icon[\s\S]*claude-log-gaps\.css[\s\S]*GitBranch[\s\S]*2\.1\.347/.test(fs.readFileSync(path.join(root, 'ThirdPartyNotices.txt'), 'utf8')))
    ok('ThirdPartyNotices.txt says where the worktree bar\'s sign comes from');
  else bad('ThirdPartyNotices.txt says where the worktree bar\'s sign comes from');
  const own = fs.readFileSync(path.join(root, 'chat', 'media', 'claude-log-gaps.css'), 'utf8');
  const selectors = [...own.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]+)\{/g)].map((m) => m[1].trim()).filter((x) => !x.startsWith('@'))
    .flatMap((x) => x.split(',').map((y) => y.trim()));
  eq(selectors.filter((x) => !x.includes('[data-look="panel"]')), [], 'every rule of claude-log-gaps.css leaves a Codex page out');

  /* The page marks the working line only while it says Compacting…. */
  const page = require(path.join(root, 'chat', 'test', 'ui', 'page-text.js')).script();
  eq((page.match(/statusEl\.removeAttribute\('data-compacting'\)/g) || []).length, 2, 'the waiting lines clear the Compacting mark');
  if (/toggleAttribute\('data-compacting', !!compacting\)/.test(page)) ok('the working line is marked while it compacts');
  else bad('the working line is marked while it compacts');

  /* On a Claude Code or OpenCode page, the words a call was declined with go in a box of their own under the call, not
     in its OUT box. */
  if (/const yoursOf = hook\('declinedReason'\);\s+const yours = yoursOf \? yoursOf\(declined, feedback\) : '';\s+if \(yours\) entry\.outBox\.hidden = true;\s+paintDeclinedWords\(entry, yours\);/.test(page)
    && /function declinedReason\(declined, feedback\) \{\s+return declined && declined\.label === 'Declined' && !feedback \? declined\.reason : '';/.test(page))
    ok('a call declined with words hides its OUT box and shows the words in a box of their own');
  else bad('a call declined with words hides its OUT box and shows the words in a box of their own');
  has('body[data-look="panel"] .declined-words', { margin: '8px 0 4px', padding: '7px 11px', 'border-radius': 'var(--at-radius, 12px)', 'line-height': '1.5',
    background: 'color-mix(in srgb, var(--at-fg) 10%, var(--page-bg))', color: 'var(--at-ink-strong)' },
    'the box with your words has your message\'s fill and the page\'s large corners, in the strong ink');
  has('body[data-look="panel"] .declined-lead', { position: 'absolute', 'clip-path': 'inset(50%)' }, '"You:" before them is for a screen reader');
  has('body.vscode-high-contrast[data-look="panel"] .declined-lead', { position: 'static', 'clip-path': 'none' }, 'and shown in a high contrast theme');

  /* Where an Artifact call's link goes: on a Claude Code or OpenCode page, in the call's body after what it did; on a
     Codex page, in its head. */
  const P = require(path.join(root, 'chat', 'media', 'chat.js'));
  const art = (result) => ({ kind: 'tool', name: 'Artifact', state: 'done', result });
  eq([P.artifactWord(art('Created a new Artifact at https://claude.ai/artifact/x1')), P.artifactWord(art('An earlier attempt of this call already created the Artifact at https://claude.ai/a/x')),
    P.artifactWord(art('Published version 2 at https://claude.ai/artifact/x1')), P.artifactWord(art('[Version 3 of this artifact as you last saw it]\n\nOpened the Artifact at https://claude.ai/a/z'))],
  ['Created', 'Created', 'Updated', 'Updated'], 'the word before Open artifact says whether the call made the artifact');
  if (/const artifactLine = hook\('artifactLineIn'\);\s+if \(href && artifactLine && !entry\.artifactLine\) artifactLine\(entry\);/.test(page)
    && /function artifactLineIn\(entry\) \{\s+entry\.artifactLine = el\('div', 'tool-artifact-line'\);[\s\S]{0,300}tail\.append\(entry\.artifactAct\);[\s\S]{0,120}entry\.outBox\.before\(entry\.artifactLine\);/.test(page))
    ok('Open artifact is in the body over the output on a Claude Code or OpenCode page, in the head on a Codex page');
  else bad('Open artifact is in the body over the output on a Claude Code or OpenCode page, in the head on a Codex page');
  has('body[data-look="panel"] .tool-artifact-line', { opacity: '0.5', margin: '4px 0' }, 'the line of the link is at half strength');
  has('body[data-look="panel"] .tool-artifact-tail', { 'font-size': '0.85em' }, 'the link in code type at 0.85 of the size');

  const { copiedLine, copyPick } = require(path.join(root, 'chat', 'src', 'host', 'transcript'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model'));
  const pick = copyPick([{ kind: 'text', text: 'two\nlines', turn: 't1' }], '', { perMessage: true });
  const a = copiedLine(pick.notice, 1000);
  const b = copiedLine(pick.notice, 1000);
  eq({ type: a.type, kind: a.kind, title: a.title, status: a.status }, { type: 'other', kind: 'localCommand', title: 'Copied to clipboard (9 characters, 2 lines)', status: 'done' },
    '/copy leaves the line of a command the program ran itself, saying what it copied');
  if (a.id !== b.id) ok('each /copy line has an id of its own');
  else bad('each /copy line has an id of its own');
  let s = vm.initialState ? vm.initialState({ engine: 'claude' }) : null;
  if (s) {
    s = vm.reduce(s, a);
    s = vm.reduce(s, b);
    const lines = s.items.filter((it) => it.kind === 'other' && it.otherKind === 'localCommand');
    eq(lines.map((it) => it.title), ['Copied to clipboard (9 characters, 2 lines)', 'Copied to clipboard (9 characters, 2 lines)'],
      'two /copy runs leave two grey lines in the log');
    const O = require(path.join(root, 'chat', 'media', 'agent-own.js'));
    eq(O.otherStyle(lines[0]), 'line', 'drawn as the grey line of a command the program ran itself');
    eq(lines.map((it) => it.panelNote), [true, true], 'each kept as a note the host writes itself');
    const cost = vm.reduce(s, { type: 'other', kind: 'localCommand', id: 'cost-1', title: 'Total cost: $0.01', text: 'Total cost: $0.01', status: 'done', at: 2000 });
    eq(cost.items.filter((it) => it.otherKind === 'localCommand' && it.panelNote).length, 2, 'the output of the program\'s own commands is not such a note');
  } else bad('the view model has an initial state');
  if (a.panelNote === true) ok('the /copy line is marked as a note the host writes itself');
  else bad('the /copy line is marked as a note the host writes itself');
  /* On the page such a note shows no time and carries the mark that draws its dash; a line the program wrote keeps its
     time. */
  if (/const ownNote = NEW_LOOK && item\.panelNote === true;\s+if \(ownNote\) entry\.lineTime\.hidden = true;\s+entry\.el\.classList\.toggle\('panel-note', ownNote\);\s+return;/.test(page))
    ok('the /copy note has no time and is marked panel-note');
  else bad('the /copy note has no time and is marked panel-note');
  has('body[data-look="panel"] #log > .notice.level-local.panel-note', { margin: '4.75px 0 0', padding: '3px 0 5px 20px',
    'font-size': 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)', 'line-height': '1.5', color: 'var(--at-ink-quiet, var(--muted))' },
    'the /copy note is at 12/13 of the chat\'s size in the quiet ink, 20px in, close under the reply');
  has('body[data-look="panel"] #log > .notice.level-local.panel-note::before', { content: "''", position: 'absolute', top: '9px', left: '3px', width: '7px', 'border-top': '1px solid currentColor' },
    'and has a 7px dash in the column of the dots');

  /* When the program refuses a /compact ("Not enough messages to compact."), the refusal is drawn as a reply, as the
     Claude Code panel draws it, and not as the grey line of a command's output; other commands' output stays a line. */
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper'));
  let seq = 0;
  const m = M.createMapper({ now: () => 1000, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '' });
  const SID = '5e4d3c2b-1a09-4f8e-9d7c-6b5a4f3e2d1c';
  const said = 'Not enough messages to compact.';
  const syn = (text, uuid, run) => ({ type: 'assistant', message: { model: '<synthetic>', id: `syn-${uuid}`, role: 'assistant', content: [{ type: 'text', text }] }, parent_tool_use_id: null,
    local_command_source: `<local-command-stdout>${text}</local-command-stdout>`, ...(run ? { local_command_run: run } : {}), session_id: SID, uuid });
  m.startTurn('t-compact');
  const evs = [
    { type: 'system', subtype: 'status', status: 'compacting', session_id: SID, uuid: 'st-1' },
    { type: 'system', subtype: 'status', status: null, compact_result: 'failed', compact_error: said, session_id: SID, uuid: 'st-2' },
    syn(said, 'lc-1'),
    syn('Total cost: $0.12', 'lc-2', { command: 'cost', args: '' }),
  ].flatMap((x) => m.feed(x));
  eq(evs.filter((e) => e.type === 'text').map((e) => e.delta), [said], 'the words of a refused /compact are a reply');
  eq(evs.filter((e) => e.type === 'other' && e.kind === 'localCommand').map((e) => e.title), ['Total cost: $0.12'], 'and not a line; another command\'s output still is');

  const ide = require(path.join(root, 'chat', 'src', 'host', 'claude-ide.js'));
  const vscode = { window: { activeNotebookEditor: { notebook: { uri: 'nb' } } } };
  const r = await ide.executeCode(vscode, 'print(1)', { removals: { current: Promise.resolve() }, jupyter: () => Promise.reject(new Error('not installed')) });
  eq(r.content[0].text, 'Unable to request Jupyter extension API. It is either not installed or not activated.',
    'executeCode gives the Claude Code panel\'s message when it cannot reach the Jupyter extension');
  /* A conversation opened again from its transcript: a refused /compact's words are a reply in the command's turn, as
     they were while it ran and as the panel draws them again. That holds whether the program kept them as a command's
     record (with or without the command it ran) or as a user record, as an older version did. /cost's output stays a
     line. */
  const { historyOf } = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const HID = (n) => `00000000-5555-4555-8555-${String(n).padStart(12, '0')}`;
  let hat = Date.parse('2026-12-15T09:00:00.000Z');
  const rec = (o) => `${JSON.stringify({ isSidechain: false, cwd: '/w', sessionId: HID(1), timestamp: new Date(hat += 1000).toISOString(), ...o })}\n`;
  const typed = (uuid, parent, name) => rec({ type: 'user', uuid, parentUuid: parent,
    message: { role: 'user', content: `<command-name>/${name}</command-name>\n            <command-message>${name}</command-message>\n            <command-args></command-args>` } });
  const caveat = (uuid, parent) => rec({ type: 'user', uuid, parentUuid: parent, isMeta: true,
    message: { role: 'user', content: '<local-command-caveat>The command below was run directly in Claude Code, not sent to you as a request.</local-command-caveat>' } });
  const output = (uuid, parent, text, run) => rec({ type: 'system', subtype: 'local_command', uuid, parentUuid: parent, level: 'info', isMeta: false,
    content: `<local-command-stdout>${text}</local-command-stdout>`, ...(run ? { commandRun: run } : {}) });
  const COST = 'Total cost: $0.0000';
  const kinds = (evs) => evs.filter((e) => (e.type === 'text' && e.delta === said) || (e.type === 'other' && e.kind === 'localCommand')).map((e) => (e.type === 'text' ? 'reply' : `line:${e.title}`));
  const cases = [
    ['a command\'s record naming /compact', caveat(HID(10), null) + typed(HID(11), HID(10), 'compact') + output(HID(12), HID(11), said, { command: 'compact', args: '' })],
    ['a command\'s record of an older program, after a typed /compact', caveat(HID(10), null) + typed(HID(11), HID(10), 'compact') + output(HID(12), HID(11), said)],
    ['a user record of an older program, after a typed /compact', typed(HID(11), null, 'compact')
      + rec({ type: 'user', uuid: HID(12), parentUuid: HID(11), message: { role: 'user', content: `<local-command-stdout>${said}</local-command-stdout>` } })],
  ];
  for (const [what, body] of cases) {
    const file = path.join(tmp(`log-gaps-replay-${cases.findIndex((c) => c[0] === what)}`), `${HID(1)}.jsonl`);
    fs.writeFileSync(file, body + typed(HID(21), HID(12), 'cost') + output(HID(22), HID(21), COST, { command: 'cost', args: '' }));
    eq(kinds(await historyOf(file)), ['reply', `line:${COST}`], `replayed from ${what}, the refused /compact's words are a reply and /cost's output a line`);
  }
};
