/**
 * MeetRoom - Integration snippet
 * Wire the upgrades into your existing index.html / editor panel.
 *
 * 1. Add these script tags before your main logic:
 *    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/xterm@5.3.0/css/xterm.css">
 *    <script src="https://cdn.jsdelivr.net/npm/xterm@5.3.0/lib/xterm.js"></script>
 *    <script src="https://cdn.jsdelivr.net/npm/xterm-addon-fit@0.8.0/lib/xterm-addon-fit.js"></script>
 *    <script src="https://cdn.jsdelivr.net/pyodide/v0.26.2/full/pyodide.js"></script>
 *    <script src="https://cdn.jsdelivr.net/npm/sql.js@1.11.0/dist/sql-wasm.js"></script>
 *
 * 2. Import the modules (if using modules) or copy the functions.
 */

import { initRuntimes, runCode, clearConsole } from './modules/code-runner.js';
import { loadProblems, nextProblem } from './modules/problems.js';
import { initWhiteboard } from './modules/whiteboard.js';
import { showToast, setRunButtonLoading, makeErrorsClickable, broadcastConsoleOutput, listenForConsoleBroadcast } from './modules/ui-helpers.js';
import { initNativeTerminal } from './modules/terminal.js';

export async function wireMeetRoomUpgrades({
  ydoc,
  editor,
  runBtn,
  nextProblemBtn,
  previewIframe,
  consoleEl,
  terminalContainer,
  whiteboardCanvas,
  livekitRoom,
  currentLanguage = () => editor.getModel()?.getLanguageId() || 'python'
}) {
  await initRuntimes();
  const problems = await loadProblems('./upgrades/problems/problems.json');

  if (runBtn) {
    runBtn.onclick = async () => {
      setRunButtonLoading(runBtn, true);
      const lang = currentLanguage();
      const code = editor.getValue();
      const useSandbox = !['html','css','javascript','typescript','python','sql'].includes(lang);

      if (useSandbox) {
        try {
          const res = await fetch('/api/sandbox-run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ language: lang, code })
          });
          const data = await res.json();
          if (data.stdout) appendConsole(consoleEl, data.stdout, 'stdout');
          if (data.stderr) appendConsole(consoleEl, data.stderr, 'stderr');
          broadcastConsoleOutput(livekitRoom, data.stdout || data.stderr || '', data.stderr ? 'stderr' : 'stdout');
        } catch (e) {
          appendConsole(consoleEl, String(e), 'stderr');
        }
      } else {
        await runCode({
          language: lang,
          code,
          previewIframe,
          onOutput: (text, type) => {
            appendConsole(consoleEl, text, type);
            broadcastConsoleOutput(livekitRoom, text, type);
          },
          onStatus: (s) => { if (s !== 'running') setRunButtonLoading(runBtn, false); }
        });
      }
      setRunButtonLoading(runBtn, false);
      makeErrorsClickable(consoleEl, editor);
    };
  }

  if (nextProblemBtn) {
    nextProblemBtn.onclick = () => {
      nextProblem(ydoc, problems, { difficulty: 'All' });
      showToast('Next problem loaded', 'success');
    };
  }

  if (whiteboardCanvas) initWhiteboard(whiteboardCanvas, ydoc);

  if (terminalContainer) {
    initNativeTerminal(terminalContainer, {
      height: '360px',
      onCommand: async (cmd) => {
        if (cmd.startsWith('pip ') || cmd.startsWith('npm ')) {
          const res = await fetch('/api/sandbox-run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ language: 'python', code: `import subprocess; subprocess.run('${cmd}', shell=True)` })
          });
          const data = await res.json();
          return data.stdout || data.stderr || 'Done';
        }
        return `Command received: ${cmd}`;
      }
    });
  }

  if (livekitRoom) {
    listenForConsoleBroadcast(livekitRoom, (text, type) => appendConsole(consoleEl, text, type));
  }

  showToast('MeetRoom upgrades ready', 'success');
}

function appendConsole(el, text, type = 'stdout') {
  if (!el) return;
  const line = document.createElement('div');
  line.className = type;
  line.textContent = text;
  line.style.whiteSpace = 'pre-wrap';
  line.style.fontFamily = 'monospace';
  line.style.fontSize = '13px';
  line.style.padding = '2px 0';
  if (type === 'stderr') line.style.color = '#f85149';
  el.appendChild(line);
  el.scrollTop = el.scrollHeight;
}
