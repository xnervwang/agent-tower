// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Sketch editor's box, as Codex's Sketch editor lays it out (media/sketch.js opens it the first time Sketch is
 * picked; sketch-editor.js holds the drawing, sketch-view.js the canvas).
 *
 * In a page at least 640 pixels wide when it opens it is a square box in the middle of the page; in a narrower one, as
 * a sidebar's page mostly is, a drawer from the bottom 70% of the view high, which closes when it is pressed on its own
 * edge, above or below the canvas, and dragged down past half its height (or flicked down), as Codex's does.
 * Which one is decided once, as it opens. Over the canvas: × at the top left, the tools in the middle (select, the pen,
 * the text, the shapes and the eraser; the drawer has no select and no text, as Codex's has none), Undo and Redo at the
 * top right (the drawer has no Redo, as Codex's has none), the width slider at the left, and along the bottom the
 * colours, a custom colour first, and Attach sketch. In the drawer the tools hide while a line is drawn.
 *
 * Shapes opens a menu of the eight shapes under it, four by two, as Codex's does; picking one makes it the tool and
 * closes the menu. Opened from the keyboard the focus goes into it, and Esc closes it, not the editor, and gives the
 * focus back to Shapes; a press anywhere else closes it too, and one on the canvas does nothing more.
 *
 * The width slider is the stroke width of the pen and the shapes (2–48), the text size of the text tool (8–128) and the
 * eraser's size (4–96), as Codex's Sketch has them. While words are typed the slider is theirs, and using it leaves the
 * words open to type in (data-sketch-keep-text, media/sketch-text.js overlay); a colour picked while they are typed puts
 * them on the canvas first, picked, and is then theirs, as Codex's does. While an object is picked the slider is its
 * width (or its words' size), one drag of it one step, and the colours its colour; what the eraser left of a line has
 * no width to change, and the slider is off over it with Codex's words for why.
 *
 * On the canvas with the select tool, as in Codex's: the arrow keys move the object picked a pixel, ten with Shift, a
 * run of them one step; Delete and Backspace take it away; Enter opens picked words to type in; Esc lets it go. Copy
 * and Paste, which VS Code gives the page as its own copy and paste, copy the object picked (and a text's words as plain
 * text) and paste a copy of it 12 pixels off, picked; a paste of anything else than what the box copied is left alone.
 *
 * Closing a box that holds a drawing, or while a line is being drawn, first asks "Discard changes?" (Keep editing,
 * Discard changes); × , Esc and a click outside the box close it. Esc first stops a line being drawn; on the canvas it
 * then turns the text tool back to select, and then lets the object picked go. Attach sketch is
 * off while the canvas is empty, and while the page cannot take the picture (a request waiting for its answer, a model
 * that takes no images: `offered()`), when the canvas is read-only too; the page's messages are looked at for that while
 * the box is open, and only then. Attaching exports the drawing (sketch-view.js exportDrawing) on the canvas's colour,
 * #212121 in a dark theme and white in a light one, and hands it to `attach`; the box closes once the page has taken it,
 * and when the page refuses it (`attach` gives { refused }), it stays open with the drawing and says the page's words
 * for why over the row of colours.
 *
 * A sketch attached before opens again as it was left (`again`, what `attach` was given with its picture as `sketch`):
 * its drawing, its history, its tool and its style, on a canvas of the size it was first drawn on, as Codex's reopens
 * one. Closing it then asks first only when the drawing is not the one attached, and Discard changes, or closing it
 * unchanged, puts the drawing attached back, its history cleared; Attach sketch with the drawing unchanged closes it
 * with the picture as it is, and with a new drawing hands it to `attach` to take the old picture's place.
 *
 * The box takes Tab and Esc as a dialog over the page does (`holdDialog`, Codex's on a Codex page), and it keeps from the
 * page the keys it uses and those the message box's own would act on: Undo (Ctrl+Z, Cmd+Z on a Mac), Redo
 * (Ctrl+Shift+Z, Cmd+Shift+Z, Ctrl+Y), Alt+Enter, Ctrl+J and Ctrl or Cmd+Enter go no further than the box. VS Code's
 * webview sends Undo and Redo on to VS Code when they get past the page, which would undo in the page a second time.
 *
 *   open({ page, win, offered, attach, closed, holdDialog, mac, again })   the box, open: { close, box, sketch }
 *   attach(picture, from, { sketch, added })   `sketch` to keep with the picture, `added()` once the page has it
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./sketch-doc.js') : root.ChatSketchDoc, node ? require('./sketch-editor.js') : root.ChatSketchEditor,
    node ? require('./sketch-view.js') : root.ChatSketchView, node ? require('./sketch-text.js') : root.ChatSketchText);
  if (node) module.exports = api;
  else root.ChatSketchUi = api;
}(typeof self !== 'undefined' ? self : this, (D, Ed, V, T) => {
  const WORDS = Object.freeze({
    title: 'Sketch editor', canvas: 'Sketch canvas', close: 'Close sketch editor', undo: 'Undo', redo: 'Redo', done: 'Attach sketch',
    saving: 'Saving sketch', tools: 'Drawing tools', colors: 'Ink color', pen: 'Pen', eraser: 'Eraser', strokeWidth: 'Stroke width',
    eraserSize: 'Eraser size', customColor: 'Choose a custom color', selected: 'Selected', notSelected: 'Not selected', select: 'Select',
    widthLocked: 'Width cannot be changed after partial erasing. Use the selection handles to resize.',
    discardTitle: 'Discard changes?', discardText: 'Your changes won\u2019t be saved', keep: 'Keep editing', discard: 'Discard changes',
    text: 'Text', shapes: 'Shapes', textSize: 'Text size', line: 'Line', arrow: 'Arrow', rectangle: 'Rectangle', ellipse: 'Ellipse',
    triangle: 'Triangle', diamond: 'Diamond', star: 'Star', heart: 'Heart',
  });
  /* The colours, as Codex's Sketch offers them: black first in a light theme, white in a dark one. */
  const LIGHT = Object.freeze([['#000000', 'black'], ['#6b7280', 'gray'], ['#92400e', 'brown'], ['#dc2626', 'red'], ['#f97316', 'orange'],
    ['#f59e0b', 'yellow'], ['#16a34a', 'green'], ['#0d9488', 'teal'], ['#06b6d4', 'cyan'], ['#2563eb', 'blue'], ['#4f46e5', 'indigo'],
    ['#9333ea', 'purple'], ['#db2777', 'pink']].map(Object.freeze));
  const DARK = Object.freeze([Object.freeze(['#ffffff', 'white']), ...LIGHT.slice(1)]);
  /* The custom colour's first value, before one is picked. */
  const CUSTOM_FIRST = '#a855f7';
  const NARROW = '(max-width: 639px)';
  /* The square box is the smaller of the view's width and height less its margins, at most this. */
  const MAX_SIDE = 720;
  /* The width slider shows its wedge this long as the box opens, as Codex's does, so it is seen. */
  const SLIDER_HINT_MS = 600;
  /* The canvas's colour, which the picture attached is on too. */
  const groundOf = (dark) => (dark ? '#212121' : '#ffffff');
  /* A dark theme: VS Code's dark and high contrast themes; a high contrast light one is light. */
  const isDark = (body) => !!body && !!body.classList && (body.classList.contains('vscode-dark')
    || (body.classList.contains('vscode-high-contrast') && !body.classList.contains('vscode-high-contrast-light')));
  const swatches = (dark) => (dark ? DARK : LIGHT);
  /* The tools of the square box and of the drawer, as Codex's have them, those the editor has (sketch-editor.js TOOLS;
     Shapes is the button of its menu of D.SHAPES). */
  const SQUARE_TOOLS = Object.freeze(['select', 'pen', 'text', 'shapes', 'eraser']);
  const SHEET_TOOLS = Object.freeze(['pen', 'shapes', 'eraser']);
  const toolsOf = (sheet) => (sheet ? SHEET_TOOLS : SQUARE_TOOLS).filter((t) => (t === 'shapes' ? D.SHAPES.every((k) => Ed.TOOLS.includes(k)) : Ed.TOOLS.includes(t)));
  /* What the width slider sets for snapshot `s` of the editor: its range, its value, its name, which of the three, and
     whether it is off over an ink picked (`locked`). With an object picked it is the object's width or its words' size,
     with words typed their size. */
  function sliderOf(s) {
    const o = s.activeTool === 'eraser' ? null : s.selection || null;
    const kind = s.activeTool === 'eraser' ? 'eraser' : s.activeTool === 'text' || s.textEdit || (o && o.kind === 'text') ? 'text' : 'stroke';
    let value = kind === 'eraser' ? s.eraserSizePx : kind === 'text' ? s.textSizePx : s.drawingWidthPx;
    if (s.textEdit && Number.isFinite(s.scale)) value = s.textEdit.style.size * s.scale;
    else if (o && s.selectionWidthPx != null) value = s.selectionWidthPx;
    const r = Ed.widthRange(kind === 'eraser' ? 'eraser' : kind === 'text' ? 'text' : 'pen', value);
    return { min: r.min, max: r.max, value, kind, label: kind === 'eraser' ? WORDS.eraserSize : kind === 'text' ? WORDS.textSize : WORDS.strokeWidth,
      locked: !!o && o.kind === 'ink' };
  }
  /* The type the box's copy of an object is put on the clipboard under. */
  const CLIP = 'application/x-agent-tower-sketch-object';
  /* The page's words for why it did not take the sketch, from what `attach` gave; '' once it took it. */
  const refusalOf = (r) => (r && typeof r === 'object' && typeof r.refused === 'string' ? r.refused : '');
  /* What key event `e` asks the box for: 'undo', 'redo', or 'keep' for a key the message box would act on. */
  function keyOf(e, mac) {
    if (!e || e.isComposing) return null;
    const k = String(e.key || '').toLowerCase();
    const cmd = mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
    if (cmd && !e.altKey && k === 'z') return e.shiftKey ? 'redo' : 'undo';
    if (e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && k === 'y') return 'redo';
    if (k === 'enter' && (e.altKey || e.ctrlKey || e.metaKey)) return 'keep';
    if (k === 'j' && e.ctrlKey && !e.metaKey && !e.altKey) return 'keep';
    return null;
  }
  /* Whether `t` takes typed keys itself (Undo there is its own), a colour or range input aside. */
  const typesIn = (t) => !!t && (t.isContentEditable || (typeof t.matches === 'function' && t.matches('textarea, select, input:not([type="color"]):not([type="range"])')));

  /* The icons of Codex's Sketch editor (ThirdPartyNotices.txt), 16 units: its buttons', its tools' (select's is Codex's
     rounded cursor), Shapes' and each shape's in the menu (the ellipse's is Codex's circle). */
  const ICONS = Object.freeze({
    select: '<path fill="none" d="M7.5054 12.44927C7.12667 13.26073 5.95423 13.20367 5.65619 12.3592L2.69589 3.97171C2.41623 3.17931 3.17931 2.41623 3.97171 2.69589L12.3592 5.65619C13.20367 5.95423 13.26073 7.12667 12.44927 7.5054L9.40793 8.92467C9.19507 9.024 9.024 9.19507 8.92467 9.40793L7.5054 12.44927Z" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" />',
    close: '<path d="M11.875 3.375c0.2125-0.2 0.5375-0.2 0.75 0 0.2 0.2125 0.2 0.5375 0 0.75l-3.8875 3.875 3.8875 3.875c0.2 0.2125 0.2 0.5375 0 0.75-0.2125 0.2-0.5375 0.2-0.75 0l-3.875-3.8875-3.875 3.8875c-0.2125 0.2-0.5375 0.2-0.75 0-0.2-0.2125-0.2-0.5375 0-0.75l3.8875-3.875-3.8875-3.875c-0.2-0.2125-0.2-0.5375 0-0.75 0.2125-0.2 0.5375-0.2 0.75 0l3.875 3.8875 3.875-3.8875z" fill="currentColor"/>',
    undo: '<path d="M4.9625 2.3c0.2125-0.2125 0.5375-0.2125 0.75 0 0.2 0.2 0.2 0.5375 0 0.7375l-1.825 1.825h5.45c2.4875 0 4.525 2 4.525 4.4875 0 2.5-2.0375 4.5125-4.525 4.5125h-2.7c-0.2875 0-0.525-0.2375-0.525-0.525 0-0.2875 0.2375-0.525 0.525-0.525h2.7c1.9125 0 3.475-1.55 3.475-3.4625 0-1.9-1.5625-3.4375-3.475-3.4375h-5.35l1.725 1.7125c0.2 0.2125 0.2 0.5375 0 0.75-0.2125 0.2-0.5375 0.2-0.75 0l-2.4875-2.5c-0.3-0.3-0.3-0.7875 0-1.0875l2.4875-2.4875z" fill="currentColor"/>',
    redo: '<path d="M10.1875 2.35c0.2-0.2125 0.5375-0.2125 0.7375 0l2.4875 2.475c0.3375 0.3375 0.3375 0.8875 0 1.225l-2.4875 2.475c-0.2 0.2125-0.5375 0.2125-0.7375 0-0.2-0.2-0.2-0.5375 0-0.7375l1.825-1.825h-5.375c-1.875 0-3.3875 1.525-3.3875 3.4125 0 1.8625 1.5125 3.3875 3.3875 3.3875h2.9375c0.2875 0 0.525 0.225 0.525 0.525 0 0.2875-0.2375 0.525-0.525 0.525h-2.9375c-2.45 0-4.4375-2-4.4375-4.4375 0-2.45 1.975-4.4625 4.4375-4.4625h5.375l-1.825-1.825c-0.2-0.2-0.2-0.5375 0-0.7375z" fill="currentColor"/>',
    check: '<path d="M12.725 3c0.1625-0.2375 0.4875-0.3 0.725-0.1375 0.2375 0.1625 0.3 0.4875 0.1375 0.725l-6.3875 9.2625c-0.225 0.3125-0.675 0.3625-0.95 0.0875l-3.7875-3.7625c-0.2125-0.2-0.2125-0.525 0-0.7375 0.2-0.2 0.5375-0.2 0.7375 0l3.425 3.4 6.1-8.8375z" fill="currentColor"/>',
    pen: '<path d="M0.241211 11.541C0.0804036 11.3678 0 11.1699 0 10.9473C0 10.7184 0.0834961 10.5174 0.250488 10.3442L1.8833 8.71143C3.52848 7.06624 4.94792 5.67773 6.1416 4.5459C7.33529 3.41406 8.3527 2.51107 9.19385 1.83691C10.035 1.15658 10.7524 0.680339 11.3462 0.408203C11.9399 0.136068 12.4564 0.0432943 12.8955 0.129883C13.3346 0.216471 13.7459 0.451497 14.1294 0.834961C14.519 1.22461 14.7324 1.66064 14.7695 2.14307C14.8066 2.6193 14.6737 3.16976 14.3706 3.79443C14.0675 4.41911 13.6037 5.14583 12.979 5.97461C12.3543 6.7972 11.575 7.74658 10.6411 8.82275C9.60205 10.0164 8.79183 11.0091 8.21045 11.8008C7.62907 12.5863 7.25488 13.2109 7.08789 13.6748C6.92708 14.1325 6.95182 14.4634 7.16211 14.6675C7.33529 14.8468 7.60433 14.8685 7.96924 14.7324C8.34033 14.5964 8.82894 14.2902 9.43506 13.814C10.0474 13.3315 10.8081 12.6636 11.7173 11.8101C12.7254 10.8514 13.6068 10.1092 14.3613 9.5835C15.1159 9.0516 15.7653 8.74854 16.3096 8.67432C16.86 8.59391 17.3332 8.75472 17.729 9.15674C18.0259 9.44743 18.1836 9.79069 18.2021 10.1865C18.2207 10.5762 18.1156 11.0369 17.8867 11.5688C17.6641 12.1007 17.3332 12.7285 16.894 13.4521C16.6095 13.9284 16.3714 14.3273 16.1797 14.6489C15.988 14.9644 15.855 15.2087 15.7808 15.3818C15.7127 15.5488 15.7096 15.6632 15.7715 15.7251C15.8271 15.7808 15.9323 15.7684 16.0869 15.688C16.2415 15.6014 16.4518 15.4499 16.7178 15.2334C16.9899 15.0107 17.3239 14.717 17.7197 14.3521C17.8929 14.1851 18.0908 14.1016 18.3135 14.1016C18.5423 14.1016 18.7402 14.182 18.9072 14.3428C19.0804 14.516 19.1608 14.7201 19.1484 14.9551C19.1423 15.1901 19.0371 15.4066 18.833 15.6045C17.9362 16.5199 17.1322 17.0981 16.4209 17.3394C15.7096 17.5806 15.1313 17.4785 14.686 17.0332C14.3953 16.7487 14.2345 16.4271 14.2036 16.0684C14.1727 15.7096 14.2253 15.3354 14.3613 14.9458C14.4974 14.55 14.6768 14.1479 14.8994 13.7397C15.1221 13.3315 15.3447 12.9357 15.5674 12.5522C15.9199 11.9461 16.2044 11.4637 16.4209 11.105C16.6436 10.7401 16.6745 10.4741 16.5137 10.3071C16.4209 10.2205 16.2725 10.2236 16.0684 10.3164C15.8704 10.403 15.6169 10.57 15.3076 10.8174C15.0046 11.0648 14.652 11.3771 14.25 11.7544C13.8542 12.1255 13.4089 12.5492 12.9141 13.0254C12.4316 13.4954 11.9368 13.95 11.4297 14.3892C10.9225 14.8283 10.4185 15.2148 9.91748 15.5488C9.4165 15.8828 8.93099 16.1364 8.46094 16.3096C7.99089 16.4827 7.54557 16.5384 7.125 16.4766C6.70443 16.4209 6.31787 16.2199 5.96533 15.8735C5.5695 15.4777 5.34993 15.0386 5.30664 14.5562C5.26953 14.0675 5.3623 13.5511 5.58496 13.0068C5.80762 12.4564 6.11686 11.8905 6.5127 11.3091C6.91471 10.7215 7.36312 10.1278 7.85791 9.52783C8.35889 8.92171 8.86296 8.32178 9.37012 7.72803C9.98861 6.99821 10.5545 6.32715 11.0679 5.71484C11.5812 5.09635 12.008 4.54281 12.3481 4.0542C12.6945 3.56559 12.9233 3.1512 13.0347 2.81104C13.1522 2.47087 13.1213 2.2111 12.9419 2.03174C12.744 1.82764 12.4626 1.78434 12.0977 1.90186C11.7327 2.01318 11.2782 2.26986 10.7339 2.67188C10.1896 3.07389 9.54639 3.61816 8.8042 4.30469C8.0682 4.98503 7.22396 5.79525 6.27148 6.73535C5.31901 7.66927 4.25212 8.72689 3.0708 9.9082L1.43799 11.541C1.271 11.708 1.07308 11.7946 0.844238 11.8008C0.615397 11.8008 0.414388 11.7142 0.241211 11.541Z" fill="currentColor" transform="translate(1.48 2) scale(0.68)"/>',
    text: '<path d="M12.0125 4.8625c-0.2875 0-0.525-0.2375-0.525-0.525v-0.65h-2.9625v8.625h1.2875c0.2875 0 0.525 0.2375 0.525 0.525 0 0.2875-0.2375 0.525-0.525 0.525h-3.625c-0.2875 0-0.525-0.2375-0.525-0.525 0-0.2875 0.2375-0.525 0.525-0.525h1.2875v-8.625h-2.9625v0.65c0 0.2875-0.2375 0.525-0.525 0.525-0.2875 0-0.525-0.2375-0.525-0.525v-1.175c0-0.2875 0.2375-0.525 0.525-0.525h8.025c0.2875 0 0.525 0.2375 0.525 0.525v1.175c0 0.2875-0.2375 0.525-0.525 0.525z" fill="currentColor"/>',
    shapes: '<path fill="none" d="M10.2 5.8C10.2 3.36994 8.23008 1.4 5.8 1.4C3.36994 1.4 1.4 3.36994 1.4 5.8C1.4 8.23008 3.36994 10.2 5.8 10.2" stroke="currentColor" stroke-width="1.05" stroke-linecap="round" /><rect fill="none" x="5.8" y="5.8" width="8.4" height="8.4" rx="1.6" stroke="currentColor" stroke-width="1.05" />',
    line: '<path fill="none" d="M4.22667 11.77333L11.77333 4.22667" stroke="currentColor" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round" />',
    arrow: '<path fill="none" d="M3.66667 12.33333L12.33333 3.66667M6.66667 3.66667H12.33333V9.33333" stroke="currentColor" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round" />',
    rectangle: '<rect fill="none" x="3" y="3.5" width="10" height="10" rx="1" stroke="currentColor" stroke-width="1.05" />',
    ellipse: '<circle fill="none" cx="8" cy="8.33333" r="5.16667" stroke="currentColor" stroke-width="1.05" />',
    triangle: '<path fill="none" d="M8 3.5L13.30667 13H2.69333L8 3.5Z" stroke="currentColor" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round" />',
    diamond: '<path fill="none" d="M8 3.5L13.89333 8.5L8 13.5L2.10667 8.5L8 3.5Z" stroke="currentColor" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round" />',
    star: '<path fill="none" d="M8 3.5L9.50667 7.01333L13.42 7.32L10.44 9.79333L11.34667 13.5L8 11.51333L4.65333 13.5L5.56 9.79333L2.58 7.32L6.49333 7.01333L8 3.5Z" stroke="currentColor" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round" />',
    heart: '<path fill="none" d="M8 13.5L3.15333 9C1 7 2.43333 3.5 5 3.5C6.36667 3.5 7.36 4.21333 8 5.16667C8.64 4.21333 9.63333 3.5 11 3.5C13.56667 3.5 15 7 12.84667 9L8 13.5Z" stroke="currentColor" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round" />',
    eraser: '<path d="M8.4875 1.85c0.55-0.175 1.1375-0.175 1.6875 0 0.3375 0.1125 0.6375 0.3125 0.95 0.575 0.3 0.25 0.6375 0.6 1.075 1.025l0.35 0.3625c0.425 0.425 0.775 0.7625 1.025 1.075 0.2625 0.3 0.4625 0.6 0.575 0.9375 0.175 0.55 0.175 1.1375 0 1.6875-0.1125 0.3375-0.3125 0.6375-0.575 0.9375-0.25 0.3-0.6 0.65-1.025 1.075l-3.025 3.025c-0.425 0.425-0.775 0.775-1.075 1.025-0.3 0.2625-0.6 0.4625-0.9375 0.575-0.55 0.175-1.1375 0.175-1.6875 0-0.3375-0.1125-0.6375-0.3125-0.9375-0.575-0.3125-0.25-0.65-0.6-1.075-1.025l-0.3625-0.35c-0.425-0.4375-0.775-0.775-1.025-1.075-0.2625-0.3125-0.4625-0.6-0.575-0.95-0.175-0.55-0.175-1.1375 0-1.6875 0.1125-0.3375 0.3125-0.6375 0.575-0.9375 0.25-0.3 0.6-0.65 1.025-1.075l3.025-3.025c0.425-0.425 0.775-0.775 1.075-1.025 0.3-0.2625 0.6-0.4625 0.9375-0.575zM4 7.4125c-0.3375 0.3375-0.5875 0.6-0.775 0.8125-0.225 0.2625-0.325 0.4375-0.375 0.5875-0.1125 0.3375-0.1125 0.7 0 1.0375 0.05 0.1625 0.15 0.3375 0.375 0.5875 0.2125 0.2625 0.525 0.575 0.975 1.0125l0.35 0.3625c0.4375 0.4375 0.75 0.75 1.0125 0.9625 0.25 0.225 0.425 0.325 0.5875 0.375 0.3375 0.1125 0.7 0.1125 1.0375 0 0.15-0.05 0.325-0.15 0.5875-0.375 0.2125-0.1875 0.475-0.4375 0.8125-0.775l-4.5875-4.5875zM9.85 2.85c-0.3375-0.1125-0.7-0.1125-1.0375 0-0.15 0.05-0.325 0.15-0.5875 0.375-0.2625 0.2125-0.5625 0.525-1.0125 0.975l-2.475 2.4625 4.6 4.6 2.475-2.475c0.4375-0.45 0.75-0.75 0.9625-1.0125 0.225-0.2625 0.325-0.4375 0.375-0.5875 0.1125-0.3375 0.1125-0.7 0-1.0375-0.05-0.1625-0.15-0.3375-0.375-0.5875-0.2125-0.2625-0.525-0.575-0.9625-1.0125l-0.3625-0.35c-0.4375-0.45-0.75-0.7625-1.0125-0.975-0.25-0.225-0.425-0.325-0.5875-0.375z" fill-rule="evenodd" clip-rule="evenodd" fill="currentColor"/>',
  });
  const svg = (name) => `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;

  /* The controls in `box` that take the focus, in their order. */
  const focusables = (box) => [...box.querySelectorAll('button, input, [tabindex]')]
    .filter((x) => x.tabIndex >= 0 && !x.disabled && !x.closest('[hidden]') && x.getClientRects().length > 0);
  /* Tab and Esc held in `box` while it is open, as a modal dialog over the page takes them: Tab goes round its controls,
     Esc runs `dismiss`, and the focus moved out of it some other way goes back to the control that had it last. Codex's
     own does this on a Codex page (codex-chrome.js holdDialog); this one on the others. Returns what lets them go. */
  function hold(doc, box, { dismiss } = {}) {
    let last = null;
    const onKey = (e) => {
      if (e.key === 'Escape' && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        if (typeof dismiss === 'function') dismiss();
        return;
      }
      if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
      const list = focusables(box);
      if (!list.length) return;
      e.preventDefault();
      e.stopPropagation();
      const at = list.indexOf(doc.activeElement);
      list[at < 0 ? (e.shiftKey ? list.length - 1 : 0) : (at + (e.shiftKey ? list.length - 1 : 1)) % list.length].focus();
    };
    const onIn = (e) => {
      if (e.target && box.contains(e.target)) { last = e.target; return; }
      const back = last && box.contains(last) && focusables(box).includes(last) ? last : focusables(box)[0];
      if (back) back.focus();
    };
    doc.addEventListener('keydown', onKey, true);
    doc.addEventListener('focusin', onIn, true);
    return () => { doc.removeEventListener('keydown', onKey, true); doc.removeEventListener('focusin', onIn, true); };
  }

  function open({ page = document, win = window, offered = () => true, attach = () => {}, closed = () => {}, holdDialog = null, mac = false, again = null } = {}) {
    const dark = isDark(page.body);
    const ground = groundOf(dark);
    const media = (q) => typeof win.matchMedia === 'function' && win.matchMedia(q).matches;
    const sheet = media(NARROW);
    const still = media('(prefers-reduced-motion: reduce)');
    const family = (() => { try { return win.getComputedStyle(page.body).fontFamily || 'sans-serif'; } catch (_) { return 'sans-serif'; } })();
    /* A sketch attached before (`again`, the `sketch` it was attached with) opens as it was left: its drawing, its
       history, its tool and its style, on a canvas of the size it was drawn on. */
    const sketch = again && again.editor ? again : null;
    const words = sketch ? sketch.words : T.layouter({ page, family });
    /* The drawer, which has no select tool, keeps a shape's tool once it is drawn, as Codex's does. */
    const editor = sketch ? sketch.editor : Ed.create({ color: dark ? '#ffffff' : '#000000', text: words, selectAfter: !sheet });
    editor.setSelectAfter(!sheet);
    /* The drawer has its own tools: a sketch opened again in it from the select or the text tool has the pen, as
       Codex's drawer puts its last drawing tool back. */
    if (sheet && !toolsOf(true).includes(editor.getSnapshot().activeTool) && !D.isShape(editor.getSnapshot().activeTool)) editor.setTool('pen');
    const holdFn = typeof holdDialog === 'function' ? holdDialog : hold;
    const make = (tag, cls, text) => { const e = page.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    /* A button that leaves the focus where it is when pressed with the pointer, as Codex's editor's buttons do. */
    const button = (cls, label, icon) => {
      const b = make('button', `sketch-btn ${cls}`);
      b.type = 'button';
      b.title = label;
      b.setAttribute('aria-label', label);
      b.innerHTML = svg(icon);
      b.addEventListener('pointerdown', (e) => e.preventDefault());
      return b;
    };
    let uid = 0;
    const idOf = (name) => `sketch-${name}-${Date.now().toString(36)}-${++uid}`;

    const backdrop = make('div', `sketch-backdrop${still ? '' : ' fades'}`);
    const box = make('div', `sketch-box ${sheet ? 'sheet' : 'square'}${dark ? ' dark' : ' light'}`);
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', WORDS.title);
    box.style.setProperty('--sketch-ground', ground);
    box.style.setProperty('--sketch-max', `${MAX_SIDE}px`);
    const form = make('form', 'sketch-form');
    form.noValidate = true;
    const frame = make('div', 'sketch-frame');
    const surface = make('div', 'sketch-surface');
    surface.dataset.sketchCanvasSurface = '';

    const top = make('div', 'sketch-top');
    const close = button('sketch-close', WORDS.close, 'close');
    const tools = make('fieldset', 'sketch-tools');
    tools.setAttribute('aria-label', WORDS.tools);
    const toolBtns = toolsOf(sheet).map((t) => {
      const b = button('sketch-tool', WORDS[t], t);
      b.dataset.tool = t;
      if (t !== 'shapes') b.addEventListener('click', () => { closeMenu(); editor.setTool(t); });
      return b;
    });
    tools.append(...toolBtns);
    /* ---- the shapes' menu ---- */
    const shapesBtn = toolBtns.find((b) => b.dataset.tool === 'shapes') || null;
    const menu = make('div', 'sketch-shapes-menu');
    menu.id = idOf('shapes');
    menu.setAttribute('role', 'dialog');
    menu.setAttribute('aria-label', WORDS.shapes);
    menu.hidden = true;
    const grid = make('div', 'sketch-shapes-grid');
    const shapeBtns = D.SHAPES.map((k) => {
      const b = button('sketch-shape', WORDS[k], k);
      b.dataset.shape = k;
      b.addEventListener('click', () => { editor.setTool(k); closeMenu({ back: !byPointer || sheet }); });
      return b;
    });
    grid.append(...shapeBtns);
    menu.append(grid);
    let menuOpen = false;
    let byPointer = false;
    if (shapesBtn) {
      shapesBtn.setAttribute('aria-haspopup', 'dialog');
      shapesBtn.setAttribute('aria-expanded', 'false');
      shapesBtn.setAttribute('aria-controls', menu.id);
      /* As Codex's: the drawer opens it as it is pressed, the box as it is clicked; from the keyboard (a click of no
         pointer) it opens with the focus in it. */
      shapesBtn.addEventListener('pointerdown', () => { byPointer = true; if (sheet) toggleMenu(true); });
      shapesBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.detail === 0) { byPointer = false; toggleMenu(false); } else if (!sheet) toggleMenu(true);
      });
      shapesBtn.addEventListener('keydown', () => { byPointer = false; });
    }
    const history = make('div', 'sketch-history');
    const undo = button('sketch-undo', WORDS.undo, 'undo');
    const redo = sheet ? null : button('sketch-redo', WORDS.redo, 'redo');
    undo.addEventListener('click', () => editor.undo());
    if (redo) redo.addEventListener('click', () => editor.redo());
    history.append(undo, ...(redo ? [redo] : []));
    top.append(close, tools, history);

    const side = make('div', 'sketch-side');
    const slider = make('div', 'sketch-slider');
    slider.setAttribute('role', 'slider');
    slider.setAttribute('aria-orientation', 'vertical');
    slider.tabIndex = 0;
    slider.dataset.sketchKeepText = '';
    const wedge = make('div', 'sketch-wedge');
    wedge.setAttribute('aria-hidden', 'true');
    const thumb = make('span', 'sketch-thumb');
    thumb.setAttribute('aria-hidden', 'true');
    slider.append(wedge, thumb);
    side.append(slider);

    const bottom = make('div', 'sketch-bottom');
    const colorsWrap = make('div', 'sketch-colors-wrap');
    const colors = make('fieldset', 'sketch-colors');
    colors.setAttribute('aria-label', WORDS.colors);
    colors.dataset.sketchKeepText = '';
    const custom = make('label', 'sketch-custom');
    const customInput = make('input', 'sketch-custom-input');
    customInput.type = 'color';
    customInput.value = CUSTOM_FIRST;
    const stateId = idOf('custom');
    customInput.setAttribute('aria-describedby', stateId);
    const customMark = make('span', 'sketch-custom-mark');
    customMark.setAttribute('aria-hidden', 'true');
    const customDot = make('span', 'sketch-custom-dot');
    customMark.append(make('span', 'sketch-custom-gap'), customDot);
    custom.append(make('span', 'sketch-sr', WORDS.customColor), customInput, customMark);
    const customState = make('span', 'sketch-sr', WORDS.notSelected);
    customState.id = stateId;
    const swatchBtns = swatches(dark).map(([c, name]) => {
      const b = make('button', 'sketch-swatch');
      b.type = 'button';
      b.dataset.color = c;
      b.style.backgroundColor = c;
      b.setAttribute('aria-label', `Use ${name}`);
      b.addEventListener('pointerdown', (e) => e.preventDefault());
      b.addEventListener('click', () => pick(c));
      return b;
    });
    colors.append(make('legend', 'sketch-sr', WORDS.colors), custom, customState, ...swatchBtns);
    colorsWrap.append(colors);
    const done = make('button', 'sketch-btn sketch-done');
    done.type = 'submit';
    done.innerHTML = svg('check');
    done.addEventListener('pointerdown', (e) => e.preventDefault());
    bottom.append(colorsWrap, done);
    /* Why the page did not take the sketch, over the row of colours until the drawing changes. */
    const note = make('div', 'sketch-note');
    note.setAttribute('role', 'status');
    note.hidden = true;
    frame.append(surface, top, side, note, bottom, menu);
    form.append(frame);
    box.append(form);
    backdrop.append(box);
    page.body.append(backdrop);

    /* The drawing's units are the canvas's CSS pixels as the box first opens on it, kept when it opens again. */
    const size = sketch && sketch.size ? sketch.size : { width: frame.clientWidth || 400, height: frame.clientHeight || 400 };
    /* What the page keeps with the picture attached, to open the sketch again (media/sketch.js): the editor, its
       measure of words, the canvas's size and the drawing last attached (`saved`). */
    const kept = sketch || { editor, words, size, saved: null };
    const view = V.create({ editor, surface, size, background: ground, doc: page, win, label: WORDS.canvas, text: words });
    view.fit(frame);
    const sizes = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(() => view.fit(frame)) : null;
    if (sizes) sizes.observe(frame);

    let saving = false;
    let ended = false;
    let asking = null;
    let release = () => {};

    /* A colour picked, as Codex's takes one: words being typed go on the canvas first, picked; the object picked takes
       it, a go of the colour picker one step (`group`); the eraser, or select with nothing picked, turns into the pen. */
    function pick(c, group = null) {
      if (editor.getSnapshot().readOnly) return;
      if (editor.getSnapshot().textEdit) { editor.commitText(); view.canvas.focus({ preventScroll: true }); }
      editor.setColor(c, { group });
      const s = editor.getSnapshot();
      if (s.activeTool === 'eraser' || (s.activeTool === 'select' && !s.selection)) editor.setTool('pen');
    }

    /* Where the menu goes: under Shapes, its middle under Shapes' middle, 10 pixels inside the box's edges. */
    function placeMenu() {
      if (!shapesBtn) return;
      const f = frame.getBoundingClientRect(), b = shapesBtn.getBoundingClientRect();
      const w = menu.offsetWidth, h = menu.offsetHeight;
      const left = D.clamp(b.left + b.width / 2 - f.left - w / 2, 10, Math.max(10, f.width - w - 10));
      const below = b.bottom - f.top + 8;
      const top = below + h + 10 <= f.height ? below : Math.max(10, b.top - f.top - 8 - h);
      Object.assign(menu.style, { left: `${left}px`, top: `${top}px` });
    }
    function openMenu(pointer) {
      if (!shapesBtn || menuOpen || editor.getSnapshot().readOnly) return;
      menuOpen = true;
      byPointer = pointer;
      menu.hidden = false;
      shapesBtn.setAttribute('aria-expanded', 'true');
      placeMenu();
      paint();
      if (!pointer) (shapeBtns.find((b) => b.getAttribute('aria-pressed') === 'true') || shapeBtns[0]).focus({ preventScroll: true });
    }
    /* The menu closed, the focus given back to Shapes when `back` (it was opened from the keyboard, or Esc closed it). */
    function closeMenu({ back = false } = {}) {
      if (!menuOpen) return;
      menuOpen = false;
      menu.hidden = true;
      if (shapesBtn) shapesBtn.setAttribute('aria-expanded', 'false');
      if (back && shapesBtn && !ended) shapesBtn.focus({ preventScroll: true });
    }
    const toggleMenu = (pointer) => (menuOpen ? closeMenu({ back: !pointer }) : openMenu(pointer));
    /* A press outside the menu and Shapes closes it; one on the canvas or off the box does nothing more. */
    const outside = (e) => {
      if (!menuOpen || menu.contains(e.target) || (shapesBtn && shapesBtn.contains(e.target))) return;
      if (surface.contains(e.target) || !box.contains(e.target)) { e.preventDefault(); e.stopPropagation(); }
      closeMenu();
    };
    page.addEventListener('pointerdown', outside, true);
    /* A go of the colour picker, from the click that opens it: its changes to the object picked undo at once. */
    let colorGo = null;
    customInput.addEventListener('click', () => { colorGo = idOf('color'); pick(customInput.value, colorGo); });
    customInput.addEventListener('input', () => pick(customInput.value, colorGo));

    /* ---- the width slider ---- */
    let dragging = false, hovered = false, keyed = false, hinting = !still;
    const sliderOff = () => slider.getAttribute('aria-disabled') === 'true';
    const expand = () => slider.classList.toggle('open', !sliderOff() && (hinting || hovered || dragging || keyed));
    const hintTimer = win.setTimeout(() => { hinting = false; expand(); }, SLIDER_HINT_MS);
    const valueAt = (y) => {
      const r = slider.getBoundingClientRect();
      const run = Math.max(1, r.height - 32);
      const f = D.clamp(1 - (y - r.top - 16) / run, 0, 1);
      const sl = rangeNow(editor.getSnapshot());
      return Math.round(sl.min + f * (sl.max - sl.min));
    };
    /* The slider's range while one object is picked, which keeps what it has grown to for that object. */
    let held = null;
    const rangeNow = (s) => {
      const sl = sliderOf(s);
      const id = sl.kind === 'eraser' ? null : s.textEdit ? `t${s.textEdit.key}` : s.selectionId;
      if (id == null) { held = null; return sl; }
      const keep = held && held.id === id;
      held = { id, min: keep ? Math.min(held.min, sl.min) : sl.min, max: keep ? Math.max(held.max, sl.max) : sl.max };
      return { ...sl, min: held.min, max: held.max };
    };
    /* One drag of the slider, which changes the object picked as one step. */
    let sliderGo = null;
    const setValue = (v) => {
      const s = editor.getSnapshot();
      if (s.readOnly) return;
      const sl = rangeNow(s);
      if (sl.locked) return;
      const w = D.clamp(Math.round(v), sl.min, sl.max);
      if (sl.kind === 'eraser') editor.setEraserSize(w);
      else if (s.textEdit) editor.setTextSize(w);
      else if (s.selection) editor.setPickedSize(w, { group: sliderGo });
      else if (sl.kind === 'text') editor.setTextSize(w); else editor.setWidth(w);
    };
    /* The field words were being typed in when the slider was pressed, which has the focus again once it is let go, as
       Codex's slider gives it back. */
    let typing = null;
    slider.addEventListener('pointerdown', (e) => {
      if (sliderOff() || e.button !== 0) { e.preventDefault(); return; }
      e.preventDefault();
      const field = view.textField();
      typing = field && page.activeElement === field ? field : null;
      slider.focus({ preventScroll: true });
      keyed = false;
      dragging = true;
      sliderGo = idOf('width');
      try { slider.setPointerCapture(e.pointerId); } catch (_) { /* the pointer went already */ }
      setValue(valueAt(e.clientY));
      expand();
    });
    slider.addEventListener('pointermove', (e) => {
      const r = wedge.getBoundingClientRect();
      hovered = e.pointerType !== 'touch' && e.clientX >= r.left && e.clientX <= r.right;
      if (dragging) setValue(valueAt(e.clientY));
      expand();
    });
    const stopDrag = () => {
      dragging = false;
      sliderGo = null;
      const field = typing;
      typing = null;
      if (field && field.isConnected && slider.contains(page.activeElement)) field.focus({ preventScroll: true });
      expand();
    };
    slider.addEventListener('pointerup', stopDrag);
    slider.addEventListener('pointercancel', stopDrag);
    slider.addEventListener('lostpointercapture', stopDrag);
    slider.addEventListener('pointerleave', () => { hovered = false; expand(); });
    slider.addEventListener('focus', () => { keyed = !dragging && slider.matches(':focus-visible'); expand(); });
    slider.addEventListener('blur', () => { keyed = false; expand(); });
    slider.addEventListener('keydown', (e) => {
      if (sliderOff() || e.altKey || e.ctrlKey || e.metaKey) return;
      const sl = rangeNow(editor.getSnapshot());
      const steps = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 };
      let v = null;
      if (Object.prototype.hasOwnProperty.call(steps, e.key)) v = sl.value + steps[e.key] * (e.shiftKey ? 10 : 1);
      else if (e.key === 'Home') v = sl.min;
      else if (e.key === 'End') v = sl.max;
      if (v == null) return;
      e.preventDefault();
      keyed = true;
      setValue(v);
      expand();
    });

    /* ---- painting the controls ---- */
    function paint() {
      if (ended) return;
      const s = editor.getSnapshot();
      const off = s.readOnly;
      for (const b of toolBtns) { b.setAttribute('aria-pressed', String(b.dataset.tool === 'shapes' ? D.isShape(s.activeTool) : b.dataset.tool === s.activeTool)); b.disabled = off; }
      for (const b of shapeBtns) { b.setAttribute('aria-pressed', String(b.dataset.shape === s.activeTool)); b.disabled = off; }
      if (menuOpen && (off || s.hasActiveGesture)) closeMenu();
      undo.disabled = off || !s.canUndo;
      if (redo) redo.disabled = off || !s.canRedo;
      /* The drawer's tools step aside while a line is drawn, as Codex's do. */
      tools.hidden = sheet && s.hasActiveGesture;
      const sl = rangeNow(s);
      slider.setAttribute('aria-label', sl.label);
      slider.setAttribute('aria-valuemin', String(sl.min));
      slider.setAttribute('aria-valuemax', String(sl.max));
      slider.setAttribute('aria-valuenow', String(Math.round(sl.value)));
      slider.setAttribute('aria-disabled', String(off || sl.locked));
      /* Over an ink picked, Codex's words for why its width is not there to change. */
      if (sl.locked) slider.title = WORDS.widthLocked; else slider.removeAttribute('title');
      slider.style.setProperty('--at', String(sl.max > sl.min ? (sl.value - sl.min) / (sl.max - sl.min) : 0));
      expand();
      const color = s.style.color.toLowerCase();
      const preset = swatches(dark).some(([c]) => c === color);
      for (const b of swatchBtns) { const on = b.dataset.color === color; b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on); b.disabled = off; }
      custom.classList.toggle('on', !preset);
      customInput.disabled = off;
      if (!preset && customInput.value.toLowerCase() !== color) customInput.value = color;
      customDot.style.backgroundColor = preset ? '' : color;
      customState.textContent = preset ? WORDS.notSelected : WORDS.selected;
      const word = saving ? WORDS.saving : WORDS.done;
      done.title = word;
      done.setAttribute('aria-label', word);
      done.setAttribute('aria-busy', String(saving));
      done.disabled = off || saving || editor.isEmpty();
      surface.classList.toggle('read-only', off);
    }
    const offEditor = editor.subscribe(() => { if (!note.hidden) { note.hidden = true; note.textContent = ''; } paint(); });
    const say = (words) => { note.textContent = words; note.hidden = !words; };

    /* ---- closing ---- */
    function finish() {
      if (ended) return;
      ended = true;
      release();
      if (asking) asking.release();
      offEditor();
      win.clearTimeout(hintTimer);
      win.removeEventListener('message', recheck);
      page.removeEventListener('pointerdown', outside, true);
      page.removeEventListener('copy', onCopy);
      page.removeEventListener('cut', onCut);
      page.removeEventListener('paste', onPaste);
      words.dispose();
      if (sizes) sizes.disconnect();
      view.destroy();
      backdrop.remove();
      closed();
    }
    /* Whether closing would lose something, as Codex's editor asks it: a line being drawn; for a sketch attached
       before, a drawing other than the one attached; else any drawing. */
    function unsaved() {
      if (editor.getSnapshot().hasActiveGesture) return true;
      return kept.saved ? !D.same(editor.effectiveDocument(), kept.saved) : !editor.isEmpty();
    }
    /* The box closed without attaching: a sketch attached before goes back to the drawing attached, its history
       cleared, as Codex's does. */
    function discard() {
      if (ended) return;
      if (kept.saved) editor.replaceDocument(kept.saved);
      finish();
    }
    /* Close the box, asking first when it would lose something. */
    function requestClose() {
      if (saving || ended || asking) return;
      if (unsaved()) askDiscard();
      else discard();
    }
    /* Esc, in turn: the shapes' menu closes, words being typed go on the canvas, a line or a shape being drawn stops;
       else the box closes. */
    function dismiss() {
      if (asking) { keepEditing(); return; }
      if (menuOpen) { closeMenu({ back: true }); return; }
      const s = editor.getSnapshot();
      if (s.textEdit) { editor.commitText(); view.canvas.focus({ preventScroll: true }); return; }
      if (s.hasActiveGesture) { editor.cancel(); return; }
      /* On the canvas, as Codex's: the text tool turns back to select, then the object picked is let go. */
      const onCanvas = surface.contains(page.activeElement);
      if (onCanvas && s.activeTool === 'text') { editor.setTool('select'); return; }
      if (onCanvas && s.selection) { editor.clearSelection(); return; }
      requestClose();
    }
    function askDiscard() {
      closeMenu();
      editor.cancel();
      release();
      release = () => {};
      const cover = make('div', 'sketch-ask-cover');
      const ask = make('div', 'sketch-ask');
      ask.setAttribute('role', 'dialog');
      ask.setAttribute('aria-modal', 'true');
      const titleId = idOf('ask');
      ask.setAttribute('aria-labelledby', titleId);
      const f = make('form', 'sketch-ask-form');
      const h = make('h2', 'sketch-ask-title', WORDS.discardTitle);
      h.id = titleId;
      const keep = make('button', 'sketch-ask-keep', WORDS.keep);
      keep.type = 'submit';
      const drop = make('button', 'sketch-ask-drop', WORDS.discard);
      drop.type = 'button';
      const row = make('div', 'sketch-ask-buttons');
      row.append(keep, drop);
      f.append(h, make('p', 'sketch-ask-text', WORDS.discardText), row);
      f.addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); keepEditing(); });
      drop.addEventListener('click', () => discard());
      ask.append(f);
      cover.append(ask);
      backdrop.append(cover);
      asking = { cover, release: holdFn(page, ask, { dismiss: keepEditing }) };
      keep.focus();
    }
    function keepEditing() {
      if (!asking) return;
      asking.release();
      asking.cover.remove();
      asking = null;
      release = holdFn(page, box, { dismiss });
      view.canvas.focus({ preventScroll: true });
      if (sheet) slide(0);
    }
    close.addEventListener('click', () => requestClose());
    /* A press on the page outside the box closes it, as one outside Codex's does. */
    backdrop.addEventListener('pointerdown', (e) => { if (e.target === backdrop) { e.preventDefault(); requestClose(); } });

    /* ---- the keys ---- */
    backdrop.addEventListener('keydown', (e) => {
      const k = keyOf(e, mac);
      /* What the page's own keys would act on goes no further than the box: the plain keys and the box's chords. A key
         with Ctrl, Alt or Cmd that the box does not use goes on to VS Code, as it would from the page. */
      if (k || (!e.ctrlKey && !e.metaKey && !e.altKey)) e.stopPropagation();
      if (k !== 'undo' && k !== 'redo') return;
      if (asking || typesIn(e.target)) return;
      e.preventDefault();
      if (editor.getSnapshot().readOnly) return;
      if (k === 'undo') editor.undo(); else editor.redo();
    });

    /* ---- the keys of the canvas: the object picked, as Codex's ---- */
    let nudging = null;
    view.canvas.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.isComposing || asking) return;
      const s = editor.getSnapshot();
      if (s.readOnly || s.hasActiveGesture) return;
      if (e.key === 'Enter') { if (s.selection && s.selection.kind === 'text' && editor.editPicked()) e.preventDefault(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { if (editor.deleteSelection()) e.preventDefault(); return; }
      const way = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
      if (!way || !s.selection) return;
      const n = e.shiftKey ? 10 : 1;
      if (!nudging) nudging = idOf('nudge');
      if (editor.nudge({ x: way[0] * n, y: way[1] * n }, { group: nudging })) e.preventDefault();
    });
    /* A run of the arrow keys ends when one is let go, or the canvas loses the focus. */
    view.canvas.addEventListener('keyup', (e) => { if (/^Arrow/.test(e.key)) nudging = null; });
    view.canvas.addEventListener('blur', () => { nudging = null; });

    /* ---- copy and paste: the object picked, as Codex's copies it ---- */
    /* VS Code gives the page its Copy, Cut and Paste by running the page's own commands, which go where the page's
       selection is (the caret left in the message box behind the box, or the body) rather than to the canvas that has
       the focus: while the focus is in the box, and not in a field typed in, they are the box's wherever they go, and a
       paste or a cut that would act on a field behind it does nothing there. */
    const ours = () => box.contains(page.activeElement) && !typesIn(page.activeElement);
    const behind = (e) => !!e.target && !box.contains(e.target);
    let clip = null;
    const onCopy = (e) => {
      const s = editor.getSnapshot();
      if (!ours() || e.defaultPrevented || !e.clipboardData || s.readOnly || s.textEdit || !s.selection) return;
      const serialized = JSON.stringify({ object: s.selection });
      clip = { object: s.selection, serialized };
      try {
        e.clipboardData.setData(CLIP, serialized);
        if (s.selection.kind === 'text') e.clipboardData.setData('text/plain', s.selection.text);
        e.preventDefault();
      } catch (_) { /* the clipboard takes nothing now */ }
    };
    const onCut = (e) => { if (ours() && behind(e)) e.preventDefault(); };
    const onPaste = (e) => {
      const s = editor.getSnapshot();
      if (!ours() || e.defaultPrevented) return;
      if (behind(e)) e.preventDefault();
      if (!e.clipboardData || s.readOnly || s.textEdit || s.hasActiveGesture || !clip) return;
      let got = '';
      try { got = e.clipboardData.getData(CLIP); } catch (_) { return; }
      if (got !== clip.serialized) return;
      if (editor.paste(clip.object) != null) { e.preventDefault(); view.canvas.focus({ preventScroll: true }); }
    };
    page.addEventListener('copy', onCopy);
    page.addEventListener('cut', onCut);
    page.addEventListener('paste', onPaste);

    /* ---- the drawer, dragged down from its edge ---- */
    function slide(y, then) {
      box.style.transition = still ? 'none' : 'transform 220ms cubic-bezier(0.25, 0.46, 0.45, 0.94)';
      box.style.transform = y ? `translateY(${y}px)` : '';
      if (typeof then === 'function') win.setTimeout(then, still ? 0 : 220);
    }
    if (sheet) {
      let drag = null;
      /* Pressed on the drawer itself, its edge above or below the canvas, not on what it holds. */
      box.addEventListener('pointerdown', (e) => {
        if (e.target !== box) return;
        if (saving || asking) return;
        drag = { id: e.pointerId, y: e.clientY, at: e.timeStamp, dy: 0, v: 0 };
        try { box.setPointerCapture(e.pointerId); } catch (_) { /* the pointer went already */ }
        box.style.transition = 'none';
      });
      box.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const dy = Math.max(0, e.clientY - drag.y);
        const dt = Math.max(1, e.timeStamp - drag.at);
        drag.v = (dy - drag.dy) / dt;
        drag.dy = dy;
        drag.at = e.timeStamp;
        box.style.transform = dy ? `translateY(${dy}px)` : '';
      });
      const drop = (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const d = drag;
        drag = null;
        if (d.dy > box.offsetHeight / 2 || d.v > 0.5) slide(box.offsetHeight, () => { requestClose(); if (!ended && !asking) slide(0); });
        else slide(0);
      };
      box.addEventListener('pointerup', drop);
      box.addEventListener('pointercancel', drop);
    }

    /* ---- attaching ---- */
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (done.disabled || saving || ended || asking) return;
      closeMenu();
      if (editor.getSnapshot().textEdit) { editor.commitText(); view.canvas.focus({ preventScroll: true }); }
      if (editor.isEmpty()) { paint(); return; }
      const drawing = editor.getSnapshot().document;
      /* A sketch attached before and not changed since closes as it is, its picture left, as Codex's does. */
      if (kept.saved && D.same(drawing, kept.saved)) { editor.replaceDocument(drawing); finish(); return; }
      saving = true;
      paint();
      let made = null;
      try { made = await V.exportDrawing(drawing, { background: ground, page, text: words }); } catch (_) { made = null; }
      saving = false;
      if (ended) return;
      if (!made || made.kind !== 'success' || !offered()) { paint(); return; }
      const from = { ...view.screenRect(made.bounds), background: ground, radius: 12 };
      /* The page keeps `kept` with the picture, and gives word once the picture is in, when this drawing is the one
         attached. */
      const refused = refusalOf(attach({ blob: made.blob, width: made.width, height: made.height }, still ? null : from,
        { sketch: kept, added: () => { kept.saved = drawing; } }));
      if (refused) { say(refused); paint(); return; }
      finish();
    });

    /* Whether the page still takes the picture, looked at again after each of its messages while the box is open. */
    function recheck() { win.setTimeout(() => { if (!ended) editor.setReadOnly(!offered()); }, 0); }
    win.addEventListener('message', recheck);
    editor.setReadOnly(!offered());
    release = holdFn(page, box, { dismiss });
    paint();
    view.canvas.focus({ preventScroll: true });
    return { box, editor, sketch: kept, close: finish, requestClose, isOpen: () => !ended };
  }

  return { WORDS, LIGHT, DARK, CUSTOM_FIRST, NARROW, MAX_SIDE, SLIDER_HINT_MS, CLIP, groundOf, isDark, swatches, toolsOf, sliderOf, keyOf, typesIn, refusalOf, ICONS, hold, open };
}));
