// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The step corpus-windows of test/vscode/chat/run.js: a user's VS Code on a conversation corpus (test/vscode/lib/corpus.js),
 * with three windows, Agent Tower's settings as a user has them (the conversation host on) and OpenAI's Codex extension,
 * through whose codex program Agent Tower lists the corpus's Codex conversations:
 *
 *   A   the corpus's first folder
 *   B   the same folder, through a workspace file of its own (lib/window.js openWindow())
 *   C   another folder: the corpus's second, or an empty one beside the first
 *
 * In B a Claude Code conversation on the stand-in claude program (lib/t7-bg-kit.js) gets a message and stays open there.
 * In A another one gets a message whose turn goes on (helper/stand-in-turns/corpus-wait.js) and its tab is closed, so
 * it works in the conversation host with no tab anywhere. The stand-in writes their transcripts where Claude Code does
 * (STAND_IN), as the program does from the first message. Each window has its own handles: { page, call, ext }.
 *
 * Checks: each window is up with Agent Tower's test handle, on the folder asked for; A's session list lists the
 * conversation open in B as open in another window, and the one with no tab as working; pinned from B's list, the
 * conversation has its pin in B and none in A, which is another project.
 *
 * run() resolves with { a, b, c, open, background, close() } for the steps after it (lib/corpus-list-time.js,
 * lib/corpus-empty-rows.js), or null when there is no corpus. close() lets the background turn end and closes the windows.
 *
 * How another step adds a window: `await side.a.openWindow({ name: 'user-d', folder })` gives one more window of the same
 * VS Code; its `ext(body)` reaches Agent Tower's test handle there as CHAT does (lib/window.js).
 */
const fs = require('fs');
const path = require('path');

/* One folder, as VS Code and this step write it: on Windows VS Code gives the drive letter in lower case (c:\a\_temp). */
const samePath = (x, y) => { const n = (v) => path.resolve(v).replace(/^[a-z]:/, (d) => d.toUpperCase()); return n(x) === n(y); };
const kit = require('./t7-bg-kit');
const sessionList = require('./session-list');
const { CHAT } = require('./window');
const { WAIT } = require('../helper/stand-in-turns/corpus-wait');

const STAND_IN = { CLAUDE_STAND_IN_TRANSCRIPT: '1' };

/* The rows of the session list in window `page`, read the way lib/session-list.js reads them. */
async function listRows(t, page, call) {
  const h = sessionList.create({ page, call, until: t.until, sleep: t.sleep });
  if (!await h.show()) return null;
  return h.rows().catch(() => null);
}

