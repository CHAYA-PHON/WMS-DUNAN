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
