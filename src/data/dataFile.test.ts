import { describe, expect, it } from 'vitest';
import { configurationProblems } from '../domain/integrity';
import { parseDataFile } from './dataFile';
import { testData } from './testFixture';

const file = (data: unknown) => JSON.stringify(data);

describe('importing a data file', () => {
  it('accepts an export of this app, unchanged', () => {
    expect(parseDataFile(file({ dimensions: [], records: [] }))).toEqual({ dimensions: [], records: [] });
    expect(parseDataFile(file(testData))).toEqual(testData);
    expect(configurationProblems(testData)).toEqual([]);
  });

  it('rejects anything else with a readable message', () => {
    expect(() => parseDataFile('{ not json')).toThrow('not valid JSON');
    expect(() => parseDataFile('null')).toThrow('Expected an export of this app');
    expect(() => parseDataFile('[]')).toThrow('Expected an export of this app');
    expect(() => parseDataFile(file({ dimensions: [] }))).toThrow('Expected an export of this app');
  });

  it('refuses a file whose structure would break the screens, saying what and where', () => {
    const broken = {
      dimensions: [
        { id: 'd1', key: 'Entity', attributes: null },
        {
          id: 'd2',
          key: 'Account',
          attributes: [
            { id: 'a1', key: 'Code', dataType: 'text' },
            { id: 'a2', key: 'Parent', dataType: 'reference' },
          ],
        },
      ],
      records: [
        { id: 'r1', dimensionId: 'd9', values: {} },
        { id: 'r1', dimensionId: 'd1' },
      ],
    };
    expect(() => parseDataFile(file(broken))).toThrow(
      [
        'The file has 6 problem(s):',
        '• Dimension "Entity" has no attributes list.',
        '• Dimension "Account" › Code has an unknown type "text".',
        '• Dimension "Account" › Parent is a Reference without the dimension it points to.',
        '• Record "r1" belongs to dimension "d9", which isn\'t in the file.',
        '• Record "r1" has no values.',
        '• Record id "r1" is used twice.',
      ].join('\n'),
    );
  });

  it('fills in optional parts a hand-made file may leave out', () => {
    const minimal = { dimensions: [{ id: 'd1', key: 'Region', attributes: [{ id: 'a1', key: 'Code', dataType: 'string' }] }], records: [] };
    expect(parseDataFile(file(minimal)).dimensions[0]).toEqual({
      id: 'd1',
      key: 'Region',
      label: 'Region',
      description: '',
      displayTemplate: '',
      attributes: [{ id: 'a1', key: 'Code', label: 'Code', dataType: 'string', required: false, unique: false, isKey: false, constraints: {}, order: 1 }],
    });
  });

  it('lists configuration problems without refusing the file (they can be fixed in Configuration)', () => {
    const data = parseDataFile(
      file({ dimensions: [{ id: 'd1', key: 'Region', displayTemplate: '{Nope}', attributes: [{ id: 'a1', key: 'Code', dataType: 'string' }] }], records: [] }),
    );
    expect(configurationProblems(data)).toEqual(['Region: Display template: {Nope}: unknown field Nope']);
  });
});
