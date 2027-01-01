process.env.JWT_SECRET = 'test-secret';
delete process.env.MONGODB;

const { test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

// Fail right away instead of waiting for a connection
mongoose.set('bufferCommands', false);

let aiReply;
const openAIPath = require.resolve('../services/openAIService');
require.cache[openAIPath] = {
  id: openAIPath,
  filename: openAIPath,
  loaded: true,
  exports: { getChatResponses: async () => aiReply() },
};

const User = require('../models/user.model');
const Conversation = require('../models/conversation.model');
const UserChatUsage = require('../models/user_chat_usage.model');
const configService = require('../services/configurationService');

const makeUser = (phone) => new User({ name: phone, email: `${phone}@test.com`, phone, password: 'x', status: true });
const owner = makeUser('1');

let server, base, conversation, used, incremented, updates, refunds;

const request = async (method, path, { user, body } = {}) => {
  const headers = {};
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
  app.use('/api/chat', require('../routes/chat.routes'));
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

beforeEach(() => {
  mock.restoreAll();
  aiReply = () => ({ raw: null, text: 'hola' });
  used = {};
  incremented = [];
  updates = [];
  refunds = [];
  conversation = new Conversation({
    conversationId: 'conv-1',
    userId: owner.id,
    module: 'joystick_control',
    messages: [{ role: 'system', content: 'instructions' }, { role: 'user', content: 'secret' }],
  });
  mock.method(console, 'log', () => {});
  mock.method(console, 'error', () => {});
  mock.method(User, 'findById', async (userId) => (String(userId) === owner.id ? owner : null));
  mock.method(Conversation, 'findOne', (filter) => {
    const match = Object.entries(filter).every(([key, value]) => conversation[key] === value) ? conversation : null;
    return Promise.resolve(match);
  });
  mock.method(Conversation, 'updateOne', async (...args) => { updates.push(args); });
  mock.method(Conversation.prototype, 'save', async function () { return this; });
  mock.method(configService, 'getChatLimits', async () => ({ maxUserMessagesPerDay: 5, maxMessagesInDB: 50, maxMessagesToAI: 20 }));
  mock.method(UserChatUsage, 'getTodayUsage', async (userId) => ({ totalMessages: used[userId] || 0 }));
  mock.method(UserChatUsage, 'incrementUsage', async (userId) => { incremented.push(userId); used[userId] = (used[userId] || 0) + 1; return { _id: 'usage-1' }; });
  mock.method(UserChatUsage, 'updateOne', async (...args) => { refunds.push(args); });
});

const message = { conversationId: 'conv-1', content: 'hi' };

test('messages are counted for the signed in user', async () => {
  const { json } = await request('POST', '/api/chat/message', { body: message, user: owner });
  assert.equal(json.assistant, 'hola');
  assert.deepEqual(json.usage, { messagesUsedToday: 1, dailyLimit: 5, remaining: 4 });
  assert.deepEqual(incremented, [owner.id]);
  assert.deepEqual(refunds, []);
});

test('an AI provider error is not reported as an expired session', async () => {
  aiReply = () => { throw Object.assign(new Error('Incorrect API key provided: sk-abc'), { status: 401 }); };
  const { status, json } = await request('POST', '/api/chat/message', { body: message, user: owner });
  assert.equal(status, 502);
  assert.equal(json.message, 'El asistente no está disponible en este momento. Intenta más tarde.');
  assert.ok(!JSON.stringify(json).includes('sk-abc'));
});

for (const [name, details] of [['an unavailable image', { code: 'IMAGE_UNAVAILABLE' }], ['a message the provider rejects', { status: 400 }]]) {
  test(`${name} is a 422 and is removed from the history`, async () => {
    aiReply = () => { throw Object.assign(new Error('rejected'), details); };
    const { status, json } = await request('POST', '/api/chat/message', { body: message, user: owner });
    assert.equal(status, 422);
    assert.equal(json.message, 'No se pudo procesar el mensaje o la imagen. Intenta con otro.');
    const sent = conversation.messages.at(-1);
    assert.deepEqual(updates, [[
      { conversationId: 'conv-1', userId: owner.id },
      { $pull: { messages: { role: 'user', createdAt: sent.createdAt } } },
    ]]);
  });
}

test('a provider outage keeps the message in the history', async () => {
  aiReply = () => { throw Object.assign(new Error('down'), { status: 503 }); };
  assert.equal((await request('POST', '/api/chat/message', { body: message, user: owner })).status, 502);
  assert.deepEqual(updates, []);
});

for (const [name, details, refunded] of [
  ['a rejected API key does not count', { status: 401 }, true],
  ['a provider outage does not count', { status: 503 }, true],
  ['a timeout counts', {}, false],
  ['a message the provider rejects counts', { status: 400 }, false],
  ['an unavailable image counts', { code: 'IMAGE_UNAVAILABLE' }, false],
]) {
  test(`daily limit: ${name}`, async () => {
    aiReply = () => { throw Object.assign(new Error('failed'), details); };
    await request('POST', '/api/chat/message', { body: message, user: owner });
    assert.deepEqual(refunds, refunded ? [[{ _id: 'usage-1' }, { $inc: { messageCount: -1 } }]] : []);
  });
}

test('a failed refund does not hide the provider error', async () => {
  aiReply = () => { throw Object.assign(new Error('down'), { status: 503 }); };
  mock.method(UserChatUsage, 'updateOne', async () => { throw new Error('db down'); });
  assert.equal((await request('POST', '/api/chat/message', { body: message, user: owner })).status, 502);
});
