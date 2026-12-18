// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-output-style-menu.js:
   the program lists /output-style among its commands and offers three output styles, with the default in use; after
   update_settings writes a style, get_settings reports that style as in effect. */
const STYLES = Object.freeze(['default', 'Explanatory', 'Learning']);

let style = '';

function control(request, defaults) {
  if (request.subtype === 'initialize') {
    return { ...defaults(request), commands: [{ name: 'output-style', description: 'List output styles or switch to one', argumentHint: '' }],
      available_output_styles: STYLES.slice(), output_style: 'default' };
  }
  if (request.subtype === 'get_settings') {
    const d = defaults(request);
    return { ...d, effective: { ...(d.effective || {}), ...(style ? { outputStyle: style } : {}) } };
  }
  if (request.subtype === 'update_settings' && request.settings && typeof request.settings.outputStyle === 'string') {
    style = request.settings.outputStyle;
    return {};
  }
  return undefined;
}

module.exports = { control, STYLES };
