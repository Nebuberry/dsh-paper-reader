import React from 'react'
import { CheckIcon, CloseIcon, CopyIcon } from './icons.jsx'
import { bubbleStyle, blockStyle } from './lib/geometry.js'
import { localizedError } from './lib/errors.js'
import { nativeItemsFromTextContent } from './lib/native-text.js'
import { withinRecognitionWindow } from './lib/schedule.js'
import { copyText } from './lib/clipboard.js'
import { MarkdownTranslation } from './MarkdownTranslation.jsx'

const MAX_PAGE_IMAGE_SIDE = 2400
const MAX_RENDER_SCALE = 2.6

function typeLabel(t, type) {
  const key = `block.type.${type}`
  const label = t(key)
  return label === key ? t('block.type.other') : label
}

function textExcerpt(text, limit = 56) {
  const normalized = String(text ?? '').replace(/\s+/g, ' ').trim()
  return normalized.length > limit ? `${normalized.slice(0, limit - 1)}…` : normalized
}

function dotClass(status) {
  if (status === 'ready') return 'pr-dot pr-dot-ready'
  if (status === 'error') return 'pr-dot pr-dot-error'
  if (status === 'queued' || status === 'checking' || status === 'recognizing') return 'pr-dot pr-dot-busy'
  return 'pr-dot'
}

function statusKey(status) {
  if (status === 'queued') return 'page.status.queued'
  if (status === 'checking') return 'page.status.checking'
  if (status === 'recognizing') return 'page.status.recognizing'
  if (status === 'error') return 'page.status.error'
  if (status === 'ready') return 'page.status.ready'
  return 'page.status.idle'
}

/**
 * One lazily rendered PDF page plus its transparent interaction overlay.
 *
 * Coordinates are always percentages of this page card. Scrolling never
 * changes them; zoom changes only the card's pixel width and height, so both
 * the page canvas and every block stay aligned.
 */
