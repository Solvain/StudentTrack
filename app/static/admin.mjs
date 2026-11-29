const tokenKey = 'studenttrack.adminToken';
const loginPanel = document.querySelector('#admin-login');
const loginForm = document.querySelector('#admin-login-form');
const roster = document.querySelector('#admin-roster');
const list = document.querySelector('#admin-students');
const message = document.querySelector('#admin-message');
const count = document.querySelector('#admin-count');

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
  list.replaceChildren();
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
    showMessage('Перевірте ім’я, прізвище та статус.', true);
  } else {
    showMessage('Не вдалося виконати дію. Спробуйте ще раз.', true);
  }
}

function refreshCount() {
  count.textContent = `(${list.children.length})`;
  if (!list.children.length) {
    const empty = document.createElement('p');
    empty.textContent = 'Поки немає студентів.';
    list.append(empty);
  }
}

function studentCard(student) {
  const card = document.querySelector('#student-card').content.firstElementChild.cloneNode(true);
  const form = card.querySelector('form');
  const saveButton = form.querySelector('[type="submit"]');
  const deleteButton = card.querySelector('.adm-delete');
  const fields = getFields(form);
  let busy = false;

  function sync() {
    card.querySelector('.adm-student-name').textContent = student.display_name;
    card.querySelector('.adm-student-login').textContent = student.username ?? 'Логін не налаштовано';
    fields.display_name.value = student.display_name;
    fields.surname.value = student.surname ?? '';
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
    busy = true;
    updateControls();
    showMessage('');
    try {
      student = await api(`/admin/students/${student.id}`, { method: 'PATCH', data });
      sync();
      showMessage('Зміни збережено.');
    } catch (error) {
      reportError(error);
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
      card.remove();
      refreshCount();
      showMessage('Студента видалено.');
    } catch (error) {
      reportError(error);
    } finally {
      busy = false;
      updateControls();
    }
  });

  sync();
  return card;
}

function getFields(form) {
  return Object.fromEntries(
    ['display_name', 'surname', 'status'].map((name) => [name, form.elements.namedItem(name)]),
  );
}

async function loadRoster() {
  const students = await api('/admin/students');
  list.replaceChildren(...students.map(studentCard));
  refreshCount();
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

document.querySelector('#admin-logout').addEventListener('click', () => showLogin());

if (sessionStorage.getItem(tokenKey)) {
  loadRoster().catch((error) => {
    if (error.status === 401) reportError(error);
    else showLogin('Не вдалося завантажити список студентів.', true);
  });
}
