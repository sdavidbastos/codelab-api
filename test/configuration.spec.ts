import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// B15: the documented configuration is the one the code and Compose read. Reads files only.
const read = (...path: string[]) => readFileSync(join(process.cwd(), ...path), 'utf8');
const unique = (values: Iterable<string>) => [...new Set(values)].sort();
// Active (`KEY=`) and commented (`# KEY=`) lines both document a key.
const documented = (text: string) =>
  unique([...text.matchAll(/^#?\s*([A-Z][A-Z0-9_]*)=(.*)$/gm)].map((match) => match[1]));
const composeFiles = ['compose.api.yml', 'compose.judge0.yml'].map((name) => read('infra', name));

describe('B15 configuration', () => {
  it('.env.example documents exactly the variables the API validates', () => {
    const validated = unique(
      [...read('src', 'config', 'environment.ts').matchAll(/\binput\.([A-Z][A-Z0-9_]*)/g)].map(
        (match) => match[1],
      ),
    );
    expect(validated.length).toBeGreaterThan(10);
    expect(documented(read('.env.example'))).toEqual(validated);
  });

  it('Compose sets only variables the API validates', () => {
    const api = /^ {2}api:\n([\s\S]*?)(?=^ {2}\S)/m.exec(composeFiles[0])?.[1] ?? '';
    const environment = /^ {4}environment:\n((?: {6}.*\n)+)/m.exec(api)?.[1] ?? '';
    const keys = [...environment.matchAll(/^ {6}([A-Z][A-Z0-9_]*):/gm)].map((match) => match[1]);
    expect(keys.length).toBeGreaterThan(10);
    expect(keys.filter((key) => !documented(read('.env.example')).includes(key))).toEqual([]);
  });

  it('infra/nest-api.env.example documents every Compose setting with its default', () => {
    const example = read('infra', 'nest-api.env.example');
    const used = composeFiles.flatMap((text) => [
      ...text.matchAll(/\$\{(CODELAB_[A-Z0-9_]+)(?::([-?])([^}]*))?\}/g),
    ]);
    expect(documented(example)).toEqual(unique(used.map((match) => match[1])));
    // Each `${KEY:-default}` with a single default appears as `# KEY=default`.
    const defaults = new Map<string, Set<string>>();
    for (const [, key, kind, value] of used) {
      if (kind !== '-') continue;
      defaults.set(key, (defaults.get(key) ?? new Set()).add(value));
    }
    for (const [key, values] of defaults) {
      if (values.size !== 1) continue;
      expect(example).toContain(`# ${key}=${[...values][0]}\n`);
    }
  });
});
