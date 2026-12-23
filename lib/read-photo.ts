export async function readPhoto(url: string, signal: AbortSignal, progress: (message: string) => void, label = false) {
  const image = new Image()
  image.src = url
  await image.decode()
  signal.throwIfAborted()
  const canvas = document.createElement('canvas')
  const scale = Math.min(2, 1800 / image.naturalWidth, 4400 / image.naturalHeight)
  canvas.width = Math.round(image.naturalWidth * scale)
  canvas.height = Math.round(image.naturalHeight * scale)
  const ctx = canvas.getContext('2d', { alpha: false })!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.filter = 'grayscale(1) contrast(125%)'
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  const { createWorker, OEM, PSM } = await import('tesseract.js')
  const worker = await createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: '/ocr/worker.min.js', corePath: '/ocr', langPath: '/ocr',
    workerBlobURL: false,
    logger: m => {
      if (m.status === 'recognizing text') progress('Reading text… ' + Math.round(m.progress * 100) + '%')
    },
  })
  const stop = () => { void worker.terminate() }
  try {
    signal.throwIfAborted()
    signal.addEventListener('abort', stop, { once: true })
    await worker.setParameters({ tessedit_pageseg_mode: label ? PSM.SPARSE_TEXT : PSM.SINGLE_BLOCK })
    return (await worker.recognize(canvas)).data.text.trim()
  } finally {
    signal.removeEventListener('abort', stop)
    await worker.terminate()
  }
}
