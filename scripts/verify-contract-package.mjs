import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
const temporary = await mkdtemp(join(tmpdir(), 'codelab-contract-consumer-'));
try {
  const packed = JSON.parse(
    execFileSync(
      'npm',
      ['pack', './contracts', '--pack-destination', temporary, '--json', '--ignore-scripts'],
      { encoding: 'utf8' },
    ),
  );
  const consumer = join(temporary, 'consumer');
  const destination = join(consumer, 'node_modules/@codelab/api-contract');
  await mkdir(destination, { recursive: true });
  execFileSync('tar', [
    '-xzf',
    join(temporary, packed[0].filename),
    '-C',
    destination,
    '--strip-components=1',
  ]);
  await writeFile(
    join(consumer, 'package.json'),
    JSON.stringify({ private: true, type: 'module' }),
  );
  await writeFile(
    join(consumer, 'client.ts'),
    `import type { components,paths } from '@codelab/api-contract';
const input: components['schemas']['AttemptInput'] = { requestId:'b1400000-0000-4000-8000-000000000001',sourceCode:'print(1)' };
type Assert<T extends true> = T;
type NullableScore = Assert<null extends components['schemas']['Consolidation']['percentage'] ? true : false>;
type NoToken = Assert<'judgeToken' extends keyof components['schemas']['Attempt'] ? false : true>;
type ResultRoute = paths['/attempts/{id}/results']['get']['responses'][200]['content']['application/json'];
const score: ResultRoute['summary']['percentage'] = null;
void input; void score;
`,
  );
  await writeFile(
    join(consumer, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        target: 'ES2023',
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        types: [],
      },
      include: ['client.ts'],
    }),
  );
  execFileSync(
    process.execPath,
    [resolve('node_modules/typescript/bin/tsc'), '-p', join(consumer, 'tsconfig.json')],
    { stdio: 'pipe' },
  );
  const manifest = JSON.parse(await readFile(join(destination, 'package.json'), 'utf8'));
  console.log(
    JSON.stringify({
      check: 'isolated local contract package consumer',
      passed: true,
      version: manifest.version,
      files: packed[0].files.length,
    }),
  );
} finally {
  await rm(temporary, { recursive: true, force: true });
}
