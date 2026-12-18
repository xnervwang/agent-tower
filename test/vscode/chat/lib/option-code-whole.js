// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where an inline code of a reply breaks, on each agent's page, as the Claude Code panel breaks it (media/chat.js
 * keepOptions, chat.css code[data-whole] and [data-hyphens]), for test/vscode/chat/run.js on the stand-ins: a Claude
 * Code conversation on helper/claude-stand-in.js, a Codex one on test/fake-codex-app-server.js and an OpenCode one on the
 * fake backend, each with one of your messages answered. A reply with a table of options and a paragraph under it is
 * put in the log as the extension puts a turn's rows:
 *   OW1  240px wide, as a reply is in a 300px page: each option in the table's first column (`--month`, `--out`,
 *        `--sep`) is marked whole and takes one line, the table's box no wider than the reply and the table scrolling
 *        in it where it does not fit; a code that is not an option (`report.csv`) is not marked
 *   OW2  from 140 to 440px wide, 4px at a time: an option on its own in the paragraph (`--month`) is never broken, and in
 *        a longer code (`node export.js --month 2026-01 --out report.csv`) no line ends after the hyphens that start an
 *        option, the code breaking before the option instead
 *   OW3  at each of those widths a code longer than the line, 120 letters with no space, still breaks over several
 *        lines, the log does not scroll sideways, and the most the reply reaches past its column at any of them is no
 *        more than with the codes drawn as before keepOptions (their marks taken off): on a Claude Code or OpenCode page
 *        inline code keeps its spaces, and a space where its line breaks hangs, with the code's fill under it, a few
 *        pixels past the column into the log's room at its right, as it did before
 * The OpenCode page is pictured after OW1. What is put in is taken out again with the tabs; the channels are put back
 * as they were.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { kit, EDITOR } = require('./t1-menu');

const REPO = path.join(__dirname, '..', '..', '..', '..');
const CODEX_STAND_IN = path.join(REPO, 'test', 'fake-codex-app-server.js');
const VIEW = 'agentTower.chat.chat';
const AGENTS = ['claude', 'codex', 'opencode'];
const NAMES = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode' };
const ASKS = { claude: 'Look around the project.', codex: 'Say hello.', opencode: 'Say: Ready.' };
const WIDE = 240;
const LONG = 'a'.repeat(120);
const TABLE = [
  'The export takes these options:',
  '',
  '| Option | Default | What it does |',
  '|---|---|---|',
  '| `--month` | this month | Which month to export |',
  '| `--out` | `report.csv` | Where the file goes |',
  '| `--sep` | `,` | The column separator |',
  '',
  'Run `node export.js --month 2026-01 --out report.csv` to export one month of the ledger, or leave out `--month` for '
    + `this month; a name as long as \`${LONG}\` still fits the reply.`,
].join('\n');

/* Runs in the page: puts a turn of your message and the reply with the table in the log. */
function putReply(arg) {
  const turn = 'ow-turn';
  const now = Date.now();
  window.dispatchEvent(new MessageEvent('message', { data: { type: 'update', now, items: [
    { id: 'ow-user', kind: 'user', turn, text: 'Which options does the export take?', at: now },
    { id: 'ow-reply', kind: 'text', turn, text: arg.text, at: now },
  ] } }));
}
/* Runs in the page: the reply drawn `wide` pixels wide, and each inline code of it: its words, whether it is marked
   whole and how many lines it takes; the table's box and the reply's widths; null until the reply has its table. */
async function readReply(wide) {
  const row = document.querySelector('#log > [data-id="ow-reply"]');
  const body = row && (row.querySelector('.md') || row);
  if (!body || !body.querySelector('table')) return null;
  body.style.maxWidth = `${wide}px`;
  for (let n = 0; n < 3; n++) await new Promise((r) => requestAnimationFrame(() => r()));
  const box = body.querySelector('.md-table') || body.querySelector('table');
  const codes = [...body.querySelectorAll('table code')].map((c) => ({ words: c.textContent, whole: c.hasAttribute('data-whole'),
    lines: [...c.getClientRects()].filter((r) => r.width > 0).length }));
  return { reply: Math.round(body.getBoundingClientRect().width), box: Math.round(box.getBoundingClientRect().width), codes };
}
/* Runs in the page: the paragraph's codes at each of `widths`, read as the page lays them out; what broke where it
   should not. */
