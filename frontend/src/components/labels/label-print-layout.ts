/**
 * Label printing layout engine — A4 sheets, die-cut presets, pagination.
 * Pure functions (no DOM) so the geometry can be unit tested.
 */

export const A4_PORTRAIT = { widthMm: 210, heightMm: 297 } as const;
export const MM_TO_PX = 96 / 25.4;

export type LabelOrientation = 'portrait' | 'landscape';
export type LabelQrPosition = 'left' | 'top';

export interface LabelPrintSettings {
  presetId: string;
  orientation: LabelOrientation;
  columns: number;
  rows: number;
  marginTopMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  marginRightMm: number;
  gapXMm: number;
  gapYMm: number;
  /** Number of cells to skip on the first sheet (partially used sticker sheet). */
  startOffset: number;
  copiesPerItem: number;
  /** Equipment name: stock-lot productName, falling back to the specification name. */
  showEquipmentName: boolean;
  showCategory: boolean;
  showSerial: boolean;
  /** Inventory number is mandatory on every label — kept in settings only for storage compatibility; sanitize forces it to true. */
  showInventoryNumber: boolean;
  showScanHint: boolean;
  qrPosition: LabelQrPosition;
  /** QR size as % of the space available inside the label (40–100). */
  qrSizePercent: number;
  /** Print dashed cut guides around every label. */
  printGuides: boolean;
  /** Printer's unprintable margins; independent of the physical label sheet. */
  safeTopMm: number;
  safeBottomMm: number;
  safeLeftMm: number;
  safeRightMm: number;
  /** Fine correction of the grid position without resizing the labels. */
  offsetXMm: number;
  offsetYMm: number;
}

export interface LabelPreset {
  id: string;
  name: string;
  detail: string;
  group: 'fornax';
  geometry: Pick<
    LabelPrintSettings,
    | 'columns'
    | 'rows'
    | 'marginTopMm'
    | 'marginBottomMm'
    | 'marginLeftMm'
    | 'marginRightMm'
    | 'gapXMm'
    | 'gapYMm'
  >;
}

/**
 * Fornax ILK "F" series (rectangular A4 sheets, common in BA/HR/SI).
 * Margins are the sheet residuals (die positions centered, no gaps);
 * round formats (F-02/F-03/F-04) are intentionally excluded — not usable for QR labels.
 * Source: Fornax product data (dimension / labels per pack of 100 sheets / edge type).
 */
const FORNAX_PRESETS: LabelPreset[] = [
  { id: 'fornax-f-01', name: 'Fornax F-01', detail: '65 naljepnica · 38 × 21,2 mm · 5 × 13', group: 'fornax', geometry: { columns: 5, rows: 13, marginTopMm: 10.7, marginBottomMm: 10.7, marginLeftMm: 10, marginRightMm: 10, gapXMm: 0, gapYMm: 0 } },
  { id: 'fornax-f-10', name: 'Fornax F-10', detail: '64 naljepnice · 48,5 × 16,9 mm · 4 × 16', group: 'fornax', geometry: { columns: 4, rows: 16, marginTopMm: 13.3, marginBottomMm: 13.3, marginLeftMm: 8, marginRightMm: 8, gapXMm: 0, gapYMm: 0 } },
  { id: 'fornax-f-20', name: 'Fornax F-20', detail: '56 naljepnica · 52,5 × 21,2 mm · 4 × 14 · bez ruba', group: 'fornax', geometry: { columns: 4, rows: 14, marginTopMm: 0.1, marginBottomMm: 0.1, marginLeftMm: 0, marginRightMm: 0, gapXMm: 0, gapYMm: 0 } },
  { id: 'fornax-f-21', name: 'Fornax F-21', detail: '40 naljepnica · 52,5 × 29,7 mm · 4 × 10 · bez ruba', group: 'fornax', geometry: { columns: 4, rows: 10, marginTopMm: 0, marginBottomMm: 0, marginLeftMm: 0, marginRightMm: 0, gapXMm: 0, gapYMm: 0 } },
  { id: 'fornax-f-30', name: 'Fornax F-30', detail: '24 naljepnice · 64,6 × 33,8 mm · 3 × 8', group: 'fornax', geometry: { columns: 3, rows: 8, marginTopMm: 13.3, marginBottomMm: 13.3, marginLeftMm: 8.1, marginRightMm: 8.1, gapXMm: 0, gapYMm: 0 } },
  { id: 'fornax-f-40', name: 'Fornax F-40', detail: '33 naljepnice · 70 × 25,4 mm · 3 × 11', group: 'fornax', geometry: { columns: 3, rows: 11, marginTopMm: 8.8, marginBottomMm: 8.8, marginLeftMm: 0, marginRightMm: 0, gapXMm: 0, gapYMm: 0 } },
  { id: 'fornax-f-41', name: 'Fornax F-41', detail: '30 naljepnica · 70 × 29,7 mm · 3 × 10 · bez ruba', group: 'fornax', geometry: { columns: 3, rows: 10, marginTopMm: 0, marginBottomMm: 0, marginLeftMm: 0, marginRightMm: 0, gapXMm: 0, gapYMm: 0 } },
  { id: 'fornax-f-42', name: 'Fornax F-42', detail: '24 naljepnice · 70 × 35 mm · 3 × 8', group: 'fornax', geometry: { columns: 3, rows: 8, marginTopMm: 8.5, marginBottomMm: 8.5, marginLeftMm: 0, marginRightMm: 0, gapXMm: 0, gapYMm: 0 } },
  { id: 'fornax-f-43', name: 'Fornax F-43', detail: '24 naljepnice · 70 × 36 mm · 3 × 8', group: 'fornax', geometry: { columns: 3, rows: 8, marginTopMm: 4.5, marginBottomMm: 4.5, marginLeftMm: 0, marginRightMm: 0, gapXMm: 0, gapYMm: 0 } },
  { id: 'fornax-f-44', name: 'Fornax F-44', detail: '24 naljepnice · 70 × 37 mm · 3 × 8 · bez ruba', group: 'fornax', geometry: { columns: 3, rows: 8, marginTopMm: 0.5, marginBottomMm: 0.5, marginLeftMm: 0, marginRightMm: 0, gapXMm: 0, gapYMm: 0 } },
];

