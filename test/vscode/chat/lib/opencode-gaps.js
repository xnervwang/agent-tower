// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The parts of an OpenCode page's behaviour that earlier steps read only once the page is at rest, or not at all, for
 * test/vscode/chat/run.js on the run's fake backend (lib/opencode-turns.js). Where a part of the page moves it is read on
 * every animation frame, as lib/opencode-layout.js reads it; a log at its end counts as having left it only after two
 * frames in a row more than NEAR pixels away:
 *   OG1  the chat's group made narrower and wider across the width at which the row under the message box goes onto two
 *        lines (chat/media/composer-fit.js, chat.css @container composer): no frame drawn has a part of the row outside
 *        the row or the page, over another part, or the send button past the end of the buttons' line
 *   OG2  the message box in a conversation: it grows a line at a time with its words, up to 36% of the page's height
 *        and its padding, past which it scrolls; six lines pasted make it as tall as the same six lines typed, and it is
 *        one line again once they are sent; a log scrolled to its end stays there meanwhile
 *   OG3  a message sent while a turn runs waits at the end of the log, as high on every frame while what it says is the
 *        same, over the message box, the log staying scrolled to its end until the message's own turn has ended
 *   OG4  a permission request coming to a log at its end, then answered with Yes: its card keeps its height on every frame
 *        while what it says stays the same, and the log stays at its end before and after the answer, as each frame
 *        draws it (the call's row and the card can come on two frames in a row)
 *   OG5  a thinking row: its head keeps its place in the log as its words go from Thinking… to how long it thought, and
 *        stays under the pointer on every frame as a click opens the row and another closes it
 *   OG6  a log scrolled up with the wheel while a reply streams into it stays where it was on every frame after, never
 *        brought back to its end
 *   OG7  a model and an effort picked on one conversation's model button, with no model set for new OpenCode
 *        conversations: that conversation keeps them, a conversation started afterwards starts on them, as OpenCode's
 *        own interface starts a new session, and no setting is written
 *   OG8  a model's geographies unfolded in the model menu: the page keeps them unfolded in its memory, so that they are
 *        so again once the menu is closed and opened, and records them nowhere, so that they are folded once the page
 *        reloads (Developer: Reload Webviews)
 *   OG9  the sound button of one OpenCode page turns agentTower.chat.chime, and with it the sound button of another
 *        OpenCode page and of a Claude Code page
 *   OG10 the page reloaded (Developer: Reload Webviews): the words left in its box are there from the first frame it is
 *        seen once it has painted, the box as tall on every such frame; with a Pasted text and a picture in the box but
 *        not sent, the Pasted text comes back as its card and the picture does not, as the draft keeps its Pasted text
 *        cards and nothing else (media/chat.js restorePastes, as Claude Code's panel keeps a draft's long pastes); and
 *        the file open beside the conversation, which the pill's × left out of the message, goes with it again
 *   OG11 the sidebar: a conversation opened from its home page, then another picked from its history list, each read
 *        from the first frame of the page the sidebar builds for it with the checks of lib/open-flash.js (the ones of
 *        what stays in place from its first paint on), and, once its log has rows, those rows keeping their place
 *   OG12 with agentTower.chat.runInBackground on, a conversation whose tab was closed while the conversation host ran its
 *        turn, and whose turn ended while the window reloaded, is opened from its id: the checks of lib/open-flash.js
 *        from the first frame of its page, as for the sidebar's
 * The frames read go into <out>/opencode-gaps/<part>.json. The settings changed, the tabs opened and the secondary side
 * bar are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const oc = require('./opencode-turns');
const common = require('./t3-replies-common');
const flash = require('./open-flash');
const L = require('./opencode-layout');
const room = require('./editor-room');
const paste = require('./t3-replies-paste');
const { VIEWS } = require('./sidebar');
const { pickModel } = require('./window');

const EDITOR = oc.EDITOR;
const SIDE_PARTS = { [VIEWS[0]]: '#workbench\\.parts\\.sidebar', [VIEWS[1]]: '#workbench\\.parts\\.auxiliarybar' };
/* How far from its end a log can be and still count as at its end, in pixels, and how far apart two places can be
   and still count as the same. */
const NEAR = 2;
const SAME = 0.5;
/* The widest message box content at which the row below the box goes onto two lines (chat.css). */
const NARROW_BOX = 400;
const FILLER = Array.from({ length: 50 }, (_, i) => `- Gap note ${i + 1}, a line to fill the log.`).join('\n');
/* A 32 by 32 blue PNG. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAKklEQVR4nGOQC3hGU8QwasGoBaMWjFowasGoBaMWjFowasGoBaMWDBULAM8dUEyZyFCeAAAAAElFTkSuQmCC';
const DRAFT = 'Words left in the box across a reload of the page,\nwritten on two lines.';
const BESIDE = 'gaps-beside.txt';
/* A permission request waiting on an edit, as the fake backend's first turn has one (chat/test/ui/fake-conversation.js). */
const asking = (n) => [
  { type: 'toolCall', id: `og-e${n}`, name: 'edit_file', input: { path: `gaps-${n}.js`, old_string: 'a - b', new_string: 'a + b' } },
  { type: 'permission', requestId: `og-perm-${n}`, toolId: `og-e${n}`,
    request: { kind: 'edit', tool: 'edit_file', summary: `Edit gaps-${n}.js`, path: `gaps-${n}.js`, diff: { path: `gaps-${n}.js`, before: 'module.exports = (a, b) => a - b;\n', after: 'module.exports = (a, b) => a + b;\n' } } },
  { type: 'toolResult', id: `og-e${n}`, content: `Edited gaps-${n}.js (1 replacement).`, isError: false },
];

/* In the page: the parts of the row under the message box, each [name, x, y, width, height], the row's inner edges, the
   send button and what composer-fit.js took. */
function toolsNow() {
  const tools = document.getElementById('tools');
  const body = document.body;
  if (!tools || !body) return null;
  const q = (n) => Math.round(n * 10) / 10;
  const n = (v) => parseFloat(v) || 0;
  const shown = (e) => {
    if (!e || e.hidden || !e.getClientRects().length) return false;
    const c = getComputedStyle(e);
    return c.display !== 'none' && c.visibility !== 'hidden' && e.getBoundingClientRect().width > 0;
  };
  const box = (e) => { const b = e.getBoundingClientRect(); return [q(b.left), q(b.top), q(b.width), q(b.height)]; };
  const parts = [...tools.children].filter((e) => !e.classList.contains('spacer') && shown(e) && !['absolute', 'fixed'].includes(getComputedStyle(e).position));
  const s = getComputedStyle(tools);
  const t = tools.getBoundingClientRect();
  const composer = document.getElementById('composer');
  const cs = composer ? getComputedStyle(composer) : null;
  const send = document.getElementById('send');
  return { t: Math.round(performance.now()), view: [innerWidth, innerHeight], seen: getComputedStyle(body).visibility !== 'hidden',
    inner: composer ? q(composer.clientWidth - n(cs.paddingLeft) - n(cs.paddingRight)) : 0,
    row: [q(t.left + n(s.borderLeftWidth) + n(s.paddingLeft)), q(t.right - n(s.borderRightWidth) - n(s.paddingRight))],
    parts: parts.map((e) => [e.id || e.classList[0] || e.tagName, ...box(e)]), send: shown(send) ? box(send) : null,
    lowered: tools.dataset.lowered || '', fit: tools.dataset.fit || '', narrow: getComputedStyle(tools, '::before').content !== 'none' };
}
/* What is out of place in the row of frame `s`: a part sticking out of the row or the page, two parts overlapping, the
   send button with a part below its line or after it on the same line. */
function rowProblems(s) {
  const bad = [];
  if (!s || s.error || !s.seen || !s.parts) return bad;
  const [left, right] = s.row;
  const end = (p) => p[1] + p[3];
  const mid = (p) => p[2] + p[4] / 2;
  for (const p of s.parts) {
    if (p[1] < left - SAME || end(p) > right + SAME) bad.push(`${p[0]} out of the row by ${Math.round(Math.max(left - p[1], end(p) - right) * 10) / 10}px`);
    else if (p[1] < -SAME || end(p) > s.view[0] + SAME) bad.push(`${p[0]} leaves the page`);
  }
  for (let i = 0; i < s.parts.length; i++) {
    for (let j = i + 1; j < s.parts.length; j++) {
      const a = s.parts[i], b = s.parts[j];
      const w = Math.min(end(a), end(b)) - Math.max(a[1], b[1]);
      const h = Math.min(a[2] + a[4], b[2] + b[4]) - Math.max(a[2], b[2]);
      if (w > SAME && h > SAME) bad.push(`${a[0]} over ${b[0]} by ${Math.round(w * 10) / 10}px`);
    }
  }
  if (!s.send) { bad.push('no send button'); return bad; }
  const [sx, sy, sw, sh] = s.send;
  const at = sy + sh / 2;
  /* The send button's part (its .send-group, with the mode) sits on a line of its own. */
  const holds = (p) => p[1] <= sx + SAME && end(p) >= sx + sw - SAME && p[2] <= sy + SAME && p[2] + p[4] >= sy + sh - SAME;
  const others = s.parts.filter((p) => !holds(p));
  const below = others.filter((p) => mid(p) - at > 8).map((p) => p[0]);
  if (below.length) bad.push(`the send button is on a line over ${below.join(', ')}`);
  const after = others.filter((p) => Math.abs(mid(p) - at) <= 8 && end(p) > sx + sw + SAME).map((p) => p[0]);
  if (after.length) bad.push(`the send button is not at its line's end: ${after.join(', ')} after it`);
  if (sx + sw > right + SAME) bad.push('the send button is out of the row');
  return bad;
}

/* In the page: the message box's words, their height and whether they scroll. */
function inputNow() {
  const i = document.getElementById('input');
  return { input: i && i.getClientRects().length ? [Math.round(i.getBoundingClientRect().height * 10) / 10, i.scrollHeight, i.clientHeight] : null };
}
/* In the page: the messages waiting at the end of the log (#queued), their box and their words. */
function queuedNow() {
  const q = document.getElementById('queued');
  const vis = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
  const rows = q ? [...q.children].filter(vis) : [];
  const b = rows.length ? q.getBoundingClientRect() : null;
  const r = (v) => Math.round(v * 10) / 10;
  return { qn: rows.length, q: b ? [r(b.x), r(b.y), r(b.width), r(b.height)] : null, qWords: rows.map((x) => x.textContent.replace(/\s+/g, ' ').trim()).join(' | ') };
}
/* In the page: the log's last permission request, its height and what it says. */
function askNow() {
  const p = [...document.querySelectorAll('#log > .permission')].pop();
  if (!p || p.hidden || !p.getClientRects().length || getComputedStyle(p).display === 'none') return { ask: null };
  const b = p.getBoundingClientRect();
  return { ask: { h: Math.round(b.height * 10) / 10, settled: p.classList.contains('settled'), sig: `${p.className}|${p.textContent.replace(/\s+/g, ' ').trim()}` } };
}
/* In the page: the head of the thinking row marked data-gap-think, or of the log's last one: where it is on the page and
   in the log, its height, its words and whether the row is open. */
function thinkNow() {
  const log = document.getElementById('log');
  const d = document.querySelector('#log [data-gap-think]') || [...document.querySelectorAll('#log details.reasoning')].pop();
  const s = d && d.querySelector(':scope > summary');
  if (!log || !s || !s.getClientRects().length) return { think: null };
  const b = s.getBoundingClientRect();
  const r = (v) => Math.round(v * 10) / 10;
  return { think: { y: r(b.top), h: r(b.height), off: r(b.top - log.getBoundingClientRect().top + log.scrollTop),
    label: (s.querySelector('.label') || s).textContent.replace(/\s+/g, ' ').trim(), open: d.open } };
}
/* In the page: what is compared across a reload: whether the page is seen, the box's words and their height, what waits
   in the box to go with a message, the pill for the file open beside it, and the log's rows. */
function draftNow() {
  const body = document.body;
  const i = document.getElementById('input');
  const vis = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
  const pill = document.getElementById('ctxPill');
  const log = document.getElementById('log');
  const att = document.getElementById('attachments');
  return { t: performance.now(), seen: !!body && getComputedStyle(body).visibility !== 'hidden', value: i ? i.value : null,
    input: vis(i) ? Math.round(i.getBoundingClientRect().height * 10) / 10 : null, chips: att ? [...att.children].filter(vis).length : 0,
    pasted: att ? [...att.querySelectorAll('.att-pasted')].filter(vis).length : 0, images: att ? [...att.querySelectorAll('.att-image')].filter(vis).length : 0,
    pill: vis(pill) ? `${pill.className} ${pill.title}` : '', rows: log ? [...log.children].filter((n) => n.id !== 'status' && n.id !== 'queued' && vis(n)).length : -1,
    status: body ? body.dataset.status || '' : '' };
}
/* In the page: pastes a picture of the PNG `b64` into the message box, as from the clipboard. */
function pasteImage(b64) {
  const bytes = Uint8Array.from(atob(b64), (x) => x.charCodeAt(0));
  const dt = new DataTransfer();
  dt.items.add(new File([bytes], 'gaps-square.png', { type: 'image/png' }));
  const box = document.getElementById('input');
  box.focus();
  box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}

/* In the page: reads it with `read` now and on every animation frame from now on, into window.__gaps; with `post`, each
   frame once it has been drawn, from a task queued in the frame's callback, so that what is read is what was drawn.
   With `post` 'drawn', each frame after its layout and before it is painted, from the ResizeObserver of a 1px probe off
   the page whose width changes on each animation frame (as lib/jump-watch.js reads): after the page's own frame
   callbacks and observers, which keep a log at its end at that point, so that a row that comes on a frame is read with
   the log as that frame draws it. Each such reading also has `early`, how far the log was from its end at the start of
   the frame's callbacks, which is where a frame read without `post` is taken. */
function startWatch([src, arg, post]) {
  const read = new Function(`return (${src})`)();
  const S = window.__gaps = { samples: [], stop: false };
  let early = null;
  const take = () => {
    let v;
    try { v = read(arg); } catch (e) { v = { error: String((e && e.message) || e) }; }
    if (post === 'drawn' && v && typeof v === 'object') v.early = early;
    S.samples.push(v);
  };
  if (post === 'drawn') {
    const log = document.getElementById('log');
    const probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'position:fixed;left:-20px;top:0;width:1px;height:1px;pointer-events:none;visibility:hidden';
    document.documentElement.append(probe);
    const ro = new ResizeObserver(() => { if (!S.stop) take(); });
    ro.observe(probe);
    let w = 1;
    const flip = () => {
      if (S.stop || S.samples.length >= 6000) { ro.disconnect(); probe.remove(); return; }
      early = log ? Math.round(log.scrollHeight - log.scrollTop - log.clientHeight) : null;
      w = 3 - w;
      probe.style.width = `${w}px`;
      requestAnimationFrame(flip);
    };
    requestAnimationFrame(flip);
    return true;
  }
  const ch = post ? new MessageChannel() : null;
  if (ch) ch.port1.onmessage = take;
  const tick = () => {
    if (ch) ch.port2.postMessage(0); else take();
    if (S.samples.length < 6000 && !S.stop) requestAnimationFrame(tick);
  };
  tick();
  return true;
}
/* lib/opencode-layout.js's partsNow reader, with the fields `extra` reads added. */
const withParts = (extra) => `(arg) => Object.assign((${String(L.partsNow)})(arg), (${String(extra)})(arg))`;

/* The frames of `samples` with something out of place in them, as lib/opencode-layout.js finds them. A row under the foot
   counts only where the frame before or after has it too: a page read on the frame a change lands can be a frame behind. */
function flowOf(samples) {
  const all = samples.map((s) => ({ t: s.t, bad: L.flowProblems(s) }));
  const cut = (x) => !!x && x.bad.some((b) => /under the foot/.test(b));
  return all.map((x, i) => ({ t: x.t, bad: x.bad.filter((b) => !/under the foot/.test(b) || cut(all[i - 1]) || cut(all[i + 1])) })).filter((x) => x.bad.length);
}
/* The runs of frames among `samples` with the log more than NEAR pixels off its end: [time of the first frame, frame
   count, largest distance]. */
function offRuns(samples) {
  const runs = [];
  let at = null;
  for (const s of samples) {
    if (s && typeof s.end === 'number' && s.end > NEAR) { if (!at) runs.push(at = [s.t, 0, s.end]); at[1]++; at[2] = Math.max(at[2], s.end); } else at = null;
  }
  return runs;
}
const seenOff = (samples) => offRuns(samples).filter(([, n]) => n >= 2);
const lastOf = (samples) => samples.filter((s) => s && !s.error).pop() || null;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const spread = (xs) => (xs.length ? Math.max(...xs) - Math.min(...xs) : 0);

/* t: { page, call, ext, check, shot, until, sleep, frameWith, reload, chatHome, chatUris, front, folder, root, out } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, front, folder, chatHome } = t;
  const { setting } = require('./window').helpers(call);
  const out = path.join(t.out, 'opencode-gaps');
  fs.mkdirSync(out, { recursive: true });
  const keep = (name, data) => { try { fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify(data, null, 1)); } catch (_) { /* the checks say what they saw */ } };
  const away = () => page.mouse.move(2, 450).catch(() => {});
  /* Runs `body`, one part of the step; a part that throws fails its own check and the next part still runs. */
  const part = async (what, body) => {
    try { await body(); } catch (e) { check(false, `${what} runs to its end`, (e && e.stack) || String(e)); }
  };
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const gone = (id) => until(async () => (((await tabs()) || []).some((x) => x.id === id) ? null : true), 15000);
  const show = (id) => front(`agenttowerchat-session:/${id}`);
  const openIt = (id) => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id);
  const pageOf = (id, ms = 30000) => until(async () => {
    for (const f of page.frames()) {
      try { if (await f.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x && !!document.body.dataset.status, id)) return f; } catch (_) { /* not ready */ }
    }
    return null;
  }, ms);
  const reloaded = async () => { await t.reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const toEnd = async (f) => { await f.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; l.dispatchEvent(new Event('scroll')); }); await sleep(400); };
  const rawGlobal = (key) => call('const i = vscode.workspace.getConfiguration().inspect(arg); return i && i.globalValue !== undefined ? i.globalValue : null;', key);
  /* A setting's values in the user, workspace and folder settings, null where it has none. */
  const OC_MODEL = 'agentTower.chat.openCodeNewConversationModel';
  const valuesOf = (key) => call('const i = vscode.workspace.getConfiguration().inspect(arg); return i ? [i.globalValue, i.workspaceValue, i.workspaceFolderValue].map((v) => (v === undefined ? null : v)) : null;', key);
  const watch = (f, src, arg = {}, post = false) => f.evaluate(startWatch, [src, arg, post]);
  const stopWatch = (f) => f.evaluate(async () => {
    const S = window.__gaps;
    if (!S) return [];
    S.stop = true;
    await new Promise((r) => setTimeout(r, 50));
    return S.samples;
  }).then((s) => (s || []).filter((x) => x && !x.error)).catch(() => []);
  const now = (f) => f.evaluate(() => Math.round(performance.now()));
  /* One more OpenCode conversation in a tab beside the ones open, as lib/opencode-turns.js gives one but without
     closing the other tabs: { id, f, play, ended }, or null. */
  const newTab = async () => {
    const known = ((await tabs()) || []).map((z) => z.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");');
    const id = await until(async () => { const z = ((await tabs()) || []).find((w) => w.active && !known.includes(w.id)); return z ? z.id : null; }, 30000);
    if (!check(!!id, 'New Conversation opens one more tab', await tabs())) return null;
    const o = { id, f: await pageOf(id) };
    o.play = async (steps, done, words) => {
      await o.f.fill('#input', `${words}\nPlay: ${JSON.stringify(done ? [...steps, { type: 'text', delta: done }] : steps)}`);
      await o.f.press('#input', 'Enter');
    };
    o.ended = (last, ms = 60000) => until(() => o.f.evaluate((w) => (document.body.dataset.status === 'idle' && document.getElementById('log').textContent.includes(w)) || null, last).catch(() => null), ms);
    return o;
  };
  /* Reads the page that `go()` builds with the reader `src`, finding it as the frame where `test(arg)` holds, from the
     first frame a script reaches until `shown(last)` has held for `after` ms, or `ms` went by: { f, samples, paint, opened }. The
     pages from before are marked, so that only a new one is read. */
  const recordNew = async (test, arg, go, src, readArg, shown, { ms = 60000, after = 1500 } = {}) => {
    const before = new Set(page.frames());
    for (const f of before) await f.evaluate(() => { window.__gapsBefore = true; }).catch(() => {});
    const t0 = Date.now();
    let found = null;
    /* A frame that is new, or has loaded a document since, is tried at once and then on every turn; each of the
       window's other frames, which may hold a page rebuilt in place, on every tenth turn: a turn over every frame of
       the window takes long enough on a slower machine for the new page to have drawn its messages before it is
       reached. */
    const fresh = new Set();
    const tryFrame = async (f) => {
      if (found) return;
      try { if (await f.evaluate(test, arg)) found = found || f; } catch (_) { /* not ready, or gone */ }
    };
    const came = (f) => { fresh.add(f); tryFrame(f); };
    page.on('frameattached', came);
    page.on('framenavigated', came);
    const finder = (async () => {
      for (let turn = 0; !found && Date.now() - t0 < ms; turn++) {
        const all = page.frames();
        const these = turn % 10 === 0 ? all : all.filter((f) => fresh.has(f) || !before.has(f));
        for (const f of these) { if (found) break; await tryFrame(f); }
        if (!found) await sleep(5);
      }
    })();
    const opened = Promise.resolve().then(go).catch((e) => ({ error: String((e && e.message) || e) }));
    try { await finder; } finally { page.off('frameattached', came); page.off('framenavigated', came); }
    if (found) await found.evaluate(startWatch, [src, readArg, false]).catch(() => {});
    let at = 0;
    while (found && Date.now() - t0 < ms) {
      const l = await found.evaluate(() => { const S = window.__gaps; return S && S.samples[S.samples.length - 1]; }).catch(() => null);
      if (l && shown(l)) { if (!at) at = Date.now(); else if (Date.now() - at >= after) break; } else at = 0;
      await sleep(50);
    }
    const paint = found ? await found.evaluate(() => performance.getEntriesByType('paint').map((e) => [e.name, e.startTime])).catch(() => []) : [];
    const samples = found ? await stopWatch(found) : [];
    return { f: found, samples, paint, opened: await opened };
  };
  /* The test recordNew() uses to find a new page of conversation `x`. */
  const newPageOf = (x) => !window.__gapsBefore && !!document.body && document.body.dataset.conversation === x && !!document.getElementById('log');
  const opensShown = (l) => l.rows > 0 && l.seen && !l.opening;
  /* Timeline `tl` from the page's first paint on (performance's first-paint): what the screen shows of it. A page's
     script can run frames before the browser presents any, while it holds its first paint for the page's scripts, and
     those frames are not seen whatever the body's visibility says. */
  const onScreen = (tl) => {
    const painted = (tl.paint.find(([n]) => n === 'first-paint') || [])[1];
    const before = tl.samples.filter((x) => x.seen && (painted === undefined || x.t < painted));
    if (before.length) console.log(`  note  opencode-gaps: ${before.length} frames seen before the first paint at ${painted} ms are left out, the first ${JSON.stringify({ t: Math.round(before[0].t), head: before[0].head, middle: before[0].middle, foot: before[0].foot, tools: before[0].tools.length })}`);
    return { ...tl, samples: painted === undefined ? [] : tl.samples.filter((x) => x.t >= painted) };
  };
  /* For timeline `tl` of a page read with lib/open-flash.js's reader: what it shows once it has painted before its log
     has rows, and the check that the header, log and foot then stay put. */
  const rowsStay = (kind, tl) => {
    const painted = (tl.paint.find(([n]) => n === 'first-paint') || [])[1];
    const seen = tl.samples.filter((x) => x.seen && painted !== undefined && x.t >= painted);
    const empty = seen.filter((x) => x.rows <= 0);
    const full = seen.filter((x) => x.rows > 0);
    const last = lastOf(full);
    const where = (r) => (r ? [r[0], r[1], r[3]] : null);
    const moved = full.filter((x) => !same(where(x.head), where(last.head)) || !same(where(x.foot), where(last.foot)) || !same(where(x.middle), where(last.middle)));
    console.log(`  note  opencode-gaps ${kind}: painted at ${painted} ms; ${empty.length} frames painted before the log has rows${empty.length ? `, from ${Math.round(empty[0].t)} to ${Math.round(empty[empty.length - 1].t)} ms, the header ${JSON.stringify(empty[0].head)}, the log ${JSON.stringify(empty[0].middle)}` : ''}; with rows from ${full.length ? Math.round(full[0].t) : '-'} ms the header ${last ? JSON.stringify(last.head) : '-'}, the log ${last ? JSON.stringify(last.middle) : '-'}`);
    check(full.length > 0 && !moved.length, `${kind}: once its log has rows, its header, log and foot keep their place and size`, { moved: moved.slice(0, 2), last: last && { head: last.head, middle: last.middle, foot: last.foot } });
  };
  const modelOf = (f) => f.evaluate(() => document.getElementById('model').dataset.current || '');
  const closeMenu = async (f) => {
    await f.press('#modelMenu .model-filter', 'Escape').catch(() => {});
    if (!(await until(() => f.evaluate(() => document.getElementById('modelMenu').hidden || null).catch(() => null), 3000))) await f.click('#model').catch(() => {});
  };
  const openMenu = async (f) => {
    if (await f.evaluate(() => document.getElementById('modelMenu').hidden)) await f.click('#model');
    return until(() => f.evaluate(() => !document.getElementById('modelMenu').hidden || null).catch(() => null), 5000);
  };
  /* The effort the model menu marks as in use and the ones it offers, and what the model's button says of it. */
  const effortOf = async (f) => {
    await openMenu(f);
    await f.waitForSelector('#modelMenu .effort-step', { state: 'attached', timeout: 10000 }).catch(() => {});
    const e = await f.evaluate(() => {
      const steps = [...document.querySelectorAll('#modelMenu .effort-step')];
      const on = steps.find((b) => b.classList.contains('current'));
      const pill = document.querySelector('#model .model-effort');
      return { step: on ? on.dataset.effort : '', steps: steps.map((b) => b.dataset.effort), pill: pill ? pill.textContent.trim() : '' };
    });
    await closeMenu(f);
    return e;
  };

  const was = { chime: await rawGlobal('agentTower.chat.chime'), background: await rawGlobal('agentTower.chat.runInBackground') };
  const titles = {};
  let a = null;
  let b = null;
  let claude = null;
  try {
    a = await oc.open(t);
    if (!a) return;
    await a.play([{ type: 'text', delta: FILLER }], 'The gap notes are listed.', 'List the gap notes.');
    check(!!(await a.ended('The gap notes are listed.')), 'a first turn fills the log past its view', await a.state().catch(() => null));
    const A = a.id;
    /* How the conversation's row in the sidebar's lists begins: its title is the message's words and the line after. */
    titles.A = 'List the gap notes.';

    // OG1. The row under the box, frame by frame, as the chat narrows and widens across the width where the row wraps.
    await part('OG1', async () => {
      await toEnd(a.f);
      const inset = await a.f.evaluate((w) => innerWidth - w, (await a.f.evaluate(toolsNow)).inner);
      const at = NARROW_BOX + inset;
      await watch(a.f, String(toolsNow), {}, true);
      const widths = [at + 160, at + 30, at + 4, at - 4, at - 40, at - 100, at - 4, at + 4, at + 30, at + 160];
      const laid = [];
      for (const px of widths) {
        const r = await room.widthTo(t, a.f, px);
        laid.push([px, r.width]);
        if (px === at - 40 && laid.filter(([w]) => w === px).length === 1) {
          await away();
          await shot('gaps-01-narrow-row', { features: ['row under the box across widths'], part: EDITOR,
            expect: `The OpenCode conversation in a group about ${px} pixels wide on the left, an empty group on the right. Under its message box two lines: the model's name on the upper one, the buttons with the mode and the round send button at the right end of the lower one; nothing on either line cut off at the box's edge or drawn over another button.` });
        }
      }
      await sleep(400);
      const s = (await stopWatch(a.f)).filter((x) => x.seen);
      keep('og1-row-by-width', { at, laid, samples: s });
      const bad = s.map((x) => ({ t: x.t, inner: x.inner, narrow: x.narrow, lowered: x.lowered, bad: rowProblems(x) })).filter((x) => x.bad.length);
      const sides = [...new Set(s.map((x) => x.narrow))];
      console.log(`  note  opencode-gaps: the row under the box read on ${s.length} frames drawn, the box's content ${NARROW_BOX}px at a page ${at}px wide, laid out to ${JSON.stringify(laid)}; ${bad.length} frames with a part out of place${bad.length ? `, the first ${JSON.stringify(bad[0])}` : ''}`);
      check(laid.every(([, w]) => w > 0) && sides.length === 2, 'the chat is laid out at each width, some on each side of the width at which the row under the box goes onto two lines', { laid, sides });
      check(s.length > 0 && !bad.length, "as the chat narrows and widens across that width, no drawn frame has a part of the row under the box out of place",
        { frames: s.length, count: bad.length, bad: bad.slice(0, 4) });
      await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;');
      await room.laidOut(t, a.f, async () => {}).catch(() => 0);
    });

    // OG2. The message box grows with its words, and is one line again once they are sent.
    await part('OG2', async () => {
      await a.f.fill('#input', '');
      await toEnd(a.f);
      const high = () => a.f.evaluate(inputNow).then((x) => (x.input ? x.input[0] : 0));
      const empty = await high();
      await watch(a.f, withParts(inputNow));
      const lines = Array.from({ length: 24 }, (_, i) => `Line ${i + 1} of a message that grows.`);
      const grew = [];
      for (let k = 1; k <= lines.length; k++) {
        await a.f.fill('#input', lines.slice(0, k).join('\n'));
        await sleep(120);
        grew.push(await high());
      }
      const most = await a.f.evaluate(() => Math.round((innerHeight * 0.36 + 22) * 10) / 10);
      const full = await a.f.evaluate(inputNow);
      const SIX = [...lines.slice(0, 5), 'Play: [{"type":"text","delta":"The pasted lines are read."}]'].join('\n');
      await a.f.fill('#input', SIX);
      await sleep(200);
      const typed = await high();
      await a.f.fill('#input', '');
      await sleep(300);
      const cleared = await high();
      await a.f.focus('#input');
      await page.keyboard.insertText(SIX);
      await sleep(300);
      const pasted = await high();
      await a.f.press('#input', 'Enter');
      const ended = await a.ended('The pasted lines are read.');
      await sleep(800);
      const sent = await high();
      const s = await stopWatch(a.f);
      keep('og2-box-grows', { empty, grew, most, typed, pasted, sent, samples: s });
      const steps = grew.slice(1).map((h, i) => h - grew[i]);
      console.log(`  note  opencode-gaps: the box ${empty}px empty, ${JSON.stringify(grew)} with 1 to 24 lines, ${most}px at most; six lines typed ${typed}px, pasted ${pasted}px; sent ${sent}px`);
      check(grew[1] > grew[0] + SAME && steps.every((d) => d >= -SAME) && Math.abs(Math.max(...grew) - most) <= 1 && !!full.input && full.input[1] > full.input[2] + 1,
        "the message box grows a line at a time as words are added, up to 36% of the page's height plus its padding; past that the text scrolls", { grew, most, full: full.input });
      check(Math.abs(pasted - typed) <= SAME && Math.abs(cleared - empty) <= SAME, 'six lines pasted make the box as tall as the same six lines typed, and once its words are cleared it is one line again', { typed, pasted, empty, cleared });
      check(!!ended && Math.abs(sent - empty) <= SAME, 'once the six lines are sent the box is one line again', { empty, sent });
      check(s.length > 0 && !seenOff(s).length, `as the box grows and shrinks, the log stays within ${NEAR}px of its end, never off it for two frames in a row`, offRuns(s).slice(0, 5));
      check(!flowOf(s).length, 'nothing overlaps or leaves the page while the box grows and shrinks', flowOf(s).slice(0, 3));
    });

    // OG3. A message sent while a turn runs waits at the end of the log.
    await part('OG3', async () => {
      await toEnd(a.f);
      await watch(a.f, withParts(queuedNow));
      const slow = Array.from({ length: 20 }, (_, i) => [{ type: 'text', delta: `Word ${i + 1} of a slow reply. `, replyId: 'msg_og3' }, { wait: 250 }]).flat();
      await a.play(slow, null, 'Reply slowly.');
      await until(() => a.f.evaluate(() => (document.body.dataset.status !== 'idle' && /Word 2 of a slow reply/.test(document.getElementById('log').textContent)) || null).catch(() => null), 15000);
      await a.play([{ type: 'text', delta: 'The waiting message is answered.' }], null, 'A message sent while a turn runs.');
      const waiting = await until(() => a.f.evaluate(() => { const q = document.getElementById('queued'); return q && q.children.length && /A message sent while a turn runs/.test(q.textContent) ? true : null; }).catch(() => null), 10000);
      if (waiting) {
        await away();
        await shot('gaps-02-waiting', { features: ['message waiting at the log end'], part: EDITOR,
          expect: 'An OpenCode conversation at its end while a reply streams in: the reply\'s "Word 1 of a slow reply. Word 2 …", then under it, at the end of the log, the message "A message sent while a turn runs." with its "Play: […]" line in a box of its own marked Queued, above the message box, nothing cut off or overlapping between them.' });
      }
      const ended = await a.ended('The waiting message is answered.');
      await sleep(800);
      const s = await stopWatch(a.f);
      keep('og3-waiting', s);
      const held = s.filter((x) => x.qn > 0 && x.q);
      const heights = {};
      for (const x of held) (heights[x.qWords] = heights[x.qWords] || new Set()).add(x.q[3]);
      const changed = Object.entries(heights).filter(([, hs]) => hs.size > 1).map(([w, hs]) => [w.slice(0, 80), [...hs]]);
      const top = (x) => Math.min(...[x.note, x.plan, x.box].filter(Boolean).map((r) => r[1]));
      const under = held.filter((x) => typeof x.end === 'number' && x.end <= NEAR && x.q[1] + x.q[3] > top(x) + SAME);
      const underTwice = under.filter((x) => under.some((y) => y !== x && Math.abs(s.indexOf(y) - s.indexOf(x)) === 1));
      check(!!waiting && held.length > 0 && !changed.length, 'a message sent while a turn runs waits at the end of the log, at the same height on every frame while its words do not change', { frames: held.length, changed });
      check(!underTwice.length, 'the waiting message stays above the message box, never below it for two frames in a row while the log is at its end', underTwice.slice(0, 2).map((x) => ({ t: x.t, q: x.q, box: x.box })));
      check(!!ended && !seenOff(s).length && lastOf(s).end <= NEAR, `the log stays within ${NEAR}px of its end while the message waits, and through its own turn`, { off: offRuns(s).slice(0, 5), last: lastOf(s) && lastOf(s).end });
      check(!flowOf(s).length, 'nothing overlaps or leaves the page while the message waits', flowOf(s).slice(0, 3));
    });

    // OG4. A permission request at the end of the log, answered with Yes.
    await part('OG4', async () => {
      await toEnd(a.f);
      /* Read as each frame draws it: the call's row and the request's card can come on two frames in a row, and a frame
         read at the start of its callbacks has each new row before the page keeps the log at its end on that frame. */
      await watch(a.f, withParts(askNow), {}, 'drawn');
      await a.play(asking('og4'), 'The edit is made.', 'Ask to edit at the end of the log.');
      const yes = await until(() => a.f.$('#log .permission:not(.settled) button[data-decision="allowOnce"]'), 15000);
      await sleep(1500);
      const clickAt = await now(a.f);
      if (yes) await yes.click();
      const ended = await a.ended('The edit is made.');
      await sleep(1000);
      const s = await stopWatch(a.f);
      keep('og4-request', { clickAt, samples: s });
      const asked = s.filter((x) => x.ask && !x.ask.settled && x.t < clickAt);
      const heights = {};
      for (const x of asked) (heights[x.ask.sig] = heights[x.ask.sig] || new Set()).add(x.ask.h);
      const changed = Object.entries(heights).filter(([, hs]) => hs.size > 1).map(([w, hs]) => [w.slice(0, 120), [...hs]]);
      const before = s.filter((x) => x.t < clickAt);
      const after = s.filter((x) => x.t >= clickAt);
      console.log(`  note  opencode-gaps: the request's card ${JSON.stringify(Object.values(heights).map((hs) => [...hs]))}px high over ${asked.length} frames; after Yes the log ${JSON.stringify(after.map((x) => x.end).filter((e, i, l) => i === 0 || e !== l[i - 1]).slice(0, 12))}px from its end`);
      console.log(`  note  opencode-gaps: while the request comes, read at the start of each frame's callbacks the log was off its end ${JSON.stringify(offRuns(before.map((x) => ({ t: x.t, end: x.early }))).slice(0, 5))}, read as each frame draws it ${JSON.stringify(offRuns(before).slice(0, 5))}`);
      check(!!yes && asked.length > 0 && !changed.length, "a permission request coming to a log at its end keeps its card's height on every frame while what it says stays the same", { frames: asked.length, changed });
      check(before.length > 0 && !seenOff(before).length, `while it waits, the log at its end stays within ${NEAR}px of it`, offRuns(before).slice(0, 5));
      check(!!ended && after.length > 0 && !seenOff(after).length && lastOf(after).end <= NEAR, `once it is answered with Yes, the log stays within ${NEAR}px of its end, on no two frames in a row off it`,
        { off: offRuns(after).slice(0, 5), last: lastOf(after) && lastOf(after).end });
      check(!flowOf(s).length, 'nothing overlaps or leaves the page while the request waits and after it is answered', flowOf(s).slice(0, 3));
    });

    // OG5. A thinking row: where its head is while its label changes and while a click opens and closes it.
    await part('OG5', async () => {
      await toEnd(a.f);
      await watch(a.f, withParts(thinkNow));
      const thought = Array.from({ length: 8 }, (_, i) => [{ type: 'reasoning', delta: `Thought ${i + 1} about the gaps. `, replyId: 'og5-think' }, { wait: 200 }]).flat();
      await a.play([...thought, { wait: 1200 }, { type: 'text', delta: 'The thinking row is done.', replyId: 'og5-reply' }], null, 'Think, then answer.');
      const ended = await a.ended('The thinking row is done.');
      await sleep(800);
      const s1 = await stopWatch(a.f);
      const heads = s1.filter((x) => x.think);
      const labels = [...new Set(heads.map((x) => x.think.label))];
      const offs = heads.map((x) => x.think.off);
      keep('og5-thinking', s1);
      console.log(`  note  opencode-gaps: the thinking row's head showed ${JSON.stringify(labels)}, at ${JSON.stringify([...new Set(offs)])}px in the log`);
      check(!!ended && labels.some((w) => /^Thinking/.test(w)) && labels.some((w) => /^Thought/.test(w)) && spread(offs) <= SAME && spread(heads.map((x) => x.think.h)) <= SAME,
        "a thinking row's head keeps its place and height in the log on every frame as its label changes from Thinking… to the thinking time", { labels, offs: [...new Set(offs)], heights: [...new Set(heads.map((x) => x.think.h))] });

      await a.f.evaluate(() => { const d = [...document.querySelectorAll('#log details.reasoning')].pop(); if (d) d.setAttribute('data-gap-think', ''); });
      await toEnd(a.f);
      await watch(a.f, withParts(thinkNow));
      await sleep(300);
      const before = await a.f.evaluate(thinkNow);
      await a.f.click('#log [data-gap-think] > summary');
      await sleep(800);
      const turned = await a.f.evaluate(thinkNow);
      await a.f.click('#log [data-gap-think] > summary');
      await sleep(800);
      const back = await a.f.evaluate(thinkNow);
      const s2 = await stopWatch(a.f);
      keep('og5-thinking-clicked', { before, turned, back, samples: s2 });
      const moved = before.think ? s2.filter((x) => x.think && Math.abs(x.think.y - before.think.y) > SAME) : [];
      check(!!before.think && !!turned.think && !!back.think && turned.think.open !== before.think.open && back.think.open === before.think.open && !moved.length,
        'a thinking row opened with a click and closed with another keeps its head where it was, under the pointer, on every frame', { before: before.think, turned: turned.think, back: back.think, moved: moved.slice(0, 3).map((x) => ({ t: x.t, think: x.think })) });
      check(!flowOf(s2).length, 'nothing overlaps or leaves the page as the thinking row opens and closes', flowOf(s2).slice(0, 3));
      await a.f.evaluate(() => { const d = document.querySelector('#log [data-gap-think]'); if (d) d.removeAttribute('data-gap-think'); });
    });

    // OG6. A log scrolled up with the wheel while a reply streams in.
    await part('OG6', async () => {
      await toEnd(a.f);
      await watch(a.f, String(L.partsNow));
      const lines = Array.from({ length: 24 }, (_, i) => [{ type: 'text', delta: `Streamed line ${i + 1} of a reply read from above.\n\n`, replyId: 'msg_og6' }, { wait: 200 }]).flat();
      await a.play(lines, null, 'Stream a reply to read from above.');
      await until(() => a.f.evaluate(() => (document.body.dataset.status !== 'idle' && /Streamed line 4 of/.test(document.getElementById('log').textContent)) || null).catch(() => null), 15000);
      await a.f.hover('#log');
      const before = await a.f.evaluate(L.partsNow, {});
      await page.mouse.wheel(0, -400);
      const wheelAt = await now(a.f);
      const ended = await a.ended('Streamed line 24 of a reply read from above.');
      await sleep(800);
      const s = await stopWatch(a.f);
      keep('og6-scrolled-up', { before, wheelAt, samples: s });
      const later = s.filter((x) => x.t >= wheelAt + 600);
      const tops = later.map((x) => x.top);
      console.log(`  note  opencode-gaps: scrolled up from ${before.top}px (${before.end}px from the end) to ${later.length ? later[0].top : '-'}px; after it the log's scroll is ${JSON.stringify([...new Set(tops)].slice(0, 8))}`);
      check(!!ended && before.end <= NEAR && later.length > 10 && later[0].top < before.top - 100,
        'a log at its end is scrolled up with the wheel while a reply streams into it', { before: { top: before.top, end: before.end }, after: later[0] && { top: later[0].top, end: later[0].end }, frames: later.length });
      check(later.length > 10 && spread(tops) <= 1 && later.every((x) => x.end > NEAR), 'as the reply goes on and ends, the log stays where it was scrolled to on every frame',
        { tops: [...new Set(tops)].slice(0, 8), back: later.filter((x) => x.end <= NEAR).slice(0, 2).map((x) => ({ t: x.t, top: x.top })) });
      await away();
      await toEnd(a.f);
    });

    // OG7. A model and an effort picked on one conversation's model button.
    await part('OG7', async () => {
      await show(A);
      a.f = await pageOf(A);
      /* The run's user settings set the model of new OpenCode conversations (run.js MODEL): taken out, so that a new
         one starts on the last one used. */
      const setBefore = await valuesOf(OC_MODEL);
      await setting(OC_MODEL, undefined);
      const m0 = await modelOf(a.f);
      const e0 = await effortOf(a.f);
      const m1 = m0 === 'fake/fake-large' ? 'fake/fake-small' : 'fake/fake-large';
      await pickModel(a.f, m1);
      const picked = await until(async () => ((await modelOf(a.f)) === m1 ? m1 : null), 15000);
      const e1 = e0.steps.find((x) => x !== e0.step && x !== 'default') || 'high';
      await openMenu(a.f);
      /* While the effort is OpenCode's Default the slider's knob sits on its first level (chat/media/effort-slider.js):
         a press there lands on the knob, and the slider takes the level under it. */
      await a.f.click(`#modelMenu .effort-step[data-effort="${e1}"]`, { force: true }).catch(() => {});
      await closeMenu(a.f);
      const effortPicked = await until(async () => { const e = await effortOf(a.f); return e.step === e1 ? e : null; }, 10000);
      await sleep(800);
      const setAfter = await valuesOf(OC_MODEL);
      b = await newTab();
      if (!b || !b.f) return;
      const mB0 = await modelOf(b.f);
      await b.play([{ type: 'text', delta: 'The second conversation is here.' }], null, 'Say that the second conversation is here.');
      await b.ended('The second conversation is here.');
      const mB = await modelOf(b.f);
      const eB = await effortOf(b.f);
      titles.B = 'Say that the second conversation is here.';
      await show(A);
      a.f = await pageOf(A);
      const mA = await modelOf(a.f);
      const eA = await effortOf(a.f);
      console.log(`  note  opencode-gaps: the first conversation went from ${m0} ${e0.step} to ${picked} ${effortPicked && effortPicked.step}; the next one has ${mB0} then ${mB} ${eB.step}; ${OC_MODEL} ${JSON.stringify(setBefore)} then ${JSON.stringify(setAfter)}`);
      check(picked === m1 && same(setAfter, [null, setBefore[1], setBefore[2]]),
        "a model picked on one OpenCode conversation's model button writes no setting", { m0, picked, setting: [setBefore, setAfter] });
      check(mB0 === m1 && mB === m1, 'a conversation started afterwards starts on the model picked, and keeps it through its first turn', { before: m0, picked: m1, next: [mB0, mB] });
      check(!!effortPicked && e0.steps.length > 1 && eB.step === e1, 'at the effort picked last with that model', { before: e0, picked: effortPicked, next: eB });
      check(mA === m1 && eA.step === e1, 'and the first conversation keeps the model and the effort picked on it', { model: mA, effort: eA });
      await setting(OC_MODEL, setBefore[0] === null ? undefined : setBefore[0]);
    });

    // OG8. A model's geographies unfolded in the model menu fold again once it is closed and opened.
    await part('OG8', async () => {
      const f = b && b.f ? b.f : a.f;
      if (b) await show(b.id);
      const rows = () => f.evaluate(() => {
        const m = document.getElementById('modelMenu');
        const vis = (r) => !r.closest('[hidden]') && r.getClientRects().length > 0;
        return { open: !m.hidden, multi: [...m.querySelectorAll('.model-row.multi')].filter(vis).map((r) => r.dataset.family), variants: [...m.querySelectorAll('.model-variant')].filter(vis).length };
      });
      await openMenu(f);
      const first = await until(async () => { const r = await rows(); return r.open && r.multi.length ? r : null; }, 10000);
      if (!check(!!first, 'the model menu has a model with more than one geography', await rows())) return;
      if (first.variants === 0) await f.click(`#modelMenu .model-row[data-family="${first.multi[0]}"]`);
      const unfolded = await until(async () => { const r = await rows(); return r.variants >= 2 ? r : null; }, 5000);
      await f.press('#modelMenu .model-filter', 'Escape');
      const closed = await until(async () => { const r = await rows(); return !r.open ? r : null; }, 5000);
      await f.click('#model');
      const again = await until(async () => { const r = await rows(); return r.open ? r : null; }, 5000);
      await sleep(300);
      const reopened = await rows();
      check(first.variants === 0 && !!unfolded && !!closed && !!again && reopened.variants >= 2,
        "geographies unfolded in the model menu are still unfolded after the menu is closed and opened on the same page, which keeps them in memory", { first, unfolded, closed, reopened });
      await closeMenu(f);
      /* The page reloaded: it records them nowhere. */
      const id = b && b.f ? b.id : A;
      for (const g of page.frames()) await g.evaluate(() => { window.__gapsBefore = true; }).catch(() => {});
      await call('await vscode.commands.executeCommand("workbench.action.webview.reloadWebviewAction"); return true;');
      const g = await until(async () => {
        for (const x of page.frames()) {
          try { if (await x.evaluate((k) => !window.__gapsBefore && !!document.getElementById('input') && document.body.dataset.conversation === k && document.body.dataset.status === 'idle', id)) return x; } catch (_) { /* not ready */ }
        }
        return null;
      }, 30000);
      if (b && b.f && g) b.f = g;
      if (!b && g) a.f = g;
      const fresh = g ? await (async () => {
        await openMenu(g);
        const r = await until(() => g.evaluate(() => {
          const m = document.getElementById('modelMenu');
          const vis = (x) => !x.closest('[hidden]') && x.getClientRects().length > 0;
          const multi = [...m.querySelectorAll('.model-row.multi')].filter(vis);
          return !m.hidden && multi.length ? { open: true, multi: multi.map((x) => x.dataset.family), variants: [...m.querySelectorAll('.model-variant')].filter(vis).length } : null;
        }).catch(() => null), 10000);
        await closeMenu(g);
        return r;
      })() : null;
      check(!!fresh && fresh.variants === 0, 'they are folded again after the page reloads', { reloaded: !!g, fresh });
    });

    // OG9. The sound button on one page turns the chime on or off for every page.
    await part('OG9', async () => {
      const sound = (f) => f.evaluate(() => { const s = document.getElementById('sound'); return s ? { pressed: s.getAttribute('aria-pressed'), shown: !s.hidden, muted: s.classList.contains('muted') } : null; }).catch(() => null);
      claude = await common.open(t, 'opencode-gaps');
      await show(A);
      a.f = await pageOf(A);
      const before = { page: await sound(a.f), setting: await rawGlobal('agentTower.chat.chime') };
      await a.f.click('#sound');
      const flipped = await until(async () => { const p = await sound(a.f); return p && p.pressed !== before.page.pressed ? p : null; }, 5000);
      const want = flipped ? flipped.pressed : null;
      const setNow = await until(async () => { const v = await rawGlobal('agentTower.chat.chime'); return v === (want === 'true') ? { v } : null; }, 5000);
      let other = null;
      if (b) {
        await show(b.id);
        b.f = await pageOf(b.id);
        other = (await until(async () => { const p = await sound(b.f); return p && p.pressed === want ? p : null; }, 5000)) || await sound(b.f);
      }
      let inClaude = null;
      if (claude) {
        await show(claude.id);
        await claude.again(15000);
        inClaude = claude.f ? (await until(async () => { const p = await sound(claude.f); return p && p.pressed === want ? p : null; }, 5000)) || await sound(claude.f) : null;
      }
      console.log(`  note  opencode-gaps: the sound button went from ${JSON.stringify(before)} to ${JSON.stringify(flipped)}; agentTower.chat.chime ${JSON.stringify(setNow)}; another OpenCode page ${JSON.stringify(other)}, a Claude Code page ${JSON.stringify(inClaude)}`);
      check(!!flipped && !!setNow, "the sound button of an OpenCode page toggles agentTower.chat.chime in the user settings", { before, flipped, setting: await rawGlobal('agentTower.chat.chime') });
      check(!!other && other.pressed === want, "and another OpenCode page's sound button follows", other);
      check(!claude || (!!inClaude && inClaude.pressed === want), "and a Claude Code page's sound button follows", inClaude);
      await show(A);
      a.f = await pageOf(A);
      await a.f.click('#sound');
      await until(async () => { const p = await sound(a.f); return p && p.pressed === before.page.pressed ? p : null; }, 5000);
      await setting('agentTower.chat.chime', before.setting === null ? undefined : before.setting);
      if (claude) { await claude.close(); claude = null; }
    });

    // OG10. The page reloaded with words, a Pasted text and a picture in its box, and the file beside left out.
    await part('OG10', async () => {
      await show(A);
      a.f = await pageOf(A);
      if ((await modelOf(a.f)) !== 'fake/fake-large') {
        await pickModel(a.f, 'fake/fake-large');
        await until(async () => ((await modelOf(a.f)) === 'fake/fake-large' ? true : null), 15000);
      }
      const file = path.join(folder, BESIDE);
      fs.writeFileSync(file, 'Notes beside the conversation.\n');
      await call('const d = await vscode.workspace.openTextDocument(vscode.Uri.file(arg)); await vscode.window.showTextDocument(d, { viewColumn: vscode.ViewColumn.Two, preserveFocus: false, preview: false }); return true;', file);
      await sleep(500);
      await show(A);
      a.f = await pageOf(A);
      const pill = () => a.f.evaluate(() => { const p = document.getElementById('ctxPill'); return p && !p.hidden && p.getClientRects().length ? `${p.className} ${p.title}` : ''; }).catch(() => '');
      const filePill = await until(async () => { const p = await pill(); return /ctx-file/.test(p) && p.includes(BESIDE) ? p : null; }, 10000);
      if (filePill) await a.f.click('#ctxDrop');
      const dropped = await until(async () => { const p = await pill(); return /\bdropped\b/.test(p) ? p : null; }, 5000);
      await a.f.fill('#input', DRAFT);
      await a.f.evaluate(paste.pasteInto, paste.PASTE);
      const carded = await until(() => a.f.evaluate(() => document.querySelectorAll('#attachments .att-pasted').length > 0 || null).catch(() => null), 10000);
      await a.f.evaluate(pasteImage, PNG);
      const imaged = await until(() => a.f.evaluate(() => document.querySelectorAll('#attachments .att-image').length > 0 || null).catch(() => null), 10000);
      /* The page saves the draft a moment after the last change. */
      await sleep(1200);
      const before = await a.f.evaluate(draftNow);
      const rec = await recordNew(newPageOf, A, () => call('await vscode.commands.executeCommand("workbench.action.webview.reloadWebviewAction"); return true;'),
        String(draftNow), {}, (l) => l.seen && l.rows > 0, { after: 2000 });
      keep('og10-reload', { before, paint: rec.paint, samples: rec.samples });
      /* What is on the screen: the frames of a page seen once it has painted (performance's first-paint). */
      const painted = (rec.paint.find(([n]) => n === 'first-paint') || [])[1];
      const seen = rec.samples.filter((x) => x.seen && painted !== undefined && x.t >= painted);
      const values = [...new Set(seen.map((x) => x.value))];
      const heights = [...new Set(seen.map((x) => x.input))];
      console.log(`  note  opencode-gaps: before the reload the box held ${JSON.stringify(before.value)} with ${before.chips} things to go with it; the new page read on ${rec.samples.length} frames, seen on ${seen.length}, its box ${JSON.stringify(values)} ${JSON.stringify(heights)}px high`);
      check(!!rec.f && seen.length > 0, 'the reloaded page is read from its first frame', { found: !!rec.f, frames: rec.samples.length, painted, opened: rec.opened });
      const filled = seen.find((x) => x.value === DRAFT);
      check(seen.length > 0 && values.length === 1 && values[0] === DRAFT && heights.length === 1, 'the draft is in the box from the first frame the page is seen after painting, and the box keeps the same height on every such frame',
        { painted, values, heights, first: seen[0], seenBefore: rec.samples.filter((x) => x.seen).length - seen.length, filled: filled && { t: filled.t, input: filled.input, rows: filled.rows, status: filled.status }, emptyFrames: seen.filter((x) => x.value !== DRAFT).length });
      if (rec.f) a.f = rec.f;
      const pillBack = await until(async () => { const p = await pill(); return /ctx-file/.test(p) && p.includes(BESIDE) && !/\bdropped\b/.test(p) ? p : null; }, 10000);
      const last = lastOf(seen);
      check(!!carded && !!imaged && before.pasted === 1 && before.images === 1 && !!last && last.pasted === 1 && last.images === 0 && last.chips === 1,
        'with a Pasted text and a picture in the box but not sent, the page reloaded brings back the Pasted text as its card and not the picture',
        { before: before && { chips: before.chips, pasted: before.pasted, images: before.images }, after: last && { chips: last.chips, pasted: last.pasted, images: last.images } });
      check(!!dropped && !!pillBack, "the file open beside the conversation, which the pill's × left out of the message, goes with it again once the page reloads", { filePill, dropped, after: pillBack || await pill() });
      await a.f.fill('#input', '').catch(() => {});
      await call(`const u = vscode.Uri.file(arg).toString();
        await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.toString() === u));
        await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;`, file).catch(() => {});
    });

    // OG11. The sidebar: a conversation opened from its home page, then another picked from its history list.
    await part('OG11', async () => {
      const where = await ext('return api.test.sidebar();').catch(() => null);
      const sidePart = SIDE_PARTS[(where || {}).viewId] || null;
      if (!check(!!sidePart, 'the chat pages have a sidebar view', where)) return;
      for (const id of [A, b && b.id].filter(Boolean)) { await closeTab(id); await gone(id); }
      try {
        await call('await vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation"); return true;').catch(() => {});
        await call(`await vscode.commands.executeCommand("${where.viewId}.focus"); return true;`).catch(() => {});
        const home = await until(async () => {
          for (const f of page.frames()) {
            try { if (await f.evaluate((w) => !!document.getElementById('homeInput') && [...document.querySelectorAll('.home-row')].some((r) => r.textContent.includes(w)), titles.A)) return f; } catch (_) { /* not ready */ }
          }
          return null;
        }, 20000);
        if (!check(!!home && !!titles.A, "the sidebar's home page lists the first conversation", { title: titles.A })) return;
        const row = home.locator('.home-row', { hasText: titles.A }).first();
        const one = await recordNew(newPageOf, A, () => row.click(), String(flash.readNow), null, opensShown);
        const tl1 = { found: one.f ? 1 : null, opened: one.opened, paint: one.paint, samples: one.samples };
        keep('og11-from-home', tl1);
        console.log(`  note  opencode-gaps ${flash.summary('sidebar from its home page', { ...tl1, origin: 0, frames: [] })}`);
        rowsStay('sidebar, opened from its home page', tl1);
        check(((await ext('return api.test.sidebar();')) || {}).current === A, 'a click on its row shows it in the sidebar', await ext('return api.test.sidebar();').catch(() => null));
        flash.judge(check, 'sidebar, opened from its home page', tl1);
        flash.judgeSteady(check, 'sidebar, opened from its home page', onScreen(tl1));
        if (!one.f || !b || !titles.B) return;
        await call('await vscode.commands.executeCommand("agentTower.chat.showHistory"); return true;').catch(() => {});
        const listed = await until(async () => {
          for (const f of page.frames()) {
            try {
              const r = f.locator('.hl-root:not([hidden]) .hl-list > *', { hasText: titles.B }).first();
              if ((await r.count()) && (await r.isVisible())) return r;
            } catch (_) { /* not ready */ }
          }
          return null;
        }, 10000);
        if (!check(!!listed, "the sidebar's history list has the second conversation", { title: titles.B })) return;
        const two = await recordNew(newPageOf, b.id, () => listed.click(), String(flash.readNow), null, opensShown);
        const tl2 = { found: two.f ? 1 : null, opened: two.opened, paint: two.paint, samples: two.samples };
        keep('og11-switched', tl2);
        console.log(`  note  opencode-gaps ${flash.summary('sidebar switched to another', { ...tl2, origin: 0, frames: [] })}`);
        rowsStay('sidebar, switched to another conversation', tl2);
        check(((await ext('return api.test.sidebar();')) || {}).current === b.id, 'a click on its row in the history list shows it in the sidebar in place of the first', await ext('return api.test.sidebar();').catch(() => null));
        flash.judge(check, 'sidebar, switched to another conversation', tl2);
        flash.judgeSteady(check, 'sidebar, switched to another conversation', onScreen(tl2));
        await away();
        await shot('gaps-03-sidebar-switched', { features: ['sidebar switched to another conversation'], part: sidePart,
          expect: `The side bar shows the chat page of the conversation whose title begins "${titles.B}": its message "Say that the second conversation is here." and the reply "The second conversation is here.", and the message box at the bottom; no history list over it and no empty page with a wordmark.` });
      } finally {
        await call('await vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation"); return true;').catch(() => {});
      }
    });
  } finally {
    if (claude) await claude.close().catch(() => {});
    for (const id of [a && a.id, b && b.id].filter(Boolean)) await closeTab(id);
    await setting('agentTower.chat.chime', was.chime === null ? undefined : was.chime).catch(() => {});
  }

  // OG12. A conversation whose turn ends in the conversation host while the window reloads, opened from its id.
  await part('OG12', async () => {
    try {
      await setting('agentTower.chat.runInBackground', true);
      await reloaded();
      check(await ext('return api.test.usesHost();') === true, 'with agentTower.chat.runInBackground on, the chat pages use the conversation host');
      const h = await oc.open(t);
      if (!h) return;
      await h.play([{ type: 'text', delta: 'Working through the reload.' }, { wait: 6000 }, { type: 'text', delta: 'Done through the reload.' }], null, 'Work through a reload of the window.');
      await until(() => h.f.evaluate(() => /Working through the reload/.test(document.getElementById('log').textContent) || null).catch(() => null), 15000);
      await closeTab(h.id);
      await gone(h.id);
      await reloaded();
      /* The fake backend keeps each session's events in its record as they come, in the conversation host too. */
      const ended = await until(() => {
        try {
          const s = JSON.parse(fs.readFileSync(path.join(chatHome, 'fake-backend.json'), 'utf8')).sessions[h.id];
          const at = s ? s.events.findIndex((e) => e && e.type === 'text' && /Done through the reload/.test(e.delta || '')) : -1;
          return at >= 0 && s.events.slice(at).some((e) => e && e.type === 'turnEnd') ? true : null;
        } catch (_) { return null; }
      }, 60000);
      check(!!ended, 'the turn ends in the conversation host while no page shows it, across the reload of the window');
      await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
      const rec = await recordNew(newPageOf, h.id, () => openIt(h.id), String(flash.readNow), null, opensShown);
      const tl = { found: rec.f ? 1 : null, opened: rec.opened, paint: rec.paint, samples: rec.samples };
      keep('og12-host-reload', tl);
      console.log(`  note  opencode-gaps ${flash.summary('host after a reload', { ...tl, origin: 0, frames: [] })}`);
      flash.judge(check, 'opened from the conversation host after a reload', tl);
      flash.judgeSteady(check, 'opened from the conversation host after a reload', onScreen(tl));
      const words = rec.f ? await rec.f.evaluate(() => document.getElementById('log').textContent).catch(() => '') : '';
      check(/Done through the reload/.test(words), 'the page shows the reply the turn ended with while the window reloaded', words.slice(-200));
      await closeTab(h.id);
    } finally {
      await setting('agentTower.chat.runInBackground', was.background === null ? undefined : was.background);
      if (await ext('return api.test.usesHost();').catch(() => null)) await reloaded().catch(() => {});
    }
  });
}

module.exports = { run: room.sideLeftAsFound(run), toolsNow, rowProblems };
