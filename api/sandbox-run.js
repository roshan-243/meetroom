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
// A Judge0 endpoint is opt-in. Never send source code to a public service
// implicitly; deployments that want Judge0 should configure an approved,
// preferably private endpoint through JUDGE0_URL.
const JUDGE0_URL = String(process.env.JUDGE0_URL || '').replace(/\/$/, '');
const JUDGE0_TOKEN = process.env.JUDGE0_TOKEN || '';
const IS_PUBLIC_JUDGE0 = JUDGE0_URL === 'https://ce.judge0.com';

const json = (res, status, body) => res.status(status).json(body);
const makeRequestId = () => (typeof globalThis.crypto?.randomUUID === 'function'
  ? globalThis.crypto.randomUUID()
  : `run-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function zipProjectFiles(files) {
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const local = [];
  const central = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.path, 'utf8');
    const data = Buffer.from(file.content, 'utf8');
    const crc = crc32(data);
    const header = Buffer.alloc(30 + name.length);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4); header.writeUInt16LE(0x800, 6); header.writeUInt16LE(0, 8);
    header.writeUInt16LE(dosTime, 10); header.writeUInt16LE(dosDate, 12);
    header.writeUInt32LE(crc, 14); header.writeUInt32LE(data.length, 18); header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(name.length, 26); header.writeUInt16LE(0, 28); name.copy(header, 30);
    local.push(header, data);
    const entry = Buffer.alloc(46 + name.length);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0x800, 8); entry.writeUInt16LE(0, 10); entry.writeUInt16LE(dosTime, 12); entry.writeUInt16LE(dosDate, 14);
    entry.writeUInt32LE(crc, 16); entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(name.length, 28); entry.writeUInt16LE(0, 30); entry.writeUInt16LE(0, 32); entry.writeUInt16LE(0, 34);
    entry.writeUInt16LE(0, 36); entry.writeUInt32LE((file.executable ? 0o100755 : 0o100644) << 16, 38); entry.writeUInt32LE(offset, 42); name.copy(entry, 46);
    central.push(entry);
    offset += header.length + data.length;
  }
  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(0, 4); end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(centralSize, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, ...central, end]).toString('base64');
}

const shQuote = value => `'${String(value).replace(/'/g, "'\\''")}'`;

function judge0ProjectArchive(checked) {
  const language = checked.plan.language;
  const sourceFiles = checked.files.filter(file => /\.(c|cc|cpp|cxx|go|java|rs|ts|tsx)$/.test(file.path));
  const names = sourceFiles.map(file => shQuote(file.path)).join(' ');
  const entry = shQuote(checked.entrypoint);
  const base = checked.entrypoint.split('/').pop().replace(/\.[^.]+$/, '');
  let compile = '';
  let run = '';
  if (language === 'cpp') {
    compile = `#!/bin/sh\ng++ ${names} -O2 -o meetroom-main\n`;
    run = '#!/bin/sh\nexec ./meetroom-main\n';
  } else if (language === 'c') {
    compile = `#!/bin/sh\ngcc ${names} -O2 -o meetroom-main\n`;
    run = '#!/bin/sh\nexec ./meetroom-main\n';
  } else if (language === 'rust') {
    compile = `#!/bin/sh\nrustc ${entry} -O -o meetroom-main\n`;
    run = '#!/bin/sh\nexec ./meetroom-main\n';
  } else if (language === 'go') {
    compile = `#!/bin/sh\ngo build -o meetroom-main ${names}\n`;
    run = '#!/bin/sh\nexec ./meetroom-main\n';
  } else if (language === 'java') {
    compile = `#!/bin/sh\njavac ${names}\n`;
    run = `#!/bin/sh\nexec java ${shQuote(base)}\n`;
  } else if (language === 'typescript') {
    run = `#!/bin/sh\nexec ts-node --transpile-only ${entry}\n`;
  } else if (language === 'javascript') {
    run = `#!/bin/sh\nexec node ${entry}\n`;
  } else if (language === 'python') {
    run = `#!/bin/sh\nexec python3 ${entry}\n`;
  } else if (language === 'shell' && checked.language === 'bash') {
    run = `#!/bin/sh\nexec bash ${entry}\n`;
  } else {
    run = `#!/bin/sh\nexec sh ${entry}\n`;
  }
  return zipProjectFiles([
    ...checked.files,
    ...(compile ? [{ path: 'compile', content: compile, executable: true }] : []),
    { path: 'run', content: run, executable: true },
  ]);
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function requestJudge0(checked, payload) {
  const headers = { 'Content-Type': 'application/json' };
  if (JUDGE0_TOKEN) headers['X-Auth-Token'] = JUDGE0_TOKEN;
  let response;
  let lastError;
  let responseBody = '';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      response = await fetch(`${JUDGE0_URL}/submissions?base64_encoded=false&wait=true`, { method: 'POST', headers, body: JSON.stringify(payload) });
      if (response.ok || (response.status < 500 && response.status !== 429)) break;
      responseBody = await response.text();
      lastError = new Error(`Judge0 error ${response.status}: ${responseBody}`);
    } catch (error) { lastError = error; }
    if (attempt === 0) await sleep(250);
  }
  if (!response) throw lastError || new Error('Judge0 request failed');
  if (!response.ok) {
    const error = new Error(`Judge0 error ${response.status}: ${responseBody}`);
    error.status = response.status;
    throw error;
  }
  const data = await response.json();
  const stdout = sandboxConfig.clipOutput(data.stdout || '');
  const stderr = sandboxConfig.clipOutput((data.stderr || '') + (data.compile_output || ''));
  const exitCode = data.status?.id === 3 ? 0 : (data.exit_code || 1);
  return { stdout: stdout.value, stderr: stderr.value, exitCode, outputTruncated: stdout.truncated || stderr.truncated, language: checked.language, runner: 'judge0' };
}

