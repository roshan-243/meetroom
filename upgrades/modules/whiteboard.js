/**
 * MeetRoom - Collaborative Whiteboard (lightweight Canvas + Yjs)
 * Drop-in tab that syncs freehand strokes via Y.Array.
 *
 * No external drawing library required — pure Canvas + Yjs.
 * Perfect for system diagrams during calls.
 *
 * Usage:
 *   import { initWhiteboard } from './modules/whiteboard.js';
 *   const wb = initWhiteboard(canvasEl, ydoc);
 *   // Later: wb.destroy();
 */

export function initWhiteboard(canvas, ydoc) {
  const ctx = canvas.getContext('2d');
  const strokes = ydoc.getArray('whiteboard'); // Y.Array of stroke objects

  let drawing = false;
  let currentStroke = null;
  let localPoints = [];

  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = rect.width;
    canvas.height = rect.height;
    redraw();
  }

  function redraw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    strokes.forEach(stroke => {
      if (!stroke.points || stroke.points.length < 2) return;
      ctx.beginPath();
      ctx.strokeStyle = stroke.color || '#ffffff';
      ctx.lineWidth = stroke.width || 3;
      ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
      }
      ctx.stroke();
    });
  }

  function getPos(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY
    };
  }

  function start(e) {
    e.preventDefault();
    drawing = true;
    const pos = getPos(e);
    localPoints = [pos];
    currentStroke = { points: [...localPoints], color: '#e0e0e0', width: 3, id: Date.now() + Math.random() };
  }

  function move(e) {
    if (!drawing) return;
    e.preventDefault();
    const pos = getPos(e);
    localPoints.push(pos);
    // Live preview
    ctx.strokeStyle = '#e0e0e0';
    ctx.lineWidth = 3;
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  }

  function end() {
    if (!drawing) return;
    drawing = false;
    if (localPoints.length > 1) {
      currentStroke.points = [...localPoints];
      strokes.push([currentStroke]); // Y.Array push
    }
    localPoints = [];
    currentStroke = null;
    ctx.beginPath();
  }

  // Events
  canvas.addEventListener('mousedown', start);
  canvas.addEventListener('mousemove', move);
  canvas.addEventListener('mouseup', end);
  canvas.addEventListener('mouseleave', end);
  canvas.addEventListener('touchstart', start, { passive: false });
  canvas.addEventListener('touchmove', move, { passive: false });
  canvas.addEventListener('touchend', end);

  // Yjs observe
  const observer = () => redraw();
  strokes.observe(observer);

  // Initial
  resize();
  window.addEventListener('resize', resize);

  return {
    clear() {
      ydoc.transact(() => {
        while (strokes.length > 0) strokes.delete(0);
      });
    },
    destroy() {
      strokes.unobserve(observer);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('mousedown', start);
      canvas.removeEventListener('mousemove', move);
      canvas.removeEventListener('mouseup', end);
      canvas.removeEventListener('mouseleave', end);
      canvas.removeEventListener('touchstart', start);
      canvas.removeEventListener('touchmove', move);
      canvas.removeEventListener('touchend', end);
    }
  };
}
