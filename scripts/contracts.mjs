import { readFile, writeFile, mkdir } from 'node:fs/promises';
import openapiTS, { astToString } from 'openapi-typescript';
import { openApiDocument, CONTRACT_VERSION } from '../dist/modules/contracts/openapi.js';

const directory = new URL('../contracts/', import.meta.url);
await mkdir(directory, { recursive: true });
const json = JSON.stringify(openApiDocument, null, 2) + '\n';
const ast = await openapiTS(openApiDocument);
const types =
  '/** Generated from CodeLab OpenAPI ' +
  CONTRACT_VERSION +
  '. Do not edit. */\n' +
  astToString(ast);
const checking = process.argv.includes('--check');
for (const [name, content] of [
  ['openapi.json', json],
  ['index.d.ts', types],
]) {
  const path = new URL(name, directory);
  if (checking) {
    if ((await readFile(path, 'utf8')) !== content)
      throw new Error(`Contract artifact out of date: ${name}`);
  } else await writeFile(path, content);
}
const manifest = JSON.parse(await readFile(new URL('package.json', directory), 'utf8'));
if (manifest.version !== CONTRACT_VERSION) throw new Error('Contract package/version mismatch');
console.log(
  JSON.stringify({
    check: 'public contract artifacts',
    version: CONTRACT_VERSION,
    passed: true,
    mode: checking ? 'check' : 'generate',
  }),
);