function compatibilitySource(checked) {
  const main = checked.files.find(file => file.path === checked.entrypoint) || checked.files[0];
  const extras = checked.files.filter(file => file.path !== main.path);
  const language = checked.plan.language;
  if (language === 'python') {
    const modules = extras.filter(file => file.path.endsWith('.py'));
    let source = main.content;
    for (const module of modules) {
      const moduleName = module.path.replace(/^.*\//, '').replace(/\.py$/, '');
      const importPattern = new RegExp(`^\\s*(?:from\\s+${moduleName}\\s+import\\s+[^\\n]+|import\\s+${moduleName}(?:\\s+as\\s+\\w+)?)\\s*$`, 'gm');
      source = source.replace(importPattern, '');
    }
    return modules.map(file => file.content).join('\n') + '\n' + source;
  }
  if (language === 'cpp' || language === 'c') return [main, ...extras.filter(file => /\.(c|cc|cpp|cxx)$/.test(file.path))].map(file => file.content).join('\n');
  return null;
}

async function runWithJudge0(checked) {
  const langId = sandboxConfig.JUDGE0_LANG_IDS[checked.language];
  if (!langId) throw new Error('Language not mapped for Judge0');
  const mainFile = checked.files.find(file => file.path === checked.entrypoint) || checked.files[0];
  const isMultiFile = checked.files.length > 1;
  const compatibility = isMultiFile ? compatibilitySource(checked) : null;
  if (IS_PUBLIC_JUDGE0 && compatibility) {
    return requestJudge0(checked, { source_code: compatibility, language_id: langId, stdin: checked.stdin || '', wait: true });
  }
  const nativePayload = isMultiFile
    ? { language_id: 89, stdin: checked.stdin || '', additional_files: judge0ProjectArchive(checked), wait: true }
    : { source_code: mainFile.content, language_id: langId, stdin: checked.stdin || '', wait: true };
  const extraFiles = checked.files.filter(file => file.path !== mainFile.path);
  if (!isMultiFile && extraFiles.length) nativePayload.additional_files = zipProjectFiles(extraFiles);
  try {
    return await requestJudge0(checked, nativePayload);
  } catch (error) {
    if (!compatibility || ![400, 403, 404, 405, 422].includes(error.status)) throw error;
    return requestJudge0(checked, { source_code: compatibility, language_id: langId, stdin: checked.stdin || '', wait: true });
  }
}

async function runWithVercel(checked) {
  let sandbox;
  const createStartedAt = performance.now();
  try {
    // Load the SDK only when the Vercel runner is actually selected. This keeps
    // validation, rate limiting, and structured error handling available even
    // if a deployment has an incompatible Sandbox SDK/runtime combination.
    const { Sandbox } = await import('@vercel/sandbox');
    sandbox = await Sandbox.create({ timeout: 30_000, image: checked.plan.image, persistent: false, networkPolicy: checked.networkAccess ? 'allow-all' : 'deny-all', resources: { vcpus: 1 } });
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
    if (error && error.code === 'RATE_LIMIT_UNAVAILABLE') return fail(503, 'The code runner is temporarily unavailable.');
    console.error('sandbox-run failed', { requestId, error: error?.message || String(error) });
    return fail(503, 'Sandbox execution is unavailable. Check Vercel Sandbox authentication and image configuration.');
  }
}
