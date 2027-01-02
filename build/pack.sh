#!/bin/bash
# BSD 3-Clause License
# Copyright (c) 2026-2027, Xnerv Wang
# All rights reserved.

# Build build/<publisher>.<name>-<version>.vsix from the paths below, less what .vscodeignore leaves out.
set -euo pipefail
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
# The chat pages' webview loads markdown-it's, highlight.js's and mermaid's browser builds, the codicon font and the Sketch
# editor's polygon-clipping from node_modules.
# schemas/ holds the schema VS Code checks Claude Code's settings files against (package.json's jsonValidation).
exec node "$root/shared/build/pack-vsix.js" "$root" package.json package.nls.json package.nls.zh-cn.json package.nls.zh-tw.json extension.js src chat images schemas README.md CHANGELOG.md ThirdPartyNotices.txt node_modules/markdown-it/package.json node_modules/markdown-it/dist/browser/markdown-it.umd.min.js node_modules/@vscode/codicons/package.json node_modules/@vscode/codicons/dist/codicon.css node_modules/@vscode/codicons/dist/codicon.ttf node_modules/@highlightjs/cdn-assets/package.json node_modules/@highlightjs/cdn-assets/highlight.min.js node_modules/@mermaid-js/tiny/package.json node_modules/@mermaid-js/tiny/dist/mermaid.tiny.js node_modules/polygon-clipping/package.json node_modules/polygon-clipping/dist/polygon-clipping.umd.min.js
