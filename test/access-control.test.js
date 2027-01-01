process.env.JWT_SECRET = 'test-secret';
delete process.env.MONGODB;

const { test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

// Fail right away instead of waiting for a connection
mongoose.set('bufferCommands', false);

const twilioPath = require.resolve('../services/twilioService');
require.cache[twilioPath] = { id: twilioPath, filename: twilioPath, loaded: true, exports: { sendOtp: async () => {} } };

const User = require('../models/user.model');
const Role = require('../models/role.model');

const id = () => new mongoose.Types.ObjectId();
const roles = { USER_ROLE: id(), ADMIN_ROLE: id(), SUPER_ROLE: id() };
const roleName = (roleId) => Object.keys(roles).find((name) => String(roles[name]) === String(roleId));
const makeUser = (role, phone) => new User({ name: role, email: `${phone}@test.com`, phone, password: 'x', role: roles[role], status: true });
const regular = makeUser('USER_ROLE', '1');
const other = makeUser('USER_ROLE', '2');
const admin = makeUser('ADMIN_ROLE', '3');
const users = [regular, other, admin];

const query = (value, populated = value) => ({
  populate: async () => populated,
  then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
});

let server, base, updated;

const request = async (method, path, { user, body, headers = {} } = {}) => {
  if (user) headers.authorization = `Bearer ${jwt.sign({ _id: user.id }, process.env.JWT_SECRET)}`;
  if (body) headers['content-type'] = 'application/json';
  const res = await fetch(base + path, { signal: AbortSignal.timeout(5000), method, headers, body: body && JSON.stringify(body) });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json };
};

before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/auth', require('../routes/auth.routes'));
  app.use('/api/users', require('../routes/users.routes'));
  app.use('/api/roles', require('../routes/roles.routes'));
  app.use('/api/modules', require('../routes/modules.routes'));
  app.use('/api/permissions', require('../routes/permissions.routes'));
  app.use('/api/profiles', require('../routes/module_permission_role.routes'));
  app.use('/api/catalogs', require('../routes/catalogs.routes'));
  app.use('/api/search', require('../routes/search.routes'));
  app.use('/api/configurations', require('../routes/configuration.routes'));
  app.use('/api/payments', require('../routes/payments.routes'));
  app.use('/api/countries', require('../routes/countries.routes'));
  app.use('/api/legal', require('../routes/legal_documents.routes'));
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

beforeEach(() => {
  mock.restoreAll();
  updated = undefined;
  mock.method(console, 'log', () => {});
  mock.method(console, 'error', () => {});
  mock.method(mongoose.Query.prototype, 'exec', async () => []);
  mock.method(User, 'findById', (userId) => {
    const user = users.find((u) => u.id === String(userId)) || null;
    return query(user, user && { _id: user._id, role: { _id: user.role, name: roleName(user.role) } });
  });
  mock.method(User, 'findOne', async () => null);
  mock.method(User, 'findByIdAndUpdate', (userId, update) => { updated = update; return query(update); });
  mock.method(Role, 'findById', async (roleId) => (roleName(roleId) ? { _id: roleId, name: roleName(roleId) } : null));
  mock.method(Role, 'findOne', async ({ name }) => ({ _id: roles[name], name }));
  mock.method(mongoose, 'startSession', async () => ({
    startTransaction() {}, async commitTransaction() {}, async abortTransaction() {}, endSession() {},
  }));
});

