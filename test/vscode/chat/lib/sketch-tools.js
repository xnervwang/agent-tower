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
 * drawing asks "Discard changes?": Keep editing goes back to it, Discard changes closes it.
 *
 * Shapes opens a menu of the eight shapes, four by two; each picked from it is the tool and draws where it is dragged,
 * Shift making a rectangle a square; the eraser cuts a shape too. From the keyboard the menu takes the focus, and Esc
 * closes it, not the editor, the focus back on Shapes. The slider is the stroke width for a shape (2–48), the text size
 * for the text tool (8–128). The text tool's click opens a field there; what is typed goes on the canvas with Esc or
 * Ctrl+Enter (Cmd+Enter on a Mac); in the field Ctrl+J and Alt+Enter leave the message box alone, Ctrl+Z undoes the
 * field's own typing and not the drawing, and Ctrl+V pastes what VS Code's clipboard holds. Attach sketch while words
 * are typed attaches them: the picture in the card has them.
 *
 * In a chat 392 pixels wide the editor is a drawer from the bottom with the pen, the shapes and the eraser and no Redo,
 * which an empty one closes when pressed on its own top edge and dragged down past half its height, whose tools step
 * aside while a line is drawn, and whose Shapes opens its menu as it is pressed.
 */
const t3 = require('./t3-replies-common');

const EDITOR = '#workbench\\.parts\\.editor';
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const NARROW = 392;
const SHAPES = ['line', 'arrow', 'rectangle', 'ellipse', 'triangle', 'diamond', 'star', 'heart'];
/* The cell of the canvas (shares: x0, y0, x1, y1) each shape is drawn in: four across, two down. */
const cellOf = (i) => { const c = i % 4, r = Math.floor(i / 4); return [0.1 + c * 0.215, 0.13 + r * 0.25, 0.27 + c * 0.215, 0.33 + r * 0.25]; };

/* In the page: the editor's state as its controls and its canvas show it. `cut` is a column of the canvas (a share of
   its width) whose drawn rows are counted, `at` a point (shares) whose colour is read, `region` a box (shares) whose
   drawn pixels are counted and bounded. */
function readEditor(probe) {
  const box = document.querySelector('.sketch-box');
  const cv = box ? box.querySelector('canvas.sketch-base') : null;
  let inked = 0, column = 0, colour = null, region = null;
  if (cv && cv.width) {
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i]) inked += 1;
    if (probe && probe.region) {
      const [a, b, c, e] = probe.region;
      const x0 = Math.round(cv.width * a), y0 = Math.round(cv.height * b), x1 = Math.round(cv.width * c), y1 = Math.round(cv.height * e);
      let n = 0, l = Infinity, t = Infinity, r = -Infinity, bt = -Infinity;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (d[(y * cv.width + x) * 4 + 3] > 128) { n += 1; l = Math.min(l, x); t = Math.min(t, y); r = Math.max(r, x); bt = Math.max(bt, y); }
      region = { n, width: n ? r - l + 1 : 0, height: n ? bt - t + 1 : 0 };
    }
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
  const menu = q('.sketch-shapes-menu');
  const field = q('.sketch-text-field');
  const act = document.activeElement || {};
  return { open: !!box, sheet: !!box && box.classList.contains('sheet'), inked, column, colour, region,
    menu: menu ? !menu.hidden : null, menuItems: menu ? [...menu.querySelectorAll('.sketch-shape')].map((b) => b.getAttribute('aria-label')) : [],
    shapesPressed: q('.sketch-tool[data-tool="shapes"]') ? q('.sketch-tool[data-tool="shapes"]').getAttribute('aria-pressed') : null,
    pressedShape: menu && menu.querySelector('.sketch-shape[aria-pressed="true"]') ? menu.querySelector('.sketch-shape[aria-pressed="true"]').dataset.shape : null,
    activeTool: act.dataset ? act.dataset.tool || null : null, activeShape: act.dataset ? act.dataset.shape || null : null,
    field: field ? { value: field.value, focused: act === field } : null,
    undo: q('.sketch-undo') ? q('.sketch-undo').disabled : null, redo: q('.sketch-redo') ? q('.sketch-redo').disabled : null, hasRedo: !!q('.sketch-redo'),
    tools: box ? [...box.querySelectorAll('.sketch-tool')].map((b) => `${b.dataset.tool}${b.getAttribute('aria-pressed') === 'true' ? '*' : ''}`) : [],
    toolsHidden: !!q('.sketch-tools') && q('.sketch-tools').hidden,
    slider: slider ? { label: slider.getAttribute('aria-label'), now: Number(slider.getAttribute('aria-valuenow')), min: Number(slider.getAttribute('aria-valuemin')), max: Number(slider.getAttribute('aria-valuemax')) } : null,
    first: box ? (box.querySelector('.sketch-swatch') || {}).dataset.color : '', dark: document.body.classList.contains('vscode-dark') || (document.body.classList.contains('vscode-high-contrast') && !document.body.classList.contains('vscode-high-contrast-light')),
    ask: !!document.querySelector('.sketch-ask'), askFocus: document.activeElement ? (document.activeElement.textContent || '').trim() : '',
    focus: document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('sketch-base') ? 'canvas' : (document.activeElement || {}).id || '',
    value: document.getElementById('input').value, sent: document.querySelectorAll('#log .msg.user').length, status: document.body.dataset.status || '' };
}

