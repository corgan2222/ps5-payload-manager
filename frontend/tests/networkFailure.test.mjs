import test from 'node:test'
import assert from 'node:assert/strict'
import { isNetworkFailure } from '../src/utils/networkFailure.js'

test('failed or cancelled requests are network failures, in the words of each browser', () => {
  for (const message of ['Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed', 'Network request failed']) {
    assert.equal(isNetworkFailure(new TypeError(message)), true, message)
  }
  const aborted = new Error('The user aborted a request.'); aborted.name = 'AbortError'
  assert.equal(isNetworkFailure(aborted), true)
})

test('the error a fetch-wrapping browser extension reported in the forum is a network failure', () => {
  const reason = new TypeError('Failed to fetch')
  reason.stack = 'TypeError: Failed to fetch\n    at cwlx (chrome-extension://bkkbcggnhapdmkeljlodobbkopceiche/injectScriptAdjust.js:1:3558)'
  assert.equal(isNetworkFailure(reason), true)
})

test('real bugs still reach the error screen', () => {
  assert.equal(isNetworkFailure(new TypeError("Cannot read properties of undefined (reading 'map')")), false)
  assert.equal(isNetworkFailure(new SyntaxError('Unexpected token < in JSON at position 0')), false)
  assert.equal(isNetworkFailure(new Error('Failed to fetch')), false)
  assert.equal(isNetworkFailure('Failed to fetch'), false)
  assert.equal(isNetworkFailure(null), false)
  assert.equal(isNetworkFailure(undefined), false)
})
