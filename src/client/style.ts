/** Toolbar styles — Style A (Native Precision). Harness `--dsw-*` tokens keep light/dark themes consistent; literals are fallbacks only. */
export const STYLE = `
.dmb-root {
  position: absolute;
  right: 20px;
  bottom: 132px;
  z-index: 40;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  pointer-events: none;
  font-size: 12px;
  color: var(--dsw-alias-label-primary, #1f2329);
}
.dmb-root > * { pointer-events: auto; }
.dmb-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 290px;
  height: 28px;
  padding: 0 11px;
  border: 1px solid var(--dsw-alias-border-l3, rgba(15, 23, 42, 0.12));
  border-radius: 999px;
  background: var(--dsw-hovercard-bg, var(--dsw-alias-bg-layer-1, #fff));
  box-shadow: var(--dsw-shadow-lv3, 0 3px 12px rgba(15, 23, 42, 0.08));
  color: inherit;
  font: inherit;
  font-weight: 500;
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease;
}
.dmb-pill:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(15, 23, 42, 0.04)); }
.dmb-pill:focus-visible, .dmb-tab:focus-visible, .dmb-field select:focus-visible, .dmb-info-btn:focus-visible, .dmb-section-head:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, #4d6bfe);
  outline-offset: 1px;
}
.dmb-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--dsw-alias-label-tertiary, #a0a4ab);
  flex: none;
}
.dmb-pill-on .dmb-dot {
  background: var(--dsw-alias-brand-primary, #4d6bfe);
  box-shadow: 0 0 0 3px rgba(77, 107, 254, 0.16);
}
.dmb-sep { opacity: 0.45; }
.dmb-summary { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; opacity: 0.85; }
.dmb-spin {
  width: 10px;
  height: 10px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: dmb-spin 0.8s linear infinite;
  flex: none;
}
@keyframes dmb-spin { to { transform: rotate(360deg); } }
.dmb-panel {
  width: 300px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: calc(100vh - 220px);
  overflow-y: auto;
  border: 1px solid var(--dsw-alias-border-l3, rgba(15, 23, 42, 0.12));
  border-radius: var(--dsw-radius-lg, 12px);
  background: var(--dsw-hovercard-bg, var(--dsw-alias-bg-layer-1, #fff));
  box-shadow: var(--dsw-elevation-panel, var(--dsw-shadow-lv3, 0 8px 24px rgba(15, 23, 42, 0.14)));
}
.dmb-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.dmb-brand { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
.dmb-mark { flex: none; color: var(--dsw-alias-label-primary, #1f2329); }
.dmb-title { font-weight: 600; font-size: 13px; letter-spacing: -0.01em; }
.dmb-state-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
  background: var(--dsw-alias-interactive-bg-hover, rgba(15, 23, 42, 0.05));
  color: var(--dsw-alias-label-secondary, #64748b);
}
.dmb-state-pill-on {
  background: rgba(77, 107, 254, 0.12);
  color: var(--dsw-alias-brand-primary, #4d6bfe);
}
.dmb-state-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
}
.dmb-state-pill-on .dmb-state-dot { background: #16a34a; }
.dmb-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  padding: 6px 8px;
  border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-interactive-bg-hover, rgba(15, 23, 42, 0.04));
}
.dmb-chip {
  display: inline-flex;
  align-items: center;
  padding: 2px 6px;
  border-radius: 5px;
  border: 1px solid var(--dsw-alias-border-l3, rgba(15, 23, 42, 0.1));
  background: var(--dsw-hovercard-bg, var(--dsw-alias-bg-layer-1, #fff));
  color: var(--dsw-alias-label-secondary, #475569);
  font-size: 10.5px;
  font-weight: 500;
}
.dmb-chip-warn {
  border-color: rgba(245, 158, 11, 0.35);
  background: rgba(245, 158, 11, 0.12);
  color: #b45309;
}
.dmb-info-btn {
  margin-left: auto;
  padding: 1px 6px;
  border: 1px solid transparent;
  border-radius: 5px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary, #64748b);
  font: inherit;
  font-size: 10.5px;
  cursor: pointer;
}
.dmb-info-btn:hover {
  background: var(--dsw-hovercard-bg, var(--dsw-alias-bg-layer-1, #fff));
  color: var(--dsw-alias-label-primary, #1f2329);
}
.dmb-switch, .dmb-check { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
.dmb-switch span { font-size: 11px; opacity: 0.8; }
.dmb-switch input, .dmb-check input {
  appearance: none;
  position: relative;
  width: 28px;
  height: 16px;
  flex: none;
  margin: 0;
  border: 0;
  border-radius: 999px;
  background: var(--dsw-alias-label-tertiary, #a0a4ab);
  cursor: pointer;
  transition: background 120ms ease;
}
.dmb-switch input::before, .dmb-check input::before {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.18);
  transition: transform 120ms ease;
}
.dmb-switch input:checked, .dmb-check input:checked { background: var(--dsw-alias-brand-primary, #4d6bfe); }
.dmb-switch input:checked::before, .dmb-check input:checked::before { transform: translateX(12px); }
.dmb-switch input:disabled, .dmb-check input:disabled { opacity: 0.45; cursor: default; }
.dmb-switch input:focus-visible, .dmb-check input:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, #4d6bfe);
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .dmb-pill, .dmb-switch input, .dmb-check input, .dmb-switch input::before, .dmb-check input::before { transition: none; }
}
.dmb-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  padding: 2px;
  border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-interactive-bg-hover, rgba(15, 23, 42, 0.05));
}
.dmb-tab {
  height: 25px;
  border: 0;
  border-radius: var(--dsw-radius-sm, 6px);
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 11.5px;
  opacity: 0.72;
  cursor: pointer;
}
.dmb-tab-on {
  opacity: 1;
  background: var(--dsw-hovercard-bg, var(--dsw-alias-bg-layer-1, #fff));
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);
  font-weight: 600;
}
.dmb-field { display: flex; flex-direction: column; gap: 4px; }
.dmb-field-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.dmb-field-head > span:first-child { font-size: 11px; opacity: 0.75; }
.dmb-field-hint { font-size: 10.5px; opacity: 0.52; }
.dmb-field select, .dmb-num, .dmb-row select {
  height: 29px;
  padding: 0 22px 0 8px;
  border: 1px solid var(--dsw-alias-border-l3, rgba(15, 23, 42, 0.12));
  border-radius: var(--dsw-radius-sm, 7px);
  background-color: var(--dsw-alias-interactive-bg-hover, rgba(15, 23, 42, 0.025));
  background-image: linear-gradient(45deg, transparent 50%, currentColor 50%), linear-gradient(135deg, currentColor 50%, transparent 50%);
  background-position: calc(100% - 13px) 12px, calc(100% - 9px) 12px;
  background-size: 4px 4px, 4px 4px;
  background-repeat: no-repeat;
  appearance: none;
  color: inherit;
  font: inherit;
}
.dmb-num { padding: 0 8px; background-image: none; width: 72px; }
.dmb-inline .dmb-num { width: 52px; }
.dmb-field select option, .dmb-field select optgroup, .dmb-row select option {
  background: var(--dsw-hovercard-bg, var(--dsw-alias-bg-layer-1, #fff));
  color: var(--dsw-alias-label-primary, #1f2329);
}
.dmb-note { margin: 0; font-size: 11px; line-height: 1.45; opacity: 0.65; }
.dmb-callout {
  padding: 7px 9px;
  border-radius: var(--dsw-radius-sm, 7px);
  border-left: 2px solid var(--dsw-alias-brand-primary, #4d6bfe);
  background: var(--dsw-alias-interactive-bg-hover, rgba(15, 23, 42, 0.04));
  font-size: 11px;
  line-height: 1.45;
  color: var(--dsw-alias-label-secondary, inherit);
}
.dmb-callout-warn {
  border-left-color: #d97706;
  background: rgba(245, 158, 11, 0.1);
}
.dmb-error {
  padding: 6px 8px;
  border-radius: var(--dsw-radius-sm, 6px);
  background: rgba(240, 68, 56, 0.1);
  color: var(--dsw-alias-state-danger, #d93026);
  word-break: break-word;
}
.dmb-link {
  margin-left: 6px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--dsw-alias-link, #4d6bfe);
  font: inherit;
  cursor: pointer;
}
.dmb-section {
  border-top: 1px solid var(--dsw-alias-border-l3, rgba(15, 23, 42, 0.1));
  padding-top: 8px;
}
.dmb-section-head {
  width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 2px 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}
.dmb-section-body { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }
.dmb-inline { flex-direction: row; align-items: center; flex-wrap: wrap; gap: 5px; }
.dmb-inline > span { font-size: 11px; opacity: 0.78; }
.dmb-divider { height: 1px; background: var(--dsw-alias-border-l3, rgba(15, 23, 42, 0.1)); }
.dmb-grow { flex: 1; min-width: 0; }
.dmb-preview {
  padding: 6px 8px;
  border-radius: var(--dsw-radius-sm, 6px);
  background: var(--dsw-alias-interactive-bg-hover, rgba(15, 23, 42, 0.05));
}
.dmb-preview-row { opacity: 0.75; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dmb-btn {
  flex: 1;
  height: 28px;
  border: 1px solid var(--dsw-alias-border-l3, rgba(15, 23, 42, 0.12));
  border-radius: var(--dsw-radius-sm, 7px);
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 500;
  cursor: pointer;
}
.dmb-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, rgba(15, 23, 42, 0.04)); }
.dmb-btn:disabled { opacity: 0.45; cursor: default; }
.dmb-btn-primary {
  border-color: transparent;
  background: var(--dsw-alias-button-primary-fill, #4d6bfe);
  color: var(--dsw-alias-label-primary-foreground, #fff);
}
.dmb-btn-primary:hover:not(:disabled) {
  background: var(--dsw-alias-button-primary-hover, #3b5bdb);
}
.dmb-btn-danger {
  border-color: transparent;
  background: var(--dsw-alias-state-danger, #d93026);
  color: #fff;
}
`
