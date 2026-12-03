import { describe, expect, it } from 'vitest';
import {
  buildLabelPages,
  computeLabelLayout,
  getLabelContentInsets,
  DEFAULT_LABEL_SETTINGS,
  LABEL_PRESETS,
  sanitizeLabelSettings,
  type LabelPrintSettings,
} from './label-print-layout';

const withGeometry = (patch: Partial<LabelPrintSettings>): LabelPrintSettings => ({
  ...DEFAULT_LABEL_SETTINGS,
  ...patch,
});

describe('label-print-layout presets', () => {
  it('every preset fits the A4 portrait page exactly', () => {
    for (const preset of LABEL_PRESETS) {
      const layout = computeLabelLayout(withGeometry({ ...preset.geometry, orientation: 'portrait' }));
      expect(layout.errors, preset.id).toEqual([]);
      expect(layout.labelsPerPage, preset.id).toBe(preset.geometry.columns * preset.geometry.rows);
      expect(layout.labelWidthMm, preset.id).toBeGreaterThan(12);
      expect(layout.labelHeightMm, preset.id).toBeGreaterThan(8);
    }
  });

  it('Fornax F-20 yields 56 labels of 52.5 x 21.2 mm', () => {
    const preset = LABEL_PRESETS.find((row) => row.id === 'fornax-f-20')!;
    const layout = computeLabelLayout(withGeometry(preset.geometry));
    expect(layout.labelsPerPage).toBe(56);
    expect(layout.labelWidthMm).toBeCloseTo(52.5, 1);
    expect(layout.labelHeightMm).toBeCloseTo(21.2, 1);
  });

  it('Fornax catalog: every F preset matches its declared label count', () => {
    const fornax = LABEL_PRESETS.filter((preset) => preset.group === 'fornax');
    expect(fornax.map((p) => p.id)).toEqual(['fornax-f-01', 'fornax-f-10', 'fornax-f-20', 'fornax-f-21', 'fornax-f-30', 'fornax-f-40', 'fornax-f-41', 'fornax-f-42', 'fornax-f-43', 'fornax-f-44']);
    for (const preset of fornax) {
      const expected = Number(/^(\d+)/.exec(preset.detail)?.[1]);
      const layout = computeLabelLayout(withGeometry({ ...preset.geometry, presetId: preset.id }));
      expect(layout.labelsPerPage, preset.id).toBe(expected);
      expect(layout.errors.filter((e) => !e.includes('premala')), preset.id).toEqual([]);
    }
  });

  it('landscape swaps page dimensions', () => {
    const layout = computeLabelLayout(withGeometry({ orientation: 'landscape', columns: 4, rows: 3 }));
    expect(layout.pageWidthMm).toBe(297);
    expect(layout.pageHeightMm).toBe(210);
  });

  it('defaults to F-20 and keeps all four edges inside configured printer limits', () => {
    expect(DEFAULT_LABEL_SETTINGS.presetId).toBe('fornax-f-20');
    const layout = computeLabelLayout(DEFAULT_LABEL_SETTINGS);
    const first = getLabelContentInsets(DEFAULT_LABEL_SETTINGS, layout, 0);
    const last = getLabelContentInsets(DEFAULT_LABEL_SETTINGS, layout, 55);
    expect(first.left).toBe(4);
    expect(first.top + DEFAULT_LABEL_SETTINGS.marginTopMm).toBeCloseTo(4, 5);
    expect(last.right).toBeCloseTo(4, 5);
    expect(last.bottom + DEFAULT_LABEL_SETTINGS.marginBottomMm).toBeCloseTo(4, 5);
    expect(layout.labelHeightMm * 14 + 0.2).toBeCloseTo(297, 8);
  });

  it('adjusts printer inset for shifts without changing die dimensions or pitch', () => {
    const settings = withGeometry({ offsetXMm: -2, offsetYMm: 2 });
    const layout = computeLabelLayout(settings);
    const first = getLabelContentInsets(settings, layout, 0);
    const last = getLabelContentInsets(settings, layout, 55);
    expect(first.left).toBe(6);
    expect(last.bottom).toBeCloseTo(5.9, 5);
    expect(layout.labelWidthMm).toBe(52.5);
    expect(layout.labelHeightMm).toBeCloseTo(21.2, 1);
  });

  it('blocks QR above text when content would leave no usable QR space', () => {
    expect(computeLabelLayout(withGeometry({ qrPosition: 'top' })).errors.length).toBeGreaterThan(0);
    expect(computeLabelLayout(withGeometry({ qrPosition: 'top', showEquipmentName: false, showCategory: false, showSerial: false })).errors).toEqual([]);
  });

  it('blocks impossible safety settings and warns when the printer limit is near the edge', () => {
    expect(computeLabelLayout(withGeometry({ safeTopMm: 20, safeBottomMm: 20 })).errors.length).toBeGreaterThan(0);
    expect(computeLabelLayout(withGeometry({ safeLeftMm: 0 })).warnings.some((w) => w.includes('3 mm'))).toBe(true);
  });
});

describe('buildLabelPages', () => {
  it('skips start cells on the first page only', () => {
    const pages = buildLabelPages(['a', 'b', 'c'], 4, 2, 1);
    expect(pages[0]).toEqual([null, null, 'a', 'b']);
    expect(pages[1]).toEqual(['c']);
  });

  it('repeats each item by copies and chunks pages', () => {
    const pages = buildLabelPages(['a', 'b'], 3, 0, 2);
    expect(pages).toEqual([['a', 'a', 'b'], ['b']]);
  });

  it('clamps the offset below the page size', () => {
    const pages = buildLabelPages(['a'], 4, 99, 1);
    expect(pages[0].slice(0, 3)).toEqual([null, null, null]);
    expect(pages[0][3]).toBe('a');
  });

  it('returns one placeholder page for no items', () => {
    expect(buildLabelPages([], 6, 0, 1)).toEqual([[null]]);
  });
});

describe('sanitizeLabelSettings', () => {
  it('clamps out-of-range numbers and keeps valid content flags', () => {
    const result = sanitizeLabelSettings({ columns: 99, marginLeftMm: -5, showCategory: false });
    expect(result.columns).toBe(12);
    expect(result.marginLeftMm).toBe(0);
    expect(result.showCategory).toBe(false);
    expect(result.showInventoryNumber).toBe(true);
  });

  it('forces the mandatory inventory number on and migrates legacy name toggles', () => {
    expect(sanitizeLabelSettings({ showInventoryNumber: false }).showInventoryNumber).toBe(true);
    const legacyOff = sanitizeLabelSettings({ showLotName: false, showDisplayName: false } as never);
    expect(legacyOff.showEquipmentName).toBe(false);
    const legacyOn = sanitizeLabelSettings({ showLotName: true } as never);
    expect(legacyOn.showEquipmentName).toBe(true);
  });

  it('rejects discontinued saved presets', () => {
    expect(sanitizeLabelSettings({ presetId: 'avery-l7160', columns: 3 }).presetId).toBe('fornax-f-20');
    expect(sanitizeLabelSettings({ offsetXMm: -30 }).offsetXMm).toBe(-10);
  });

  it('falls back to defaults for garbage input', () => {
    expect(sanitizeLabelSettings(null)).toEqual(DEFAULT_LABEL_SETTINGS);
    expect(sanitizeLabelSettings({ orientation: 'sideways' as never }).orientation).toBe('portrait');
  });
});
