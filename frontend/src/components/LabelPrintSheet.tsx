import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { QRCodeSVG } from 'qrcode.react';
import { AlertTriangle, LayoutGrid, MousePointerClick, Printer, RotateCcw, X } from 'lucide-react';
import type { Category, Equipment } from '../types';
import {
  buildEquipmentDisplayName,
  buildEquipmentQrUrl,
} from '../helpers/equipment-display.util';
import { isAccountingTrackedEquipment } from '../helpers/equipment-accounting-tracked.util';
import { ModalRoot } from './ui/modal-root';
import { MODAL_Z } from '../constants/modal-z-index';
import {
  buildLabelPages,
  computeLabelLayout,
  getLabelContentInsets,
  getLabelQrSizeMm,
  DEFAULT_LABEL_SETTINGS,
  LABEL_PRESETS,
  loadLabelPrintSettings,
  MM_TO_PX,
  saveLabelPrintSettings,
  type LabelPreset,
  type LabelPrintSettings,
} from './labels/label-print-layout';

interface LabelPrintSheetProps {
  items: Equipment[];
  categories: Category[];
  onClose: () => void;
}

const fmtMm = (value: number): string =>
  `${(Math.round(value * 10) / 10).toString().replace('.', ',')} mm`;

const GEOMETRY_KEYS: (keyof LabelPreset['geometry'])[] = [
  'columns',
  'rows',
  'marginTopMm',
  'marginBottomMm',
  'marginLeftMm',
  'marginRightMm',
  'gapXMm',
  'gapYMm',
];

function NumberField({
  id,
  label,
  value,
  onChange,
  min,
  max,
  step = 0.5,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = (text: string) => {
    const parsed = Number.parseFloat(text.replace(',', '.'));
    const next = Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : Math.max(min, 0);
    setDraft(String(next));
    onChange(next);
  };
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-gray-600 mb-1">{label}</label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
        value={draft}
        onChange={(event) => {
          const text = event.target.value;
          if (!/^-?\d*(?:[.,]\d*)?$/.test(text)) return;
          setDraft(text);
          if (text && text !== '-' && !/[.,]$/.test(text)) {
            const parsed = Number.parseFloat(text.replace(',', '.'));
            if (Number.isFinite(parsed)) onChange(Math.max(min, Math.min(max, parsed)));
          }
        }}
        onBlur={() => commit(draft)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            const direction = event.key === 'ArrowUp' ? 1 : -1;
            commit(String(Math.round((value + direction * step) * 100) / 100));
          }
        }}
      />
    </div>
  );
}

