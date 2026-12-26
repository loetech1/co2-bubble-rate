'use strict';
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root, 'test-results'), { recursive: true });
for (const suite of ['detector', 'range', 'auto', 'repeats', 'stability']) {
  execFileSync(process.execPath, [path.join(__dirname, 'test-' + suite + '.cjs')], {
    cwd: root, stdio: 'inherit', windowsHide: true
  });
}
