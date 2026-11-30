/**
 * GOJEK INSTANT PARKING VALIDATOR — Terminal Leuwipanjang
 * Google Sheets-bound Apps Script. V8 runtime.
 *
 * Add Script Properties (Project Settings > Script properties):
 *   STAFF_PIN = long, private PIN/passphrase for parking attendants
 *   ADMIN_PIN = DIFFERENT long, private PIN/passphrase for administrator
 *   WEB_APP_URL = exact currently deployed /exec URL (without query params)
 * Never put real PINs or QR tokens in publicly accessible materials.
 */

const CFG = Object.freeze({
  CARDS: "Kartu",
  LOGS: "Transaksi",
  SUMMARY: "Rekap_Shift",
  ALERTS: "Scan_Ditolak",
  TOTAL_CARDS: 100,
  TIMEZONE: "Asia/Jakarta",
  DUPLICATE_WINDOW_SECONDS: 90,
});

/** Run once from the Apps Script editor, before deploying. */
function setupSystem() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty("STAFF_PIN") || !props.getProperty("ADMIN_PIN")) {
    throw new Error("Isi STAFF_PIN dan ADMIN_PIN di Project Settings > Script properties.");
  }
  if (props.getProperty("STAFF_PIN") === props.getProperty("ADMIN_PIN")) {
    throw new Error("STAFF_PIN dan ADMIN_PIN harus berbeda.");
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error("Buat Apps Script dari menu Extensions > Apps Script di Google Sheets.");
  ss.setSpreadsheetTimeZone(CFG.TIMEZONE);

  const cards = getOrCreateSheet_(ss, CFG.CARDS, ["Nomor Kartu", "Token QR (RAHASIA)", "Terakhir Keluar", "Jumlah Dipakai"]);
  getOrCreateSheet_(ss, CFG.LOGS, ["Waktu Validasi", "Tanggal Shift", "Shift", "Nomor Kartu", "Sumber"]);
  getOrCreateSheet_(ss, CFG.SUMMARY, ["Tanggal Shift", "Shift", "Total Gratis Parkir", "Update Terakhir"]);
  getOrCreateSheet_(ss, CFG.ALERTS, ["Waktu", "Nomor Kartu", "Alasan", "Sumber"]);

  // Idempotent: never regenerate tokens, which would invalidate printed cards.
  if (cards.getLastRow() === 1) {
    const values = Array.from({ length: CFG.TOTAL_CARDS }, (_, i) => [String(i + 1).padStart(3, "0"), Utilities.getUuid(), "", 0]);
    cards.getRange(2, 1, CFG.TOTAL_CARDS, 4).setNumberFormat("@");
    cards.getRange(2, 1, CFG.TOTAL_CARDS, 4).setValues(values);
    cards.getRange(2, 3, CFG.TOTAL_CARDS, 1).setNumberFormat("dd mmm yyyy HH:mm:ss");
    cards.getRange(2, 4, CFG.TOTAL_CARDS, 1).setNumberFormat("0");
  } else if (cards.getLastRow() - 1 !== CFG.TOTAL_CARDS) {
    throw new Error("Jumlah kartu existing tidak 100. Jangan overwrite data lama; cek sheet Kartu.");
  }
  // Keep identifiers as text so 001 stays 001; recap keys stay stable.
  cards.getRange(2, 1, cards.getMaxRows() - 1, 1).setNumberFormat("@");
  ss.getSheetByName(CFG.LOGS)
    .getRange(2, 2, ss.getSheetByName(CFG.LOGS).getMaxRows() - 1, 1)
    .setNumberFormat("@");
  ss.getSheetByName(CFG.SUMMARY)
    .getRange(2, 1, ss.getSheetByName(CFG.SUMMARY).getMaxRows() - 1, 1)
    .setNumberFormat("@");
  cards.setFrozenRows(1);
  cards.getRange(1, 1, 1, 4).setBackground("#008F49").setFontColor("white").setFontWeight("bold");
  cards.autoResizeColumns(1, 4);
  ss.getSheetByName(CFG.LOGS).setFrozenRows(1);
  ss.getSheetByName(CFG.SUMMARY).setFrozenRows(1);
  ss.getSheetByName(CFG.ALERTS).setFrozenRows(1);
  return "Siap. Ada 100 kartu unik. Deploy Web App, lalu buka ?mode=print untuk mencetak QR.";
}