function ToggleField({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label htmlFor={id} className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer py-0.5">
      <input
        id={id}
        type="checkbox"
        className="w-4 h-4 rounded border-gray-300 accent-blue-600"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}

export const LabelPrintSheet = ({ items, categories, onClose }: LabelPrintSheetProps) => {
  const [settings, setSettings] = useState<LabelPrintSettings>(() => loadLabelPrintSettings());
  const [pickStartMode, setPickStartMode] = useState(false);
  const [printMode, setPrintMode] = useState<'labels' | 'calibration'>('labels');
  const [zoom, setZoom] = useState<'fit' | 0.5 | 0.75 | 1>('fit');
  const previewRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(960);

  useEffect(() => {
    saveLabelPrintSettings(settings);
  }, [settings]);

  useEffect(() => {
    const resetPrintMode = () => setPrintMode('labels');
    window.addEventListener('afterprint', resetPrintMode);
    return () => window.removeEventListener('afterprint', resetPrintMode);
  }, []);

  useEffect(() => {
    const el = previewRef.current;
    if (!el) return;
    setContainerWidth(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setContainerWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const layout = useMemo(() => computeLabelLayout(settings), [settings]);
  const startOffset = Math.min(Math.max(0, settings.startOffset), Math.max(0, layout.labelsPerPage - 1));
  const pages = useMemo(
    () => buildLabelPages(items, layout.labelsPerPage, startOffset, settings.copiesPerItem),
    [items, layout.labelsPerPage, startOffset, settings.copiesPerItem],
  );
  const totalLabels = items.length * Math.max(1, settings.copiesPerItem);

  const patchSettings = (patch: Partial<LabelPrintSettings>) => {
    setSettings((prev) => {
      const touchesGeometry = GEOMETRY_KEYS.some((key) => key in patch);
      return {
        ...prev,
        ...patch,
        presetId: patch.presetId ?? (touchesGeometry ? 'custom' : prev.presetId),
      };
    });
  };

  const applyPreset = (preset: LabelPreset) => {
    patchSettings({ ...preset.geometry, presetId: preset.id, orientation: 'portrait' });
  };

  const resetSettings = () => {
    setSettings({ ...DEFAULT_LABEL_SETTINGS });
    setPickStartMode(false);
  };

  const sheetPxWidth = layout.pageWidthMm * MM_TO_PX;
  const sheetPxHeight = layout.pageHeightMm * MM_TO_PX;
  const scale =
    zoom === 'fit'
      ? Math.min(1, Math.max(0.15, (containerWidth - 32) / sheetPxWidth))
      : zoom;

  const hasErrors = layout.errors.length > 0;
  const handlePrint = (mode: 'labels' | 'calibration') => {
    if (hasErrors || (mode === 'labels' && items.length === 0)) return;
    // Commit the selected output before opening the native print dialog.
    flushSync(() => setPrintMode(mode));
    window.print();
  };

  const renderLabelContent = (item: Equipment, cellIndex: number) => {
    const category = categories.find((row) => row.id === item.categoryId);
    const qrData = buildEquipmentQrUrl(item);
    const lotName = item.stockLot?.productName?.trim();
    const displayName = buildEquipmentDisplayName(category, item.specifications);
    const serialField = [...(category?.fields ?? []), ...(category?.optionalFields ?? [])].find((field) => /serijsk/i.test(field.name));
    const serial = serialField ? item.specifications?.[serialField.id]?.trim() : undefined;
    const isTracked = isAccountingTrackedEquipment(item);

    const labelH = layout.labelHeightMm;
    const density = labelH < 16 ? 'micro' : labelH < 26 ? 'compact' : 'full';
    const insets = getLabelContentInsets(settings, layout, cellIndex);
    const gapMm = density === 'full' ? 1.8 : 1.1;
    const qrMm = getLabelQrSizeMm(settings, layout, cellIndex);
    const nameSizeMm = density === 'full' ? 3.3 : 2.7;
    const metaSizeMm = density === 'full' ? 2.4 : 2.1;
    const invSizeMm = density === 'full' ? 4 : 3.2;

    // Naziv opreme: productName iz stock lota; fallback naziv iz specifikacija.
    const equipmentName = lotName || displayName;
    const showName = settings.showEquipmentName && density !== 'micro' && Boolean(equipmentName);
    const showCat = settings.showCategory && density !== 'micro' && Boolean(category?.name);
    const showSerial = settings.showSerial && density !== 'micro' && Boolean(serial);
    const showHint = settings.showScanHint && density === 'full';

    const texts = (
      <div
        className={`flex-1 min-w-0 flex flex-col justify-center ${settings.qrPosition === 'top' ? 'items-center text-center' : 'text-left'}`}
        style={{ gap: '0.35mm', lineHeight: 1.1 }}
      >
        {showName ? (
          <p
            className={`font-semibold text-gray-900 leading-tight ${density === 'full' ? 'line-clamp-2' : 'line-clamp-1'}`}
            style={{ fontSize: `${nameSizeMm}mm`, lineHeight: 1.1 }}
          >
            {equipmentName}
          </p>
        ) : null}
        {showCat ? (
          <p className="text-gray-600 truncate" style={{ fontSize: `${metaSizeMm}mm` }}>
            {category?.name}
          </p>
        ) : null}
        {showSerial && serial ? (
          <p className="text-gray-700 truncate" style={{ fontSize: `${metaSizeMm}mm` }}>
            {serial}
          </p>
        ) : null}
        {/* Inventurni broj je OBAVEZAN — uvijek se štampa (evidencijska: linija za ručni upis). */}
        {isTracked ? (
          <p className="font-mono font-bold text-gray-900 tracking-tight" style={{ fontSize: `${invSizeMm}mm` }}>
            {item.inventoryNumber}
          </p>
        ) : (
          <p
            className="font-mono font-bold text-gray-900 tracking-tight border-b border-gray-900"
            style={{ fontSize: `${invSizeMm}mm`, minHeight: `${invSizeMm + 1}mm`, minWidth: '24mm' }}
            aria-label="Prazna linija za ručni upis inventurnog broja"
          >
            {'\u00A0'}
          </p>
        )}
        {showHint ? (
          <p className="text-gray-500" style={{ fontSize: `${metaSizeMm - 0.2}mm` }}>
            Skeniraj za detalje
          </p>
        ) : null}
      </div>
    );

    return (
      <div
        className={`w-full h-full flex ${settings.qrPosition === 'top' ? 'flex-col items-center justify-center' : 'flex-row items-center'}`}
        style={{ boxSizing: 'border-box', padding: `${insets.top}mm ${insets.right}mm ${insets.bottom}mm ${insets.left}mm`, gap: `${gapMm}mm` }}
      >
        <div className="shrink-0 flex items-center justify-center" style={{ width: `${qrMm}mm`, height: `${qrMm}mm` }}>
          <QRCodeSVG value={qrData} size={Math.max(1, Math.round(qrMm * MM_TO_PX))} style={{ width: '100%', height: '100%' }} marginSize={4} level="M" />
        </div>
        {texts}
      </div>
    );
  };

  const renderSheet = (pageCells: (Equipment | null)[], pageIndex: number, preview: boolean, calibration = false) => {
    const fullCells = Array.from({ length: layout.labelsPerPage }, (_, index) => pageCells[index] ?? null);
    return (
      <div
        className={`label-sheet ${preview ? 'bg-white shadow-lg' : 'label-printed-page'} ${calibration || settings.printGuides ? 'with-guides' : ''}`}
        data-page={pageIndex + 1}
        style={{
          width: `${layout.pageWidthMm}mm`, height: `${layout.pageHeightMm}mm`, boxSizing: 'border-box',
          padding: `${settings.marginTopMm}mm ${settings.marginRightMm}mm ${settings.marginBottomMm}mm ${settings.marginLeftMm}mm`,
          display: 'grid', gridTemplateColumns: `repeat(${Math.max(1, Math.floor(settings.columns))}, ${layout.labelWidthMm}mm)`,
          gridTemplateRows: `repeat(${Math.max(1, Math.floor(settings.rows))}, ${layout.labelHeightMm}mm)`,
          columnGap: `${settings.gapXMm}mm`, rowGap: `${settings.gapYMm}mm`,
          transform: preview ? `scale(${scale})` : undefined, transformOrigin: 'top left', position: 'relative', overflow: 'hidden',
        }}
      >
        {fullCells.map((cell, cellIndex) => {
          const skipped = pageIndex === 0 && cellIndex < startOffset;
          const clickable = preview && pickStartMode && pageIndex === 0;
          return (
            <div
              key={cellIndex}
              role={clickable ? 'button' : undefined}
              tabIndex={clickable ? 0 : undefined}
              title={clickable ? `Počni štampu od polja ${cellIndex + 1}` : undefined}
              onClick={clickable ? () => { patchSettings({ startOffset: cellIndex }); setPickStartMode(false); } : undefined}
              onKeyDown={clickable ? (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault(); patchSettings({ startOffset: cellIndex }); setPickStartMode(false);
                }
              } : undefined}
              className={`label-cell overflow-hidden ${clickable ? 'cursor-pointer hover:bg-blue-50' : ''} ${preview && skipped ? 'bg-slate-100' : ''}`}
              style={{ position: 'relative', left: `${settings.offsetXMm}mm`, top: `${settings.offsetYMm}mm`, outline: preview || calibration || settings.printGuides ? '0.2mm dashed #94a3b8' : undefined, outlineOffset: '-0.2mm' }}
            >
              {calibration ? (
                items[0] && [0, settings.columns - 1, layout.labelsPerPage - settings.columns, layout.labelsPerPage - 1].includes(cellIndex) ? renderLabelContent(items[0], cellIndex) :
                <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '2.4mm', color: '#111' }}>+ {cellIndex + 1}</div>
              ) : cell ? renderLabelContent(cell, cellIndex) : preview && skipped ? (
                <span className="flex items-center justify-center h-full text-[10px] text-gray-400">preskočeno {cellIndex + 1}</span>
              ) : null}
            </div>
          );
        })}
        {preview ? (
          <div aria-hidden="true" style={{ position: 'absolute', top: `${settings.safeTopMm}mm`, bottom: `${settings.safeBottomMm}mm`, left: `${settings.safeLeftMm}mm`, right: `${settings.safeRightMm}mm`, border: '0.25mm dashed #dc2626', pointerEvents: 'none' }} />
        ) : null}
        {calibration ? (
          <div style={{ position: 'absolute', left: `${(layout.pageWidthMm - 100) / 2}mm`, top: `${layout.pageHeightMm / 2}mm`, width: '100mm', borderTop: '0.35mm solid black', borderLeft: '0.35mm solid black', borderRight: '0.35mm solid black', height: '3mm', color: 'black', background: 'white', fontSize: '2.4mm', textAlign: 'center' }}>
            100 mm — izmjerite lenjirom
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <>
    <ModalRoot open onClose={onClose} zIndex={MODAL_Z.destructive} size="full" panelClassName="max-w-[1440px] print:max-w-none" enableEscape closeOnBackdrop>
      <div className={`bg-white rounded-xl shadow-xl w-full print:shadow-none label-print-root ${settings.printGuides ? '' : 'guides-off'}`}>
        <div className="flex flex-col h-[88dvh] print:h-auto">
          <div className="p-4 border-b flex flex-wrap justify-between items-center gap-3 print:hidden">
            <div>
              <h2 className="font-semibold flex items-center gap-2">
                <LayoutGrid size={18} /> Štampa QR naljepnica
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                {items.length} artikala × {Math.max(1, settings.copiesPerItem)} kopija = {totalLabels} naljepnica ·{' '}
                {layout.labelsPerPage} po listu · {pages.length} {pages.length === 1 ? 'list' : 'listova'} A4 · naljepnica{' '}
                {fmtMm(layout.labelWidthMm)} × {fmtMm(layout.labelHeightMm)}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handlePrint('labels')}
                disabled={hasErrors || items.length === 0}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm disabled:opacity-50 flex items-center gap-1.5"
              >
                <Printer size={14} /> Štampaj
              </button>
              <button type="button" onClick={onClose} className="px-4 py-2 border rounded-lg text-sm flex items-center gap-1.5">
                <X size={14} /> Zatvori
              </button>
            </div>
          </div>

          <div className="flex flex-col lg:flex-row flex-1 min-h-0">
            <aside className="w-full lg:w-[320px] max-h-[40dvh] lg:max-h-none shrink-0 border-b lg:border-b-0 lg:border-r overflow-y-auto p-4 space-y-6 print:hidden">
              <section>
                <h3 className="text-xs font-semibold text-gray-500 uppercase mb-2">Format lista (A4)</h3>
                <label htmlFor="label-preset" className="block text-xs font-medium text-gray-600 mb-1">
                  Standardni format naljepnica
                </label>
                <select
                  id="label-preset"
                  className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  value={settings.presetId}
                  onChange={(event) => {
                    const preset = LABEL_PRESETS.find((row) => row.id === event.target.value);
                    if (preset) applyPreset(preset);
                  }}
                >
                  {settings.presetId === 'custom' ? (
                    <option value="custom">Prilagođeno (ručne mjere)</option>
                  ) : null}
                  <optgroup label="Fornax F (ILK)">
                    {LABEL_PRESETS.filter((preset) => preset.group === 'fornax').map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.name} — {preset.detail}
                      </option>
                    ))}
                  </optgroup>
                </select>
                <p className="text-xs text-gray-500 mt-2">A4 uspravno — zadana orijentacija Fornax listova.</p>
              </section>

              <section className="rounded-lg border border-blue-200 bg-blue-50 p-3 space-y-3">
                <h3 className="text-xs font-semibold text-blue-900 uppercase">Kalibracija printera</h3>
                <p className="text-xs text-blue-900">Prvo štampajte probni list na običnom A4 papiru. U dijalogu odaberite A4, mjerilo 100% / stvarna veličina, bez zaglavlja i podnožja. Izmjerite liniju od 100 mm, uporedite s listom naljepnica i skenirajte uzorke u uglovima.</p>
                <button type="button" onClick={() => handlePrint('calibration')} disabled={hasErrors} className="w-full px-3 py-2 text-xs rounded-lg border border-blue-300 bg-white text-blue-900 disabled:opacity-50">
                  Štampaj probni list za kalibraciju
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <NumberField id="lp-offset-x" label="Pomak lijevo/desno (mm)" value={settings.offsetXMm} min={-10} max={10} step={0.1} onChange={(v) => patchSettings({ offsetXMm: v })} />
                  <NumberField id="lp-offset-y" label="Pomak gore/dolje (mm)" value={settings.offsetYMm} min={-10} max={10} step={0.1} onChange={(v) => patchSettings({ offsetYMm: v })} />
                </div>
                <div className="grid grid-cols-4 gap-1" role="group" aria-label="Fini pomak po 0,5 mm">
                  {([
                    { label: '←', title: 'Pomjeri lijevo 0,5 mm', key: 'offsetXMm', delta: -0.5 },
                    { label: '→', title: 'Pomjeri desno 0,5 mm', key: 'offsetXMm', delta: 0.5 },
                    { label: '↑', title: 'Pomjeri gore 0,5 mm', key: 'offsetYMm', delta: -0.5 },
                    { label: '↓', title: 'Pomjeri dolje 0,5 mm', key: 'offsetYMm', delta: 0.5 },
                  ] as const).map((control) => (
                    <button key={control.title} type="button" aria-label={control.title} onClick={() => patchSettings({ [control.key]: Math.max(-10, Math.min(10, Math.round((settings[control.key] + control.delta) * 10) / 10)) })} className="rounded border border-blue-300 bg-white px-2 py-1 text-blue-900">{control.label}</button>
                  ))}
                </div>
                <p className="text-xs text-blue-900">Pozitivan pomak je desno / dolje; negativan lijevo / gore. Pomak ne mijenja veličinu naljepnica.</p>
                <h4 className="text-xs font-semibold text-blue-900">Neštampivi rub printera (mm)</h4>
                <div className="grid grid-cols-2 gap-2">
                  <NumberField id="lp-safe-top" label="Sigurno od vrha" value={settings.safeTopMm} min={0} max={20} step={0.5} onChange={(v) => patchSettings({ safeTopMm: v })} />
                  <NumberField id="lp-safe-bottom" label="Sigurno od dna" value={settings.safeBottomMm} min={0} max={20} step={0.5} onChange={(v) => patchSettings({ safeBottomMm: v })} />
                  <NumberField id="lp-safe-left" label="Sigurno slijeva" value={settings.safeLeftMm} min={0} max={20} step={0.5} onChange={(v) => patchSettings({ safeLeftMm: v })} />
                  <NumberField id="lp-safe-right" label="Sigurno zdesna" value={settings.safeRightMm} min={0} max={20} step={0.5} onChange={(v) => patchSettings({ safeRightMm: v })} />
                </div>
                <p className="text-xs text-blue-900">Crvena isprekidana linija u pregledu označava sigurnu zonu. Sadržaj rubnih naljepnica automatski se uvlači unutar nje; fizičke dimenzije lista ostaju iste. Unesite stvarne rubove printera — početnih 4 mm nije univerzalna garancija.</p>
              </section>

              <section>
                <h3 className="text-xs font-semibold text-gray-500 uppercase mb-2">Margine lista (mm)</h3>
                <div className="grid grid-cols-2 gap-2">
                  <NumberField id="lm-top" label="Gornja" value={settings.marginTopMm} min={0} max={100} onChange={(v) => patchSettings({ marginTopMm: v })} />
                  <NumberField id="lm-bottom" label="Donja" value={settings.marginBottomMm} min={0} max={100} onChange={(v) => patchSettings({ marginBottomMm: v })} />
                  <NumberField id="lm-left" label="Lijeva" value={settings.marginLeftMm} min={0} max={80} onChange={(v) => patchSettings({ marginLeftMm: v })} />
                  <NumberField id="lm-right" label="Desna" value={settings.marginRightMm} min={0} max={80} onChange={(v) => patchSettings({ marginRightMm: v })} />
                </div>
              </section>

              <section>
                <h3 className="text-xs font-semibold text-gray-500 uppercase mb-2">Raspored naljepnica</h3>
                <div className="grid grid-cols-2 gap-2">
                  <NumberField id="lm-cols" label="Kolona" value={settings.columns} min={1} max={12} step={1} onChange={(v) => patchSettings({ columns: Math.round(v) })} />
                  <NumberField id="lm-rows" label="Redova" value={settings.rows} min={1} max={30} step={1} onChange={(v) => patchSettings({ rows: Math.round(v) })} />
                  <NumberField id="lm-gapx" label="Razmak ↔ (mm)" value={settings.gapXMm} min={0} max={30} step={0.1} onChange={(v) => patchSettings({ gapXMm: v })} />
                  <NumberField id="lm-gapy" label="Razmak ↕ (mm)" value={settings.gapYMm} min={0} max={30} step={0.1} onChange={(v) => patchSettings({ gapYMm: v })} />
                </div>
                <p className="text-xs text-gray-500 mt-2">
                  Veličina naljepnice: <strong>{fmtMm(layout.labelWidthMm)} × {fmtMm(layout.labelHeightMm)}</strong> ·{' '}
                  {layout.labelsPerPage} po listu
                </p>
              </section>

              <section>
                <h3 className="text-xs font-semibold text-gray-500 uppercase mb-2">Početna pozicija i kopije</h3>
                <div className="grid grid-cols-2 gap-2">
                  <NumberField
                    id="lm-offset"
                    label="Preskoči polja (1. list)"
                    value={startOffset}
                    min={0}
                    max={Math.max(0, layout.labelsPerPage - 1)}
                    step={1}
                    onChange={(v) => patchSettings({ startOffset: Math.round(v) })}
                  />
                  <NumberField id="lm-copies" label="Kopija po artiklu" value={settings.copiesPerItem} min={1} max={50} step={1} onChange={(v) => patchSettings({ copiesPerItem: Math.round(v) })} />
                </div>
                <button
                  type="button"
                  aria-pressed={pickStartMode}
                  onClick={() => setPickStartMode((prev) => !prev)}
                  className={`mt-2 w-full px-3 py-2 text-xs rounded-lg border flex items-center justify-center gap-1.5 ${
                    pickStartMode ? 'bg-blue-600 text-white border-blue-600' : 'border-gray-300 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <MousePointerClick size={13} /> {pickStartMode ? 'Klikni polje na prvom listu…' : 'Odaberi početak klikom na pregled'}
                </button>
                <p className="text-xs text-gray-400 mt-1">Za djelimično iskorišten list naljepnica.</p>
              </section>

              <section>
                <h3 className="text-xs font-semibold text-gray-500 uppercase mb-2">Sadržaj naljepnice</h3>
                <ToggleField id="lc-name" label="Naziv opreme (productName iz lota)" checked={settings.showEquipmentName} onChange={(v) => patchSettings({ showEquipmentName: v })} />
                <ToggleField id="lc-cat" label="Kategorija" checked={settings.showCategory} onChange={(v) => patchSettings({ showCategory: v })} />
                <ToggleField id="lc-serial" label="Serijski broj (ako postoji vrijednost)" checked={settings.showSerial} onChange={(v) => patchSettings({ showSerial: v })} />
                <label htmlFor="lc-inv" className="flex items-center gap-2 text-sm text-gray-700 py-0.5">
                  <input id="lc-inv" type="checkbox" checked disabled className="w-4 h-4 rounded border-gray-300 accent-blue-600" />
                  Inventurni broj — <strong>obavezno</strong> (uvijek se štampa)
                </label>
                <ToggleField id="lc-hint" label="Tekst „Skeniraj za detalje”" checked={settings.showScanHint} onChange={(v) => patchSettings({ showScanHint: v })} />
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <div>
                    <label htmlFor="lc-qr-pos" className="block text-xs font-medium text-gray-600 mb-1">
                      Pozicija QR koda
                    </label>
                    <select
                      id="lc-qr-pos"
                      className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                      value={settings.qrPosition}
                      onChange={(event) => patchSettings({ qrPosition: event.target.value as LabelPrintSettings['qrPosition'] })}
                    >
                      <option value="left">Lijevo</option>
                      <option value="top">Gore</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="lc-qr-size" className="block text-xs font-medium text-gray-600 mb-1">
                      Veličina QR ({settings.qrSizePercent}%)
                    </label>
                    <input
                      id="lc-qr-size"
                      type="range"
                      min={40}
                      max={100}
                      step={5}
                      value={settings.qrSizePercent}
                      onChange={(event) => patchSettings({ qrSizePercent: Number(event.target.value) })}
                      className="w-full accent-blue-600 mt-2"
                    />
                  </div>
                </div>
              </section>

              <section>
                <h3 className="text-xs font-semibold text-gray-500 uppercase mb-2">Pregled i štampa</h3>
                <ToggleField id="lp-guides" label="Štampaj vodilje (okvir naljepnice)" checked={settings.printGuides} onChange={(v) => patchSettings({ printGuides: v })} />
                <label htmlFor="lp-zoom" className="block text-xs font-medium text-gray-600 mb-1 mt-2">
                  Zum pregleda
                </label>
                <select
                  id="lp-zoom"
                  className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  value={String(zoom)}
                  onChange={(event) => setZoom(event.target.value === 'fit' ? 'fit' : (Number(event.target.value) as 0.5 | 0.75 | 1))}
                >
                  <option value="fit">Prilagodi širini</option>
                  <option value="0.5">50%</option>
                  <option value="0.75">75%</option>
                  <option value="1">100% (stvarna veličina)</option>
                </select>
                <button
                  type="button"
                  onClick={resetSettings}
                  className="mt-3 w-full px-3 py-2 text-xs rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 flex items-center justify-center gap-1.5"
                >
                  <RotateCcw size={13} /> Vrati zadane postavke (Fornax F-20)
                </button>
                <p className="text-xs text-gray-400 mt-2">Postavke se automatski pamte na ovom uređaju.</p>
              </section>

              {layout.warnings.length > 0 ? (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-800 space-y-1" role="alert">
                  {layout.warnings.map((warning) => (
                    <p key={warning} className="flex gap-1.5">
                      <AlertTriangle size={13} className="shrink-0 mt-px" /> {warning}
                    </p>
                  ))}
                </div>
              ) : null}
              {hasErrors ? (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-800 space-y-1" role="alert">
                  {layout.errors.map((error) => (
                    <p key={error} className="flex gap-1.5">
                      <AlertTriangle size={13} className="shrink-0 mt-px" /> {error}
                    </p>
                  ))}
                </div>
              ) : null}
            </aside>

            <div ref={previewRef} className="flex-1 min-h-0 overflow-auto bg-slate-200 p-4 print:p-0 print:bg-white print:overflow-visible">
              {items.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-10 print:hidden">Nema odabrane opreme za naljepnice.</p>
              ) : (
                <div className="flex flex-col items-center gap-6 print:gap-0">
                  {pages.map((pageCells, pageIndex) => (
                    <div key={pageIndex} className="label-sheet-scale shrink-0" style={{ width: sheetPxWidth * scale, height: sheetPxHeight * scale }}>
                      {renderSheet(pageCells, pageIndex, true)}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </ModalRoot>
    {createPortal(
      <div className="label-print-output" aria-hidden="true">
        <style>{`
          .label-print-output { display: none; }
          @page { size: A4 ${settings.orientation}; margin: 0; }
          @media print {
            html, body { width: auto !important; height: auto !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; overflow: visible !important; }
            body > :not(.label-print-output) { display: none !important; }
            .label-print-output { display: block !important; margin: 0; padding: 0; }
            .label-print-page-wrapper { break-inside: avoid; page-break-inside: avoid; break-after: page; page-break-after: always; }
            .label-print-page-wrapper:last-child { break-after: auto; page-break-after: auto; }
          }
        `}</style>
        {printMode === 'calibration' ? renderSheet([], 0, false, true) : items.length > 0 ? pages.map((page, index) => (
          <div key={index} className="label-print-page-wrapper">{renderSheet(page, index, false)}</div>
        )) : null}
      </div>, document.body,
    )}
    </>
  );
};
