const { test } = require('node:test');
const assert = require('node:assert');
const { escapeInput } = require('../middlewares/escape-html.middleware');

test('escapes "<" everywhere in the body and query, and nothing else', () => {
  const req = {
    body: { text: ' <b>hi</b> & "bye" ', list: ['<', { deep: 'a<b' }], amount: 5, active: false, empty: null },
    query: { search: '<img>' },
  };
  let called = false;
  escapeInput(req, null, () => { called = true; });
  assert.ok(called);
  assert.deepEqual(req.body, { text: ' &lt;b>hi&lt;/b> & "bye" ', list: ['&lt;', { deep: 'a&lt;b' }], amount: 5, active: false, empty: null });
  assert.deepEqual(req.query, { search: '&lt;img>' });
});
