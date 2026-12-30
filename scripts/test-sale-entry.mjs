import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

async function load(name) {
  const { outputText } = ts.transpileModule(readFileSync('lib/' + name + '.ts', 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  })
  return import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'))
}

const { parseOrder, saleQuantity, validQuantity } = await load('sale-entry')
assert.deepEqual(parseOrder('Please send two kg rice and three packets of biscuits.'), [
  { name: 'rice', qty: 2, unit: 'kg' },
  { name: 'biscuits', qty: 3, unit: 'pack' },
])
assert.deepEqual(parseOrder('1. Rice 500g\n• 1.5L Milk, Oil x 2 bottles'), [
  { name: 'Rice', qty: 500, unit: 'g' },
  { name: 'Milk', qty: 1.5, unit: 'L' },
  { name: 'Oil', qty: 2, unit: 'bottle' },
])
assert.equal(parseOrder('8901234567890')[0].name, '8901234567890')
assert.equal(parseOrder('2 8901234567890')[0].name, '8901234567890')
assert.equal(parseOrder('2 Xylitol')[0].name, 'Xylitol')
assert.equal(parseOrder('3x Rice')[0].qty, 3)
assert.equal(parseOrder('Rice x2')[0].qty, 2)
assert.equal(saleQuantity(parseOrder('500g rice')[0], 'kg'), 0.5)
assert.equal(saleQuantity(parseOrder('2 L milk')[0], 'ml'), 2000)
assert.equal(saleQuantity(parseOrder('2 boxes milk')[0], 'bottle'), undefined)
for (const q of ['0', '1.0001', '-1', '', '2e3', 'Infinity']) assert.equal(validQuantity(q), false)
for (const q of ['1', '1.125', '0.001']) assert.equal(validQuantity(q), true)

const { describe, distance } = await load('photo-features')
function sample(top, bottom) {
  const pixels = new Uint8ClampedArray(48 * 48 * 4)
  for (let i = 0; i < pixels.length; i += 4) pixels.set(i < pixels.length / 2 ? top : bottom, i)
  return describe(pixels)
}
const red = [255, 0, 0, 255],
  blue = [0, 0, 255, 255]
const product = sample(red, blue)
assert.equal(distance(product, product), 0)
assert.ok(distance(product, sample([245, 0, 0, 255], blue)) < distance(product, sample(blue, red)))
assert.ok(distance(product, sample(red, red)) > 0)
console.log('Sale entry checks passed')

const { dictationSession } = await load('dictation')
const result = (transcript, isFinal) => Object.assign([{ transcript }], { isFinal })
const orders = []
const session = dictationSession(text => orders.push(text))
assert.equal(session.update([result('One', false)]), 'One')
session.update([result('One milk', false)])
session.update([result('One milk', true)])
session.update([result('One milk', true)])
assert.deepEqual(orders, [])
session.finish()
session.finish()
assert.deepEqual(orders, ['One milk'])
assert.deepEqual(parseOrder(orders[0]), [{ name: 'milk', qty: 1, unit: undefined }])

const interrupted = dictationSession(text => orders.push(text))
interrupted.update([result('One', false)])
interrupted.finish()
assert.equal(orders.length, 1)

const another = dictationSession(text => orders.push(text))
another.update([result('One milk', true)])
another.update([result('One milk', true), result(' and two eggs', true)])
another.finish()
assert.deepEqual(orders, ['One milk', 'One milk and two eggs'])
console.log('Passed partial, repeated, interrupted and cumulative dictation results')

const { createScanSession } = await load('scan-session')
const scan = createScanSession()
assert.equal(scan('00023', 0), '00023')
assert.equal(scan('00023', 2000), undefined)
assert.equal(scan(undefined, 2200), undefined)
assert.equal(scan('00023', 2400), undefined)
assert.equal(scan('LT123456789012', 2600), 'LT123456789012')
scan(undefined, 2800)
scan(undefined, 3700)
assert.equal(scan('LT123456789012', 3900), 'LT123456789012')
assert.equal(createScanSession()('LT123456789012', 0), 'LT123456789012')
