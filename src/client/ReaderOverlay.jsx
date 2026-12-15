import React from 'react'
import { postJson } from './api.js'
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  FileTextIcon,
  FitWidthIcon,
  UploadIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from './icons.jsx'
import { useReaderOpen, useTranslator } from './hooks.js'
import { readerStore } from './store.js'
import { PdfPage } from './PdfPage.jsx'
import { openPdf } from './pdf.js'
import { fittedPageWidth } from './lib/geometry.js'
import {
  VISION_IMAGE_MAX_SIDE,
  VISION_IMAGE_QUALITY,
  visionImageDimensions,
} from './lib/image.js'
import {
  compareLayoutJobs,
  LAYOUT_CONCURRENCY,
  withinRecognitionWindow,
} from './lib/schedule.js'
import { localizedError } from './lib/errors.js'
import {
  nextTranslationTarget,
  translationCacheKey,
} from './lib/translation.js'

const ZOOM_MIN = 0.5
const ZOOM_MAX = 2.5
const ZOOM_STEP = 0.25

async function sha256FileId(buffer) {
  if (globalThis.crypto?.subtle?.digest === undefined) {
    const error = new Error('SHA-256 is unavailable in this browser')
    error.code = 'FILE_HASH_UNAVAILABLE'
    throw error
  }
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

/** Downscale the display canvas and encode only the smaller vision image. */
function encodeVisionImage(sourceCanvas) {
  const { width, height } = visionImageDimensions(
    sourceCanvas.width,
    sourceCanvas.height,
    VISION_IMAGE_MAX_SIDE,
  )
  let canvas = sourceCanvas
  if (width !== sourceCanvas.width || height !== sourceCanvas.height) {
    const scaled = document.createElement('canvas')
    scaled.width = width
    scaled.height = height
    const context = scaled.getContext('2d', { alpha: false })
    if (context === null) throw new Error('2D canvas context is unavailable')
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(sourceCanvas, 0, 0, width, height)
    canvas = scaled
  }
  const dataUrl = canvas.toDataURL('image/jpeg', VISION_IMAGE_QUALITY)
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    throw new Error('page image is empty')
  }
  return {
    dataBase64: dataUrl.slice(dataUrl.indexOf(',') + 1),
    mediaType: 'image/jpeg',
    width,
    height,
  }
}

function roundMs(value) {
  return Math.round(value * 10) / 10
}

function logPageTiming(job, metrics) {
  const startedAt = job.startedAt || job.enqueuedAt
  const timing = {
    page: job.pageNum,
    cached: metrics.cached === true,
    queuedMs: roundMs(Math.max(0, startedAt - job.enqueuedAt)),
    pageLookupMs: roundMs(job.pageTiming?.pageLookupMs ?? 0),
    canvasRenderMs: roundMs(job.pageTiming?.renderMs ?? 0),
    nativeTextMs: roundMs(job.pageTiming?.nativeTextMs ?? 0),
    cacheProbeMs: roundMs(metrics.cacheProbeMs ?? 0),
    imageEncodeMs: roundMs(metrics.encodeMs ?? 0),
    analyzeRequestMs: roundMs(metrics.analyzeRequestMs ?? 0),
    clientTotalMs: roundMs(Math.max(0, performance.now() - startedAt)),
    renderScale: job.pageTiming?.renderScale ?? null,
    visionImage: metrics.image ?? null,
    host: metrics.host ?? null,
    ...(metrics.usage === undefined ? {} : { usage: metrics.usage }),
  }
  console.info(`[paper-reader] page ${job.pageNum} timing`, timing)
}

/**
 * Frame-wide reader overlay. It stays mounted while closed so a loaded PDF,
 * its zoom, and its cached in-memory translations survive closing and
 * reopening; only the visual tree unmounts when `open` is false.
 */
