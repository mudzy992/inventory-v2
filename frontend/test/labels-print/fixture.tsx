import { createRoot } from 'react-dom/client';
import '../../src/index.css';
import { LabelPrintSheet } from '../../src/components/LabelPrintSheet';
import type { Category, Equipment } from '../../src/types';

const count = Number(new URLSearchParams(window.location.search).get('count') ?? 57);
const categories = [{
  id: 'category-1', name: 'Laptop', fields: [{ id: 'serial', name: 'Serijski broj', type: 'text' }], optionalFields: [],
}] as unknown as Category[];
const items = Array.from({ length: count }, (_, index) => ({
  id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
  categoryId: 'category-1', inventoryNumber: `INV-${String(index).padStart(4, '0')}`,
  isAccountingTracked: true, specifications: { serial: 'SN-123456' },
  stockLot: { productName: 'Test laptop' }, status: 'skladiste',
})) as unknown as Equipment[];

createRoot(document.getElementById('root')!).render(
  <LabelPrintSheet items={items} categories={categories} onClose={() => {}} />,
);
