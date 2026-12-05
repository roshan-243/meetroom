/**
 * Drop-in integration for multi-file editor + terminal.
 * Load this after Monaco and after the page has a #monaco-container or similar.
 *
 * Add these elements somewhere in your room/editor UI:
 * <div id="file-explorer" style="width:220px;background:#1e1e1e;overflow:auto;flex-shrink:0"></div>
 * <div style="display:flex;flex-direction:column;flex:1">
 *   <div id="editor-tabs" style="height:36px;background:#252526;display:flex;align-items:center"></div>
 *   <div id="monaco-container" style="flex:1;min-height:300px"></div>
 *   <div id="terminal-container" style="height:260px"></div>
 * </div>
 *
 * Then call:
 *   import('./upgrades/integrate-editor.js').then(m => m.attachEditorShell(monacoEditor));
 */

import { createWorkspace } from './modules/multifile.js';
import { createEditorShell } from './modules/editor-shell.js';

export function attachEditorShell(monacoEditor, options = {}) {
  const workspace = createWorkspace(options.initialFiles || [
    {
      path: 'main.go',
      content: 'package main\n\nimport "fmt"\n\nfunc main() {\n  fmt.Println("Hello from MeetRoom multi-file")\n}\n',
    },
    {
      path: 'utils.go',
      content: 'package main\n\nfunc helper() string {\n  return "ok"\n}\n',
    },
  ]);

  const shell = createEditorShell({
    editor: monacoEditor,
    workspace,
    terminalContainer: document.getElementById('terminal-container'),
    fileExplorerEl: document.getElementById('file-explorer'),
    tabsEl: document.getElementById('editor-tabs'),
    onStatus: (status) => {
      const el = document.getElementById('run-status');
      if (el) el.textContent = status;
    },
  });

  // Expose for debugging / host controls
  window.meetroomEditorShell = shell;
  return shell;
}

// Auto-attach if a global monacoEditor exists
if (typeof window !== 'undefined' && window.monacoEditor) {
  attachEditorShell(window.monacoEditor);
}
