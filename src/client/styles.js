/** All paper-reader CSS. Every color comes from a DSH theme token. */
export const CSS = String.raw`
.pr-overlay,
.pr-overlay * {
  box-sizing: border-box;
}

.pr-open,
.pr-open * {
  box-sizing: border-box;
}

.pr-open {
  flex: 1 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  width: auto;
  max-width: 100%;
  height: 42px;
  margin: 0;
  padding: 0 10px 0 8px;
  border: none;
  border-radius: 12px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 14px;
  line-height: 20px;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
}

.pr-open:hover {
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
}

.pr-open:focus-visible,
.pr-utility:focus-visible,
.pr-button:focus-visible,
.pr-icon-button:focus-visible,
.pr-block:focus-visible,
.pr-bubble-close:focus-visible,
.pr-bubble-copy:focus-visible,
.pr-link:focus-visible,
.pr-input:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}

.pr-open-rail {
  flex: none;
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border-radius: 50%;
}

.pr-open-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pr-open-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.pr-utility {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}

.pr-utility:hover {
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
  color: var(--dsw-alias-label-primary);
}

.pr-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  pointer-events: auto;
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
}

.pr-backdrop {
  position: absolute;
  inset: 0;
  background: color-mix(in srgb, var(--dsw-alias-bg-overlay) 88%, transparent);
  backdrop-filter: blur(3px);
}

.pr-panel {
  position: relative;
  display: flex;
  flex-direction: column;
  width: min(1400px, 96vw);
  height: min(940px, 94vh);
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 16px;
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: 0 24px 64px color-mix(in srgb, var(--dsw-alias-label-primary) 20%, transparent);
}

.pr-header {
  flex: none;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 16px 12px 18px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}

.pr-heading {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.pr-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  line-height: 22px;
  color: var(--dsw-alias-label-primary);
}

.pr-subtitle {
  margin: 0;
  font-size: 12px;
  line-height: 16px;
  color: var(--dsw-alias-label-secondary);
}

.pr-file {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pr-icon-button {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}

.pr-icon-button:hover {
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
  color: var(--dsw-alias-label-primary);
}

.pr-icon-button:disabled {
  opacity: 0.4;
  cursor: default;
}

.pr-toolbar {
  flex: none;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 9px 16px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}

.pr-toolbar-group {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.pr-toolbar-separator {
  width: 1px;
  height: 20px;
  margin: 0 4px;
  background: var(--dsw-alias-border-l1);
}

.pr-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 11px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 13px;
  line-height: 18px;
  cursor: pointer;
  white-space: nowrap;
}

.pr-button:hover {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, var(--dsw-alias-bg-layer-2));
}

.pr-button:disabled {
  opacity: 0.45;
  cursor: default;
}

.pr-button-quiet {
  border-color: transparent;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
}

.pr-button-quiet:hover {
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
  color: var(--dsw-alias-label-primary);
}

.pr-input {
  width: 54px;
  height: 32px;
  padding: 0 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 7px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 13px;
  text-align: center;
}

.pr-toolbar-note {
  margin-left: auto;
  white-space: nowrap;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}

.pr-banner {
  flex: none;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin: 0;
  padding: 9px 18px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 18px;
}

.pr-banner-text {
  flex: 1;
  min-width: 0;
}

.pr-banner-error {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, var(--dsw-alias-bg-layer-1));
}

.pr-banner .pr-link {
  flex: none;
}

.pr-link {
  padding: 0;
  border: none;
  background: transparent;
  color: var(--dsw-alias-brand-primary);
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.pr-body {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  background: var(--dsw-alias-bg-base);
}

.pr-upload {
  width: min(680px, 100%);
  margin: 0 auto;
  padding: 42px 24px 36px;
  text-align: center;
}

.pr-upload-art {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
  margin-bottom: 14px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 18px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-brand-primary);
}

.pr-upload h2 {
  margin: 0 0 6px;
  font-size: 20px;
  font-weight: 600;
  line-height: 28px;
  color: var(--dsw-alias-label-primary);
}

.pr-upload p {
  margin: 0;
  font-size: 13px;
  line-height: 21px;
  color: var(--dsw-alias-label-secondary);
}

.pr-dropzone {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  margin: 22px 0 18px;
  padding: 26px 20px;
  border: 1px dashed var(--dsw-alias-border-l2);
  border-radius: 16px;
  background: var(--dsw-alias-bg-layer-1);
  transition: border-color 120ms ease, background 120ms ease;
}

.pr-dropzone-active {
  border-color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-bg-layer-1));
}

.pr-dropzone-hint {
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}

.pr-upload-points {
  display: grid;
  gap: 9px;
  margin: 0 0 18px;
  padding: 0;
  list-style: none;
  text-align: left;
}

.pr-upload-points li {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-primary);
}

.pr-upload-points li::before {
  flex: none;
  width: 6px;
  height: 6px;
  margin-top: 7px;
  border-radius: 50%;
  background: var(--dsw-alias-brand-primary);
  content: '';
}

.pr-upload-privacy {
  padding-top: 14px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  font-size: 12px;
  line-height: 19px;
  color: var(--dsw-alias-label-secondary);
}

.pr-upload-error {
  margin-top: 14px !important;
  padding: 9px 12px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 45%, var(--dsw-alias-border-l1));
  border-radius: 9px;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-state-error-primary) !important;
  text-align: left;
}

.pr-pages {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 18px;
  padding: 20px 24px 48px;
}

.pr-page-block {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  margin: 0 auto;
}

.pr-page-card {
  position: relative;
  flex: none;
  border-radius: 4px;
  background: var(--dsw-alias-bg-layer-2);
  box-shadow: 0 2px 12px color-mix(in srgb, var(--dsw-alias-label-primary) 12%, transparent);
}

.pr-page-canvas {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 4px;
  background: var(--dsw-alias-bg-layer-2);
}

.pr-page-bg-hit {
  position: absolute;
  inset: 0;
  z-index: 1;
  border: 0;
  border-radius: 4px;
  background: transparent;
  cursor: default;
}

.pr-page-placeholder {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 20px;
  text-align: center;
}

.pr-page-overlay {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
}

.pr-block {
  position: absolute;
  display: block;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: transparent;
  font-size: 0;
  line-height: 0;
  cursor: pointer;
  pointer-events: auto;
  -webkit-tap-highlight-color: transparent;
  transition: background 110ms ease, box-shadow 110ms ease;
}

.pr-block:hover {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent);
  box-shadow: inset 0 0 0 2px var(--dsw-alias-brand-primary);
}

.pr-block-active {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 20%, transparent);
  box-shadow: inset 0 0 0 2px var(--dsw-alias-brand-primary);
}

.pr-page-hint {
  position: absolute;
  top: 14px;
  left: 50%;
  z-index: 4;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: calc(100% - 24px);
  padding: 6px 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-bg-overlay) 92%, transparent);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 18px;
  transform: translateX(-50%);
  pointer-events: none;
  backdrop-filter: blur(6px);
  white-space: nowrap;
}

.pr-page-error {
  position: absolute;
  top: 14px;
  left: 50%;
  z-index: 5;
  width: min(440px, calc(100% - 24px));
  padding: 14px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 50%, var(--dsw-alias-border-l1));
  border-radius: 12px;
  background: var(--dsw-alias-bg-overlay);
  box-shadow: 0 12px 32px color-mix(in srgb, var(--dsw-alias-label-primary) 20%, transparent);
  color: var(--dsw-alias-label-primary);
  transform: translateX(-50%);
  pointer-events: auto;
}

.pr-page-error-title {
  margin: 0 0 4px;
  font-size: 13px;
  font-weight: 600;
  line-height: 18px;
  color: var(--dsw-alias-state-error-primary);
}

.pr-page-error-message {
  margin: 0 0 10px;
  font-size: 12px;
  line-height: 19px;
  color: var(--dsw-alias-label-primary);
  word-break: break-word;
}

.pr-page-meta {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 18px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
}

.pr-dot {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--dsw-alias-state-idle-primary);
}

.pr-dot-ready {
  background: var(--dsw-alias-state-success-primary);
}

.pr-dot-busy {
  background: var(--dsw-alias-brand-primary);
}

.pr-dot-error {
  background: var(--dsw-alias-state-error-primary);
}

.pr-page-mode {
  color: var(--dsw-alias-label-secondary);
}

.pr-bubble {
  position: absolute;
  z-index: 6;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 12px;
  background: var(--dsw-alias-bg-overlay);
  box-shadow: 0 16px 40px color-mix(in srgb, var(--dsw-alias-label-primary) 22%, transparent);
  color: var(--dsw-alias-label-primary);
  pointer-events: auto;
  backdrop-filter: blur(10px);
}

.pr-bubble-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 7px;
  min-height: 36px;
  padding: 6px 6px 6px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 70%, transparent);
}

.pr-bubble-title {
  font-size: 12px;
  font-weight: 600;
  line-height: 18px;
  color: var(--dsw-alias-label-primary);
}

.pr-bubble-type {
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pr-bubble-cached {
  flex: none;
  padding: 1px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 16%, transparent);
  color: var(--dsw-alias-state-success-primary);
  font-size: 11px;
  line-height: 16px;
}

.pr-bubble-spacer {
  flex: 1;
}

.pr-bubble-close,
.pr-bubble-copy {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}

.pr-bubble-close:hover,
.pr-bubble-copy:hover {
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
  color: var(--dsw-alias-label-primary);
}

.pr-bubble-copy-done {
  color: var(--dsw-alias-state-success-primary);
}

.pr-bubble-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 11px 13px 13px;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 1.72;
  white-space: normal;
  word-break: break-word;
}

.pr-md-host {
  display: block;
  min-width: 0;
}

.pr-bubble-loading,
.pr-bubble-error {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 20px;
}

.pr-bubble-error {
  flex-direction: column;
  color: var(--dsw-alias-state-error-primary);
}

.pr-bubble-error .pr-button {
  align-self: flex-start;
}

.pr-bubble-model {
  margin-top: 9px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  white-space: normal;
}

.pr-spinner {
  flex: none;
  width: 14px;
  height: 14px;
  margin-top: 3px;
  border: 2px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 25%, transparent);
  border-top-color: var(--dsw-alias-brand-primary);
  border-radius: 50%;
  animation: pr-spin 800ms linear infinite;
}

@keyframes pr-spin {
  to {
    transform: rotate(360deg);
  }
}

.pr-footer {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 18px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
}

.pr-footer-legend {
  min-width: 0;
}

.pr-footer-status {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 12px;
  max-width: 58%;
}

.pr-footer-status span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pr-file-input {
  display: none;
}

.pr-nowrap {
  white-space: nowrap;
}

@media (max-width: 820px) {
  .pr-overlay {
    padding: 0;
  }

  .pr-panel {
    width: 100vw;
    height: 100vh;
    border: none;
    border-radius: 0;
  }

  .pr-header {
    padding: 10px 10px 10px 12px;
  }

  .pr-toolbar {
    padding: 8px 10px;
  }

  .pr-pages {
    padding: 14px 10px 40px;
  }

  .pr-upload {
    padding: 28px 18px 28px;
  }

  .pr-footer {
    flex-direction: column;
    align-items: flex-start;
    padding: 8px 12px;
    gap: 4px;
  }

  .pr-footer-status {
    max-width: 100%;
    flex-wrap: wrap;
  }

  .pr-toolbar-note {
    margin-left: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pr-block {
    transition: none;
  }

  .pr-spinner {
    animation-duration: 1600ms;
  }
}
`;
