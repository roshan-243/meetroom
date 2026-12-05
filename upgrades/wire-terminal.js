/**
 * Wire the xterm.js terminal into the existing MeetRoom editor UI.
 *
 * 1. Add these script/link tags in <head> of index.html:
 * <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/xterm@5.3.0/css/xterm.css">
 * <script src="https://cdn.jsdelivr.net/npm/xterm@5.3.0/lib/xterm.js"></script>
 * <script src="https://cdn.jsdelivr.net/npm/xterm-addon-fit@0.8.0/lib/xterm-addon-fit.js"></script>
 *
 * 2. Then load this file after the page scripts, or call wireTerminal() after Monaco loads.
 */

import { initNativeTerminal } from './modules/terminal.js';

let termApi = null;

export function wireTerminal() {
  const pane = document.getElementById('terminalPane');
  const container = document.getElementById('terminalContainer');
  if (!pane || !container) {
    console.warn('Terminal elements not found');
    return;
  }

  // Ensure showCodeSub handles the terminal tab
  const originalShow = window.showCodeSub;
  if (typeof originalShow === 'function') {
    window.showCodeSub = function (sub) {
      originalShow(sub);
      if (pane) pane.style.display = sub === 'terminal' ? 'flex' : 'none';
      if (sub === 'terminal' && !termApi && container) {
        termApi = initNativeTerminal(container, {
          onCommand: async (cmd) => {
            // Basic local echo + optional sandbox hook
            if (cmd === 'clear' || cmd === 'cls') {
              termApi.clear();
              return '';
            }
            if (cmd.startsWith('run ') || cmd === 'run') {
              // Trigger the existing run if available
              if (typeof runCode === 'function') {
                runCode();
                return 'Running current file\u2026 (see Console tab for output)';
              }
            }
            return `Command not implemented yet: ${cmd}\n(Use the Run button for code execution)`;
          }
        });
      }
      if (sub === 'terminal' && termApi) {
        setTimeout(() => termApi.term && termApi.term.focus(), 50);
      }
    };
  }

  // Auto-init if already on terminal tab
  const active = document.querySelector('#codeSubtabs .subtab.on');
  if (active && active.dataset.sub === 'terminal') {
    window.showCodeSub('terminal');
  }

  return termApi;
}

// Auto-wire if loaded as a module and elements exist
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wireTerminal);
  } else {
    setTimeout(wireTerminal, 100);
  }
}
