// ===== Stock requests, chat, settings, import/export =====
function listStockRequests_(p) {
  var sheet = getOrCreateMasterSheet_('StockRequests');
  var data = readAllRows_(sheet);
  var items = rowsToObjects_(data.headers, data.rows);
  if (p && p.status) {
    items = items.filter(function (r) { return String(r.Status || '').toLowerCase() === String(p.status).toLowerCase(); });
  }
  return okOrError_(true, null, { items: items, total: items.length });
}

function addStockRequest_(payload) {
  return withLock_(20000, function () {
    var sheet = getOrCreateMasterSheet_('StockRequests');
    var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    var req = payload.request || {};
    var id = 'SR-' + genId_().slice(0, 10);
    var row = headers.map(function (h) {
      if (h === 'Request ID') return id;
      if (h === 'Created At') return nowText_();
      if (h === 'Status') return req.Status || 'pending';
      if (h === 'Created By') return payload.actor || '';
      if (h === 'Counted Qty' || h === 'Current Stock' || h === 'Adjustment') return intVal_(req[h]);
      return req[h] !== undefined ? String(req[h]) : '';
    });
    sheet.appendRow(row);
    return okOrError_(true, null, { id: id });
  });
}

function updateStockRequest_(payload) {
  return withLock_(20000, function () {
    var sheet = getOrCreateMasterSheet_('StockRequests');
    var dataRows = sheet.getDataRange().getValues();
    var headers = dataRows[0];
    var idxId = headers.indexOf('Request ID');
    var id = String(payload.id || '');
    for (var i = 1; i < dataRows.length; i++) {
      if (cellText_(dataRows[i][idxId]) === id) {
        var update = payload.update || {};
        Object.keys(update).forEach(function (k) {
          var idx = headers.indexOf(k);
          if (idx >= 0) sheet.getRange(i + 1, idx + 1).setValue(update[k]);
        });
        sheet.getRange(i + 1, headers.indexOf('Approved By') + 1).setValue(payload.actor || '');
        sheet.getRange(i + 1, headers.indexOf('Approved At') + 1).setValue(nowText_());
        return okOrError_(true, null, { id: id });
      }
    }
    return okOrError_(false, 'Stock request not found');
  });
}

function listChat_(p) {
  var sheet = getOrCreateMasterSheet_('Chat');
  var data = readAllRows_(sheet);
  var items = rowsToObjects_(data.headers, data.rows);
  var limit = parseInt(p && p.limit ? p.limit : 200, 10);
  items = items.slice(-1 * limit);
  return okOrError_(true, null, { items: items });
}

function addChat_(payload) {
  return withLock_(15000, function () {
    var sheet = getOrCreateMasterSheet_('Chat');
    var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    var msg = payload.message || {};
    var row = headers.map(function (h) {
      if (h === 'ID') return genId_();
      if (h === 'Created At') return nowText_();
      if (h === 'Author') return msg.Author || payload.actor || '';
      if (h === 'Role') return msg.Role || 'user';
      return msg[h] !== undefined ? String(msg[h]) : '';
    });
    sheet.appendRow(row);
    return okOrError_(true);
  });
}

function deleteChat_(payload) {
  return withLock_(15000, function () {
    var sheet = getOrCreateMasterSheet_('Chat');
    var dataRows = sheet.getDataRange().getValues();
    var headers = dataRows[0];
    var idxId = headers.indexOf('ID');
    var id = String(payload.id || '');
    for (var i = 1; i < dataRows.length; i++) {
      if (cellText_(dataRows[i][idxId]) === id) {
        sheet.deleteRow(i + 1);
        return okOrError_(true);
      }
    }
    return okOrError_(false, 'Message not found');
  });
}

function readSettings_() {
  var sheet = getOrCreateMasterSheet_('Settings');
  var data = readAllRows_(sheet);
  var obj = {};
  data.rows.forEach(function (r) {
    if (cellText_(r[0]) === 'admin_password') return;
    obj[cellText_(r[0])] = cellText_(r[1]);
  });
  var adminRow = data.rows.find(function (r) { return cellText_(r[0]) === 'admin_password'; });
  if (adminRow) obj.admin_password_set = 'true';
  return obj;
}

function setSetting_(payload) {
  return withLock_(15000, function () {
    var sheet = getOrCreateMasterSheet_('Settings');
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

function exportInventory_() {
  var ss = getSpreadsheet_();
  var out = { ok: true, version: APP_VERSION, generated_at: nowText_(), sheets: {} };
  ss.getSheets().forEach(function (sheet) {
    var data = readAllRows_(sheet);
    out.sheets[sheet.getName()] = {
      headers: data.headers,
      rows: data.rows.map(function (r) { return r.map(cellText_); })
    };
  });
  return out;
}

function syncInventory_(payload) {
  return withLock_(60000, function () {
    var sheets = payload.sheets || {};
    var updated = [];
    Object.keys(sheets).forEach(function (name) {
      var sheet = getSpreadsheet_().getSheetByName(name) || getSpreadsheet_().insertSheet(name);
      var def = sheets[name];
      var headers = def.headers || [];
      var rows = (def.rows || []).map(function (r) { return r.map(function (v) { return v === null || v === undefined ? '' : v; }); });
      sheet.clearContents();
      if (headers.length) {
        sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
        if (rows.length) sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
      } else if (rows.length) {
        sheet.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
      }
      updated.push(name);
    });
    return okOrError_(true, null, { updated: updated, count: updated.length });
  });
}

function importInventory_(payload) {
  return withLock_(60000, function () {
    if (payload.products && payload.products.length) writeImport_('Products', MASTER_SHEETS.Products, payload.products);
    if (payload.employees && payload.employees.length) writeImport_('Employees', MASTER_SHEETS.Employees, payload.employees);
    if (payload.users && payload.users.length) writeImport_('Users', MASTER_SHEETS.Users, payload.users);
    if (payload.options && payload.options.length) writeImport_('MasterOptions', MASTER_SHEETS.MasterOptions, payload.options);
    if (payload.stock_requests && payload.stock_requests.length) writeImport_('StockRequests', MASTER_SHEETS.StockRequests, payload.stock_requests);
    if (payload.settings && typeof payload.settings === 'object') {
      Object.keys(payload.settings).forEach(function (k) { setSetting_({ key: k, value: payload.settings[k] }); });
    }
    return okOrError_(true);
  });
}

function writeImport_(name, headers, rows) {
  var sheet = getOrCreateMasterSheet_(name);
  sheet.clearContents();
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  if (!rows.length) return;
  var data = rows.map(function (r) {
    return headers.map(function (h) {
      if (r[h] === undefined || r[h] === null) return '';
      return String(r[h]);
    });
  });
  sheet.getRange(2, 1, data.length, headers.length).setValues(data);
}

function writeAudit_(actor, role, action, detail) {
  try {
    var sheet = getOrCreateMasterSheet_('AuditLog');
    sheet.appendRow([nowText_(), actor || '', role || '', action || '', detail || '']);
  } catch (e) {
    // Audit log failures should never break business logic.
  }
}
