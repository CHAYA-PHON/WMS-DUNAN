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
