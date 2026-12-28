// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The X displays of the window tests on Linux: which number a screen of the test's own can take, and how large the
 * screen of a display is.
 *
 * xvfb-run -a takes the first number whose lock file (/tmp/.X<n>-lock) it can create. A machine can still have an X
 * server answering on a number whose lock file is gone (a temporary-file cleaner removed it while the server ran on),
 * and then the new Xvfb does not start, while the window, started on that number anyway, opens on the old server's
 * screen, of another size. So the number is picked here: the first, from 99, with no lock file, no socket file in
 * /tmp/.X11-unix and no abstract socket of that name (/proc/net/unix), and given to xvfb-run with -n.
 *
 *   freeDisplay({ from, exists, abstract })  the number; `exists` (fs.existsSync) and `abstract` (abstractDisplays())
 *                                            can be given for a test
 *   abstractDisplays(text)                   the display numbers with an abstract socket in /proc/net/unix's `text`
 *   screenOf(display, run)                   { width, height } in pixels of display `display`'s screen, as xrandr
 *                                            reports it; null with no display, no xrandr or no answer
 *   xvfbRun(screen, n)                       the program and the arguments before the command that start it under
 *                                            xvfb-run on display `n`, on a screen of `screen` ("<w>x<h>") pixels
 */
const fs = require('fs');
const { spawnSync } = require('child_process');

function abstractDisplays(text) {
  const out = new Set();
  for (const m of String(text || '').matchAll(/@\/tmp\/\.X11-unix\/X(\d+)\b/g)) out.add(Number(m[1]));
  return out;
}

function readAbstract() {
  try { return abstractDisplays(fs.readFileSync('/proc/net/unix', 'utf8')); } catch (_) { return new Set(); }
}

function freeDisplay({ from = 99, exists = fs.existsSync, abstract = readAbstract() } = {}) {
  for (let n = from; n < from + 1000; n++) {
    if (exists(`/tmp/.X${n}-lock`) || exists(`/tmp/.X11-unix/X${n}`) || abstract.has(n)) continue;
    return n;
  }
  throw new Error(`no free X display number from ${from}`);
}

function screenOf(display, run = (cmd, args, o) => spawnSync(cmd, args, o)) {
  if (!display) return null;
  let r;
  try { r = run('xrandr', ['--current'], { env: { ...process.env, DISPLAY: display }, encoding: 'utf8', timeout: 5000 }); } catch (_) { return null; }
  const m = r && r.status === 0 && /current (\d+) x (\d+)/.exec(String(r.stdout || ''));
  return m ? { width: Number(m[1]), height: Number(m[2]) } : null;
}

function xvfbRun(screen, n) {
  return ['xvfb-run', ['-n', String(n), `--server-args=-screen 0 ${screen}x24`]];
}

module.exports = { freeDisplay, abstractDisplays, screenOf, xvfbRun };
