
const fs = require("fs");
const path = require("path");

const WORD_NUMBERS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4,
  five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10
};

const SYNONYMS = {
  flex: "print",
  spill: "print",
  print: "print",
  lock: "set",
  set: "set",
  buff: "add",
  farm: "add",
  add: "add",
  nerf: "sub",
  fumble: "sub",
  sub: "sub",
  roblox: "do",
  do: "do",
  pls: "pls",
  bet: "bet",
  nah: "nah",
  afk: "afk"
};

class SlangoInterpreter {
  constructor() {
    this.vars = {};
    this.output = [];
    this.maxIterations = 10000;
  }

  evalNumber(token) {
    if (token === undefined || token === null) return NaN;
    const clean = String(token).trim();
    const lower = clean.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(WORD_NUMBERS, lower)) {
      return WORD_NUMBERS[lower];
    }
    if (Object.prototype.hasOwnProperty.call(this.vars, clean)) {
      const val = Number(this.vars[clean]);
      if (!Number.isNaN(val)) return val;
    }
    if (/^-?\d+(\.\d+)?$/.test(clean)) {
      return Number(clean);
    }
    return NaN;
  }

  evalValue(expr) {
    const trimmed = expr.trim();
    // Quoted string
    if (
      (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'"))
    ) {
      return trimmed.slice(1, -1);
    }
    // Simple binary arithmetic: a + 2, b - 1, etc.
    const mathMatch = trimmed.match(/^(.+?)\s*([+-])\s*(.+)$/);
    if (mathMatch) {
      const left = this.evalNumber(mathMatch[1]);
      const op = mathMatch[2];
      const right = this.evalNumber(mathMatch[3]);
      if (!Number.isNaN(left) && !Number.isNaN(right)) {
        return op === "+" ? left + right : left - right;
      }
    }
    // Number or word number
    const num = this.evalNumber(trimmed);
    if (!Number.isNaN(num)) return num;
    // Variable lookup
    if (Object.prototype.hasOwnProperty.call(this.vars, trimmed)) {
      return this.vars[trimmed];
    }
    return trimmed;
  }

  evalCondition(cond) {
    const trimmed = cond.trim();
    if (!trimmed) return false;
    const m = trimmed.match(/^(.+?)\s*(==|!=|<=|>=|<|>)\s*(.+)$/);
    if (!m) return Boolean(this.evalValue(trimmed));
    const left = this.evalValue(m[1]);
    const op = m[2];
    const right = this.evalValue(m[3]);
    switch (op) {
      case "==": return left == right;
      case "!=": return left != right;
      case "<":  return Number(left) < Number(right);
      case "<=": return Number(left) <= Number(right);
      case ">":  return Number(left) > Number(right);
      case ">=": return Number(left) >= Number(right);
      default:   return false;
    }
  }

  findMatchingAfk(lines, startIndex) {
    let depth = 0;
    for (let i = startIndex; i < lines.length; i++) {
      const raw = lines[i].trim();
      if (!raw) continue;
      const first = raw.split(/\s+/)[0].toLowerCase();
      const action = SYNONYMS[first];
      if (action === "bet" || action === "do" || action === "pls") {
        depth++;
      } else if (action === "afk") {
        depth--;
        if (depth === 0) return i;
      }
    }
    return -1;
  }

  findMatchingNah(lines, betIndex, afkIndex) {
    let depth = 0;
    for (let i = betIndex + 1; i < afkIndex; i++) {
      const raw = lines[i].trim();
      if (!raw) continue;
      const first = raw.split(/\s+/)[0].toLowerCase();
      const action = SYNONYMS[first];
      if (action === "bet" || action === "do" || action === "pls") {
        depth++;
      } else if (action === "afk") {
        depth--;
      } else if (action === "nah" && depth === 0) {
        return i;
      }
    }
    return -1;
  }

  execBlock(lines, start, end) {
    let i = start;
    while (i < end) {
      const raw = lines[i].trim();
      if (!raw || raw.startsWith("//") || raw.startsWith("#")) {
        i++;
        continue;
      }

      // Lua-style variable assignment: c = 4, var c = 4, msg = "hi", c = a + 2
      const assignMatch = raw.match(/^(?:var\s+)?([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(.+)$/);
      if (assignMatch && !raw.includes("==")) {
        const name = assignMatch[1];
        this.vars[name] = this.evalValue(assignMatch[2]);
        i++;
        continue;
      }

      const parts = raw.split(/\s+/);
      const action = SYNONYMS[parts[0].toLowerCase()];

      if (action === "print") {
        const expr = raw.slice(parts[0].length).trim();
        this.output.push(String(this.evalValue(expr)));
        i++;
        continue;
      }

      if (action === "set") {
        const m = raw.match(/^\S+\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+(?:to|=)\s+(.+)$/i);
        if (!m) throw new Error(`Invalid set syntax: ${raw}`);
        this.vars[m[1]] = this.evalValue(m[2]);
        i++;
        continue;
      }

      if (action === "add" || action === "sub") {
        const m = raw.match(/^\S+\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+(?:by\s+)?(.+)$/i);
        if (!m) throw new Error(`Invalid ${action} syntax: ${raw}`);
        const name = m[1];
        const current = Number(this.vars[name] ?? 0);
        const delta = this.evalNumber(m[2]);
        if (Number.isNaN(delta)) throw new Error(`Invalid number: ${m[2]}`);
        this.vars[name] = action === "add" ? current + delta : current - delta;
        i++;
        continue;
      }

      if (action === "bet") {
        const cond = raw.slice(parts[0].length).trim();
        const afkIdx = this.findMatchingAfk(lines, i);
        if (afkIdx === -1) throw new Error(`Missing 'afk' for: ${raw}`);
        const nahIdx = this.findMatchingNah(lines, i, afkIdx);
        if (this.evalCondition(cond)) {
          this.execBlock(lines, i + 1, nahIdx !== -1 ? nahIdx : afkIdx);
        } else if (nahIdx !== -1) {
          this.execBlock(lines, nahIdx + 1, afkIdx);
        }
        i = afkIdx + 1;
        continue;
      }

      if (action === "do" || action === "pls") {
        const cond = raw.slice(parts[0].length).trim();
        const afkIdx = this.findMatchingAfk(lines, i);
        if (afkIdx === -1) throw new Error(`Missing 'afk' for: ${raw}`);
        let count = 0;
        while (this.evalCondition(cond)) {
          if (++count > this.maxIterations) {
            throw new Error(`Loop exceeded ${this.maxIterations} iterations.`);
          }
          this.execBlock(lines, i + 1, afkIdx);
        }
        i = afkIdx + 1;
        continue;
      }

      if (action === "afk" || action === "nah") {
        i++;
        continue;
      }

      throw new Error(`Unrecognized command: ${raw}`);
    }
  }

  run(source) {
    this.vars = {};
    this.output = [];
    const lines = source.split(/\r?\n/);
    try {
      this.execBlock(lines, 0, lines.length);
      return { output: this.output, vars: this.vars, error: null };
    } catch (err) {
      return { output: this.output, vars: this.vars, error: err.message };
    }
  }
}

const filePath = process.argv[2];
if (!filePath) {
  console.log("Usage: node slango.js <file.slango>");
  process.exit(1);
}

const source = fs.readFileSync(path.resolve(filePath), "utf8");
const interpreter = new SlangoInterpreter();
const result = interpreter.run(source);

for (const line of result.output) {
  console.log(line);
}
if (result.error) {
  console.error("Error:", result.error);
  process.exit(1);
}