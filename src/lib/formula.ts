/**
 * Formulas for smart tables. A small parser for a fixed list of operations, so
 * nothing a user types is ever executed as code.
 *
 *   {Quantity} * {Unit cost}
 *   ROUND({Total} / 3, 2)
 *   IF({Stock} < {Reorder at}, 1, 0)
 */

type Lookup = (column: string) => number;

const FUNCTIONS: Record<string, (args: number[]) => number> = {
  SUM: (args) => args.reduce((a, b) => a + b, 0),
  MIN: (args) => Math.min(...args),
  MAX: (args) => Math.max(...args),
  ABS: ([a]) => Math.abs(a),
  ROUND: ([a, places = 0]) => Number(a.toFixed(Math.min(6, Math.max(0, places)))),
  IF: ([test, yes, no = 0]) => (test ? yes : no),
};

export const FORMULA_HELP = `Use column names in braces, + - * /, comparisons, and ${Object.keys(FUNCTIONS).join(', ')}.`;

const tokenise = (source: string): string[] => {
  const tokens: string[] = [];
  const pattern = /\s*(\{[^}]+\}|\d+(?:\.\d+)?|[A-Za-z]+|<=|>=|=|<|>|[-+*/(),])/y;
  let at = 0;
  while (at < source.trimEnd().length) {
    pattern.lastIndex = at;
    const match = pattern.exec(source);
    if (!match) throw new Error(`Unexpected "${source.slice(at).trim()[0]}"`);
    tokens.push(match[1]);
    at = pattern.lastIndex;
  }
  return tokens;
};

export const evaluate = (source: string, lookup: Lookup): number => {
  const tokens = tokenise(source);
  let i = 0;
  const peek = () => tokens[i];
  const take = (expected?: string) => {
    const token = tokens[i];
    if (token === undefined || (expected && token !== expected)) {
      throw new Error(expected ? `Expected "${expected}"` : 'The formula is incomplete');
    }
    i += 1;
    return token;
  };

  const factor = (): number => {
    const token = take();
    if (token === '-') return -factor();
    if (token === '(') {
      const value = comparison();
      take(')');
      return value;
    }
    if (token.startsWith('{')) return lookup(token.slice(1, -1).trim());
    if (/^\d/.test(token)) return Number(token);
    const fn = FUNCTIONS[token.toUpperCase()];
    if (!fn) throw new Error(`"${token}" is not available`);
    take('(');
    const args = [comparison()];
    while (peek() === ',') {
      take(',');
      args.push(comparison());
    }
    take(')');
    return fn(args);
  };
  const term = (): number => {
    let value = factor();
    while (peek() === '*' || peek() === '/') {
      const op = take();
      const right = factor();
      if (op === '/' && right === 0) throw new Error('Division by zero');
      value = op === '*' ? value * right : value / right;
    }
    return value;
  };
  const sum = (): number => {
    let value = term();
    while (peek() === '+' || peek() === '-') value = take() === '+' ? value + term() : value - term();
    return value;
  };
  function comparison(): number {
    const left = sum();
    const op = peek();
    if (op !== '<' && op !== '>' && op !== '=' && op !== '<=' && op !== '>=') return left;
    take();
    const right = sum();
    const result =
      op === '<' ? left < right : op === '>' ? left > right : op === '=' ? left === right : op === '<=' ? left <= right : left >= right;
    return result ? 1 : 0;
  }

  const result = comparison();
  if (i < tokens.length) throw new Error(`Unexpected "${tokens[i]}"`);
  return result;
};
