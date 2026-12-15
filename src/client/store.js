/** Tiny module-level store shared by the open button and the reader overlay. */
const listeners = new Set()

export const readerStore = {
  open: false,
  subscribe(listener) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  setOpen(value) {
    const next = value === true
    if (next === readerStore.open) return
    readerStore.open = next
    for (const listener of [...listeners]) listener()
  },
  toggle() {
    readerStore.setOpen(!readerStore.open)
  },
}
