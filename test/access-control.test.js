process.env.JWT_SECRET = 'test-secret';
process.env.OPENAI_API_KEY = 'test-key';
delete process.env.MONGODB;

const { test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

// Fail right away instead of waiting for a connection
mongoose.set('bufferCommands', false);

const emailPath = require.resolve('../helpers/information-email.helper');
require.cache[emailPath] = { id: emailPath, filename: emailPath, loaded: true, exports: { sendInfoEmail: async () => {} } };

const twilioPath = require.resolve('../services/twilioService');
require.cache[twilioPath] = { id: twilioPath, filename: twilioPath, loaded: true, exports: { sendOtp: async () => {} } };

const User = require('../models/user.model');
const Role = require('../models/role.model');
const Payment = require('../models/payment.model');
const PaymentStatus = require('../models/payment_status.model');

const id = () => new mongoose.Types.ObjectId();
const roles = { USER_ROLE: id(), ADMIN_ROLE: id(), SUPER_ROLE: id() };
const roleName = (roleId) => Object.keys(roles).find((name) => String(roles[name]) === String(roleId));
const Conversation = require('../models/conversation.model');
const LegalDocument = require('../models/legal_document.model');
const configService = require('../services/configurationService');

const makeUser = (role, phone) => new User({ name: role, email: `${phone}@test.com`, phone, password: 'x', role: roles[role], status: true });
const regular = makeUser('USER_ROLE', '1');
const other = makeUser('USER_ROLE', '2');
const admin = makeUser('ADMIN_ROLE', '3');
const users = [regular, other, admin];

const query = (value, populated = value) => ({
  populate: async () => populated,
  then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
});

let server, base, updated, updateFilter;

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
  app.use('/api/email', require('../routes/email.routes'));
  app.use('/api/chat', require('../routes/chat.routes'));
  app.use('/api/upload', require('../routes/uploads.routes'));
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
    return query(user, user && { _id: user._id, status: user.status, deleted: user.deleted, role: { _id: user.role, name: roleName(user.role) } });
  });
  mock.method(User, 'findOne', async () => null);
  mock.method(User, 'findOneAndUpdate', (filter, update) => { updated = update; updateFilter = filter; return query(update); });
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
  ['PUT', '/api/configurations'], ['POST', '/api/email/notification'], ['GET', '/api/payments/export'],
  ['GET', '/api/configurations/all'], ['GET', '/api/legal'], ['GET', `/api/legal/admin/${anyId}`],
  ['GET', `/api/chat/user/${other.id}`],
  ['PUT', `/api/upload/users/${other.id}`], ['PUT', `/api/upload/cloud/users/${other.id}`],
  ['PUT', `/api/upload/modules/${anyId}`], ['PUT', `/api/upload/cloud/modules/${anyId}`],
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
  assert.deepEqual(updated, { name: 'New' });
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

test('chat, uploads and payment methods need a login', async () => {
  for (const [method, path] of [['POST', '/api/chat/message'], ['GET', '/api/chat/x'], ['GET', '/api/payments/payment-methods'], ['DELETE', '/api/chat/reset/x'], ['POST', '/api/upload'], ['POST', '/api/upload/cloud/chat']]) {
    assert.equal((await request(method, path, { body: method === 'GET' ? undefined : {} })).status, 401, path);
  }
});

test('users can replace their own picture', async () => {
  // 404: past the guards, no file attached
  assert.equal((await request('PUT', `/api/upload/cloud/users/${regular.id}`, { user: regular, body: {} })).status, 404);
});

test('conversations are looked up by owner', async () => {
  const filters = [];
  mock.method(Conversation, 'findOne', async (filter) => { filters.push(filter); return null; });
  mock.method(configService, 'getChatLimits', async () => ({ maxUserMessagesPerDay: 100 }));
  assert.equal((await request('GET', '/api/chat/abc', { user: regular })).status, 404);
  assert.equal((await request('DELETE', '/api/chat/reset/abc', { user: regular })).status, 404);
  assert.equal((await request('POST', '/api/chat/message', { user: regular, body: { conversationId: 'abc', content: 'hi' } })).status, 404);
  assert.deepEqual(filters, Array(3).fill({ conversationId: 'abc', userId: regular.id }));
});

test('admins cannot grant super admin or change a super admin', async () => {
  const body = { role: String(roles.SUPER_ROLE) };
  assert.equal((await request('PUT', `/api/users/${other.id}`, { user: admin, body })).status, 403);
  assert.equal(updated, undefined);
  mock.method(mongoose.Query.prototype, 'exec', async () => [roles.SUPER_ROLE]);
  await request('PUT', `/api/users/${other.id}`, { user: admin, body: { name: 'x' } });
  assert.deepEqual(updateFilter, { _id: other.id, role: { $nin: [roles.SUPER_ROLE] } });
});

test('built-in roles cannot be renamed or deleted', async () => {
  mock.method(Role, 'findOne', async () => null);
  for (const roleId of Object.values(roles)) {
    assert.equal((await request('PUT', `/api/roles/${roleId}`, { user: admin, body: { name: 'OTHER' } })).status, 403);
    assert.equal((await request('DELETE', `/api/roles/${roleId}`, { user: admin })).status, 403);
  }
});

