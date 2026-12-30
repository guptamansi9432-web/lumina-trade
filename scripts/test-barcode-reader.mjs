import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import JsBarcode from 'jsbarcode'
import ts from 'typescript'

const { outputText } = ts.transpileModule(readFileSync('lib/barcode-reader.ts', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
})
const reader = {}
new Function('exports', 'require', outputText)(reader, createRequire(import.meta.url))

// Simulate video frames while running the real software decoder.
const code = 'LT012345678901'
const result = {}
JsBarcode(result, code, { format: 'CODE128' })
const bars = '0'.repeat(12) + result.encodings[0].data + '0'.repeat(12)
const width = bars.length * 3
const height = 90
const data = new Uint8ClampedArray(width * height * 4).fill(255)
globalThis.HTMLVideoElement = class {
  videoWidth = width
  videoHeight = height
}
globalThis.document = {
  createElement: () => ({
    style: {},
    getContext: () => ({ drawImage() {}, getImageData: () => ({ data }) }),
  }),
}
globalThis.window = {}
const video = new HTMLVideoElement()
const read = await reader.cameraReader()
assert.equal(await read(video), undefined)
for (let i = 0; i < width * height; i++) {
  if (bars[Math.floor((i % width) / 3)] === '1') data.fill(0, i * 4, i * 4 + 3)
}
// ZXing alternates normal and inverted frames.
async function verifyFrames(read) {
  const frames = [await read(video), await read(video)]
  assert.ok(frames.includes(code))
}
await verifyFrames(read)
window.BarcodeDetector = class {
  static async getSupportedFormats() { return ['code_128'] }
  async detect() { throw new Error('Video not supported') }
}
await verifyFrames(await reader.cameraReader())
console.log('Passed barcode video decoding with missing and broken native detectors')
