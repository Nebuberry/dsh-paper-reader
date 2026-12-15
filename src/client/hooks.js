/** Small shared React hooks for the paper reader. */
import React from 'react'
import { NS } from './i18n.js'
import { readerStore } from './store.js'

/** Bound translator that re-renders when the active locale changes. */
export function useTranslator(ctx) {
  const t = React.useMemo(() => ctx.locale.bind(NS), [ctx])
  const [, force] = React.useReducer(value => value + 1, 0)
  React.useEffect(() => ctx.locale.subscribe(() => force()), [ctx])
  return t
}

/** Subscribe to the module-level open/closed store. */
export function useReaderOpen() {
  const [open, setOpen] = React.useState(readerStore.open)
  React.useEffect(() => readerStore.subscribe(() => setOpen(readerStore.open)), [])
  return open
}
