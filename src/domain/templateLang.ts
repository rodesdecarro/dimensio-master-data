/**
 * Display template language.
 *
 *   Text with:
 *   - {formula}   Excel-style formula. {Alias} is a field; {IF(Multiplier = 1, "(+)", "(x" & Multiplier & ")")} is logic.
 *   - [b]…[/b]  [i]…[/i]  [u]…[/u]  [color=red]…[/color]   formatting; the colour may be a formula: [color={IF(X < 0, "red", "green")}]
 *   - \{ \} \[ \] \\   literal characters
 *
 * Formulas: numbers, "text" (use "" for a quote), field keys, TRUE/FALSE, operators = <> < > <= >= & + - * /,
 * functions IF IFS SWITCH AND OR NOT ISBLANK ROUND ABS UPPER LOWER (case-insensitive).
 * A Reference field is its target's display text. A path reads an attribute of the record it points to, through as
 * many references as needed: {Child_Entity.Alias}, {Child_Entity.Currency.Code}. So a colour can depend on the
 * category's ID whatever the category is called: {SWITCH(Entity_Category.ID, 1, "blue", 2, "teal", "gray")}.
 * Paths are resolved by the caller (FieldResolver); this file only reads them as dotted names.
 *
 * Safety: templates are parsed into styled segments and never into HTML; field values are never parsed as markup.
 */

// ---------- rich text ----------

export interface Segment {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: string; // validated CSS colour
}
export type Rich = Segment[];

export const plainText = (r: Rich) => r.map((s) => s.text).join('');

/** Named colours (readable on white) plus #rgb / #rrggbb. */
export const COLORS: Record<string, string> = {
  red: '#c62828',
  green: '#2e7d32',
  blue: '#1d4ed8',
  orange: '#c2410c',
  purple: '#7e22ce',
  teal: '#0f766e',
  brown: '#8d5524',
  gray: '#6b7785',
  grey: '#6b7785',
  black: '#1f2933',
};
export function toColor(name: string): string | undefined {
  const n = name.trim().toLowerCase();
  if (COLORS[n]) return COLORS[n];
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(n) ? n : undefined;
}

// ---------- formula values ----------

/** Rich values come from reference fields (which render with their own, possibly formatted, template). */
export type XValue = number | boolean | string | { rich: Rich };

export class FormulaError extends Error {}

const isRich = (v: XValue): v is { rich: Rich } => typeof v === 'object';
export function toText(v: XValue): string {
  if (isRich(v)) return plainText(v.rich);
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(12)));
  return v;
}
function toNumber(v: XValue, what: string): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const t = toText(v).trim();
  if (t !== '' && !Number.isNaN(Number(t))) return Number(t);
  throw new FormulaError(`${what} needs a number, got "${toText(v)}"`);
}
function truthy(v: XValue): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const t = toText(v).trim().toUpperCase();
  return t !== '' && t !== 'FALSE' && t !== '0';
}
const numeric = (v: XValue) => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v)));
function compare(a: XValue, b: XValue): number {
  if (numeric(a) && numeric(b)) return toNumber(a, '') - toNumber(b, '');
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return toText(a).localeCompare(toText(b), undefined, { sensitivity: 'accent' }); // case-insensitive, like Excel
}
export const toRich = (v: XValue): Rich => (isRich(v) ? v.rich : [{ text: toText(v) }]);

// ---------- formula tokenizer & parser ----------

type Tok = { t: 'num' | 'str' | 'id' | 'op'; v: string; start: number; end: number };

function tokenize(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const start = i;
    if (/[0-9.]/.test(c)) {
      const m = /^(\d+(\.\d*)?|\.\d+)/.exec(src.slice(i));
      if (!m) throw new FormulaError(`Unexpected "${c}"`);
      i += m[0].length;
      toks.push({ t: 'num', v: m[0], start, end: i });
    } else if (c === '"') {
      let v = '';
      i++;
      for (;;) {
        if (i >= src.length) throw new FormulaError('Text is missing its closing "');
        if (src[i] === '"') {
          if (src[i + 1] === '"') {
            v += '"';
            i += 2;
            continue;
          }
          i++;
          break;
        }
        v += src[i++];
      }
      toks.push({ t: 'str', v, start, end: i });
    } else if (/[A-Za-z_]/.test(c)) {
      // a name, or a path through references: Child_Entity.Currency.Code
      const m = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*/.exec(src.slice(i))!;
      i += m[0].length;
      toks.push({ t: 'id', v: m[0], start, end: i });
    } else {
      const two = src.slice(i, i + 2);
      const op = ['<>', '<=', '>='].includes(two) ? two : '=<>+-*/&(),;'.includes(c) ? c : null;
      if (!op) throw new FormulaError(`Unexpected "${c}"`);
      i += op.length;
      toks.push({ t: 'op', v: op === ';' ? ',' : op, start, end: i }); // ";" accepted as argument separator (European Excel)
    }
  }
  return toks;
}

