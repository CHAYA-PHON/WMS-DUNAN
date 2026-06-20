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
