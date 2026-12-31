// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long conversation's export has every turn of it, the first one too, though its page keeps only its latest rows
 * (chat/src/host/turn-pages.js), for test/vscode/chat/run.js on the fake backend:
 *   Claude Code  a conversation opened from a transcript of TURNS turns of Claude Code's records, on the stand-in claude
 *                program: its page keeps its latest rows under Show older messages, without its first message. Export
 *                session's Copy to clipboard copies the whole conversation, its first message and reply to its last, as
 *                the extension writes it when the program does not know export_conversation (the stand-in's own
 *                answer); on the stand-in's claude-export-whole profile, which answers it, the program's text is what
 *                the dialog counts and copies, as Claude Code's panel has its program export the session.
 *   OpenCode     a conversation of TURNS turns of the fake backend's record: its page keeps its latest rows the same way;
 *                Export session copies the whole conversation as OpenCode's own export writes a session, from its first
 *                message to its last.
 * The transcripts and the record are made up here and taken away at the end, and the channels setting put back.
 */
const fs = require('fs');
const path = require('path');
const t5 = require('./t5-signin');
const { TEXT: PROGRAM_TEXT } = require('../helper/stand-in-profiles/claude-export-whole');

const TURNS = 400;
/* The ids of the conversations, made up. */
const CLAUDE_OWN = 'e1a2b3c4-5d6e-4f70-8a9b-0c1d2e3f4a01';
const CLAUDE_PROGRAM = 'e1a2b3c4-5d6e-4f70-8a9b-0c1d2e3f4a02';
const OPENCODE = 'ses_exportwhole0001';
const TITLE = 'Export whole';
const VERSION = '2.1.352';
const pad = (k) => String(k).padStart(3, '0');
const question = (k) => `Lantern question ${pad(k)}`;
const answer = (k) => `Lantern answer ${pad(k)}`;

/* The records of a Claude Code transcript of `n` turns in folder `cwd`: each a message typed in the panel and the
   model's reply. */