function readBreaks(widths) {
  const row = document.querySelector('#log > [data-id="ow-reply"]');
  const body = row && (row.querySelector('.md') || row);
  if (!body) return null;
  const codes = [...body.querySelectorAll('p code')];
  /* The box of character `i` of a code's words, which may be split over several text nodes. */
  const charBox = (code, i) => {
    const walk = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (i < n.nodeValue.length) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1); return r.getClientRects()[0] || null; }
      i -= n.nodeValue.length;
    }
    return null;
  };
  /* The codes of `codes` whose drawn words reach past the right edge of `body`, and by how much. */
  const pastEdge = () => {
    const edge = body.getBoundingClientRect().right;
    const out = [];
    for (const c of codes) {
      const r = document.createRange();
      r.selectNodeContents(c);
      const right = Math.max(...[...r.getClientRects()].map((x) => x.right), ...[...c.getClientRects()].map((x) => x.right));
      if (right > edge + 0.5) out.push({ code: c.textContent.slice(0, 24), by: Math.round((right - edge) * 10) / 10 });
    }
    return out;
  };
  const log = document.getElementById('log');
  const bad = [];
  const widthsRead = [];
  for (const wide of widths) {
    body.style.maxWidth = `${wide}px`;
    for (const c of codes) {
      const words = c.textContent;
      if (/^-\S{1,15}$/.test(words)) {
        const lines = [...c.getClientRects()].filter((r) => r.width > 0).length;
        if (lines !== 1) bad.push({ wide, code: words, lines });
        continue;
      }
      const option = /(^|\s)(--?(?=[A-Za-z]))/g;
      for (let m = option.exec(words); m; m = option.exec(words)) {
        const last = m.index + m[1].length + m[2].length - 1;
        const a = charBox(c, last), b = charBox(c, last + 1);
        if (a && b && Math.abs(a.top - b.top) > 1) bad.push({ wide, code: words.slice(0, 40), after: words.slice(m.index, last + 2) });
      }
    }
    const long = codes.find((c) => /^a+$/.test(c.textContent));
    const longLines = long ? [...long.getClientRects()].filter((r) => r.width > 0).length : 0;
    widthsRead.push({ wide, wider: body.scrollWidth - body.clientWidth, logWider: log.scrollWidth - log.clientWidth, longLines, past: pastEdge() });
  }
  /* For the notes: the widths at which the reply is wider than its column once the codes are drawn as they were
     before keepOptions (their marks taken off), which says whether a width found here was so already. */
  const before = [];
  for (const c of codes) {
    c.removeAttribute('data-whole');
    for (const g of [...c.querySelectorAll('[data-hyphens]')]) g.replaceWith(document.createTextNode(g.textContent));
    c.normalize();
  }
  for (const wide of widths) {
    body.style.maxWidth = `${wide}px`;
    before.push({ wide, wider: body.scrollWidth - body.clientWidth, past: pastEdge() });
  }
  body.style.maxWidth = '';
  return { codes: codes.map((c) => c.textContent.slice(0, 40)), bad, widths: widthsRead, unmarked: before };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const claudeWas = await k.channels();
  const codexWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.codex.channels").globalValue;');
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "${VIEW}")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const openNew = {
    claude: () => call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");'),
    codex: () => call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");'),
    opencode: () => call('return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");'),
  };
  /* The page of `agent` after your message `words` and its reply, found by what it shows: a new Codex conversation's
     tab is taken over by the thread its first message starts. */
  const answeredPage = async (agent, words) => {
    for (const fr of page.frames()) {
      try {
        if (await fr.evaluate((x) => document.body.dataset.agent === x.name && document.body.dataset.status === 'idle' && !!document.getElementById('input')
          && [...document.querySelectorAll('#log .msg.user .bubble')].some((b) => b.textContent.includes(x.words)) && !!document.querySelector('#log .msg.reply'),
        { name: NAMES[agent], words })) return fr;
      } catch (_) { /* not ready */ }
    }
    return null;
  };
  const standDir = fs.mkdtempSync(path.join(os.tmpdir(), 'option-code-whole-'));
  const codexHome = path.join(standDir, 'codex-home');
  fs.mkdirSync(codexHome);
  const made = [];
  try {
    await k.standIn('Stand-in option code', '', path.join(root, 'option-code-whole-claude.jsonl'));
    await k.setting('agentTower.chat.codex.channels',
      [{ name: 'Stand-in', program: process.execPath, args: [CODEX_STAND_IN], env: { FAKE_CODEX_LOG: path.join(standDir, 'codex.jsonl'), CODEX_HOME: codexHome } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, "option code: Claude Code's record marks the workspace folder as trusted", trust);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    for (const agent of AGENTS) {
      const what = `option code (${NAMES[agent]} page)`;
      const known = ((await tabs()) || []).map((x) => x.id);
      await openNew[agent]();
      const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      if (!check(!!id, `${what}: New ${NAMES[agent]} Conversation opens a page`, await tabs())) continue;
      made.push(id);
      let f = await until(() => k.pageOf(id), 30000);
      if (!check(!!f, `${what}: the page loads`, id)) continue;
      await f.fill('#input', ASKS[agent]);
      await f.press('#input', 'Enter');
      f = await until(() => answeredPage(agent, ASKS[agent]), 60000, 500);
      if (!check(!!f, `${what}: the page shows your message and a reply`)) continue;
      const front = ((await tabs()) || []).find((y) => y.active);
      if (front && !made.includes(front.id)) made.push(front.id);
      await sleep(1000);
      await f.evaluate(putReply, { text: TABLE });
      const r = await until(() => f.evaluate(readReply, WIDE).catch(() => null), 10000, 200);
      if (!check(!!r, `${what}: the reply with the table is drawn`, r)) continue;
      const options = r.codes.filter((c) => /^--/.test(c.words));
      check(options.length === 3 && options.every((c) => c.whole && c.lines === 1) && r.codes.some((c) => c.words === 'report.csv' && !c.whole) && r.box <= r.reply + 1,
        `${what}, OW1: ${WIDE}px wide, each option in the table's first column is kept whole on one line, a code that is not an option is not marked, and the table's box is no wider than the reply`, r);
      if (agent === 'opencode') {
        await f.evaluate(() => { const r = document.querySelector('#log > [data-id="ow-reply"]'); if (r) r.scrollIntoView({ block: 'center' }); }).catch(() => {});
        await shot('option-code-whole-01-table', { features: ['option-code-whole'], part: EDITOR,
          expect: `An OpenCode chat tab with a reply drawn ${WIDE}px wide: "The export takes these options:", a table of three rows whose first column holds --month, --out and --sep, each on one line in its code fill, the table in a rounded box no wider than the reply; under it a paragraph with code in it. Not: --month broken into "--" and "month" on two lines.` });
      }
      const widths = [];
      for (let w = 140; w <= 440; w += 4) widths.push(w);
      const b = await f.evaluate(readBreaks, widths).catch((e) => ({ error: String(e) }));
      const breaks = (b && b.bad) || [];
      check(!!b && !b.error && b.codes.length === 3 && !breaks.some((x) => x.code),
        `${what}, OW2: from 140 to 440px wide, an option on its own is never broken, and no line of a longer code ends after the hyphens that start an option`, { codes: b && b.codes, bad: breaks.filter((x) => x.code).slice(0, 6), error: b && b.error });
      const read = (b && b.widths) || [];
      const was = new Map(((b && b.unmarked) || []).map((x) => [x.wide, x.wider]));
      const past = read.filter((x) => x.wider > 1);
      console.log(`  note  ${what}: the reply reaches past its column at ${past.length} of ${widths.length} widths with the codes' marks, at most ${Math.max(0, ...read.map((x) => x.wider))}px; at ${[...was.values()].filter((v) => v > 1).length} without them, at most ${Math.max(0, ...was.values())}px`);
      const most = Math.max(0, ...read.map((x) => x.wider));
      const mostBefore = Math.max(0, ...was.values());
      check(!!b && !b.error && read.length === widths.length && read.every((x) => x.longLines > 1 && x.logWider <= 1) && most <= mostBefore + 1,
        `${what}, OW3: at each of those widths a code longer than the line still breaks over several lines, the log does not scroll sideways, and the most the reply reaches past its column is no more than with the codes drawn as before`,
        { unbroken: read.filter((x) => x.longLines <= 1).slice(0, 4), sideways: read.filter((x) => x.logWider > 1).slice(0, 4),
          most, mostBefore, at: read.filter((x) => x.wider === most).slice(0, 2), error: b && b.error });
    }
  } finally {
    for (const id of made) await closeTab(id);
    await k.putBack(claudeWas).catch(() => {});
    await k.setting('agentTower.chat.codex.channels', codexWas).catch(() => {});
    fs.rmSync(standDir, { recursive: true, force: true });
  }
}

module.exports = { run, putReply, readReply, readBreaks, TABLE, WIDE };
