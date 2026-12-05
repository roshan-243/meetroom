/**
 * MeetRoom - bounded code runner.
 * Prefers free self-hosted Judge0 if JUDGE0_URL is set.
 * Falls back to Vercel Sandbox.
 *
 * POST /api/sandbox-run { language, code, stdin } or multi-file.
 */
import { Sandbox } from '@vercel/sandbox';
import { hit, ipOf } from '../lib/ratelimit.js';
import sandboxConfig from '../lib/sandbox.js';

const PER_IP_PER_HOUR = Number(process.env.SANDBOX_PER_IP_PER_HOUR) || 10;
const GLOBAL_PER_HOUR = Number(process.env.SANDBOX_GLOBAL_PER_HOUR) || 500;
const MAX_BODY_BYTES = 320 * 1024;
const JUDGE0_URL = process.env.JUDGE0_URL; // e.g. https://your-vps:2358
const JUDGE0_TOKEN = process.env.JUDGE0_TOKEN || '';

const json = (res, status, body) => res.status(status).json(body);

async function runWithJudge0(checked) {
  const langId = sandboxConfig.JUDGE0_LANG_IDS[checked.language];
  if (!langId) throw new Error('Language not mapped for Judge0');

  // For simplicity, use the first/main file as source_code.
  // Multi-file can be extended later with additional_files zip.
  const mainFile = checked.files.find(f => f.path === checked.entrypoint) || checked.files[0];
  const payload = {
    source_code: mainFile.content,
    language_id: langId,
    stdin: checked.stdin || '',
    wait: true,
  };

  const headers = { 'Content-Type': 'application/json' };
  if (JUDGE0_TOKEN) headers['X-Auth-Token'] = JUDGE0_TOKEN;

  const resp = await fetch(`${JUDGE0_URL}/submissions?base64_encoded=false&wait=true`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Judge0 error ${resp.status}: ${text}`);
  }

  const data = await resp.json();
  const stdout = sandboxConfig.clipOutput(data.stdout || '');
  const stderr = sandboxConfig.clipOutput((data.stderr || '') + (data.compile_output || ''));
  const exitCode = data.status && data.status.id === 3 ? 0 : (data.exit_code || 1);

  return {
    stdout: stdout.value,
    stderr: stderr.value,
    exitCode,
    outputTruncated: stdout.truncated || stderr.truncated,
    language: checked.language,
    runner: 'judge0',
  };
}

async function runWithVercel(checked) {
  let sandbox;
  try {
    sandbox = await Sandbox.create({
      timeout: 30_000,
      image: checked.plan.image,
      persistent: false,
      networkPolicy: 'deny-all',
      resources: { vcpus: 1 },
    });

    const fileWrites = checked.files.map(f => ({
      path: f.path,
      content: Buffer.from(f.content),
    }));

    await sandbox.writeFiles([
      ...fileWrites,
      { path: 'stdin.txt', content: Buffer.from(checked.stdin) },
      { path: 'run.sh', content: Buffer.from(sandboxConfig.buildScript(checked.plan, checked.entrypoint)), mode: 0o700 },
      ...(checked.plan.bootstrap ? [{ path: 'sql_runner.py', content: Buffer.from(checked.plan.bootstrap) }] : []),
    ]);

    await sandbox.runCommand('sh', ['run.sh']);
    const [stdoutFile, stderrFile, exitFile] = await Promise.all([
      sandbox.readFileToBuffer({ path: 'stdout.txt' }),
      sandbox.readFileToBuffer({ path: 'stderr.txt' }),
      sandbox.readFileToBuffer({ path: 'exitcode.txt' }),
    ]);
    const stdout = sandboxConfig.clipOutput(stdoutFile || Buffer.alloc(0));
    const stderr = sandboxConfig.clipOutput(stderrFile || Buffer.alloc(0));
    const exitCode = Number.parseInt((exitFile || Buffer.from('1')).toString('utf8'), 10);
    return {
      stdout: stdout.value,
      stderr: stderr.value,
      exitCode: Number.isInteger(exitCode) ? exitCode : 1,
      outputTruncated: stdout.truncated || stderr.truncated,
      language: checked.language,
      runner: 'vercel',
    };
  } finally {
    if (sandbox) await sandbox.stop().catch(() => {});
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  const contentLength = Number(req.headers['content-length'] || 0);
  if (contentLength > MAX_BODY_BYTES) return json(res, 413, { error: 'Request is too large.' });

  const body = req.body || {};
  const checked = sandboxConfig.validateRequest(body);
  if (checked.error) return json(res, 400, { error: checked.error });

  try {
    const ipHits = await hit('rl:sandbox:ip:' + ipOf(req), PER_IP_PER_HOUR, 3600);
    if (ipHits > PER_IP_PER_HOUR) return json(res, 429, { error: 'Too many code runs. Please try again later.' });
    const globalHits = await hit('rl:sandbox:global', GLOBAL_PER_HOUR, 3600);
    if (globalHits > GLOBAL_PER_HOUR) return json(res, 503, { error: 'The code runner is busy right now. Please try again later.' });

    let result;
    if (JUDGE0_URL) {
      try {
        result = await runWithJudge0(checked);
      } catch (err) {
        console.warn('Judge0 failed, falling back to Vercel:', err.message);
        result = await runWithVercel(checked);
      }
    } else {
      result = await runWithVercel(checked);
    }

    return json(res, 200, result);
  } catch (err) {
    console.error('sandbox-run failed', err);
    return json(res, 500, { error: 'Code execution failed. Please try again.' });
  }
}
