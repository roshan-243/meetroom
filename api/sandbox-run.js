/**
 * MeetRoom - bounded code runner.
 * Prefers free self-hosted Judge0 if JUDGE0_URL is set.
 * Falls back to Vercel Sandbox.
 */
import { hit, ipOf } from '../lib/ratelimit.js';
import sandboxConfig from '../lib/sandbox.js';

// Sandbox creation can take several seconds on a cold start. Keep the wrapper
// alive long enough to return the runner's structured result instead of letting
// the platform terminate the invocation first. The sandbox itself remains
// bounded by its 30-second timeout and the script's 10-second process limit.
export const runtime = 'nodejs';
export const maxDuration = 60;

const PER_IP_PER_HOUR = Number(process.env.SANDBOX_PER_IP_PER_HOUR) || 10;
const GLOBAL_PER_HOUR = Number(process.env.SANDBOX_GLOBAL_PER_HOUR) || 500;
const MAX_BODY_BYTES = 320 * 1024;
// Judge0 CE is the default fallback for mapped languages. Deployments can
// override it with a private/self-hosted endpoint through JUDGE0_URL.
const JUDGE0_URL = process.env.JUDGE0_URL || 'https://ce.judge0.com';
const JUDGE0_TOKEN = process.env.JUDGE0_TOKEN || '';

const json = (res, status, body) => res.status(status).json(body);
const makeRequestId = () => (typeof globalThis.crypto?.randomUUID === 'function'
  ? globalThis.crypto.randomUUID()
  : `run-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

async function runWithJudge0(checked) {
  const langId = sandboxConfig.JUDGE0_LANG_IDS[checked.language];
  if (!langId) throw new Error('Language not mapped for Judge0');
  const mainFile = checked.files.find(file => file.path === checked.entrypoint) || checked.files[0];
  const headers = { 'Content-Type': 'application/json' };
  if (JUDGE0_TOKEN) headers['X-Auth-Token'] = JUDGE0_TOKEN;
  const response = await fetch(`${JUDGE0_URL}/submissions?base64_encoded=false&wait=true`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ source_code: mainFile.content, language_id: langId, stdin: checked.stdin || '', wait: true }),
  });
  if (!response.ok) throw new Error(`Judge0 error ${response.status}: ${await response.text()}`);
  const data = await response.json();
  const stdout = sandboxConfig.clipOutput(data.stdout || '');
  const stderr = sandboxConfig.clipOutput((data.stderr || '') + (data.compile_output || ''));
  const exitCode = data.status?.id === 3 ? 0 : (data.exit_code || 1);
  return { stdout: stdout.value, stderr: stderr.value, exitCode, outputTruncated: stdout.truncated || stderr.truncated, language: checked.language, runner: 'judge0' };
}

async function runWithVercel(checked) {
  let sandbox;
  const createStartedAt = performance.now();
  try {
    // Load the SDK only when the Vercel runner is actually selected. This keeps
    // validation, rate limiting, and structured error handling available even
    // if a deployment has an incompatible Sandbox SDK/runtime combination.
    const { Sandbox } = await import('@vercel/sandbox');
    sandbox = await Sandbox.create({ timeout: 30_000, image: checked.plan.image, persistent: false, networkPolicy: 'deny-all', resources: { vcpus: 1 } });
    const sandboxCreateMs = Math.round(performance.now() - createStartedAt);
    await sandbox.writeFiles([
      ...checked.files.map(file => ({ path: file.path, content: Buffer.from(file.content) })),
      { path: 'stdin.txt', content: Buffer.from(checked.stdin) },
      { path: 'run.sh', content: Buffer.from(sandboxConfig.buildScript(checked.plan, checked.files, checked.entrypoint)), mode: 0o700 },
      ...(checked.plan.bootstrap ? [{ path: 'sql_runner.py', content: Buffer.from(checked.plan.bootstrap) }] : []),
    ]);
    const executionStartedAt = performance.now();
    await sandbox.runCommand('sh', ['run.sh']);
    const executionMs = Math.round(performance.now() - executionStartedAt);
    const [stdoutFile, stderrFile, exitFile] = await Promise.all([
      sandbox.readFileToBuffer({ path: 'stdout.txt' }),
      sandbox.readFileToBuffer({ path: 'stderr.txt' }),
      sandbox.readFileToBuffer({ path: 'exitcode.txt' }),
    ]);
    const stdout = sandboxConfig.clipOutput(stdoutFile || Buffer.alloc(0));
    const stderr = sandboxConfig.clipOutput(stderrFile || Buffer.alloc(0));
    const parsedExitCode = Number.parseInt((exitFile || Buffer.from('1')).toString('utf8'), 10);
    return { stdout: stdout.value, stderr: stderr.value, exitCode: Number.isInteger(parsedExitCode) ? parsedExitCode : 1, outputTruncated: stdout.truncated || stderr.truncated, language: checked.language, runner: 'vercel', sandboxCreateMs, executionMs };
  } finally {
    if (sandbox) await sandbox.stop().catch(() => {});
  }
}

export default async function handler(req, res) {
  const requestId = makeRequestId();
  res.setHeader('x-request-id', requestId);
  const startedAt = performance.now();
  const fail = (status, error) => json(res, status, { error, requestId });
  if (req.method !== 'POST') return fail(405, 'Method not allowed');
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (!contentType.includes('application/json')) return fail(415, 'Content-Type must be application/json.');
  if (Number(req.headers['content-length'] || 0) > MAX_BODY_BYTES) return fail(413, 'Request is too large.');
  const checked = sandboxConfig.validateRequest(req.body || {});
  if (checked.error) return fail(400, checked.error);

  try {
    if (await hit('rl:sandbox:ip:' + ipOf(req), PER_IP_PER_HOUR, 3600) > PER_IP_PER_HOUR) return fail(429, 'Too many code runs. Please try again later.');
    if (await hit('rl:sandbox:global', GLOBAL_PER_HOUR, 3600) > GLOBAL_PER_HOUR) return fail(503, 'The code runner is busy right now. Please try again later.');

    let result;
    if (JUDGE0_URL) {
      try {
        result = await runWithJudge0(checked);
      } catch (error) {
        console.warn('Judge0 failed, falling back to Vercel:', error?.message || String(error));
        result = await runWithVercel(checked);
      }
    } else {
      result = await runWithVercel(checked);
    }
    return json(res, 200, {
      ...result,
      status: result.exitCode === 0 ? 'ok' : 'error',
      fileCount: checked.files.length,
      entrypoint: checked.entrypoint,
      requestId,
      durationMs: Math.round(performance.now() - startedAt),
    });
  } catch (error) {
    console.error('sandbox-run failed', { requestId, error: error?.message || String(error) });
    return fail(503, 'Sandbox execution is unavailable. Check Vercel Sandbox authentication and image configuration.');
  }
}
