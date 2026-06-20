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
