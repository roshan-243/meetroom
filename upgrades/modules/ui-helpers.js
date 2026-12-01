/**
 * MeetRoom - UI Helpers (toasts, spinner, clickable errors, console sync)
 *
 * Drop-in utilities that work with your existing LiveKit room and Monaco editor.
 */

export function showToast(message, type = 'info', duration = 2500) {
  let container = document.getElementById('meetroom-toasts');
  if (!container) {
    container = document.createElement('div');
    container.id = 'meetroom-toasts';
    container.style.cssText = `
      position: fixed; bottom: 20px; right: 20px; z-index: 9999;
      display: flex; flex-direction: column; gap: 8px; pointer-events: none;
    `;
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.textContent = message;
  toast.style.cssText = `
    background: ${type === 'success' ? '#2ea043' : type === 'error' ? '#da3633' : '#1f6feb'};
    color: white; padding: 10px 16px; border-radius: 6px; font-size: 13px;
    box-shadow: 0 4px 12px rgba(0,0,0,.3); pointer-events: auto;
    animation: slideIn 0.2s ease;
  `;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.3s';
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

export function setRunButtonLoading(button, loading) {
  if (!button) return;
  if (loading) {
    button.dataset.originalText = button.textContent;
    button.innerHTML = '<span class="spinner"></span> Running...';
    button.disabled = true;
  } else {
    button.textContent = button.dataset.originalText || '▶ Run';
    button.disabled = false;
  }
}

// Inject spinner CSS once
if (!document.getElementById('meetroom-spinner-style')) {
  const style = document.createElement('style');
  style.id = 'meetroom-spinner-style';
  style.textContent = `
    .spinner {
      display: inline-block; width: 12px; height: 12px;
      border: 2px solid rgba(255,255,255,.3); border-top-color: white;
      border-radius: 50%; animation: spin 0.6s linear infinite;
      margin-right: 6px; vertical-align: middle;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    @keyframes slideIn { from { transform: translateY(10px); opacity: 0; } to { transform: none; opacity: 1; } }
  `;
  document.head.appendChild(style);
}

/**
 * Make stderr line numbers clickable and jump in Monaco.
 * Call this after appending console output.
 */
export function makeErrorsClickable(consoleEl, monacoEditor) {
  if (!consoleEl || !monacoEditor) return;
  const lines = consoleEl.querySelectorAll('.stderr, .error-line');
  lines.forEach(el => {
    const text = el.textContent || '';
    // Match common patterns: "line 12", "File \"main.py\", line 12", "at line 12"
    const match = text.match(/(?:line|Line)\s+(\d+)/i) || text.match(/:(\d+):/);
    if (match) {
      const lineNum = parseInt(match[1], 10);
      el.style.cursor = 'pointer';
      el.style.textDecoration = 'underline';
      el.title = `Jump to line ${lineNum}`;
      el.onclick = () => {
        monacoEditor.revealLineInCenter(lineNum);
        monacoEditor.setPosition({ lineNumber: lineNum, column: 1 });
        monacoEditor.focus();
      };
    }
  });
}

/**
 * Broadcast console output over LiveKit data channel so everyone sees it.
 * Call after local run finishes.
 */
export function broadcastConsoleOutput(room, text, type = 'stdout') {
  if (!room || !room.localParticipant) return;
  const payload = JSON.stringify({
    type: 'console-output',
    text,
    outputType: type,
    timestamp: Date.now()
  });
  room.localParticipant.publishData(new TextEncoder().encode(payload), { reliable: true });
}

/**
 * Listen for console broadcasts from other participants.
 */
export function listenForConsoleBroadcast(room, onOutput) {
  if (!room) return;
  room.on('dataReceived', (payload, participant) => {
    try {
      const msg = JSON.parse(new TextDecoder().decode(payload));
      if (msg.type === 'console-output') {
        onOutput(msg.text, msg.outputType, participant?.identity);
      }
    } catch (_) {}
  });
}
