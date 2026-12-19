// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The addresses webview pages load Agent Tower's own files from (src/page-mark.js): each carries the install stamp VS
 * Code wrote into the manifest as ?b=<stamp>, after any query the address had, so that once a package of the same
 * version is installed over another, its pages load the files from addresses no page of the earlier install used; an
 * extension VS Code did not install keeps its addresses as they were. Every page that loads the extension's files gets
 * their addresses this way: no source file but page-mark.js calls asWebviewUri.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const { pageUri, markOf } = require(path.join(root, 'src', 'page-mark.js'));
  const stamped = tmp('page-mark-stamped');
  fs.writeFileSync(path.join(stamped, 'package.json'), JSON.stringify({ version: '1.1.0', __metadata: { installedTimestamp: 1797637134642 } }));
  const plain = tmp('page-mark-plain');
  fs.writeFileSync(path.join(plain, 'package.json'), JSON.stringify({ version: '1.1.0' }));
  eq([markOf(stamped), markOf(plain)], ['1797637134642', ''], 'the mark is the manifest\'s install stamp; an extension VS Code did not install has none');

  /* A webview whose asWebviewUri returns a Uri like VS Code's: with() returns a copy with the given fields changed. */
  const uri = (f) => ({ scheme: 'https', path: f.path, query: f.query || '', with(c) { return uri({ ...this, ...c }); }, toString() { return `https://file.vscode-resource.vscode-cdn.net${this.path}${this.query ? `?${this.query}` : ''}`; } });
  const webview = { asWebviewUri: (u) => uri({ path: u.path, query: u.query }) };
  const file = { path: '/ext/chat/media/chat.js' };
  eq([String(pageUri(webview, file, '1797637134642')), String(pageUri(webview, { path: '/ext/a.css', query: 'x=1' }, '1797637134642')), String(pageUri(webview, file, ''))],
    ['https://file.vscode-resource.vscode-cdn.net/ext/chat/media/chat.js?b=1797637134642', 'https://file.vscode-resource.vscode-cdn.net/ext/a.css?x=1&b=1797637134642',
      'https://file.vscode-resource.vscode-cdn.net/ext/chat/media/chat.js'],
    'a file\'s address gets ?b=<mark> after any query it has, and is unchanged with no mark');
  /* The same version installed twice gives two stamps. */
  const again = tmp('page-mark-again');
  fs.writeFileSync(path.join(again, 'package.json'), JSON.stringify({ version: '1.1.0', __metadata: { installedTimestamp: 1797638887502 } }));
  const at = (dir) => String(pageUri(webview, file, markOf(dir)));
  eq([at(stamped) !== at(again), at(stamped) === at(stamped), at(again).endsWith('?b=1797638887502')], [true, true, true],
    'installing the same version again changes the file\'s address; without a new install the address stays the same');
  eq([pageUri({ asWebviewUri: () => 'vscode-resource:/ext/x.js' }, file, '7'), pageUri({ asWebviewUri: () => 'vscode-resource:/ext/x.js?y=2' }, file, '7')],
    ['vscode-resource:/ext/x.js?b=7', 'vscode-resource:/ext/x.js?y=2&b=7'], 'a webview whose asWebviewUri returns a string gets the mark the same way');

  const found = [];
  const walk = (dir) => {
    for (const n of fs.readdirSync(dir)) {
      if (n === 'node_modules' || n === 'test') continue;
      const p = path.join(dir, n);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (n.endsWith('.js') && p !== path.join(root, 'src', 'page-mark.js')) {
        const code = fs.readFileSync(p, 'utf8').split('\n').filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)).join('\n');
        if (/\.asWebviewUri\s*\(/.test(code)) found.push(path.relative(root, p).split(path.sep).join('/'));
      }
    }
  };
  for (const d of ['src', path.join('chat', 'src'), path.join('chat', 'media')]) walk(path.join(root, d));
  eq(found, [], 'no page builds the address of one of the extension\'s files with asWebviewUri() of its own: each goes through src/page-mark.js');
};
