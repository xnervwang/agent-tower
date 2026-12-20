# Contributing to Agent Tower

[docs/protocol.md](docs/protocol.md) describes how an extension shows its agent's conversations in Agent Tower.

## Tests

`node test/check.js` runs every check in `test/parts/`. There's nothing to install first.

The window test runs Agent Tower in real VS Code windows with a stand-in agent; to build the `.vsix` it takes, see [Build and try a package](#build-and-try-a-package). Outside continuous integration, it requires `--local`:

```sh
node test/vscode/run.js <the Agent Tower .vsix> --local
```

Add `--look` to save a screenshot of each step for review. Use `--out <folder>` to choose where screenshots and logs go. When a step fails, the test saves a screenshot and the window's HTML and text in `<folder>/state/`.

To select steps by name, set `AGENT_TOWER_UI_STEPS` to a regular expression. The window test runs the matching steps in `test/vscode/ui.js` and follows `needs()` to include their direct and indirect dependencies. For example, to run the first two steps:

```sh
AGENT_TOWER_UI_STEPS='^(alone|first-start)$' node test/vscode/run.js <the Agent Tower .vsix> --local --out <folder>
```

`.github/workflows/vscode.yml` runs `test/vscode/run.js` on Linux, macOS and Windows. To start a run on GitHub, open the `vscode` workflow and click "Run workflow". Choose one system or `all` in `os`. The `steps` field takes a regular expression; leave it empty to run every step.

For each VS Code window, `test/vscode/run.js` and `test/vscode/chat/run.js` point `HOME`, `CODEX_HOME` and, on Windows, `USERPROFILE` into a new temporary folder and unset `CLAUDE_CONFIG_DIR` so it follows `HOME`. This keeps Claude Code and Codex conversations out of your own `~/.claude` and `~/.codex`. If your script calls `open()` from `test/vscode/lib/window.js` or `test/vscode/chat/lib/window.js`, use the same temporary folder setup, but set `CLAUDE_CONFIG_DIR` to a path in that folder too; otherwise `open()` throws before VS Code starts and names the variable and the folder it points to.

### Split a whole run over machines

As each step ends, the chat window test (`test/vscode/chat/run.js`) and the window test (`test/vscode/run.js`) write its time to `step-times.json` in their `--out` folder. Both tests can keep their records in one folder, because each reads only the records whose `kind` names it as the writer. `test/vscode/full-plan.js` reads these records to plan how a whole run of both tests is split over machines.

This command plans a whole Linux run from earlier results, writes it to `plan.json` and prints a summary:

```sh
node test/vscode/full-plan.js --os linux --times <folder of earlier results> --machines machines.json --release --out plan.json --text
```

`test/vscode/full-plan.js` runs no test and opens no window.

- `--os`: Choose `linux`, `win32` or `darwin`.
- `--times`: Give a record file or folder. Repeat for more files or folders. Folder searches skip `rerun/`. Without `--times`, every step gets a default time.
- `--out`: Write the plan as JSON to a file. Without this option, the JSON goes to standard output.
- `--text`: Print a summary.
- `--release`: Include steps that run only when named.
- `--core whole`, `--core split`: Add the window test as one segment, or cut it into several.
- `--look`, `--no-look`: Add or drop the look run.
- `--acceptance [<os>]`: Include the steps that only take pictures to compare with Claude Code's own panel, on one system, `linux` unless you give another.

The head of `test/vscode/full-plan.js` lists every option.

If the target system has a record for a step, the planner uses the latest time for that step on that system. If only another system has a record, the planner multiplies that time by the median ratio of the two systems' times on the steps both have records for, or by a default factor when they share fewer than five. If no system has a record for the step, the planner uses the median time for steps whose names start with the same word, or a default if none have recorded times.

The plan cuts the steps into segments, each run by one runner on one machine. Options limit each segment's expected time and number of named steps. Dependent steps stay together. Steps that build a test corpus of conversations share segments only with each other and with the steps that read that corpus. Restricted Mode (`--restricted`) gets its own segment. On Linux the plan runs the window test once, as a look run (`test/vscode/run.js --look`). macOS cuts the window test into several segments, and Windows leaves it out.

`machines.json` lists classes of machine. `slots` counts segments the class can run at once. `speed` multiplies each segment's expected time, which is its time on the machines that wrote the records; `overhead` adds seconds per segment. `boot` is the wait in seconds before the class can start. `cannot` excludes segment kinds (`chat`, `corpus`, `restricted`, `core`, `look`) or the `build-id` tag for segments whose checks name the package build.

To give each system its own classes, put one such object under each of the keys `linux`, `win32` and `darwin`: `{ "linux": { "classes": [...] }, ... }`. Without `--machines`, one slot runs everything. For example:

```json
{ "classes": [
  { "name": "fleet", "slots": 4, "speed": 1, "overhead": 30, "boot": 300, "cannot": [] },
  { "name": "pool", "slots": 2, "speed": 1.5, "overhead": 60, "cannot": ["corpus", "restricted", "build-id"] }
] }
```

The planner simulates one queue, longest segment first. The next free slot takes the first remaining segment its class can run. When several slots are free at once, the class listed first in `machines.json` takes the segment. The plan lists each slot's segments and expected end time and identifies the slowest slot. Identical records, machine classes and options give the same plan.

For a segment with `runner` set to `chat` in `plan.json`, pass `--plan-file plan.json --segment <name>` to the chat window test. For `core`, pass the same options to the window test. The test runs the steps with the options listed for that segment, such as `--restricted` or `--look`. In these commands `chat-03` and `look` are segment names from the plan:

```sh
node test/vscode/chat/run.js --plan-file plan.json --segment chat-03 --local --vscode <VS Code executable> --vsix <the Agent Tower .vsix>
node test/vscode/run.js <the Agent Tower .vsix> --local --plan-file plan.json --segment look
```

Without a plan file, either test takes `--shard <index>/<count>` (`1/3` to `3/3` for three shards) with `--shard-times <record files or folders>` to split its own steps by recorded time. Add `--plan` to print the split without opening a window.

## Build and try a package

`bash build/pack.sh` builds `build/xnervwang.agent-tower-<version>.vsix`. To try the package, run `code --install-extension <file> --force`. A rebuilt `.vsix` has the same version number as the installed package, so you need `--force` to replace it.

If the rebuilt `.vsix` changes a view's `when` clause, quit VS Code and open it again. Reloading the window is not enough.

`bash build/pre-push.sh` runs `node test/check.js`, builds the package and installs it in a separate copy of VS Code to check that Agent Tower starts. Run `git config core.hooksPath .githooks` in your clone so that each `git push` runs `build/pre-push.sh` first.

## Screenshots

`test/vscode/readme-shots.js` takes the [handbook](docs/README.md) screenshots. It opens a separate copy of VS Code with only the Agent Tower `.vsix` you supply installed. It runs no `claude`, `codex` or `opencode` program. The demo conversations run on the same stand-ins as the window tests, so the screenshots show the conversations as they were recorded. The script's header lists its requirements and describes how a shot is written.

The script copies the demo project and conversations from the demo pack into a throwaway home folder. The pack's `pack.json` lists the Claude Code and Codex conversations. Its `opencode` entry names the folder that holds OpenCode's database. If your machine has a copy of the work tree but not the pack, copy the pack into `.shots-pack/` at the work tree's root and pass `--pack .shots-pack`. The records contain paths from the machine where the conversations were recorded, so `.gitignore` keeps `.shots-pack/` out of git.

```sh
xvfb-run -a -s '-screen 0 3200x2000x24' node test/vscode/readme-shots.js --pack <demo pack> --vsix <the Agent Tower .vsix> [--out <folder>] [--list] [<shot> | <prefix>* ...]
```

In `test/vscode/shots/`, `shared.js` lists shots common to all three kinds of conversation. `opencode.js`, `claude.js` and `codex.js` list each agent's own shots, whose names start with the agent's name. Use `--list` to print the names without taking a screenshot. A trailing `*` takes all shots whose names start with the preceding text. Without `--out`, the script saves screenshots in `images/shots/`.
