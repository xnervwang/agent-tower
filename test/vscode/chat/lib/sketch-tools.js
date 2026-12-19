// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Sketch's editor itself, for test/vscode/chat/run.js, on a Claude Code conversation on the stand-in claude program
 * (lib/t3-replies-common.js): the editor's code is the same on every page (media/sketch-*.js), so one page shows it.
 *
 * The pen draws where it is dragged; a pen's pressure, sent as a pen's pointer events with their force, makes the line
 * thinner or thicker. Undo and Redo, by their buttons and by Ctrl+Z and Ctrl+Shift+Z (Cmd on a Mac), go back and forth
 * one line at a time. A colour picked draws in that colour, a custom one too (its input set, as the system's colour
 * picker would), and the first colour is white in a dark theme and black in a light one. The width slider takes the
 * arrow keys and names the pen's width or the eraser's size; the eraser cuts a line where it crosses it, leaving its
 * two ends. Esc while a line is being drawn drops the line and leaves the editor open. With the editor open, Ctrl+J,
 * Alt+Enter and Ctrl+Enter (Cmd+Enter on a Mac) leave the message box's words as they were and send nothing. × over a
 * drawing asks "Discard changes?": Keep editing goes back to it, Discard changes closes it. In a chat 392 pixels wide the
 * editor is a drawer from the bottom with the pen and the eraser and no Redo, which an empty one closes when pressed on
 * its own top edge and dragged down past half its height, and whose tools step aside while a line is drawn.
 */
const t3 = require('./t3-replies-common');

const EDITOR = '#workbench\\.parts\\.editor';
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const NARROW = 392;

/* In the page: the editor's state as its controls and its canvas show it. `cut` is a column of the canvas (a share of
   its width) whose drawn rows are counted, `at` a point (shares) whose colour is read. */
