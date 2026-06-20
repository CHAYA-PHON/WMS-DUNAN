// ===== 00_Config.gs =====
// ===== Config =====
var ACCESS_TOKEN = 'AKfycbxo45sYymz5C3JzKb8_RJiL4tEtNpI520JSYRQFzyOB4bF3DBYVFLZ-_FZyUSxPwAf0gA';
var APP_VERSION = '2026-06-21-2';
var TX_IN_PREFIX = 'TX_IN_';
var TX_OUT_PREFIX = 'TX_OUT_';
var ADMIN_USERNAME = 'admin';
var DEFAULT_ADMIN_PASSWORD = '123456';
var PIN_MAX_LEN = 6;
var BOI_CUSTOMER = 'BOI';

var SHEET_HEADERS = {
  Products:           ['Custumer','BD/BZ/CP','SAP No','Part No','Part Name','Old Stock','IN','OUT','UP_DATE','Balance','Full Box','Package Type & Size','KEY','Updated At'],
  Employees:          ['Employee ID','Full Name','Department','PIN','Role','Shift_work','Shift_DAY&Nigth','Phone','Status','Photo','Created At','Updated At'],
  Work_schedule:      ['Key_ID','Shift_work','Shift_DAY&Nigth','start','end','approve_By','approve_day_time'],
  LOCATION_ID:        ['LOCATION_ID','LOCATION_NAME'],
  Location:           ['KEY','Custumer','SAP No','Part No','Part Name','location','IN','Out','Balance','Updated At'],
  Customers:          ['Name','Type','Note','Created At'],
  discrepancy_requests:['KEY_ID','Part_No','Qty','stock_Qty','DIF','by','Day_Time','approve_By','approve_day_time','Status'],
  edit_logs:          ['Key_ID','Type_EDIT','LABAL_KEY','Part_No','Qty','By','Shift','Day_Time','Qty_Box','Package Type & Size','Location','Day_Time_Edit','Edit_By']
};

var TX_HEADERS = {
  TX_IN:  ['TX_ID','Type_IN','LABAL_KEY','Part_No','Qty','By','Shift','Day_Time','Qty_Box','Package Type & Size','Location','Note','Created At','Updated At'],
  TX_OUT: ['TX_ID','Type_OUT','LABAL_KEY','Part_No','Qty','By','Shift','Day_Time','Qty_Box','Package Type & Size','Location','Note','Created At','Updated At']
};

// Monthly close: วันที่ 1 เวลา 08:30 น. (Asia/Bangkok) เป็นต้นไปของเดือนใหม่
// กะกลางคืน: ถ้า Day_Time ก่อน 08:30 ของวันที่ 1 → นับเป็น Nigth ของเดือนก่อน
function businessMonthFromDate_(date) {
  if (!(date instanceof Date)) date = new Date(date);
  var hour = date.getHours();
  var day = date.getDate();
  var y = date.getFullYear();
  var m = date.getMonth();
  if (day === 1 && hour < 8) {
    // before 08:30 on day 1 -> belongs to previous month
    if (m === 0) return (y - 1) + '-12';
    return y + '-' + ('0' + m).slice(-2);
  }
  return y + '-' + ('0' + (m + 1)).slice(-2);
}

// ===== 10_Utils.gs =====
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

// ===== 20_Auth.gs =====
// ===== Authentication (admin + employee PIN 6 digits) =====
function login_(username, password) {
  username = String(username || '').trim();
  password = String(password || '');
  if (!username) return okOrError_(false, 'Username is required');
  if (!password) return okOrError_(false, 'Password is required');
  if (username === ADMIN_USERNAME) {
    var settings = readSettings_();
    var stored = settings.admin_password || DEFAULT_ADMIN_PASSWORD;
    if (password === stored) {
      return okOrError_(true, null, {
        user: { username: ADMIN_USERNAME, role: 'admin', name: 'Administrator', employee_id: '' }
      });
    }
    return okOrError_(false, 'Invalid admin password');
  }
  if (password.length > PIN_MAX_LEN) return okOrError_(false, 'PIN must be at most ' + PIN_MAX_LEN + ' digits');
  var id = /^\d+$/.test(username) ? padEmp_(username) : username;
  var sheet = getOrCreateSheet_('Employees', SHEET_HEADERS.Employees);
  var data = readAllRows_(sheet);
  var headers = data.headers;
  var idxId   = headers.indexOf('Employee ID');
  var idxPin  = headers.indexOf('PIN');
  var idxRole = headers.indexOf('Role');
  var idxName = headers.indexOf('Full Name');
  var idxStatus = headers.indexOf('Status');
  for (var i = 0; i < data.rows.length; i++) {
    var row = data.rows[i];
    if (cellText_(row[idxId]) !== id) continue;
    var status = cellText_(row[idxStatus]) || 'Active';
    if (status.toLowerCase() === 'resigned') return okOrError_(false, 'Employee is inactive');
    var pin = cellText_(row[idxPin]);
    if (!pin) return okOrError_(false, 'PIN not set yet. Contact admin to set your 6-digit PIN.');
    if (pin !== password) return okOrError_(false, 'Invalid employee PIN');
    return okOrError_(true, null, {
      user: {
        username: id,
        role: cellText_(row[idxRole]) || 'user',
        name: cellText_(row[idxName]) || id,
        employee_id: id
      }
    });
  }
  return okOrError_(false, 'Employee not found');
}

