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
