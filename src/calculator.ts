export function calculate(expression: string): number | null {
  const text = expression.trim();
  if (!text || text.length > 160 || !/^[\d\s.+*/()\-]+$/.test(text)) return null;

  const tokens = text.match(/\d+(?:\.\d*)?|\.\d+|\*\*|[^\s]/g) ?? [];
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
    const value = atom();
    return take("**") ? value ** unary() : value;
  }

  function multiply(): number {
    let value = unary();
    while (tokens[index] === "*" || tokens[index] === "/") {
      const operator = tokens[index++];
      const next = unary();
      value = operator === "*" ? value * next : value / next;
    }
    return value;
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
    return index === tokens.length && Number.isFinite(result) && /[+*/-]/.test(text) ? result : null;
  } catch {
    return null;
  }
}
