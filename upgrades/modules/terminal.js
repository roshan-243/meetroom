/**
 * MeetRoom - Spacious PowerShell-style Terminal (xterm.js)
 * Native terminal feel, large by default, never cramps the editor.
 *
 * Load xterm first:
 * <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/xterm@5.3.0/css/xterm.css">
 * <script src="https://cdn.jsdelivr.net/npm/xterm@5.3.0/lib/xterm.js"></script>
 * <script src="https://cdn.jsdelivr.net/npm/xterm-addon-fit@0.8.0/lib/xterm-addon-fit.js"></script>
 *
 * Usage:
 *   const term = initNativeTerminal(document.getElementById('terminal-container'), {
 *     onCommand: async (cmd) => { ... return output; }
 *   });
 *   // Default height is generous (320px). Resize freely.
 */

export function initNativeTerminal(container, opts = {}) {
  if (!window.Terminal) {
    console.error('xterm.js not loaded');
    return null;
  }

  const term = new window.Terminal({
    cursorBlink: true,
    fontFamily: 'Consolas, "Cascadia Code", "Courier New", monospace',
    fontSize: 14,
    theme: {
      background: '#012456', // classic PowerShell blue
      foreground: '#f0f0f0',
      cursor: '#ffffff',
      selection: 'rgba(255,255,255,0.3)'
    },
    scrollback: 5000,
    convertEol: true
  });

  const fitAddon = new window.FitAddon.FitAddon();
  term.loadAddon(fitAddon);
  term.open(container);
  fitAddon.fit();

  // Make container spacious by default
  container.style.minHeight = '280px';
  container.style.height = opts.height || '340px';
  container.style.background = '#012456';
  container.style.borderRadius = '6px';
  container.style.overflow = 'hidden';

  term.writeln('Windows PowerShell');
  term.writeln('Copyright (C) Microsoft Corporation. All rights reserved.\n');
  term.writeln('MeetRoom Sandbox Terminal — type commands (pip, npm, python, etc.)\n');
  term.write('PS C:\\MeetRoom> ');

  let currentLine = '';
  const history = [];
  let historyIndex = -1;

  term.onData(data => {
    const code = data.charCodeAt(0);
    if (code === 13) { // Enter
      term.write('\r\n');
      const cmd = currentLine.trim();
      if (cmd) {
        history.push(cmd);
        historyIndex = history.length;
        if (opts.onCommand) {
          opts.onCommand(cmd).then(output => {
            if (output) term.writeln(output);
            term.write('PS C:\\MeetRoom> ');
          }).catch(err => {
            term.writeln(String(err));
            term.write('PS C:\\MeetRoom> ');
          });
        } else {
          term.writeln('(No command handler wired yet)');
          term.write('PS C:\\MeetRoom> ');
        }
      } else {
        term.write('PS C:\\MeetRoom> ');
      }
      currentLine = '';
    } else if (code === 127) { // Backspace
      if (currentLine.length > 0) {
        currentLine = currentLine.slice(0, -1);
        term.write('\b \b');
      }
    } else if (code === 27) {
      // Arrow keys (basic history)
    } else if (code >= 32) {
      currentLine += data;
      term.write(data);
    }
  });

  const ro = new ResizeObserver(() => fitAddon.fit());
  ro.observe(container);

  return {
    term,
    write: (text) => term.write(text),
    writeln: (text) => term.writeln(text),
    clear: () => term.clear(),
    destroy: () => {
      ro.disconnect();
      term.dispose();
    }
  };
}
