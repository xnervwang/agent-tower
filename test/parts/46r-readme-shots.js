// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rules of the README screenshots (test/vscode/readme-shots.js) that need no window:
 *   - how t.unpin moves a chat page's log off the pinned copy of your message (unpinMove()): back from its end by less
 *     than the page's end line, which it reads from the page (endLine(), chat/media/chat.js atBottom), since a log that
 *     far back shows the page's Jump to bottom button; else ending it further down; else not at all;
 *   - what the screenshots say of the demo window's fonts (fontWarning()): the pages' font must be there in the two
 *     faces their text is drawn in, regular and bold, each at its own weight, or the pages are drawn thin and without
 *     bold;
 *   - the stand-in's models (chat/helper/stand-in-profiles/readme-shots.js) run auto mode, so that the mode menu of
 *     Claude Code's page lists Auto.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, ok, bad, root }) => {
  const is = (cond, what, detail) => (cond ? ok(what) : bad(detail === undefined ? what : `${what}: ${JSON.stringify(detail)}`));
  const S = require(path.join(root, 'test', 'vscode', 'readme-shots.js'));
  const has = (name) => { const there = typeof S[name] === 'function'; is(there, `readme-shots.js gives ${name}()`); return there; };

  /* ---------- endLine(): the page's own line for being at the end of its log ---------- */
  let line = 0;
  if (has('endLine')) {
    const page = fs.readFileSync(path.join(root, 'chat', 'media', 'chat.js'), 'utf8');
    line = S.endLine(page);
    is(Number.isInteger(line) && line > 0, 'the end line is read from the chat page\'s atBottom', line);
    eq(S.endLine('const atBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 55;'), 55, 'whatever number the page has there');
    let threw = '';
    try { S.endLine('const atBottom = () => near(log);'); } catch (e) { threw = e.message; }
    is(/atBottom/.test(threw) && /chat\.js/.test(threw), 'a page whose atBottom is written otherwise stops the run, naming what it looked for', threw);
  }

  /* ---------- unpinMove(): which way the log goes, and how far ---------- */
  if (has('unpinMove')) {
    const L = line || 40;
    const move = (c, o = {}) => S.unpinMove(c, { past: 20, into: 0, line: L, ...o });
    eq(move({ down: 31, up: 80, room: 50 }), { how: 'back', by: 31 }, 'a cut line with room under the last row: the log goes back by what it takes');
    eq(move({ down: L - 1, up: 80, room: 60 }), { how: 'back', by: L - 1 }, 'back by one px less than the end line');
    eq(move({ down: L, up: 80, room: 60 }), { how: '', by: 0 }, 'not back by the end line itself, where the page shows its Jump to bottom button');
    eq(move({ down: 55, up: 18, room: 60 }), { how: 'past', by: 18 }, 'too far back for the end line: the log ends further down instead, as far as `past` allows');
    eq(move({ down: 55, up: 400, room: 60 }, { past: 40, into: 30 }), { how: '', by: 0 },
      'a picture half under the copy that the log would have to go back 55 px for: no move, which the output reports');
    eq(move({ down: 45, up: 100, room: 20 }, { past: 40, into: 30 }), { how: '', by: 0 }, 'nor back into the fade over the message box by the end line or more');
    eq(move({ down: 35, up: 100, room: 20 }, { past: 40, into: 30 }), { how: 'back', by: 35 }, 'back into the fade by less than the end line');
    eq(move({ down: 10, up: 5, room: 50 }), { how: 'back', by: 10 }, 'back first while it may');
  }

  /* ---------- fontWarning(): the pages' font, in both its faces ---------- */
  if (has('fontWarning')) {
    const font = S.PAGE_FONT;
    const faces = S.PAGE_FACES || [];
    eq(faces.map((f) => [f.face, f.weight]), [['Regular', 80], ['Bold', 200]], 'the faces asked for are regular and bold, at fontconfig\'s weights for CSS 400 and 700');
    const at = (...a) => S.fontWarning(font, font, a);
    eq(at(`${font}\tRegular\t80`, `${font}\tBold\t200`), '', 'both faces there: nothing to say');
    eq(at(`${font}\tRegular\t[50 210]`, `${font}\tRegular\t[50 210]`), '', 'a variable font whose weights, on fontconfig\'s scale, take in both: nothing to say');
    const above = at(`${font}\tBold\t[100 210]`, `${font}\tBold\t[100 210]`);
    is(above.includes(`no ${font} Regular`) && !above.includes(`no ${font} Bold`), 'one whose weights start above regular: regular said missing, bold not', above);
    const thin = at(`${font},${font} Light\tLight,Regular\t50`, `${font},${font} Light\tLight,Regular\t50`);
    is(/Regular/.test(thin) && /Bold/.test(thin) && /Light/.test(thin) && /thin/.test(thin) && /bold/.test(thin.replace(/Bold/g, '')) && /--fonts/.test(thin),
      'the family there only as its Light face: both faces missing, the pages thin and without bold, and --fonts named', thin);
    const noBold = at(`${font}\tRegular\t80`, `${font}\tRegular\t80`);
    is(/Bold/.test(noBold) && !/thin/.test(noBold) && /--fonts/.test(noBold), 'regular there but not bold: only bold said missing', noBold);
    is(/no Roboto font|no .* font/.test(S.fontWarning(font, 'DejaVu Sans', [])), 'no such family at all: said as before', S.fontWarning(font, 'DejaVu Sans', []));
  }

  /* ---------- the stand-in's models run auto mode ---------- */
  {
    const { MODELS } = require(path.join(root, 'test', 'vscode', 'chat', 'helper', 'stand-in-profiles', 'readme-shots.js'));
    const D = require(path.join(root, 'src', 'engines', 'claude', 'program-dialogs.js'));
    const of = (model) => D.autoModeOf({ models: MODELS }, { model }).available;
    eq([of('default'), of('sonnet')], ['available', 'available'], 'Default and Sonnet run auto mode, so the mode menu lists Auto');
  }
};
