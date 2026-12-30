// A held label can be decoded many times, with occasional unreadable frames.
export function createScanSession() {
  let previous = ''
  let emptySince: number | undefined
  return (value: string | undefined, now: number) => {
    const code = value?.trim()
    if (!code) {
      emptySince ??= now
      if (now - emptySince >= 800) previous = ''
      return
    }
    emptySince = undefined
    if (previous === code) return
    previous = code
    return code
  }
}
