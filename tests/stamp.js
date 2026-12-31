// Writes the list of the app's files, with a fingerprint of each, into app/sw.js.
// Run it after changing anything in app/. Usage: node tests/stamp.js [--check]
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
function stamp(dir) {
  const files = {}, walk = d => { for (const f of fs.readdirSync(path.join(dir, d)).sort()) { const p = d ? d + '/' + f : f; if (fs.statSync(path.join(dir, p)).isDirectory()) walk(p); else if (!/^sw\.js$|\.md$|^\./.test(p)) files[p === 'index.html' ? './' : p] = sha(fs.readFileSync(path.join(dir, p))); } };
  walk('');
  const old = fs.readFileSync(path.join(dir, 'sw.js'), 'utf8'), logic = old.replace(/^const (VERSION|FILES) = .*$/gm, '');
  return { old, text: old.replace(/^const VERSION = .*$/m, `const VERSION = '${sha(logic + JSON.stringify(files)).slice(0, 8)}';`).replace(/^const FILES = .*$/m, () => `const FILES = ${JSON.stringify(files)};`), files };
}
module.exports = { stamp };
if (require.main === module) {
  const dir = path.join(__dirname, '..', 'app'), { old, text } = stamp(dir);
  if (process.argv[2] === '--check') { console.log(old === text ? 'ok  app/sw.js is up to date' : 'FAILED  run: node tests/stamp.js'); process.exit(old === text ? 0 : 1); }
  fs.writeFileSync(path.join(dir, 'sw.js'), text); console.log(text.match(/VERSION = .*/)[0]);
}
