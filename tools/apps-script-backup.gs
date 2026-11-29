/**
 * WattMusic Backup Admin – v2 (29.11.2026): backup INCREMENTAL al întregului ecosistem.
 *
 * Rulează în contul wattmusic.ro@gmail.com (Apps Script „WattMusic Backup Admin”, aplicație web).
 * E apelat din admin (modulul 20-backup-zilnic) cu sesiunea Madei: {at:<token>} sau {at, action:'verify'}.
 *
 * Ce salvează (doar ce S-A SCHIMBAT de la ultimul backup – comparat după amprentă SHA-256):
 *   1. Baza de date Supabase: fiecare tabel din TABLES (toate rândurile)        -> db_<tabel>.json
 *   2. Site-ul WordPress: toate paginile publicate (conținutul HTML complet)   -> wp_pagini.json
 *   3. Codul adminului din GitHub (arhiva zip a ultimului commit)              -> github_<commit>.zip
 *   4. Copie a acestui script                                                  -> (în GitHub: tools/apps-script-backup.gs)
 *
 * Unde: Drive -> „WattMusic – Backup admin (privat)” -> „incremental” -> AAAA-LL-ZZ_HH-MM/
 * Plus „ULTIMA-STARE.json” în folderul principal: pentru fiecare componentă, fișierul cel mai nou
 * (de acolo pornește orice restaurare). Opțional, o a doua copie într-un alt Drive (FOLDER_COPIE).
 *
 * Nimic nu se șterge. Nu conține parole: cheia Supabase de mai jos e cea publică (aceeași ca în site),
 * datele se citesc doar cu sesiunea Madei (RLS: is_team).
 */
var SB_URL = 'https://zillhgmbhwurnmtssmqx.supabase.co';
var SB_KEY = 'sb_publishable_wUOg2nD0rwVt8q8sXpkTZQ_z2xTeVpt';
var FOLDER_ID = '1hDg4XshN0699OQ4_YNjq_1csMJaCMJvj';          // WattMusic – Backup admin (privat)
var FOLDER_COPIE = '';                                          // opțional: id folder dintr-un alt cont (partajat cu wattmusic.ro@gmail.com, drept de editare)
var SITE = 'https://wattmusic.ro';
var REPO = 'wattmusicro-max/wattmusic-admin';
var TEAM_EMAILS = ['wattmusic.ro@gmail.com'];
// Tabelele din Supabase. Un tabel care nu există sau nu se poate citi e sărit și apare în raport.
var TABLES = ['offers', 'couples', 'requests', 'guestbook', 'faq', 'bands', 'social_posts', 'secrets', 'team_members',
              'capsules', 'questions', 'guests', 'tracking', 'messages', 'photos'];

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var user = checkUser_(body.at);
    if (body.action === 'verify') return out_(verify_(body.at));
    return out_(backup_(body.at, user, body.force === true));
  } catch (err) {
    return out_({ok: false, err: String(err && err.message || err)});
  }
}
function doGet() { return out_({ok: true, info: 'WattMusic Backup Admin v2 – folosește POST din admin'}); }

