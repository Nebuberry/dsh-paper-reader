import React from 'react'
import { PaperReaderIcon } from './icons.jsx'
import { readerStore } from './store.js'
import { useReaderOpen, useTranslator } from './hooks.js'

/**
 * Compact session-header entry point. It opens the same reader overlay as the
 * sidebar-footer action, so the reader stays reachable if another plugin also
 * occupies the shared footer row.
 */
export function HeaderUtilityButton({ ctx }) {
  const t = useTranslator(ctx)
  const open = useReaderOpen()
  return (
    <button
      type="button"
      className="pr-utility"
      aria-label={t('open.title')}
      aria-haspopup="dialog"
      aria-expanded={open}
      title={t('open.label')}
      onClick={() => readerStore.setOpen(true)}
    >
      <PaperReaderIcon size={17} />
    </button>
  )
}
