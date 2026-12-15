import { Ajv2020, type ValidateFunction } from 'ajv/dist/2020.js';
import ajvFormats from 'ajv-formats';
import { openApiDocument } from '../../src/modules/contracts/openapi.js';

// CommonJS under NodeNext: the default import is module.exports; the plugin is its `default`.
const addFormats = ajvFormats.default;

export const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
function normalize(value: unknown): unknown {
  if (typeof value === 'string') return value.replace('#/components/schemas/', '#/$defs/');
  if (Array.isArray(value)) return value.map(normalize);
  if (record(value))
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalize(item)]));
  return value;
}
const ajv = new Ajv2020({ strict: true, allErrors: true });
addFormats(ajv);
const definitions = normalize(openApiDocument.components.schemas);
export const operations = new Map(
  Object.entries(openApiDocument.paths).flatMap(([path, methods]) =>
    Object.entries(methods).flatMap(([method, operation]) =>
      record(operation) && typeof operation.operationId === 'string'
        ? [[operation.operationId, { path, method, operation }] as const]
        : [],
    ),
  ),
);
// Contract schemas are synchronous (no $async), so compile resolves to a boolean validator.
const validators = new Map<string, ValidateFunction>();
export function validateSchema(name: string, value: unknown): boolean {
  let validator = validators.get(name);
  if (!validator) {
    validator = ajv.compile({ $ref: `#/$defs/${name}`, $defs: definitions });
    validators.set(name, validator);
  }
  return validator(value);
}
export function assertResponse(operationId: string, status: number, body: unknown): void {
  const entry = operations.get(operationId);
  if (!entry || !record(entry.operation.responses)) throw new Error('Unknown contract operation');
  const response = entry.operation.responses[String(status)];
  if (!record(response)) throw new Error(`Undocumented response: ${operationId} ${status}`);
  if (status === 204) {
    if (body !== undefined) throw new Error(`Nonempty 204 response: ${operationId}`);
    return;
  }
  if (
    !record(response.content) ||
    !record(response.content['application/json']) ||
    !record(response.content['application/json'].schema)
  )
    throw new Error('Missing JSON response schema');
  const schema = response.content['application/json'].schema;
  if (typeof schema.$ref !== 'string') throw new Error('Expected named response contract');
  const name = schema.$ref.split('/').at(-1);
  if (!name || !validateSchema(name, body)) {
    // Schema paths/keywords only; never include bodies, secrets or hidden output.
    const errors = name
      ? validators
          .get(name)
          ?.errors?.map((error) => ({ path: error.instancePath, keyword: error.keyword }))
      : undefined;
    throw new Error(
      `Response contract mismatch ${operationId} ${status}: ${JSON.stringify(errors)}`,
    );
  }
}
