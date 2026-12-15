// Versioned semantics of the fork's IsolateJob#strip. Do not use JS trimEnd:
// Ruby rstrip removes ASCII whitespace and NUL, while preserving e.g. NBSP.
export const TEXT_COMPARISON_POLICY = 'judge0_text_rstrip_v1';
export type TextComparisonPolicy = typeof TEXT_COMPARISON_POLICY;
export const TEXT_COMPARISON_DESCRIPTION =
  'A comparação é textual. Espaços ASCII, tabulações e quebras de linha ao fim das linhas e da saída são ignorados. Espaços iniciais e internos, maiúsculas, acentos e formatos numéricos diferentes são preservados. Não há tolerância numérica.';

export function normalizeTextOutput(output: string, policy: TextComparisonPolicy): string {
  if (policy !== TEXT_COMPARISON_POLICY) throw new Error('Política de comparação não suportada.');
  return output
    .split('\n')
    .map((line) => line.replace(/[\u0000\t\n\v\f\r ]+$/u, ''))
    .join('\n')
    .replace(/[\u0000\t\n\v\f\r ]+$/u, '');
}

// Only compares completed textual output. Execution/transport errors take
// precedence in the future evaluation workflow; this is not an execution verdict.
export function compareTextOutput(
  actual: string,
  expected: string,
  policy: TextComparisonPolicy,
): boolean {
  return normalizeTextOutput(actual, policy) === normalizeTextOutput(expected, policy);
}
