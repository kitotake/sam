import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const frontend = join(root, 'frontend');
const vite = join(frontend, 'node_modules', 'vite', 'bin', 'vite.js');
const mode = process.argv[2];

function python() {
  if (process.env.SAM_PYTHON) return { executable: process.env.SAM_PYTHON, prefix: [] };
  const local = process.platform === 'win32'
    ? join(root, '.venv', 'Scripts', 'python.exe')
    : join(root, '.venv', 'bin', 'python');
  if (existsSync(local)) return { executable: local, prefix: [] };
  if (process.platform === 'win32') return { executable: 'py', prefix: ['-3.12'] };
  return { executable: 'python3', prefix: [] };
}

function stopChildren(children, code = 0) {
  for (const child of children) {
    if (child.exitCode === null && !child.killed) child.kill();
  }
  process.exitCode = code;
}

function start(mode) {
  if (!['dev', 'start'].includes(mode)) {
    console.error('Utilisation : npm run dev | npm start');
    process.exitCode = 2;
    return;
  }

  if (mode === 'dev' && !existsSync(vite)) {
    console.error('Vite est absent. Installe les dépendances avec : npm --prefix frontend ci');
    process.exitCode = 1;
    return;
  }
  if (mode === 'start' && !existsSync(join(frontend, 'dist', 'index.html'))) {
    console.error('Interface de production absente. Lance d’abord : npm run build');
    process.exitCode = 1;
    return;
  }

  const children = [];
  let stopping = false;
  const shutdown = (code = 0) => {
    if (stopping) return;
    stopping = true;
    stopChildren(children, code);
  };
  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));

  const py = python();
  const backendArgs = [...py.prefix, '-m', 'uvicorn', 'backend.app:app', '--host', '127.0.0.1', '--port', mode === 'dev' ? '8000' : '3000'];
  console.log(mode === 'dev'
    ? 'SAM en développement : interface http://127.0.0.1:5173 · API http://127.0.0.1:8000'
    : 'SAM : http://127.0.0.1:3000');

  const backend = spawn(py.executable, backendArgs, { cwd: root, stdio: 'inherit' });
  children.push(backend);
  backend.once('error', error => {
    console.error(`Impossible de démarrer Python (${py.executable}) : ${error.message}`);
    if (process.platform === 'win32') console.error('Crée .venv avec « py -3.12 -m venv .venv » ou définis SAM_PYTHON.');
    shutdown(1);
  });
  backend.once('exit', code => {
    if (!stopping) shutdown(code ?? 1);
  });

  if (mode === 'dev') {
    const ui = spawn(process.execPath, [vite, '--host', '127.0.0.1'], { cwd: frontend, stdio: 'inherit' });
    children.push(ui);
    ui.once('error', error => {
      console.error(`Impossible de démarrer Vite : ${error.message}`);
      shutdown(1);
    });
    ui.once('exit', code => {
      if (!stopping) shutdown(code ?? 1);
    });
  }
}

start(mode);
