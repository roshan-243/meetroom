/**
 * MeetRoom native terminal backed by the bounded Sandbox runner.
 * Each submitted command is isolated; filesystem state is not persisted.
 */

export function initNativeTerminal(container, opts = {}) {
  if (!window.Terminal) {
    console.error('xterm.js not loaded');
    return null;
  }

  const term = new window.Terminal({
    cursorBlink: true,
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    fontSize: 14,
    theme: {
      background: '#012456',
      foreground: '#f0f0f0',
      cursor: '#ffffff',
      selection: 'rgba(255,255,255,.3)'
    },
    scrollback: 5000,
    convertEol: true
  });
  const fitAddon = window.FitAddon && window.FitAddon.FitAddon ? new window.FitAddon.FitAddon() : null;
  if (fitAddon) term.loadAddon(fitAddon);
  term.open(container);
  if (fitAddon) fitAddon.fit();

  container.style.minHeight = '280px';
  container.style.height = opts.height || '340px';
  container.style.background = '#012456';
  container.style.borderRadius = '6px';
  container.style.overflow = 'hidden';

  const prompt = 'meetroom$ ';
  term.writeln('MeetRoom Sandbox Terminal');
  term.writeln('One isolated command per request; network is disabled.\n');
  term.write(prompt);

  let currentLine = '';
  let running = false;
  const history = [];
  let historyIndex = 0;

  const redraw = next => {
    term.write(`\r\x1b[2K${prompt}${next}`);
    currentLine = next;
  };

  async function submit() {
    const cmd = currentLine.trim();
    term.write('\r\n');
    currentLine = '';
    if (!cmd) {
      term.write(prompt);
      return;
    }
    history.push(cmd);
    historyIndex = history.length;
    running = true;
    try {
      const output = opts.onCommand ? await opts.onCommand(cmd) : '(No command handler wired yet)';
      if (output) {
        const text = String(output);
        if (text.includes('\x1b')) term.write(text);
        else term.writeln(text);
      }
    } catch (err) {
      term.writeln(String(err));
    } finally {
      running = false;
      term.write(prompt);
    }
  }

  term.onData(data => {
    if (data === '\r') {
      if (!running) submit();
    } else if (data === '\u0003') {
      currentLine = '';
      term.write('^C\r\n' + prompt);
    } else if (data === '\u007f') {
      if (currentLine.length) {
        currentLine = currentLine.slice(0, -1);
        term.write('\b \b');
      }
    } else if (data === '\u001b[A') {
      if (history.length) {
        historyIndex = Math.max(0, historyIndex - 1);
        redraw(history[historyIndex] || '');
      }
    } else if (data === '\u001b[B') {
      if (history.length) {
        historyIndex = Math.min(history.length, historyIndex + 1);
        redraw(history[historyIndex] || '');
      }
    } else if ([...data].every(ch => ch.charCodeAt(0) >= 32)) {
      currentLine += data;
      term.write(data);
    }
  });

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (fitAddon) fitAddon.fit(); }) : null;
  if (ro) ro.observe(container);

  return {
    term,
    write: text => term.write(text),
    writeln: text => term.writeln(text),
    clear: () => term.clear(),
    destroy: () => {
      if (ro) ro.disconnect();
      term.dispose();
    }
  };
}
