// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message sent with a pasted picture while a turn runs, on its queued row until the agent takes it up (at the end of
 * the log on a Claude Code or OpenCode page, in the list over the message box on a Codex page),
 * for test/vscode/chat/run.js: step queued-pictures on a Claude Code page (the stand-in claude program,
 * lib/t3-replies-common.js, its turn held by host-mix's `hold`), queued-pictures-opencode on an OpenCode page (the fake
 * backend, whose turn waits until the release file its window's OpenCode environment names changes,
 * chat/test/vscode/fake-backend.js AGENT_TOWER_CHAT_FAKE_RELEASE) and cx-queued-pictures on a Codex page (the stand-in
 * app-server, test/fake-codex/conv.js, its turn held until the step releases it). Each runs in a window of its own on
 * the run's home with agentTower.chat.runInBackground on, so that the conversation and its queue live on through a
 * reload. Each step releases its turn at the same point, QP4.
 *
 *   QP1  the window's conversations run in the host;
 *   QP2  a turn starts and keeps running; a PNG pasted into the message box, larger than a head carries inline
 *        (chat/src/ui/chat-panel.js PICTURE_INLINE), and words sent with it: its queued row draws that picture, the
 *        same data: URL, loaded. On a Claude Code or OpenCode page it is the chip above the words that the message has
 *        once taken up, as Claude Code's own page draws a held prompt (the row marked data-chips); on a Codex page it
 *        is 24px before the words on the row's line, as Codex's own page draws its queue;
 *   QP3  after its tab is closed and opened again, and after the window reloads, the row still draws it;
 *   QP4  the turn released: the message the agent takes up has the picture in the log, and no row is
 *        left queued.
 * A picture of each page is taken at QP2, after the reload and at QP4.
 *
 * The window and its host are gone at the end. The picture is made here, the words are made up.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const common = require('./t3-replies-common');
const { hostProcesses, stopHostFirstOnWindows } = require('./agent-host');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const RELEASE_FILE = path.join(ROOT, 'test', 'fake-codex', 'release-file.js');
const EDITOR = '#workbench\\.parts\\.editor';
const LABEL = { claude: 'queued-pictures', opencode: 'queued-pictures-opencode', codex: 'cx-queued-pictures' };
const AGENT = { claude: 'Claude Code', opencode: 'OpenCode', codex: 'Codex' };
/* The words sent with the picture; `first` is what starts the turn that keeps running. OpenCode's waits at most 90
   seconds, ended sooner by the release file. */
const QUEUED = 'qpqueued what colours are in this picture';
const FIRST = { opencode: 'Wait 90 seconds, then reply with only the word qpfirst.', codex: 'hold' };
/* How long the first turn may still run once released, and the queued message's turn after it. On each page the first
   turn ends as soon as it is released (the fake backend reads its release file every 100 ms, as Codex's stand-in
   does), so the queued message's turn follows within seconds, and the three pages share one bound. */
const ENDS_MS = { claude: 60000, opencode: 60000, codex: 60000 };

/* A PNG of `w` by `h` pixels of noise, the same each run, so that it does not compress below a head's inline length. */
function noisyPng(w, h) {
  const table = [];
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head[8] = 8;
  head[9] = 2;
  let seed = 7;
  const next = () => { seed = (seed * 1103515245 + 12345) >>> 0; return (seed >>> 16) & 0xff; };
  const rows = [];
  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(1 + w * 3);
    for (let i = 1; i < row.length; i++) row[i] = next();
    rows.push(row);
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

/* In the page: pastes the PNG `b64` into the message box, as a paste from the clipboard does. */
function pastePicture(b64) {
  const box = document.getElementById('input');
  box.focus();
  const dt = new DataTransfer();
  dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'image.png', { type: 'image/png' }));
  box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  return true;
}

/* In the page: the picture cards waiting in the message box. */
function boxPictures() {
  return [...document.querySelectorAll('#attachments .att-chip.att-image img')].filter((i) => (i.getAttribute('src') || '').startsWith('data:image/')).length;
}

/* In the page: its status, each queued row holding `w` with its picture (a chip above the words, or one of Codex's
   small ones before them), and the last message of the log holding `w` with the picture on it. */
function readQueued(w) {
  const pic = (img) => (img ? { src: (img.getAttribute('src') || '').slice(0, 22), length: (img.getAttribute('src') || '').length,
    loaded: img.complete && img.naturalWidth > 0, width: Math.round(img.getBoundingClientRect().width) } : null);
  const rows = [...document.querySelectorAll('#queued .queued-msg')].filter((r) => r.innerText.includes(w)).map((r) => {
    const chip = r.querySelector('.user-box > .user-att .att-card.att-image img.att-img');
    /* A Codex page's row is a line of the list over the message box (chat.js cxQueuedRow): its pictures before its words. */
    const line = r.classList.contains('cx-queued');
    const thumb = r.querySelector(line ? '.queued-thumbs > img' : '.bubble > .queued-thumbs > img');
    const box = r.querySelector('.user-box');
    return { chips: r.hasAttribute('data-chips'), chip: pic(chip), thumb: pic(thumb),
      first: box && box.firstElementChild ? box.firstElementChild.className : '',
      before: !!thumb && (line ? thumb.parentElement.nextElementSibling === r.querySelector('.cx-queued-text')
        : r.querySelector('.bubble').firstElementChild === thumb.parentElement) };
  });
  const sent = [...document.querySelectorAll('#log .msg.user')].filter((r) => !r.classList.contains('queued-msg') && r.innerText.includes(w)).pop();
  return { status: document.body.dataset.status || '', rows, queuedLeft: document.querySelectorAll('#queued .queued-msg').length,
    sent: sent ? pic(sent.querySelector('.att-card.att-image img.att-img')) : null };
}

