// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row under the message box with lines selected in an editor beside the chat, for test/vscode/chat/run.js. With the
 * chat about 360 pixels wide, as the Claude Code panel's new look lays out a narrow box (chat/media/chat.css, @container
 * composer): the model's name and the pill for the selection on one line, the pill whole after the name, and the
 * buttons under them with the mode and the send button at their end, two lines in all; with the model's name made
 * wider by a style alone, the row worked out again as it would be afresh, the two lines back once the style is gone,
 * and the row at rest fitted again fewer than 10 times in 3 seconds. Wider, as the panel fits its footer (chat/media/composer-fit.js wide()): one line where the row fits on it,
 * squeezed where it fits only so, the pill then "3 lines" with no mark and nothing cut short, and the narrow box's two
 * lines where it does not fit even so; at no width one line with the pill's words cut short. With the chat wide the
 * model, the pill and the buttons stay on one line, the pill drawn as the panel's selection chip: a fill with corners
 * of 6px 20px high, its lines mark 12px and a 24px ×.
 */

const fs = require('fs');
const path = require('path');

const EDITOR = '#workbench\\.parts\\.editor';
/* The chat's group about this wide, as when an editor is opened beside the chat in a window of common size. */
const NARROW_GROUP = 395;

/* How the selection's pill is drawn, read in the page: its fill's corners and inset, its mark, the ×'s box and the cross in
   it. */
function pillLookNow() {
  const pill = document.getElementById('ctxPill'), btn = document.getElementById('addSelection'), x = document.getElementById('ctxDrop');
  if (!pill || pill.hidden || !btn || !x) return null;
  const fill = getComputedStyle(pill, '::before'), m = getComputedStyle(btn, '::before'), xs = getComputedStyle(x), cross = getComputedStyle(x, '::before');
  const pb = pill.getBoundingClientRect(), xb = x.getBoundingClientRect();
  return { height: Math.round(pb.height), radius: fill.borderTopLeftRadius, inset: [fill.top, fill.bottom], fill: fill.backgroundColor,
    mark: { shown: m.display !== 'none', width: m.width, height: m.height, mask: m.maskImage !== 'none' || m.webkitMaskImage !== 'none', left: m.marginLeft, right: m.marginRight },
    x: { width: Math.round(xb.width), height: Math.round(xb.height), radius: xs.borderTopLeftRadius, padding: xs.padding, crossWidth: cross.width, crossMask: cross.maskImage !== 'none' || cross.webkitMaskImage !== 'none' } };
}
/* Whether pillLookNow()'s `look` is the panel's selection chip with its mark: a fill 20px high with corners of 6px on the
   row's 26px, the mark 12px 7px in and 4px before the words, a 24px × with corners of 7px by 8px holding a 12px cross. */
const chipLook = (look) => !!look && look.height === 26 && look.radius === '6px' && px(look.inset[0], 3) && px(look.inset[1], 3) && look.mark.shown
  && px(look.mark.width, 12) && look.mark.mask && px(look.mark.left, 7) && px(look.mark.right, 4) && look.x.width === 24 && look.x.height === 24
  && look.x.radius === '7px 8px' && look.x.padding === '4px 3px' && px(look.x.crossWidth, 12) && look.x.crossMask;
/* Whether a computed length `v` is `n` pixels: a window zoomed out gives 12px as 11.9925px. */
function px(v, n) { return Math.abs(parseFloat(v) - n) < 0.05; }

/* The model list the host sends a Claude Code page once a program of its channel has listed its models (chat-panel.js
   postModels, src/engines/claude/index.js listModels). Its Default resolves to Opus 5.5 with the 1M context window,
   which the model button shows as "Opus 5.5 (1M)", as the panel's button does; the other models follow. These steps
   run no Claude Code program, and until one has listed its models the button reads "Model"
   (media/claude-start-pills.js). The steps that lay out the row by width give the page this list, so that the model
   button has the width it has after a conversation has run. */
