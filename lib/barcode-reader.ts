type Detector = {
  new (): { detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]> }
  getSupportedFormats(): Promise<string[]>
}

async function softwareReader() {
  const { BrowserMultiFormatReader, NotFoundException } = await import('@zxing/library')
  const reader = new BrowserMultiFormatReader()
  return (video: HTMLVideoElement) => {
    try {
      return reader.decode(video).getText()
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error
    }
  }
}

export async function cameraReader() {
  const Barcode = (window as Window & { BarcodeDetector?: Detector }).BarcodeDetector
  if (Barcode) {
    try {
      if ((await Barcode.getSupportedFormats()).includes('code_128')) {
        const detector = new Barcode()
        let fallback: Awaited<ReturnType<typeof softwareReader>> | undefined
        return async (video: HTMLVideoElement) => {
          if (fallback) return fallback(video)
          try {
            return (await detector.detect(video))[0]?.rawValue
          } catch {
            // Some browsers advertise support but reject live video frames.
            fallback = await softwareReader()
            return fallback(video)
          }
        }
      }
    } catch {
      // Partial implementations can fail during format discovery or setup.
    }
  }
  return softwareReader()
}
