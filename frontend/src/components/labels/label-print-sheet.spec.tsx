import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LabelPrintSheet } from '../LabelPrintSheet';
import type { Category, Equipment } from '../../types';

const categories: Category[] = [{
  id: 'cat-1', name: 'Laptop', parentId: null,
  fields: [{ id: 'f-serial', name: 'Serijski broj', required: false, type: 'text' } as never],
  optionalFields: [],
} as unknown as Category];
const item: Equipment = {
  id: 'eq-1', categoryId: 'cat-1', inventoryNumber: 'INV-001', isAccountingTracked: true,
  affiliation: 'distribucija', specifications: { 'f-serial': 'SN-123' }, status: 'skladiste',
  entryDate: '2026-01-15', stockLot: { id: 'lot-1', productName: 'Dell Latitude 5440' },
};

const renderStudio = (items = [item]) => {
  window.localStorage.clear();
  render(<LabelPrintSheet items={items} categories={categories} onClose={vi.fn()} />);
  return within(screen.getByRole('dialog'));
};

describe('LabelPrintSheet (A4 studio)', () => {
  it('defaults to F-20, offers only the ten requested presets and prints serial without label', () => {
    const dialog = renderStudio();
    expect(dialog.getByLabelText('Standardni format naljepnica')).toHaveValue('fornax-f-20');
    expect(dialog.getAllByRole('option').filter((o) => o.getAttribute('value')?.startsWith('fornax-'))).toHaveLength(10);
    expect(dialog.getAllByText(/56 po listu/).length).toBeGreaterThan(0);
    expect(dialog.getByText('Dell Latitude 5440')).toBeInTheDocument();
    expect(dialog.getByText('INV-001')).toBeInTheDocument();
    expect(dialog.getByText('SN-123')).toBeInTheDocument();
    expect(dialog.queryByText('Serijski broj:')).not.toBeInTheDocument();
    expect(dialog.getByLabelText('Sigurno slijeva')).toHaveValue('4');
    expect(dialog.getByLabelText(/Inventurni broj/)).toBeChecked();
  });

  it('switches to F-01 and allows clicking any position on the first sheet', () => {
    const dialog = renderStudio();
    fireEvent.change(dialog.getByLabelText('Standardni format naljepnica'), { target: { value: 'fornax-f-01' } });
    expect(dialog.getByLabelText('Kolona')).toHaveValue('5');
    expect(dialog.getByLabelText('Redova')).toHaveValue('13');
    fireEvent.click(dialog.getByRole('button', { name: /Odaberi početak klikom/ }));
    fireEvent.click(dialog.getByTitle('Počni štampu od polja 10'));
    expect(dialog.getByLabelText('Preskoči polja (1. list)')).toHaveValue('9');
    expect(dialog.getByText('preskočeno 1')).toBeInTheDocument();
  });

  it('renders every page in a separate print-only root, and switches calibration back to labels', () => {
    const dialog = renderStudio(Array.from({ length: 57 }, (_, i) => ({ ...item, id: `eq-${i}`, inventoryNumber: `INV-${i}` })));
    const output = document.querySelector('.label-print-output')!;
    expect(output.parentElement).toBe(document.body);
    expect(output.querySelectorAll('.label-print-page-wrapper')).toHaveLength(2);
    expect(output.querySelector('[data-page="2"]')?.textContent).toContain('INV-56');
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    fireEvent.click(dialog.getByRole('button', { name: /Štampaj probni list/ }));
    expect(output.textContent).toContain('100 mm');
    expect(output.querySelectorAll('.label-printed-page')).toHaveLength(1);
    fireEvent.click(dialog.getByRole('button', { name: 'Štampaj' }));
    expect(output.querySelectorAll('.label-print-page-wrapper')).toHaveLength(2);
    expect(print).toHaveBeenCalledTimes(2);
    print.mockRestore();
  });

  it('shows no serial or unrelated unique field if there is no serial value', () => {
    window.localStorage.clear();
    const cats = [{ ...categories[0], fields: [
      { id: 'f-serial', name: 'Serijski broj', type: 'text' },
      { id: 'asset-tag', name: 'Broj ugovora', type: 'text', unique: true },
    ] }] as Category[];
    render(<LabelPrintSheet items={[{ ...item, specifications: { 'asset-tag': 'CONTRACT-ABC' } }]} categories={cats} onClose={vi.fn()} />);
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.queryByText('CONTRACT-ABC')).not.toBeInTheDocument();
    expect(dialog.queryByText('Serijski broj:')).not.toBeInTheDocument();
  });

  it('fine-adjusts position without changing the selected Fornax format', () => {
    const dialog = renderStudio();
    fireEvent.click(dialog.getByRole('button', { name: 'Pomjeri lijevo 0,5 mm' }));
    expect(dialog.getByLabelText('Pomak lijevo/desno (mm)')).toHaveValue('-0.5');
    expect(dialog.getByLabelText('Standardni format naljepnica')).toHaveValue('fornax-f-20');
    expect(document.querySelector('.label-print-output .label-cell')).toHaveStyle({ left: '-0.5mm' });
  });

  it('accepts signed and decimal calibration values, including a comma', () => {
    const dialog = renderStudio();
    const input = dialog.getByLabelText('Pomak lijevo/desno (mm)');
    fireEvent.change(input, { target: { value: '-' } });
    expect(input).toHaveValue('-');
    fireEvent.change(input, { target: { value: '-1,' } });
    expect(input).toHaveValue('-1,');
    fireEvent.change(input, { target: { value: '-1,5' } });
    expect(document.querySelector('.label-print-output .label-cell')).toHaveStyle({ left: '-1.5mm' });
  });

  it('blocks printing when printer limits make the edge labels unusable', () => {
    const dialog = renderStudio();
    fireEvent.change(dialog.getByLabelText('Sigurno od vrha'), { target: { value: '20' } });
    expect(dialog.getByRole('button', { name: 'Štampaj' })).toBeDisabled();
    expect(dialog.getByText(/premalo prostora na rubnim naljepnicama/)).toBeInTheDocument();
  });
});
