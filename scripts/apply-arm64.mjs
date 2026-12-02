import fs from 'node:fs';
import path from 'node:path';

const candidates = [
  path.resolve('android/app/build.gradle'),
  path.resolve('android/app/build.gradle.kts'),
];
const file = candidates.find(candidate => fs.existsSync(candidate));
if (!file) {
  console.error('Android project not found. Run `npx cap add android` first.');
  process.exit(1);
}
let source = fs.readFileSync(file, 'utf8');
if (source.includes("abiFilters 'arm64-v8a'") || source.includes('abiFilters("arm64-v8a")') || source.includes('abiFilters += listOf("arm64-v8a")')) {
  console.log('arm64-v8a ABI filter is already configured.');
  process.exit(0);
}
const isKotlin = file.endsWith('.kts');
const defaultConfig = /defaultConfig\s*\{/;
if (!defaultConfig.test(source)) {
  console.error(`Could not find defaultConfig block in ${file}. Add the ABI filter manually.`);
  process.exit(2);
}
source = source.replace(defaultConfig, match => `${match}\n        ndk {\n            ${isKotlin ? 'abiFilters += listOf("arm64-v8a")' : "abiFilters 'arm64-v8a'"}\n        }`);
fs.writeFileSync(file, source);
console.log(`Configured arm64-v8a in ${file}`);
