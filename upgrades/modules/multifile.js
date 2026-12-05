/**
 * MeetRoom - Lightweight client-side multi-file workspace
 * Supports file list, tabs, current file, and basic project structure.
 * Designed to work with existing Yjs + Monaco before full backend multi-file.
 *
 * Usage:
 *   import { createWorkspace } from './modules/multifile.js';
 *   const ws = createWorkspace();
 *   ws.addFile('main.go', 'package main\n\nfunc main() {}');
 *   ws.openFile('main.go');
 *   // Bind to Monaco: editor.setValue(ws.getCurrentContent())
 *   // On change: ws.updateCurrent(editor.getValue())
 */

export function createWorkspace(initialFiles = []) {
  const files = new Map(); // path -> { content, language, dirty }
  let currentPath = null;
  const openTabs = new Set();
  const listeners = new Set();

  function notify() {
    listeners.forEach(fn => fn({
      files: Array.from(files.entries()).map(([path, meta]) => ({ path, ...meta })),
      currentPath,
      openTabs: Array.from(openTabs),
    }));
  }

  function addFile(path, content = '', language = null) {
    if (files.has(path)) return;
    const lang = language || guessLanguage(path);
    files.set(path, { content, language: lang, dirty: false });
    if (!currentPath) {
      currentPath = path;
      openTabs.add(path);
    }
    notify();
  }

  function openFile(path) {
    if (!files.has(path)) return;
    currentPath = path;
    openTabs.add(path);
    notify();
  }

  function closeTab(path) {
    openTabs.delete(path);
    if (currentPath === path) {
      currentPath = openTabs.values().next().value || null;
    }
    notify();
  }

  function updateCurrent(content) {
    if (!currentPath || !files.has(currentPath)) return;
    const meta = files.get(currentPath);
    if (meta.content !== content) {
      meta.content = content;
      meta.dirty = true;
      notify();
    }
  }

  function getCurrentContent() {
    return currentPath && files.has(currentPath) ? files.get(currentPath).content : '';
  }

  function getCurrentLanguage() {
    return currentPath && files.has(currentPath) ? files.get(currentPath).language : 'plaintext';
  }

  function getManifest() {
    return Array.from(files.entries()).map(([path, meta]) => ({
      path,
      content: meta.content,
      language: meta.language,
    }));
  }

  function guessLanguage(path) {
    const ext = (path.split('.').pop() || '').toLowerCase();
    const map = {
      js: 'javascript', ts: 'typescript', py: 'python', go: 'go',
      rs: 'rust', java: 'java', c: 'c', cpp: 'cpp', h: 'c', hpp: 'cpp',
      sql: 'sql', html: 'html', css: 'css', md: 'markdown', json: 'json',
    };
    return map[ext] || 'plaintext';
  }

  // Seed initial files
  initialFiles.forEach(f => addFile(f.path, f.content, f.language));

  return {
    addFile,
    openFile,
    closeTab,
    updateCurrent,
    getCurrentContent,
    getCurrentLanguage,
    getManifest,
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    getState: () => ({
      files: Array.from(files.entries()).map(([path, meta]) => ({ path, ...meta })),
      currentPath,
      openTabs: Array.from(openTabs),
    }),
  };
}

export function renderFileExplorer(container, workspace) {
  function render() {
    const state = workspace.getState();
    container.innerHTML = '<div style="font-size:11px;color:#999;padding:8px 8px 4px">EXPLORER</div>';
    state.files.forEach(f => {
      const div = document.createElement('div');
      div.textContent = (f.path.includes('/') ? '  ' : '') + f.path.split('/').pop();
      div.style.cssText = 'padding:4px 12px;cursor:pointer;font-size:13px;color:#ddd';
      if (f.path === state.currentPath) div.style.background = '#333';
      div.onclick = () => workspace.openFile(f.path);
      container.appendChild(div);
    });
  }
  workspace.subscribe(render);
  render();
}

export function renderTabs(container, workspace, onSwitch) {
  function render() {
    const state = workspace.getState();
    container.innerHTML = '';
    state.openTabs.forEach(path => {
      const tab = document.createElement('span');
      tab.textContent = path.split('/').pop();
      tab.style.cssText = 'padding:6px 12px;cursor:pointer;font-size:13px;border-bottom:2px solid transparent';
      if (path === state.currentPath) tab.style.borderBottomColor = '#3b82f6';
      tab.onclick = () => {
        workspace.openFile(path);
        onSwitch?.(path);
      };
      container.appendChild(tab);
    });
  }
  workspace.subscribe(render);
  render();
}