/* In the page: the cards of the pictures attached, and of the newest the pixels unlike its corner, the canvas's colour
   it is on. */
function readCard() {
  const imgs = [...document.querySelectorAll('#attachments .att-chip.att-image img')];
  const img = imgs[imgs.length - 1];
  if (!img || !img.complete || !img.naturalWidth) return { cards: imgs.length, ink: -1 };
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const x = c.getContext('2d');
  x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  let ink = 0;
  for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 120) ink += 1;
  return { cards: imgs.length, ink, width: c.width, height: c.height };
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
    check(JSON.stringify(first.tools) === JSON.stringify(['pen*', 'text', 'shapes', 'eraser']) && first.hasRedo && first.undo && first.redo, say('the tools are the pen (picked), the text, Shapes and the eraser; Undo and Redo are off'), first);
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
    check(!!eraser && eraser.slider.now === 32 && eraser.slider.min === 4 && eraser.slider.max === 96 && JSON.stringify(eraser.tools) === JSON.stringify(['pen', 'text', 'shapes', 'eraser*']),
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
    /* Throws away the drawing and closes the editor. */
    const discard = async () => {
      await chat.click('.sketch-close', { timeout: 5000 }).catch(() => {});
      await settled((s) => s.ask || !s.open);
      await chat.locator('.sketch-ask-drop').click({ timeout: 3000 }).catch(() => {});
      return settled((s) => !s.open);
    };
    const press = async (fx, fy) => { const b = await box(); await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy); };

    /* The shapes, each picked from the menu under Shapes and dragged in a cell of its own. */
    last = null;
    const fresh = await open();
    if (check(!!fresh, say('it opens again'), fresh)) {
      await chat.click('.sketch-tool[data-tool="shapes"]', { timeout: 5000 }).catch(() => {});
      const menu = await settled((s) => s.menu === true);
      check(!!menu && JSON.stringify(menu.menuItems) === JSON.stringify(['Line', 'Arrow', 'Rectangle', 'Ellipse', 'Triangle', 'Diamond', 'Star', 'Heart']),
        say('Shapes opens a menu of the eight shapes'), menu && menu.menuItems);
      await page.keyboard.press('Escape');
      const off = await settled((s) => s.menu === false && s.open);
      check(!!off, say('Esc closes the menu and leaves the editor open'), await now());
      const drawn = [];
      for (const [i, k] of SHAPES.entries()) {
        await chat.click('.sketch-tool[data-tool="shapes"]', { timeout: 5000 }).catch(() => {});
        await settled((s) => s.menu === true, null, 3000);
        await chat.click(`.sketch-shape[data-shape="${k}"]`, { timeout: 5000 }).catch(() => {});
        const picked = await settled((s) => s.menu === false && s.pressedShape === k && s.shapesPressed === 'true', null, 3000);
        const cell = cellOf(i);
        const before = (await now({ region: cell })).region.n;
        await line(cell[0] + 0.02, cell[1] + 0.02, cell[2] - 0.02, cell[3] - 0.02, 10);
        const after = await settled((s) => s.region.n > before, { region: cell }, 3000);
        drawn.push({ k, picked: !!picked, before, after: after ? after.region.n : 0 });
      }
      check(drawn.every((d) => d.picked && d.after > 0), say('each of the eight shapes picked from the menu is the tool, Shapes pressed, and draws in its cell'), drawn);
      const shaped = await now();
      check(!!shaped.slider && shaped.slider.label === 'Stroke width' && shaped.slider.now === 12 && shaped.slider.min === 2 && shaped.slider.max === 48,
        say('with a shape the slider is the stroke width, 12 in 2 to 48'), shaped.slider);

      /* Shift makes a rectangle dragged long and low a square. */
      await chat.click('.sketch-tool[data-tool="shapes"]', { timeout: 5000 }).catch(() => {});
      await settled((s) => s.menu === true, null, 3000);
      await chat.click('.sketch-shape[data-shape="rectangle"]', { timeout: 5000 }).catch(() => {});
      await settled((s) => s.pressedShape === 'rectangle' && !s.menu, null, 3000);
      await page.keyboard.down('Shift');
      await line(0.1, 0.64, 0.36, 0.7, 10);
      await page.keyboard.up('Shift');
      const square = await settled((s) => s.region.n > 0, { region: [0.05, 0.6, 0.45, 0.99] }, 3000);
      const sq = square ? square.region : null;
      check(!!sq && sq.width > 80 && Math.abs(sq.width - sq.height) <= 3, say('Shift held while dragging a rectangle long and low makes it a square'), sq);

      /* The eraser cuts a shape: down through the rectangle's middle, its two sides left. */
      await chat.click('.sketch-tool[data-tool="eraser"]', { timeout: 5000 }).catch(() => {});
      const rect = cellOf(2);
      const mx = (rect[0] + rect[2]) / 2;
      await line(mx, rect[1] - 0.03, mx, rect[3] + 0.03, 10);
      const cutRect = await settled((s) => s.column === 0, { cut: mx, from: rect[1], to: rect[3] }, 10000);
      const side = await now({ cut: rect[0] + 0.02, from: rect[1], to: rect[3] });
      check(!!cutRect && side.column > 0, say('the eraser cuts the rectangle where it crosses it and leaves its sides'), { middle: cutRect && cutRect.column, side: side.column });

      /* The menu from the keyboard: the focus goes into it; Esc closes it and gives the focus back to Shapes; Enter picks. */
      await chat.focus('.sketch-tool[data-tool="shapes"]').catch(() => {});
      await page.keyboard.press('Enter');
      const kOpen = await settled((s) => s.menu === true && !!s.activeShape, null, 3000);
      await page.keyboard.press('Escape');
      const kShut = await settled((s) => s.menu === false && s.open && s.activeTool === 'shapes', null, 3000);
      check(!!kOpen && !!kShut, say('Shapes from the keyboard puts the focus in its menu, and Esc closes the menu, not the editor, the focus back on Shapes'), { open: kOpen && kOpen.activeShape, shut: await now() });
      await page.keyboard.press('Enter');
      await settled((s) => s.menu === true && !!s.activeShape, null, 3000);
      await page.keyboard.press('Tab');
      await page.keyboard.press('Enter');
      const kPick = await settled((s) => s.menu === false && s.pressedShape === 'arrow' && s.activeTool === 'shapes', null, 3000);
      check(!!kPick, say('from the keyboard Tab goes to the next shape and Enter picks it, the focus back on Shapes'), await now());
      await chat.click('.sketch-tool[data-tool="shapes"]', { timeout: 5000 }).catch(() => {});
      await settled((s) => s.menu === true, null, 3000);
      await shot('sketch-tools-04-shapes', { features: ['sketch shapes'], part: EDITOR,
        expect: 'Sketch\'s square editor: its tools a pill of a pen, a T, Shapes (pressed) and an eraser, and under the pill a small rounded menu of eight shape buttons in two rows of four (a line, an arrow, a rectangle, an ellipse; a triangle, a diamond, a five-pointed star, a heart), the arrow pressed; on the canvas the same eight shapes drawn in black outlines with round corners, the rectangle in the top row cut through its middle, and below them on the left a square.' });
      await press(0.8, 0.8);
      await settled((s) => s.menu === false, null, 3000);

      /* The text tool: its slider, a field where it is clicked, the words on the canvas with Esc. */
      await chat.click('.sketch-tool[data-tool="text"]', { timeout: 5000 }).catch(() => {});
      const textTool = await settled((s) => s.tools.includes('text*') && !!s.slider && s.slider.label === 'Text size', null, 3000);
      check(!!textTool && textTool.slider.now === 24 && textTool.slider.min === 8 && textTool.slider.max === 128, say('with the text tool the slider is the text size, 24 in 8 to 128'), textTool && textTool.slider);
      const region = [0.5, 0.62, 0.99, 0.8];
      await press(0.55, 0.68);
      const field = await settled((s) => !!s.field && s.field.focused, null, 3000);
      if (check(!!field, say('a click with the text tool opens a field there, which has the focus'), await now())) {
        await page.keyboard.type('Sketch words', { delay: 15 });
        const typed = await settled((s) => s.field && s.field.value === 'Sketch words', null, 3000);
        check(!!typed, say('what is typed goes into the field'), await now());
        await shot('sketch-tools-05-text', { features: ['sketch text'], part: EDITOR,
          expect: 'Sketch\'s square editor with the T pressed in its tools: on the canvas the eight shapes and the square, and at the lower right the words "Sketch words" in black, about 24 pixels high, with a caret after them, in a box marked by a dashed blue line.' });
        const sentB = (await now()).sent;
        for (const k of ['Control+j', 'Alt+Enter']) await page.keyboard.press(k);
        const chords = await now();
        check(chords.open && !!chords.field && chords.value === 'keep me' && chords.sent === sentB, say('in the field Ctrl+J and Alt+Enter leave the message box as it was and send nothing'), chords);
        const inkedB = (await now()).inked;
        await page.keyboard.type(' more', { delay: 15 });
        const more = (await settled((s) => s.field && s.field.value.endsWith(' more'), null, 3000)) || (await now());
        await page.keyboard.press(`${MOD}+z`);
        const own = await settled((s) => !!s.field && s.field.value.length < more.field.value.length, null, 3000);
        check(!!own && own.inked === inkedB && own.open, say(`${MOD}+Z in the field undoes its own typing, not the drawing`), { before: more.field && more.field.value, after: own && own.field.value });
        await page.keyboard.press('Escape');
        const put = await settled((s) => !s.field && s.open && s.focus === 'canvas', { region }, 3000);
        check(!!put && put.region.n > 0 && put.value === 'keep me', say('Esc puts the words on the canvas and leaves the editor open, the focus on the canvas'), put);

        /* Ctrl+Enter puts them on the canvas too; Ctrl+V pastes what VS Code's clipboard holds. */
        await call('await vscode.env.clipboard.writeText(arg); return true;', 'pasted words').catch(() => {});
        await press(0.55, 0.88);
        await settled((s) => !!s.field && s.field.focused, null, 3000);
        await page.keyboard.press(`${MOD}+v`);
        const pasted = await settled((s) => !!s.field && s.field.value === 'pasted words', null, 5000);
        check(!!pasted, say(`${MOD}+V in the field pastes what the clipboard holds`), await now());
        const sentC = (await now()).sent;
        await page.keyboard.press(`${MOD}+Enter`);
        const byEnter = await settled((s) => !s.field && s.open, { region: [0.5, 0.82, 0.99, 0.99] }, 3000);
        check(!!byEnter && byEnter.region.n > 0 && byEnter.value === 'keep me' && byEnter.sent === sentC,
          say(`${MOD}+Enter in the field puts the words on the canvas, the message box as it was and nothing sent`), byEnter);
      }

      /* Attach sketch while words are typed: the picture in the card has them. */
      await discard();
      last = null;
      const words = await open();
      if (check(!!words, say('it opens again'), words)) {
        const cardsB = (await chat.evaluate(readCard)).cards;
        await chat.click('.sketch-tool[data-tool="text"]', { timeout: 5000 }).catch(() => {});
        await press(0.3, 0.4);
        await settled((s) => !!s.field && s.field.focused, null, 3000);
        await page.keyboard.type('Hi there', { delay: 15 });
        await settled((s) => s.field && s.field.value === 'Hi there', null, 3000);
        await chat.click('.sketch-done', { timeout: 5000 }).catch(() => {});
        const gone = await settled((s) => !s.open, null, 8000);
        const card = await until(async () => { const r = await chat.evaluate(readCard); return r.cards > cardsB && r.ink > 0 ? r : null; }, 8000);
        check(!!gone && !!card, say('Attach sketch while words are typed attaches them: the card\'s picture has them'), card || await chat.evaluate(readCard));
        await chat.locator('#attachments .att-chip.att-image .att-remove').last().click({ timeout: 3000 }).catch(() => {});
        await until(async () => ((await chat.evaluate(readCard)).cards === cardsB ? true : null), 3000);
      }
    }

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
    if (check(!!narrow && narrow.sheet && !narrow.hasRedo && JSON.stringify(narrow.tools) === JSON.stringify(['pen*', 'shapes', 'eraser']), say('in a narrow chat the editor is the drawer: the pen, Shapes and the eraser, no text and no Redo'), narrow)) {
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
        expect: 'A narrow Claude Code conversation with Sketch\'s drawer risen from the bottom, about seven tenths of the height, with a short grab bar at its top edge: × at its top left, a pill with a pen (pressed), Shapes and an eraser in the middle, one Undo button at the top right and no Redo, a short line drawn on its canvas, and a row of colours along the bottom, scrolled, with the round check-mark button at the right.' });
      /* The drawer's Shapes opens its menu as it is pressed; a star picked from it draws. */
      const sh = await chat.locator('.sketch-tool[data-tool="shapes"]').boundingBox();
      if (sh) {
        await page.mouse.move(sh.x + sh.width / 2, sh.y + sh.height / 2);
        await page.mouse.down();
        const onPress = await settled((s) => s.menu === true, null, 3000);
        await page.mouse.up();
        const stays = await settled((s) => s.menu === true, null, 1000);
        await chat.click('.sketch-shape[data-shape="star"]', { timeout: 5000 }).catch(() => {});
        await settled((s) => s.menu === false && s.pressedShape === 'star', null, 3000);
        const starB = (await now({ region: [0.2, 0.2, 0.8, 0.45] })).region.n;
        await line(0.25, 0.22, 0.75, 0.43, 10);
        const star = await settled((s) => s.region.n > starB, { region: [0.2, 0.2, 0.8, 0.45] }, 3000);
        check(!!onPress && !!stays && !!star, say('the drawer\'s Shapes opens its menu as it is pressed, and a star picked from it draws'), { onPress: !!onPress, stays: !!stays, star: star && star.region.n });
      }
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

module.exports = { run, readEditor, readCard };
