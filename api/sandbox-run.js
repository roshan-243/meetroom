/**
 * MeetRoom - Vercel Sandbox code runner (serverless endpoint)
 *
 * Place this file at: api/sandbox-run.js
 *
 * Requires:
 *   npm install @vercel/sandbox
 *
 * Environment:
 *   VERCEL_OIDC_TOKEN (automatic on Vercel) or VERCEL_TOKEN
 *
 * Client calls:
 *   POST /api/sandbox-run
 *   { language, code, stdin }
 */

import { Sandbox } from '@vercel/sandbox';

const LANGUAGE_MAP = {
  python: { cmd: 'python3', ext: 'py', image: 'vercel/sandbox/python:3.14' },
  javascript: { cmd: 'node', ext: 'js', image: 'vercel/sandbox/node:24' },
  typescript: { cmd: 'npx', args: ['ts-node'], ext: 'ts', image: 'vercel/sandbox/node:24' },
  go: { cmd: 'go', args: ['run'], ext: 'go', image: 'vercel/sandbox/node:24' },
  rust: { cmd: 'rustc', ext: 'rs', image: 'vercel/sandbox/node:24' },
  java: { cmd: 'java', ext: 'java', image: 'vercel/sandbox/node:24' },
  cpp: { cmd: 'g++', ext: 'cpp', image: 'vercel/sandbox/node:24' }
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { language = 'python', code, stdin = '' } = req.body || {};
  if (!code) return res.status(400).json({ error: 'code is required' });

  const lang = LANGUAGE_MAP[language] || LANGUAGE_MAP.python;

  let sandbox;
  try {
    sandbox = await Sandbox.create({
      timeout: 60_000,
      image: lang.image,
      persistent: false
    });

    const filename = `main.${lang.ext}`;
    await sandbox.writeFiles([
      { path: filename, content: Buffer.from(code) }
    ]);

    let result;
    if (language === 'python' || language === 'javascript') {
      result = await sandbox.runCommand(lang.cmd, [filename], {
        env: { PYTHONUNBUFFERED: '1' }
      });
    } else {
      result = await sandbox.runCommand(lang.cmd, [filename]);
    }

    const stdout = await result.stdout();
    const stderr = await result.stderr();

    return res.status(200).json({
      stdout,
      stderr,
      exitCode: result.exitCode,
      language
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: String(err) });
  } finally {
    if (sandbox) await sandbox.stop().catch(() => {});
  }
}
