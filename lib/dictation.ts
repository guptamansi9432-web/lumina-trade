export type SpeechResults = ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>

// Each event is a snapshot of this session. Only commit once, when the mic closes.
export function dictationSession(append: (text: string) => void) {
  let finalText = ''
  let ended = false
  return {
    update(results: SpeechResults) {
      const parts = Array.from(results)
      const text = (rows: typeof parts) => rows.map(row => row[0]?.transcript.trim()).filter(Boolean).join(' ')
      finalText = text(parts.filter(row => row.isFinal))
      return text(parts)
    },
    finish() {
      if (ended) return
      ended = true
      if (finalText) append(finalText)
    },
  }
}