/* ---------- backup ---------- */
function backup_(at, user, force) {
  var props = PropertiesService.getScriptProperties();
  var state = JSON.parse(props.getProperty('STATE') || '{}');   // {componenta: {hash, file, fileId, date}}
  var root = DriveApp.getFolderById(FOLDER_ID);
  var stamp = Utilities.formatDate(new Date(), 'Europe/Bucharest', 'yyyy-MM-dd_HH-mm');
  var dayFolder = null, saved = [], same = [], skipped = [], rows = 0;
  function folder() {
    if (!dayFolder) dayFolder = sub_(sub_(root, 'incremental'), stamp);
    return dayFolder;
  }
  function keep(comp, name, blob, hash) {
    if (!force && state[comp] && state[comp].hash === hash) { same.push(comp); return; }
    var f = folder().createFile(blob.setName(name));
    state[comp] = {hash: hash, file: stamp + '/' + name, fileId: f.getId(), date: stamp};
    saved.push(comp);
    if (FOLDER_COPIE) { try { f.makeCopy(stamp + '__' + name, DriveApp.getFolderById(FOLDER_COPIE)); } catch (x) { skipped.push(comp + ' (copie: ' + x.message + ')'); } }
  }

  // 1. Supabase – fiecare tabel
  TABLES.forEach(function (t) {
    try {
      var data = readTable_(at, t);
      if (t === 'offers') rows = data.length;
      var json = JSON.stringify({table: t, count: data.length, at: new Date().toISOString(), rows: data});
      keep('db_' + t, 'db_' + t + '.json', Utilities.newBlob(json, 'application/json'), sha_(JSON.stringify(data)));
    } catch (x) { skipped.push('db_' + t + ' (' + String(x.message || x).slice(0, 80) + ')'); }
  });

  // 2. WordPress – toate paginile (conținutul complet, inclusiv codul din widgeturile HTML)
  try {
    var pages = [], p = 1;
    while (p < 20) {
      var r = UrlFetchApp.fetch(SITE + '/wp-json/wp/v2/pages?per_page=50&page=' + p + '&_fields=id,slug,status,modified,link,title,content,template,parent',
                                {muteHttpExceptions: true});
      if (r.getResponseCode() !== 200) break;
      var arr = JSON.parse(r.getContentText()); if (!arr.length) break;
      pages = pages.concat(arr); if (arr.length < 50) break; p++;
    }
    if (!pages.length) throw new Error('nicio pagină citită');
    var sig = pages.map(function (x) { return x.id + ':' + x.modified + ':' + sha_(x.content && x.content.rendered || ''); }).join('|');
    keep('wp_pagini', 'wp_pagini.json', Utilities.newBlob(JSON.stringify({site: SITE, at: new Date().toISOString(), count: pages.length, pages: pages}), 'application/json'), sha_(sig));
  } catch (x) { skipped.push('wp_pagini (' + x.message + ')'); }

  // 3. GitHub – arhiva codului, doar când există commit nou
  try {
    var c = UrlFetchApp.fetch('https://api.github.com/repos/' + REPO + '/commits/main', {muteHttpExceptions: true, headers: {Accept: 'application/vnd.github+json'}});
    if (c.getResponseCode() !== 200) throw new Error('GitHub ' + c.getResponseCode());
    var sha = JSON.parse(c.getContentText()).sha;
    if (force || !state.github || state.github.hash !== sha) {
      var z = UrlFetchApp.fetch('https://codeload.github.com/' + REPO + '/zip/' + sha, {muteHttpExceptions: true});
      if (z.getResponseCode() !== 200) throw new Error('zip ' + z.getResponseCode());
      keep('github', 'github_' + sha.slice(0, 7) + '.zip', z.getBlob().setContentType('application/zip'), sha);
    } else same.push('github');
  } catch (x) { skipped.push('github (' + x.message + ')'); }

  // starea curentă (de aici pornește restaurarea)
  props.setProperty('STATE', JSON.stringify(state));
  var manifest = {
    actualizat: stamp, de: user.email,
    explicatie: 'Pentru fiecare componentă: cel mai nou fișier salvat. Restaurarea pornește de aici (vezi „Plan de refacere WattMusic”).',
    componente: state, sarite: skipped
  };
  var mf = root.getFilesByName('ULTIMA-STARE.json');
  if (mf.hasNext()) mf.next().setContent(JSON.stringify(manifest, null, 2));
  else root.createFile('ULTIMA-STARE.json', JSON.stringify(manifest, null, 2), 'application/json');
  log_(root, stamp + ' · salvat: ' + (saved.join(', ') || 'nimic nou') + (skipped.length ? ' · sărit: ' + skipped.join('; ') : ''));
  return {ok: true, rows: rows, saved: saved, same: same.length, skipped: skipped, folder: dayFolder ? stamp : null};
}

/* ---------- verificare: ultima stare vs baza de date (nu scrie nimic) ---------- */
function verify_(at) {
  var state = JSON.parse(PropertiesService.getScriptProperties().getProperty('STATE') || '{}'), res = {};
  Object.keys(state).filter(function (k) { return k.indexOf('db_') === 0; }).forEach(function (k) {
    try {
      var live = readTable_(at, k.slice(3));
      var saved = JSON.parse(DriveApp.getFileById(state[k].fileId).getBlob().getDataAsString()).rows;
      res[k] = {salvate: saved.length, live: live.length, identic: sha_(JSON.stringify(saved)) === sha_(JSON.stringify(live)), din: state[k].date};
    } catch (x) { res[k] = {eroare: x.message}; }
  });
  return {ok: true, verify: res};
}

/* ---------- utilitare ---------- */
function checkUser_(at) {
  if (!at) throw new Error('lipsește sesiunea');
  var r = UrlFetchApp.fetch(SB_URL + '/auth/v1/user', {headers: {apikey: SB_KEY, Authorization: 'Bearer ' + at}, muteHttpExceptions: true});
  if (r.getResponseCode() !== 200) throw new Error('sesiune invalidă');
  var u = JSON.parse(r.getContentText());
  if (TEAM_EMAILS.indexOf(String(u.email || '').toLowerCase()) < 0) throw new Error('utilizator neautorizat');
  return u;
}
function readTable_(at, t) {
  var all = [], from = 0, step = 1000;
  while (true) {
    var r = UrlFetchApp.fetch(SB_URL + '/rest/v1/' + t + '?select=*', {
      headers: {apikey: SB_KEY, Authorization: 'Bearer ' + at, Range: from + '-' + (from + step - 1), 'Range-Unit': 'items'},
      muteHttpExceptions: true});
    var code = r.getResponseCode();
    if (code !== 200 && code !== 206) throw new Error('HTTP ' + code);
    var arr = JSON.parse(r.getContentText()); all = all.concat(arr);
    if (arr.length < step) break; from += step;
  }
  return all;
}
function sha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}
function sub_(parent, name) { var it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : parent.createFolder(name); }
function log_(root, line) {
  var it = root.getFilesByName('JURNAL-BACKUP.txt');
  if (it.hasNext()) { var f = it.next(); f.setContent((line + '\n' + f.getBlob().getDataAsString()).slice(0, 200000)); }
  else root.createFile('JURNAL-BACKUP.txt', line + '\n', 'text/plain');
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