function setEmployeePin_(empId, pin) {
  empId = padEmp_(empId);
  pin = String(pin || '').trim();
  if (!/^\d{4,6}$/.test(pin)) return okOrError_(false, 'PIN must be 4-6 digits');
  return withLock_(15000, function () {
    var sheet = getOrCreateSheet_('Employees', SHEET_HEADERS.Employees);
    var dataRows = sheet.getDataRange().getValues();
    var headers = dataRows[0];
    var idxId = headers.indexOf('Employee ID');
    var idxPin = headers.indexOf('PIN');
    for (var i = 1; i < dataRows.length; i++) {
      if (cellText_(dataRows[i][idxId]) === empId) {
        sheet.getRange(i + 1, idxPin + 1).setValue(pin);
        sheet.getRange(i + 1, headers.indexOf('Updated At') + 1).setValue(nowText_());
        return okOrError_(true, 'PIN updated', { employee_id: empId });
      }
    }
    return okOrError_(false, 'Employee not found');
  });
}

function changeAdminPassword_(newPassword) {
  if (!newPassword) return okOrError_(false, 'Password is required');
  return setSetting_({ key: 'admin_password', value: String(newPassword) });
}

function readSettings_() {
  var sheet = getOrCreateSheet_('Settings', ['Key','Value','Updated At']);
  var data = readAllRows_(sheet);
  var obj = {};
  data.rows.forEach(function (r) {
    if (cellText_(r[0]) === 'admin_password') {
      obj.admin_password = cellText_(r[1]);
    } else {
      obj[cellText_(r[0])] = cellText_(r[1]);
    }
  });
  return obj;
}

function setSetting_(payload) {
  return withLock_(15000, function () {
    var sheet = getOrCreateSheet_('Settings', ['Key','Value','Updated At']);
    var dataRows = sheet.getDataRange().getValues();
    var key = String(payload.key || '');
    var value = payload.value === undefined ? '' : String(payload.value);
    for (var i = 1; i < dataRows.length; i++) {
      if (cellText_(dataRows[i][0]) === key) {
        sheet.getRange(i + 1, 1, 1, 3).setValues([[key, value, nowText_()]]);
        return okOrError_(true, null, { key: key, value: value });
      }
    }
    sheet.appendRow([key, value, nowText_()]);
    return okOrError_(true, null, { key: key, value: value });
  });
}

// ===== 30_Master.gs =====
// ===== Products + Customers + Locations =====
function listProducts_(p) {
  var sheet = getOrCreateSheet_('Products', SHEET_HEADERS.Products);
  var data = readAllRows_(sheet);
  var items = rowsToObjects_(data.headers, data.rows);
  var q = String((p && p.q) || '').trim();
  var fuzzy = p && (String(p.fuzzy) === '1' || String(p.fuzzy) === 'true');
  if (q) {
    if (fuzzy) {
      items = items.map(function (it) {
        var score = Math.max(
          fuzzyScore_(q, it['Part No'] || ''),
          fuzzyScore_(q, it['SAP No'] || ''),
          fuzzyScore_(q, it['Part Name'] || ''),
          fuzzyScore_(q, it.KEY || '')
        );
        return { score: score, item: it };
      })
      .filter(function (r) { return r.score > 0; })
      .sort(function (a, b) { return b.score - a.score; })
      .map(function (r) { return r.item; });
    } else {
      var lq = q.toLowerCase();
      items = items.filter(function (it) {
        return ['Part No','SAP No','Part Name','Custumer','KEY'].some(function (k) {
          return String(it[k] || '').toLowerCase().indexOf(lq) >= 0;
        });
      });
    }
  }
  var customer = p && p.customer ? String(p.customer) : '';
  if (customer) items = items.filter(function (it) { return it.Custumer === customer; });
  var limit = parseInt(p && p.limit ? p.limit : 0, 10);
  if (limit > 0) items = items.slice(0, limit);
  return okOrError_(true, null, { items: items, total: items.length });
}

function listCustomers_(p) {
  var sheet = getOrCreateSheet_('Customers', SHEET_HEADERS.Customers);
  var data = readAllRows_(sheet);
  var items = rowsToObjects_(data.headers, data.rows);
  var q = p && p.q ? String(p.q).toLowerCase() : '';
  if (q) items = items.filter(function (it) { return String(it.Name || '').toLowerCase().indexOf(q) >= 0; });
  items.sort(function (a, b) { return String(a.Name).localeCompare(String(b.Name)); });
  return okOrError_(true, null, { items: items, total: items.length });
}

function ensureCustomer_(name, actor) {
  if (!name) return okOrError_(false, 'Customer name is required');
  return withLock_(10000, function () {
    var sheet = getOrCreateSheet_('Customers', SHEET_HEADERS.Customers);
    var dataRows = sheet.getDataRange().getValues();
    var headers = dataRows[0];
    var idx = headers.indexOf('Name');
    for (var i = 1; i < dataRows.length; i++) {
      if (cellText_(dataRows[i][idx]).toLowerCase() === String(name).toLowerCase()) {
        return okOrError_(true, null, { name: name, existed: true });
      }
    }
    sheet.appendRow([name, /BOI/i.test(name) ? 'BOI' : 'Standard', '', nowText_()]);
    return okOrError_(true, null, { name: name, existed: false, created: true });
  });
}

