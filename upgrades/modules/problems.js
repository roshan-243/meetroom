/**
 * MeetRoom - Problems Module (drop-in)
 * Local bank of 25+ interview problems, synced via Yjs.
 *
 * Assumes you already have a Y.Doc and a shared Y.Map or Y.Text for the editor.
 *
 * Usage:
 *   import { loadProblems, nextProblem, getProblemsByDifficulty } from './modules/problems.js';
 *   const problems = await loadProblems();
 *   // On "Next problem" click (host or anyone):
 *   nextProblem(ydoc, problems, { difficulty: 'Easy' });
 */

let cachedProblems = null;

export async function loadProblems(url = './problems/problems.json') {
  if (cachedProblems) return cachedProblems;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Failed to load problems.json');
  cachedProblems = await res.json();
  return cachedProblems;
}

export function getProblemsByDifficulty(problems, difficulty) {
  if (!difficulty || difficulty === 'All') return problems;
  return problems.filter(p => p.difficulty === difficulty);
}

/**
 * Pick next problem and sync it into the Yjs document.
 * Expects a Y.Map named 'problem' and a Y.Text (or Monaco binding) for the editor content.
 *
 * @param {Y.Doc} ydoc
 * @param {Array} problems
 * @param {Object} opts
 * @param {string} [opts.difficulty]
 * @param {number} [opts.currentIndex] - optional index to start from
 * @param {Function} [opts.onProblem] - callback when problem is set
 */
export function nextProblem(ydoc, problems, opts = {}) {
  const filtered = getProblemsByDifficulty(problems, opts.difficulty);
  if (filtered.length === 0) {
    console.warn('No problems match the filter');
    return null;
  }

  // Simple round-robin or random
  const idx = typeof opts.currentIndex === 'number'
    ? (opts.currentIndex + 1) % filtered.length
    : Math.floor(Math.random() * filtered.length);

  const problem = filtered[idx];

  // Sync via Yjs
  const problemMap = ydoc.getMap('problem');
  ydoc.transact(() => {
    problemMap.set('id', problem.id);
    problemMap.set('title', problem.title);
    problemMap.set('difficulty', problem.difficulty);
    problemMap.set('category', problem.category);
    problemMap.set('statement', problem.statement);
    problemMap.set('examples', JSON.stringify(problem.examples));
    problemMap.set('starter', problem.starter);
  });

  // Also set the editor content if a Y.Text exists
  const editorText = ydoc.getText('monaco'); // adjust name to match your existing binding
  if (editorText) {
    ydoc.transact(() => {
      editorText.delete(0, editorText.length);
      editorText.insert(0, problem.starter);
    });
  }

  opts.onProblem?.(problem, idx);
  return { problem, index: idx };
}

export function formatProblemForDisplay(problem) {
  if (!problem) return '';
  let text = `# ${problem.title} (${problem.difficulty})\n\n`;
  text += `**Category:** ${problem.category}\n\n`;
  text += `${problem.statement}\n\n`;
  text += `**Examples:**\n`;
  (problem.examples || []).forEach((ex, i) => {
    text += `${i + 1}. Input: ${ex.input}\n   Output: ${ex.output}\n`;
  });
  return text;
}