export type Ast =
  | { k: 'num'; v: number }
  | { k: 'str'; v: string }
  | { k: 'ref'; name: string; start: number; end: number }
  | { k: 'call'; name: string; args: Ast[] }
  | { k: 'bin'; op: string; l: Ast; r: Ast }
  | { k: 'neg'; e: Ast };

const FUNCTIONS = ['IF', 'IFS', 'SWITCH', 'AND', 'OR', 'NOT', 'ISBLANK', 'ROUND', 'ABS', 'UPPER', 'LOWER'] as const;

export function parseFormula(src: string): Ast {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (...ops: string[]) => peek()?.t === 'op' && ops.includes(peek().v);
  const expect = (op: string) => {
    if (!isOp(op)) throw new FormulaError(peek() ? `Expected "${op}" but found "${peek().v}"` : `Expected "${op}"`);
    p++;
  };
  const level = (ops: string[], next: () => Ast) => (): Ast => {
    let l = next();
    while (isOp(...ops)) {
      const op = toks[p++].v;
      l = { k: 'bin', op, l, r: next() };
    }
    return l;
  };
  const primary = (): Ast => {
    const tok = toks[p++];
    if (!tok) throw new FormulaError('Formula ends too early');
    if (tok.t === 'num') return { k: 'num', v: Number(tok.v) };
    if (tok.t === 'str') return { k: 'str', v: tok.v };
    if (tok.t === 'id') {
      if (!isOp('(')) return { k: 'ref', name: tok.v, start: tok.start, end: tok.end };
      p++;
      const args: Ast[] = [];
      if (!isOp(')'))
        for (;;) {
          args.push(comparison());
          if (isOp(',')) p++;
          else break;
        }
      expect(')');
      const name = tok.v.toUpperCase();
      if (!(FUNCTIONS as readonly string[]).includes(name)) throw new FormulaError(`Unknown function ${tok.v}()`);
      return { k: 'call', name, args };
    }
    if (tok.v === '(') {
      const e = comparison();
      expect(')');
      return e;
    }
    if (tok.v === '-') return { k: 'neg', e: primary() };
    if (tok.v === '+') return primary();
    throw new FormulaError(`Unexpected "${tok.v}"`);
  };
  const multiplicative = level(['*', '/'], primary);
  const additive = level(['+', '-'], multiplicative);
  const concat = level(['&'], additive);
  const comparison = level(['=', '<>', '<', '>', '<=', '>='], concat);

  if (!toks.length) throw new FormulaError('Empty formula');
  const ast = comparison();
  if (p < toks.length) throw new FormulaError(`Unexpected "${toks[p].v}"`);
  return ast;
}

/** Field references in a formula (TRUE/FALSE included; the caller decides whether they are fields or literals). */
export function formulaRefs(ast: Ast): { name: string; start: number; end: number }[] {
  switch (ast.k) {
    case 'ref':
      return [ast];
    case 'call':
      return ast.args.flatMap(formulaRefs);
    case 'bin':
      return [...formulaRefs(ast.l), ...formulaRefs(ast.r)];
    case 'neg':
      return formulaRefs(ast.e);
    default:
      return [];
  }
}

/** Looks up a field by key or by path ("Child_Entity.Currency"); undefined = no such field. */
export type FieldResolver = (key: string) => XValue | undefined;