function listLocations_(p) {
  var sheet = getOrCreateSheet_('LOCATION_ID', SHEET_HEADERS.LOCATION_ID);
  var data = readAllRows_(sheet);
  var items = rowsToObjects_(data.headers, data.rows);
  var q = p && p.q ? String(p.q).toLowerCase() : '';
  if (q) items = items.filter(function (it) {
    return String(it.LOCATION_ID || '').toLowerCase().indexOf(q) >= 0 ||
           String(it.LOCATION_NAME || '').toLowerCase().indexOf(q) >= 0;
  });
  return okOrError_(true, null, { items: items, total: items.length });
}

function upsertLocation_(payload) {
  return withLock_(10000, function () {
    var sheet = getOrCreateSheet_('LOCATION_ID', SHEET_HEADERS.LOCATION_ID);
    var row = payload.location || {};
    var id = String(row.LOCATION_ID || '').trim();
    var name = String(row.LOCATION_NAME || '').trim();
    if (!id) return okOrError_(false, 'LOCATION_ID is required');
    var dataRows = sheet.getDataRange().getValues();
    for (var i = 1; i < dataRows.length; i++) {
      if (cellText_(dataRows[i][0]) === id) {
        sheet.getRange(i + 1, 1, 1, 2).setValues([[id, name]]);
        return okOrError_(true, null, { action: 'updated' });
      }
    }
    sheet.appendRow([id, name]);
    return okOrError_(true, null, { action: 'created' });
  });
}

function upsertProduct_(payload) {
  return withLock_(20000, function () {
    var item = payload.item || {};
    var customer = String(item.Custumer || '').trim();
    var partNo = String(item['Part No'] || '').trim();
    if (!customer || !partNo) return okOrError_(false, 'Custumer and Part No are required');
    var sheet = getOrCreateSheet_('Products', SHEET_HEADERS.Products);
    ensureHeaders_(sheet, SHEET_HEADERS.Products);
    var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    var dataRows = sheet.getDataRange().getValues();
    var key = customer + '-' + partNo;
    var idxKey = headers.indexOf('KEY');
    var rowIndex = -1;
    for (var i = 1; i < dataRows.length; i++) {
      if (cellText_(dataRows[i][idxKey]) === key) { rowIndex = i + 1; break; }
    }
    var row = headers.map(function (h) {
      if (h === 'KEY') return key;
      if (h === 'Updated At') return nowText_();
      if (['Old Stock','IN','OUT','UP_DATE','Balance','Full Box'].indexOf(h) >= 0) return intVal_(item[h]);
      return item[h] !== undefined ? String(item[h]) : '';
    });
    if (rowIndex > 0) {
      sheet.getRange(rowIndex, 1, 1, headers.length).setValues([row]);
      return okOrError_(true, null, { action: 'updated', key: key });
    }
    sheet.appendRow(row);
    return okOrError_(true, null, { action: 'created', key: key });
  });
}

function findProductByPartNo_(partNo) {
  var sheet = getOrCreateSheet_('Products', SHEET_HEADERS.Products);
  var data = readAllRows_(sheet);
  var idxKey = data.headers.indexOf('KEY');
  var idxPart = data.headers.indexOf('Part No');
  var idxSAP = data.headers.indexOf('SAP No');
  for (var i = 0; i < data.rows.length; i++) {
    var k = cellText_(data.rows[i][idxKey]);
    if (k === partNo || cellText_(data.rows[i][idxPart]) === partNo || cellText_(data.rows[i][idxSAP]) === partNo) {
      return rowsToObjects_(data.headers, [data.rows[i]])[0];
    }
  }
  return null;
}

function updateProductStock_(customer, partNo, inQty, outQty, upDate) {
  return withLock_(15000, function () {
    var sheet = getOrCreateSheet_('Products', SHEET_HEADERS.Products);
    var dataRows = sheet.getDataRange().getValues();
    var headers = dataRows[0];
    var idxKey = headers.indexOf('KEY');
    var idxOld = headers.indexOf('Old Stock');
    var idxIn = headers.indexOf('IN');
    var idxOut = headers.indexOf('OUT');
    var idxUp = headers.indexOf('UP_DATE');
    var idxBal = headers.indexOf('Balance');
    var key = customer + '-' + partNo;
    for (var i = 1; i < dataRows.length; i++) {
      if (cellText_(dataRows[i][idxKey]) === key) {
        var newIn = intVal_(dataRows[i][idxIn]) + (inQty || 0);
        var newOut = intVal_(dataRows[i][idxOut]) + (outQty || 0);
        var newUp = intVal_(dataRows[i][idxUp]) + (upDate || 0);
        var oldStock = intVal_(dataRows[i][idxOld]);
        var balance = oldStock + newIn - newOut + newUp;
        sheet.getRange(i + 1, idxIn + 1).setValue(newIn);
        sheet.getRange(i + 1, idxOut + 1).setValue(newOut);
        sheet.getRange(i + 1, idxUp + 1).setValue(newUp);
        sheet.getRange(i + 1, idxBal + 1).setValue(balance);
        sheet.getRange(i + 1, headers.indexOf('Updated At') + 1).setValue(nowText_());
        return balance;
      }
    }
    return null;
  });
}

