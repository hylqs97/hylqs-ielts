import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import handler from './api/notebook.js'

process.env.NOTEBOOK_KEY = randomBytes(24).toString('hex')
process.env.COACH_KEY = randomBytes(24).toString('hex')
delete process.env.BLOB_READ_WRITE_TOKEN

async function request(token, body, headers = {}) {
  const res = {
    code: 200,
    setHeader() {},
    status(code) { this.code = code; return this },
    json(value) { this.value = value },
    end() {}
  }
  await handler({method:'POST', headers:{authorization:'Bearer ' + token, ...headers}, body}, res)
  return res
}

test('missing or wrong credentials cannot read notes', async () => {
  for (const token of ['', 'invalid']) {
    assert.equal((await request(token, {action:'all'})).code, 401)
  }
})
test('coach cannot invoke owner delete', async () => {
  assert.equal((await request(process.env.COACH_KEY, {action:'delete'})).code, 403)
})
test('MCP only advertises the three study tools', async () => {
  const r = await request(process.env.COACH_KEY, {jsonrpc:'2.0',id:1,method:'tools/list'})
  assert.deepEqual(r.value.result.tools.map(t => t.name), ['list_entries','add_entry','finish_plan'])
})
test('unrelated browser origins are rejected', async () => {
  assert.equal((await request(process.env.NOTEBOOK_KEY, {action:'all'}, {origin:'https://other.example',host:'example.com'})).code, 403)
})
