const MAX_CODE_BYTES = 64 * 1024;
const MAX_STDIN_BYTES = 16 * 1024;
const MAX_OUTPUT_BYTES = 64 * 1024;
const MAX_RUNTIME_MS = 10_000;
const MAX_FILES = 20;
const MAX_TOTAL_BYTES = 256 * 1024;
const COMPILER_IMAGE = process.env.SANDBOX_COMPILER_IMAGE || 'vercel/sandbox/node:24';
const SQL_RUNNER = `import sqlite3\n\nwith open('main.sql', encoding='utf-8') as f:\n    statements = [s.strip() for s in f.read().split(';') if s.strip()]\ncon = sqlite3.connect(':memory:')\ntry:\n    cur = con.cursor()\n    for statement in statements[:-1]:\n        cur.execute(statement)\n    if statements:\n        cur.execute(statements[-1])\n        for row in cur.fetchall():\n            print('\\t'.join('' if value is None else str(value) for value in row))\nfinally:\n    con.close()\n`;

// Judge0 language IDs (common CE values; adjust if your instance differs)
const JUDGE0_LANG_IDS = {
  python: 71,
  py: 71,
  javascript: 63,
  js: 63,
  typescript: 74,
  ts: 74,
  go: 60,
  rust: 73,
  rs: 73,
  java: 62,
  cpp: 54,
  c: 50,
  sql: 82,
};

const PLANS = {
  python: { language: 'python', image: 'vercel/sandbox/python:3.14', source: 'main.py', run: ['python3', 'main.py'] },
  py: { language: 'python', image: 'vercel/sandbox/python:3.14', source: 'main.py', run: ['python3', 'main.py'] },
  javascript: { language: 'javascript', image: 'vercel/sandbox/node:24', source: 'main.js', run: ['node', 'main.js'] },
  js: { language: 'javascript', image: 'vercel/sandbox/node:24', source: 'main.js', run: ['node', 'main.js'] },
  typescript: { language: 'typescript', image: COMPILER_IMAGE, source: 'main.ts', run: ['npx', '--yes', 'ts-node', '--transpile-only', 'main.ts'], compiler: 'ts-node' },
  ts: { language: 'typescript', image: COMPILER_IMAGE, source: 'main.ts', run: ['npx', '--yes', 'ts-node', '--transpile-only', 'main.ts'], compiler: 'ts-node' },
  go: { language: 'go', image: COMPILER_IMAGE, source: 'main.go', run: ['go', 'run', '.'], compiler: 'go' },
  rust: { language: 'rust', image: COMPILER_IMAGE, source: 'main.rs', compile: ['rustc', 'main.rs', '-o', '/tmp/meetroom-main'], run: ['/tmp/meetroom-main'], compiler: 'rustc' },
  rs: { language: 'rust', image: COMPILER_IMAGE, source: 'main.rs', compile: ['rustc', 'main.rs', '-o', '/tmp/meetroom-main'], run: ['/tmp/meetroom-main'], compiler: 'rustc' },
  java: { language: 'java', image: COMPILER_IMAGE, source: 'Main.java', compile: ['javac', 'Main.java'], run: ['java', 'Main'], compiler: 'javac' },
  cpp: { language: 'cpp', image: COMPILER_IMAGE, source: 'main.cpp', compile: ['g++', 'main.cpp', '-O2', '-o', '/tmp/meetroom-main'], run: ['/tmp/meetroom-main'], compiler: 'g++' },
  c: { language: 'c', image: COMPILER_IMAGE, source: 'main.c', compile: ['gcc', 'main.c', '-O2', '-o', '/tmp/meetroom-main'], run: ['/tmp/meetroom-main'], compiler: 'gcc' },
  sql: { language: 'sql', image: 'vercel/sandbox/python:3.14', source: 'main.sql', run: ['python3', 'sql_runner.py'], bootstrap: SQL_RUNNER, compiler: 'sqlite3' },
};

const CAPABILITIES = Object.fromEntries(Object.entries(PLANS).map(([key, plan]) => [key, {
  language: plan.language, mode: plan.bootstrap ? 'sandbox' : (plan.compile || plan.compiler ? 'compiler' : 'runtime'),
  compiler: plan.compiler || null, configuredImage: !!process.env.SANDBOX_COMPILER_IMAGE || !plan.compiler,
  judge0: JUDGE0_LANG_IDS[key] || null,
}]));

function byteLength(value) {
  return Buffer.byteLength(String(value || ''), 'utf8');
}

function validateRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'JSON object required.' };
  const language = String(body.language || 'python').trim().toLowerCase();
  const plan = PLANS[language];
  if (!plan) return { error: 'Unsupported language.' };

  let files = [];
  if (Array.isArray(body.files) && body.files.length) {
    if (body.files.length > MAX_FILES) return { error: `Too many files (max ${MAX_FILES}).` };
    let total = 0;
    for (const f of body.files) {
      if (!f || typeof f.path !== 'string' || typeof f.content !== 'string') return { error: 'Each file needs path and content.' };
      if (f.path.includes('..') || f.path.startsWith('/')) return { error: 'Invalid path.' };
      const size = byteLength(f.content);
      if (size > MAX_CODE_BYTES) return { error: `File ${f.path} exceeds size limit.` };
      total += size;
      files.push({ path: f.path, content: f.content });
    }
    if (total > MAX_TOTAL_BYTES) return { error: 'Project too large.' };
  } else if (typeof body.code === 'string' && body.code) {
    if (byteLength(body.code) > MAX_CODE_BYTES) return { error: `Code is limited to ${MAX_CODE_BYTES} bytes.` };
    files = [{ path: plan.source, content: body.code }];
  } else {
    return { error: 'code or files required.' };
  }

  const stdin = body.stdin == null ? '' : body.stdin;
  if (typeof stdin !== 'string') return { error: 'stdin must be a string.' };
  if (byteLength(stdin) > MAX_STDIN_BYTES) return { error: `stdin is limited to ${MAX_STDIN_BYTES} bytes.` };

  const entrypoint = body.entrypoint || plan.source;
  return { language, plan, files, stdin, entrypoint };
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}

function commandLine(command) {
  return command.map(shellQuote).join(' ');
}

function buildScript(plan, entrypoint) {
  const runCmd = plan.run.map(c => c === plan.source ? entrypoint : c);
  const compile = plan.compile ? `${commandLine(plan.compile)}\ncompile_code=$?\nif [ \"$compile_code\" -ne 0 ]; then printf '%s' \"$compile_code\" > exitcode.txt; exit 0; fi\n` : '';
  return `#!/bin/sh\nset +e\nulimit -f 256 2>/dev/null || true\n${compile}timeout ${MAX_RUNTIME_MS / 1000}s ${commandLine(runCmd)} < stdin.txt > stdout.txt 2> stderr.txt\nrun_code=$?\nprintf '%s' \"$run_code\" > exitcode.txt\n`;
}

function clipOutput(value) {
  const buffer = Buffer.isBuffer(value) ? value : Buffer.from(String(value || ''), 'utf8');
  if (buffer.length <= MAX_OUTPUT_BYTES) return { value: buffer.toString('utf8'), truncated: false };
  return { value: buffer.subarray(0, MAX_OUTPUT_BYTES).toString('utf8'), truncated: true };
}

function getCapabilities() { return CAPABILITIES; }

module.exports = {
  MAX_CODE_BYTES,
  MAX_STDIN_BYTES,
  MAX_OUTPUT_BYTES,
  MAX_RUNTIME_MS,
  PLANS,
  JUDGE0_LANG_IDS,
  buildScript,
  clipOutput,
  getCapabilities,
  validateRequest,
};
