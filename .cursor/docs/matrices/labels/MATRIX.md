# Matrica: Naljepnice (A4 batch)

## Štampa

- `LabelPrintSheet` i `labels/label-print-layout.ts`: A4 uspravno, samo Fornax F-01, F-10, F-20, F-21, F-30, F-40, F-41, F-42, F-43 i F-44; zadani F-20 (4×14, 56 komada, 52,5×21,2 mm). Fabričke pozicije su izračunate iz objavljenih dimenzija i rezidualnih margina — stvarne rubove treba potvrditi probnim listom.
- Fizička geometrija lista (margine, broj redova/kolona, razmaci) odvojena je od kalibracije printera. Pomak X/Y ±10 mm ne mijenja veličinu ni razmak naljepnica. Sigurnosni rubovi printera po četiri strane (zadano 4 mm) uvlače samo sadržaj rubnih ćelija; crveni okvir u pregledu označava sigurnu zonu. Stvarni neštampivi rub ovisi o printeru i driveru.
- Probni list: okvir i centri svih polja, 100 mm linija za mjerenje i QR uzorci na uglovima (kad postoji odabrani artikal). U dijalogu štampe odabrati A4, uspravno, stvarna veličina/100%, bez zaglavlja i podnožja; bez „fit to page“. Testirati na običnom papiru i skenirati QR prije štampe na naljepnice.
- `@page` A4 bez margina; zaseban print-only portal van fiksnog/skrolabilnog modala, svaka fizička stranica zaseban blok s prijelomom. Pregled i štampa koriste isti prikaz naljepnice i iste geometrijske izračune. Razlomljene dimenzije mreže se ne zaokružuju po ćeliji.
- Četiri modula bijele zone oko QR-a; veličina uzima u obzir rubove i raspoloživi prostor. Nedovoljno prostora blokira štampu; mala veličina QR-a upozorava na potrebu provjere skeniranja. Serijski broj bez prefiksa, samo ako postoji stvarno polje i njegova vrijednost; inventurni broj uvijek, ili prazna linija za evidencijsku opremu.
- Preskakanje polja prvog lista (unos ili klik na bilo koje polje), 1–50 kopija, opcionalne vodilje i zum pregleda. Postavke uređaja čuvaju se pod `evidens.labelPrintSettings.v2`; stari v1 formati se ne prenose kako bi F-20 bio početni format.
- QR payload: puni URL `{APP_URL|origin}/equipment/{equipmentId}`. CI Chromium provjera (`npm run test:print-browser`): 1/56/57/112/113 naljepnica = 1/1/2/2/3 PDF stranice, provjera rubova svih 10 formata i dekodiranje četiri ugaona F-20 QR-a iz digitalnog prikaza. Stvarni fizički ispis zavisi od printera/papira i mora se probno potvrditi.

## Javni QR pregled

- Sken otvara `/equipment/:id` (SPA, bez auth)
- API: `GET /backend/public/equipment/:id` — read-only detalji, `productName` iz stock lota, zaduženje/skaldište, historija kretanja (bez internih ID-jeva)
- Stranica: summary kartica (kategorija, productName, inv, status, unikatna polja) + tabovi (Zaduženje / Specifikacije / Historija)

## Gdje

| Mjesto | Ko može |
|--------|---------|
| Sva oprema (`EquipmentPage`) | admin, evidenticar, skladistar (selekcija) |
| Po kategorijama | admin, evidenticar |
| Moja oprema | user (samo zaduženo) |
| `EquipmentCard` | QR print/download — isti URL format |

## Selekcija

- Checkbox po redu + „Odaberi sve“ samo na trenutnoj stranici; prethodna selekcija se zadržava
- Štampaj samo odabrane ID-eve

## Kompatibilnost

- QR skener i dalje prihvata legacy format `INVENTAR:{inv}|{id}` i URL putanje.
