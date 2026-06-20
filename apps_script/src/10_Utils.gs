// ===== Utilities =====
function checkToken_(t) { return !!t && t === ACCESS_TOKEN; }

function json_(d) {
  return ContentService.createTextOutput(JSON.stringify(d)).setMimeType(ContentService.MimeType.JSON);
}

function nowText_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss'); }

function getSpreadsheet_() { return SpreadsheetApp.getActiveSpreadsheet(); }

function cellText_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
  if (v === null || v === undefined) return '';
  return String(v);
}

function intVal_(v) {
  if (v === '' || v === null || v === undefined) return 0;
  var n = typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, ''));
  return isNaN(n) ? 0 : Math.round(n);
}

function genId_(prefix) {
  return (prefix || '') + Utilities.getUuid().replace(/-/g, '').slice(0, 12).toUpperCase();
}

function padEmp_(v) {
  var s = String(v || '').replace(/\D/g, '');
  while (s.length < 8) s = '0' + s;
  return s.slice(-8);
}

function getOrCreateSheet_(name, headers) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    if (headers && headers.length) sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  } else if (headers && headers.length) {
    var lastCol = sheet.getLastColumn();
    if (lastCol === 0) sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  return sheet;
}

function ensureHeaders_(sheet, headers) {
  if (!headers) return;
  var lastCol = sheet.getLastColumn();
  if (lastCol === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    return;
  }
  var existing = sheet.getRange(1, 1, 1, Math.max(lastCol, headers.length)).getValues()[0];
  for (var i = 0; i < headers.length; i++) {
    if (existing[i] !== headers[i]) sheet.getRange(1, i + 1, 1, 1).setValue(headers[i]);
  }
}

function readAllRows_(sheet) {
  var range = sheet.getDataRange();
  if (range.getNumRows() < 2) {
    var hdrs = sheet.getLastColumn() > 0 ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0] : [];
    return { headers: hdrs, rows: [] };
  }
  var values = range.getValues();
  var headers = values.shift();
  var rows = values.filter(function (r) { return r.some(function (v) { return v !== '' && v !== null; }); });
  return { headers: headers, rows: rows };
}

function rowsToObjects_(headers, rows) {
  return rows.map(function (r) {
    var obj = {};
    for (var i = 0; i < headers.length; i++) obj[headers[i]] = cellText_(r[i]);
    return obj;
  });
}

function withLock_(timeoutMs, fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(timeoutMs || 15000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function okOrError_(ok, message, extra) {
  var out = { ok: ok };
  if (message) out.message = message;
  if (extra) Object.keys(extra).forEach(function (k) { out[k] = extra[k]; });
  return out;
}

function levenshtein_(a, b) {
  a = String(a || '').toLowerCase();
  b = String(b || '').toLowerCase();
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  var m = [];
  for (var i = 0; i <= b.length; i++) m[i] = [i];
  for (var j = 0; j <= a.length; j++) m[0][j] = j;
  for (i = 1; i <= b.length; i++) {
    for (j = 1; j <= a.length; j++) {
      m[i][j] = b.charAt(i - 1) === a.charAt(j - 1)
        ? m[i - 1][j - 1]
        : Math.min(m[i - 1][j - 1] + 1, Math.min(m[i][j - 1] + 1, m[i - 1][j] + 1));
    }
  }
  return m[b.length][a.length];
}

function fuzzyScore_(needle, hay) {
  needle = String(needle || '').toLowerCase();
  hay = String(hay || '').toLowerCase();
  if (!needle) return 1;
  if (hay === needle) return 1000;
  if (hay.indexOf(needle) >= 0) return 800 - Math.abs(hay.length - needle.length);
  if (needle.indexOf(hay) >= 0) return 600 - Math.abs(hay.length - needle.length);
  var dist = levenshtein_(needle, hay);
  var maxLen = Math.max(needle.length, hay.length) || 1;
  return Math.max(0, 500 - dist * 50 - Math.abs(hay.length - needle.length) * 5) - maxLen;
}