function getOrCreateSheet_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setBackground("#008F49").setFontColor("white").setFontWeight("bold");
    sheet.setFrozenRows(1);
    sheet.autoResizeColumns(1, headers.length);
  }
  return sheet;
}

/** Web app modes: station (scanner), print (admin), direct QR link (card), or REST API. */
function doGet(e) {
  const p = e && e.parameter ? e.parameter : {};

  // Support direct API calls via GET
  if (p.action) {
    let result = { ok: false, message: "Aksi tidak dikenal." };
    if (p.action === "verifyPin") {
      result = verifyStaffPin(p.pin);
    } else if (p.action === "validate") {
      result = validateExit(p.qr, p.pin, p.source || "GitHub Pages Scanner");
    } else if (p.action === "verifyAdminPin") {
      const authorized = adminAuthorized_(p.pin);
      result = authorized ? { ok: true, message: "PIN Admin terverifikasi." } : { ok: false, message: "PIN Admin salah." };
    } else if (p.action === "getPrintData") {
      try {
        result = Object.assign({ ok: true }, getPrintData(p.pin));
      } catch (err) {
        result = { ok: false, message: err.message || String(err) };
      }
    } else if (p.action === "rotateCardToken") {
      try {
        const msg = rotateCardToken(p.card, p.pin);
        result = { ok: true, message: msg };
      } catch (err) {
        result = { ok: false, message: err.message || String(err) };
      }
    }
    return ContentService.createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  }

  const mode = ["station", "print"].indexOf(p.mode) >= 0 ? p.mode : p.no || p.k ? "card" : "station";
  const c = /^\d{3}$/.test(String(p.no || "")) ? String(p.no) : "";
  const k = /^[0-9a-f-]{36}$/i.test(String(p.k || "")) ? String(p.k) : "";
  let page;
  try {
    page = HtmlService.createTemplateFromFile("Index");
  } catch (_) {
    page = HtmlService.createTemplateFromFile("index");
  }
  page.boot = JSON.stringify({ mode, c, k }).replace(/</g, "\\u003c");
  return page.evaluate().setTitle("Gojek Instant | Parking Validator").addMetaTag("viewport", "width=device-width, initial-scale=1");
}