/* t: { check, shot, until, sleep, frameWith, second, root, home, folder, out }; `engine` 'claude', 'opencode' or 'codex'. */
async function run(t, engine) {
  const { check, until, sleep } = t;
  const label = LABEL[engine];
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const base = path.join(t.home, '.agent-tower');
  const d = dirs(base);
  /* No host of an earlier step on this home. */
  await askHost('stop', { d }).catch(() => null);
  await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
  for (const f of [d.stopped]) { try { fs.rmSync(f, { force: true }); } catch (_) { /* none */ } }

  const name = { claude: 'qpc', opencode: 'qpo', codex: 'qpx' }[engine];
  const codexLog = path.join(t.root, `${name}-codex.jsonl`);
  const state = path.join(t.root, `${name}-codex-state.json`);
  const release = path.join(t.root, `${name}-release`);
  try { fs.rmSync(release, { force: true }); } catch (_) { /* none */ }
  const settings = engine === 'codex' ? { 'agentTower.chat.runInBackground': true, 'agentTower.chat.engine': 'codex',
    'agentTower.chat.codex.channels': [{ name: 'Codex stand-in', program: process.execPath, args: [FAKE_CODEX],
      env: { FAKE_CODEX_LOG: codexLog, FAKE_CODEX_EXTRA: RELEASE_FILE, FAKE_CONV_STATE: state, FAKE_CODEX_RELEASE: release } }] }
    : engine === 'opencode' ? { 'agentTower.chat.runInBackground': true, 'agentTower.chat.opencode.environment': { AGENT_TOWER_CHAT_FAKE_RELEASE: release } }
      : { 'agentTower.chat.runInBackground': true };
  const w = await t.second(settings, name);
  const reloaded = async () => { await w.reload(); return until(() => w.ext('return !!(api && api.test);').catch(() => false), 60000); };
  const tabs = () => w.call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => x.input.uri.path.split("/")[1]);`).catch(() => []);
  const closeTabs = (ids) => w.call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1])); if (t.length) await vscode.window.tabGroups.close(t); return t.length;', ids).catch(() => 0);
  const openConv = (id) => w.call('await vscode.commands.executeCommand("agentTower.chat.openConversation", arg); return true;', id).catch(() => false);
  const page = (id, ms = 30000) => t.frameWith(w.page, '#input', ms, id);
  let id = '';
  let start = '';
  let claude = null;
  const front = async () => {
    const there = await w.call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1]));
      if (t) await vscode.commands.executeCommand("vscode.openWith", t.input.uri, "agentTower.chat.chat", { viewColumn: t.group.viewColumn, preview: false }); return !!t;`, [start, id].filter(Boolean)).catch(() => false);
    if (!there && id) await openConv(id);
  };
  const look = async () => { const f = await page(id, 3000).catch(() => null); return f ? f.evaluate(readQueued, QUEUED).catch(() => null) : null; };
  const picture = noisyPng(64, 48).toString('base64');
  const url = `data:image/png;base64,${picture}`;
  /* The queued row draws the picture pasted: on a Codex page small before its words, else as a chip above them. */
  const drawn = (s) => {
    const r = s && s.rows[0];
    if (!r) return false;
    if (engine === 'codex') return !!r.thumb && r.thumb.length === url.length && r.thumb.loaded && r.thumb.width === 24 && r.before;
    return r.chips && r.first === 'user-att' && !!r.chip && r.chip.length === url.length && r.chip.loaded;
  };
  const queuedNow = async () => { const s = await look(); return drawn(s) ? s : null; };
  /* The pictures of each page, by the part of the step they are taken at: 1 queued, 2 after the reload, 3 taken up. */
  const shoot = (n, expect) => {
    const o = { on: w.page, part: EDITOR, features: [label], expect };
    if (engine === 'claude') return [() => t.shot('qp1-claude-queued', o), () => t.shot('qp2-claude-reloaded', o), () => t.shot('qp3-claude-taken', o)][n - 1]();
    if (engine === 'opencode') return [() => t.shot('qp1-opencode-queued', o), () => t.shot('qp2-opencode-reloaded', o), () => t.shot('qp3-opencode-taken', o)][n - 1]();
    return [() => t.shot('qp1-codex-queued', o), () => t.shot('qp2-codex-reloaded', o), () => t.shot('qp3-codex-taken', o)][n - 1]();
  };
  try {
    // QP1.
    if (!check(await w.ext('return api.test.usesHost();').catch(() => null) === true, `${label}: the window runs its conversations in the conversation host`)) return;
    check(picture.length > 4096, `${label}: the picture is longer than a head carries inline`, picture.length);

    // QP2. A turn that does not end yet, and the picture with words sent behind it.
    if (engine === 'claude') {
      claude = await common.open({ page: w.page, call: w.call, check, until, folder: t.folder, root: t.root }, name);
      if (claude) { id = claude.id; start = id; await claude.send(`[turn:host-mix] hold ${release}`); }
    } else {
      const known = (await tabs()) || [];
      await w.call(engine === 'codex' ? 'await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");'
        : 'await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
      start = await until(async () => ((await tabs()) || []).find((x) => !known.includes(x)) || null, 20000) || '';
      const f0 = start ? await page(start) : null;
      if (f0) { await f0.fill('#input', FIRST[engine]); await f0.press('#input', 'Enter'); }
      /* A Codex page's first message starts a conversation that takes over the page (lib/cx-firstsend.js). */
      id = f0 ? (engine === 'codex' ? await until(async () => { const x = await f0.evaluate(() => document.body.dataset.conversation || '').catch(() => ''); return x && x !== start ? x : null; }, 30000) || start : start) : '';
    }
    const working = !!id && !!(await until(async () => { const s = await look(); return s && s.status === 'working' ? s : null; }, 30000, 300));
    if (!check(working, `${label}: a conversation has a turn running`, { start, id })) return;
    await front();
    const f = await page(id);
    const takes = f ? await until(() => f.evaluate(() => (document.getElementById('attach').dataset.images === 'true' ? true : null)).catch(() => null), 20000) : null;
    if (!check(!!takes, `${label}: the page takes images`)) return;
    await f.evaluate(pastePicture, picture);
    if (!check(!!await until(() => f.evaluate(boxPictures).then((n) => n === 1 || null).catch(() => null), 10000), `${label}: the picture pasted waits in the message box`)) return;
    await f.fill('#input', QUEUED);
    await f.press('#input', 'Enter');
    const q2 = await until(queuedNow, 10000, 200);
    check(!!q2, engine === 'codex' ? `${label}: the queued row draws the picture 24px before its words, as Codex's own page draws its queue`
      : `${label}: the queued row draws the picture as the chip above its words that the message has once taken up`, await look());
    await w.page.mouse.move(2, 450);
    await shoot(1, engine === 'codex'
      ? `A Codex chat tab whose turn runs: in the list over the message box, the message "${QUEUED}" on one line with its buttons at its right, a 24px thumbnail of a picture of coloured noise before its words.`
      : `A ${AGENT[engine]} chat tab whose turn runs: at the end of the log the message "${QUEUED}" in a dashed box marked Queued, a chip with a thumbnail of a picture of coloured noise and the word Image above its words, inside the box; nothing overlaps Queued.`);

    // QP3.
    await closeTabs([start, id]);
    await sleep(1500);
    await openConv(id);
    await page(id);
    check(!!await until(queuedNow, 30000, 300), `${label}: after its tab is closed and opened again the queued row still draws the picture`, await look());
    await reloaded();
    await front();
    await page(id, 60000);
    check(!!await until(queuedNow, 30000, 300), `${label}: after the window reloads the queued row still draws the picture`, await look());
    await w.page.mouse.move(2, 450);
    await shoot(2, `The same ${AGENT[engine]} chat tab after the window reloaded, its turn still running: the queued message "${QUEUED}" still shows the picture's thumbnail ${engine === 'codex' ? 'before its words' : 'as a chip above its words'}.`);

    // QP4.
    fs.writeFileSync(release, '1');
    const taken = await until(async () => { const s = await look(); return s && s.status === 'idle' && s.sent && s.queuedLeft === 0 ? s : null; }, ENDS_MS[engine], 500);
    check(!!taken && taken.sent.length === url.length && taken.sent.loaded, `${label}: once the turn ends the message taken up has the picture in the log, and nothing is left queued`, taken || await look());
    await w.page.mouse.move(2, 450);
    await shoot(3, `The same ${AGENT[engine]} chat tab once its turns ended: the message "${QUEUED}" in the log with the picture's chip, its reply under it, nothing queued.`);
  } finally {
    try { fs.writeFileSync(release, '1'); } catch (_) { /* none */ }
    if (w && w.page) await w.page.screenshot({ path: path.join(t.out, `${label}-last.png`) }).catch(() => {});
    if (engine === 'codex') { try { fs.copyFileSync(codexLog, path.join(t.out, `${label}-codex.jsonl`)); } catch (_) { /* none */ } }
    try { fs.copyFileSync(path.join(d.run, 'host.log'), path.join(t.out, `${label}-host.log`)); } catch (_) { /* none */ }
    if (claude) await claude.close().catch(() => {});
    else if (id || start) await closeTabs([start, id]);
    await stopHostFirstOnWindows({ askHost, d, base, until });
    await w.close().catch(() => {});
    await askHost('stop', { d }).catch(() => null);
    await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
  }
}

module.exports = { run, readQueued, noisyPng };