export const LABEL_PRESETS: LabelPreset[] = FORNAX_PRESETS;

const DEFAULT_PRESET = LABEL_PRESETS.find((preset) => preset.id === 'fornax-f-20') ?? LABEL_PRESETS[0];

export const DEFAULT_LABEL_SETTINGS: LabelPrintSettings = {
  presetId: DEFAULT_PRESET.id,
  orientation: 'portrait',
  ...DEFAULT_PRESET.geometry,
  startOffset: 0,
  copiesPerItem: 1,
  showEquipmentName: true,
  showCategory: true,
  showSerial: true,
  showInventoryNumber: true,
  showScanHint: false,
  qrPosition: 'left',
  qrSizePercent: 90,
  printGuides: false,
  safeTopMm: 4,
  safeBottomMm: 4,
  safeLeftMm: 4,
  safeRightMm: 4,
  offsetXMm: 0,
  offsetYMm: 0,
};

export interface LabelLayout {
  pageWidthMm: number;
  pageHeightMm: number;
  labelWidthMm: number;
  labelHeightMm: number;
  labelsPerPage: number;
  errors: string[];
  warnings: string[];
}

export const computeLabelLayout = (settings: LabelPrintSettings): LabelLayout => {
  const pageWidthMm = settings.orientation === 'portrait' ? A4_PORTRAIT.widthMm : A4_PORTRAIT.heightMm;
  const pageHeightMm = settings.orientation === 'portrait' ? A4_PORTRAIT.heightMm : A4_PORTRAIT.widthMm;
  const columns = Math.max(1, Math.floor(settings.columns) || 1);
  const rows = Math.max(1, Math.floor(settings.rows) || 1);

  // Do not round grid tracks: rounding accumulates over 14+ rows and shifts the last row.
  const labelWidthMm = (pageWidthMm - settings.marginLeftMm - settings.marginRightMm - (columns - 1) * settings.gapXMm) / columns;
  const labelHeightMm = (pageHeightMm - settings.marginTopMm - settings.marginBottomMm - (rows - 1) * settings.gapYMm) / rows;

  const errors: string[] = [];
  const warnings: string[] = [];
  if (settings.marginTopMm < 0 || settings.marginBottomMm < 0 || settings.marginLeftMm < 0 || settings.marginRightMm < 0) {
    errors.push('Margine ne mogu biti negativne.');
  }
  if (settings.gapXMm < 0 || settings.gapYMm < 0) {
    errors.push('Razmaci između naljepnica ne mogu biti negativni.');
  }
  if (labelWidthMm < 12 || labelHeightMm < 8) {
    errors.push(`Naljepnica je premala (${labelWidthMm} × ${labelHeightMm} mm) — smanji margine/razmake ili broj kolona/redova.`);
  } else if (Math.min(labelWidthMm, labelHeightMm) < 18) {
    warnings.push('QR kod će biti manji od 18 mm — skeniranje iz daljine može biti otežano.');
  }
  if (settings.safeTopMm < 3 || settings.safeBottomMm < 3 || settings.safeLeftMm < 3 || settings.safeRightMm < 3) {
    warnings.push('Sigurnosna zona ispod 3 mm: provjerite podržava li printer štampu tako blizu ivice.');
  }
  // Validate even the corners, which have the least printable space.
  const provisional = { pageWidthMm, pageHeightMm, labelWidthMm, labelHeightMm, labelsPerPage: columns * rows, errors, warnings };
  for (const index of [0, columns - 1, (rows - 1) * columns, rows * columns - 1]) {
    const insets = getLabelContentInsets(settings, provisional, index);
    if (labelWidthMm - insets.left - insets.right < 14 || labelHeightMm - insets.top - insets.bottom < 8 || getLabelQrSizeMm(settings, provisional, index) < 8) {
      errors.push('Sigurnosne zone ili pomak ostavljaju premalo prostora na rubnim naljepnicama. Smanjite zone/pomak, promijenite poziciju QR-a ili odaberite veći format.');
      break;
    }
  }

  if (errors.length === 0 && [0, columns - 1, (rows - 1) * columns, rows * columns - 1].some((i) => getLabelQrSizeMm(settings, provisional, i) < 12)) {
    warnings.push('QR kod na rubnim naljepnicama je manji od 12 mm; obavezno provjerite skeniranje na probnom listu.');
  }

  return {
    pageWidthMm,
    pageHeightMm,
    labelWidthMm,
    labelHeightMm,
    labelsPerPage: columns * rows,
    errors,
    warnings,
  };
};