test('a blocked account cannot sign up again, get a code or verify', async () => {
  const blocked = makeUser('USER_ROLE', '+529990000000');
  blocked.status = false;
  blocked.phoneVerificationCode = '123456';
  blocked.phoneVerificationCodeExpiresAt = new Date(Date.now() + 60000);
  mock.method(User, 'findOne', async () => blocked);
  mock.method(User, 'findById', () => query(blocked));
  assert.equal((await request('POST', '/auth/signup', { body: { name: 'x', phone: blocked.phone, password: '123456' } })).status, 400);
  assert.equal((await request('POST', '/auth/resend-code', { body: { registrationId: blocked.id } })).status, 401);
  assert.equal((await request('POST', '/auth/verify-registration', { body: { registrationId: blocked.id, otp: '123456' } })).status, 401);
  assert.equal((await request('POST', '/auth/phone-verify', { body: { resetRequestId: blocked.id, otp: '123456' } })).status, 401);
  assert.equal(updated, undefined);
});

test('public configuration leaves out the notification emails', async () => {
  mock.method(configService, 'getConfiguration', async () => ({ companyName: 'x', notificationEmails: ['a@b.c'], _internal: {} }));
  assert.deepEqual((await request('GET', '/api/configurations')).json, { companyName: 'x' });
  assert.deepEqual((await request('GET', '/api/configurations/all', { user: admin })).json.notificationEmails, ['a@b.c']);
});

test('only active legal documents are public', async () => {
  let filter;
  mock.method(LegalDocument, 'findOne', (f) => { filter = f; return { select: async () => null }; });
  assert.equal((await request('GET', `/api/legal/${anyId}`)).status, 404);
  assert.deepEqual(filter, { _id: anyId, isActive: true });
});

test('admins cannot change their own role or status', async () => {
  await request('PUT', `/api/users/${admin.id}`, { user: admin, body: { name: 'x', role: String(roles.USER_ROLE), status: false } });
  assert.deepEqual(updated, { name: 'x' });
});

test('an image value cannot point outside the uploads folder', async () => {
  const user = makeUser('USER_ROLE', '5');
  user.image = '../../package.json';
  mock.method(User, 'findById', () => query(user));
  const res = await fetch(`${base}/api/upload/users/${user.id}`);
  assert.equal(res.headers.get('content-type'), 'image/png');
  await res.arrayBuffer();
});

// Payments are also guarded by configurable permissions, so the controller rules are tested directly
const payments = require('../controllers/payment.controller');
const pending = id();
const call = async (handler, user, { body = {}, params = {}, query: search = {} } = {}) => {
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, send(data) { this.body = data; return this; } };
  await handler({ user, body, params, query: search }, res);
  return res;
};
const chain = (value) => {
  const q = { then: (resolve, reject) => Promise.resolve(value).then(resolve, reject) };
  for (const name of ['populate', 'limit', 'skip']) q[name] = () => q;
  return q;
};

test('only staff create payments for others or with another status', async () => {
  let saved;
  mock.method(PaymentStatus, 'findOne', async () => ({ _id: pending }));
  mock.method(Payment.prototype, 'save', async function () { saved = this; });
  mock.method(Payment, 'findById', () => chain({ owner: {}, payment_status: {} }));
  const approved = id();
  const body = { description: 'x', payment_method: anyId, owner: other.id, payment_status: approved, creator: other.id };
  assert.equal((await call(payments.postData, regular, { body })).statusCode, 201);
  assert.deepEqual([saved.owner, saved.creator, saved.payment_status].map(String), [regular.id, regular.id, String(pending)]);
  assert.equal((await call(payments.postData, admin, { body })).statusCode, 201);
  assert.deepEqual([saved.owner, saved.creator, saved.payment_status].map(String), [other.id, admin.id, String(approved)]);
});

test('users only edit and list their own payments', async () => {
  let filter, update;
  mock.method(PaymentStatus, 'findOne', async () => ({ _id: pending }));
  mock.method(Payment, 'findOneAndUpdate', (f, u) => { filter = f; update = u; return chain(null); });
  mock.method(Payment, 'find', (f) => { filter = f; return chain([]); });
  mock.method(Payment, 'countDocuments', async () => 0);
  const body = { amount: 5, owner: other.id, payment_status: id(), deleted: true };
  assert.equal((await call(payments.updateData, regular, { params: { id: anyId }, body })).statusCode, 404);
  assert.deepEqual(filter, { _id: anyId, deleted: false, owner: regular.id });
  assert.deepEqual(update, { amount: 5, payment_status: pending });
  assert.equal((await call(payments.getData, regular)).statusCode, 200);
  assert.deepEqual(filter, { deleted: false, owner: regular.id });
  assert.equal((await call(payments.getData, admin)).statusCode, 200);
  assert.deepEqual(filter, { deleted: false });
});
