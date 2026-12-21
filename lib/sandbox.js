const MAX_CODE_BYTES = 64 * 1024;
const MAX_STDIN_BYTES = 16 * 1024;
const MAX_OUTPUT_BYTES = 64 * 1024;
const MAX_FILES = 16;
const MAX_PROJECT_BYTES = 256 * 1024;
const MAX_RUNTIME_MS = 10_000;
const MANAGED_UNIVERSAL_IMAGE = 'vcr.vercel.com/vercel/sandbox/universal:latest';
const MANAGED_NODE_IMAGE = 'vcr.vercel.com/vercel/sandbox/node:24';
const MANAGED_PYTHON_IMAGE = 'vcr.vercel.com/vercel/sandbox/python:3.14';
const COMPILER_IMAGE = process.env.SANDBOX_COMPILER_IMAGE || MANAGED_UNIVERSAL_IMAGE;
// Vercel Sandbox accepts managed images and Vercel Container Registry images.
// A GHCR URL is not a valid Sandbox base-image reference.
const isSandboxImageReference = value => /^(?:vcr\.vercel\.com\/)/.test(String(value || ''));
const SHELL_IMAGE = isSandboxImageReference(process.env.SANDBOX_COMPILER_IMAGE)
  ? process.env.SANDBOX_COMPILER_IMAGE
  : MANAGED_UNIVERSAL_IMAGE;
const SQL_RUNNER = `import sqlite3\n\nwith open('main.sql', encoding='utf-8') as f:\n    statements = [s.strip() for s in f.read().split(';') if s.strip()]\ncon = sqlite3.connect(':memory:')\ntry:\n    cur = con.cursor()\n    for statement in statements[:-1]:\n        cur.execute(statement)\n    if statements:\n        cur.execute(statements[-1])\n        for row in cur.fetchall():\n            print('\\t'.join('' if value is None else str(value) for value in row))\nfinally:\n    con.close()\n`;

const JUDGE0_LANG_IDS = {
  python: 71, py: 71, javascript: 63, js: 63, typescript: 74, ts: 74,
  go: 60, rust: 73, rs: 73, java: 62, cpp: 54, c: 50, sql: 82,
  shell: 46, bash: 46,
};

const PLANS = {
  python: { language: 'python', image: MANAGED_PYTHON_IMAGE, source: 'main.py', run: ['python3', 'main.py'] },
  py: { language: 'python', image: MANAGED_PYTHON_IMAGE, source: 'main.py', run: ['python3', 'main.py'] },
  javascript: { language: 'javascript', image: MANAGED_NODE_IMAGE, source: 'main.js', run: ['node', 'main.js'] },
  js: { language: 'javascript', image: MANAGED_NODE_IMAGE, source: 'main.js', run: ['node', 'main.js'] },
  typescript: { language: 'typescript', image: COMPILER_IMAGE, source: 'main.ts', run: ['ts-node', '--transpile-only', 'main.ts'], compiler: 'ts-node' },
  ts: { language: 'typescript', image: COMPILER_IMAGE, source: 'main.ts', run: ['ts-node', '--transpile-only', 'main.ts'], compiler: 'ts-node' },
  go: { language: 'go', image: COMPILER_IMAGE, source: 'main.go', run: ['go', 'run', 'main.go'], compiler: 'go' },
  rust: { language: 'rust', image: COMPILER_IMAGE, source: 'main.rs', compile: ['rustc', 'main.rs', '-o', '/tmp/meetroom-main'], run: ['/tmp/meetroom-main'], compiler: 'rustc' },
  rs: { language: 'rust', image: COMPILER_IMAGE, source: 'main.rs', compile: ['rustc', 'main.rs', '-o', '/tmp/meetroom-main'], run: ['/tmp/meetroom-main'], compiler: 'rustc' },
  java: { language: 'java', image: COMPILER_IMAGE, source: 'Main.java', compile: ['javac', 'Main.java'], run: ['java', 'Main'], compiler: 'javac' },
  cpp: { language: 'cpp', image: COMPILER_IMAGE, source: 'main.cpp', compile: ['g++', 'main.cpp', '-O2', '-o', '/tmp/meetroom-main'], run: ['/tmp/meetroom-main'], compiler: 'g++' },
  c: { language: 'c', image: COMPILER_IMAGE, source: 'main.c', compile: ['gcc', 'main.c', '-O2', '-o', '/tmp/meetroom-main'], run: ['/tmp/meetroom-main'], compiler: 'gcc' },
  sql: { language: 'sql', image: MANAGED_PYTHON_IMAGE, source: 'main.sql', run: ['python3', 'sql_runner.py'], bootstrap: SQL_RUNNER, compiler: 'sqlite3' },
  shell: { language: 'shell', image: SHELL_IMAGE, source: 'command.sh', run: ['sh', 'command.sh'] },
  bash: { language: 'shell', image: SHELL_IMAGE, source: 'command.sh', run: ['sh', 'command.sh'] },
};

const CAPABILITIES = Object.fromEntries(Object.entries(PLANS).map(([key, plan]) => [key, {
  language: plan.language,
  mode: plan.bootstrap ? 'sandbox' : (plan.compile || plan.compiler ? 'compiler' : 'runtime'),
  compiler: plan.compiler || null,
  configuredImage: plan.bootstrap
    ? isSandboxImageReference(plan.image)
    : plan.compiler
      ? Boolean(process.env.SANDBOX_COMPILER_IMAGE && isSandboxImageReference(plan.image))
      : isSandboxImageReference(plan.image),
  judge0: JUDGE0_LANG_IDS[key] || null,
}]));

function byteLength(value) {
  return Buffer.byteLength(String(value || ''), 'utf8');
}

