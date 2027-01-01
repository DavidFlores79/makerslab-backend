process.env.OPENAI_API_KEY = 'test-key';

const { test, mock } = require('node:test');
const assert = require('node:assert');
const { getChatResponses } = require('../services/openAIService');

const withImage = [{ role: 'user', content: [{ type: 'input_image', image_url: 'https://example.com/a.png' }] }];

for (const [name, reply] of [
  ['missing', async () => new Response('', { status: 404 })],
  ['unreachable', async () => { throw new TypeError('fetch failed'); }],
]) {
  test(`a ${name} image is reported as IMAGE_UNAVAILABLE`, async () => {
    mock.method(console, 'log', () => {});
    mock.method(console, 'error', () => {});
    mock.method(globalThis, 'fetch', reply);
    await assert.rejects(getChatResponses(withImage), { code: 'IMAGE_UNAVAILABLE' });
    mock.restoreAll();
  });
}
