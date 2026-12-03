/* Everything is scoped under #tripTimeCard so it cannot leak into MyGeotab. */
#tripTimeCard {
  --ttc-text: #1f2a37;
  --ttc-muted: #5b6776;
  --ttc-border: #d9dee5;
  --ttc-surface: #ffffff;
  --ttc-subtle: #f4f6f9;
  --ttc-accent: #0f5ea8;
  --ttc-warn-bg: #fff4e0;
  --ttc-warn-fg: #8a4b00;
  --ttc-warn-bar: #e08a00;
  --ttc-info-bg: #e8f1fb;
  --ttc-info-fg: #0f4c87;
  --ttc-error: #b42318;
  font-family: Roboto, "Segoe UI", Helvetica, Arial, sans-serif;
  font-size: 14px;
  color: var(--ttc-text);
  padding: 20px 24px 40px;
  box-sizing: border-box;
  max-width: 100%;
}
#tripTimeCard *, #tripTimeCard *::before, #tripTimeCard *::after { box-sizing: inherit; }

#tripTimeCard .ttc-header h1 { font-size: 22px; font-weight: 500; margin: 0 0 4px; }
#tripTimeCard .ttc-lede { color: var(--ttc-muted); margin: 0 0 16px; max-width: 75ch; line-height: 1.45; }

#tripTimeCard .ttc-controls {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 14px 18px;
  background: var(--ttc-subtle);
  border: 1px solid var(--ttc-border);
  border-radius: 8px;
  padding: 16px;
  margin-bottom: 16px;
}
#tripTimeCard .ttc-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
#tripTimeCard .ttc-field--wide, #tripTimeCard .ttc-field--presets { grid-column: span 2; }
#tripTimeCard label, #tripTimeCard .ttc-label { font-size: 12px; font-weight: 500; color: var(--ttc-muted); }
#tripTimeCard .ttc-hint { font-size: 11px; color: var(--ttc-muted); }
#tripTimeCard input[type="text"], #tripTimeCard input[type="time"],
#tripTimeCard input[type="datetime-local"], #tripTimeCard select {
  height: 34px; padding: 0 8px; border: 1px solid var(--ttc-border); border-radius: 4px;
  background: var(--ttc-surface); color: var(--ttc-text); font: inherit; width: 100%;
}
#tripTimeCard .ttc-presets { display: flex; flex-wrap: wrap; gap: 6px; }
#tripTimeCard button {
  height: 34px; padding: 0 14px; border-radius: 4px; border: 1px solid var(--ttc-border);
  background: var(--ttc-surface); color: var(--ttc-text); font: inherit; cursor: pointer;
}
#tripTimeCard button:hover:not(:disabled) { border-color: var(--ttc-accent); color: var(--ttc-accent); }
#tripTimeCard button:disabled { opacity: .5; cursor: default; }
#tripTimeCard .ttc-presets button { height: 30px; padding: 0 10px; font-size: 13px; }
#tripTimeCard .ttc-primary { background: var(--ttc-accent); border-color: var(--ttc-accent); color: #fff; }
#tripTimeCard .ttc-primary:hover:not(:disabled) { background: #0c4d8a; color: #fff; }

#tripTimeCard .ttc-actions { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
#tripTimeCard .ttc-check { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--ttc-text); font-weight: 400; }
#tripTimeCard .ttc-status { color: var(--ttc-muted); font-size: 13px; }
#tripTimeCard .ttc-status--error { color: var(--ttc-error); }

#tripTimeCard .ttc-summary { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 14px; }
#tripTimeCard .ttc-card {
  background: var(--ttc-surface); border: 1px solid var(--ttc-border); border-radius: 8px;
  padding: 10px 14px; min-width: 150px;
}
#tripTimeCard .ttc-card__val { font-size: 20px; font-weight: 500; }
#tripTimeCard .ttc-card__lbl { font-size: 12px; color: var(--ttc-muted); }
#tripTimeCard .ttc-card--warn { background: var(--ttc-warn-bg); border-color: #f2cf96; }
#tripTimeCard .ttc-card--info { background: var(--ttc-info-bg); border-color: #b9d3ef; }

#tripTimeCard .ttc-tablewrap { overflow-x: auto; border: 1px solid var(--ttc-border); border-radius: 8px; }
#tripTimeCard .ttc-table { width: 100%; border-collapse: collapse; background: var(--ttc-surface); }
#tripTimeCard .ttc-table th {
  text-align: left; font-size: 12px; font-weight: 500; color: var(--ttc-muted);
  background: var(--ttc-subtle); padding: 8px 10px; border-bottom: 1px solid var(--ttc-border);
  position: sticky; top: 0; white-space: nowrap;
}
#tripTimeCard .ttc-table td { padding: 8px 10px; border-bottom: 1px solid var(--ttc-border); vertical-align: top; }
#tripTimeCard .ttc-row { cursor: pointer; }
#tripTimeCard .ttc-row:hover td { background: #f8fafc; }
#tripTimeCard .ttc-row--flagged td:first-child { box-shadow: inset 3px 0 0 var(--ttc-warn-bar); }
#tripTimeCard .ttc-num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
#tripTimeCard .ttc-nowrap { white-space: nowrap; }
#tripTimeCard .ttc-sub { color: var(--ttc-muted); font-size: 12px; }
#tripTimeCard .ttc-col-exp { width: 32px; padding-right: 0; }
#tripTimeCard .ttc-exp { height: 24px; width: 24px; padding: 0; border: none; background: none; color: var(--ttc-muted); }
#tripTimeCard .ttc-otherday {
  background: var(--ttc-warn-bg); color: var(--ttc-warn-fg); padding: 1px 5px; border-radius: 3px;
}

#tripTimeCard .ttc-badge {
  display: inline-block; font-size: 11px; font-weight: 500; padding: 2px 7px; border-radius: 10px;
  margin: 0 4px 3px 0; white-space: nowrap;
}
#tripTimeCard .ttc-badge--cross { background: var(--ttc-warn-bg); color: var(--ttc-warn-fg); }
#tripTimeCard .ttc-badge--edge { background: var(--ttc-info-bg); color: var(--ttc-info-fg); }

#tripTimeCard .ttc-detail > td { background: var(--ttc-subtle); }
#tripTimeCard .ttc-subtable { width: 100%; border-collapse: collapse; margin: 2px 0 8px; font-size: 13px; }
#tripTimeCard .ttc-subtable th { background: transparent; position: static; padding: 4px 8px; }
#tripTimeCard .ttc-subtable td { padding: 4px 8px; border-bottom: 1px dashed var(--ttc-border); }
#tripTimeCard .ttc-trip--flagged td { background: var(--ttc-warn-bg); }
#tripTimeCard .ttc-link { color: var(--ttc-accent); font-size: 13px; text-decoration: none; }
#tripTimeCard .ttc-link:hover { text-decoration: underline; }

#tripTimeCard .ttc-empty {
  padding: 40px 16px; text-align: center; color: var(--ttc-muted);
  border: 1px dashed var(--ttc-border); border-radius: 8px;
}

@media (max-width: 700px) {
  #tripTimeCard { padding: 14px; }
  #tripTimeCard .ttc-field--wide, #tripTimeCard .ttc-field--presets { grid-column: auto; }
}
