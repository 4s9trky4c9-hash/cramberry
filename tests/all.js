// Runs all thirteen test suites, a few at a time. Run it before every push. Usage: node tests/all.js
const { spawn } = require('child_process'), path = require('path');
const jobs = [['install', 'webkit'], ['install', 'chromium'], ['study', 'webkit'], ['study', 'chromium'], ['cards', 'webkit'], ['cards', 'chromium'], ['progress', 'webkit'], ['progress', 'chromium'], ['places', 'webkit'], ['places', 'chromium'], ['round2', 'webkit'], ['round2', 'chromium'], ['hints', 'webkit'], ['hints', 'chromium'], ['swipe', 'webkit'], ['swipe', 'chromium'], ['pictures', 'webkit'], ['pictures', 'chromium'], ['play', 'webkit'], ['play', 'chromium'], ['sync', 'webkit'], ['sync', 'chromium'], ['storage', 'webkit'], ['storage', 'chromium'], ['e2e']];
let failed = 0; const began = Date.now();
const run = ([suite, engine]) => new Promise(done => {
  let out = ''; const c = spawn(process.execPath, [path.join(__dirname, suite + '.js'), ...(engine ? [engine] : [])]), stop = setTimeout(() => { out += '\nFAILED  took more than two minutes'; c.kill('SIGKILL'); }, 120000);
  c.stdout.on('data', d => { out += d; }); c.stderr.on('data', d => { out += d; });
  c.on('close', code => {
    clearTimeout(stop); const good = code === 0 && !/^FAILED/m.test(out), n = (out.match(/^ok/gm) || []).length;
    console.log(`${good && n ? 'ok    ' : 'FAILED'}  ${suite}${engine ? ' in ' + engine : ''}: ${n} checks`); if (!good || !n) { failed++; console.log(out.slice(-3000)); } done();
  });
});
const lane = async () => { while (jobs.length) await run(jobs.shift()); };
Promise.all([lane(), lane(), lane(), lane()]).then(() => { console.log(failed ? `${failed} FAILED. Do not push.` : `All thirteen suites passed in ${Math.round((Date.now() - began) / 1000)} s.`); process.exit(failed ? 1 : 0); });
