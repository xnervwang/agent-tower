// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a command task shows of its output (src/schedules/command-output.js): decoded line by line, UTF-16LE told by
 * its byte order mark or its NULs, a line that is not UTF-8 decoded with Windows' OEM and then ANSI code page where
 * one is given, through the code page table (437 has no decoder and is passed over); a tail cut in the middle of a
 * character or a line starting at the next line; terminal control sequences of every kind taken out, across the parts
 * they came in, a backspace taking the character before and a lone carriage return keeping what was written over the
 * line last; credentials taken out before the text is cut, a private key's whole block and the half of a token past a
 * cut included; the last 40 lines and 4,000 characters for a message, the last 5 lines and 300 characters for the
 * view, saying how it was cut; and whether there was any output at all, blanks and control sequences not counting.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp }) => {
  const O = require(path.join(__dirname, '..', '..', 'src', 'schedules', 'command-output.js'));

  /* ── Decoding ── */
  eq(O.decode(Buffer.from('héllo\nwörld\n', 'utf8')), 'héllo\nwörld\n', 'UTF-8 is read as UTF-8');
  eq(O.decode(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('hi\r\n', 'utf16le')])), 'hi\r\n', 'UTF-16LE with its byte order mark');
  eq(O.decode(Buffer.from('plain text here\n', 'utf16le')), 'plain text here\n', 'and without one, by the NULs between its letters');
  const gbk = Buffer.from([0xc4, 0xe3, 0xba, 0xc3, 0x0a]);
  eq([O.decode(gbk, { platform: 'win32', codePages: { oem: 936, acp: 936 } }), O.decode(Buffer.concat([Buffer.from('ok\n'), gbk]), { platform: 'win32', codePages: { oem: 936, acp: 936 } })],
    ['你好\n', 'ok\n你好\n'], 'on Windows a line that is not UTF-8 is read in the code page given, the other lines still as UTF-8');
  eq(O.decode(Buffer.from([0xe9, 0x0a]), { platform: 'win32', codePages: { oem: 437, acp: 1252 } }), 'é\n', 'a code page with no decoder (437) is passed over for the next one');
  eq(O.decode(Buffer.from([0xe9, 0x0a]), { platform: 'linux', codePages: { oem: 437, acp: 1252 } }), '\ufffd\n', 'elsewhere it is UTF-8 with the replacement character');
  eq([O.labelOf(936), O.labelOf(932), O.labelOf(949), O.labelOf(950), O.labelOf(1251), O.labelOf(866), O.labelOf(65001), O.labelOf(437)],
    ['gbk', 'shift_jis', 'euc-kr', 'big5', 'windows-1251', 'ibm866', 'utf-8', ''], 'the code page table');
  eq(O.decode(Buffer.from([0xa0, 0x80, 0x0a, 0x61, 0x0a]), { cut: true }), 'a\n', 'a tail cut in the middle starts at the next line');

  /* ── Control sequences ── */
  eq(O.strip('\x1b[1;31mred\x1b[0m plain\n'), 'red plain\n', 'colours go');
  eq(O.strip('a\x1b]0;title\x07b\x1b]8;;http://x\x1b\\c\n'), 'abc\n', 'OSC ended by BEL or by ST');
  eq(O.strip('a\x1bPq#0;2\x1b\\b\x1b_apc\x1b\\c\x1b^pm\x1b\\d\x1bXsos\x1b\\e\n'), 'abcde\n', 'DCS, APC, PM and SOS');
  eq(O.strip('a\x1b7b\x1b(Bc\n'), 'abc\n', 'single ESC sequences');
  eq(O.strip('abc\bd\n'), 'abd\n', 'a backspace takes the character before');
  eq(O.strip('10%\r20%\r100% done\nnext\r\n'), '100% done\nnext\n', 'a lone carriage return keeps what was written over the line last');
  {
    const s = O.stripper();
    eq(s.push('a\x1b[3') + s.push('1mb\x1b]0;') + s.push('t\x07c\n') + s.end(), 'abc\n', 'a sequence split across parts is taken out whole');
  }
  eq(O.strip('a\u0000b\u0007c\td\n'), 'abc\td\n', 'other control characters go, a tab stays');

  /* ── The tail and the summary ── */
  const many = Array.from({ length: 60 }, (_, i) => `line ${i + 1}`).join('\n') + '\n';
  const t = O.tailOf(many);
  eq([t.text.split('\n')[0], t.text.trimEnd().split('\n').length, t.cut], ['line 21', 40, 'lines'], 'a message gets the last 40 lines');
  const long = O.tailOf(`${'x'.repeat(5000)}\n`);
  eq([long.text.length, long.text.startsWith('…'), long.cut], [4000, true, 'chars'], 'a line longer than 4,000 characters gives its last 4,000');
  const wide = O.tailOf(Array.from({ length: 30 }, (_, i) => `${i} ${'y'.repeat(198)}`).join('\n'));
  eq([wide.text.length <= 4000, wide.text.split('\n')[0].startsWith('11 '), wide.cut], [true, true, 'chars'], 'lines that make more than 4,000 characters are cut at a line');
  eq(O.tailOf('just this\n'), { text: 'just this\n', cut: null }, 'what fits is not cut');
  const sum = O.summaryOf(many);
  eq([sum.split('\n'), sum.length <= 300], [['line 56', 'line 57', 'line 58', 'line 59', 'line 60'], true], 'the view gets the last 5 lines');
  eq(O.summaryOf(`${'z'.repeat(400)}\n`).length, 300, 'at most 300 characters');

  /* ── Credentials ── */
  const key = '-----BEGIN RSA PRIVATE KEY-----\nMIIEow\nabc\n-----END RSA PRIVATE KEY-----\n';
  eq(O.tailOf(`before\n${key}after\n`).text, 'before\n[redacted]\nafter\n', 'a private key\'s whole block goes');
  const token = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789';
  const cutThrough = O.tailOf(`${'p'.repeat(3990)}${token}`);
  eq([cutThrough.text.includes('ghp_'), /qrstuvwxyz0123456789/.test(cutThrough.text)], [false, false], 'a token is taken out before the text is cut, so its later half does not slip through');
  eq(O.summaryOf('password=hunter2\n'), '[redacted]', 'and in the view');

  /* ── Whether there was any output ── */
  eq([O.hasNews(''), O.hasNews(' \n\t\n'), O.hasNews('\x1b[0m\x1b[2K\r\n'), O.hasNews('x'), O.hasNews('\x1b[31m!\x1b[0m')], [false, false, false, true, true], 'blanks and control sequences are not output');

  /* ── What a run shows, read from its log ── */
  {
    const dir = tmp('cmd-out');
    const log = path.join(dir, 'r.log');
    fs.writeFileSync(log, `${'a'.repeat(70 * 1024)}\nend line\n`);
    const r = O.fromRun({ log, result: { bytes: 70 * 1024 + 10, tailB64: '' } });
    eq([r.tail, r.summary, r.news], ['end line\n', 'end line', true], 'a long log is read from its last 64 KB, from a whole line');
    const r2 = O.fromRun({ log: path.join(dir, 'none.log'), result: { bytes: 4, tailB64: Buffer.from('hey\n').toString('base64') } });
    eq([r2.tail, r2.news], ['hey\n', true], 'with no log, the result\'s own tail');
    fs.writeFileSync(log, '\n\n');
    eq(O.fromRun({ log, result: { bytes: 2, tailB64: '' } }).news, false, 'a log of blank lines is no output');
  }
};
