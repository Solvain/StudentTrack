const collator = new Intl.Collator('uk', { sensitivity: 'base', numeric: true });

export function rosterGroups(students) {
  return [...new Set(students.map((student) => student.group_name).filter(Boolean))]
    .sort(collator.compare);
}

export function shownStudents(students, groupFilter = '', surnameOrder = 'asc') {
  return students.filter((student) => {
    if (groupFilter === '') return true;
    if (groupFilter === 'ungrouped') return student.group_name == null;
    return student.group_name != null && 'group:' + student.group_name === groupFilter;
  }).sort((left, right) => {
    if (!left.surname && right.surname) return 1;
    if (left.surname && !right.surname) return -1;
    const comparison = collator.compare(left.surname ?? '', right.surname ?? '');
    return (surnameOrder === 'desc' ? -comparison : comparison)
      || collator.compare(left.display_name, right.display_name)
      || left.id - right.id;
  });
}
