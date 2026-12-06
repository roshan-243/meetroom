/**
 * MeetRoom native terminal backed by the bounded Sandbox runner.
 * Profiles change the prompt and familiar command aliases; execution remains
 * isolated, stateless POSIX shell execution in the Sandbox.
 */

const PROFILES = {
  bash: { key: 'bash', label: 'Bash', prompt: 'meetroom@room:~$ ', welcome: 'MeetRoom Bash terminal' },
  cmd: { key: 'cmd', label: 'Command Prompt', prompt: 'C:\\MeetRoom> ', welcome: 'MeetRoom Command Prompt' },
  powershell: { key: 'powershell', label: 'PowerShell', prompt: 'PS C:\\MeetRoom> ', welcome: 'MeetRoom PowerShell' }
};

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
      background: '#0b0f14',
      foreground: '#d7e0ea',
      cursor: '#ffffff',
      selection: 'rgba(120,180,255,.3)'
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
  container.style.background = '#0b0f14';
  container.style.borderRadius = '6px';
  container.style.overflow = 'hidden';

  let profile = PROFILES[opts.profile] || PROFILES.bash;
  let currentLine = '';
  let running = false;
  const history = [];
  let historyIndex = 0;

  const prompt = () => profile.prompt;
  const writePrompt = () => term.write(prompt());
  const redraw = next => {
    term.write(`\r\x1b[2K${prompt()}${next}`);
    currentLine = next;
  };

  term.writeln(profile.welcome);
  term.writeln('Each command runs in an isolated Sandbox; network is disabled and files are not persisted.');
  term.writeln('Use the profile selector above to switch prompt styles.');
  term.write(prompt());

  async function submit() {
    const cmd = currentLine.trim();
    term.write('\r\n');
    currentLine = '';
    if (!cmd) {
      writePrompt();
      return;
    }
    history.push(cmd);
    historyIndex = history.length;
    running = true;
    try {
      const output = opts.onCommand ? await opts.onCommand(cmd, profile.key) : '(No command handler wired yet)';
      if (output) {
        const text = String(output);
        if (text.includes('\x1b')) term.write(text);
        else term.writeln(text);
      }
    } catch (err) {
      term.writeln(String(err));
    } finally {
      running = false;
      writePrompt();
    }
  }

  term.onData(data => {
    if (data === '\r') {
      if (!running) submit();
    } else if (data === '\u0003') {
      currentLine = '';
      term.write('^C\r\n' + prompt());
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
    clearScreen: () => { term.clear(); term.write(prompt()); },
    setProfile: key => {
      profile = PROFILES[key] || PROFILES.bash;
      redraw(currentLine);
    },
    getProfile: () => profile.key,
    destroy: () => {
      if (ro) ro.disconnect();
      term.dispose();
    }
  };
}