export function evaluate(ast: Ast, field: FieldResolver): XValue {
  const ev = (a: Ast) => evaluate(a, field);
  switch (ast.k) {
    case 'num':
      return ast.v;
    case 'str':
      return ast.v;
    case 'ref': {
      const v = field(ast.name);
      if (v !== undefined) return v;
      if (ast.name.toUpperCase() === 'TRUE') return true;
      if (ast.name.toUpperCase() === 'FALSE') return false;
      throw new FormulaError(`Unknown field ${ast.name}`);
    }
    case 'neg':
      return -toNumber(ev(ast.e), '-');
    case 'bin': {
      const l = ev(ast.l);
      const r = ev(ast.r);
      switch (ast.op) {
        case '&':
          return isRich(l) || isRich(r) ? { rich: [...toRich(l), ...toRich(r)] } : toText(l) + toText(r);
        case '+':
          return toNumber(l, '+') + toNumber(r, '+');
        case '-':
          return toNumber(l, '-') - toNumber(r, '-');
        case '*':
          return toNumber(l, '*') * toNumber(r, '*');
        case '/': {
          const d = toNumber(r, '/');
          if (d === 0) throw new FormulaError('Division by zero');
          return toNumber(l, '/') / d;
        }
        case '=':
          return compare(l, r) === 0;
        case '<>':
          return compare(l, r) !== 0;
        case '<':
          return compare(l, r) < 0;
        case '>':
          return compare(l, r) > 0;
        case '<=':
          return compare(l, r) <= 0;
        case '>=':
          return compare(l, r) >= 0;
      }
      throw new FormulaError(`Unknown operator ${ast.op}`);
    }
    case 'call': {
      const args = ast.args;
      const n = (min: number, max = min) => {
        if (args.length < min || args.length > max) throw new FormulaError(`${ast.name}() takes ${min === max ? min : `${min} to ${max}`} argument(s)`);
      };
      switch (ast.name) {
        case 'IF':
          n(2, 3);
          return truthy(ev(args[0])) ? ev(args[1]) : args[2] ? ev(args[2]) : '';
        case 'IFS':
          if (args.length < 2 || args.length % 2) throw new FormulaError('IFS() takes pairs: condition, value, condition, value…');
          for (let i = 0; i < args.length; i += 2) if (truthy(ev(args[i]))) return ev(args[i + 1]);
          return '';
        case 'SWITCH': {
          // SWITCH(value, match1, result1, match2, result2, …, [default]): like Excel; blank when nothing matches
          if (args.length < 3) throw new FormulaError('SWITCH() takes a value, then pairs: match, result… and an optional default');
          const v = ev(args[0]);
          for (let i = 1; i + 1 < args.length; i += 2) if (compare(v, ev(args[i])) === 0) return ev(args[i + 1]);
          return args.length % 2 === 0 ? ev(args[args.length - 1]) : '';
        }
        case 'AND':
          if (!args.length) throw new FormulaError('AND() needs at least 1 argument');
          return args.every((a) => truthy(ev(a)));
        case 'OR':
          if (!args.length) throw new FormulaError('OR() needs at least 1 argument');
          return args.some((a) => truthy(ev(a)));
        case 'NOT':
          n(1);
          return !truthy(ev(args[0]));
        case 'ISBLANK':
          n(1);
          return toText(ev(args[0])).trim() === '';
        case 'ROUND': {
          n(1, 2);
          const digits = args[1] ? toNumber(ev(args[1]), 'ROUND') : 0;
          const f = 10 ** digits;
          return Math.round(toNumber(ev(args[0]), 'ROUND') * f) / f;
        }
        case 'ABS':
          n(1);
          return Math.abs(toNumber(ev(args[0]), 'ABS'));
        case 'UPPER':
          n(1);
          return toText(ev(args[0])).toUpperCase();
        case 'LOWER':
          n(1);
          return toText(ev(args[0])).toLowerCase();
      }
      throw new FormulaError(`Unknown function ${ast.name}()`);
    }
  }
}

// ---------- template scanner ----------

type Tag = 'b' | 'i' | 'u' | 'color';
type Formula = { src: string; offset: number; ast?: Ast; error?: string };
export type TemplateNode =
  { t: 'text'; v: string } | ({ t: 'expr' } & Formula) | { t: 'open'; tag: Tag; color?: string | Formula; raw: string } | { t: 'close'; tag: Tag };

function compileFormula(src: string, offset: number): Formula {
  try {
    return { src, offset, ast: parseFormula(src) };
  } catch (e) {
    return { src, offset, error: (e as Error).message };
  }
}

