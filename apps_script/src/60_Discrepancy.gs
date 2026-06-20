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
