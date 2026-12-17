# wattmusic-admin

Codul paginii de admin **wattmusic.ro/trupa-mea-admin** (WATT Music · Admin), împărțit pe module.

Aici e **doar cod**. Datele (oferte, contracte, plăți, lead-uri, CNP-uri) stau în baza de date Supabase,
accesibilă numai după login în admin. Nu pune niciodată date de clienți în acest depozit — e public.

## Cum e organizat

| Folder | Ce era în Elementor | Ce conține |
|---|---|---|
| `src/admin/` | widgetul HTML `tm0admw` | baza adminului (login, taburi, paginile mirilor), social media, KPI, Asociate, Deal trupe |
| `src/oferte/` | widgetul HTML `tm0ofradm` | ofertele și tot ce ține de ele: WhatsApp, întâlniri, disponibilitate, pipeline, statistici, descalificați, calendar & lead-uri, contracte semnate, backup |

Fiecare fișier `NN-nume.html` e un modul (stil + markup + script). Ordinea în care se lipesc e în `ORDINE.txt`
din fiecare folder — contează, unele module se bazează pe cele dinainte.

### Module – admin (`src/admin`)
- `00-baza` – stilul general, structura paginii, login, taburile, paginile mirilor, Ask Mada, invitații Trupa Mea
- `10-tm-names` – nume afișate pentru tour manageri
- `20-social-vz` – tabul Social media + mutarea „Discuții cu potențial” în tabul lui
- `30-social-snap` – instantaneu cu postările din social media
- `40-kpi` – Statistici & KPI
- `50-asociate`, `51-asociate-ui`, `52-asociate-sold` – Asociate (criptat cu parolă), interfața și soldul
- `53-asociate-vechi` – calculele Mada–Elena dinainte de aplicație (tabel, „Reglat”, total separat); datele nu sunt în cod, stau criptate în registrul Asociate (`DATA.old`)
- `60-deal-trupe` – Deal trupe

### Module – oferte (`src/oferte`)
- `00-anti-salt` – ascunde blocurile până ajung în tabul lor (fără salturi la încărcare)
- `01-oferte-baza` – lista de oferte + formularul de ofertă nouă
- `02-prefill` – completare formular din link
- `03-busy-data` – `WM_BUSY`: zilele ocupate per trupă (public, doar „ocupat”, fără nume de clienți)
- `04-libere-whatsapp` – trupe libere la dată + trimitere pe WhatsApp
- `05-trupa-mea-acces` – retrimite accesul Trupa Mea
- `06-editare`, `07-prelungire`, `08-cautare` – modifică / prelungește / caută oferte
- `09-intalniri`, `10-intalniri-panou` – invitații la întâlnire și panoul întâlnirilor
- `11-disponibilitate` – tabelul de disponibilitate trupe
- `12-pipeline` – Discuții cu potențial mare de semnare
- `13-statistici` – statistici lunare reclame → contracte
- `14-verificare-data`, `15-verificare-locatie` – validări în formular
- `16-descalificati` – clienți descalificați
- `17-calendar-leaduri` – Calendar & contracte + Lead-uri (mutate din WattMusic Booking)
- `18-contracte-semnate` – tabul Contracte semnate (documente Drive + bani)
- `19-whatsapp-web` – pe laptop deschide WhatsApp Web direct (emoji corecte)
- `20-backup-zilnic` – backup zilnic al datelor în Drive (scriptul Google „WattMusic Backup Admin”)
- `21-discount` – buton „Discount” pe ofertă: sumă în euro scăzută din fiecare pachet (coloana `offers.discount`)

## Cum se publică o modificare

1. Modifici modulul din `src/…`.
2. `python3 tools/build.py` → refă `dist/tm0admw.html` și `dist/tm0ofradm.html` și afișează amprenta SHA-256.
3. Commit + push.
4. În widgetul `tm0admw` din Elementor se pune la `V` codul noului commit (versiunea e fixată pe commit).
   Revenire la o versiune veche = pui la `V` codul commit-ului vechi.

## Siguranță
- Backup zilnic al datelor + al codului paginii: Drive → „WattMusic – Backup admin (privat)”.
- `dist/` la commit-ul `de4d202` e identic, byte cu byte, cu ce era în Elementor pe 11.11.2026.

## Încărcătorul din Elementor (`loader/`)
- Widgetul `tm0admw` conține `loader/elementor-tm0admw.html` cu `__VERSIUNE__` înlocuit de codul commit-ului publicat.
  El descarcă `dist/tm0admw.html` și `dist/tm0ofradm.html` (jsDelivr, cu rezervă raw.githubusercontent.com)
  și le pune în pagină în ordine: întâi adminul, apoi ofertele.
- Widgetul `tm0ofradm` conține doar `loader/elementor-tm0ofradm.html` (locul unde intră ofertele).
- Versiunea încărcată se vede în consolă: `WM_ADMIN_VERSION`.
- Codul vechi, întreg, rămâne în `dist/` la commit-ul `de4d202` și în backupurile din Drive.

## Backup și restaurare (testat 11.11.2026)
- Backup: zilnic, automat, la prima deschidere a adminului (butonul „💾 Fă backup acum” sub taburi). Scriptul Google
  „WattMusic Backup Admin” (contul wattmusic.ro) salvează în Drive → „WattMusic – Backup admin (privat)” fișierul
  `date-admin_AAAA-LL-ZZ_HH-MM.json` = toate rândurile tabelului `offers` (oferte + rândurile interne: events, leads,
  stats, pipeline, deals, assoc criptat, disq).
- Verificare: același script, cu `{action:'verify'}`, compară cel mai nou backup cu baza de date (nu scrie nimic).
  Test 11.11.2026 19:32 → 147 / 147 rânduri identice.
- Restaurare (doar la nevoie, cu acordul Madei): din fișierul JSON se ia rândul dorit (după `id`) și se trimite
  `PATCH /rest/v1/offers?id=eq.<id>` cu `{notes: <notes din backup>}` (logat în admin). Se restaurează rând cu rând,
  niciodată tot tabelul orbește. Rândul `assoc` e criptat: se restaurează ca atare și se deschide cu aceeași parolă.

## Backup incremental al întregului ecosistem (de la 29.11.2026)
- Scriptul Google „WattMusic Backup Admin” v2: codul e în `tools/apps-script-backup.gs` (fără parole).
  La fiecare rulare compară amprenta fiecărei componente și salvează **doar ce s-a schimbat** în
  Drive → „WattMusic – Backup admin (privat)” → `incremental/AAAA-LL-ZZ_HH-MM/`:
  `db_<tabel>.json` (toate tabelele Supabase), `wp_pagini.json` (toate paginile site-ului), `github_<commit>.zip`.
- `ULTIMA-STARE.json` (în folderul principal) arată, pentru fiecare componentă, cel mai nou fișier – de acolo pornește restaurarea.
- `JURNAL-BACKUP.txt` – ce s-a salvat la fiecare rulare.
- Structura bazei de date (tabele, funcții RPC, reguli RLS): `tools/supabase-schema-export.sql`, rulat în
  Supabase → SQL Editor; rezultatul se salvează în același folder Drive (`schema-supabase_AAAA-LL-ZZ.sql`).
- Ghidul complet de refacere pe un laptop nou: documentul „Plan de refacere WattMusic” din același folder Drive.
