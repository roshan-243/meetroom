/**
 * MeetRoom - Editor Shell
 * Bridges multi-file workspace, Monaco, terminal, and run actions.
 * Now sends full file manifests to the sandbox when available.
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
    if (typeof monaco !== 'undefined' && monaco.editor && editor.getModel()) {
      monaco.editor.setModelLanguage(editor.getModel(), lang);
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
        return `// Terminal command: ${cmd}\n// For full execution use Run (Ctrl+Enter)`;
      }
    });
  }

  async function runWithManifest(entrypoint) {
    const manifest = workspace.getManifest();
    const lang = workspace.getCurrentLanguage();
    const entry = entrypoint || workspace.getState().currentPath || (manifest[0] && manifest[0].path);
    onStatus?.('running');

    try {
      const res = await fetch('/api/sandbox-run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: lang,
          files: manifest,
          entrypoint: entry,
          stdin: '',
        }),
      });
      const data = await res.json();
      const output = data.stdout || data.stderr || data.error || '';
      if (termApi) {
        termApi.writeln(output);
      }
      onRun?.(manifest, lang, entry, data);
      onStatus?.(data.error ? 'error' : 'done');
    } catch (e) {
      if (termApi) termApi.writeln(String(e));
      onStatus?.('error');
    }
  }

  function runCurrent() {
    runWithManifest(workspace.getState().currentPath);
  }

  function runProject() {
    const manifest = workspace.getManifest();
    const entry = manifest.find(f => /^(main|index|Main)\./.test(f.path.split('/').pop())) || manifest[0];
    runWithManifest(entry?.path);
  }

  if (fileExplorerEl) renderFileExplorer(fileExplorerEl, workspace);
  if (tabsEl) renderTabs(tabsEl, workspace, () => syncEditorFromWorkspace());

  workspace.subscribe(() => syncEditorFromWorkspace());
  bindEditorChanges();
  initTerminal();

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
      // Autosave hook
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
