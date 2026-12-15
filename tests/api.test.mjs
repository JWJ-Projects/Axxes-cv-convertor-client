import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { apiRequest } from '../src/api.ts'

const originalFetch = globalThis.fetch
const tokens = { user: 'read-secret', publisher: 'write-secret', administrator: 'admin-secret' }
afterEach(() => { globalThis.fetch = originalFetch })

test('requires the matching role token before making a request', async () => {
  globalThis.fetch = () => { throw new Error('Should not fetch') }
  await assert.rejects(apiRequest('/api', { ...tokens, publisher: '' }, 'publisher', '/input_cvs'), /Enter the publisher token/)
})

test('uses only the appropriate header and normalizes the base URL', async () => {
  globalThis.fetch = async (url, init) => {
    assert.equal(url, '/api/input_cvs')
    assert.equal(init.headers.get('API_USER_TOKEN'), 'read-secret')
    assert.equal(init.headers.has('API_PUBLISHER_TOKEN'), false)
    assert.ok(init.signal instanceof AbortSignal)
    return new Response('[]')
  }
  await apiRequest(' /api/ ', tokens, 'user', '/input_cvs')
})

test('passes multipart bodies without setting a content type', async () => {
  const body = new FormData()
  body.append('file', new Blob(['pdf']), 'cv.pdf')
  globalThis.fetch = async (_url, init) => {
    assert.equal(init.method, 'POST')
    assert.equal(init.body, body)
    assert.equal(init.headers.has('Content-Type'), false)
    assert.equal(init.headers.get('API_PUBLISHER_TOKEN'), 'write-secret')
    return new Response('uploaded', { status: 201 })
  }
  await apiRequest('/api', tokens, 'publisher', '/input_cvs', { method: 'POST', body })
})

test('retains backend errors and HTTP status', async () => {
  globalThis.fetch = async () => new Response('A pipeline is already running.', { status: 429 })
  await assert.rejects(apiRequest('/api', tokens, 'publisher', '/input_cvs/cv.pdf'), /HTTP 429: A pipeline is already running/)
})

test('returns running statuses and binary downloads without consuming them', async () => {
  globalThis.fetch = async () => new Response('{"status":"running"}', { status: 202 })
  const running = await apiRequest('/api', tokens, 'publisher', '/jobs/example')
  assert.equal(running.status, 202)
  assert.deepEqual(await running.json(), { status: 'running' })
  globalThis.fetch = async () => new Response('%PDF-test', { headers: { 'Content-Type': 'application/pdf' } })
  const completed = await apiRequest('/api', tokens, 'publisher', '/jobs/example')
  assert.equal(await (await completed.blob()).text(), '%PDF-test')
})

test('explains network errors', async () => {
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch') }
  await assert.rejects(apiRequest('/api', tokens, 'user', '/output_cvs'), /Check the URL, backend, and proxy\/CORS settings/)
})

test('sends DELETE with the administrator header', async () => {
  globalThis.fetch = async (_url, init) => {
    assert.equal(init.method, 'DELETE')
    assert.equal(init.headers.get('API_ADMINISTRATOR_TOKEN'), 'admin-secret')
    return new Response('Deleted')
  }
  await apiRequest('/api', tokens, 'administrator', '/output_cvs', { method: 'DELETE' })
})
