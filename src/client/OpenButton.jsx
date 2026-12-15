import React from 'react'
import { PaperReaderIcon } from './icons.jsx'
import { readerStore } from './store.js'
import { useTranslator } from './hooks.js'

/** Sidebar-footer action that opens the frame-wide reader overlay. */
export function OpenButton({ wide = true, ctx }) {
  const t = useTranslator(ctx)
  return (
    <button
      type="button"
      className={`pr-open${wide ? '' : ' pr-open-rail'}`}
      aria-label={t('open.title')}
      title={wide ? undefined : t('open.label')}
      onClick={() => readerStore.setOpen(true)}
    >
      <span className="pr-open-icon">
        <PaperReaderIcon size={wide ? 16 : 18} />
      </span>
      {wide && <span className="pr-open-label">{t('open.label')}</span>}
    </button>
  )
}
