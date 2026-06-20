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
