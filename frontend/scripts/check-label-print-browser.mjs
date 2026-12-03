#!/usr/bin/env node
// Real browser/PDF regression: pagination, print-only isolation, F-20 safe edges and QR decoding.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { PDFDocument } from 'pdf-lib';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';

const executablePath = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((path) => path && existsSync(path));
if (!executablePath) throw new Error('Chrome/Chromium nije pronađen. Postavite CHROME_BIN na izvršnu datoteku.');
const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: false }, logLevel: 'error' });
let browser;
try {
  await server.listen();
  const address = server.httpServer.address();
  assert.ok(address && typeof address === 'object');
  browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 3 });
  await page.addInitScript(() => { window.print = () => {}; });
  for (const count of [1, 56, 57, 112, 113]) {
    await page.goto(`http://127.0.0.1:${address.port}/test/labels-print/?count=${count}`);
    await page.getByRole('dialog').waitFor();
    await page.emulateMedia({ media: 'print' });
    const sheets = page.locator('.label-print-output .label-print-page-wrapper');
    assert.equal(await sheets.count(), Math.ceil(count / 56), `print DOM ${count}`);
    if (count > 56) assert.match(await sheets.nth(1).innerText(), /INV-0056/, 'missing first item on second page');
    const pdf = await PDFDocument.load(await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true }));
    assert.equal(pdf.getPageCount(), Math.ceil(count / 56), `PDF pages ${count}`);
    const size = pdf.getPage(0).getSize();
    assert.ok(Math.abs(size.width - 595.28) < 1 && Math.abs(size.height - 841.89) < 1, 'PDF must be A4');
    if (count === 56) {
      for (const index of [0, 3, 52, 55]) {
        const cell = sheets.first().locator('.label-cell').nth(index);
        const bounds = await cell.evaluate((element) => {
          const sheet = element.closest('.label-sheet').getBoundingClientRect();
          const qr = element.querySelector('svg').getBoundingClientRect();
          const text = element.querySelector('.flex-col').getBoundingClientRect();
          return {
            left: Math.min(qr.left, text.left) - sheet.left,
            right: sheet.right - Math.max(qr.right, text.right),
            top: Math.min(qr.top, text.top) - sheet.top,
            bottom: sheet.bottom - Math.max(qr.bottom, text.bottom),
          };
        });
        for (const edge of Object.values(bounds)) assert.ok(edge >= 3.8 * 96 / 25.4, `edge too close, cell ${index + 1}: ${JSON.stringify(bounds)}`);
        const png = PNG.sync.read(await cell.locator('svg').screenshot());
        const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
        assert.ok(decoded?.data.endsWith(`/equipment/00000000-0000-4000-8000-${String(index).padStart(12, '0')}`), `QR decode failed on cell ${index + 1}`);
      }
    }
    await page.emulateMedia({ media: 'screen' });
  }
  const formats = await page.locator('#label-preset option').evaluateAll((options) => options.map((option) => option.value));
  assert.equal(formats.length, 10, 'only the requested Fornax formats');
  for (const format of formats) {
    await page.locator('#label-preset').selectOption(format);
    await page.emulateMedia({ media: 'print' });
    const corners = await page.locator('.label-print-output .label-sheet').first().evaluate((sheet) => {
      const bounds = sheet.getBoundingClientRect();
      const cells = [...sheet.querySelectorAll('.label-cell')];
      const cols = Number(document.querySelector('#lm-cols').value);
      return [0, cols - 1, cells.length - cols, cells.length - 1].map((index) => {
        const qr = cells[index].querySelector('svg').getBoundingClientRect();
        const text = cells[index].querySelector('.flex-col').getBoundingClientRect();
        return Math.min(qr.left - bounds.left, qr.top - bounds.top, bounds.right - qr.right, bounds.bottom - qr.bottom,
          text.left - bounds.left, text.top - bounds.top, bounds.right - text.right, bounds.bottom - text.bottom);
      });
    });
    assert.ok(corners.every((distance) => distance >= 3.8 * 96 / 25.4), `unsafe corners for ${format}: ${corners}`);
    await page.emulateMedia({ media: 'screen' });
  }
  await page.locator('#label-preset').selectOption('fornax-f-20');
  await page.getByRole('button', { name: 'Štampaj probni list za kalibraciju' }).click();
  await page.emulateMedia({ media: 'print' });
  const calibration = page.locator('.label-print-output');
  assert.equal(await calibration.locator('svg').count(), 4, 'calibration has four QR samples');
  assert.match(await calibration.innerText(), /100 mm/);
  assert.equal((await PDFDocument.load(await page.pdf({ format: 'A4', preferCSSPageSize: true }))).getPageCount(), 1, 'calibration page count');
  await page.close();
  console.log('Label print browser regression passed: 1–3 A4 pages, safe F-20 corners, four decoded QR codes and calibration sheet.');
} finally {
  await browser?.close();
  await server.close();
}