const anyId = String(id());
const adminOnly = [
  ['GET', '/api/users'], ['GET', `/api/users/${other.id}`], ['POST', '/api/users'], ['PUT', `/api/users/${other.id}`],
  ['GET', '/api/roles'], ['GET', `/api/roles/${anyId}`], ['POST', '/api/roles'], ['PUT', `/api/roles/${anyId}`],
  ['POST', '/api/modules'], ['PUT', `/api/modules/${anyId}`], ['DELETE', `/api/modules/${anyId}`],
  ['GET', '/api/permissions'], ['POST', '/api/permissions'], ['PUT', `/api/permissions/${anyId}`],
  ['GET', '/api/profiles'], ['GET', `/api/profiles/${anyId}`], ['GET', `/api/profiles/${anyId}/${anyId}`],
  ['POST', '/api/profiles'], ['PUT', `/api/profiles/${anyId}`],
  ['GET', '/api/catalogs/users'], ['GET', `/api/catalogs/user-info/${other.id}`], ['GET', `/api/catalogs/user-dashboard/${other.id}`],
  ['GET', '/api/search/users/a'], ['POST', '/api/search/users'],
  ['PUT', '/api/configurations'], ['GET', '/api/payments/export'],
  ['POST', '/api/legal'], ['PUT', `/api/legal/${anyId}`], ['PATCH', `/api/legal/${anyId}/activate`],
  ['PATCH', `/api/legal/${anyId}/deactivate`], ['DELETE', `/api/legal/${anyId}`],
];

for (const [method, path] of adminOnly) {
  const body = method === 'GET' ? undefined : {};
  test(`${method} ${path.replace(/[a-f0-9]{24}/g, ':id')} is admin only`, async () => {
    assert.equal((await request(method, path, { body, headers: { 'x-token': 'anything' } })).status, 401);
    assert.equal((await request(method, path, { body, user: regular })).status, 403);
  });
}

test('admins pass the role guards', async () => {
  for (const [method, path] of adminOnly.filter(([m, p]) => !(m === 'POST' && p === '/api/users'))) {
    const { status } = await request(method, path, { body: method === 'GET' ? undefined : {}, user: admin });
    assert.ok(![401, 403].includes(status), `${method} ${path} returned ${status}`);
  }
});

test('catalogs reject a made-up guest token', async () => {
  for (const name of ['roles', 'categories', 'payment-methods', 'payment-status']) {
    assert.equal((await request('GET', `/api/catalogs/${name}`, { headers: { 'x-token': 'anything' } })).status, 401);
  }
});

test('catalogs only expose the name of the creator', async () => {
  const populated = [];
  mock.method(mongoose.Query.prototype, 'populate', function (...args) { populated.push(args); return this; });
  for (const name of ['payment-methods', 'payment-status']) {
    assert.equal((await request('GET', `/api/catalogs/${name}`, { user: regular })).status, 200);
  }
  assert.deepEqual(populated, [['creator', ['name']], ['creator', ['name']]]);
});

test('sending your own _id does not bypass permissions', async () => {
  const body = { _id: regular.id, name: 'x', email: 'x@test.com', password: '123456', role: roles.ADMIN_ROLE };
  assert.equal((await request('POST', '/api/users', { user: regular, body })).status, 403);
  assert.equal((await request('POST', '/api/countries', { user: regular, body })).status, 403);
});

test('a user can edit their own profile but not their role or status', async () => {
  const body = { name: 'New', phone: '9', role: String(roles.ADMIN_ROLE), status: false, deleted: true, phoneVerificationCode: '000000' };
  const { status } = await request('PUT', `/api/users/${regular.id}`, { user: regular, body });
  assert.equal(status, 200);
  assert.deepEqual(updated, { name: 'New', phone: '9' });
});

test('an admin can change a role', async () => {
  const { status } = await request('PUT', `/api/users/${other.id}`, { user: admin, body: { role: { _id: String(roles.ADMIN_ROLE) } } });
  assert.equal(status, 200);
  assert.equal(updated.role, String(roles.ADMIN_ROLE));
});

test('signup ignores the requested role', async () => {
  let saved;
  mock.method(User.prototype, 'save', async function () { saved = this; });
  const body = { name: 'x', phone: '+529991234567', password: '123456', role: String(roles.ADMIN_ROLE) };
  const { status } = await request('POST', '/auth/signup', { body });
  assert.equal(status, 201);
  assert.equal(String(saved.role), String(roles.USER_ROLE));
});

test('user JSON never includes the OTP', () => {
  const json = new User({ name: 'x', phoneVerificationCode: '123456', phoneVerificationCodeExpiresAt: new Date() }).toJSON();
  assert.ok(!('phoneVerificationCode' in json) && !('phoneVerificationCodeExpiresAt' in json) && !('password' in json));
});
