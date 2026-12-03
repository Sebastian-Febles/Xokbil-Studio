import { useCallback, useEffect, useRef, useState } from 'react'
import { Drawer } from '../../ui/Drawer'

type DetectedBarcode = { rawValue?: string }
type BarcodeDetectorInstance = {
  detect: (source: ImageBitmapSource) => Promise<DetectedBarcode[]>
}
type BarcodeDetectorConstructor = {
  new (options?: { formats?: string[] }): BarcodeDetectorInstance
  getSupportedFormats?: () => Promise<string[]>
}

const REQUESTED_FORMATS = ['code_128', 'qr_code'] as const
const UNSUPPORTED_MESSAGE = 'Tu navegador no permite escanear con la cámara. Usa un lector de código o escribe el código.'

function getBarcodeDetectorConstructor(): BarcodeDetectorConstructor | undefined {
  if (typeof window === 'undefined') return undefined
  const candidate = (window as Window & { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector
  return typeof candidate === 'function' ? candidate : undefined
}

/**
 * Escáner de códigos de barras Code 128 y QR usando la cámara trasera y BarcodeDetector nativo.
 * Nota: getUserMedia solo funciona en contextos seguros (https:// o http://localhost).
 */
export function CameraScanner({
  open, onClose, onDetect,
}: {
  open: boolean
  onClose: () => void
  onDetect: (code: string) => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<number | null>(null)
  const detectedRef = useRef(false)
  const onDetectRef = useRef(onDetect)
  const onCloseRef = useRef(onClose)
  onDetectRef.current = onDetect
  onCloseRef.current = onClose

  const [status, setStatus] = useState<'starting' | 'scanning' | 'error'>('starting')
  const [errorMessage, setErrorMessage] = useState('')

  const stopCamera = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
  }, [])

  useEffect(() => {
    if (!open) {
      stopCamera()
      return
    }

    let cancelled = false
    detectedRef.current = false
    setStatus('starting')
    setErrorMessage('')

    async function start() {
      const Detector = getBarcodeDetectorConstructor()
      if (!Detector || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setErrorMessage(UNSUPPORTED_MESSAGE)
          setStatus('error')
        }
        return
      }

      let formats: string[] = [...REQUESTED_FORMATS]
      if (typeof Detector.getSupportedFormats === 'function') {
        try {
          const supported = await Detector.getSupportedFormats()
          formats = REQUESTED_FORMATS.filter((format) => supported.includes(format))
        } catch {
          formats = [...REQUESTED_FORMATS]
        }
      }

      if (!formats.length) {
        if (!cancelled) {
          setErrorMessage(UNSUPPORTED_MESSAGE)
          setStatus('error')
        }
        return
      }

      let detector: BarcodeDetectorInstance
      try {
        detector = new Detector({ formats })
      } catch {
        if (!cancelled) {
          setErrorMessage(UNSUPPORTED_MESSAGE)
          setStatus('error')
        }
        return
      }

      let stream: MediaStream
      try {
        // Preferimos la cámara trasera ("environment"); solo funciona en https o localhost.
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
      } catch {
        if (!cancelled) {
          setErrorMessage(UNSUPPORTED_MESSAGE)
          setStatus('error')
        }
        return
      }

      if (cancelled) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }

      streamRef.current = stream
      const video = videoRef.current
      if (!video) {
        stopCamera()
        return
      }

      video.srcObject = stream
      try {
        await video.play()
      } catch {
        if (!cancelled) {
          stopCamera()
          setErrorMessage(UNSUPPORTED_MESSAGE)
          setStatus('error')
        }
        return
      }

      if (cancelled) {
        stopCamera()
        return
      }

      setStatus('scanning')

      async function scanFrame() {
        if (cancelled || detectedRef.current) return
        const currentVideo = videoRef.current
        if (!currentVideo || !streamRef.current) return
        try {
          if (currentVideo.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA) {
            const barcodes = await detector.detect(currentVideo)
            const found = barcodes.find((entry) => entry.rawValue && entry.rawValue.trim())
            if (found?.rawValue && !cancelled && !detectedRef.current) {
              detectedRef.current = true
              const value = found.rawValue.trim()
              stopCamera()
              onCloseRef.current()
              onDetectRef.current(value)
              return
            }
          }
        } catch {
          // Ignora errores puntuales de un fotograma y continúa escaneando.
        }
        if (!cancelled && !detectedRef.current) {
          timerRef.current = window.setTimeout(() => { void scanFrame() }, 140)
        }
      }

      timerRef.current = window.setTimeout(() => { void scanFrame() }, 140)
    }

    void start()

    return () => {
      cancelled = true
      stopCamera()
    }
  }, [open, stopCamera])

  function handleClose() {
    stopCamera()
    onClose()
  }

  return <Drawer
    open={open}
    title="Escanear con cámara"
    subtitle="Apunta la cámara trasera al código de barras de la etiqueta."
    onClose={handleClose}
    footer={<button type="button" className="button button-secondary" onClick={handleClose}>Cerrar</button>}
  >
    {status === 'error' && <p className="field-error camera-error" role="alert">{errorMessage}</p>}
    {/* El video siempre está montado: si se reabre tras un error, la cámara ya tiene dónde mostrarse. */}
    <div className="camera-scanner-body" hidden={status === 'error'}>
      <div className="camera-viewport">
        <video
          ref={videoRef}
          className="camera-video"
          aria-label="Vista de la cámara trasera para escanear códigos de barras"
          autoPlay
          playsInline
          muted
        />
        <div className="camera-guide" aria-hidden="true" />
      </div>
      <p className="meta" role="status">
        {status === 'starting' ? 'Activando cámara trasera…' : 'Buscando código de barras Code 128 o QR…'}
      </p>
    </div>
  </Drawer>
}