// ===== 40_Transactions.gs =====
// ===== Transactions (per-month IN/OUT sheets) + BOI FIFO + edit_logs snapshot =====
function getTxSheet_(kind, monthKey) {
  monthKey = monthKey || businessMonthFromDate_(new Date());
  var prefix = kind === 'IN' ? TX_IN_PREFIX : TX_OUT_PREFIX;
  var name = prefix + monthKey;
  var headers = kind === 'IN' ? TX_HEADERS.TX_IN : TX_HEADERS.TX_OUT;
  var sheet = getOrCreateSheet_(name, headers);
  ensureHeaders_(sheet, headers);
  return { name: name, sheet: sheet, month: monthKey };
}

function listTransactions_(p) {
  var kind = String(p.kind || 'IN').toUpperCase();
  if (kind !== 'IN' && kind !== 'OUT') kind = 'IN';
  var month = String(p.month || businessMonthFromDate_(new Date()));
  var ms = getTxSheet_(kind, month);
  var data = readAllRows_(ms.sheet);
  var items = rowsToObjects_(data.headers, data.rows);
  var filter = p && p.filter ? p.filter : null;
  if (filter && typeof filter === 'object') {
    Object.keys(filter).forEach(function (k) {
      var v = String(filter[k] || '').toLowerCase();
      if (!v) return;
      items = items.filter(function (r) { return String(r[k] || '').toLowerCase().indexOf(v) >= 0; });
    });
  }
  var limit = parseInt(p && p.limit ? p.limit : 0, 10);
  if (limit > 0) items = items.slice(0, limit);
  return okOrError_(true, null, { kind: kind, month: month, items: items, total: items.length });
}

function addTransaction_(payload) {
  return addTransactionsCore_([payload.transaction || {}], payload.actor || '');
}

function bulkTransactions_(payload) {
  var items = payload.transactions || [];
  if (!items.length) return okOrError_(false, 'No transactions');
  return addTransactionsCore_(items, payload.actor || '');
}

function addTransactionsCore_(items, actor) {
  return withLock_(30000, function () {
    var createdIds = [];
    var customerNew = [];
    items.forEach(function (item) {
      var customer = String(item.Custumer || item.customer || '').trim();
      var partNo = String(item['Part_No'] || item['Part No'] || '').trim();
      if (!customer || !partNo) throw new Error('Custumer and Part No are required');
      if (!customerNew.some(function (c) { return c.toLowerCase() === customer.toLowerCase(); })) {
        var r = ensureCustomer_(customer, actor);
        if (r && r.created) customerNew.push(customer);
      }
      var kind = String(item.kind || 'IN').toUpperCase();
      if (kind !== 'IN' && kind !== 'OUT') kind = 'IN';
      var dayTime = item.Day_Time || nowText_();
      var monthKey = businessMonthFromDate_(dayTime);
      var ms = getTxSheet_(kind, monthKey);
      var headers = ms.sheet.getRange(1, 1, 1, ms.sheet.getLastColumn()).getValues()[0];
      var txId = 'TX-' + monthKey.replace('-', '') + '-' + genId_().slice(0, 8);
      var labelKey = String(item.LABAL_KEY || '').trim();
      if (!labelKey) labelKey = genId_('LBL-');

      // BOI label key handling
      if (customer.toUpperCase() === BOI_CUSTOMER && kind === 'IN') {
        // ensure unique label key
        var dataRowsCheck = ms.sheet.getDataRange().getValues();
        var hdrCheck = dataRowsCheck[0];
        var idxLabCheck = hdrCheck.indexOf('LABAL_KEY');
        var exists = dataRowsCheck.some(function (r, i) {
          return i > 0 && cellText_(r[idxLabCheck]) === labelKey;
        });
        if (exists) throw new Error('LABAL_KEY must be unique for BOI: ' + labelKey);
      }
      if (customer.toUpperCase() === BOI_CUSTOMER && kind === 'OUT' && labelKey) {
        // ensure label key exists in TX_IN_YYYY-MM of same month and not already OUT
        var inMs = getTxSheet_('IN', monthKey);
        var inData = readAllRows_(inMs.sheet);
        var idxLabIn = inData.headers.indexOf('LABAL_KEY');
        var foundLabel = false;
        for (var ii = 0; ii < inData.rows.length; ii++) {
          if (cellText_(inData.rows[ii][idxLabIn]) === labelKey) { foundLabel = true; break; }
        }
        if (!foundLabel) throw new Error('LABAL_KEY not found in IN: ' + labelKey);
        // ensure not already used in OUT
        var outData = readAllRows_(ms.sheet);
        var idxLabOut = outData.headers.indexOf('LABAL_KEY');
        var used = outData.rows.some(function (r) { return cellText_(r[idxLabOut]) === labelKey; });
        if (used) throw new Error('LABAL_KEY already scanned out: ' + labelKey);
      }

      var row = headers.map(function (h) {
        if (h === 'TX_ID') return txId;
        if (h === 'Created At' || h === 'Updated At') return nowText_();
        if (h === 'Day_Time') return dayTime;
        if (h === 'Qty' || h === 'Qty_Box') return intVal_(item[h] || item[h === 'Qty' ? 'Qty' : 'Qty_Box']);
        if (h === 'By') return actor || item.By || '';
        if (h === 'LABAL_KEY') return labelKey;
        if (h === 'Part_No') return partNo;
        if (h === 'Part No') return partNo;
        if (h === 'Custumer' || h === 'Customer') return customer;
        if (h === 'Type_IN' && kind === 'IN') return String(item.Type_IN || item.type || '');
        if (h === 'Type_OUT' && kind === 'OUT') return String(item.Type_OUT || item.type || '');
        return item[h] !== undefined ? String(item[h]) : '';
      });
      ms.sheet.appendRow(row);
      createdIds.push({ id: txId, kind: kind, month: monthKey, label: labelKey });
    });

    // update Products stock summary
    items.forEach(function (item) {
      var customer = String(item.Custumer || item.customer || '').trim();
      var partNo = String(item['Part_No'] || item['Part No'] || '').trim();
      var kind = String(item.kind || 'IN').toUpperCase();
      var qty = intVal_(item.Qty);
      updateProductStock_(customer, partNo, kind === 'IN' ? qty : 0, kind === 'OUT' ? qty : 0, 0);
    });

    return okOrError_(true, null, { ids: createdIds });
  });
}