/** Content stays on both the physical sticker and inside the printer's printable region. */
export const getLabelContentInsets = (settings: LabelPrintSettings, layout: LabelLayout, cellIndex: number) => {
  const columns = Math.max(1, Math.floor(settings.columns));
  const column = cellIndex % columns;
  const row = Math.floor(cellIndex / columns);
  const x = settings.marginLeftMm + column * (layout.labelWidthMm + settings.gapXMm) + settings.offsetXMm;
  const y = settings.marginTopMm + row * (layout.labelHeightMm + settings.gapYMm) + settings.offsetYMm;
  const base = layout.labelHeightMm < 26 ? 1.1 : 1.8;
  return {
    left: Math.max(base, settings.safeLeftMm - x),
    right: Math.max(base, x + layout.labelWidthMm - (layout.pageWidthMm - settings.safeRightMm)),
    top: Math.max(base, settings.safeTopMm - y),
    bottom: Math.max(base, y + layout.labelHeightMm - (layout.pageHeightMm - settings.safeBottomMm)),
  };
};

/** Keep the QR and all selected text within the printable part of the cell. */
export const getLabelQrSizeMm = (settings: LabelPrintSettings, layout: LabelLayout, cellIndex: number): number => {
  const insets = getLabelContentInsets(settings, layout, cellIndex);
  const height = Math.max(0, layout.labelHeightMm - insets.top - insets.bottom);
  const width = Math.max(0, layout.labelWidthMm - insets.left - insets.right);
  if (settings.qrPosition === 'left') return Math.min(height, width * 0.48) * settings.qrSizePercent / 100;
  const density = layout.labelHeightMm < 16 ? 'micro' : layout.labelHeightMm < 26 ? 'compact' : 'full';
  const fontName = density === 'full' ? 3.3 : 2.7;
  const fontMeta = density === 'full' ? 2.4 : 2.1;
  const fontInv = density === 'full' ? 4 : 3.2;
  let textHeight = fontInv * 1.1;
  let lines = 1;
  if (density !== 'micro' && settings.showEquipmentName) { textHeight += fontName * 1.1 * (density === 'full' ? 2 : 1); lines += 1; }
  if (density !== 'micro' && settings.showCategory) { textHeight += fontMeta * 1.1; lines += 1; }
  if (density !== 'micro' && settings.showSerial) { textHeight += fontMeta * 1.1; lines += 1; }
  if (density === 'full' && settings.showScanHint) { textHeight += (fontMeta - 0.2) * 1.1; lines += 1; }
  textHeight += Math.max(0, lines - 1) * 0.35;
  const gap = density === 'full' ? 1.8 : 1.1;
  return Math.max(0, Math.min(width * 0.5, height - textHeight - gap)) * settings.qrSizePercent / 100;
};

