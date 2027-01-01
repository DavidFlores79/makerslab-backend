process.env.OPENAI_API_KEY = 'test-key';

const { test, beforeEach, mock } = require('node:test');
const assert = require('node:assert');
const { OpenAI } = require('openai');
const { getChatResponses } = require('../services/openAIService');

const MB = 1024 * 1024;
const uploaded = 'https://res.cloudinary.com/dltvxi4tm/image/upload/v1/chat/a.png';
const withImage = (url) => [{ role: 'user', content: [{ type: 'input_image', image_url: url }] }];

let fetched, reply, sent;

beforeEach(() => {
  mock.restoreAll();
  fetched = [];
  sent = undefined;
  reply = async () => new Response('png', { headers: { 'content-type': 'image/png' } });
  mock.method(console, 'log', () => {});
  mock.method(console, 'error', () => {});
  mock.method(globalThis, 'fetch', (url, options) => { fetched.push({ url, options }); return reply(); });
  mock.method(OpenAI.Chat.Completions.prototype, 'create', async (body) => {
    sent = body;
    return { choices: [{ message: { content: 'hola' } }] };
  });
});

const rejects = (url) => assert.rejects(getChatResponses(withImage(url)), { code: 'IMAGE_UNAVAILABLE' });

test('an image from our Cloudinary account is sent as a data URL', async () => {
  const { text } = await getChatResponses(withImage(uploaded));
  assert.equal(text, 'hola');
  assert.equal(sent.messages[0].content[0].image_url.url, `data:image/png;base64,${Buffer.from('png').toString('base64')}`);
  assert.equal(fetched[0].options.redirect, 'error');
});

for (const url of [
  'http://127.0.0.1:3000/health',
  'http://169.254.169.254/latest/meta-data',
  'http://res.cloudinary.com/dltvxi4tm/image/upload/a.png',
  'https://res.cloudinary.com:8443/dltvxi4tm/image/upload/a.png',
  'https://res.cloudinary.com.evil.com/dltvxi4tm/image/upload/a.png',
  'https://res.cloudinary.com@evil.com/dltvxi4tm/image/upload/a.png',
  'https://res.cloudinary.com/another/image/upload/a.png',
  'https://res.cloudinary.com/dltvxi4tm/image/fetch/https://evil.com/a.png',
  'https://res.cloudinary.com/dltvxi4tm/image/upload/../fetch/https://evil.com/a.png',
  'file:///etc/passwd',
  'https://res.cloudinary.com/dltvxi4tm/image/upload/l_fetch:aHR0cHM6Ly9ldmlsLmNvbQ==/v1/chat/a.png',
  'https://res.cloudinary.com/dltvxi4tm/image/upload/v1/products/a.png',
  'not a url',
]) {
  test(`does not download ${url}`, async () => {
    await rejects(url);
    assert.deepEqual(fetched, []);
  });
}

test('an image over 10 MB is rejected without reading all of it', async () => {
  let read = 0;
  reply = async () => new Response(new ReadableStream({
    pull(controller) {
      read += 1;
      if (read > 50) return controller.close();
      controller.enqueue(new Uint8Array(MB));
    },
  }));
  await rejects(uploaded);
  assert.ok(read < 15, `read ${read} MB`);
});

test('an image of exactly 10 MB is accepted', async () => {
  reply = async () => new Response(new Uint8Array(10 * MB));
  assert.equal((await getChatResponses(withImage(uploaded))).text, 'hola');
});

test('a missing or unreachable image is rejected', async () => {
  reply = async () => new Response('', { status: 404 });
  await rejects(uploaded);
  reply = async () => { throw new TypeError('fetch failed'); };
  await rejects(uploaded);
});

test('an old image that cannot be loaded does not block the conversation', async () => {
  const messages = [
    { role: 'system', content: 'instructions' },
    ...withImage('https://example.com/old.png'),
    { role: 'user', content: [{ type: 'input_text', text: 'hi' }] },
  ];
  assert.equal((await getChatResponses(messages)).text, 'hola');
  assert.deepEqual(sent.messages, [
    { role: 'system', content: 'instructions' },
    { role: 'user', content: [{ type: 'text', text: '[Imagen no disponible]' }] },
    { role: 'user', content: [{ type: 'text', text: 'hi' }] },
  ]);
});

test('all images of a request share a 20 MB limit, newest first', async () => {
  reply = async () => new Response(new Uint8Array(8 * MB));
  await getChatResponses([1, 2, 3, 4].flatMap(() => withImage(uploaded)));
  assert.deepEqual(sent.messages.map((m) => m.content[0].type), ['text', 'text', 'image_url', 'image_url']);
});
