import React from 'react'
import { CSS } from './styles.js'
import { DICTIONARIES, NS } from './i18n.js'
import { installPdfWorker, revokePdfWorker } from './pdf.js'
import { OpenButton } from './OpenButton.jsx'
import { HeaderUtilityButton } from './HeaderUtilityButton.jsx'
import { ReaderOverlay } from './ReaderOverlay.jsx'

const plugin = {
  name: 'dsh-paper-reader',

  inject: ['slots', 'locale'],

  apply(ctx) {
    ctx.effect(
      () => ctx.locale.register(NS, { zh: DICTIONARIES.zh, en: DICTIONARIES.en }),
      'paper-reader: locale dictionaries',
    )

    const t = ctx.locale.bind(NS)

    const workerUrl = installPdfWorker()
    ctx.effect(() => () => revokePdfWorker(workerUrl), 'paper-reader: PDF.js worker URL')

    const style = document.createElement('style')
    style.setAttribute('data-dsh-paper-reader', '')
    style.textContent = CSS
    ctx.effect(() => {
      document.head.appendChild(style)
      return () => style.remove()
    }, 'paper-reader: styles')

    ctx.effect(
      () => ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
        name: 'sidebar.footer.action',
        id: 'paper-reader.open',
        order: 20,
        label: () => t('open.label'),
      }, props => <OpenButton {...props} ctx={ctx} />)),
      'paper-reader: sidebar action',
    )

    ctx.effect(
      () => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay',
        id: 'paper-reader.overlay',
        order: 100,
      }, props => <ReaderOverlay {...props} ctx={ctx} />)),
      'paper-reader: reader overlay',
    )

    ctx.effect(
      () => ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
        name: 'conversation.session.header.utilities',
        id: 'paper-reader.header',
        order: -1,
        label: () => t('open.label'),
      }, props => <HeaderUtilityButton {...props} ctx={ctx} />)),
      'paper-reader: session header action',
    )
  },
}

export default plugin