/** Reads a {formula} starting at template[i] === '{'; returns it and the index after the closing brace. */
function readFormula(template: string, i: number): { f: Formula; next: number } | null {
  let j = i + 1;
  let inStr = false;
  while (j < template.length) {
    const c = template[j];
    if (inStr) {
      if (c === '"') {
        if (template[j + 1] === '"') j++;
        else inStr = false;
      }
    } else if (c === '"') inStr = true;
    else if (c === '}') return { f: compileFormula(template.slice(i + 1, j), i + 1), next: j + 1 };
    j++;
  }
  return null;
}

const cache = new Map<string, TemplateNode[]>();

export function parseTemplate(template: string): TemplateNode[] {
  const hit = cache.get(template);
  if (hit) return hit;
  const nodes: TemplateNode[] = [];
  let text = '';
  const flush = () => {
    if (text) nodes.push({ t: 'text', v: text });
    text = '';
  };
  let i = 0;
  while (i < template.length) {
    const c = template[i];
    if (c === '\\' && i + 1 < template.length) {
      text += template[i + 1];
      i += 2;
      continue;
    }
    if (c === '{') {
      const r = readFormula(template, i);
      if (r) {
        flush();
        nodes.push({ t: 'expr', ...r.f });
        i = r.next;
        continue;
      }
      flush();
      nodes.push({ t: 'expr', src: template.slice(i + 1), offset: i + 1, error: 'Missing closing }' });
      break;
    }
    if (c === '[') {
      const close = /^\[\/(b|i|u|color)\]/i.exec(template.slice(i));
      if (close) {
        flush();
        nodes.push({ t: 'close', tag: close[1].toLowerCase() as Tag });
        i += close[0].length;
        continue;
      }
      const open = /^\[(b|i|u)\]/i.exec(template.slice(i));
      if (open) {
        flush();
        nodes.push({ t: 'open', tag: open[1].toLowerCase() as Tag, raw: open[0] });
        i += open[0].length;
        continue;
      }
      const color = /^\[color=/i.exec(template.slice(i));
      if (color) {
        const at = i + color[0].length;
        if (template[at] === '{') {
          const r = readFormula(template, at);
          if (r && template[r.next] === ']') {
            flush();
            nodes.push({ t: 'open', tag: 'color', color: r.f, raw: template.slice(i, r.next + 1) });
            i = r.next + 1;
            continue;
          }
        } else {
          const m = /^([^\]\s]+)\]/.exec(template.slice(at));
          if (m) {
            flush();
            nodes.push({ t: 'open', tag: 'color', color: m[1], raw: template.slice(i, at + m[0].length) });
            i = at + m[0].length;
            continue;
          }
        }
      }
    }
    text += c; // anything else (including "[draft]") is literal text
    i++;
  }
  flush();
  if (cache.size > 500) cache.clear();
  cache.set(template, nodes);
  return nodes;
}

// ---------- rendering, analysis, renaming ----------

type Style = Omit<Segment, 'text'>;

/** Renders a template to styled segments. Formula errors render as "#ERR" (validation reports the details). */
export function renderTemplateNodes(template: string, field: FieldResolver): Rich {
  const out: Rich = [];
  const stack: { tag: Tag; style: Style }[] = [];
  const style = (): Style => (stack.length ? stack[stack.length - 1].style : {});
  const push = (r: Rich) => {
    for (const s of r) if (s.text) out.push({ ...style(), ...stripUndefined(s), text: s.text });
  };
  const run = (f: Formula): XValue | null => {
    if (!f.ast) return null;
    try {
      return evaluate(f.ast, field);
    } catch {
      return null;
    }
  };
  for (const n of parseTemplate(template)) {
    if (n.t === 'text') push([{ text: n.v }]);
    else if (n.t === 'expr') {
      const v = run(n);
      push(v === null ? [{ text: '#ERR', color: COLORS.red }] : toRich(v));
    } else if (n.t === 'open') {
      const s = { ...style() };
      if (n.tag === 'b') s.bold = true;
      if (n.tag === 'i') s.italic = true;
      if (n.tag === 'u') s.underline = true;
      if (n.tag === 'color') {
        const v = typeof n.color === 'string' ? n.color : n.color && run(n.color);
        const c = v === null || v === undefined ? undefined : toColor(toText(v));
        if (c) s.color = c;
      }
      stack.push({ tag: n.tag, style: s });
    } else {
      const at = stack.map((x) => x.tag).lastIndexOf(n.tag);
      if (at >= 0) stack.length = at; // closes it (and anything left open inside it)
    }
  }
  // merge neighbours with the same style
  return out.reduce<Rich>((acc, s) => {
    const prev = acc[acc.length - 1];
    if (prev && prev.bold === s.bold && prev.italic === s.italic && prev.underline === s.underline && prev.color === s.color) prev.text += s.text;
    else acc.push({ ...s });
    return acc;
  }, []);
}

