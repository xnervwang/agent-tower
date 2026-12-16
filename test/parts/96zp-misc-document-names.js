// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rest of the names a Windows file system cannot hold as given, for the file names a Codex conversation's text
 * documents are written under (src/engines/codex/documents.js fileNameOf), the same rule on every platform:
 *
 * - a name that ends with a dot or a space, which Windows drops from the end, so that "notes." and "notes" would be
 *   one file: each such dot or space at the end is made "_";
 * - a device name, CON, PRN, AUX, NUL, COM1-COM9, LPT1-LPT9 or COM and LPT with a superscript 1, 2 or 3, in any case,
 *   as the part before the first dot, alone or with an extension (NUL.txt is NUL there): it gets a "_" after it.
 *
 * The card keeps the document's own name (shownNameOf); test/parts/96zp-tl3-document-names.js checks the characters
 * made "_" before these.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const docs = require(path.join(root, 'src', 'engines', 'codex', 'documents.js'));

  eq(['notes.', 'a..', 'Problem: x.', 'v1. .', 'report. '].map(docs.fileNameOf), ['notes_', 'a__', 'Problem_ x_', 'v1___', 'report_'],
    'each dot or space a name ends with is made "_", so no two names come out as one file once Windows drops them');
  const long = 'x'.repeat(199) + ' ' + 'y'.repeat(10);
  eq([docs.fileNameOf(long), Buffer.byteLength(docs.fileNameOf(long))], ['x'.repeat(199) + '_', 200],
    'a name cut to its length that is left ending with a space has it made "_" too, and stays within the length');

  const devices = ['CON', 'prn', 'Aux', 'nul', 'COM1', 'com9', 'LPT1', 'lpt9', 'COM¹', 'lpt³', 'nul.txt', 'NUL.tar.gz', 'Con.', 'con .txt'];
  eq(devices.map(docs.fileNameOf), ['CON_', 'prn_', 'Aux_', 'nul_', 'COM1_', 'com9_', 'LPT1_', 'lpt9_', 'COM¹_', 'lpt³_',
    'nul_.txt', 'NUL_.tar.gz', 'Con__', 'con_ .txt'],
  'a device name before the first dot, in any case and with or without an extension, gets a "_" after it');
  const spaced = docs.fileNameOf('con' + ' '.repeat(250) + '.txt');
  eq([spaced.slice(0, 5), spaced.slice(-4), Buffer.byteLength(spaced)], ['con_ ', '.txt', 200], 'and keeps it when the name is cut to its length');
  const others = ['CONSOLE', 'con-notes.txt', 'COM0', 'COM10', 'LPT', 'aux1.txt', 'xnul.txt', '.nul', 'nul_.txt', 'Read me.md'];
  eq(others.map(docs.fileNameOf), others, 'a name that only starts like one, or holds one after its first dot, is kept as it is');

  eq(['nul.txt', 'notes.', 'COM1'].map(docs.shownNameOf), ['nul.txt', 'notes.', 'COM1'], 'the name a card shows is the document\'s own');

  const folder = path.join(tmp('codex-doc-names-misc'), 'documents');
  const data = (s) => Buffer.from(s, 'utf8').toString('base64');
  const out = await docs.write(['notes', 'notes.', 'notes..', 'nul.txt'].map((name, i) => ({ kind: 'text', name, data: data(`words ${i}`) })), folder);
  eq([out.map((o) => path.basename(o.path)), out.map((o) => fs.readFileSync(o.path, 'utf8')), out.map((o) => o.shown)],
    [['notes', 'notes_', 'notes__', 'nul_.txt'], ['words 0', 'words 1', 'words 2', 'words 3'], ['notes', 'notes.', 'notes..', 'nul.txt']],
    'each is written under its file name with its own words, and keeps its own name for the message and its card');
};
