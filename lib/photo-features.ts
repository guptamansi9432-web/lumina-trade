export function describe(pixels: Uint8ClampedArray) {
  const vector = new Float32Array(64 + 4 * 4 * 3)
  for (let i = 0; i < 48 * 48; i++) {
    const [r, g, b] = pixels.subarray(i * 4, i * 4 + 3)
    vector[(r >> 6) * 16 + (g >> 6) * 4 + (b >> 6)] += 1 / (48 * 48)
    const cell = 64 + (Math.floor(i / 576) * 4 + Math.floor((i % 48) / 12)) * 3
    for (let j = 0; j < 3; j++) vector[cell + j] += pixels[i * 4 + j] / (144 * 255 * 24)
  }
  return vector
}

export function distance(a: Float32Array, b: Float32Array) {
  return a.reduce((sum, x, i) => sum + Math.abs(x - b[i]), 0)
}
