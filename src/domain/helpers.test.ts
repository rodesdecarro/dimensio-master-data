import { describe, expect, it } from 'vitest';
import { attribute, deepEqual } from './types';
import { sortUsers } from './users';

describe('attribute()', () => {
  it('fills the defaults: label = key, a key is required (unique through the key rule), no constraints', () => {
    expect(attribute({ id: 'a', key: 'Name', dataType: 'string', order: 1 })).toEqual({
      id: 'a',
      key: 'Name',
      label: 'Name',
      dataType: 'string',
      order: 1,
      required: false,
      unique: false,
      isKey: false,
      constraints: {},
    });
    expect(attribute({ id: 'b', key: 'Code', dataType: 'string', order: 1, isKey: true })).toMatchObject({ required: true, unique: false, isKey: true });
    expect(attribute({ id: 'c', key: 'X', label: 'Ex', dataType: 'integer', order: 2, required: true, constraints: { min: 1 } })).toMatchObject({
      label: 'Ex',
      required: true,
      unique: false,
      constraints: { min: 1 },
    });
  });
});

describe('deepEqual', () => {
  it('compares plain data structurally, ignoring key order and undefined properties', () => {
    expect(deepEqual({ a: 1, b: [1, { c: 'x' }] }, { b: [1, { c: 'x' }], a: 1 })).toBe(true);
    expect(deepEqual({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(deepEqual([1, 2], [2, 1])).toBe(false);
    expect(deepEqual({ a: 1 }, { a: '1' })).toBe(false);
    expect(deepEqual(null, {})).toBe(false);
    expect(deepEqual([], {})).toBe(false);
  });
});

describe('sortUsers', () => {
  it('lists admins, then editors, then viewers, by name', () => {
    const users = [
      { id: '1', name: 'Zoe', role: 'viewer' as const },
      { id: '2', name: 'Bob', role: 'admin' as const },
      { id: '3', name: 'Al', role: 'editor' as const },
      { id: '4', name: 'Ann', role: 'admin' as const },
    ];
    expect(sortUsers(users).map((u) => u.name)).toEqual(['Ann', 'Bob', 'Al', 'Zoe']);
  });
});
