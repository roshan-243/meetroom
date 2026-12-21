/**
 * MeetRoom native terminal backed by the bounded Sandbox runner.
 * Profiles change the prompt, colors, and familiar command aliases; execution
 * remains isolated, stateless POSIX shell execution in the Sandbox.
 */

const PROFILES = {
  bash: { key: 'bash', label: 'Bash', prompt: 'meetroom@room:~$ ', welcome: 'MeetRoom Bash terminal' },
  ubuntu: { key: 'ubuntu', label: 'Ubuntu', prompt: 'ubuntu@meetroom:~$ ', welcome: 'MeetRoom Ubuntu terminal' },
  root: { key: 'root', label: 'Ubuntu (root)', prompt: 'root@meetroom:/# ', welcome: 'MeetRoom Ubuntu root terminal' },
  cmd: { key: 'cmd', label: 'Command Prompt', prompt: 'C:\\MeetRoom> ', welcome: 'MeetRoom Command Prompt' },
  powershell: { key: 'powershell', label: 'PowerShell', prompt: 'PS C:\\MeetRoom> ', welcome: 'MeetRoom PowerShell' }
};
const COMPLETIONS = {
  bash: ['cat', 'cd', 'clear', 'echo', 'env', 'exit', 'grep', 'head', 'ls', 'mkdir', 'pwd', 'printf', 'printenv', 'python3', 'sh', 'tail', 'uname', 'whoami'],
  ubuntu: ['apt', 'cat', 'cd', 'clear', 'echo', 'env', 'exit', 'grep', 'head', 'id', 'ls', 'mkdir', 'pip', 'pip3', 'pkg', 'printf', 'python3', 'sudo', 'tail', 'uname', 'whoami'],
  root: ['apt', 'apt-get', 'cat', 'cd', 'clear', 'echo', 'env', 'exit', 'grep', 'head', 'id', 'ls', 'mkdir', 'pip', 'pip3', 'pkg', 'printf', 'python3', 'sudo', 'tail', 'uname', 'whoami'],
  cmd: ['cd', 'cls', 'copy', 'del', 'dir', 'echo', 'exit', 'findstr', 'help', 'hostname', 'move', 'set', 'type', 'ver', 'where', 'whoami'],
  powershell: ['cat', 'cd', 'Clear-Host', 'echo', 'exit', 'Get-ChildItem', 'Get-Content', 'Get-Help', 'Get-Location', 'Get-Process', 'Get-Service', 'gci', 'gcp', 'gci', 'ls', 'pwd', 'Set-Location', 'Select-String', 'Test-Path', 'Write-Output']
};
const ANSI = {reset: '\x1b[0m', command: '\x1b[36m', option: '\x1b[33m', string: '\x1b[32m', pipe: '\x1b[35m', comment: '\x1b[90m'};

