// Versioned output comparison. The executor applies it (expected_output against the fork's
// IsolateJob#strip, Ruby rstrip per line and at the end); the API only stores and shows the policy.
// Changing the semantics requires a new identifier.
export const TEXT_COMPARISON_POLICY = 'judge0_text_rstrip_v1';
export type TextComparisonPolicy = typeof TEXT_COMPARISON_POLICY;
export const TEXT_COMPARISON_DESCRIPTION =
  'A comparação é textual. Espaços ASCII, tabulações e quebras de linha ao fim das linhas e da saída são ignorados. Espaços iniciais e internos, maiúsculas, acentos e formatos numéricos diferentes são preservados. Não há tolerância numérica.';