export function ReaderOverlay({ ctx }) {
  const open = useReaderOpen()
  const t = useTranslator(ctx)

  const [status, setStatus] = React.useState({ loading: true, vision: null, translation: null, error: null })
  const [file, setFile] = React.useState(null)
  const [pdfDoc, setPdfDoc] = React.useState(null)
  const [opening, setOpening] = React.useState(false)
  const [uploadError, setUploadError] = React.useState(null)
  const [zoom, setZoom] = React.useState(1)
  const [pageInput, setPageInput] = React.useState('1')
  const [currentPage, setCurrentPage] = React.useState(1)
  const [pageLayouts, setPageLayouts] = React.useState({})
  const [aspects, setAspects] = React.useState({})
  const [defaultAspect, setDefaultAspect] = React.useState(0.773)
  const [activeTarget, setActiveTarget] = React.useState(null)
  const [activeTranslation, setActiveTranslation] = React.useState(null)
  const [scrollEl, setScrollEl] = React.useState(null)
  const [bodyWidth, setBodyWidth] = React.useState(800)
  const [dragActive, setDragActive] = React.useState(false)

  const panelRef = React.useRef(null)
  const closeButtonRef = React.useRef(null)
  const fileInputRef = React.useRef(null)
  const bodyNodeRef = React.useRef(null)
  const fileRef = React.useRef(null)
  const pdfDocRef = React.useRef(null)
  const layoutsRef = React.useRef({})
  const layoutJobsRef = React.useRef({})
  const layoutQueueRef = React.useRef([])
  const layoutQueuedRef = React.useRef(new Set())
  const layoutActiveRef = React.useRef(0)
  const layoutSequenceRef = React.useRef(0)
  const layoutPumpRef = React.useRef(() => {})
  const openRef = React.useRef(open)
  const translationsRef = React.useRef({})
  const translationRequestRef = React.useRef(0)
  const currentPageRef = React.useRef(1)
  const activeTargetRef = React.useRef(null)
  const openingRef = React.useRef(false)
  const statusRef = React.useRef(status)
  const scrollMemoryRef = React.useRef({ top: 0, left: 0, fileId: null })
  const zoomAnchorRef = React.useRef(null)
  activeTargetRef.current = activeTarget
  statusRef.current = status
  openRef.current = open

  const setBodyNode = React.useCallback(node => {
    bodyNodeRef.current = node
    setScrollEl(node)
  }, [])

  const refreshStatus = React.useCallback(async () => {
    setStatus(previous => ({ ...previous, loading: true }))
    const response = await postJson('status', {})
    if (response.ok) {
      setStatus({ loading: false, vision: response.value.vision ?? null, translation: response.value.translation ?? null, error: null })
    } else {
      setStatus({ loading: false, vision: null, translation: null, error: response.error })
    }
  }, [])

  React.useEffect(() => {
    if (open) void refreshStatus()
  }, [open, refreshStatus])

  // Keep the page column width in sync with the scroll container.
  React.useEffect(() => {
    if (!open) return undefined
    const element = bodyNodeRef.current
    if (element === null) return undefined
    const update = () => setBodyWidth(element.clientWidth)
    update()
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(update)
      observer.observe(element)
      return () => observer.disconnect()
    }
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [open])

  const updateLayout = React.useCallback((pageNum, patch) => {
    const next = {
      ...layoutsRef.current,
      [pageNum]: { ...(layoutsRef.current[pageNum] ?? { status: 'idle' }), ...patch },
    }
    layoutsRef.current = next
    setPageLayouts(next)
  }, [])

  const runLayoutJob = React.useCallback(async job => {
    const { pageNum, fileId, token } = job
    const isCurrent = () => fileRef.current?.id === fileId && layoutJobsRef.current[pageNum] === token
    if (!isCurrent()) return
    let cacheProbeMs = 0
    let encodeMs = 0
    let analyzeRequestMs = 0

    updateLayout(pageNum, { status: 'checking', error: undefined })
    const cacheStart = performance.now()
    const cached = await postJson('layout', { fileId, page: pageNum })
    cacheProbeMs = performance.now() - cacheStart
    if (!isCurrent()) return
    if (!cached.ok) {
      updateLayout(pageNum, { status: 'error', error: cached.error })
      return
    }
    if (cached.value?.cached === true && cached.value.layout) {
      updateLayout(pageNum, { status: 'ready', ...cached.value.layout })
      logPageTiming(job, { cached: true, cacheProbeMs })
      return
    }

    const { canvas } = job
    if (canvas.width === 0 || canvas.height === 0) {
      // The page left the lazy window and released its bitmap while the cache
      // probe was in flight. Let the next render attempt start cleanly.
      updateLayout(pageNum, { status: 'idle', error: undefined })
      return
    }

    updateLayout(pageNum, { status: 'recognizing', error: undefined })
    let image
    const encodeStart = performance.now()
    try {
      image = encodeVisionImage(canvas)
    } catch (error) {
      updateLayout(pageNum, {
        status: 'error',
        error: { code: 'PAGE_IMAGE_REJECTED', message: error instanceof Error ? error.message : String(error) },
      })
      return
    } finally {
      encodeMs = performance.now() - encodeStart
    }
    if (!isCurrent()) return

    const analyzeStart = performance.now()
    const result = await postJson('analyze-page', {
      fileId,
      page: pageNum,
      force: job.force === true,
      image,
      nativeText: {
        items: job.nativeInfo?.items ?? [],
        charCount: job.nativeInfo?.charCount ?? 0,
      },
      pageSize: job.nativeInfo?.pageSize,
    })
    analyzeRequestMs = performance.now() - analyzeStart
    if (!isCurrent()) return
    if (!result.ok) {
      updateLayout(pageNum, { status: 'error', error: result.error })
      return
    }
    updateLayout(pageNum, { status: 'ready', ...result.value })
    logPageTiming(job, {
      cached: result.value?.cached === true,
      cacheProbeMs,
      encodeMs,
      analyzeRequestMs,
      image: { width: image.width, height: image.height, mediaType: image.mediaType },
      host: result.value?.timings,
      usage: result.value?.usage,
    })
  }, [updateLayout])

  const pumpLayoutQueue = React.useCallback(() => {
    if (openRef.current !== true) return
    const queue = layoutQueueRef.current
    while (layoutActiveRef.current < LAYOUT_CONCURRENCY && queue.length > 0) {
      queue.sort((a, b) => compareLayoutJobs(a, b, currentPageRef.current))
      const job = queue.shift()
      layoutQueuedRef.current.delete(job.pageNum)
      const currentFile = fileRef.current
      if (currentFile === null || currentFile === undefined || currentFile.id !== job.fileId) continue
      if (job.force !== true && !withinRecognitionWindow(job.pageNum, currentPageRef.current)) {
        if (layoutsRef.current[job.pageNum]?.status === 'queued') {
          updateLayout(job.pageNum, { status: 'idle', error: undefined })
        }
        continue
      }
      layoutActiveRef.current += 1
      job.startedAt = performance.now()
      void runLayoutJob(job)
        .catch(error => {
          if (fileRef.current?.id === job.fileId && layoutJobsRef.current[job.pageNum] === job.token) {
            updateLayout(job.pageNum, {
              status: 'error',
              error: {
                code: 'PAPER_READER_CLIENT_ERROR',
                message: error instanceof Error ? error.message : String(error),
              },
            })
          }
        })
        .finally(() => {
          layoutActiveRef.current = Math.max(0, layoutActiveRef.current - 1)
          layoutPumpRef.current()
        })
    }
  }, [runLayoutJob, updateLayout])
  layoutPumpRef.current = pumpLayoutQueue

  React.useEffect(() => {
    if (open) {
      layoutPumpRef.current()
      return
    }
    // Do not start queued pages from a previous viewing session. A page's
    // canvas may have been released while the overlay was closed; on reopen
    // the freshly rendered pages enqueue themselves again.
    const queued = [...layoutQueuedRef.current]
    if (queued.length === 0) return
    layoutQueueRef.current = []
    layoutQueuedRef.current = new Set()
    for (const pageNum of queued) {
      if (layoutsRef.current[pageNum]?.status === 'queued') {
        updateLayout(pageNum, { status: 'idle', error: undefined })
      }
    }
  }, [open, currentPage, updateLayout])

  const ensureLayout = React.useCallback((pageNum, page, canvas, nativeInfo, force, pageTiming) => {
    const currentFile = fileRef.current
    if (currentFile === null || currentFile === undefined) return
    if (canvas.width === 0 || canvas.height === 0) return
    const status = layoutsRef.current[pageNum]?.status
    if (force !== true) {
      if (status === 'queued' || status === 'checking' || status === 'recognizing'
        || status === 'ready' || status === 'error') return
      if (!withinRecognitionWindow(pageNum, currentPageRef.current)) return
    } else if (status === 'queued' || status === 'checking' || status === 'recognizing') {
      return
    }
    if (layoutQueuedRef.current.has(pageNum)) return

    const fileId = currentFile.id
    const token = (layoutJobsRef.current[pageNum] ?? 0) + 1
    layoutJobsRef.current[pageNum] = token
    const job = {
      pageNum,
      page,
      canvas,
      nativeInfo,
      force: force === true,
      token,
      fileId,
      pageTiming,
      enqueuedAt: performance.now(),
      startedAt: 0,
      sequence: ++layoutSequenceRef.current,
    }
    layoutQueuedRef.current.add(pageNum)
    layoutQueueRef.current.push(job)
    updateLayout(pageNum, { status: 'queued', error: undefined })
    layoutPumpRef.current()
  }, [updateLayout])

  const handleAspect = React.useCallback((pageNum, aspect) => {
    if (!(aspect > 0) || !Number.isFinite(aspect)) return
    setAspects(previous => {
      if (previous[pageNum] !== undefined && Math.abs(previous[pageNum] - aspect) < 0.0005) return previous
      return { ...previous, [pageNum]: aspect }
    })
  }, [])

  const collapseTranslation = React.useCallback(() => {
    const active = document.activeElement
    const focusWasInBubble = active instanceof HTMLElement && active.closest('.pr-bubble') !== null
    const focusWasLost = active === document.body || active === null
    translationRequestRef.current += 1
    setActiveTarget(null)
    setActiveTranslation(null)
    if (focusWasInBubble || focusWasLost) {
      requestAnimationFrame(() => {
        const panel = panelRef.current
        if (panel === null) return
        if (document.activeElement === document.body || !panel.contains(document.activeElement)) {
          closeButtonRef.current?.focus()
        }
      })
    }
  }, [])

  const startTranslation = React.useCallback(async (pageNum, block, ignoreClientCache) => {
    const currentFile = fileRef.current
    if (currentFile === null || currentFile === undefined) return
    if (block === null || block === undefined || block.type === 'image' || block.translatable !== true) return
    const fileId = currentFile.id
    const translationModel = statusRef.current?.translation
    const modelKey = translationModel?.available === true
      ? `${translationModel.provider}/${translationModel.model}`
      : ''
    const cacheKey = `${translationCacheKey(pageNum, block)}:${modelKey}`
    const requestId = translationRequestRef.current + 1
    translationRequestRef.current = requestId
    setActiveTarget({ page: pageNum, blockId: block.id })
    setActiveTranslation({ page: pageNum, blockId: block.id, type: block.type, status: 'loading' })

    const cached = translationsRef.current[cacheKey]
    if (ignoreClientCache !== true && cached !== undefined) {
      setActiveTranslation({
        page: pageNum,
        blockId: block.id,
        type: block.type,
        status: 'ready',
        text: cached.text,
        model: { provider: cached.provider, model: cached.model },
        cached: true,
      })
      return
    }

    const response = await postJson('translate', {
      fileId,
      page: pageNum,
      blockId: block.id,
      type: block.type,
      text: block.text,
      targetLang: 'zh-CN',
    })
    if (requestId !== translationRequestRef.current || fileRef.current?.id !== fileId) return
    if (response.ok) {
      const record = {
        text: response.value.translation,
        provider: response.value.model.provider,
        model: response.value.model.model,
      }
      translationsRef.current = { ...translationsRef.current, [cacheKey]: record }
      setActiveTranslation({
        page: pageNum,
        blockId: block.id,
        type: block.type,
        status: 'ready',
        text: record.text,
        model: { provider: record.provider, model: record.model },
        cached: response.value.cached === true,
      })
    } else {
      setActiveTranslation({
        page: pageNum,
        blockId: block.id,
        type: block.type,
        status: 'error',
        error: response.error,
      })
    }
  }, [])

  const handleBlockClick = (pageNum, block) => {
    const next = nextTranslationTarget(activeTarget, pageNum, block.id)
    if (next === null) {
      collapseTranslation()
      return
    }
    void startTranslation(pageNum, block, false)
  }

  const retryTranslation = () => {
    const target = activeTargetRef.current
    if (target === null) return
    const layout = layoutsRef.current[target.page]
    const block = Array.isArray(layout?.blocks)
      ? layout.blocks.find(candidate => candidate.id === target.blockId)
      : undefined
    if (block !== undefined) void startTranslation(target.page, block, true)
  }

  const handleFile = React.useCallback(async picked => {
    if (picked === null || picked === undefined || openingRef.current) return
    if (!/\.pdf$/i.test(picked.name ?? '') && picked.type !== 'application/pdf') {
      setUploadError({ kind: 'invalid' })
      return
    }
    openingRef.current = true
    setOpening(true)
    setUploadError(null)
    try {
      const buffer = await picked.arrayBuffer()
      const fileId = await sha256FileId(buffer)
      const doc = await openPdf(new Uint8Array(buffer))
      const firstPage = await doc.getPage(1)
      const firstViewport = firstPage.getViewport({ scale: 1 })
      const aspect = firstViewport.width / firstViewport.height
      const previousDoc = pdfDocRef.current
      const nextFile = { id: fileId, name: picked.name ?? 'document.pdf', size: picked.size, numPages: doc.numPages }

      layoutJobsRef.current = {}
      layoutQueueRef.current = []
      layoutQueuedRef.current = new Set()
      layoutsRef.current = {}
      setPageLayouts({})
      translationsRef.current = {}
      translationRequestRef.current += 1
      setActiveTarget(null)
      setActiveTranslation(null)
      setAspects({})
      setDefaultAspect(aspect)
      currentPageRef.current = 1
      setCurrentPage(1)
      setPageInput('1')
      setZoom(1)
      zoomAnchorRef.current = null
      scrollMemoryRef.current = { top: 0, left: 0, fileId: nextFile.id }
      fileRef.current = nextFile
      setFile(nextFile)
      pdfDocRef.current = doc
      setPdfDoc(doc)
      if (previousDoc !== null && previousDoc !== undefined && previousDoc !== doc) {
        try { await previousDoc.destroy() } catch { /* the old document is already unreachable */ }
      }
      requestAnimationFrame(() => {
        const node = bodyNodeRef.current
        if (node !== null) node.scrollTop = 0
      })
    } catch (error) {
      if (error?.code === 'FILE_HASH_UNAVAILABLE') {
        setUploadError({ kind: 'hash' })
      } else {
        setUploadError({ kind: 'open', message: error instanceof Error ? error.message : String(error) })
      }
    } finally {
      openingRef.current = false
      setOpening(false)
    }
  }, [])

  const openFilePicker = () => {
    if (openingRef.current) return
    fileInputRef.current?.click()
  }

  const handleFileInput = event => {
    const picked = event.target.files?.[0]
    event.target.value = ''
    if (picked !== undefined) void handleFile(picked)
  }

  const handleScroll = React.useCallback(() => {
    const scroller = bodyNodeRef.current
    if (scroller === null) return
    scrollMemoryRef.current = {
      top: scroller.scrollTop,
      left: scroller.scrollLeft,
      fileId: fileRef.current?.id ?? null,
    }
    const scrollerTop = scroller.getBoundingClientRect().top
    let best = 1
    for (const element of scroller.querySelectorAll('[data-pdf-page]')) {
      const rect = element.getBoundingClientRect()
      if (rect.top - scrollerTop <= 100) best = Number(element.dataset.pdfPage)
    }
    if (best !== currentPageRef.current) {
      currentPageRef.current = best
      setCurrentPage(best)
      setPageInput(String(best))
    }
  }, [])

  const closeReader = React.useCallback(() => {
    const scroller = bodyNodeRef.current
    if (scroller !== null) {
      scrollMemoryRef.current = {
        top: scroller.scrollTop,
        left: scroller.scrollLeft,
        fileId: fileRef.current?.id ?? null,
      }
    }
    readerStore.setOpen(false)
  }, [])

  const goToPage = value => {
    const currentFile = fileRef.current
    if (currentFile === null || currentFile === undefined) return
    const requested = Number.parseInt(String(value), 10)
    if (!Number.isInteger(requested)) {
      setPageInput(String(currentPageRef.current))
      return
    }
    const target = Math.min(currentFile.numPages, Math.max(1, requested))
    currentPageRef.current = target
    setCurrentPage(target)
    setPageInput(String(target))
    const scroller = bodyNodeRef.current
    const element = scroller?.querySelector(`[data-pdf-page="${target}"]`)
    if (scroller !== null && element !== null && element !== undefined) {
      const delta = element.getBoundingClientRect().top - scroller.getBoundingClientRect().top
      scroller.scrollTo({ top: scroller.scrollTop + delta - 12, behavior: 'smooth' })
    }
  }

  const captureZoomAnchor = () => {
    const scroller = bodyNodeRef.current
    if (scroller === null) return null
    const scrollerRect = scroller.getBoundingClientRect()
    const readingLine = scrollerRect.top + 100
    for (const element of scroller.querySelectorAll('[data-pdf-page]')) {
      const card = element.querySelector('.pr-page-card')
      if (card === null) continue
      const rect = card.getBoundingClientRect()
      if (rect.height > 0 && rect.top <= readingLine && rect.bottom > readingLine) {
        return {
          page: Number(element.dataset.pdfPage),
          relative: (readingLine - rect.top) / rect.height,
        }
      }
    }
    return null
  }

  const changeZoom = delta => {
    const next = Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom + delta)) * 100) / 100
    if (next === zoom) return
    zoomAnchorRef.current = captureZoomAnchor()
    setZoom(next)
  }

  const fitZoom = () => {
    if (zoom === 1) return
    zoomAnchorRef.current = captureZoomAnchor()
    setZoom(1)
  }

  const handleDrop = event => {
    event.preventDefault()
    setDragActive(false)
    const picked = event.dataTransfer?.files?.[0]
    if (picked !== undefined) void handleFile(picked)
  }

  // Restore the reading position after the overlay is closed and reopened.
  React.useLayoutEffect(() => {
    if (!open || scrollEl === null) return undefined
    const memory = scrollMemoryRef.current
    if (memory.fileId === null || memory.fileId !== (fileRef.current?.id ?? null)) return undefined
    const frame = requestAnimationFrame(() => {
      scrollEl.scrollTop = memory.top
      scrollEl.scrollLeft = memory.left
      handleScroll()
    })
    return () => cancelAnimationFrame(frame)
  }, [open, scrollEl, handleScroll])

  // Preserve the reading point while page heights change with zoom.
  React.useLayoutEffect(() => {
    const anchor = zoomAnchorRef.current
    if (anchor === null) return
    zoomAnchorRef.current = null
    const scroller = bodyNodeRef.current
    if (scroller === null) return
    const pageElement = scroller.querySelector(`[data-pdf-page="${anchor.page}"]`)
    const card = pageElement?.querySelector('.pr-page-card')
    if (card === null || card === undefined) return
    const scrollerRect = scroller.getBoundingClientRect()
    const cardRect = card.getBoundingClientRect()
    const targetY = scrollerRect.top + 100
    const currentY = cardRect.top + anchor.relative * cardRect.height
    const delta = currentY - targetY
    if (Math.abs(delta) > 0.5) scroller.scrollTop += delta
    handleScroll()
  }, [zoom, handleScroll])

  // Modal focus, Escape handling, document-level Tab trapping, and body scroll lock.
  React.useEffect(() => {
    if (!open) return undefined
    const previousFocus = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const timer = setTimeout(() => closeButtonRef.current?.focus(), 0)
    const onKeyDown = event => {
      if (event.key === 'Escape') {
        event.preventDefault()
        if (activeTargetRef.current !== null) collapseTranslation()
        else closeReader()
        return
      }
      if (event.key !== 'Tab') return
      const panel = panelRef.current
      if (panel === null) return
      const focusable = Array.from(panel.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      )).filter(element => element.getClientRects().length > 0)
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement
      if (!panel.contains(active)) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
      } else if (event.shiftKey && active === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus()
    }
  }, [open, collapseTranslation, closeReader])

  // Release the loaded PDF when the plugin itself is unloaded.
  React.useEffect(() => () => {
    const doc = pdfDocRef.current
    if (doc !== null && doc !== undefined) {
      try { void doc.destroy() } catch { /* ignore teardown */ }
    }
  }, [])

  if (!open) return null

  const fitWidth = fittedPageWidth(bodyWidth || 800)
  const pageWidthPx = fitWidth * zoom
  const pageNumbers = file === null ? [] : Array.from({ length: file.numPages }, (_, index) => index + 1)
  const recognizedCount = Object.values(pageLayouts).filter(layout => layout?.status === 'ready').length

  const uploadMessage = uploadError === null
    ? null
    : uploadError.kind === 'invalid'
      ? t('upload.invalidType')
      : uploadError.kind === 'hash'
        ? t('upload.hashUnavailable')
        : t('upload.error', { message: uploadError.message ?? '' })
  const statusWarnings = []
  if (status.error !== null) statusWarnings.push(localizedError(status.error, t))
  if (!status.loading && status.vision !== null && status.vision.available !== true) {
    statusWarnings.push(localizedError({ code: status.vision.code, message: status.vision.message }, t))
  }
  if (!status.loading && status.translation !== null && status.translation.available !== true) {
    statusWarnings.push(t('status.translationUnavailable'))
  }

  const visionText = status.loading
    ? t('status.loading')
    : status.vision?.available === true
      ? t('status.vision', { model: status.vision.model, provider: status.vision.provider })
      : t('status.visionUnavailable')
  const translationText = status.loading
    ? null
    : status.translation?.available === true
      ? t('status.translation', { provider: status.translation.provider, model: status.translation.model })
      : t('status.translationUnavailable')

  return (
    <div className="pr-overlay" role="dialog" aria-modal="true" aria-label={t('reader.aria')}>
      <div className="pr-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) closeReader() }} />
      <section className="pr-panel" ref={panelRef}>
        <input
          ref={fileInputRef}
          className="pr-file-input"
          type="file"
          accept="application/pdf,.pdf"
          onChange={handleFileInput}
        />

        <header className="pr-header">
          <div className="pr-heading">
            <h1 className="pr-title">{t('reader.title')}</h1>
            <p className="pr-subtitle">{t('reader.subtitle')}</p>
          </div>
          <div className="pr-file" title={file?.name}>
            {file !== null ? file.name : ''}
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="pr-icon-button"
            aria-label={t('reader.close')}
            title={t('reader.close')}
            onClick={closeReader}
          >
            <CloseIcon size={18} />
          </button>
        </header>

        {file !== null && (
          <div className="pr-toolbar">
            <div className="pr-toolbar-group">
              <button
                type="button"
                className="pr-icon-button"
                aria-label={t('toolbar.prev')}
                title={t('toolbar.prev')}
                disabled={currentPage <= 1}
                onClick={() => goToPage(currentPage - 1)}
              >
                <ChevronLeftIcon />
              </button>
              <input
                className="pr-input"
                value={pageInput}
                inputMode="numeric"
                aria-label={t('toolbar.pageAria')}
                onChange={event => setPageInput(event.target.value.replace(/[^\d]/g, ''))}
                onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); goToPage(pageInput) } }}
                onBlur={() => { if (pageInput === '') setPageInput(String(currentPage)) }}
              />
              <span>/ {file.numPages}</span>
              <button
                type="button"
                className="pr-icon-button"
                aria-label={t('toolbar.next')}
                title={t('toolbar.next')}
                disabled={currentPage >= file.numPages}
                onClick={() => goToPage(currentPage + 1)}
              >
                <ChevronRightIcon />
              </button>
              <button type="button" className="pr-button pr-button-quiet" onClick={() => goToPage(pageInput)}>
                {t('toolbar.go')}
              </button>
            </div>
            <span className="pr-toolbar-separator" aria-hidden="true" />
            <div className="pr-toolbar-group">
              <button
                type="button"
                className="pr-icon-button"
                aria-label={t('toolbar.zoomOut')}
                title={t('toolbar.zoomOut')}
                disabled={zoom <= ZOOM_MIN}
                onClick={() => changeZoom(-ZOOM_STEP)}
              >
                <ZoomOutIcon />
              </button>
              <span className="pr-nowrap">{t('toolbar.zoomLabel', { value: Math.round(zoom * 100) })}</span>
              <button
                type="button"
                className="pr-icon-button"
                aria-label={t('toolbar.zoomIn')}
                title={t('toolbar.zoomIn')}
                disabled={zoom >= ZOOM_MAX}
                onClick={() => changeZoom(ZOOM_STEP)}
              >
                <ZoomInIcon />
              </button>
              <button
                type="button"
                className="pr-icon-button"
                aria-label={t('toolbar.fit')}
                title={t('toolbar.fit')}
                onClick={fitZoom}
              >
                <FitWidthIcon />
              </button>
            </div>
            <span className="pr-toolbar-separator" aria-hidden="true" />
            <div className="pr-toolbar-group">
              <button
                type="button"
                className="pr-button pr-button-quiet"
                onClick={openFilePicker}
                disabled={opening}
                aria-busy={opening}
              >
                {opening ? <span className="pr-spinner" /> : <UploadIcon size={14} />}
                <span>{opening ? t('upload.opening') : t('toolbar.changeFile')}</span>
              </button>
            </div>
            <span className="pr-toolbar-note">{t('toolbar.recognized', { ready: recognizedCount, total: file.numPages })}</span>
          </div>
        )}

        {uploadMessage !== null && (
          <div className="pr-banner pr-banner-error" role="alert">
            <span className="pr-banner-text">{uploadMessage}</span>
            <button type="button" className="pr-link" onClick={openFilePicker}>
              {t('upload.retryChoose')}
            </button>
          </div>
        )}

        {statusWarnings.length > 0 && (
          <div className="pr-banner" role="status">
            <span className="pr-banner-text">{statusWarnings.join(' ')}</span>
            <button type="button" className="pr-link" onClick={() => void refreshStatus()}>
              {t('common.refresh')}
            </button>
          </div>
        )}

        <div
          className="pr-body"
          ref={setBodyNode}
          onScroll={handleScroll}
          onDragOver={event => { event.preventDefault(); if (!dragActive) setDragActive(true) }}
          onDragLeave={event => { event.preventDefault(); setDragActive(false) }}
          onDrop={handleDrop}
        >
          {file === null || pdfDoc === null ? (
            <div className="pr-upload">
              <div className="pr-upload-art" aria-hidden="true">
                <FileTextIcon size={30} />
              </div>
              <h2>{t('upload.title')}</h2>
              <p>{t('upload.hint')}</p>
              <div className={`pr-dropzone${dragActive ? ' pr-dropzone-active' : ''}`}>
                <button type="button" className="pr-button" onClick={openFilePicker} disabled={opening}>
                  {opening ? <span className="pr-spinner" /> : <UploadIcon size={15} />}
                  <span>{opening ? t('upload.opening') : t('upload.choose')}</span>
                </button>
                <span className="pr-dropzone-hint">{t('upload.drop')}</span>
              </div>
              <ul className="pr-upload-points">
                <li>{t('upload.points1')}</li>
                <li>{t('upload.points2')}</li>
                <li>{t('upload.points3')}</li>
                <li>{t('upload.points4')}</li>
              </ul>
              <p className="pr-upload-privacy">{t('upload.privacy')}</p>
            </div>
          ) : (
            <div className="pr-pages">
              {pageNumbers.map(pageNum => {
                const aspect = aspects[pageNum] ?? defaultAspect
                const pageTranslation = activeTarget !== null && activeTarget.page === pageNum
                  && activeTranslation !== null && activeTranslation.blockId === activeTarget.blockId
                  ? activeTranslation
                  : null
                return (
                  <PdfPage
                    key={`${file.id}:${pageNum}`}
                    pdfDoc={pdfDoc}
                    pageNum={pageNum}
                    currentPage={currentPage}
                    widthPx={pageWidthPx}
                    aspect={aspect}
                    scrollEl={scrollEl}
                    t={t}
                    ensureLayout={ensureLayout}
                    layout={pageLayouts[pageNum]}
                    translation={pageTranslation}
                    onBlockClick={block => handleBlockClick(pageNum, block)}
                    onBackgroundClick={collapseTranslation}
                    onCloseTranslation={collapseTranslation}
                    onRetryTranslation={retryTranslation}
                    onAspect={handleAspect}
                  />
                )
              })}
            </div>
          )}
        </div>

        <footer className="pr-footer">
          <span className="pr-footer-legend">{t('reader.legend')}</span>
          <span className="pr-footer-status">
            <span title={visionText}>{visionText}</span>
            {translationText !== null && <span title={translationText}>{translationText}</span>}
          </span>
        </footer>
      </section>
    </div>
  )
}
