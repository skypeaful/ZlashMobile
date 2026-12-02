const fs = require('node:fs');
const path = require('node:path');
const build = path.resolve(__dirname, '..', '.test-build');
fs.mkdirSync(build, { recursive: true });
fs.writeFileSync(path.join(build, 'package.json'), JSON.stringify({ type: 'commonjs' }));
function addStub(name, source) {
  const target = path.join(build, 'node_modules', name);
  fs.mkdirSync(target, { recursive: true });
  fs.writeFileSync(path.join(target, 'index.js'), source);
}
addStub('fflate', "const z=require('node:zlib'); exports.unzlibSync=(b)=>new Uint8Array(z.inflateSync(Buffer.from(b))); exports.zlibSync=(b)=>new Uint8Array(z.deflateSync(Buffer.from(b)));\n");
addStub('lzma1', "exports.compress=()=>{throw new Error('LZMA not used by codec tests')}; exports.decompressRawLzma1=()=>{throw new Error('LZMA not used by codec tests')};\n");
const testPath = path.join(build, 'tests', 'advanced-codecs.js');
const tests = require(testPath);
(async()=>{ const results = await tests.runAdvancedCodecSelfTests();
for (const result of results) process.stdout.write(`PASS ${result}\n`);
process.stdout.write(`\n${results.length} codec/timeline checks passed.\n`); })().catch(error=>{console.error(error);process.exitCode=1;});
