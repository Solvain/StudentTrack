import assert from 'node:assert/strict';
import test from 'node:test';
import { rosterGroups, shownStudents } from '../../app/static/admin-roster.mjs';

const students = [
  { id: 1, surname: 'Шевченко', display_name: 'Олена', group_name: 'П-24' },
  { id: 2, surname: 'Бондар', display_name: 'Ірина', group_name: 'ІПЗ-25' },
  { id: 3, surname: null, display_name: 'Іван', group_name: null },
  { id: 4, surname: 'Коваленко', display_name: 'Марія', group_name: 'П-24' },
];
const ids = (rows) => rows.map(({ id }) => id);

test('lists each assigned group once', () => {
  assert.deepEqual(rosterGroups(students), ['ІПЗ-25', 'П-24']);
});

test('filters by group and handles students without a group separately', () => {
  assert.deepEqual(ids(shownStudents(students, 'group:П-24')), [4, 1]);
  assert.deepEqual(ids(shownStudents(students, 'ungrouped')), [3]);
  assert.deepEqual(shownStudents(students, 'group:П-25'), []);
});

test('sorts Ukrainian surnames both ways and keeps blank surnames last', () => {
  assert.deepEqual(ids(shownStudents(students)), [2, 4, 1, 3]);
  assert.deepEqual(ids(shownStudents(students, '', 'desc')), [1, 4, 2, 3]);
  assert.deepEqual(ids(students), [1, 2, 3, 4]);
});
