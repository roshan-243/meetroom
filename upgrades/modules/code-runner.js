/**
 * MeetRoom - Code Runner Module (drop-in)
 * Handles ▶ Run for web languages (iframe + console capture),
 * Python (Pyodide), SQL (sql.js), and a stub for compiled languages.
 *
 * Dependencies (load via jsDelivr before this module):
 * - https://cdn.jsdelivr.net/pyodide/v0.26.2/full/pyodide.js
 * - https://cdn.jsdelivr.net/npm/sql.js@1.11.0/dist/sql-wasm.js
 *   + sql-wasm.wasm (locateFile handles it)
 *
 * Usage:
 *   import { runCode, clearConsole, initRuntimes } from './modules/code-runner.js';
 *   await initRuntimes();
 *   runCode({ language, code, onOutput, onError, onStatus });
 */

let pyodide = null;
let sqlJs = null;
let sqlDb = null;

export async function initRuntimes() {
  // Pyodide
  if (typeof loadPyodide === 'function' && !pyodide) {
    try {
      pyodide = await loadPyodide({ indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.26.2/full/' });
      console.log('[MeetRoom] Pyodide ready');
    } catch (e) {
      console.warn('[MeetRoom] Pyodide failed to load', e);
    }
  }

  // sql.js
  if (typeof initSqlJs === 'function' && !sqlJs) {
    try {
      sqlJs = await initSqlJs({
        locateFile: file => `https://cdn.jsdelivr.net/npm/sql.js@1.11.0/dist/${file}`
      });
      sqlDb = new sqlJs.Database();
      console.log('[MeetRoom] sql.js ready');
    } catch (e) {
      console.warn('[MeetRoom] sql.js failed to load', e);
    }
  }
}

/**
 * Main entry: run code based on language
 * @param {Object} opts
 * @param {string} opts.language - monaco language id (python, javascript, sql, html, etc.)
 * @param {string} opts.code
 * @param {Function} opts.onOutput - (text, type) => void  type: 'stdout'|'stderr'|'info'|'table'
 * @param {Function} opts.onError
 * @param {Function} opts.onStatus - (status: 'running'|'done'|'error')
 * @param {HTMLElement} [opts.previewIframe] - for HTML/CSS/JS
 */
export async function runCode(opts) {
  const { language, code, onOutput, onError, onStatus, previewIframe } = opts;
  onStatus?.('running');

  try {
    switch (language) {
      case 'html':
      case 'css':
      case 'javascript':
      case 'typescript':
        await runWeb({ code, language, onOutput, previewIframe });
        break;
      case 'python':
        await runPython({ code, onOutput, onError });
        break;
      case 'sql':
        await runSql({ code, onOutput, onError });
        break;
      default:
        onOutput(`Execution for "${language}" is not available in the free client-side runtime.\nUse Python, SQL, or Web languages, or add a backend proxy.`, 'info');
    }
    onStatus?.('done');
  } catch (err) {
    onError?.(err);
    onOutput(String(err), 'stderr');
    onStatus?.('error');
  }
}

async function runWeb({ code, language, onOutput, previewIframe }) {
  if (!previewIframe) {
    onOutput('No preview iframe available for web languages.', 'stderr');
    return;
  }

  let srcDoc = code;
  if (language === 'javascript' || language === 'typescript') {
    srcDoc = `<!DOCTYPE html><html><body><script>
      const orig = { log: console.log, warn: console.warn, error: console.error };
      console.log = (...a) => { parent.postMessage({type:'console', level:'log', args:a}, '*'); orig.log(...a); };
      console.warn = (...a) => { parent.postMessage({type:'console', level:'warn', args:a}, '*'); orig.warn(...a); };
      console.error = (...a) => { parent.postMessage({type:'console', level:'error', args:a}, '*'); orig.error(...a); };
      ${code}
    <\/script></body></html>`;
  } else if (language === 'html') {
    srcDoc = code.replace('</body>', `<script>
      console.log = (...a) => parent.postMessage({type:'console', level:'log', args:a}, '*');
      console.warn = (...a) => parent.postMessage({type:'console', level:'warn', args:a}, '*');
      console.error = (...a) => parent.postMessage({type:'console', level:'error', args:a}, '*');
    <\/script></body>`);
  }

  previewIframe.srcdoc = srcDoc;

  const handler = (e) => {
    if (e.data?.type === 'console') {
      const text = e.data.args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ');
      onOutput(text, e.data.level === 'error' ? 'stderr' : 'stdout');
    }
  };
  window.addEventListener('message', handler);
  setTimeout(() => window.removeEventListener('message', handler), 30000);
  onOutput('(Preview updated. Console messages from the page appear here.)', 'info');
}

async function runPython({ code, onOutput, onError }) {
  if (!pyodide) {
    onOutput('Pyodide not loaded. Call initRuntimes() first.', 'stderr');
    return;
  }

  pyodide.runPython(`
import sys
from io import StringIO
_stdout = StringIO()
_stderr = StringIO()
sys.stdout = _stdout
sys.stderr = _stderr
`);

  try {
    const result = await pyodide.runPythonAsync(code);
    const stdout = pyodide.runPython('_stdout.getvalue()');
    const stderr = pyodide.runPython('_stderr.getvalue()');

    if (stdout) onOutput(stdout, 'stdout');
    if (stderr) onOutput(stderr, 'stderr');
    if (result !== undefined && result !== null && String(result) !== 'undefined') {
      onOutput(String(result), 'stdout');
    }
    if (!stdout && !stderr && (result === undefined || result === null)) {
      onOutput('(no output)', 'info');
    }
  } catch (err) {
    onError?.(err);
    onOutput(String(err), 'stderr');
  }
}

async function runSql({ code, onOutput, onError }) {
  if (!sqlDb) {
    onOutput('sql.js not loaded. Call initRuntimes() first.', 'stderr');
    return;
  }

  try {
    const results = sqlDb.exec(code);
    if (!results || results.length === 0) {
      onOutput('Query executed (no result set).', 'info');
      return;
    }

    results.forEach((res, idx) => {
      onOutput(`\n--- Result ${idx + 1} ---`, 'info');
      const cols = res.columns;
      const rows = res.values;
      const header = cols.join(' | ');
      const sep = cols.map(() => '---').join(' | ');
      onOutput(header, 'stdout');
      onOutput(sep, 'stdout');
      rows.forEach(row => {
        onOutput(row.map(v => v === null ? 'NULL' : String(v)).join(' | '), 'stdout');
      });
      onOutput(`(${rows.length} row${rows.length === 1 ? '' : 's'})`, 'info');
    });
  } catch (err) {
    onError?.(err);
    onOutput(String(err), 'stderr');
  }
}

export function clearConsole(consoleEl) {
  if (consoleEl) consoleEl.innerHTML = '';
}

export function getSqlDb() {
  return sqlDb;
}
