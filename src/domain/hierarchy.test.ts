import { describe, expect, it } from 'vitest';
import { buildHierarchy, findHierarchy, parentRowKeys, visibleRows } from './hierarchy';
import { children, dataset, dimension, HIERARCHY, items, record, text } from '../test/builders';

//   A ─┬─ B ─┬─ D      D has two parents, so it shows twice: /A/B/D and /A/C/D
//      │     └─ E
//      └─ C ─── D
//   F
const dim = dimension('Node', [text('Code', { isKey: true }), children('Node')]);
const node = (code: string, kids: string[] = []) => record(dim, code, { Code: code, Children: items(...kids) });
const data = dataset([dim], [node('A', ['B', 'C']), node('B', ['D', 'E']), node('C', ['D']), node('D'), node('E'), node('F')]);
const roots = buildHierarchy(data, dim.id, findHierarchy(dim, HIERARCHY)!);
const lines = (collapsed: string[]) => visibleRows(roots, new Set(collapsed)).map((r) => `${r.depth}:${r.key}`);

describe('tree rows (what the Hierarchy page renders)', () => {
  it('lists every node in tree order with its depth; a shared child appears under each parent', () => {
    expect(lines([])).toEqual(['0:/A', '1:/A/B', '2:/A/B/D', '2:/A/B/E', '1:/A/C', '2:/A/C/D', '0:/F']);
  });

  it('a collapsed row hides what is below it, only at that place in the tree', () => {
    expect(lines(['/A/B'])).toEqual(['0:/A', '1:/A/B', '1:/A/C', '2:/A/C/D', '0:/F']);
    expect(lines(['/A'])).toEqual(['0:/A', '0:/F']);
  });

  it('"Collapse all" collapses exactly the rows that have children', () => {
    const keys = parentRowKeys(roots);
    expect(keys).toEqual(['/A', '/A/B', '/A/C']);
    expect(lines(keys)).toEqual(['0:/A', '0:/F']);
  });
});