function stripUndefined(s: Segment): Partial<Segment> {
  return Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined));
}

/**
 * Checks a field key or path; returns why it can't be used, or null when it's fine. A list of keys is the simple
 * form: those keys and nothing else (no paths). See fieldPathChecker in template.ts for paths through references.
 */
export type FieldCheck = string[] | ((name: string) => string | null);

/**
 * Problems in a template: syntax errors, unknown fields or paths (see FieldCheck), unknown colours, unbalanced tags.
 * Also returns the field keys and paths it uses.
 */
export function analyzeTemplate(template: string, fieldCheck: FieldCheck): { errors: string[]; fields: string[] } {
  const errors: string[] = [];
  const fields = new Set<string>();
  const known = Array.isArray(fieldCheck) ? new Set(fieldCheck) : null;
  const problem = (name: string) => (known ? (known.has(name) ? null : `unknown field ${name}`) : (fieldCheck as (n: string) => string | null)(name));
  const check = (f: Formula) => {
    if (f.error) return errors.push(`{${f.src}}: ${f.error}`);
    for (const r of formulaRefs(f.ast!)) {
      if (['TRUE', 'FALSE'].includes(r.name.toUpperCase())) continue;
      const p = problem(r.name);
      if (p) errors.push(`{${f.src}}: ${p}`);
      else fields.add(r.name);
    }
  };
  const open: Tag[] = [];
  for (const n of parseTemplate(template)) {
    if (n.t === 'expr') check(n);
    else if (n.t === 'open') {
      open.push(n.tag);
      if (typeof n.color === 'string' && !toColor(n.color))
        errors.push(
          `${n.raw}: unknown colour (use ${Object.keys(COLORS)
            .filter((c) => c !== 'grey')
            .join(', ')} or #rrggbb)`,
        );
      else if (n.color && typeof n.color !== 'string') check(n.color);
    } else if (n.t === 'close') {
      const at = open.lastIndexOf(n.tag);
      if (at < 0) errors.push(`[/${n.tag}] has no matching [${n.tag}]`);
      else open.length = at;
    }
  }
  for (const t of open) errors.push(`[${t}] is not closed with [/${t}]`);
  return { errors, fields: [...fields] };
}

/** Field keys used in a template (for rename checks). */
export function templateFields(template: string): string[] {
  const out = new Set<string>();
  const add = (f: Formula) => f.ast && formulaRefs(f.ast).forEach((r) => out.add(r.name));
  for (const n of parseTemplate(template)) {
    if (n.t === 'expr') add(n);
    else if (n.t === 'open' && n.color && typeof n.color !== 'string') add(n.color);
  }
  return [...out];
}

/**
 * Renames field references inside formulas (never inside "text" or outside braces). Swaps work (one pass).
 * `renames` maps whole names, or is a function from a name or path to its new text (unchanged if the same).
 */
export function renameTemplateFields(template: string, renames: Map<string, string> | ((name: string) => string)): string {
  const rename = typeof renames === 'function' ? renames : (name: string) => renames.get(name) ?? name;
  if (typeof renames !== 'function' && !renames.size) return template;
  const edits: { start: number; end: number; text: string }[] = [];
  const collect = (f: Formula) => {
    if (!f.ast) return;
    for (const r of formulaRefs(f.ast)) {
      const to = rename(r.name);
      if (to !== r.name) edits.push({ start: f.offset + r.start, end: f.offset + r.end, text: to });
    }
  };
  for (const n of parseTemplate(template)) {
    if (n.t === 'expr') collect(n);
    else if (n.t === 'open' && n.color && typeof n.color !== 'string') collect(n.color);
  }
  let out = template;
  for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}
