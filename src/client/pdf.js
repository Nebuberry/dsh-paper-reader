/** PDF.js setup. The worker source is embedded in client.js as a string. */
import * as pdfjsLib from 'pdfjs-dist/build/pdf.mjs'
import { workerCode } from 'virtual:pdf-worker'

let blobUrl = null

/** Install a same-origin blob worker once per Client run. */
export function installPdfWorker() {
  if (blobUrl === null) {
    blobUrl = URL.createObjectURL(new Blob([workerCode], { type: 'text/javascript' }))
  }
  pdfjsLib.GlobalWorkerOptions.workerSrc = blobUrl
  return blobUrl
}

export function revokePdfWorker(url) {
  if (url !== blobUrl) return
  blobUrl = null
  URL.revokeObjectURL(url)
}

/** Open a PDF from an in-memory copy of the uploaded file. */
export async function openPdf(bytes) {
  const task = pdfjsLib.getDocument({
    data: bytes,
    isEvalSupported: false,
    useWorkerFetch: false,
    verbosity: 0,
  })
  return task.promise
}

export { pdfjsLib }
