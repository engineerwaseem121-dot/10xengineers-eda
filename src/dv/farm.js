'use strict';
/* Regression farm: local processes first, then LSF (bsub) and Slurm (sbatch / srun). */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

function onPath(name) {
  const exe = process.platform === 'win32' ? name + '.exe' : name;
  for (const d of (process.env.PATH || '').split(path.delimiter)) {
    if (!d) continue;
    try { if (fs.statSync(path.join(d, exe)).isFile()) return path.join(d, exe); } catch (e) { /* next */ }
  }
  return null;
}

function detect() {
  return { local: true, lsf: !!onPath('bsub'), slurm: !!(onPath('sbatch') || onPath('srun')) };
}

function farmOf(o) {
  const s = String((o && o.farm) || process.env.DVFLOW_FARM || 'local').toLowerCase();
  if (s === 'lsf' || s === 'bsub') return 'lsf';
  if (s === 'slurm' || s === 'sbatch' || s === 'srun') return 'slurm';
  return 'local';
}

/** Wrap a local command so the farm waits for it and writes the same log. */
function wrap(farm, cmd, args, logFile, opts) {
  opts = opts || {};
  const line = [cmd, ...args].map(a => /\s/.test(a) ? `"${a}"` : a).join(' ');
  if (farm === 'lsf') {
    const bsub = onPath('bsub');
    if (!bsub) throw Object.assign(new Error('LSF bsub was not found on PATH. Use --farm local, or load the LSF environment.'), { exitCode: 2 });
    return { cmd: bsub, args: ['-K', '-o', logFile, ...(opts.queue ? ['-q', opts.queue] : []), line], farm: 'lsf' };
  }
  if (farm === 'slurm') {
    const srun = onPath('srun');
    const sbatch = onPath('sbatch');
    if (srun) return { cmd: srun, args: ['--wait', '-o', logFile, ...(opts.queue ? ['-p', opts.queue] : []), cmd, ...args], farm: 'slurm' };
    if (!sbatch) throw Object.assign(new Error('Slurm srun/sbatch was not found on PATH. Use --farm local, or load the Slurm environment.'), { exitCode: 2 });
    const script = logFile + '.sbatch';
    fs.writeFileSync(script, `#!/bin/sh\n#SBATCH -o ${logFile}\n${line}\n`);
    return { cmd: sbatch, args: ['--wait', script], farm: 'slurm' };
  }
  return { cmd, args, farm: 'local' };
}

function available(farm) {
  const d = detect();
  if (farm === 'lsf') return d.lsf;
  if (farm === 'slurm') return d.slurm;
  return true;
}

module.exports = { detect, farmOf, wrap, available, onPath };
