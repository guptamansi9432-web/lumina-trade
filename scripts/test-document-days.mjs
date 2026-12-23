import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const { outputText } = ts.transpileModule(readFileSync('lib/document-days.ts', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
})
const { documentDays } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'))

for (const column of ['sale_date', 'purchase_date']) {
  const group = rows => documentDays(rows, row => row[column], 'Asia/Kolkata')
  assert.deepEqual(group([]), [])
  const records = [
    { [column]: '2026-12-23T10:00:00Z' },
    { [column]: '2026-12-22T18:30:00Z' },
    { [column]: '2026-12-22T18:29:59Z' },
  ]
  const days = group(records)
  assert.deepEqual(days.map(([date]) => date), ['Wednesday, 23 December 2026', 'Tuesday, 22 December 2026'])
  assert.deepEqual(days[0][1], records.slice(0, 2))
  assert.deepEqual(days[1][1], records.slice(2))
  const busyDay = Array.from({length: 1100}, (_, id) => ({ ...records[0], id }))
  assert.deepEqual(group([...busyDay, records[2]])[0][1], busyDay)
}
console.log('Passed sales and purchase date groups, local midnight and busy days')
