'use strict';

const path = require('path');
const { spawn } = require('child_process');

const RESTART_EXIT_CODE = 42;
const ENTRY_SCRIPT = path.resolve(__dirname, '..', 'server.js');

let child = null;
let stopping = false;

function startChild() {
  child = spawn(process.execPath, [ENTRY_SCRIPT], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, MSA_SUPERVISED: '1' },
    stdio: 'inherit'
  });

  child.on('exit', (code, signal) => {
    child = null;
    if (stopping) {
      process.exit(0);
      return;
    }
    if (code === RESTART_EXIT_CODE) {
      console.log('\n[Supervisor] Memuat ulang OBS Live Admin Server...');
      setTimeout(startChild, 600);
      return;
    }
    process.exit(code ?? (signal ? 1 : 0));
  });
}

function handleStop(sig) {
  stopping = true;
  if (child) {
    try {
      child.kill(sig);
    } catch {
      // ignore
    }
  } else {
    process.exit(0);
  }
}

process.on('SIGINT', () => handleStop('SIGINT'));
process.on('SIGTERM', () => handleStop('SIGTERM'));

startChild();