/** REST API endpoint via POST (Supports external frontends like GitHub Pages) */
function doPost(e) {
  try {
    let payload = {};
    if (e && e.postData && e.postData.contents) {
      try {
        payload = JSON.parse(e.postData.contents);
      } catch (_) {
        payload = e.parameter || {};
      }
    } else if (e && e.parameter) {
      payload = e.parameter;
    }

    let result = { ok: false, message: "Aksi tidak dikenal." };
    const action = payload.action;

    if (action === "verifyPin") {
      result = verifyStaffPin(payload.pin);
    } else if (action === "validate") {
      result = validateExit(payload.qr, payload.pin, payload.source || "GitHub Pages Scanner");
    } else if (action === "verifyAdminPin") {
      const authorized = adminAuthorized_(payload.pin);
      result = authorized ? { ok: true, message: "PIN Admin terverifikasi." } : { ok: false, message: "PIN Admin salah." };
    } else if (action === "getPrintData") {
      try {
        result = Object.assign({ ok: true }, getPrintData(payload.pin));
      } catch (err) {
        result = { ok: false, message: err.message || String(err) };
      }
    } else if (action === "rotateCardToken") {
      try {
        const msg = rotateCardToken(payload.card, payload.pin);
        result = { ok: true, message: msg };
      } catch (err) {
        result = { ok: false, message: err.message || String(err) };
      }
    }

    return ContentService.createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      ok: false,
      message: "Server error: " + (err.message || err)
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

function staffAuthorized_(pin) {
  const expected = PropertiesService.getScriptProperties().getProperty("STAFF_PIN");
  return !!expected && expected === String(pin || "");
}
function adminAuthorized_(pin) {
  const expected = PropertiesService.getScriptProperties().getProperty("ADMIN_PIN");
  return !!expected && expected === String(pin || "");
}
function requireAdmin_(pin) {
  if (!adminAuthorized_(pin)) throw new Error("PIN admin salah.");
}

/** Check PIN instantly from frontend before activating camera/session */
function verifyStaffPin(pin) {
  const authorized = staffAuthorized_(pin);
  const now = new Date();
  if (!authorized) {
    try {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const alerts = ss.getSheetByName(CFG.ALERTS);
      if (alerts) {
        alerts.appendRow([now, "-", "PERCOBAAN PIN PETUGAS SALAH", "Web App"]);
      }
    } catch (_) {}
    return { ok: false, message: "PIN petugas salah. Akses ditolak!" };
  }
  return { ok: true, message: "PIN terverifikasi." };
}

/** QR URLs use ?no=025&k=UUID. Avoid Apps Script reserved parameter `c`. */
function parseQr_(raw) {
  const value = String(raw || "").trim();
  const cMatch = value.match(/[?&]no=(\d{3})(?:&|$)/);
  const kMatch = value.match(/[?&]k=([0-9a-f-]{36})(?:&|$)/i);
  if (!cMatch || !kMatch) throw new Error("QR tidak dikenali. Scan QR asli, bukan nomor kartu.");
  return { c: cMatch[1], k: kMatch[1].toLowerCase() };
}

function getShift_(date) {
  const hour = Number(Utilities.formatDate(date, CFG.TIMEZONE, "H"));
  let day = Utilities.formatDate(date, CFG.TIMEZONE, "yyyy-MM-dd");
  let shift;
  if (hour >= 6 && hour < 14) shift = "Pagi (06-14)";
  else if (hour >= 14 && hour < 22) shift = "Siang (14-22)";
  else {
    shift = "Malam (22-06)";
    // Overnight shift belongs to its starting calendar date.
    if (hour < 6) day = Utilities.formatDate(new Date(date.getTime() - 24 * 60 * 60 * 1000), CFG.TIMEZONE, "yyyy-MM-dd");
  }
  return { day, shift };
}

/**
 * Called by station scanner or the confirmation button on a QR link.
 * Each valid exit creates ONE transaction; card remains reusable.
 */
function validateExit(rawQr, staffPin, source) {
  const origin = source === "station" ? "Kamera Pos" : "QR Android";
  if (!staffAuthorized_(staffPin)) {
    try {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const alerts = ss.getSheetByName(CFG.ALERTS);
      if (alerts) {
        alerts.appendRow([new Date(), "-", "PIN SALAH SAAT VALIDASI", origin]);
      }
    } catch (_) {}
    return { ok: false, message: "PIN Petugas Salah! Validasi Ditolak.", card: null };
  }

  let qr;
  try {
    qr = parseQr_(rawQr);
  } catch (err) {
    try {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const alerts = ss.getSheetByName(CFG.ALERTS);
      if (alerts) {
        alerts.appendRow([new Date(), "-", "FORMAT QR TIDAK DIKENAL: " + String(rawQr || "").substring(0, 50), origin]);
      }
    } catch (_) {}
    return { ok: false, message: "QR TIDAK DIKENALI. Pastikan scan QR Kartu Resmi.", card: null };
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error("Sistem sedang sibuk, coba scan lagi.");

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const cards = ss.getSheetByName(CFG.CARDS);
    if (!cards || cards.getLastRow() < 2) throw new Error("Jalankan setupSystem() dahulu.");
    const entries = cards.getRange(2, 1, cards.getLastRow() - 1, 4).getValues();
    const index = entries.findIndex((row) => String(row[0]).padStart(3, "0") === qr.c);
    const now = new Date();
    if (index < 0 || String(entries[index][1]).toLowerCase() !== qr.k) {
      ss.getSheetByName(CFG.ALERTS).appendRow([now, qr.c, "TOKEN TIDAK SESUAI", origin]);
      return { ok: false, message: "QR TIDAK VALID. Kartu wajib diperiksa.", card: qr.c };
    }
    const lastScan = entries[index][2];
    if (lastScan instanceof Date && now.getTime() - lastScan.getTime() >= 0 && now.getTime() - lastScan.getTime() < CFG.DUPLICATE_WINDOW_SECONDS * 1000) {
      ss.getSheetByName(CFG.ALERTS).appendRow([now, qr.c, "SCAN ULANG < 90 DETIK", origin]);
      return { ok: false, message: "SUDAH DISCAN BARU SAJA. Tidak dihitung ulang.", card: qr.c };
    }

    const shift = getShift_(now);
    // Append event log (one row per parking benefit, not one row per physical card).
    ss.getSheetByName(CFG.LOGS).appendRow([now, shift.day, shift.shift, qr.c, origin]);

    // Update individual card history.
    cards.getRange(index + 2, 3, 1, 2).setValues([[now, Number(entries[index][3] || 0) + 1]]);

    // Update shift recap for quick operations and reconciliation.
    const rec = ss.getSheetByName(CFG.SUMMARY);
    const recRows = rec.getLastRow() > 1 ? rec.getRange(2, 1, rec.getLastRow() - 1, 4).getValues() : [];
    const recIndex = recRows.findIndex((row) => String(row[0]) === shift.day && String(row[1]) === shift.shift);
    let count;
    if (recIndex < 0) {
      count = 1;
      rec.appendRow([shift.day, shift.shift, count, now]);
    } else {
      count = Number(recRows[recIndex][2] || 0) + 1;
      rec.getRange(recIndex + 2, 3, 1, 2).setValues([[count, now]]);
    }
    return {
      ok: true,
      card: qr.c,
      message: "VALID — GRATIS PARKIR",
      shift: shift.shift,
      shiftDate: shift.day,
      shiftCount: count,
      time: Utilities.formatDate(now, CFG.TIMEZONE, "dd/MM/yyyy HH:mm:ss"),
    };
  } finally {
    lock.releaseLock();
  }
}

/** Admin-only: fetch QR content for local in-browser rendering and printing. */
function getPrintData(adminPin) {
  requireAdmin_(adminPin);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(CFG.CARDS);
  if (!sheet || sheet.getLastRow() < 2) throw new Error("Jalankan setupSystem() dahulu.");
  // Never fall back to ScriptApp.getService().getUrl(): Workspace may return
  // a different URL shape, which makes every printed QR inaccessible.
  const baseUrl = String(PropertiesService.getScriptProperties().getProperty("WEB_APP_URL") || "")
    .trim()
    .replace(/\?.*$/, "")
    .replace(/\/$/, "");
  if (!/^https:\/\/script\.google\.com\/(?:a\/macros\/[^/]+\/|macros\/)s\/[^/]+\/exec$/.test(baseUrl)) {
    throw new Error("WEB_APP_URL tidak valid. Isi URL deployment /exec (tanpa ?mode=print) di Script Properties.");
  }
  const cards = sheet
    .getRange(2, 1, sheet.getLastRow() - 1, 2)
    .getValues()
    .map((row) => ({
      card: String(row[0]).padStart(3, "0"),
      token: String(row[1]),
      url: baseUrl + "?no=" + encodeURIComponent(String(row[0]).padStart(3, "0")) + "&k=" + encodeURIComponent(String(row[1])),
    }));
  return { cards };
}

/** Admin-only: display the latest recap rows in the web interface. */
function getRecentSummary(adminPin) {
  requireAdmin_(adminPin);
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CFG.SUMMARY);
  if (!sh || sh.getLastRow() <= 1) return [];
  const n = Math.min(sh.getLastRow() - 1, 30);
  const rows = sh.getRange(sh.getLastRow() - n + 1, 1, n, 4).getValues();
  return rows.reverse().map((r) => ({ day: String(r[0]), shift: String(r[1]), total: Number(r[2]) }));
}

/** Admin-only: invalidate a suspected copied code. REPRINT that one card afterward. */
function rotateCardToken(cardNumber, adminPin) {
  requireAdmin_(adminPin);
  const no = String(cardNumber).padStart(3, "0");
  if (!/^\d{3}$/.test(no)) throw new Error("Nomor kartu tidak valid.");
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CFG.CARDS);
    const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
    const idx = rows.findIndex((r) => String(r[0]).padStart(3, "0") === no);
    if (idx < 0) throw new Error("Kartu tidak ditemukan.");
    sh.getRange(idx + 2, 2).setValue(Utilities.getUuid());
    return "QR kartu " + no + " telah diganti. QR lama tidak valid. Cetak ulang label QR kartu ini.";
  } finally {
    lock.releaseLock();
  }
}