function isSafePath(path) {
  return Boolean(path) && !path.startsWith('/') && !path.includes('..') && !path.includes('\\') && /^[\w./-]+$/.test(path);
}

function normalizeFiles(body, plan) {
  if (body.files == null) return [{ path: plan.source, content: body.code }];
  if (Array.isArray(body.files)) {
    return body.files.map(file => ({ path: String(file?.path || ''), content: file?.content }));
  }
  if (typeof body.files !== 'object') return { error: 'files must be an array or object of project files.' };
  return Object.entries(body.files).map(([path, content]) => ({ path, content }));
}

function validateRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'JSON object required.' };
  const language = String(body.language || 'python').trim().toLowerCase();
  const networkAccess = body.networkAccess === true;
  const plan = PLANS[language];
  if (!plan) return { error: 'Unsupported language.' };
  if (body.files == null && (typeof body.code !== 'string' || !body.code)) return { error: 'code or files required.' };
  if (body.files == null && byteLength(body.code) > MAX_CODE_BYTES) return { error: `Code is limited to ${MAX_CODE_BYTES} bytes.` };
  const stdin = body.stdin == null ? '' : body.stdin;
  if (typeof stdin !== 'string') return { error: 'stdin must be a string.' };
  if (byteLength(stdin) > MAX_STDIN_BYTES) return { error: `stdin is limited to ${MAX_STDIN_BYTES} bytes.` };

  const files = normalizeFiles({ ...body, code: body.code || '' }, plan);
  if (files.error) return files;
  if (!files.length || files.length > MAX_FILES) return { error: `A project must contain between 1 and ${MAX_FILES} files.` };
  let total = 0;
  for (const file of files) {
    if (!isSafePath(file.path)) return { error: 'Project file paths must be relative and safe.' };
    if (typeof file.content !== 'string') return { error: 'Project file contents must be strings.' };
    if (byteLength(file.content) > MAX_CODE_BYTES) return { error: `File ${file.path} exceeds the size limit (limited to ${MAX_CODE_BYTES} bytes).` };
    total += byteLength(file.content);
  }
  if (total > MAX_PROJECT_BYTES) return { error: `Project files are limited to ${MAX_PROJECT_BYTES} bytes.` };
  const entrypoint = String(body.entrypoint || plan.source);
  if (!files.some(file => file.path === entrypoint)) return { error: 'entrypoint must reference one of the project files.' };
  return { language, plan, code: body.code || files.find(file => file.path === entrypoint)?.content || '', stdin, files, entrypoint, networkAccess: language === 'shell' && networkAccess };
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}

function commandLine(command) {
  return command.map(shellQuote).join(' ');
}

function projectCommand(plan, files, entrypoint) {
  if (!files || files.length === 0) return { compile: plan.compile, run: plan.run };
  const paths = files.map(file => file.path);
  const sourcePaths = paths.filter(path => /\.(c|cc|cpp|cxx|go|java|rs|ts|tsx)$/.test(path));
  if (entrypoint && plan.language === 'python') return { run: ['python3', entrypoint] };
  if (entrypoint && plan.language === 'javascript') return { run: ['node', entrypoint] };
  if (entrypoint && plan.language === 'typescript') return { run: ['ts-node', '--transpile-only', entrypoint] };
  if (entrypoint && plan.language === 'rust') return { compile: ['rustc', entrypoint, '-o', '/tmp/meetroom-main'], run: ['/tmp/meetroom-main'] };
  if (plan.language === 'go' && sourcePaths.length) return { run: ['go', 'run', ...sourcePaths] };
  if (plan.language === 'java' && sourcePaths.length) {
    const javaSources = sourcePaths.filter(path => path.endsWith('.java'));
    const main = String(entrypoint || plan.source).replace(/^.*\//, '').replace(/\.java$/, '');
    return { compile: ['javac', ...javaSources], run: ['java', main] };
  }
  if (plan.language === 'cpp' && sourcePaths.length) return { compile: ['g++', ...sourcePaths, '-O2', '-o', '/tmp/meetroom-main'], run: ['/tmp/meetroom-main'] };
  if (plan.language === 'c' && sourcePaths.length) return { compile: ['gcc', ...sourcePaths, '-O2', '-o', '/tmp/meetroom-main'], run: ['/tmp/meetroom-main'] };
  return { compile: plan.compile, run: plan.run };
}

function buildScript(plan, files, entrypoint) {
  const commands = projectCommand(plan, files, entrypoint);
  const compile = commands.compile ? `${commandLine(commands.compile)}\ncompile_code=$?\nif [ "$compile_code" -ne 0 ]; then printf '%s' "$compile_code" > exitcode.txt; exit 0; fi\n` : '';
  return `#!/bin/sh\nset +e\nulimit -f 256 2>/dev/null || true\n${compile}timeout ${MAX_RUNTIME_MS / 1000}s ${commandLine(commands.run)} < stdin.txt > stdout.txt 2> stderr.txt\nrun_code=$?\nprintf '%s' "$run_code" > exitcode.txt\n`;
}

function clipOutput(value) {
  const buffer = Buffer.isBuffer(value) ? value : Buffer.from(String(value || ''), 'utf8');
  if (buffer.length <= MAX_OUTPUT_BYTES) return { value: buffer.toString('utf8'), truncated: false };
  return { value: buffer.subarray(0, MAX_OUTPUT_BYTES).toString('utf8'), truncated: true };
}

function getCapabilities() { return CAPABILITIES; }

module.exports = {
  MAX_CODE_BYTES, MAX_STDIN_BYTES, MAX_OUTPUT_BYTES, MAX_FILES, MAX_PROJECT_BYTES, MAX_RUNTIME_MS,
  PLANS, JUDGE0_LANG_IDS, buildScript, clipOutput, getCapabilities, isSandboxImageReference, normalizeFiles, validateRequest,
};
