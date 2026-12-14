import { copyFileSync, mkdirSync } from 'node:fs'
import { basename } from 'node:path'

// Keep the scan worker and English language model on the application's origin.
mkdirSync('public/ocr', { recursive: true })
for (const asset of [
  'tesseract.js/dist/worker.min.js',
  'tesseract.js-core/tesseract-core-lstm.wasm.js',
  'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
]) copyFileSync('node_modules/' + asset, 'public/ocr/' + basename(asset))
