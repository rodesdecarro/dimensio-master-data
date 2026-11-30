import { describe, expect, it } from 'vitest';
import { analyzeTemplate, COLORS, plainText, renameTemplateFields, renderTemplateNodes, type XValue } from './templateLang';

const fields = (values: Record<string, XValue>) => (k: string) => values[k];
const render = (t: string, values: Record<string, XValue> = {}) => renderTemplateNodes(t, fields(values));
const text = (t: string, values: Record<string, XValue> = {}) => plainText(render(t, values));

const SIGN = '{IF(Multiplier = 1, "(+)", IF(Multiplier = -1, "(-)", "(x" & Multiplier & ")"))} {Child_Account}';

describe('template language: formulas', () => {
  it('keeps simple field templates working', () => {
    expect(text('{Alias} ({ID})', { Alias: 'Holding', ID: 1 })).toBe('Holding (1)');
  });
  it("renders the user's multiplier rule", () => {
    const acc = { rich: [{ text: '4000 Revenue' }] };
    expect(text(SIGN, { Multiplier: 1, Child_Account: acc })).toBe('(+) 4000 Revenue');
    expect(text(SIGN, { Multiplier: -1, Child_Account: acc })).toBe('(-) 4000 Revenue');
    expect(text(SIGN, { Multiplier: 0.7, Child_Account: acc })).toBe('(x0.7) 4000 Revenue');
  });
  it('supports IFS, AND/OR/NOT, ISBLANK, arithmetic, ROUND, UPPER, case-insensitive functions and ";"', () => {
    const t = '{IFS(X > 10, "big", X > 0, "small", TRUE, "none")}';
    expect([text(t, { X: 11 }), text(t, { X: 1 }), text(t, { X: -1 })]).toEqual(['big', 'small', 'none']);
    expect(text('{AND(A, NOT(B)) & "/" & OR(B, B)}', { A: true, B: false })).toBe('TRUE/FALSE');
    expect(text('{IF(ISBLANK(S), "-", S)}', { S: '' })).toBe('-');
    expect(text('{ROUND(X * 100, 1)}%', { X: 0.12345 })).toBe('12.3%');
    expect(text('{upper(Name)}', { Name: 'ab' })).toBe('AB');
    expect(text('{IF(X = 1; "one"; "other")}', { X: 1 })).toBe('one');
    expect(text('{IF(Code = "abc", "same")}', { Code: 'ABC' })).toBe('same'); // text comparison ignores case, like Excel
  });
  it('shows #ERR for runtime errors', () => {
    expect(text('{X / 0}', { X: 1 })).toBe('#ERR');
    expect(text('{X + 1}', { X: 'abc' })).toBe('#ERR');
  });
});

describe('template language: formatting', () => {
  it('renders bold, italic, underline and colours, merging neighbours', () => {
    expect(render('[b]{Code}[/b] [i]{Name}[/i] [color=gray]x[/color][u]y[/u]', { Code: '4000', Name: 'Revenue' })).toEqual([
      { text: '4000', bold: true },
      { text: ' ' },
      { text: 'Revenue', italic: true },
      { text: ' ' },
      { text: 'x', color: COLORS.gray },
      { text: 'y', underline: true },
    ]);
  });
  it('nests styles and keeps formatting coming from referenced templates', () => {
    const ref = { rich: [{ text: '4000', bold: true }, { text: ' Revenue' }] };
    expect(render('[color=red]{Acc}[/color]', { Acc: ref })).toEqual([
      { text: '4000', bold: true, color: COLORS.red },
      { text: ' Revenue', color: COLORS.red },
    ]);
  });
  it('supports a formula as colour (conditional formatting) and #hex', () => {
    const t = '[color={IF(M < 0, "red", "green")}]{M}[/color]';
    expect(render(t, { M: -1 })).toEqual([{ text: '-1', color: COLORS.red }]);
    expect(render(t, { M: 1 })).toEqual([{ text: '1', color: COLORS.green }]);
    expect(render('[color=#ff8800]x[/color]')).toEqual([{ text: 'x', color: '#ff8800' }]);
  });
  it('never treats field values as markup (no injection)', () => {
    expect(render('{Name}', { Name: '[b]<script>alert(1)</script>{X}' })).toEqual([{ text: '[b]<script>alert(1)</script>{X}' }]);
  });
  it('keeps unknown brackets and escaped characters literal', () => {
    expect(text('[draft] \\{not a field\\} \\[b]', {})).toBe('[draft] {not a field} [b]');
  });
});

describe('template language: checks and renames', () => {
  it('reports syntax errors, unknown fields/functions/colours and unbalanced tags', () => {
    const errors = (t: string) => analyzeTemplate(t, ['A', 'B']).errors;
    expect(errors('{A} [b]{B}[/b] {IF(A = 1, "x", B)}')).toEqual([]);
    expect(errors('{Nope}')).toEqual(['{Nope}: unknown field Nope']);
    expect(errors('{FOO(A)}')[0]).toMatch(/Unknown function FOO/);
    expect(errors('{IF(A = 1, "x"}')[0]).toMatch(/Expected "\)"/);
    expect(errors('{A')[0]).toMatch(/Missing closing \}/);
    expect(errors('{"open}')[0]).toMatch(/Missing closing \}/);
    expect(errors('[color=pink]x[/color]')[0]).toMatch(/unknown colour/);
    expect(errors('[b]x')).toEqual(['[b] is not closed with [/b]']);
    expect(errors('x[/i]')).toEqual(['[/i] has no matching [i]']);
  });
  it('renames fields inside formulas and colour formulas, but not inside text', () => {
    const t = '[color={IF(M < 0, "red", "M")}]{IF(M = 1, "M", M & Code)}[/color] M {Code}';
    expect(renameTemplateFields(t, new Map([['M', 'Multiplier']]))).toBe(
      '[color={IF(Multiplier < 0, "red", "M")}]{IF(Multiplier = 1, "M", Multiplier & Code)}[/color] M {Code}',
    );
    expect(
      renameTemplateFields(
        '{A} {B}',
        new Map([
          ['A', 'B'],
          ['B', 'A'],
        ]),
      ),
    ).toBe('{B} {A}');
  });
});