const CLAUDE_MODELS = Object.freeze({ type: 'models', current: '', selection: 'claude/default', error: '', models: [
  { id: 'claude/default', name: 'Default (recommended)', vendor: 'Anthropic', group: 'Anthropic', contextWindow: 1000000, resolvedModel: 'claude-opus-5-5[1m]' },
  { id: 'claude/opus', name: 'Opus', vendor: 'Anthropic', group: 'Anthropic', contextWindow: 200000 },
  { id: 'claude/sonnet', name: 'Sonnet', vendor: 'Anthropic', group: 'Anthropic', contextWindow: 200000 },
  { id: 'claude/haiku', name: 'Haiku', vendor: 'Anthropic', group: 'Anthropic', contextWindow: 200000 }] });
const CLAUDE_MODEL_NAME = 'Opus 5.5 (1M)';
/* Posts that list to the Claude Code page in frame `f` and resolves with CLAUDE_MODEL_NAME once the model button shows
   it, or with '' if it does not within 10 seconds. */
async function nameClaudeModel(f, until) {
  await f.evaluate((m) => window.postMessage(m, '*'), CLAUDE_MODELS);
  const name = () => f.evaluate(() => { const n = document.querySelector('#model .model-name'); return n ? n.textContent : ''; });
  return (await until(async () => ((await name()) === CLAUDE_MODEL_NAME ? CLAUDE_MODEL_NAME : null), 10000)) || '';
}

/* Runs in the page; reads, from the laid-out parts of the row under the message box, what would make that row rough:
   words cut short in a part or anywhere inside it (as composer-fit.js counts them, the mode's words by their width in
   their font); two parts overlapping; a part outside the row's inner edges; parts of one line off a common centre
   line; and a line that does not start where the row starts (counting a part's own left margin). Each problem is
   { what, part, by }. `cut` lists the parts cut short, each marked with whether it is alone on its line, since a pill
   too long even for a line of its own has to be cut; `lines` lists the parts line by line, top to bottom. Half a pixel
   is allowed throughout. */
