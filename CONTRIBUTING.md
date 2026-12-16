# Contributing to Agent Tower

This guide is for people who change the Agent Tower code.

[docs/protocol.md](docs/protocol.md) describes how an extension shows its agent's conversations in Agent Tower.

## Tests

`node test/check.js` runs every check in `test/parts/`. There's nothing to install first.

The window test runs Agent Tower in real VS Code windows with a stand-in agent; to build the `.vsix` it takes, see [Build and try a package](#build-and-try-a-package). Outside continuous integration (CI), it requires `--local`:

```sh
node test/vscode/run.js <the Agent Tower .vsix> --local
```

Add `--look` to save a screenshot of each step for review. Use `--out <folder>` to choose where screenshots and logs go. When a step fails, the test saves a screenshot and the window's HTML and text in `<folder>/state/`.

To select steps by name, set `AGENT_TOWER_UI_STEPS` to a regular expression. The window test runs the matching steps in `test/vscode/ui.js` and follows `needs()` to include their direct and indirect dependencies. This command runs the first two steps:

```sh
AGENT_TOWER_UI_STEPS='^(alone|first-start)$' node test/vscode/run.js <the Agent Tower .vsix> --local --out <folder>
```

`.github/workflows/vscode.yml` runs `test/vscode/run.js` on Linux, macOS and Windows. To start a run on GitHub, open the `vscode` workflow and click "Run workflow". Choose one system or `all` in `os`. The `steps` field accepts a regular expression and runs every step when empty.

For each VS Code window, `test/vscode/run.js` and `test/vscode/chat/run.js` point `HOME`, `CODEX_HOME` and, on Windows, `USERPROFILE` into a new temporary folder and unset `CLAUDE_CONFIG_DIR` so it follows `HOME`. This keeps Claude Code and Codex conversations out of your own `~/.claude` and `~/.codex`. If your script calls `open()` from `test/vscode/lib/window.js` or `test/vscode/chat/lib/window.js`, point `HOME`, `CLAUDE_CONFIG_DIR`, `CODEX_HOME` and, on Windows, `USERPROFILE` into a temporary folder; otherwise `open()` throws before VS Code starts and names the variable and the folder it points to.

## Build and try a package

`bash build/pack.sh` builds `build/xnervwang.agent-tower-<version>.vsix`. To try the package, install it with `code --install-extension <file> --force` before installing the extension that uses it. A rebuilt `.vsix` has the same version number as the installed package, so you need `--force` to replace it.

If the rebuilt `.vsix` changes a view's `when` clause, quit VS Code and open it again. Reloading the window is not enough.

`bash build/pre-push.sh` runs `node test/check.js`, builds the package and installs it in a separate copy of VS Code to check that Agent Tower starts. Run `git config core.hooksPath .githooks` in your clone to run `build/pre-push.sh` before each `git push`.

## Screenshots

`test/vscode/readme-shots.js` takes the [handbook](docs/README.md) screenshots. It opens a separate copy of VS Code with only the Agent Tower `.vsix` you supply installed. It uses neither the Claude Code nor the Codex extension and runs no `claude`, `codex` or `opencode` program. The demo conversations run on the same stand-ins as the window tests, so the pages show what the conversations recorded. No model is called. The script's header lists its requirements and describes how a shot is written.

The script copies the demo project and conversations from the demo pack into a throwaway home folder. The pack's `pack.json` lists the Claude Code and Codex conversations. Its `opencode` entry names the folder that holds OpenCode's records of its conversations. If your machine has a copy of the work tree but not the pack, copy the pack into `.shots-pack/` at the work tree's root and pass `--pack .shots-pack`. The records contain paths from the machine where the conversations were recorded, so `.gitignore` keeps `.shots-pack/` out of git.

```sh
xvfb-run -a -s '-screen 0 3200x2000x24' node test/vscode/readme-shots.js --pack <demo pack> --vsix <the Agent Tower .vsix> [--out <folder>] [--list] [<shot> | <prefix>* ...]
```

In `test/vscode/shots/`, `shared.js` lists shots common to all three kinds of conversation. `opencode.js`, `claude.js` and `codex.js` list each agent's own shots. Those names start with the agent's name, as in `claude-…`. Use `--list` to print the names without taking a screenshot. A trailing `*` takes all shots whose names start with the preceding text. Without `--out`, the script saves screenshots in `images/shots/`.
