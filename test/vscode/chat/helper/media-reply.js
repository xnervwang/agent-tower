// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply with an image and a Mermaid diagram in it, in the pieces it streams in, for the window steps that look for a
 * chat page that flickers as such a reply comes in (lib/reply-flicker.js): a line, an image given as a data: URL (a
 * 48 by 32 pixel checkerboard), a closed Mermaid block of a three-box flowchart, then n words in paragraphs of nine,
 * the last of which says the reply `id` is done. The image and the diagram come early, so that the words after them
 * are drawn with them already there. Used by the stand-in claude program's turn (stand-in-turns/claude-page-steady.js
 * media), the stand-in app-server's (lib/cx-composer-steady.js media) and the OpenCode page's played script.
 */
const IMAGE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAgCAIAAADbtmxLAAAAR0lEQVR42mPQqLiDFX3YooEV0Vo9w6iDRh006qAR56CBshiX+lEHjTpo1EEjz0GjJfWog0YdNOqg0fbQaNUx6qBRB41wBwEACJXYiNjeQtAAAAAASUVORK5CYII=';
const DIAGRAM = ['```mermaid\n', 'graph TD\n', '  A[Start] --> B[Parse]\n', '  B --> C[Done]\n', '```\n\n'];

function mediaPieces(id, n = 40) {
  const out = ['Here is the chart and the icon.\n\n', `![checkerboard](${IMAGE})`, '\n\n', ...DIAGRAM];
  for (let i = 0; i < n; i++) out.push(i === n - 1 ? `done-${id}.` : `word${i}${i % 9 === 8 ? '\n\n' : ' '}`);
  return out;
}

module.exports = { mediaPieces, IMAGE };