function roughNow() {
  const tools = document.getElementById('tools');
  if (!tools) return null;
  const n = (v) => parseFloat(v) || 0;
  const box = (e) => e.getBoundingClientRect();
  const mid = (e) => box(e).top + box(e).height / 2;
  const name = (e) => e.id || e.classList[0] || e.tagName;
  const shown = [...tools.children].filter((e) => {
    if (e.classList.contains('spacer') || e.hidden || !e.getClientRects().length) return false;
    const c = getComputedStyle(e);
    return c.display !== 'none' && c.visibility !== 'hidden' && c.position !== 'absolute' && c.position !== 'fixed' && box(e).width > 0;
  });
  const s = getComputedStyle(tools), t = box(tools);
  const inLeft = t.left + n(s.borderLeftWidth) + n(s.paddingLeft), inRight = t.right - n(s.borderRightWidth) - n(s.paddingRight);
  const rows = [];
  for (const e of shown.slice().sort((a, b) => mid(a) - mid(b))) {
    const last = rows[rows.length - 1];
    if (last && mid(e) - last.mid <= 8) last.parts.push(e); else rows.push({ mid: mid(e), parts: [e] });
  }
  for (const r of rows) r.parts.sort((a, b) => box(a).left - box(b).left);
  const r2 = (v) => Math.round(v * 100) / 100;
  const problems = [];
  /* Counts what is cut short as composer-fit.js does, leaving out anything placed out of the flow, set inline or
     hidden, and anything held to a pixel max-width of its own. */
  const cutIn = (e) => {
    const held = (x) => {
      for (let y = x; y; y = y === e ? null : y.parentElement) {
        const c = getComputedStyle(y);
        if (y !== x && (c.position === 'absolute' || c.position === 'fixed')) return true;
        if (/px$/.test(c.maxWidth) && y.clientWidth >= parseFloat(c.maxWidth) - 1) return true;
      }
      return false;
    };
    let most = 0;
    for (const x of [e, ...e.querySelectorAll('*')]) {
      if (!(x instanceof HTMLElement) || x.tagName === 'SELECT') continue;
      const c = getComputedStyle(x);
      if (c.position === 'absolute' || c.position === 'fixed' || c.display === 'inline' || c.display === 'none') continue;
      const d = x.scrollWidth - x.clientWidth;
      if (d > 1 && !held(x)) most = Math.max(most, d);
    }
    const sel = e.querySelector('select');
    if (sel && sel.selectedIndex >= 0 && sel.getClientRects().length) {
      const ctx = document.createElement('canvas').getContext('2d');
      const c = getComputedStyle(sel);
      ctx.font = `${c.fontStyle} ${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
      /* Against the select's drawn width, as composer-fit.js counts it (cutOf): its words show an ellipsis as soon as
         they overflow it by a part of a pixel, which its whole-pixel clientWidth can hide. */
      const inner = sel.getBoundingClientRect().width - n(c.paddingLeft) - n(c.paddingRight) - n(c.borderLeftWidth) - n(c.borderRightWidth);
      const d = ctx.measureText(sel.options[sel.selectedIndex].text).width - inner;
      if (d > 1 / 128) most = Math.max(most, d);
    }
    return most > 0 ? Math.max(0.01, r2(most)) : 0;
  };
  const cut = [];
  for (const r of rows) for (const e of r.parts) {
    const by = cutIn(e);
    if (by) cut.push({ part: name(e), by, alone: r.parts.length === 1 });
  }
  for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) {
    const a = box(shown[i]), b = box(shown[j]);
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (w > 0.5 && h > 0.5) problems.push({ what: 'over each other', part: `${name(shown[i])} ${name(shown[j])}`, by: r2(w) });
  }
  for (const e of shown) {
    const b = box(e);
    if (b.left < inLeft - 0.5 || b.right > inRight + 0.5) problems.push({ what: 'out of the row', part: name(e), by: r2(Math.max(inLeft - b.left, b.right - inRight)) });
  }
  for (const r of rows) {
    const mids = r.parts.map(mid);
    if (Math.max(...mids) - Math.min(...mids) > 0.5) problems.push({ what: 'off its line', part: r.parts.map(name).join(' '), by: r2(Math.max(...mids) - Math.min(...mids)) });
    const first = r.parts[0];
    const at = box(first).left - n(getComputedStyle(first).marginLeft);
    if (Math.abs(at - inLeft) > 0.5) problems.push({ what: 'line not where the row starts', part: name(first), by: r2(at - inLeft) });
  }
  return { problems, cut, lines: rows.map((r) => r.parts.map(name)) };
}

/* Runs in the page; touches a class on the model's pill and puts it back, which composer-fit.js's MutationObserver
   takes as a change to the row, so that it works the row out again from none on its next frame. Resolves with
   'frames' once two frames have passed, or with 'no frame' if none came within a second. */
function refitRow() {
  const model = document.querySelector('#tools .model-pill');
  if (!model) return Promise.resolve('no model pill');
  model.classList.add('nc-refit');
  model.classList.remove('nc-refit');
  const frames = new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done('frames'))));
  return Promise.race([frames, new Promise((done) => setTimeout(() => done('no frame'), 1000))]);
}

/* Runs in the page; with `px` above 0 puts a rule at the end of the page's first style sheet that widens the model's
   pill by that many pixels, as a theme or the editor's font can widen it, the row's DOM and the box's width staying as
   they were; with 0 takes the rule away. Resolves after three frames with what the row's fitting holds then
   (composer-fit.js data-lowered). */
function widenModel(px) {
  const sheet = [...document.styleSheets].find((s) => { try { return !!s.cssRules; } catch (_) { return false; } });
  if (!sheet) return Promise.resolve(null);
  const at = [...sheet.cssRules].findIndex((r) => r.selectorText === '#tools .model-pill:not(.nc-unused)');
  if (at >= 0) sheet.deleteRule(at);
  if (px > 0) sheet.insertRule(`#tools .model-pill:not(.nc-unused) { padding-right: ${px}px !important; }`, sheet.cssRules.length);
  const frame = () => new Promise((done) => requestAnimationFrame(() => done()));
  return frame().then(frame).then(frame).then(() => document.getElementById('tools').dataset.lowered || '');
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, folder } = t;
  const picture = async (name, opts) => { await page.mouse.move(2, 450); await shot(name, opts); };

  await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  await sleep(1500);
  let chat = await frameWith(page, '#input', 30000);
  check(!!chat, 'a new chat page opens for the row under its message box');
  if (!chat) return;

  /* Three lines selected in an editor beside the chat, the editor in front, so that the selection goes with a message. */
  const file = path.join(folder, 'narrow-rules.txt');
  fs.writeFileSync(file, ['first rule', 'second rule', 'third rule', 'fourth rule', 'fifth rule', 'sixth rule'].join('\n') + '\n');
  await call(`const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(arg));
    const ed = await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: false, preview: false });
    ed.selection = new vscode.Selection(2, 0, 4, 10); return true;`, file);
  /* The share of the editor area that leaves the chat's group `px` wide. */
  const share = (px) => page.evaluate((w) => { const e = document.querySelector('#workbench\\.parts\\.editor'); const all = e ? e.getBoundingClientRect().width : 0;
    return all > 0 ? Math.min(0.8, Math.max(0.15, w / all)) : 0.3; }, px);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);

  /* Where the row's parts are, and on how many lines its shown parts sit. */
  const rowNow = () => chat.evaluate(() => {
    const box = (e) => { if (!e || e.hidden || !e.getClientRects().length) return null; const b = e.getBoundingClientRect();
      return b.width > 0 ? { left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), bottom: Math.round(b.bottom), mid: Math.round(b.top + b.height / 2) } : null; };
    const tools = document.getElementById('tools'), btn = document.getElementById('addSelection');
    const shown = [...tools.children].filter((e) => !e.classList.contains('spacer') && box(e));
    const mids = shown.map((e) => box(e).mid).sort((a, b) => a - b);
    let lines = 0;
    for (let i = 0; i < mids.length; i++) if (i === 0 || mids[i] - mids[i - 1] > 8) lines++;
    return { composer: document.getElementById('composer').clientWidth, lines, label: btn && !btn.hidden ? btn.textContent : '',
      whole: !!btn && btn.scrollWidth <= btn.clientWidth + 1, model: box(document.querySelector('#tools .model-pill')), pill: box(document.getElementById('ctxPill')),
      send: box(document.getElementById('send')), first: box(shown.find((e) => !e.matches('.model-pill, .ctx-pill')) || null),
      fit: tools.dataset.fit || '', squeeze: tools.dataset.squeeze || '', rows: document.getElementById('composer').dataset.fit || '',
      modelCut: (() => { const m = document.getElementById('model'); return !!m && m.scrollWidth > m.clientWidth + 1; })(),
      words: btn && !btn.hidden ? btn.innerText.trim() : '', lowered: tools.dataset.lowered || '',
      labelWidths: btn ? [btn.scrollWidth, btn.clientWidth] : null };
  });
  const pillLook = () => chat.evaluate(pillLookNow);
  const same = (a, b) => !!a && !!b && Math.abs(a.mid - b.mid) <= 4;

  // N1. About 360 pixels wide: the model's name and the selection on one line, the buttons and the send button under them.
  await layout(await share(NARROW_GROUP));
  chat = await frameWith(page, '#input', 20000);
  const narrow = chat ? await until(async () => { const r = await rowNow(); return r.composer <= 400 && /^3 lines selected$/.test(r.label) && r.pill && r.model ? r : null; }, 15000) : null;
  const n = narrow || (chat ? await rowNow() : null);
  check(!!narrow && !!n.first && n.composer >= 300 && n.whole && same(n.pill, n.model) && n.pill.left >= n.model.right && n.pill.bottom <= n.first.top
    && same(n.send, n.first) && n.lines === 2,
  'with the chat about 360 pixels wide and 3 lines selected beside it, "3 lines selected" is whole on the model\'s line after its name, and the buttons, the mode and the send button share the line under it', n);
  if (narrow) {
    await picture('n01-narrow-selection', { features: ['narrow message box with a selection'], part: EDITOR,
      expect: 'The chat on the left, about 400 pixels wide, a little over a third of the editor area, with narrow-rules.txt on the right, lines 3 to 5 selected. Under the chat\'s message box: on one line the model\'s name and, after it, a pill "3 lines selected" with its lines icon and a ×, the words whole; on the line under it the buttons (+, /, the context ring, information, Focus view, sound) and, at the right end, the mode and the send button. No third line, and nothing cut short with an ellipsis.' });
  }
  /* What the row's fitting took (composer-fit.js data-lowered) and what is rough in it as the check read it, then the
     same once the row has been worked out again, which tells a fit that went stale from one that lays the row out so. */
  if (chat) {
    const rough = await chat.evaluate(roughNow).catch(() => null);
    const refit = await chat.evaluate(refitRow).catch((e) => `failed: ${e.message}`);
    const again = await rowNow().catch(() => null);
    const roughAgain = await chat.evaluate(roughNow).catch(() => null);
    const brief = (r, g) => (r ? { lowered: r.lowered, words: r.words, whole: r.whole, label: r.labelWidths, pill: r.pill, cut: g && g.cut, lines: g && g.lines } : null);
    console.log(`  note  narrow composer: about 360 pixels wide, as read ${JSON.stringify(brief(n, rough))}; worked out again (${refit}) ${JSON.stringify(brief(again, roughAgain))}`);
  }

  // N2. A style alone widens the model's name, as a theme or the editor's font does: the row is worked out again, and
  // once the style is gone it is the two lines with "3 lines selected" whole again.
  if (narrow) {
    /* Wide enough that the whole pill no longer fits after the model's name, though it would without its last word: the
       row then takes the step that leaves the word out (composer-fit.js), where it would otherwise give the pill a line
       of its own. If fitAt's widths could not be read, the page is made wide enough that the pill has no room on its
       line at all. */
    const room = n.composer - (n.pill.right - n.model.left);
    const fitAt = await chat.evaluate(() => {
      const tools = document.getElementById('tools'), s = getComputedStyle(tools), pill = document.getElementById('ctxPill');
      const word = document.querySelector('#addSelection .sel-word');
      const edge = tools.getBoundingClientRect().right - parseFloat(s.paddingRight) - parseFloat(s.borderRightWidth);
      return { free: edge - pill.getBoundingClientRect().right, word: word ? word.getBoundingClientRect().width : 0 };
    }).catch(() => null);
    const wider = fitAt && fitAt.word > 8 ? Math.max(1, Math.round(fitAt.free + fitAt.word / 2)) : Math.max(40, room + 40);
    const held = await chat.evaluate(widenModel, wider).catch(() => null);
    await chat.evaluate(refitRow).catch(() => null);
    const afresh = await rowNow().catch(() => null);
    check(held !== null && !!afresh && held === afresh.lowered && afresh.lowered !== n.lowered,
      'with the model\'s name made wider by a style alone, the row is worked out again: it takes what working it out afresh takes, which is not what it took before',
      { wider, fitAt, held, afresh: afresh && afresh.lowered, before: n.lowered, words: afresh && afresh.words });
    await chat.evaluate(widenModel, 0).catch(() => null);
    const back = await until(async () => { const r = await rowNow(); return r.lowered === n.lowered && r.whole && /^3 lines selected$/.test(r.words) && r.lines === 2 ? r : null; }, 5000);
    check(!!back, 'with that style gone, the row is again the two lines with "3 lines selected" whole after the model\'s name', back || await rowNow().catch(() => null));
    /* At rest it is fitted again only now and then: a fitting and the watch on its parts' sizes starting each other would
       fit it on every frame (composer-fit.js F.fits). */
    const fits = () => chat.evaluate(() => (window.ComposerFit && window.ComposerFit.fits) || 0).catch(() => null);
    const fitsAt = await fits();
    await sleep(3000);
    const fitsNow = await fits();
    check(fitsAt !== null && fitsNow !== null && fitsNow - fitsAt < 10, 'and at rest the row is fitted again fewer than 10 times in 3 seconds', { fitsAt, fitsNow });
  }

  // N3. From just over 400 pixels to wide: one line with every part whole, squeezed where only that fits (the pill
  // "3 lines" with no mark), or the narrow box's two lines; never one line with the pill cut short.
  const seenAt = {};
  /* The chat's group this wide: its box just over 400 pixels at the first, 541 as with an editor beside the chat in a
     window of common size. */
  for (const px of [440, 450, 480, 541, 600, 800]) {
    await layout(await share(px));
    chat = await frameWith(page, '#input', 20000);
    const settled = chat ? await until(async () => {
      const r = await rowNow();
      if (!(r.pill && r.model)) return null;
      const one = r.lines === 1 && same(r.pill, r.model) && same(r.model, r.send) && !r.modelCut;
      const squeezed = one && r.fit === '1' && r.words === '3 lines' && r.whole;
      const whole = one && !r.fit && r.words === '3 lines selected' && r.whole;
      const two = r.lines === 2 && (r.rows === 'lines' || r.composer <= 400) && !r.fit && same(r.pill, r.model) && r.pill.bottom <= r.first.top && same(r.send, r.first) && r.whole;
      return squeezed || whole || two ? { ...r, kind: squeezed ? 'squeezed' : whole ? 'whole' : 'two lines' } : null;
    }, 15000) : null;
    const r = settled || (chat ? await rowNow() : null);
    seenAt[px] = r && (settled ? settled.kind : 'none');
    check(!!settled, `with the chat about ${px} pixels wide (its box ${r ? r.composer : '?'}) and 3 lines selected beside it, the row is one line with every part whole (squeezed to "3 lines" with no mark where only that fits) or the narrow box's two lines, never one line with the pill cut short`, r);
    if (px === 541 && settled) {
      await picture('n03-beside-541-selection', { features: ['narrow message box with a selection'], part: EDITOR,
        expect: `The chat on the left, a little over 500 pixels wide, with narrow-rules.txt on the right, lines 3 to 5 selected. Under the chat's message box ${settled.kind === 'two lines' ? "two lines: the model's name and a pill \"3 lines selected\" with its lines mark and a × on the upper one, the buttons, the mode and the send button on the lower one" : `one line: +, /, the context ring, the model's name whole, a pill "${settled.words}"${settled.kind === 'squeezed' ? ' without a mark, with a × right after its words' : ' with its lines mark and a ×'}, then the information, Focus view and sound buttons, the mode and the send button`}. Nothing is cut short with an ellipsis.` });
    }
  }
  console.log(`  note  narrow composer: the row by width: ${JSON.stringify(seenAt)}`);

  // N2. Wide: the model, the pill and the buttons on one line.
  await layout(0.7);
  chat = await frameWith(page, '#input', 20000);
  const wide = chat ? await until(async () => { const r = await rowNow(); return r.composer > 400 && r.pill && r.lines === 1 ? r : null; }, 15000) : null;
  const w = wide || (chat ? await rowNow() : null);
  check(!!wide && !!w.first && same(w.model, w.send) && same(w.pill, w.first) && w.whole && !w.fit && w.words === '3 lines selected',
    'with the chat wide the model, the selection\'s pill and the buttons with the send button stay on one line, the pill saying "3 lines selected"', w);
  const look = wide ? await pillLook() : null;
  check(chipLook(look),
  "the pill is drawn as the panel's selection chip: a fill 20px high with corners of 6px on the row's 26px, its lines mark 12px 7px in and 4px before the words, and a 24px × with corners of 7px by 8px holding a 12px cross", look);
  if (wide) {
    await picture('n02-wide-selection', { features: ['wide message box with a selection'], part: EDITOR,
      expect: 'The chat on the left, most of the editor area wide, with narrow-rules.txt on the right, lines 3 to 5 selected. Under the chat\'s message box one line: +, /, the context ring, the model\'s name, a pill "3 lines selected", then the information, Focus view and sound buttons, the mode and the send button at the right end. The pill is a grey box with slightly rounded corners (not a round-ended capsule), a small mark of lines in a box before its words and a thin × after them.' });
  }

  await call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.toString() === vscode.Uri.file(arg).toString());
    await vscode.window.tabGroups.close(tabs); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;`, file).catch(() => {});
}

module.exports = { run, pillLookNow, chipLook, nameClaudeModel, roughNow, CLAUDE_MODEL_NAME };