function transcriptOf(id, cwd, at, n) {
  let parent = null;
  let seq = 0;
  const rec = (o) => {
    const uuid = `00000000-7777-4777-8777-${String(++seq).padStart(12, '0')}`;
    const line = { parentUuid: parent, isSidechain: false, userType: 'external', entrypoint: 'claude-vscode', cwd, sessionId: id, version: VERSION, gitBranch: 'HEAD',
      ...o, uuid, timestamp: new Date(at + seq * 2000).toISOString() };
    parent = uuid;
    return JSON.stringify(line);
  };
  const lines = [];
  for (let k = 1; k <= n; k++) {
    lines.push(rec({ type: 'user', message: { role: 'user', content: question(k) }, permissionMode: 'default', origin: { kind: 'human' } }));
    lines.push(rec({ type: 'assistant', requestId: `req_ew_${k}`, message: { id: `msg_ew_${k}`, type: 'message', role: 'assistant', model: 'claude-sonnet-4-5-20250929',
      content: [{ type: 'text', text: answer(k) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 5 } } }));
  }
  return `${lines.join('\n')}\n`;
}

/* The fake backend's record of an OpenCode conversation of `n` turns in folder `cwd`, as its sessions keep their
   events. */
function recordOf(cwd, at, n) {
  const events = [];
  for (let k = 1; k <= n; k++) {
    const t = at + k * 2000;
    events.push({ type: 'turnStart', turnId: `ew${k}`, at: t }, { type: 'userMessage', text: question(k), at: t },
      { type: 'text', delta: answer(k), replyId: `msg_ew_${k}`, at: t + 1 }, { type: 'turnEnd', turnId: `ew${k}`, reason: 'endTurn', at: t + 2 });
  }
  const last = at + n * 2000;
  return { id: OPENCODE, title: TITLE, cwd, createdAt: at, lastActiveAt: last, lastUserAt: last, lastReplyAt: last + 1, events };
}

/* In the page: whether its log offers Show older messages, and which of `words` it shows. */
function logHas(words) {
  const log = document.getElementById('log');
  const text = log ? log.textContent : '';
  const b = log && log.querySelector('.earlier button');
  return { older: !!b && b.getClientRects().length > 0 && /Show older messages/.test(b.textContent), shown: words.filter((w) => text.includes(w)) };
}

/* t: { page, call, check, shot, until, sleep, folder, root, home, chatHome } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, root, home, chatHome } = t;
  const k = t5.kit(t);
  const was = await k.channelsNow();
  const dir = path.join(home, '.claude', 'projects', t5.projectName(folder));
  const files = [];
  const mark = process.platform === 'darwin' ? '⏺' : '●';
  const pageOf = (id) => until(async () => {
    for (const fr of page.frames()) {
      try { if (await fr.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return fr; } catch (_) { /* not ready */ }
    }
    return null;
  }, 60000, 300);
  /* Opens conversation `id` in a tab and waits for its last reply; its page, or null. */
  const open = async (id, name) => {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("agentTower.chat.openConversation", { id: arg }); return true;', id).catch(() => false);
    const f = await pageOf(id);
    if (!check(!!f, `${name}: the long conversation opens in a page of its own`)) return null;
    const drawn = await until(() => f.evaluate((w) => document.getElementById('log').textContent.includes(w) || null, answer(TURNS)).catch(() => null), 60000, 300);
    const seen = await f.evaluate(logHas, [question(1), answer(1), question(TURNS)]).catch(() => null);
    check(!!drawn && !!seen && seen.older && !seen.shown.includes(question(1)) && seen.shown.includes(question(TURNS)),
      `${name}: its page keeps the latest rows, its last message in the log, its first one behind Show older messages`, seen);
    return f;
  };
  /* Export session from the command menu, then Copy to clipboard: { dialog, clip }, or null. */
  const exportCopy = async (f, name) => {
    await call('await vscode.env.clipboard.writeText(""); return true;');
    const menu = await k.openMenu(f);
    if (!check(!!menu && menu.rows.some((r) => r.name === 'Export session'), `${name}: the command menu has Export session`, menu)) return null;
    await k.pick(f, 'Export session');
    const d = await until(async () => { const r = await f.evaluate(t5.readExport); return r.open ? r : null; }, 60000, 300);
    if (!check(!!d, `${name}: Export session opens its dialog`, await f.evaluate(t5.readExport).catch(() => null))) return null;
    await f.locator('.cl-export-actions button', { hasText: 'Copy to clipboard' }).first().click();
    const copied = await until(async () => { const r = await f.evaluate(t5.readExport); return r.open && r.status === 'Copied to clipboard' ? r : null; }, 10000);
    const clip = await call('return vscode.env.clipboard.readText();');
    check(!!copied, `${name}: Copy to clipboard says Copied to clipboard`, copied || await f.evaluate(t5.readExport).catch(() => null));
    return { dialog: d, clip: String(clip || '') };
  };
  const channel = (profile) => [{ name: t5.CHANNEL, program: process.execPath, args: [t5.STAND_IN],
    env: { ...t5.NO_SIGN_IN, ANTHROPIC_API_KEY: 'made-up-key-for-the-window-test', CLAUDE_STAND_IN_LOG: path.join(root, 'export-whole-stand-in.jsonl'), ...(profile ? { CLAUDE_STAND_IN_PROFILE: profile } : {}) } }];
  const fake = [path.join(chatHome, 'fake-backend.json'), path.join('/tmp', 'fake-backend.json')].find((f) => fs.existsSync(f)) || path.join(chatHome, 'fake-backend.json');
  const writeDb = (fn) => {
    let db = { sessions: {} };
    try { db = JSON.parse(fs.readFileSync(fake, 'utf8')); } catch (_) { /* none yet */ }
    db.sessions = db.sessions || {};
    fn(db);
    fs.writeFileSync(`${fake}.tmp`, JSON.stringify(db));
    fs.renameSync(`${fake}.tmp`, fake);
  };
  const at = Date.now() - 2 * 3600000;
  try {
    if (!await k.trust()) return;
    fs.mkdirSync(dir, { recursive: true });
    for (const id of [CLAUDE_OWN, CLAUDE_PROGRAM]) {
      const file = path.join(dir, `${id}.jsonl`);
      fs.writeFileSync(file, transcriptOf(id, folder, at, TURNS));
      files.push(file);
    }

    // EW1. A Claude Code conversation whose program does not know export_conversation: the extension writes it whole.
    await k.setting('agentTower.chat.claude.channels', channel(''));
    const own = await open(CLAUDE_OWN, 'Claude Code');
    if (own) {
      const x = await exportCopy(own, 'Claude Code');
      const first = `\n❯ ${question(1)}\n\n${mark} ${answer(1)}\n\n❯ ${question(2)}\n`;
      const lastPart = `❯ ${question(TURNS)}\n\n${mark} ${answer(TURNS)}`;
      check(!!x && x.clip.startsWith(first) && x.clip.endsWith(lastPart) && x.dialog.size === `Plain text, ${x.clip.length.toLocaleString('en-US')} characters`,
        'Claude Code: the export is the whole conversation, from the first message and its reply, which the page no longer keeps, to the last, and the dialog counts that text',
        x && { head: x.clip.slice(0, 120), tail: x.clip.slice(-120), size: x.dialog.size, length: x.clip.length });
      await shot('export-whole-01-claude', { features: ['export-whole'], part: t5.EDITOR,
        expect: `A Claude Code chat tab, dimmed, its log showing the latest messages "${question(TURNS - 1)}" and "${question(TURNS)}" with their replies and, at its top, Show older messages; over it the dialog "Export session" centred, its line a check mark and "Copied to clipboard", the buttons Copy to clipboard and Save to file under it.` });
      await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', CLAUDE_OWN).catch(() => false);
    }

    // EW2. A program that knows export_conversation writes it, as Claude Code's panel has its program export the session.
    await k.setting('agentTower.chat.claude.channels', channel('claude-export-whole'));
    const prog = await open(CLAUDE_PROGRAM, 'Claude Code, a program that exports');
    if (prog) {
      const x = await exportCopy(prog, 'Claude Code, a program that exports');
      check(!!x && x.clip === PROGRAM_TEXT && x.dialog.size === `Plain text, ${PROGRAM_TEXT.length} characters`,
        'Claude Code: the program\'s own export of the session is what the dialog counts and copies', x && { clip: x.clip, size: x.dialog.size });
      await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', CLAUDE_PROGRAM).catch(() => false);
    }

    // EW3. An OpenCode conversation: its export as OpenCode's own export writes it, every turn of it.
    writeDb((db) => { db.sessions[OPENCODE] = recordOf(folder, at, TURNS); });
    const oc = await open(OPENCODE, 'OpenCode');
    if (oc) {
      const x = await exportCopy(oc, 'OpenCode');
      const first = `# ${TITLE}\n\n---\n\n## User\n\n${question(1)}\n\n---\n\n## Assistant\n\n${answer(1)}\n\n---\n`;
      const lastPart = `## User\n\n${question(TURNS)}\n\n---\n\n## Assistant\n\n${answer(TURNS)}\n\n---\n`;
      check(!!x && x.clip.startsWith(first) && x.clip.endsWith(lastPart) && x.dialog.size === `Markdown, ${x.clip.length.toLocaleString('en-US')} characters`,
        'OpenCode: the export is the whole conversation as OpenCode\'s own export writes it, from the first message, which the page no longer keeps, to the last',
        x && { head: x.clip.slice(0, 160), tail: x.clip.slice(-160), size: x.dialog.size, length: x.clip.length });
      await shot('export-whole-02-opencode', { features: ['export-whole'], part: t5.EDITOR,
        expect: `An OpenCode chat tab, dimmed, its log showing the latest messages "${question(TURNS - 1)}" and "${question(TURNS)}" with their replies and, at its top, Show older messages; over it the dialog "Export session" centred, its line a check mark and "Copied to clipboard", the buttons Copy to clipboard and Save to file under it.` });
      await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', OPENCODE).catch(() => false);
    }
  } finally {
    await k.setting('agentTower.chat.claude.channels', was).catch(() => {});
    await sleep(500);
    for (const f of files) { try { fs.rmSync(f, { force: true }); } catch (_) { /* in use */ } }
    try { writeDb((db) => { delete db.sessions[OPENCODE]; }); } catch (_) { /* no record */ }
  }
}

module.exports = { run, transcriptOf, recordOf, TURNS };
