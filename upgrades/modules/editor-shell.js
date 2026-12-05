/**
 * MeetRoom - Editor Shell
 * Bridges multi-file workspace, Monaco, terminal, and run actions.
 * Drop-in helper for gradually extracting editor UI from index.html.
 *
 * Dependencies:
 * - multifile.js
 * - terminal.js (initNativeTerminal)
 * - Existing Monaco instance
 *
 * Usage example (inside your existing editor init):
 *   import { createEditorShell } from './modules/editor-shell.js';
 *   const shell = createEditorShell({
 *     editor, // Monaco editor
 *     workspace: createWorkspace([{ path: 'main.go', content: 'package main\n' }]),
 *     terminalContainer: document.getElementById('terminal-panel'),
 *     onRun: async (manifest, language) => { ... call /api/sandbox-run or multi-file later }
 *   });
 */

import { createWorkspace, renderFileExplorer, renderTabs } from './multifile.js';

export function createEditorShell(opts = {}) {
  const {
    editor,
    workspace = createWorkspace(),
    terminalContainer,
    fileExplorerEl,
    tabsEl,
    onRun,
    onStatus,
  } = opts;

  let termApi = null;

  function syncEditorFromWorkspace() {
    if (!editor) return;
    const content = workspace.getCurrentContent();
    const lang = workspace.getCurrentLanguage();
    if (editor.getValue() !== content) {
      editor.setValue(content);
    }
    // Monaco language model switch if needed
    const model = editor.getModel();
    if (model && monaco?.editor?.setModelLanguage) {
      monaco.editor.setModelLanguage(model, lang);
    }
  }

  function bindEditorChanges() {
    if (!editor) return;
    editor.onDidChangeModelContent(() => {
      workspace.updateCurrent(editor.getValue());
    });
  }

  function initTerminal() {
    if (!terminalContainer || typeof initNativeTerminal !== 'function') return;
    termApi = initNativeTerminal(terminalContainer, {
      onCommand: async (cmd) => {
        onStatus?.('running');
        // Placeholder: later route safe commands to sandbox or local
        return `// Command received: ${cmd}\n// Full sandbox terminal execution coming with multi-file backend`;
      }
    });
  }

  function runCurrent() {
    const manifest = workspace.getManifest();
    const current = workspace.getState().currentPath;
    const lang = workspace.getCurrentLanguage();
    onRun?.(manifest, lang, current);
  }

  function runProject() {
    const manifest = workspace.getManifest();
    // Prefer entrypoint (main.*, index.*, etc.)
    const entry = manifest.find(f => /^(main|index)\./.test(f.path.split('/').pop())) || manifest[0];
    onRun?.(manifest, entry?.language || 'plaintext', entry?.path);
  }

  // UI bindings if elements provided
  if (fileExplorerEl) renderFileExplorer(fileExplorerEl, workspace);
  if (tabsEl) renderTabs(tabsEl, workspace, () => syncEditorFromWorkspace());

  workspace.subscribe(() => syncEditorFromWorkspace());
  bindEditorChanges();
  initTerminal();

  // Keyboard shortcuts
  function onKey(e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      runCurrent();
    }
    if ((e.ctrlKey || e.metaKey) && e.key === '.') {
      e.preventDefault();
      onStatus?.('stopped');
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      e.preventDefault();
      // Mark clean / autosave hook
      workspace.getState().files.forEach(f => {
        const meta = workspace.getState(); // simplistic
      });
    }
  }
  document.addEventListener('keydown', onKey);

  return {
    workspace,
    termApi,
    runCurrent,
    runProject,
    syncEditorFromWorkspace,
    destroy: () => document.removeEventListener('keydown', onKey),
  };
}
