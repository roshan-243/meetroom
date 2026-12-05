# Multi-file + Terminal Integration Guide

This covers the next steps (client multi-file, terminal wiring, gradual extraction) without rewriting the monolithic `index.html` yet.

## 1. Client-side multi-file model
New module: `upgrades/modules/multifile.js`

```js
import { createWorkspace, renderFileExplorer, renderTabs } from './upgrades/modules/multifile.js';

const workspace = createWorkspace([
  { path: 'main.go', content: 'package main\n\nimport "fmt"\n\nfunc main() {\n  fmt.Println("Hello")\n}' },
  { path: 'utils.go', content: 'package main\n\nfunc helper() string { return "ok" }' },
]);
```

## 2. Editor shell + terminal
New module: `upgrades/modules/editor-shell.js`

```js
import { createEditorShell } from './upgrades/modules/editor-shell.js';

// After Monaco is ready and you have the editor instance:
const shell = createEditorShell({
  editor: monacoEditor,
  workspace,
  terminalContainer: document.getElementById('terminal-container'),
  fileExplorerEl: document.getElementById('file-explorer'),
  tabsEl: document.getElementById('editor-tabs'),
  onRun: async (manifest, language, entryPath) => {
    // Current single-file API
    const currentFile = manifest.find(f => f.path === entryPath) || manifest[0];
    const res = await fetch('/api/sandbox-run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language, code: currentFile.content, stdin: '' }),
    });
    const data = await res.json();
    // Write to terminal or output panel
    if (shell.termApi) {
      shell.termApi.writeln(data.stdout || data.stderr || data.error || '');
    }
  },
  onStatus: (status) => console.log('Run status:', status),
});
```

## 3. UI structure (match Figma)
Add these elements near your existing editor:

```html
<div id="file-explorer" style="width:240px;background:#1e1e1e;overflow:auto"></div>
<div id="editor-tabs" style="height:36px;background:#252526;display:flex"></div>
<div id="monaco-container" style="flex:1"></div>
<div id="terminal-container" style="height:280px;background:#012456"></div>
```

Load xterm as already documented in `terminal.js`.

## 4. Gradual extraction
1. Keep using the modules above as drop-ins.
2. Move language selector, run button handlers, and status chips into `editor-shell.js` or a new `editor-ui.js`.
3. Later move collaboration (Yjs binding) into its own module.
4. Only introduce a build step once the modules are stable.

## 5. Future multi-file sandbox
When ready, extend `/api/sandbox-run` to accept:
```json
{
  "language": "go",
  "files": [
    { "path": "main.go", "content": "..." },
    { "path": "utils.go", "content": "..." }
  ],
  "entrypoint": "main.go"
}
```
Then write all files via `sandbox.writeFiles` and run the entrypoint.

## Keyboard shortcuts already wired in editor-shell
- Ctrl/Cmd + Enter → Run current
- Ctrl/Cmd + . → Stop signal
- Ctrl/Cmd + S → Save hook (extend as needed)

## Next recommended PR
Wire the three DOM containers into `index.html` (or a temporary overlay) and call `createEditorShell` after Monaco loads. This gives multi-file tabs + explorer + terminal with minimal risk to the existing meeting flow.
