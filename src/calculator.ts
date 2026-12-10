export function calculate(expression: string): number | null {
  const text = expression.trim();
  if (!text || text.length > 160 || !/^[\d\s.+*/()\-eE%]+$/.test(text)) return null;

  const tokens = text.match(/\d+(?:\.\d*)?(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?|\*\*|[^\s]/gi) ?? [];
  let index = 0;
  function take(token: string) {
    if (tokens[index] !== token) return false;
    index += 1;
    return true;
  }

  function atom(): number {
    if (take("(")) {
      const value = add();
      if (!take(")")) throw new Error("Missing closing parenthesis");
      return value;
    }
    const token = tokens[index++];
    if (!token || !/^\d|^\.\d/.test(token)) throw new Error("Missing number");
    return Number(token);
  }

  function unary(): number {
    if (take("+")) return unary();
    if (take("-")) return -unary();
    let value = atom();
    while (take("%")) value /= 100;
    return take("**") ? value ** unary() : value;
  }

  function multiply(): number {
    let value = unary();
    for (;;) {
      if (tokens[index] === "*" || tokens[index] === "/") {
        const operator = tokens[index++];
        const next = unary();
        value = operator === "*" ? value * next : value / next;
      } else if (tokens[index] === "(") {
        // Implicit multiplication: 2(3 + 4), (1 + 1)(2 + 2).
        value *= unary();
      } else {
        return value;
      }
    }
  }

  function add(): number {
    let value = multiply();
    while (tokens[index] === "+" || tokens[index] === "-") {
      const operator = tokens[index++];
      const next = multiply();
      value = operator === "+" ? value + next : value - next;
    }
    return value;
  }

  try {
    const result = add();
    if (index !== tokens.length || !Number.isFinite(result) || !/[+*/%\-]/.test(text)) return null;
    // Hide binary floating point artifacts (0.1 + 0.2 -> 0.3) while keeping
    // integers exact.
    return Number.isInteger(result) ? result : Number(result.toPrecision(12));
  } catch {
    return null;
  }
}