function updateTransaction_(payload) {
  return withLock_(20000, function () {
    var kind = String(payload.kind || 'IN').toUpperCase();
    var month = String(payload.month || businessMonthFromDate_(new Date()));
    var ms = getTxSheet_(kind, month);
    var dataRows = ms.sheet.getDataRange().getValues();
    var headers = dataRows[0];
    var idxId = headers.indexOf('TX_ID');
    var txId = String(payload.tx_id || '');
    for (var i = 1; i < dataRows.length; i++) {
      if (cellText_(dataRows[i][idxId]) === txId) {
        // snapshot to edit_logs
        snapshotEditLog_(kind, headers, dataRows[i], payload.actor || 'system');
        var update = payload.update || {};
        Object.keys(update).forEach(function (k) {
          var idx = headers.indexOf(k);
          if (idx >= 0) {
            var val = update[k];
            if (k === 'Qty' || k === 'Qty_Box') val = intVal_(val);
            ms.sheet.getRange(i + 1, idx + 1).setValue(val);
          }
        });
        ms.sheet.getRange(i + 1, headers.indexOf('Updated At') + 1).setValue(nowText_());
        return okOrError_(true, null, { updated: txId });
      }
    }
    return okOrError_(false, 'Transaction not found');
  });
}

function deleteTransaction_(payload) {
  return withLock_(20000, function () {
    var kind = String(payload.kind || 'IN').toUpperCase();
    var month = String(payload.month || businessMonthFromDate_(new Date()));
    var ms = getTxSheet_(kind, month);
    var dataRows = ms.sheet.getDataRange().getValues();
    var headers = dataRows[0];
    var idxId = headers.indexOf('TX_ID');
    var txId = String(payload.tx_id || '');
    for (var i = 1; i < dataRows.length; i++) {
      if (cellText_(dataRows[i][idxId]) === txId) {
        ms.sheet.deleteRow(i + 1);
        return okOrError_(true, null, { deleted: txId });
      }
    }
    return okOrError_(false, 'Transaction not found');
  });
}

function snapshotEditLog_(kind, headers, row, actor) {
  try {
    var sheet = getOrCreateSheet_('edit_logs', SHEET_HEADERS.edit_logs);
    var snapshot = SHEET_HEADERS.edit_logs.map(function (h) {
      if (h === 'Key_ID') return genId_('LOG-');
      if (h === 'Type_EDIT') return kind;
      if (h === 'Day_Time_Edit') return nowText_();
      if (h === 'Edit_By') return actor;
      var idx = headers.indexOf(h);
      return idx >= 0 ? cellText_(row[idx]) : '';
    });
    sheet.appendRow(snapshot);
  } catch (e) {
    // never block main operation
  }
}

function listOpenLabelsForBOI_(p) {
  var month = String(p.month || businessMonthFromDate_(new Date()));
  var inMs = getTxSheet_('IN', month);
  var outMs = getTxSheet_('OUT', month);
  var inData = readAllRows_(inMs.sheet);
  var outData = readAllRows_(outMs.sheet);
  var hdrIn = inData.headers;
  var hdrOut = outData.headers;
  var idxLabIn = hdrIn.indexOf('LABAL_KEY');
  var idxCustIn = hdrIn.indexOf('Custumer');
  var idxPartIn = hdrIn.indexOf('Part_No');
  var idxQtyIn = hdrIn.indexOf('Qty');
  var idxLabOut = hdrOut.indexOf('LABAL_KEY');
  var usedOut = {};
  outData.rows.forEach(function (r) {
    var lab = cellText_(r[idxLabOut]);
    if (lab) usedOut[lab] = true;
  });
  var open = [];
  inData.rows.forEach(function (r) {
    var lab = cellText_(r[idxLabIn]);
    if (!lab) return;
    var cust = cellText_(r[idxCustIn]);
    if (cust.toUpperCase() !== BOI_CUSTOMER) return;
    if (usedOut[lab]) return;
    open.push({
      LABAL_KEY: lab,
      Custumer: cust,
      Part_No: cellText_(r[idxPartIn]),
      Qty: cellText_(r[idxQtyIn])
    });
  });
  return okOrError_(true, null, { items: open, total: open.length, month: month });
}

