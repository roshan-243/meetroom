/**
 * MeetRoom - Vercel Sandbox runner (all languages)
 * POST /api/sandbox-run  { language, code, stdin }
 */
import { Sandbox } from '@vercel/sandbox';

const MAP = {
  python: { image: 'vercel/sandbox/python:3.14', cmd: 'python3', ext: 'py' },
  py: { image: 'vercel/sandbox/python:3.14', cmd: 'python3', ext: 'py' },
  javascript: { image: 'vercel/sandbox/node:24', cmd: 'node', ext: 'js' },
  js: { image: 'vercel/sandbox/node:24', cmd: 'node', ext: 'js' },
  typescript: { image: 'vercel/sandbox/node:24', cmd: 'npx', args: ['ts-node'], ext: 'ts' },
  ts: { image: 'vercel/sandbox/node:24', cmd: 'npx', args: ['ts-node'], ext: 'ts' },
  go: { image: 'vercel/sandbox/node:24', cmd: 'go', args: ['run'], ext: 'go' },
  rust: { image: 'vercel/sandbox/node:24', cmd: 'rustc', ext: 'rs' },
  rs: { image: 'vercel/sandbox/node:24', cmd: 'rustc', ext: 'rs' },
  java: { image: 'vercel/sandbox/node:24', cmd: 'java', ext: 'java' },
  cpp: { image: 'vercel/sandbox/node:24', cmd: 'g++', ext: 'cpp' },
  c: { image: 'vercel/sandbox/node:24', cmd: 'gcc', ext: 'c' }
};

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const { language = 'python', code } = req.body || {};
  if (!code) return res.status(400).json({ error: 'code required' });

  const cfg = MAP[language] || MAP.python;
  let sandbox;
  try {
    sandbox = await Sandbox.create({
      timeout: 90_000,
      image: cfg.image,
      persistent: false
    });

    const filename = `main.${cfg.ext}`;
    await sandbox.writeFiles([{ path: filename, content: Buffer.from(code) }]);

    const args = cfg.args ? [...cfg.args, filename] : [filename];
    const result = await sandbox.runCommand(cfg.cmd, args);

    const stdout = await result.stdout();
    const stderr = await result.stderr();
    return res.status(200).json({ stdout, stderr, exitCode: result.exitCode, language });
  } catch (err) {
    return res.status(500).json({ error: String(err), language });
  } finally {
    if (sandbox) await sandbox.stop().catch(() => {});
  }
}
