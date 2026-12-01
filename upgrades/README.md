# MeetRoom Modular Upgrades

Drop-in modules for your existing LiveKit + Yjs + Monaco MeetRoom app.  
All free, zero-API-key, client-side where possible.

## Files

| File | Purpose |
|------|---------|
| `modules/code-runner.js` | ▶ Run for Web (iframe + console capture), Python (Pyodide), SQL (sql.js) |
| `modules/problems.js` + `problems/problems.json` | 25+ interview problems, Yjs-synced “Next problem” |
| `modules/whiteboard.js` | Collaborative freehand whiteboard tab via Y.Array |
| `modules/ui-helpers.js` | Toasts, run spinner, clickable error lines, LiveKit console broadcast |

## Quick Integration Notes

### 1. Code Runner
```html
<script src="https://cdn.jsdelivr.net/pyodide/v0.26.2/full/pyodide.js"></script>
<script src="https://cdn.jsdelivr.net/npm/sql.js@1.11.0/dist/sql-wasm.js"></script>
```
```js
import { initRuntimes, runCode } from './modules/code-runner.js';
await initRuntimes();

document.getElementById('run-btn').onclick = () => {
  setRunButtonLoading(runBtn, true);
  runCode({
    language: currentLang,
    code: editor.getValue(),
    previewIframe: document.getElementById('preview-iframe'),
    onOutput: (text, type) => appendToConsole(text, type),
    onStatus: (s) => { if (s !== 'running') setRunButtonLoading(runBtn, false); }
  });
};
```

### 2. Next Problem
```js
import { loadProblems, nextProblem } from './modules/problems.js';
const problems = await loadProblems();
document.getElementById('next-problem').onclick = () => {
  nextProblem(ydoc, problems, { difficulty: 'Medium' });
};
```

### 3. Whiteboard Tab
Add a tab next to Code | Preview | Console.  
```js
import { initWhiteboard } from './modules/whiteboard.js';
const canvas = document.getElementById('whiteboard-canvas');
const wb = initWhiteboard(canvas, ydoc);
```

### 4. UI Helpers
```js
import { showToast, setRunButtonLoading, makeErrorsClickable, broadcastConsoleOutput, listenForConsoleBroadcast } from './modules/ui-helpers.js';

showToast('Formatted with Prettier', 'success');
makeErrorsClickable(consoleEl, editor);
broadcastConsoleOutput(livekitRoom, outputText);
listenForConsoleBroadcast(livekitRoom, (text, type) => appendToConsole(text, type));
```

## Notes
- **Compiled languages** (Java, C++, Go, Rust): Public Piston is now whitelist-only. Use the structure in `code-runner.js` and point to your own free proxy or stick to Python/SQL/Web for zero-key operation.
- All Yjs maps/arrays (`problem`, `whiteboard`, `monaco`) can be renamed to match your existing document.
- Console output sync uses LiveKit data channels (reliable).
- Whiteboard is lightweight pure-Canvas; no Excalidraw dependency.

Open the modules and adapt the few selector/Yjs key names to your codebase. Everything is modular and non-destructive.