// ===== 50_Employees.gs =====
// ===== Employees + Work_schedule (with shift overlap guard) =====
function listEmployees_(p) {
  var sheet = getOrCreateSheet_('Employees', SHEET_HEADERS.Employees);
  var data = readAllRows_(sheet);
  var items = rowsToObjects_(data.headers, data.rows).map(function (e) {
    if (e.PIN) e.PIN = e.PIN ? '******' : '';
    return e;
  });
  return okOrError_(true, null, { items: items, total: items.length });
}

function upsertEmployee_(payload) {
  return withLock_(20000, function () {
    var emp = payload.employee || {};
    var id = padEmp_(emp['Employee ID']);
    if (!id || id === '00000000') return okOrError_(false, 'Employee ID is required');
    var sheet = getOrCreateSheet_('Employees', SHEET_HEADERS.Employees);
    ensureHeaders_(sheet, SHEET_HEADERS.Employees);
    var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    var dataRows = sheet.getDataRange().getValues();
    var idxId = headers.indexOf('Employee ID');
    var idxPin = headers.indexOf('PIN');
    var idxCreatedAt = headers.indexOf('Created At');
    var rowIndex = -1;
    for (var i = 1; i < dataRows.length; i++) {
      if (cellText_(dataRows[i][idxId]) === id) { rowIndex = i + 1; break; }
    }
    var row = headers.map(function (h) {
      if (h === 'Employee ID') return id;
      if (h === 'Created At') return rowIndex > 0 ? dataRows[rowIndex - 1][idxCreatedAt] : nowText_();
      if (h === 'Updated At') return nowText_();
      if (h === 'PIN') {
        if (emp.PIN !== undefined && emp.PIN !== '' && emp.PIN !== '******') return String(emp.PIN);
        return rowIndex > 0 ? dataRows[rowIndex - 1][idxPin] : '';
      }
      return emp[h] !== undefined ? String(emp[h]) : '';
    });
    if (rowIndex > 0) {
      sheet.getRange(rowIndex, 1, 1, headers.length).setValues([row]);
      return okOrError_(true, null, { action: 'updated', employee_id: id });
    }
    sheet.appendRow(row);
    return okOrError_(true, null, { action: 'created', employee_id: id });
  });
}