function highlightLine(line, profileKey) {
  if (profileKey === 'bash' || !line) return line;
  const tokenPattern = /("(?:\\.|[^"])*"|'(?:\\.|[^'])*'|#[^\s]*|\|\||&&|\||[^\s]+)/g;
  let output = '';
  let cursor = 0;
  let tokenIndex = 0;
  let match;
  while ((match = tokenPattern.exec(line))) {
    output += line.slice(cursor, match.index);
    const token = match[0];
    let color = '';
    if (token === '|' || token === '||' || token === '&&') color = ANSI.pipe;
    else if (token.startsWith('#')) color = ANSI.comment;
    else if (token.startsWith('-')) color = ANSI.option;
    else if (/^("|')/.test(token)) color = ANSI.string;
    else if (tokenIndex === 0 || /(?:\||&&)\s*$/.test(line.slice(0, match.index))) color = ANSI.command;
    output += color ? color + token + ANSI.reset : token;
    cursor = match.index + token.length;
    tokenIndex += 1;
  }
  return output + line.slice(cursor);
}

function completionInfo(line, profileKey) {
  const match = /(^|[|;&]\s*)([^\s]*)$/.exec(line);
  if (!match) return null;
  const prefix = match[2] || '';
  const start = line.length - prefix.length;
  const candidates = (COMPLETIONS[profileKey] || COMPLETIONS.bash).filter(item => item.toLowerCase().startsWith(prefix.toLowerCase()));
  return {prefix, start, candidates};
}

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
      cursor: '#7dd3fc',
      cursorAccent: '#0b0f14',
      black: '#0b0f14', brightBlack: '#64748b',
      blue: '#60a5fa', brightBlue: '#93c5fd',
      cyan: '#22d3ee', brightCyan: '#67e8f9',
      green: '#4ade80', brightGreen: '#86efac',
      yellow: '#facc15', brightYellow: '#fde047',
      red: '#fb7185', brightRed: '#fda4af',
      magenta: '#c084fc', brightMagenta: '#d8b4fe',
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
  let activeAbort = null;
  const history = [];
  let historyIndex = 0;
  let completionState = null;

  const prompt = () => profile.prompt;
  const writePrompt = () => term.write(prompt());
  const redraw = next => {
    term.write(`\r\x1b[2K${prompt()}${highlightLine(next, profile.key)}`);
    currentLine = next;
  };

  const complete = () => {
    const info = completionInfo(currentLine, profile.key);
    if (!info || !info.candidates.length) return;
    const stateKey = `${profile.key}:${currentLine.slice(0, info.start)}:${info.prefix}`;
    if (!completionState || completionState.key !== stateKey) completionState = {key: stateKey, candidates: info.candidates, index: 0};
    else completionState.index = (completionState.index + 1) % completionState.candidates.length;
    const candidate = completionState.candidates[completionState.index];
    if (completionState.candidates.length > 1 && candidate === info.prefix) {
      term.write('\r\n' + completionState.candidates.join('  ') + '\r\n');
    }
    redraw(currentLine.slice(0, info.start) + candidate + (completionState.candidates.length === 1 ? ' ' : ''));
  };

  term.writeln(profile.welcome);
  term.writeln('Each command runs in an isolated Sandbox; network is disabled and files are not persisted.');
  term.writeln('Use the profile and execution selectors above to switch prompt styles.');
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
    completionState = null;
    running = true;
    activeAbort = new AbortController();
    try {
      const output = opts.onCommand ? await opts.onCommand(cmd, profile.key, activeAbort.signal) : '(No command handler wired yet)';
      if (output) {
        const text = String(output);
        if (text.includes('\x1b')) term.write(text);
        else term.writeln(text);
      }
    } catch (err) {
      term.writeln(String(err));
    } finally {
      running = false;
      activeAbort = null;
      writePrompt();
    }
  }

  term.onData(data => {
    if (data === '\r') {
      if (!running) submit();
    } else if (data === '\u0003') {
      const wasRunning = running && activeAbort;
      if (wasRunning) {
        activeAbort.abort();
        if (typeof opts.onInterrupt === 'function') opts.onInterrupt();
      }
      currentLine = '';
      term.write('^C\r\n' + (wasRunning ? '' : prompt()));
    } else if (data === '\u007f') {
      if (currentLine.length) {
        currentLine = currentLine.slice(0, -1);
        completionState = null;
        redraw(currentLine);
      }
    } else if (data === '\t') {
      if (!running) complete();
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
      completionState = null;
      redraw(currentLine);
    }
  });

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (fitAddon) fitAddon.fit(); }) : null;
  if (ro) ro.observe(container);

  return {
    term,
    write: text => term.write(text),
    writeln: text => term.writeln(text),
    clear: () => term.clear(),
    clearScreen: () => { term.clear(); currentLine = ''; completionState = null; term.write(prompt()); },
    setProfile: key => {
      profile = PROFILES[key] || PROFILES.bash;
      completionState = null;
      redraw(currentLine);
    },
    interrupt: () => {
      if (!activeAbort) return false;
      activeAbort.abort();
      if (typeof opts.onInterrupt === 'function') opts.onInterrupt();
      return true;
    },
    isRunning: () => running,
    getProfile: () => profile.key,
    runCommand: command => { if (running) return false; currentLine = String(command || ''); completionState = null; redraw(currentLine); submit(); return true; },
    destroy: () => {
      if (ro) ro.disconnect();
      term.dispose();
    }
  };
}
