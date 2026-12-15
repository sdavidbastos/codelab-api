import type { CreateQuestionDto } from '../questions/question.dto.js';

export interface StarterQuestion {
  /** Stable identity of the entry; never reuse a key for different content. */
  readonly key: string;
  readonly question: CreateQuestionDto;
}

/**
 * Introductory exercises every teacher receives as their own published questions.
 *
 * Each teacher's copy is independent: revising it creates new versions for that teacher only,
 * and editing an entry here never changes copies already provisioned. Expected outputs use a
 * fixed number of decimal places because comparison is textual (judge0_text_rstrip_v1).
 * test/starter-questions-catalog.spec.ts checks every expected output against an oracle.
 */
export const STARTER_QUESTIONS: readonly StarterQuestion[] = [
  {
    key: 'celsius-fahrenheit',
    question: {
      title: 'Converter Celsius para Fahrenheit',
      statement:
        'Uma estação meteorológica registra a temperatura em graus Celsius, mas o painel precisa mostrá-la em Fahrenheit.\n\n' +
        'Leia uma temperatura em Celsius e imprima o valor equivalente em Fahrenheit, usando a fórmula F = C × 9 / 5 + 32.',
      learningObjective:
        'Ler um número real, aplicar uma fórmula e formatar a saída com uma casa decimal.',
      inputDescription: 'Uma linha com a temperatura em Celsius (número real, pode ser negativo).',
      outputDescription:
        'Uma linha com a temperatura em Fahrenheit, com exatamente uma casa decimal (ex.: 98.6).',
      constraints: '-100 ≤ C ≤ 100. Use ponto como separador decimal. Dica: print(f"{f:.1f}").',
      starterCode:
        'c = float(input())\n\n# Converta para Fahrenheit e imprima com uma casa decimal.\n',
      language: 'python3',
      comparisonPolicy: 'judge0_text_rstrip_v1',
      testCases: [
        {
          visibility: 'PUBLIC',
          stdin: '0\n',
          expectedOutput: '32.0\n',
          explanation: 'O ponto de congelamento da água: 0 °C = 32 °F.',
        },
        {
          visibility: 'PUBLIC',
          stdin: '100\n',
          expectedOutput: '212.0\n',
          explanation: 'O ponto de ebulição da água: 100 °C = 212 °F.',
        },
        {
          visibility: 'PUBLIC',
          stdin: '-40\n',
          expectedOutput: '-40.0\n',
          explanation: 'Em -40 as duas escalas coincidem.',
        },
        {
          visibility: 'HIDDEN',
          stdin: '37\n',
          expectedOutput: '98.6\n',
          explanation: 'Temperatura corporal; exige formatar com uma casa.',
        },
        {
          visibility: 'HIDDEN',
          stdin: '25.5\n',
          expectedOutput: '77.9\n',
          explanation: 'Entrada com casa decimal.',
        },
        {
          visibility: 'HIDDEN',
          stdin: '-10\n',
          expectedOutput: '14.0\n',
          explanation: 'Valor negativo que não coincide nas escalas.',
        },
      ],
    },
  },
  {
    key: 'triangle-area',
    question: {
      title: 'Área do triângulo',
      statement:
        'Para calcular quanto material é necessário em uma peça triangular, precisamos da sua área.\n\n' +
        'Leia a base e a altura de um triângulo e imprima a área, calculada por área = base × altura / 2.',
      learningObjective:
        'Ler dois números reais na mesma linha e formatar o resultado com duas casas decimais.',
      inputDescription:
        'Uma linha com a base e a altura (números reais positivos), separadas por um espaço.',
      outputDescription: 'Uma linha com a área, com exatamente duas casas decimais (ex.: 7.50).',
      constraints:
        '0 < base, altura ≤ 1000. Dica: map(float, input().split()) e print(f"{area:.2f}").',
      starterCode:
        'base, altura = map(float, input().split())\n\n# Calcule a área e imprima com duas casas decimais.\n',
      language: 'python3',
      comparisonPolicy: 'judge0_text_rstrip_v1',
      testCases: [
        {
          visibility: 'PUBLIC',
          stdin: '10 5\n',
          expectedOutput: '25.00\n',
          explanation: '10 × 5 / 2 = 25.',
        },
        {
          visibility: 'PUBLIC',
          stdin: '3 4\n',
          expectedOutput: '6.00\n',
          explanation: '3 × 4 / 2 = 6.',
        },
        {
          visibility: 'PUBLIC',
          stdin: '7.5 2\n',
          expectedOutput: '7.50\n',
          explanation: 'Base com casa decimal.',
        },
        {
          visibility: 'HIDDEN',
          stdin: '1 1\n',
          expectedOutput: '0.50\n',
          explanation: 'Área menor que 1.',
        },
        {
          visibility: 'HIDDEN',
          stdin: '12.4 8.6\n',
          expectedOutput: '53.32\n',
          explanation: 'Base e altura com casas decimais.',
        },
        {
          visibility: 'HIDDEN',
          stdin: '100 0.3\n',
          expectedOutput: '15.00\n',
          explanation: 'Altura fracionária.',
        },
      ],
    },
  },
  {
    key: 'average-of-three',
    question: {
      title: 'Média de três notas',
      statement:
        'Ao fim do semestre, a média de um aluno é a média aritmética das suas três notas.\n\n' +
        'Leia as três notas e imprima a média.',
      learningObjective:
        'Ler três valores na mesma linha, usar parênteses na expressão e formatar com uma casa decimal.',
      inputDescription: 'Uma linha com três notas (números reais de 0 a 10), separadas por espaço.',
      outputDescription: 'Uma linha com a média, com exatamente uma casa decimal (ex.: 6.2).',
      constraints: '0 ≤ nota ≤ 10. Atenção à ordem das operações: some antes de dividir.',
      starterCode:
        'a, b, c = map(float, input().split())\n\n# Calcule a média e imprima com uma casa decimal.\n',
      language: 'python3',
      comparisonPolicy: 'judge0_text_rstrip_v1',
      testCases: [
        {
          visibility: 'PUBLIC',
          stdin: '7 8 9\n',
          expectedOutput: '8.0\n',
          explanation: '(7 + 8 + 9) / 3 = 8.',
        },
        {
          visibility: 'PUBLIC',
          stdin: '10 10 10\n',
          expectedOutput: '10.0\n',
          explanation: 'Notas máximas.',
        },
        {
          visibility: 'PUBLIC',
          stdin: '5.5 6 7\n',
          expectedOutput: '6.2\n',
          explanation: '18.5 / 3 = 6.1666…, arredondado para 6.2.',
        },
        {
          visibility: 'HIDDEN',
          stdin: '0 0 0\n',
          expectedOutput: '0.0\n',
          explanation: 'Todas as notas zero.',
        },
        {
          visibility: 'HIDDEN',
          stdin: '9.5 8.5 7\n',
          expectedOutput: '8.3\n',
          explanation: '25 / 3 = 8.333…; quem divide só a última nota erra.',
        },
        {
          visibility: 'HIDDEN',
          stdin: '4 6 5.2\n',
          expectedOutput: '5.1\n',
          explanation: '15.2 / 3 = 5.0666…',
        },
      ],
    },
  },
  {
    key: 'body-mass-index',
    question: {
      title: 'Cálculo de IMC',
      statement:
        'O Índice de Massa Corporal (IMC) relaciona o peso e a altura de uma pessoa.\n\n' +
        'Leia o peso (kg) e a altura (m) e imprima o IMC, calculado por IMC = peso / altura².',
      learningObjective:
        'Usar potência (**) e divisão com números reais e formatar com duas casas decimais.',
      inputDescription:
        'Uma linha com o peso em kg e a altura em metros (números reais positivos), separados por espaço.',
      outputDescription: 'Uma linha com o IMC, com exatamente duas casas decimais (ex.: 22.86).',
      constraints: '20 ≤ peso ≤ 300; 1.00 ≤ altura ≤ 2.50. Use ponto como separador decimal.',
      starterCode:
        'peso, altura = map(float, input().split())\n\n# Calcule o IMC e imprima com duas casas decimais.\n',
      language: 'python3',
      comparisonPolicy: 'judge0_text_rstrip_v1',
      testCases: [
        {
          visibility: 'PUBLIC',
          stdin: '70 1.75\n',
          expectedOutput: '22.86\n',
          explanation: '70 / 1.75² = 22.857…',
        },
        {
          visibility: 'PUBLIC',
          stdin: '50 1.60\n',
          expectedOutput: '19.53\n',
          explanation: '50 / 2.56 = 19.531…',
        },
        {
          visibility: 'PUBLIC',
          stdin: '90 1.80\n',
          expectedOutput: '27.78\n',
          explanation: '90 / 3.24 = 27.777…',
        },
        {
          visibility: 'HIDDEN',
          stdin: '45.5 1.55\n',
          expectedOutput: '18.94\n',
          explanation: 'Peso com casa decimal.',
        },
        {
          visibility: 'HIDDEN',
          stdin: '120 1.90\n',
          expectedOutput: '33.24\n',
          explanation: 'Valor alto de IMC.',
        },
        {
          visibility: 'HIDDEN',
          stdin: '62 1.68\n',
          expectedOutput: '21.97\n',
          explanation: 'Quem usa altura * 2 em vez de altura ** 2 erra.',
        },
      ],
    },
  },
  {
    key: 'even-or-odd',
    question: {
      title: 'Par ou ímpar',
      statement:
        'Um número inteiro é par quando o resto da divisão por 2 é zero.\n\n' +
        'Leia um número inteiro e imprima PAR se ele for par ou IMPAR se for ímpar.',
      learningObjective: 'Usar o operador de resto (%) e uma estrutura condicional (if/else).',
      inputDescription: 'Uma linha com um número inteiro (pode ser negativo ou zero).',
      outputDescription: 'Uma linha com a palavra PAR ou IMPAR, em letras maiúsculas e sem acento.',
      constraints: '-10⁹ ≤ n ≤ 10⁹. Imprima somente a palavra, sem mensagens adicionais.',
      starterCode:
        'n = int(input())\n\n# Verifique o resto da divisão por 2 e imprima PAR ou IMPAR.\n',
      language: 'python3',
      comparisonPolicy: 'judge0_text_rstrip_v1',
      testCases: [
        { visibility: 'PUBLIC', stdin: '4\n', expectedOutput: 'PAR\n', explanation: '4 % 2 = 0.' },
        {
          visibility: 'PUBLIC',
          stdin: '7\n',
          expectedOutput: 'IMPAR\n',
          explanation: '7 % 2 = 1.',
        },
        { visibility: 'PUBLIC', stdin: '0\n', expectedOutput: 'PAR\n', explanation: 'Zero é par.' },
        {
          visibility: 'HIDDEN',
          stdin: '-3\n',
          expectedOutput: 'IMPAR\n',
          explanation: 'Número negativo ímpar.',
        },
        {
          visibility: 'HIDDEN',
          stdin: '1000000\n',
          expectedOutput: 'PAR\n',
          explanation: 'Número grande par.',
        },
        {
          visibility: 'HIDDEN',
          stdin: '999999999\n',
          expectedOutput: 'IMPAR\n',
          explanation: 'Número grande ímpar.',
        },
      ],
    },
  },
  {
    key: 'seconds-to-hms',
    question: {
      title: 'Segundos em horas, minutos e segundos',
      statement:
        'Um cronômetro mostra o tempo total apenas em segundos, o que é difícil de ler.\n\n' +
        'Leia uma quantidade de segundos e imprima o tempo no formato H:MM:SS, em que minutos e segundos sempre têm dois dígitos.',
      learningObjective:
        'Usar divisão inteira (//) e resto (%) para decompor um valor em unidades.',
      inputDescription: 'Uma linha com um número inteiro de segundos (zero ou positivo).',
      outputDescription:
        'Uma linha no formato H:MM:SS (ex.: 1:01:01). As horas não são limitadas a 24.',
      constraints:
        '0 ≤ segundos ≤ 10⁶. 1 hora = 3600 s; 1 minuto = 60 s. Dica: f"{m:02d}" completa com zero à esquerda.',
      starterCode:
        'total = int(input())\n\n# Separe em horas, minutos e segundos e imprima no formato H:MM:SS.\n',
      language: 'python3',
      comparisonPolicy: 'judge0_text_rstrip_v1',
      testCases: [
        {
          visibility: 'PUBLIC',
          stdin: '3661\n',
          expectedOutput: '1:01:01\n',
          explanation: '3661 s = 1 h, 1 min e 1 s.',
        },
        {
          visibility: 'PUBLIC',
          stdin: '59\n',
          expectedOutput: '0:00:59\n',
          explanation: 'Menos de um minuto.',
        },
        {
          visibility: 'PUBLIC',
          stdin: '3600\n',
          expectedOutput: '1:00:00\n',
          explanation: 'Exatamente uma hora.',
        },
        {
          visibility: 'HIDDEN',
          stdin: '0\n',
          expectedOutput: '0:00:00\n',
          explanation: 'Nenhum segundo.',
        },
        {
          visibility: 'HIDDEN',
          stdin: '86399\n',
          expectedOutput: '23:59:59\n',
          explanation: 'Um segundo antes de um dia.',
        },
        {
          visibility: 'HIDDEN',
          stdin: '90061\n',
          expectedOutput: '25:01:01\n',
          explanation: 'Mais de um dia continua em horas.',
        },
      ],
    },
  },
];
