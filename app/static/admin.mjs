import { rosterGroups, shownStudents } from './admin-roster.mjs';

const tokenKey = 'studenttrack.adminToken';
const loginPanel = document.querySelector('#admin-login');
const loginForm = document.querySelector('#admin-login-form');
const roster = document.querySelector('#admin-roster');
const list = document.querySelector('#admin-students');
const message = document.querySelector('#admin-message');
const count = document.querySelector('#admin-count');
const groupFilter = document.querySelector('#admin-group-filter');
const surnameOrder = document.querySelector('#admin-surname-order');
const empty = document.querySelector('#admin-empty');
const rows = new Map();

class AdminError extends Error {
  constructor(status) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

async function api(path, { method = 'GET', data, authenticate = true } = {}) {
  const headers = { Accept: 'application/json' };
  const token = sessionStorage.getItem(tokenKey);
  if (authenticate && token) headers.Authorization = `Bearer ${token}`;
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`/api${path}`, {
    method, headers, body: data === undefined ? undefined : JSON.stringify(data),
  });
  if (!response.ok) throw new AdminError(response.status);
  return response.status === 204 ? null : response.json();
}

function showMessage(text, error = false) {
  message.textContent = text;
  message.classList.toggle('form-error', error);
}

function showLogin(text = '', error = false) {
  sessionStorage.removeItem(tokenKey);
  rows.clear();
  list.replaceChildren();
  groupFilter.value = '';
  surnameOrder.value = 'asc';
  roster.hidden = true;
  loginPanel.hidden = false;
  showMessage(text, error);
}

function reportError(error) {
  if (error.status === 401) {
    showLogin('Сеанс завершився. Увійдіть ще раз.', true);
  } else if (error.status === 409) {
    showMessage('Видалити можна лише відрахованого студента.', true);
  } else if (error.status === 404) {
    showMessage('Запис не знайдено. Оновіть сторінку.', true);
  } else if (error.status === 422) {
    showMessage('Перевірте ім’я, прізвище, групу та статус.', true);
  } else {
    showMessage('Не вдалося виконати дію. Спробуйте ще раз.', true);
  }
}

function renderRoster({ refreshGroups = false } = {}) {
  const students = [...rows.values()].map(({ student }) => student);
  if (refreshGroups) {
    const selection = groupFilter.value;
    const groups = rosterGroups(students);
    groupFilter.replaceChildren(
      new Option('Усі групи', ''),
      new Option('Без групи', 'ungrouped'),
      ...groups.map((group) => new Option(group, 'group:' + group)),
    );
    groupFilter.value = [...groupFilter.options].some(({ value }) => value === selection)
      ? selection : '';
  }
  const visible = shownStudents(students, groupFilter.value, surnameOrder.value);
  list.replaceChildren(...visible.map(({ id }) => rows.get(id).element));
  count.textContent = `(${visible.length} із ${students.length})`;
  empty.hidden = visible.length > 0;
  empty.textContent = students.length ? 'За цим фільтром студентів немає.' : 'Поки немає студентів.';
}

function studentRow(student) {
  const element = document.querySelector('#student-row').content.firstElementChild.cloneNode(true);
  const form = element.querySelector('form');
  form.id = `admin-student-form-${student.id}`;
  const saveButton = form.querySelector('[type="submit"]');
  const deleteButton = element.querySelector('.adm-delete');
  const fields = Object.fromEntries([...element.querySelectorAll('input, select')].map((field) => {
    field.setAttribute('form', form.id);
    return [field.name, field];
  }));
  const entry = { student, element };
  let busy = false;

  function sync() {
    element.querySelector('.adm-student-login').textContent = student.username ?? 'Логін не налаштовано';
    fields.display_name.value = student.display_name;
    fields.surname.value = student.surname ?? '';
    fields.group_name.value = student.group_name ?? '';
    fields.status.value = student.status;
    updateControls();
  }

  function updateControls() {
    for (const field of Object.values(fields)) field.disabled = busy;
    saveButton.disabled = busy;
    deleteButton.disabled = busy || student.status !== 'expelled';
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    const data = Object.fromEntries(new FormData(form));
    data.surname = data.surname.trim() || null;
    data.group_name = data.group_name.trim() || null;
    busy = true;
    updateControls();
    showMessage('');
    try {
      const updated = await api(`/admin/students/${student.id}`, { method: 'PATCH', data });
      if (rows.get(student.id) !== entry) return;
      student = entry.student = updated;
      sync();
      renderRoster({ refreshGroups: true });
      showMessage('Зміни збережено.');
    } catch (error) {
      if (rows.get(student.id) === entry) reportError(error);
    } finally {
      busy = false;
      updateControls();
    }
  });

  deleteButton.addEventListener('click', async () => {
    if (busy || student.status !== 'expelled') return;
    if (!window.confirm(`Видалити «${student.display_name}» разом з усіма оцінками та семестрами? Дію не можна скасувати.`)) return;
    busy = true;
    updateControls();
    showMessage('');
    try {
      await api(`/admin/students/${student.id}`, { method: 'DELETE' });
      if (rows.get(student.id) !== entry) return;
      rows.delete(student.id);
      renderRoster({ refreshGroups: true });
      showMessage('Студента видалено.');
    } catch (error) {
      if (rows.get(student.id) === entry) reportError(error);
    } finally {
      busy = false;
      updateControls();
    }
  });

  sync();
  return entry;
}

async function loadRoster() {
  const students = await api('/admin/students');
  rows.clear();
  for (const student of students) rows.set(student.id, studentRow(student));
  renderRoster({ refreshGroups: true });
  loginPanel.hidden = true;
  roster.hidden = false;
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = loginForm.querySelector('button');
  button.disabled = true;
  showMessage('');
  try {
    const data = Object.fromEntries(new FormData(loginForm));
    const { access_token } = await api('/auth/admin-login', {
      method: 'POST', data, authenticate: false,
    });
    sessionStorage.setItem(tokenKey, access_token);
    loginForm.reset();
    await loadRoster();
  } catch (error) {
    showLogin(error.status === 401 ? 'Неправильний логін або пароль.' : 'Не вдалося увійти.', true);
  } finally {
    button.disabled = false;
  }
});

groupFilter.addEventListener('change', () => renderRoster());
surnameOrder.addEventListener('change', () => renderRoster());

document.querySelector('#admin-logout').addEventListener('click', () => showLogin());

if (sessionStorage.getItem(tokenKey)) {
  loadRoster().catch((error) => {
    if (error.status === 401) reportError(error);
    else showLogin('Не вдалося завантажити список студентів.', true);
  });
}