function readEditor(probe) {
  const box = document.querySelector('.sketch-box');
  const cv = box ? box.querySelector('canvas.sketch-base') : null;
  let inked = 0, column = 0, colour = null;
  if (cv && cv.width) {
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i]) inked += 1;
    if (probe && probe.cut != null) {
      const x = Math.round(cv.width * probe.cut);
      const y0 = probe.from != null ? Math.round(cv.height * probe.from) : 0, y1 = probe.to != null ? Math.round(cv.height * probe.to) : cv.height;
      for (let y = y0; y < y1; y++) if (d[(y * cv.width + x) * 4 + 3] > 128) column += 1;
    }
    if (probe && probe.at) {
      const x = Math.round(cv.width * probe.at[0]), y = Math.round(cv.height * probe.at[1]);
      let best = null;
      for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
        const i = ((y + dy) * cv.width + (x + dx)) * 4;
        if (d[i + 3] === 255 && !best) best = [d[i], d[i + 1], d[i + 2]];
      }
      colour = best;
    }
  }
  const slider = box ? box.querySelector('.sketch-slider') : null;
  const q = (sel) => (box ? box.querySelector(sel) : null);
  return { open: !!box, sheet: !!box && box.classList.contains('sheet'), inked, column, colour,
    undo: q('.sketch-undo') ? q('.sketch-undo').disabled : null, redo: q('.sketch-redo') ? q('.sketch-redo').disabled : null, hasRedo: !!q('.sketch-redo'),
    tools: box ? [...box.querySelectorAll('.sketch-tool')].map((b) => `${b.dataset.tool}${b.getAttribute('aria-pressed') === 'true' ? '*' : ''}`) : [],
    toolsHidden: !!q('.sketch-tools') && q('.sketch-tools').hidden,
    slider: slider ? { label: slider.getAttribute('aria-label'), now: Number(slider.getAttribute('aria-valuenow')), min: Number(slider.getAttribute('aria-valuemin')), max: Number(slider.getAttribute('aria-valuemax')) } : null,
    first: box ? (box.querySelector('.sketch-swatch') || {}).dataset.color : '', dark: document.body.classList.contains('vscode-dark') || (document.body.classList.contains('vscode-high-contrast') && !document.body.classList.contains('vscode-high-contrast-light')),
    ask: !!document.querySelector('.sketch-ask'), askFocus: document.activeElement ? (document.activeElement.textContent || '').trim() : '',
    focus: document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('sketch-base') ? 'canvas' : (document.activeElement || {}).id || '',
    value: document.getElementById('input').value, sent: document.querySelectorAll('#log .msg.user').length, status: document.body.dataset.status || '' };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  const c = await t3.open(t, 'sketch-tools');
  if (!c) return;
  const say = (what) => `Sketch's editor: ${what}`;
  try {
    const chat = c.f;
    const now = (probe) => chat.evaluate(readEditor, probe || null);
    const open = async () => {
      await chat.click('#input', { timeout: 8000 }).catch(() => {});
      await chat.click('#attach', { timeout: 8000 }).catch(() => {});
      await until(() => chat.evaluate(() => ([...document.querySelectorAll('#menu .menu-item')].some((r) => /Sketch/.test(r.textContent)) ? true : null)), 10000);
      await chat.locator('#menu .menu-item', { hasText: /^\s*Sketch/ }).first().click({ timeout: 8000 }).catch(() => {});
      return until(async () => { const s = await now(); return s.open && s.focus === 'canvas' ? s : null; }, 20000);
    };
    /* Where the canvas is on the screen once it stands still: the drawer rises into place as it opens. */
    let last = null;
    const box = async () => (await until(async () => {
      const b = await chat.locator('canvas.sketch-base').boundingBox().catch(() => null);
      const still = b && last && Math.abs(b.x - last.x) < 0.5 && Math.abs(b.y - last.y) < 0.5 && Math.abs(b.height - last.height) < 0.5;
      last = b;
      return still ? b : null;
    }, 3000)) || chat.locator('canvas.sketch-base').boundingBox();
    /* A line from (x0, y0) to (x1, y1), shares of the canvas, dragged with the mouse in `n` moves. */
    const line = async (x0, y0, x1, y1, n = 16) => {
      const b = await box();
      await page.mouse.move(b.x + b.width * x0, b.y + b.height * y0);
      await page.mouse.down();
      for (let i = 1; i <= n; i++) await page.mouse.move(b.x + b.width * (x0 + (x1 - x0) * i / n), b.y + b.height * (y0 + (y1 - y0) * i / n));
      await page.mouse.up();
    };
    const settled = (want, probe, ms = 5000) => until(async () => { const s = await now(probe); return want(s) ? s : null; }, ms);

    /* The words in the box and nothing sent, before the editor opens. */
    await chat.fill('#input', 'keep me').catch(() => {});
    const first = await open();
    if (!check(!!first, say('it opens from "+"'))) return;
    check(first.first === (first.dark ? '#ffffff' : '#000000'), say('the first colour is white in a dark theme and black in a light one'), first);
    check(JSON.stringify(first.tools) === JSON.stringify(['pen*', 'eraser']) && first.hasRedo && first.undo && first.redo, say('the pen is the tool, Undo and Redo are off'), first);
    check(!!first.slider && first.slider.label === 'Stroke width' && first.slider.now === 12 && first.slider.min === 2 && first.slider.max === 48, say('the slider is the stroke width, 12 in 2 to 48'), first.slider);

    /* The pen: a mouse line. */
    await line(0.2, 0.3, 0.7, 0.3);
    const one = await settled((s) => s.inked > 0 && s.undo === false);
    if (!check(!!one, say('a mouse line is drawn and Undo turns on'), await now())) return;

    /* A pen's pressure: a light line is thinner than a hard one. */
    const cdp = await page.context().newCDPSession(page);
    const penLine = async (y, force) => {
      const b = await box();
      const at = (f) => ({ x: b.x + b.width * f, y: b.y + b.height * y });
      const ev = (type, f) => cdp.send('Input.dispatchMouseEvent', { type, ...at(f), button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'pen', force });
      await ev('mousePressed', 0.2);
      for (let i = 1; i <= 20; i++) await ev('mouseMoved', 0.2 + i * 0.025);
      await ev('mouseReleased', 0.7);
    };
    const before = (await now()).inked;
    await penLine(0.5, 0.15);
    await penLine(0.7, 1);
    const pressed = await settled((s) => s.inked > before && s.undo === false);
    const thin = await now({ cut: 0.45, from: 0.45, to: 0.55 });
    const thick = await now({ cut: 0.45, from: 0.65, to: 0.75 });
    check(!!pressed && thin.column > 0 && thick.column > thin.column, say('a pen\'s light line is thinner than its hard one'), { thin: thin.column, thick: thick.column });
    await shot('sketch-tools-01-lines', { features: ['sketch pen'], part: EDITOR,
      expect: 'Sketch\'s square editor over a Claude Code conversation: on its canvas three horizontal lines, the top one even, the middle one thin and the bottom one clearly thicker, each with round ends.' });

    /* Undo and Redo, by the buttons and the keys, one line each. */
    const lines3 = (await now()).inked;
    await chat.click('.sketch-undo', { timeout: 5000 }).catch(() => {});
    const undone = await settled((s) => s.inked < lines3);
    await chat.click('.sketch-redo', { timeout: 5000 }).catch(() => {});
    const redone = await settled((s) => s.inked === lines3);
    check(!!undone && !!redone, say('Undo takes the last line away and Redo brings it back'), { lines3, undone: undone && undone.inked, redone: redone && redone.inked });
    await chat.focus('canvas.sketch-base').catch(() => {});
    await page.keyboard.press(`${MOD}+z`);
    const byKey = await settled((s) => s.inked < lines3);
    await page.keyboard.press(`${MOD}+Shift+z`);
    const back = await settled((s) => s.inked === lines3);
    const kept = await now();
    check(!!byKey && !!back && kept.value === 'keep me', say(`${MOD}+Z undoes one line and ${MOD}+Shift+Z redoes it, the message box\'s words left as they were`), { byKey: byKey && byKey.inked, back: back && back.inked, value: kept.value });

    /* A colour picked draws in it, a custom one too. */
    await chat.click('.sketch-swatch[data-color="#dc2626"]', { timeout: 5000 }).catch(() => {});
    await line(0.2, 0.15, 0.7, 0.15);
    const red = await settled((s) => !!s.colour && s.colour[0] > 200 && s.colour[1] < 60, { at: [0.45, 0.15] });
    check(!!red, say('red picked, the line is red'), await now({ at: [0.45, 0.15] }));
    await chat.evaluate(() => { const i = document.querySelector('.sketch-custom-input'); i.value = '#00ff00'; i.dispatchEvent(new Event('input', { bubbles: true })); });
    await line(0.2, 0.85, 0.7, 0.85);
    const green = await settled((s) => !!s.colour && s.colour[1] > 200 && s.colour[0] < 60, { at: [0.45, 0.85] });
    check(!!green, say('a custom colour picked, the line is that colour'), await now({ at: [0.45, 0.85] }));

    /* The slider: the arrow keys widen the pen; with the eraser it is the eraser's size. */
    await chat.focus('.sketch-slider').catch(() => {});
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowUp');
    const wider = await settled((s) => !!s.slider && s.slider.now === 15);
    check(!!wider, say('ArrowUp three times on the slider makes the pen 15 wide'), (await now()).slider);
    await chat.click('.sketch-tool[data-tool="eraser"]', { timeout: 5000 }).catch(() => {});
    const eraser = await settled((s) => !!s.slider && s.slider.label === 'Eraser size');
    check(!!eraser && eraser.slider.now === 32 && eraser.slider.min === 4 && eraser.slider.max === 96 && JSON.stringify(eraser.tools) === JSON.stringify(['pen', 'eraser*']),
      say('the eraser picked, the slider is its size, 32 in 4 to 96'), eraser && eraser.slider);

    /* The eraser across the top line's middle cuts it, its ends left. */
    const mid = (s) => s.column;
    const topBefore = await now({ cut: 0.45, from: 0.25, to: 0.35 });
    await line(0.45, 0.2, 0.45, 0.4, 10);
    const cut = await settled((s) => mid(s) === 0, { cut: 0.45, from: 0.25, to: 0.35 }, 10000);
    const ends = await now({ cut: 0.25, from: 0.25, to: 0.35 });
    check(topBefore.column > 0 && !!cut && ends.column > 0, say('the eraser cuts the line where it crosses it and leaves its ends'), { before: topBefore.column, after: cut && cut.column, end: ends.column });

    /* Esc while a line is drawn drops it and leaves the editor open. */
    await chat.click('.sketch-tool[data-tool="pen"]', { timeout: 5000 }).catch(() => {});
    const still = (await now()).inked;
    const b = await box();
    await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.6);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(b.x + b.width * (0.3 + i * 0.03), b.y + b.height * 0.6);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    const dropped = await settled((s) => s.open && s.inked === still);
    check(!!dropped, say('Esc while drawing drops the line and leaves the editor open'), await now());

    /* The message box's chords do nothing to it from the editor. */
    const sentBefore = (await now()).sent;
    await chat.focus('canvas.sketch-base').catch(() => {});
    for (const k of ['Control+j', 'Alt+Enter', `${MOD}+Enter`]) await page.keyboard.press(k);
    const keys = await now();
    check(keys.open && keys.value === 'keep me' && keys.sent === sentBefore, say(`Ctrl+J, Alt+Enter and ${MOD}+Enter leave the message box as it was and send nothing`), keys);

    /* × over a drawing asks first. */
    await chat.click('.sketch-close', { timeout: 5000 }).catch(() => {});
    const asked = await settled((s) => s.ask);
    check(!!asked && asked.askFocus === 'Keep editing', say('× over a drawing asks "Discard changes?", Keep editing focused'), asked);
    await shot('sketch-tools-02-discard', { features: ['sketch close'], part: EDITOR,
      expect: 'Sketch\'s editor with its drawing, dimmed, under a small box in the middle: "Discard changes?" in bold, "Your changes won\'t be saved" under it, then a wide "Keep editing" button and a wide red "Discard changes" button under it.' });
    await chat.locator('.sketch-ask-keep').click({ timeout: 5000 }).catch(() => {});
    const keep = await settled((s) => s.open && !s.ask && s.focus === 'canvas');
    check(!!keep, say('Keep editing goes back to the drawing'), await now());
    await chat.click('.sketch-close', { timeout: 5000 }).catch(() => {});
    await settled((s) => s.ask);
    await chat.locator('.sketch-ask-drop').click({ timeout: 5000 }).catch(() => {});
    const shut = await settled((s) => !s.open);
    check(!!shut && shut.value === 'keep me', say('Discard changes closes the editor, the message box as it was'), shut);

    /* In a chat 392 pixels wide: the drawer. */
    const all = await page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
    let share = all ? NARROW / all : 0.3;
    for (let i = 0; i < 5; i++) {
      await call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', share);
      const w = await until(async () => { const x = await chat.evaluate(() => window.innerWidth).catch(() => 0); return x && Math.abs(x - NARROW) < 2 ? x : null; }, 2000)
        || await chat.evaluate(() => window.innerWidth).catch(() => 0);
      if (Math.abs(w - NARROW) < 2 || !all) break;
      share += (NARROW - w) / all;
    }
    const narrow = await open();
    if (check(!!narrow && narrow.sheet && !narrow.hasRedo && JSON.stringify(narrow.tools) === JSON.stringify(['pen*', 'eraser']), say('in a narrow chat the editor is the drawer: the pen and the eraser, no Redo'), narrow)) {
      /* Pressed on the drawer itself, its top edge above the canvas, and dragged down past half its height. */
      await box();
      const sb = await chat.locator('.sketch-box').boundingBox();
      await page.mouse.move(sb.x + sb.width / 2, sb.y + 8);
      await page.mouse.down();
      for (let i = 1; i <= 10; i++) await page.mouse.move(sb.x + sb.width / 2, sb.y + 8 + sb.height * 0.06 * i);
      await page.mouse.up();
      const pulled = await settled((s) => !s.open);
      check(!!pulled, say('the empty drawer pressed on its own top edge and dragged down past half its height closes'), await now());
      last = null;
      const again = await open();
      check(!!again && again.sheet, say('it opens again as the drawer'), again);
      const d = await box();
      await page.mouse.move(d.x + d.width * 0.3, d.y + d.height * 0.5);
      await page.mouse.down();
      for (let i = 1; i <= 6; i++) await page.mouse.move(d.x + d.width * (0.3 + i * 0.05), d.y + d.height * 0.5);
      const drawing = await now();
      await page.mouse.up();
      const after = await settled((s) => !s.toolsHidden && s.inked > 0);
      check(drawing.toolsHidden && !!after, say('the drawer\'s tools step aside while a line is drawn and come back after'), { drawing: drawing.toolsHidden, after: !!after });
      await shot('sketch-tools-03-drawer', { features: ['sketch drawer'], part: EDITOR,
        expect: 'A narrow Claude Code conversation with Sketch\'s drawer risen from the bottom, about seven tenths of the height, with a short grab bar at its top edge: × at its top left, a pill with a pen (pressed) and an eraser in the middle, one Undo button at the top right and no Redo, a short line drawn on its canvas, and a row of colours along the bottom, scrolled, with the round check-mark button at the right.' });
      await chat.click('.sketch-close', { timeout: 5000 }).catch(() => {});
      await settled((s) => s.ask);
      await chat.locator('.sketch-ask-drop').click({ timeout: 5000 }).catch(() => {});
      await settled((s) => !s.open);
    }
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readEditor };
