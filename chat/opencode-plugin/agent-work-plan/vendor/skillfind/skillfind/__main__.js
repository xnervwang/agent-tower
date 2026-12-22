'use strict';
/* `node skillfind/__main__.js ...` runs the command line, as `python -m skillfind ...` does. */
const { run_cli } = require('./pycompat');
const { main } = require('./cli');

run_cli(main);