/* t: run.js's corpus steps' fields (corpusT). */
async function run(t) {
  const { check, until, sleep, corpus, root } = t;
  if (!corpus) { t.note('corpus-windows: no corpus given (--corpus or AGENT_TOWER_TEST_CORPUS); not run'); return null; }
  const folderA = t.folder;
  const folderC = corpus.folders[1] || path.join(path.dirname(folderA), `${path.basename(folderA)}-other`);
  fs.mkdirSync(folderC, { recursive: true });
  /* With OpenAI's Codex extension installed: Agent Tower lists Codex's conversations through its codex program. */
  const a = await t.instance('user', { settings: { 'agentTower.chat.engine': 'auto' }, install: ['openai.chatgpt'] });
  const wins = { a };
  const side = { a, b: null, c: null, open: '', background: '', convs: [],
    close: async () => {
      for (const c of side.convs) { try { c.open(WAIT.gate, 'go'); } catch (_) { /* gone */ } }
      await sleep(1500);
      for (const w of [side.c, side.b]) if (w) await w.close().catch(() => {});
      await a.close().catch(() => {});
    } };
  const withExt = (w) => Object.assign(w, { ext: (body, arg, ms) => w.call(`${CHAT} ${body}`, arg, ms) });
  try {
    side.b = wins.b = withExt(await a.openWindow({ name: 'user-b', folder: folderA }));
    side.c = wins.c = withExt(await a.openWindow({ name: 'user-c', folder: folderC }));
  } catch (e) {
    check(false, 'corpus-windows: two more windows of the same VS Code open on the corpus home', String(e && e.message));
    return side;
  }
  for (const [k, w] of Object.entries(wins)) {
    const up = await until(() => w.ext('return !!(api && api.test);').catch(() => false), 60000);
    const at = await w.call('return { folders: (vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath), file: vscode.workspace.workspaceFile ? vscode.workspace.workspaceFile.fsPath : "" };').catch((e) => ({ error: String(e.message) }));
    const want = k === 'c' ? folderC : folderA;
    check(!!up && !!at && Array.isArray(at.folders) && at.folders.length === 1 && samePath(at.folders[0], want),
      `corpus-windows: window ${k.toUpperCase()} is up with Agent Tower's test handle, on ${k === 'c' ? 'another folder' : 'the corpus folder'}${k === 'b' ? ' through a workspace file of its own' : ''}`, { up, at, want });
  }
  /* A conversation open in window B. */
  const inB = await kit.conversation({ page: side.b.page, call: side.b.call, check, until, sleep, folder: folderA, root }, 'corpus-open-b', STAND_IN);
  if (inB) {
    side.convs.push(inB);
    side.open = inB.id;
    await inB.send('Say the single word READY');
    await until(() => inB.f.evaluate(() => /READY/.test(document.getElementById('log').textContent)).catch(() => false), 30000);
  }
  /* A conversation working in the conversation host with no tab: its turn waits at the gate, and its tab in A closes. */
  const bg = await kit.conversation({ page: a.page, call: a.call, check, until, sleep, folder: folderA, root }, 'corpus-background', STAND_IN);
  if (bg) {
    side.convs.push(bg);
    side.background = bg.id;
    await bg.send(`[turn:corpus-wait] work on the corpus`);
    await until(() => bg.f.evaluate((w) => document.getElementById('log').textContent.includes(w), WAIT.opening).catch(() => false), 30000);
    await a.call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', bg.id).catch(() => false);
  }
  /* Each looked for on its own, for as long as a list takes to catch up: a list reads its sources again at least every
     RELIST_MS (60 s, src/session-list.js), and the stand-in writes no process record of its own, whose change would have
     it read them at once as Claude Code's does. */
  let rows = [];
  const rowOf = (id, test) => until(async () => {
    rows = (await listRows(t, a.page, a.call)) || rows;
    const r = rows.find((x) => x.id === id && x.section !== 'closed');
    return r && test(r) ? r : null;
  }, 90000, 1000);
  const openRow = side.open ? await rowOf(side.open, (r) => r.dim) : null;
  const bgRow = side.background ? await rowOf(side.background, (r) => /^green/.test(String(r.dot))) : null;
  const seen = (id) => rows.find((x) => x.id === id) || { rows: rows.length, id };
  check(!!openRow, 'corpus-windows: window A\'s session list has the conversation open in window B, dimmed as open in another window', openRow || seen(side.open));
  check(!!bgRow, 'corpus-windows: and the one working in the conversation host with no tab, with the working dot', bgRow || seen(side.background));
  /* Pinned from window B's list, the conversation has its pin there at once. Window A is another project: B opens the
     folder through a workspace file of its own, and the list keeps pins, groups and colours for each project
     (src/session-store.js projectOf), so A's row of it has no pin. */
  if (side.open && side.b) {
    const hb = sessionList.create({ page: side.b.page, call: side.b.call, until, sleep });
    const rowIn = async (h) => ((await h.rows().catch(() => null)) || []).find((x) => x.id === side.open && x.section !== 'closed');
    let inB = null;
    if (await hb.show()) {
      const row = hb.sl.locator(`.sl-section:not([data-key="closed"]) .sl-row[data-key='${JSON.stringify(['claude-code', side.open])}']`).first();
      await row.hover().catch(() => {});
      await row.locator('.sl-act[data-act="pin"]').click({ timeout: 10000 }).catch(() => {});
      await side.b.page.mouse.move(5, 5).catch(() => {});
      inB = await until(async () => { const r = await rowIn(hb); return r && r.pinned ? r : null; }, 15000, 500);
    }
    check(!!inB, 'corpus-windows: pinned from window B\'s session list, the conversation has its pin there within seconds', inB || seen(side.open));
    await sleep(3000);
    const inA = ((await listRows(t, a.page, a.call)) || []).find((x) => x.id === side.open && x.section !== 'closed');
    check(!!inA && !inA.pinned, 'corpus-windows: window A keeps its own pins, since B opens the folder through its own workspace file as another project: A\'s row of that conversation is not pinned', inA || seen(side.open));
  }
  await t.shot('corpus-windows-01', { on: a.page, part: '#workbench\\.parts\\.sidebar', features: ['corpus-windows'],
    expect: 'Window A of a user\'s VS Code on the corpus home, its Agent Tower conversation list in the side bar: many conversations, one dimmed as open in another window, one with a working dot. Not: an empty list, an error.' });
  return side;
}

module.exports = { run, listRows };