function timeToMinutes_(s) {
  if (!s) return null;
  var m = String(s).match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

function shiftsOverlap_(aStart, aEnd, bStart, bEnd) {
  // ranges may wrap midnight (e.g. 20:30 -> 08:30 next day)
  function expand(start, end) {
    if (end <= start) end += 24 * 60;
    return [start, end];
  }
  var A = expand(aStart, aEnd);
  var B = expand(bStart, bEnd);
  return A[0] < B[1] && B[0] < A[1];
}

function upsertWorkSchedule_(payload) {
  return withLock_(15000, function () {
    var sched = payload.schedule || {};
    var shiftWork = String(sched.Shift_work || '').trim();
    var shiftDay = String(sched['Shift_DAY&Nigth'] || sched['Shift_DAY_Nigth'] || '').trim();
    var start = timeToMinutes_(sched.start);
    var end = timeToMinutes_(sched.end);
    if (!shiftWork || !shiftDay) return okOrError_(false, 'Shift_work and Shift_DAY&Nigth are required');
    if (start === null || end === null) return okOrError_(false, 'start and end must be HH:mm');

    var sheet = getOrCreateSheet_('Work_schedule', SHEET_HEADERS.Work_schedule);
    var dataRows = sheet.getDataRange().getValues();
    var headers = dataRows[0];
    var idxSW = headers.indexOf('Shift_work');
    var idxSD = headers.indexOf('Shift_DAY&Nigth');
    var idxStart = headers.indexOf('start');
    var idxEnd = headers.indexOf('end');
    var idxKey = headers.indexOf('Key_ID');

    // Shift_D ลงทับ DAY ได้ ดังนั้น guard ใช้เฉพาะกรณีที่ไม่ใช่ Shift_D
    if (shiftWork.toUpperCase() !== 'SHIFT_D') {
      for (var i = 1; i < dataRows.length; i++) {
        var row = dataRows[i];
        var existingSW = cellText_(row[idxSW]);
        var existingSD = cellText_(row[idxSD]);
        if (shiftWork === existingSW || shiftDay === existingSD) {
          var eStart = timeToMinutes_(cellText_(row[idxStart]));
          var eEnd = timeToMinutes_(cellText_(row[idxEnd]));
          if (eStart !== null && eEnd !== null && shiftsOverlap_(start, end, eStart, eEnd)) {
            return okOrError_(false, 'Schedule overlaps with ' + existingSW + '/' + existingSD + ' (' + row[idxStart] + '-' + row[idxEnd] + ')');
          }
        }
      }
    }

    var newRow = [
      sched.Key_ID || genId_('SCH-'),
      shiftWork,
      shiftDay,
      sched.start,
      sched.end,
      sched.approve_By || payload.actor || '',
      nowText_()
    ];
    sheet.appendRow(newRow);
    return okOrError_(true, null, { key_id: newRow[0] });
  });
}

function listWorkSchedule_() {
  var sheet = getOrCreateSheet_('Work_schedule', SHEET_HEADERS.Work_schedule);
  var data = readAllRows_(sheet);
  return okOrError_(true, null, { items: rowsToObjects_(data.headers, data.rows) });
}

// ===== 60_Discrepancy.gs =====
// ===== Discrepancy / Stock Requests + Location + Monthly close + Audit =====
function listDiscrepancy_(p) {
  var sheet = getOrCreateSheet_('discrepancy_requests', SHEET_HEADERS.discrepancy_requests);
  var data = readAllRows_(sheet);
  var items = rowsToObjects_(data.headers, data.rows);
  if (p && p.status) items = items.filter(function (r) { return String(r.Status || '').toLowerCase() === String(p.status).toLowerCase(); });
  return okOrError_(true, null, { items: items, total: items.length });
}

function addDiscrepancy_(payload) {
  return withLock_(20000, function () {
    var req = payload.request || {};
    var partNo = String(req.Part_No || '').trim();
    var qty = intVal_(req.Qty);
    var actor = payload.actor || '';
    if (!partNo) return okOrError_(false, 'Part_No is required');
    // Lookup product to compute stock_Qty and DIF
    var product = findProductByPartNo_(partNo);
    var stockQty = product ? intVal_(product.Balance) : 0;
    var dif = qty - stockQty;
    var sheet = getOrCreateSheet_('discrepancy_requests', SHEET_HEADERS.discrepancy_requests);
    var id = genId_('DIS-');
    var row = [
      id,
      partNo,
      qty,
      stockQty,
      dif,
      actor || req.by || '',
      nowText_(),
      '',
      '',
      'pending'
    ];
    sheet.appendRow(row);
    return okOrError_(true, null, { id: id, stock_qty: stockQty, dif: dif });
  });
}

function approveDiscrepancy_(payload) {
  return withLock_(20000, function () {
    var id = String(payload.id || '');
    var actor = payload.actor || '';
    var sheet = getOrCreateSheet_('discrepancy_requests', SHEET_HEADERS.discrepancy_requests);
    var dataRows = sheet.getDataRange().getValues();
    var headers = dataRows[0];
    var idxId = headers.indexOf('KEY_ID');
    var idxStatus = headers.indexOf('Status');
    var idxApproveBy = headers.indexOf('approve_By');
    var idxApproveAt = headers.indexOf('approve_day_time');
    var idxPart = headers.indexOf('Part_No');
    var idxDif = headers.indexOf('DIF');
    for (var i = 1; i < dataRows.length; i++) {
      if (cellText_(dataRows[i][idxId]) === id) {
        var partNo = cellText_(dataRows[i][idxPart]);
        var dif = intVal_(dataRows[i][idxDif]);
        // update product UP_DATE
        var product = findProductByPartNo_(partNo);
        if (product) {
          var cust = product.Custumer;
          updateProductStock_(cust, partNo, 0, 0, dif);
        }
        sheet.getRange(i + 1, idxApproveBy + 1).setValue(actor);
        sheet.getRange(i + 1, idxApproveAt + 1).setValue(nowText_());
        sheet.getRange(i + 1, idxStatus + 1).setValue('approved');
        return okOrError_(true, null, { id: id, applied_dif: dif });
      }
    }
    return okOrError_(false, 'Discrepancy not found');
  });
}

function listLocation_(p) {
  var sheet = getOrCreateSheet_('Location', SHEET_HEADERS.Location);
  var data = readAllRows_(sheet);
  var items = rowsToObjects_(data.headers, data.rows);
  if (p && p.customer) items = items.filter(function (it) { return it.Custumer === p.customer; });
  if (p && p.q) {
    var q = String(p.q).toLowerCase();
    items = items.filter(function (it) {
      return ['Custumer','Part No','location'].some(function (k) { return String(it[k] || '').toLowerCase().indexOf(q) >= 0; });
    });
  }
  return okOrError_(true, null, { items: items, total: items.length });
}

function upsertLocationRow_(payload) {
  return withLock_(15000, function () {
    var item = payload.item || {};
    var customer = String(item.Custumer || '').trim();
    var partNo = String(item['Part No'] || '').trim();
    if (!customer || !partNo) return okOrError_(false, 'Custumer and Part No are required');
    var sheet = getOrCreateSheet_('Location', SHEET_HEADERS.Location);
    var dataRows = sheet.getDataRange().getValues();
    var headers = dataRows[0];
    var idxKey = headers.indexOf('KEY');
    var key = customer + '-' + partNo;
    var idxCust = headers.indexOf('Custumer');
    var rowIndex = -1;
    for (var i = 1; i < dataRows.length; i++) {
      if (cellText_(dataRows[i][idxKey]) === key) { rowIndex = i + 1; break; }
    }
    var row = headers.map(function (h) {
      if (h === 'KEY') return key;
      if (h === 'Custumer') return customer;
      if (h === 'Part No') return partNo;
      if (h === 'IN' || h === 'Out' || h === 'Balance') return intVal_(item[h]);
      if (h === 'Updated At') return nowText_();
      return item[h] !== undefined ? String(item[h]) : '';
    });
    if (rowIndex > 0) {
      sheet.getRange(rowIndex, 1, 1, headers.length).setValues([row]);
      return okOrError_(true, null, { action: 'updated', key: key });
    }
    sheet.appendRow(row);
    return okOrError_(true, null, { action: 'created', key: key });
  });
}

function listMonths_(p) {
  var ss = getSpreadsheet_();
  var names = ss.getSheets().map(function (s) { return s.getName(); });
  var inMonths = names.filter(function (n) { return n.indexOf(TX_IN_PREFIX) === 0; }).map(function (n) { return n.replace(TX_IN_PREFIX, ''); });
  var outMonths = names.filter(function (n) { return n.indexOf(TX_OUT_PREFIX) === 0; }).map(function (n) { return n.replace(TX_OUT_PREFIX, ''); });
  return okOrError_(true, null, { in_months: inMonths, out_months: outMonths });
}

function monthlyClose_(payload) {
  return withLock_(60000, function () {
    var month = String(payload.month || businessMonthFromDate_(new Date()));
    var inMs = getTxSheet_('IN', month);
    var outMs = getTxSheet_('OUT', month);
    var inData = readAllRows_(inMs.sheet);
    var outData = readAllRows_(outMs.sheet);
    var productSheet = getOrCreateSheet_('Products', SHEET_HEADERS.Products);
    var productData = readAllRows_(productSheet);
    var prodHdr = productData.headers;
    var idxKey = prodHdr.indexOf('KEY');
    var idxOld = prodHdr.indexOf('Old Stock');
    var idxBalance = prodHdr.indexOf('Balance');
    var updated = 0;
    productData.rows.forEach(function (row, i) {
      var key = cellText_(row[idxKey]);
      if (!key) return;
      var balance = intVal_(row[idxBalance]);
      productSheet.getRange(i + 2, idxOld + 1).setValue(balance);
      productSheet.getRange(i + 2, prodHdr.indexOf('Updated At') + 1).setValue(nowText_());
      updated++;
    });
    return okOrError_(true, null, { month: month, updated: updated });
  });
}

function ping_() {
  return okOrError_(true, null, {
    action: 'ping',
    version: APP_VERSION,
    sheets: getSpreadsheet_().getSheets().map(function (s) { return s.getName(); }),
    business_month: businessMonthFromDate_(new Date())
  });
}

// ===== 90_Handlers.gs =====
// ===== HTTP Handlers =====
function doGet(e) {
  try {
    var p = e && e.parameter ? e.parameter : {};
    if (!checkToken_(p.token)) return json_({ ok: false, message: 'Invalid token' });
    var action = String(p.action || 'ping');
    var data = handleGet_(action, p);
    return json_(data);
  } catch (err) {
    return json_({ ok: false, message: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var payload = JSON.parse(raw);
    if (!checkToken_(payload.token)) return json_({ ok: false, message: 'Invalid token' });
    var action = String(payload.action || '');
    var data = handlePost_(action, payload);
    return json_(data);
  } catch (err) {
    return json_({ ok: false, message: String(err && err.message ? err.message : err) });
  }
}

function handleGet_(action, p) {
  switch (action) {
    case 'ping':                    return ping_();
    case 'meta':                    return okOrError_(true, null, { sheets: SHEET_HEADERS, tx_headers: TX_HEADERS, version: APP_VERSION });
    case 'login':                   return login_(p.username, p.password);
    case 'list_products':           return listProducts_(p);
    case 'list_customers':          return listCustomers_(p);
    case 'list_locations':          return listLocations_(p);
    case 'list_location':           return listLocation_(p);
    case 'list_employees':          return listEmployees_(p);
    case 'list_transactions':       return listTransactions_(p);
    case 'list_discrepancy':        return listDiscrepancy_(p);
    case 'list_work_schedule':      return listWorkSchedule_();
    case 'list_open_labels_boi':    return listOpenLabelsForBOI_(p);
    case 'list_months':             return listMonths_();
    case 'get_settings':            return okOrError_(true, null, { settings: readSettings_() });
    default: return okOrError_(false, 'Unknown GET action: ' + action);
  }
}

function handlePost_(action, payload) {
  switch (action) {
    case 'login':                   return login_(payload.username, payload.password);
    case 'change_admin_password':   return changeAdminPassword_(payload.new_password);
    case 'set_employee_pin':        return setEmployeePin_(payload.employee_id, payload.pin);
    case 'ensure_customer':         return ensureCustomer_(payload.name, payload.actor);
    case 'upsert_product':          return upsertProduct_(payload);
    case 'upsert_location_id':      return upsertLocation_(payload);
    case 'upsert_location_row':     return upsertLocationRow_(payload);
    case 'upsert_employee':         return upsertEmployee_(payload);
    case 'upsert_work_schedule':    return upsertWorkSchedule_(payload);
    case 'add_transaction':         return addTransaction_(payload);
    case 'bulk_transactions':       return bulkTransactions_(payload);
    case 'update_transaction':      return updateTransaction_(payload);
    case 'delete_transaction':      return deleteTransaction_(payload);
    case 'add_discrepancy':         return addDiscrepancy_(payload);
    case 'approve_discrepancy':     return approveDiscrepancy_(payload);
    case 'monthly_close':           return monthlyClose_(payload);
    case 'set_setting':             return setSetting_(payload);
    default: return okOrError_(false, 'Unknown POST action: ' + action);
  }
}