/** Expand items (copies) and chunk them into pages; first-page cells can be skipped. */
export const buildLabelPages = <T,>(
  items: readonly T[],
  labelsPerPage: number,
  startOffset: number,
  copiesPerItem: number,
): (T | null)[][] => {
  const perPage = Math.max(1, labelsPerPage);
  const offset = Math.min(Math.max(0, startOffset), perPage - 1);
  const copies = Math.min(50, Math.max(1, copiesPerItem));

  const cells: (T | null)[] = [];
  for (let i = 0; i < offset; i += 1) cells.push(null);
  for (const item of items) {
    for (let copy = 0; copy < copies; copy += 1) cells.push(item);
  }
  if (cells.length === 0) cells.push(null);

  const pages: (T | null)[][] = [];
  for (let i = 0; i < cells.length; i += perPage) {
    pages.push(cells.slice(i, i + perPage));
  }
  return pages;
};

// v2 avoids applying obsolete Avery/custom geometry to the new Fornax-only studio.
export const STORAGE_KEY = 'evidens.labelPrintSettings.v2';

const clamp = (value: unknown, fallback: number, min: number, max: number): number => {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, num));
};

export const sanitizeLabelSettings = (raw: Partial<LabelPrintSettings> | null | undefined): LabelPrintSettings => {
  const base = DEFAULT_LABEL_SETTINGS;
  if (!raw || typeof raw !== 'object') return { ...base };
  if (raw.presetId && raw.presetId !== 'custom' && !LABEL_PRESETS.some((preset) => preset.id === raw.presetId)) {
    return { ...base };
  }
  // Legacy storage (v1) had separate showLotName/showDisplayName toggles.
  const legacy = raw as Partial<LabelPrintSettings> & { showLotName?: boolean; showDisplayName?: boolean };
  const merged: LabelPrintSettings = {
    ...base,
    ...raw,
    showEquipmentName:
      typeof raw.showEquipmentName === 'boolean'
        ? raw.showEquipmentName
        : Boolean(legacy.showLotName ?? legacy.showDisplayName ?? true),
  };
  return {
    ...merged,
    // Inventurni broj je obavezan na svakoj naljepnici — ne može se isključiti.
    showInventoryNumber: true,
    presetId: typeof merged.presetId === 'string' ? merged.presetId : 'custom',
    orientation: 'portrait',
    columns: Math.round(clamp(merged.columns, base.columns, 1, 12)),
    rows: Math.round(clamp(merged.rows, base.rows, 1, 30)),
    marginTopMm: clamp(merged.marginTopMm, base.marginTopMm, 0, 100),
    marginBottomMm: clamp(merged.marginBottomMm, base.marginBottomMm, 0, 100),
    marginLeftMm: clamp(merged.marginLeftMm, base.marginLeftMm, 0, 80),
    marginRightMm: clamp(merged.marginRightMm, base.marginRightMm, 0, 80),
    gapXMm: clamp(merged.gapXMm, base.gapXMm, 0, 30),
    gapYMm: clamp(merged.gapYMm, base.gapYMm, 0, 30),
    startOffset: Math.round(clamp(merged.startOffset, 0, 0, 500)),
    copiesPerItem: Math.round(clamp(merged.copiesPerItem, 1, 1, 50)),
    qrSizePercent: clamp(merged.qrSizePercent, base.qrSizePercent, 40, 100),
    qrPosition: merged.qrPosition === 'top' ? 'top' : 'left',
    safeTopMm: clamp(merged.safeTopMm, base.safeTopMm, 0, 20),
    safeBottomMm: clamp(merged.safeBottomMm, base.safeBottomMm, 0, 20),
    safeLeftMm: clamp(merged.safeLeftMm, base.safeLeftMm, 0, 20),
    safeRightMm: clamp(merged.safeRightMm, base.safeRightMm, 0, 20),
    offsetXMm: clamp(merged.offsetXMm, 0, -10, 10),
    offsetYMm: clamp(merged.offsetYMm, 0, -10, 10),
  };
};

export const loadLabelPrintSettings = (): LabelPrintSettings => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LABEL_SETTINGS };
    return sanitizeLabelSettings(JSON.parse(raw) as Partial<LabelPrintSettings>);
  } catch {
    return { ...DEFAULT_LABEL_SETTINGS };
  }
};

export const saveLabelPrintSettings = (settings: LabelPrintSettings): void => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage unavailable (private mode) — printing still works with in-memory settings.
  }
};
