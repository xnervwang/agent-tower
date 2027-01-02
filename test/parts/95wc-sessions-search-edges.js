// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The sessions-search step of the core window test reads the filter menu's place against its button only once a pick
 * has had its effect (test/vscode/steps/sessions-search.js): how far the step moved the button is read before the
 * pick, and the menu after the pick once the list shows what the pick keeps. The list the pick shortens is drawn again
 * a moment later and can take its scrollbar away, which moves the button back part of the way; a read straight after
 * the pick saw the button before or after that, as the two happened to come.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const src = fs.readFileSync(path.join(root, 'test', 'vscode', 'steps', 'sessions-search.js'), 'utf8');
  const at = (s) => src.indexOf(s);
  const pick = at("await slChoose('needs');\n");
  const shifted = at('const shiftedEdges = await menuEdges();');
  eq([pick > 0, shifted >= 0 && shifted < pick, at('const movedEdges = await menuEdges();') > at('const needsYou = await slWait('),
    /Math\.abs\(shiftedEdges\.button - firstEdges\.button\) >= 15/.test(src)], [true, true, true, true],
  'sessions-search reads how far the button moved before the pick, and the menu against it once the list shows what the pick keeps');
};