export function PdfPage({
  pdfDoc,
  pageNum,
  currentPage,
  widthPx,
  aspect,
  scrollEl,
  t,
  ensureLayout,
  layout,
  translation,
  onBlockClick,
  onBackgroundClick,
  onCloseTranslation,
  onRetryTranslation,
  onAspect,
}) {
  const cardRef = React.useRef(null)
  const canvasRef = React.useRef(null)
  const pageDataRef = React.useRef(null)
  const [near, setNear] = React.useState(false)
  const [renderError, setRenderError] = React.useState(null)
  const [renderAttempt, setRenderAttempt] = React.useState(0)
  const [rendered, setRendered] = React.useState(false)
  const [copyState, setCopyState] = React.useState('idle')
  const copyTimerRef = React.useRef(null)

  const status = layout?.status ?? 'idle'
  const blocks = React.useMemo(
    () => (status === 'ready' && Array.isArray(layout?.blocks)
      ? layout.blocks.filter(block => block.translatable === true
        && typeof block.text === 'string' && block.text.trim() !== '')
      : []),
    [layout, status],
  )
  const heightPx = Math.max(1, widthPx / aspect)
  const translationCopyKey = translation?.status === 'ready' && typeof translation.text === 'string'
    ? `${translation.blockId}:${translation.text}`
    : ''

  React.useEffect(() => {
    setCopyState('idle')
  }, [translationCopyKey])

  React.useEffect(() => () => {
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
  }, [])

  // Lazy window: only pages close to the scroll viewport render and recognize.
  React.useEffect(() => {
    const element = cardRef.current
    if (element === null || scrollEl === null) return undefined
    if (typeof IntersectionObserver !== 'function') {
      setNear(true)
      return undefined
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setNear(true)
      else if (entries.length > 0) setNear(false)
    }, { root: scrollEl, rootMargin: '700px 0px' })
    observer.observe(element)
    return () => observer.disconnect()
  }, [scrollEl])

  // Release the canvas bitmap when the page leaves the lazy window.
  React.useEffect(() => {
    if (near === false) {
      setRendered(false)
      if (canvasRef.current !== null) {
        canvasRef.current.width = 0
        canvasRef.current.height = 0
        pageDataRef.current = null
      }
    }
  }, [near])

  // Render the page, extract native text, then ask the Host for its layout.
  React.useEffect(() => {
    if (near === false || pdfDoc === null) return undefined
    let cancelled = false
    const canvas = canvasRef.current
    if (canvas === null) return undefined
    setRenderError(null)
    setRendered(false)
    ;(async () => {
      try {
        const lookupStart = performance.now()
        const page = await pdfDoc.getPage(pageNum)
        const pageLookupMs = performance.now() - lookupStart
        if (cancelled) return
        const baseViewport = page.getViewport({ scale: 1 })
        onAspect(pageNum, baseViewport.width / baseViewport.height)
        const scale = Math.max(
          1,
          Math.min(MAX_RENDER_SCALE, MAX_PAGE_IMAGE_SIDE / baseViewport.width, MAX_PAGE_IMAGE_SIDE / baseViewport.height),
        )
        const viewport = page.getViewport({ scale })
        canvas.width = Math.max(1, Math.floor(viewport.width))
        canvas.height = Math.max(1, Math.floor(viewport.height))
        const context = canvas.getContext('2d', { alpha: false })
        if (context === null) throw new Error('2D canvas context is unavailable')
        const renderStart = performance.now()
        await page.render({ canvasContext: context, viewport }).promise
        const renderMs = performance.now() - renderStart
        if (cancelled) return
        let nativeInfo = {
          pageSize: { width: baseViewport.width, height: baseViewport.height },
          items: [],
          charCount: 0,
        }
        const nativeStart = performance.now()
        try {
          const textContent = await page.getTextContent()
          if (cancelled) return
          nativeInfo = {
            pageSize: { width: baseViewport.width, height: baseViewport.height },
            ...nativeItemsFromTextContent(textContent.items, baseViewport),
          }
        } catch {
          // A page without a usable text layer is still readable and can be
          // recognized by the vision model; native text is an optimization.
        }
        const nativeTextMs = performance.now() - nativeStart
        if (cancelled) return
        const timing = {
          pageLookupMs,
          renderMs,
          nativeTextMs,
          renderScale: scale,
          renderWidth: canvas.width,
          renderHeight: canvas.height,
        }
        pageDataRef.current = { page, canvas, nativeInfo, timing }
        setRendered(true)
        ensureLayout(pageNum, page, canvas, nativeInfo, false, timing)
      } catch (error) {
        if (!cancelled) {
          setRendered(false)
          setRenderError(error instanceof Error ? error.message : String(error))
        }
      }
    })()
    return () => { cancelled = true }
  }, [near, pdfDoc, pageNum, ensureLayout, onAspect, renderAttempt])

  const retryLayout = React.useCallback(() => {
    const data = pageDataRef.current
    if (data !== null) {
      ensureLayout(pageNum, data.page, data.canvas, data.nativeInfo, true, data.timing)
    } else {
      setRenderAttempt(value => value + 1)
    }
  }, [ensureLayout, pageNum])

  // When scrolling makes another page current, enqueue the current page and
  // its immediate neighbor that are already rendered near the viewport.
  React.useEffect(() => {
    if (near === false || rendered === false || currentPage === undefined) return
    if (!withinRecognitionWindow(pageNum, currentPage)) return
    const data = pageDataRef.current
    if (data !== null) {
      ensureLayout(pageNum, data.page, data.canvas, data.nativeInfo, false, data.timing)
    }
  }, [currentPage, near, rendered, pageNum, ensureLayout])

  const retryRender = React.useCallback(() => {
    setRenderError(null)
    setRenderAttempt(value => value + 1)
  }, [])

  const activeBlock = rendered === false || translation === null || translation === undefined
    ? null
    : blocks.find(block => block.id === translation.blockId) ?? null
  const activeBlockId = activeBlock === null ? null : activeBlock.id
  const bubble = activeBlock === null ? null : bubbleStyle(activeBlock.bbox, widthPx, heightPx)
  const copyLabel = copyState === 'copied'
    ? t('bubble.copied')
    : copyState === 'failed' ? t('bubble.copyFailed') : t('bubble.copy')

  const handleCopyTranslation = React.useCallback(async () => {
    if (translation?.status !== 'ready' || typeof translation.text !== 'string') return
    const copied = await copyText(translation.text)
    setCopyState(copied ? 'copied' : 'failed')
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null
      setCopyState('idle')
    }, 1600)
  }, [translation])

  const busy = status === 'queued' || status === 'checking' || status === 'recognizing'
  const hintText = status === 'queued'
    ? t('page.status.queued')
    : status === 'checking'
    ? t('page.status.checking')
    : status === 'recognizing' ? t('page.recognizingHint') : null

  return (
    <div className="pr-page-block" data-pdf-page={pageNum} id={`pr-page-${pageNum}`}>
      <div
        ref={cardRef}
        className="pr-page-card"
        style={{ width: `${Math.round(widthPx)}px`, aspectRatio: `${aspect}` }}
      >
        <div className="pr-page-placeholder">
          {near ? t('page.rendering') : t('page.label', { page: pageNum })}
        </div>
        <canvas
          ref={canvasRef}
          className="pr-page-canvas"
          style={{ visibility: rendered ? 'visible' : 'hidden' }}
          aria-label={t('page.label', { page: pageNum })}
        />

        {rendered && (
          <div className="pr-page-bg-hit" aria-hidden="true" onClick={onBackgroundClick} />
        )}

        {rendered && status === 'ready' && blocks.length > 0 && (
          <div className="pr-page-overlay">
            {blocks.map(block => (
              <button
                key={block.id}
                type="button"
                className={`pr-block${activeBlockId === block.id ? ' pr-block-active' : ''}`}
                style={blockStyle(block.bbox)}
                aria-label={t('block.aria', {
                  type: typeLabel(t, block.type),
                  text: textExcerpt(block.text),
                })}
                aria-expanded={activeBlockId === block.id}
                onClick={event => {
                  event.stopPropagation()
                  onBlockClick(block)
                }}
              />
            ))}
          </div>
        )}

        {busy && hintText !== null && (
          <div className="pr-page-hint" role="status">
            <span className="pr-spinner" />
            <span>{hintText}</span>
          </div>
        )}

        {status === 'ready' && blocks.length === 0 && (
          <div className="pr-page-hint" role="status">{t('page.emptyHint')}</div>
        )}

        {status === 'error' && (
          <div className="pr-page-error" role="alert">
            <p className="pr-page-error-title">{t('page.errorTitle')}</p>
            <p className="pr-page-error-message">{localizedError(layout?.error, t)}</p>
            <button type="button" className="pr-button" onClick={retryLayout}>
              {t('page.retry')}
            </button>
          </div>
        )}

        {renderError !== null && (
          <div className="pr-page-error" role="alert">
            <p className="pr-page-error-title">{t('page.errorTitle')}</p>
            <p className="pr-page-error-message">{t('page.renderError', { message: renderError })}</p>
            <button type="button" className="pr-button" onClick={retryRender}>
              {t('common.retry')}
            </button>
          </div>
        )}

        {bubble !== null && translation !== null && (
          <div
            className="pr-bubble"
            style={bubble}
            role="group"
            aria-label={t('bubble.title')}
            onClick={event => event.stopPropagation()}
            onPointerDown={event => event.stopPropagation()}
          >
            <div className="pr-bubble-head">
              <span className="pr-bubble-title">{t('bubble.title')}</span>
              <span className="pr-bubble-type">{typeLabel(t, activeBlock.type)}</span>
              {translation.status === 'ready' && translation.cached === true && (
                <span className="pr-bubble-cached">{t('bubble.cached')}</span>
              )}
              <span className="pr-bubble-spacer" />
              {translation.status === 'ready' && (
                <button
                  type="button"
                  className={`pr-bubble-copy${copyState === 'copied' ? ' pr-bubble-copy-done' : ''}`}
                  aria-label={copyLabel}
                  title={copyLabel}
                  onClick={() => { void handleCopyTranslation() }}
                >
                  {copyState === 'copied' ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
                </button>
              )}
              <button
                type="button"
                className="pr-bubble-close"
                aria-label={t('bubble.close')}
                onClick={onCloseTranslation}
              >
                <CloseIcon size={13} />
              </button>
            </div>
            <div className="pr-bubble-body" aria-live="polite">
              {translation.status === 'loading' && (
                <div className="pr-bubble-loading" role="status">
                  <span className="pr-spinner" />
                  <span>{t('bubble.loading')}</span>
                </div>
              )}
              {translation.status === 'error' && (
                <div className="pr-bubble-error" role="alert">
                  <span>{localizedError(translation.error, t)}</span>
                  <button type="button" className="pr-button" onClick={onRetryTranslation}>
                    {t('bubble.retry')}
                  </button>
                </div>
              )}
              {translation.status === 'ready' && (
                <>
                  <MarkdownTranslation text={translation.text} />
                  {translation.model && (
                    <div className="pr-bubble-model">
                      {t('bubble.model', { model: `${translation.model.provider}/${translation.model.model}` })}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="pr-page-meta">
        <span className={dotClass(status)} aria-hidden="true" />
        <span>{t('page.label', { page: pageNum })}</span>
        <span>·</span>
        <span>{t(statusKey(status))}</span>
        {status === 'ready' && layout?.mode && (
          <>
            <span>·</span>
            <span className="pr-page-mode">
              {t(layout.mode === 'native-text' ? 'page.mode.native' : 'page.mode.ocr')}
            </span>
          </>
        )}
      </div>
    </div>
  )
}
