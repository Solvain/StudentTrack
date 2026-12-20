import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { ADMIN_TOKEN_KEY, startSession } from '../../app/static/api.mjs';

test('the verified role determines the destination and clears the previous session', () => {
  const values = new Map([['studenttrack.token', 'old-student']]);
  globalThis.sessionStorage = {
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  try {
    assert.equal(startSession({ access_token: 'a', role: 'admin' }), '/admin');
    assert.deepEqual([...values], [[ADMIN_TOKEN_KEY, 'a']]);
    assert.throws(() => startSession({ access_token: 'invalid', role: 'other' }));
    assert.deepEqual([...values], [[ADMIN_TOKEN_KEY, 'a']]);
    assert.equal(startSession({ access_token: 's', role: 'student' }), '/');
    assert.deepEqual([...values], [['studenttrack.token', 's']]);
  } finally {
    delete globalThis.sessionStorage;
  }
});

test('both roles use the login page, not an admin-specific form', async () => {
  const loadPage = (page) => readFile(new URL(`../../app/static/${page}.html`, import.meta.url), 'utf8');
  const login = await loadPage('login');
  const admin = await loadPage('admin');
  assert.match(login, /<form id="login-form"/);
  assert.match(login, /<form id="register-form"/);
  assert.doesNotMatch(login, /name="role"/);
  assert.doesNotMatch(admin, /<input[^>]*type="password"/);
});
