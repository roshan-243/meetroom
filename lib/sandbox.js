const MAX_CODE_BYTES = 64 * 1024;
const MAX_STDIN_BYTES = 16 * 1024;
const MAX_OUTPUT_BYTES = 64 * 1024;
const MAX_RUNTIME_MS = 10_000;

const PLANS = {
  python: { language: 'python', image: 'vercel/sandbox/python:3.14', source: 'main.py', run: ['python3', 'main.py'] },
  py: { language: 'python', image: 'vercel/sandbox/python:3.14', source: 'main.py', run: ['python3', 'main.py'] },
  javascript: { language: 'javascript', image: 'vercel/sandbox/node:24', source: 'main.js', run: ['node', 'main.js'] },
  js: { language: 'javascript', image: 'vercel/sandbox/node:24', source: 'main.js', run: ['node', 'main.js'] },
  typescript: { language: 'typescript', image: 'vercel/sandbox/node:24', source: 'main.ts', run: ['npx', '--yes', 'ts-node', '--transpile-only', 'main.ts'] },
  ts: { language: 'typescript', image: 'vercel/sandbox/node:24', source: 'main.ts', run: ['npx', '--yes', 'ts-node', '--transpile-only', 'main.ts'] },
  go: { language: 'go', image: 'vercel/sandbox/node:24', source: 'main.go', run: ['go', 'run', 'main.go'] },
  rust: { language: 'rust', image: 'vercel/sandbox/node:24', source: 'main.rs', compile: ['rustc', 'main.rs', '-o', '/tmp/meetroom-main'], run: ['/tmp/meetroom-main'] },
  rs: { language: 'rust', image: 'vercel/sandbox/node:24', source: 'main.rs', compile: ['rustc', 'main.rs', '-o', '/tmp/meetroom-main'], run: ['/tmp/meetroom-main'] },
  java: { language: 'java', image: 'vercel/sandbox/node:24', source: 'Main.java', compile: ['javac', 'Main.java'], run: ['java', 'Main'] },
  cpp: { language: 'cpp', image: 'vercel/sandbox/node:24', source: 'main.cpp', compile: ['g++', 'main.cpp', '-O2', '-o', '/tmp/meetroom-main'], run: ['/tmp/meetroom-main'] },
  c: { language: 'c', image: 'vercel/sandbox/node:24', source: 'main.c', compile: ['gcc', 'main.c', '-O2', '-o', '/tmp/meetroom-main'], run: ['/tmp/meetroom-main'] },
};

function byteLength(value) {
  return Buffer.byteLength(String(value || ''), 'utf8');
}

function validateRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'JSON object required.' };
  const language = String(body.language || 'python').trim().toLowerCase();
  const plan = PLANS[language];
  if (!plan) return { error: 'Unsupported language.' };
  if (typeof body.code !== 'string' || !body.code) return { error: 'code required.' };
  if (byteLength(body.code) > MAX_CODE_BYTES) return { error: `Code is limited to ${MAX_CODE_BYTES} bytes.` };
  const stdin = body.stdin == null ? '' : body.stdin;
  if (typeof stdin !== 'string') return { error: 'stdin must be a string.' };
  if (byteLength(stdin) > MAX_STDIN_BYTES) return { error: `stdin is limited to ${MAX_STDIN_BYTES} bytes.` };
  return { language, plan, code: body.code, stdin };
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}

function commandLine(command) {
  return command.map(shellQuote).join(' ');
}

function buildScript(plan) {
  const compile = plan.compile ? `${commandLine(plan.compile)}\ncompile_code=$?\nif [ "$compile_code" -ne 0 ]; then printf '%s' "$compile_code" > exitcode.txt; exit 0; fi\n` : '';
  return `#!/bin/sh\nset +e\nulimit -f 256 2>/dev/null || true\n${compile}timeout ${MAX_RUNTIME_MS / 1000}s ${commandLine(plan.run)} < stdin.txt > stdout.txt 2> stderr.txt\nrun_code=$?\nprintf '%s' "$run_code" > exitcode.txt\n`;
}

function clipOutput(value) {
  const buffer = Buffer.isBuffer(value) ? value : Buffer.from(String(value || ''), 'utf8');
  if (buffer.length <= MAX_OUTPUT_BYTES) return { value: buffer.toString('utf8'), truncated: false };
  return { value: buffer.subarray(0, MAX_OUTPUT_BYTES).toString('utf8'), truncated: true };
}

module.exports = {
  MAX_CODE_BYTES,
  MAX_STDIN_BYTES,
  MAX_OUTPUT_BYTES,
  MAX_RUNTIME_MS,
  PLANS,
  buildScript,
  clipOutput,
  validateRequest,
};
