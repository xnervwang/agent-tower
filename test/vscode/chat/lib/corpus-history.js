// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The step corpus-history of test/vscode/chat/run.js: on a conversation corpus, the sidebar's Session History
 * (agentTower.chat.showHistory) lists the corpus's renamed Codex conversation with a sub-agent of the window's folder,
 * which Codex's own View all lists, and finds it by its name and by its first message.
 *
 * Such a conversation is the newest one of the corpus's conversations.jsonl with agent codex, shape subagent, kind user
 * and a title of its own (titleFrom custom) in the folder the window opens. A renamed Claude Code conversation of the
 * folder is looked for by its first message too, which the Claude Code engine gives beside its title
 * (src/engines/contract.js listSessions `prompt`).
 *
 * The step has a copy of the corpus of its own, without Agent Tower's record of the folders' session lists
 * (.agent-work-plan/session-list), as the first window of a project after installing has it: the list then archives on
 * its own each conversation inactive for ARCHIVE_DAYS (agentTower.sessions.archiveAfterDays' default) and in no group,
 * and the corpus's record would have put the conversation in a group. One the corpus made with seed 1 and --now at the
 * run's day is two weeks old, so the history has it under Archived sessions.
 *
 * In a VS Code of its own with OpenAI's Codex extension, whose codex program Agent Tower lists Codex's conversations
 * with, and Codex for new conversations: a new conversation in the sidebar, then Session History; the history's rows
 * are read from Agent Tower's core (sessionHistory.snapshot()) until the conversation is among them, archived when it
 * is that old, then from the box.
 *
 * Passes when:
 *   - the history holds the Codex conversation, under its name, among the archived ones when it is that old;
 *   - with nothing typed the box lists it, among the rows or, when it is archived, under Archived sessions, folded at
 *     first and shown once the heading is clicked;
 *   - typing its name shows it; typing the first words of its first message shows it, when its row gives that message
 *     (Codex's rows give none until the Codex engine does, which the step then says rather than checks);
 *   - typing the first words of the Claude Code conversation's first message shows that one.
 * What was read is written to <out>/corpus-history.json.
 */
const fs = require('fs');
const path = require('path');
const corpusHome = require('../../lib/corpus');

/* How many words of a first message are typed. */
const WORDS = 6;
/* agentTower.sessions.archiveAfterDays' default, in ms, and how near it a conversation's age leaves its state open. */
const ARCHIVE_MS = 14 * 86400e3;
const NEAR_MS = 3600e3;
/* The dialog Codex's work plan hooks bring up over the window, which takes the clicks while it is open: put away with
   Cancel before a click on the box or a picture. */
const HOOKS_DIALOG = 'Trust the work plan hooks in Codex?';

/* The conversations the corpus lists (test/corpus/generate.js conversations.jsonl), or []. */
function conversationsOf(dir) {
  try {
    return fs.readFileSync(path.join(dir, 'conversations.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  } catch (_) { return []; }
}

/* The first message the user typed in the Codex rollout or Claude Code transcript `file`, or ''. */
function firstMessage(file, agent) {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return ''; }
  for (const l of text.split('\n')) {
    let r;
    try { r = JSON.parse(l); } catch (_) { continue; }
    if (agent === 'codex' && r.type === 'event_msg' && r.payload && r.payload.type === 'user_message' && typeof r.payload.message === 'string') return r.payload.message;
    if (agent === 'claude' && r.type === 'user' && !r.isSidechain && !r.isMeta && r.message) {
      const c = r.message.content;
      const words = typeof c === 'string' ? c : Array.isArray(c) ? c.filter((b) => b && b.type === 'text').map((b) => b.text).join(' ') : '';
      if (words.trim()) return words;
    }
  }
  return '';
}

/* Claude Code's transcript of session `id` in home `home`: its project folder is named after the copy's path. */
function claudeFile(home, id) {
  const projects = path.join(home, '.claude', 'projects');
  let dirs = [];
  try { dirs = fs.readdirSync(projects); } catch (_) { return ''; }
  for (const d of dirs) { const f = path.join(projects, d, `${id}.jsonl`); if (fs.existsSync(f)) return f; }
  return '';
}

/* What the history box in `frame` shows: { rows: [{ title, archived }], head, empty }, `archived` for a row under
   Archived sessions, `head` that heading's { text, folded, disabled } or null; null while the box is closed. */
function readBox(frame) {
  return frame.evaluate(() => {
    const box = document.querySelector('.hl-root');
    if (!box || box.hidden) return null;
    const rows = [];
    let head = null, under = false;
    for (const x of box.querySelector('.hl-list').children) {
      if (x.classList.contains('hl-arch')) { under = true; head = { text: x.textContent.replace(/\s+/g, ' ').trim(), folded: x.classList.contains('hl-folded'), disabled: !!x.disabled }; continue; }
      if (x.classList.contains('sl-row')) rows.push({ title: ((x.querySelector('.sl-title') || {}).textContent || '').trim(), archived: under });
    }
    const empty = box.querySelector('.hl-empty');
    return { rows, head, empty: empty && !empty.hidden ? empty.textContent : '' };
  }).catch(() => null);
}

/* t: run.js's corpus steps' fields (corpusT). */
async function run(t) {
  const { check, until, sleep, corpus, corpusDir } = t;
  if (!corpus) { t.note('corpus-history: no corpus given (--corpus or AGENT_TOWER_TEST_CORPUS); not run'); return; }
  /* A copy of its own, without the record of the folders' lists. */
  const home = path.join(t.root, 'home-history');
  const copy = corpusHome.install(corpusDir, home);
  fs.rmSync(path.join(home, '.agent-work-plan', 'session-list'), { recursive: true, force: true });
  const here = path.resolve(copy.folders[0] || t.folder);
  const all = conversationsOf(corpusDir).filter((c) => c && c.kind === 'user' && !c.archived && corpusHome.movedPath(copy, c.folder) === here);
  const newest = (list) => list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0] || null;
  const cx = newest(all.filter((c) => c.agent === 'codex' && c.shape === 'subagent' && c.titleFrom === 'custom'));
  const cc = newest(all.filter((c) => c.agent === 'claude' && c.titleFrom === 'custom' && c.shape !== 'empty'));
  if (!cx) { t.note('corpus-history: the corpus has no renamed Codex conversation with a sub-agent in the window\'s folder; not run'); return; }
  const cxFirst = firstMessage(path.join(home, cx.file), 'codex');
  const ccFirst = cc ? firstMessage(claudeFile(home, cc.id), 'claude') : '';
  /* Whether the list archives it on its own, by its age now; null when that is too near to tell. */
  const age = Date.now() - (cx.updatedAt || 0);
  const old = Math.abs(age - ARCHIVE_MS) < NEAR_MS ? null : age > ARCHIVE_MS;
  const words = (s) => s.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean).slice(0, WORDS).join(' ');
  const out = { codex: { id: cx.id, title: cx.title, first: cxFirst, ageDays: age / 86400e3, old }, claude: cc ? { id: cc.id, title: cc.title, first: ccFirst } : null, steps: [] };
  const done = () => fs.writeFileSync(path.join(t.out, 'corpus-history.json'), JSON.stringify(out, null, 2));

  let w = null;
  try {
    const homes = corpusHome.envOf(home);
    const extra = { ...homes.set };
    for (const k of homes.unset) extra[k] = undefined;
    w = await t.instance('history', { home, folder: here, extra, settings: { 'agentTower.chat.engine': 'codex' }, install: ['openai.chatgpt'] });
  } catch (e) {
    check(false, 'corpus-history: a VS Code with OpenAI\'s Codex extension opens on the corpus home', String(e && e.message));
    done();
    return;
  }
  try {
    /* The history as Agent Tower's core has it, until the Codex conversation is in it, among the archived ones when it is
       that old: listing the corpus takes a while, and the list archives once it has listed every source. */
    const snap = () => w.ext('const h = ex.agentTower.sessionHistory.snapshot(); return h && { rows: h.rows.map((r) => ({ id: r.id, title: r.title, prompt: r.prompt || "" })),'
      + ' archived: (h.archived || []).map((r) => ({ id: r.id, title: r.title, prompt: r.prompt || "" })) };').catch(() => null);
    const find = (h, id) => (h ? h.rows.find((r) => r.id === id) || (h.archived || []).map((r) => Object.assign({ archived: true }, r)).find((r) => r.id === id) || null : null);
    const listed = await until(async () => { const r = find(await snap(), cx.id); return r && (old !== true || r.archived) ? r : null; }, 120000, 1000)
      || find(await snap(), cx.id);
    const ccRow = cc ? await until(async () => find(await snap(), cc.id), 30000, 1000) : null;
    out.codexRow = listed;
    out.claudeRow = ccRow;
    check(!!listed && listed.title === cx.title, `corpus-history: the history holds the renamed Codex conversation with a sub-agent, "${cx.title}", under its name`, listed || { id: cx.id });
    if (old !== null) {
      check(!!listed && !!listed.archived === old, `corpus-history: ${old ? 'among the archived ones, as the list archived it on its own' : 'not among the archived ones'} (${(age / 86400e3).toFixed(1)} days since its last message)`, listed || { id: cx.id });
    } else t.note(`corpus-history: "${cx.title}" is ${(age / 86400e3).toFixed(2)} days old, too near ${ARCHIVE_MS / 86400e3} to say whether the list has archived it`);
    if (!listed) return;

    /* A new Codex conversation in the sidebar, then Session History over it, as a user does. */
    await w.call('await vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar"); return true;').catch(() => false);
    await sleep(3000);
    await w.call('await vscode.commands.executeCommand("agentTower.chat.showHistory"); return true;').catch(() => false);
    const frame = await until(async () => {
      for (const f of w.page.frames()) { const b = await readBox(f); if (b && (b.rows.length || b.head)) return f; }
      return null;
    }, 30000, 500);
    check(!!frame, 'corpus-history: Session History opens the history list in the sidebar, with rows', null);
    if (!frame) return;
    const input = '.hl-root .hl-input';
    const putAway = async () => {
      const box = w.page.locator('.monaco-dialog-box', { hasText: HOOKS_DIALOG }).first();
      if (!(await box.isVisible().catch(() => false))) return;
      await box.locator('.dialog-buttons .monaco-button').filter({ hasText: /^Cancel$/ }).first().click({ timeout: 5000 }).catch(() => {});
      await until(async () => !(await box.isVisible().catch(() => false)), 5000);
    };
    const seen = (b, title) => !!b && b.rows.some((r) => r.title === title);
    const shows = async (query, title) => {
      await frame.fill(input, query);
      const b = await until(async () => { const x = await readBox(frame); return seen(x, title) ? x : null; }, 10000, 250);
      const last = b || await readBox(frame);
      out.steps.push({ query, title, found: !!b, rows: last ? last.rows.slice(0, 12) : null, head: last ? last.head : null });
      return { b, last };
    };

    /* Nothing typed. */
    await frame.fill(input, '');
    await sleep(500);
    const first = await readBox(frame);
    out.unsearched = first;
    if (listed.archived) {
      check(!!first && !!first.head && /^Archived sessions\s*\d+$/.test(first.head.text) && first.head.folded && !seen(first, cx.title),
        'corpus-history: with nothing typed it is under Archived sessions, which is folded at first, with its count', first);
      await putAway();
      await frame.click('.hl-root .hl-arch', { timeout: 10000 }).catch(() => {});
      const open = await until(async () => { const x = await readBox(frame); return x && seen(x, cx.title) ? x : null; }, 5000, 250);
      check(!!open && open.rows.some((r) => r.title === cx.title && r.archived) && !open.head.folded,
        'corpus-history: a click on Archived sessions shows it there', open || await readBox(frame));
      await frame.click('.hl-root .hl-arch', { timeout: 10000 }).catch(() => {});
    } else {
      check(seen(first, cx.title), 'corpus-history: with nothing typed it is among the rows', first);
    }

    /* By its name. */
    const byName = await shows(cx.title, cx.title);
    check(!!byName.b, `corpus-history: typing its name "${cx.title}" shows it`, byName.last);
    await putAway();
    await t.shot('corpus-history-01', { on: w.page, features: ['corpus-history'],
      expect: `The secondary side bar's chat view with the history list open at its top: the search field holding "${cx.title}", and the row "${cx.title}" with the Codex logo${listed.archived ? ' under a heading "Archived sessions" with a count' : ''}. Not: "No sessions found", an empty list.` });

    /* By its first message, when its row gives it. */
    const q = words(cxFirst);
    if (!q) check(false, 'corpus-history: the Codex conversation\'s first message is read from its rollout', { file: cx.file });
    else if (listed.prompt) {
      const byFirst = await shows(q, cx.title);
      check(!!byFirst.b, `corpus-history: typing the first words of its first message, "${q}", shows it`, byFirst.last);
    } else {
      out.steps.push({ query: q, title: cx.title, found: null, why: 'its row gives no first message' });
      t.note(`corpus-history: the Codex engine's row of "${cx.title}" gives no first message (src/engines/contract.js listSessions \`prompt\`), so the search by "${q}" is not checked`);
    }

    /* A renamed Claude Code conversation, by its first message. */
    if (!cc) t.note('corpus-history: the corpus has no renamed Claude Code conversation in the window\'s folder; its search by its first message is not checked');
    else {
      const qc = words(ccFirst);
      check(!!ccRow && ccRow.prompt.length > 0, `corpus-history: the history's row of the renamed Claude Code conversation "${cc.title}" gives its first message`, ccRow || { id: cc.id });
      const byFirst = qc ? await shows(qc, cc.title) : { b: null, last: null };
      check(!!byFirst.b, `corpus-history: typing the first words of that one's first message, "${qc}", shows it`, byFirst.last);
      await putAway();
      await t.shot('corpus-history-02', { on: w.page, features: ['corpus-history'],
        expect: `The history list with the search field holding "${qc}", and a row "${cc.title}" with the Claude Code logo, whose title does not hold those words. Not: "No sessions found".` });
    }
  } finally {
    done();
    await w.close().catch(() => {});
  }
}

module.exports = { run, firstMessage, conversationsOf, readBox };
