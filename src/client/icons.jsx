import React from 'react'

function Svg({ size = 16, children, ...rest }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  )
}

/** A paper sheet with text lines and a small translation bubble. */
export function PaperReaderIcon({ size = 18 }) {
  return (
    <Svg size={size}>
      <path d="M6.5 3.5h8.2l3.3 3.4v13.6H6.5z" />
      <path d="M14.7 3.5v3.4h3.3" />
      <path d="M9.2 10.2h5.6M9.2 13h3.6" />
      <path d="M12.4 16.1h6.1v3.6l-1.8-1.1h-4.3z" fill="currentColor" stroke="none" opacity="0.92" />
      <path d="M14 17.4h3" style={{ stroke: 'var(--dsw-alias-bg-layer-1)' }} strokeWidth="1.1" />
    </Svg>
  )
}

export function CloseIcon({ size = 16 }) {
  return (
    <Svg size={size}>
      <path d="M6 6l12 12M18 6L6 18" />
    </Svg>
  )
}

export function CopyIcon({ size = 16 }) {
  return (
    <Svg size={size}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
    </Svg>
  )
}

export function CheckIcon({ size = 16 }) {
  return (
    <Svg size={size}>
      <path d="M5.5 12.5l4.2 4.2L18.5 7.5" />
    </Svg>
  )
}

export function ChevronLeftIcon({ size = 16 }) {
  return (
    <Svg size={size}>
      <path d="M14.5 5.5L8 12l6.5 6.5" />
    </Svg>
  )
}

export function ChevronRightIcon({ size = 16 }) {
  return (
    <Svg size={size}>
      <path d="M9.5 5.5L16 12l-6.5 6.5" />
    </Svg>
  )
}

export function ZoomInIcon({ size = 16 }) {
  return (
    <Svg size={size}>
      <circle cx="10.8" cy="10.8" r="6.3" />
      <path d="M15.4 15.4L20 20M10.8 8v5.6M8 10.8h5.6" />
    </Svg>
  )
}

export function ZoomOutIcon({ size = 16 }) {
  return (
    <Svg size={size}>
      <circle cx="10.8" cy="10.8" r="6.3" />
      <path d="M15.4 15.4L20 20M8 10.8h5.6" />
    </Svg>
  )
}

export function FitWidthIcon({ size = 16 }) {
  return (
    <Svg size={size}>
      <path d="M4 6.5v11M20 6.5v11M7 12h10M7 12l2.5-2.5M7 12l2.5 2.5M17 12l-2.5-2.5M17 12l-2.5 2.5" />
    </Svg>
  )
}

export function UploadIcon({ size = 16 }) {
  return (
    <Svg size={size}>
      <path d="M12 15.5V4.5M8 8.5l4-4 4 4M5 15.5v3.2h14v-3.2" />
    </Svg>
  )
}

export function RefreshIcon({ size = 16 }) {
  return (
    <Svg size={size}>
      <path d="M19 8.5A8 8 0 1 0 20 14" />
      <path d="M19 4.5v4h-4" />
    </Svg>
  )
}

export function FileTextIcon({ size = 28 }) {
  return (
    <Svg size={size} strokeWidth="1.4">
      <path d="M6.5 3.5h8.2l3.3 3.4v13.6H6.5z" />
      <path d="M14.7 3.5v3.4h3.3" />
      <path d="M9.2 10.2h5.6M9.2 13h5.6M9.2 15.8h3.8" />
    </Svg>
  )
}
