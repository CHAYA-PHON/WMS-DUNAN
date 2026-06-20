/* ===== WMS DUNAN app ===== */
(function () {
  const CFG = window.WMS_CONFIG;
  const state = {
    user: null,
    isAdmin: false,
    products: [],
    customers: [],
    locations: [],
    months: { in: [], out: [] },
    openLabels: []
  };

  // ---- API ----
  async function call(action, params = {}, method = 'get') {
    const url = new URL(CFG.apiUrl);
    const payload = Object.assign({ token: CFG.token, action }, params);
    if (method === 'get') {
      Object.entries(payload).forEach(([k, v]) => {
        if (v !== '' && v !== null && v !== undefined) {
          if (typeof v === 'object') url.searchParams.set(k, JSON.stringify(v));
          else url.searchParams.set(k, String(v));
        }
      });
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), CFG.requestTimeoutMs);
      try {
        const res = await fetch(url.toString(), { method: 'GET', signal: ctrl.signal });
        return await res.json();
      } finally { clearTimeout(t); }
    }
    const res = await fetch(CFG.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    return await res.json();
  }

  function toast(msg, type = 'info') {
    const c = document.getElementById('toasts');
    const id = 't' + Date.now();
    const el = document.createElement('div');
    el.id = id;
    el.className = `toast align-items-center text-bg-${type} border-0 show`;
    el.innerHTML = `<div class="d-flex"><div class="toast-body">${msg}</div><button class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button></div>`;
    c.appendChild(el);
    setTimeout(() => el.remove(), 4000);
  }

  function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  }

  // ---- Login ----
  async function doLogin() {
    const u = document.getElementById('loginUser').value.trim();
    const p = document.getElementById('loginPass').value;
    if (!u || !p) return showLoginAlert('กรอกรหัสพนักงานและรหัสผ่าน');
    const r = await call('login', { username: u, password: p });
    if (!r.ok) return showLoginAlert(r.message || 'เข้าสู่ระบบไม่สำเร็จ');
    state.user = r.user;
    state.isAdmin = r.user.role === 'admin';
    sessionStorage.setItem('wms_user', JSON.stringify(r.user));
    enterApp();
  }

  function showLoginAlert(msg) {
    const a = document.getElementById('loginAlert');
    a.textContent = msg;
    a.classList.remove('d-none');
  }

  function logout() {
    sessionStorage.removeItem('wms_user');
    state.user = null;
    state.isAdmin = false;
    document.getElementById('appView').classList.add('d-none');
    document.getElementById('loginView').classList.remove('d-none');
    document.getElementById('btnLogout').classList.add('d-none');
  }

  function enterApp() {
    document.getElementById('loginView').classList.add('d-none');
    document.getElementById('appView').classList.remove('d-none');
    document.getElementById('btnLogout').classList.remove('d-none');
    document.querySelectorAll('.admin-only').forEach(el => el.style.display = state.isAdmin ? '' : 'none');
    refreshAll();
  }

  // ---- Dashboard ----
  async function loadDashboard() {
    const cards = document.getElementById('dashCards');
    const products = await call('list_products', { limit: 0 });
    const employees = await call('list_employees');
    const months = await call('list_months');
    state.products = products.items || [];
    state.customers = (await call('list_customers')).items || [];
    state.locations = (await call('list_locations')).items || [];
    state.months = months;

    const totalStock = state.products.reduce((s, p) => s + Number(p.Balance || 0), 0);
    const sheetMap = {};
    state.products.forEach(p => {
      const s = p.Custumer || 'Unknown';
      sheetMap[s] = (sheetMap[s] || 0) + Number(p.Balance || 0);
    });

    cards.innerHTML = `
      <div class="col-md-3"><div class="card text-bg-primary"><div class="card-body">
        <div class="small">สินค้า</div><div class="fs-3 fw-bold">${state.products.length}</div></div></div></div>
      <div class="col-md-3"><div class="card text-bg-success"><div class="card-body">
        <div class="small">พนักงาน</div><div class="fs-3 fw-bold">${(employees.items||[]).length}</div></div></div></div>
      <div class="col-md-3"><div class="card text-bg-warning"><div class="card-body">
        <div class="small">Stock รวม</div><div class="fs-3 fw-bold">${totalStock.toLocaleString()}</div></div></div></div>
      <div class="col-md-3"><div class="card text-bg-info"><div class="card-body">
        <div class="small">ลูกค้า</div><div class="fs-3 fw-bold">${state.customers.length}</div></div></div></div>`;

    const sumBody = document.querySelector('#tblSummary tbody');
    sumBody.innerHTML = Object.entries(sheetMap).map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td class="text-end">${state.products.filter(p => p.Custumer === k).length}</td><td class="text-end">${v.toLocaleString()}</td></tr>`).join('');
  }

  // ---- Customers / Locations / datalists ----
  function fillDatalists() {
    document.getElementById('dlCustomers').innerHTML = state.customers.map(c => `<option value="${escapeHtml(c.Name)}">`).join('');
    document.getElementById('dlProducts').innerHTML = state.products.map(p => `<option value="${escapeHtml(p['Part No'])}">${escapeHtml(p.Custumer)} - ${escapeHtml(p['Part Name']||'')}`).join('');
    document.getElementById('dlLocations').innerHTML = state.locations.map(l => `<option value="${escapeHtml(l.LOCATION_ID)}">${escapeHtml(l.LOCATION_NAME||'')}`).join('');
  }

  // ---- Transactions ----
  async function loadTransactions(kind) {
    const monthSel = document.getElementById(kind === 'IN' ? 'inMonth' : 'outMonth');
    const list = kind === 'IN' ? state.months.in_months : state.months.out_months;
    if (!monthSel.value && list && list.length) monthSel.value = list[list.length - 1];
    if (!list.includes(monthSel.value) && list.length) monthSel.innerHTML = list.map(m => `<option ${m===monthSel.value?'selected':''}>${m}</option>`).join('');
    const r = await call('list_transactions', { kind: kind, month: monthSel.value, limit: 200 });
    const tbl = document.getElementById(kind === 'IN' ? 'tblIn' : 'tblOut').querySelector('tbody');
    tbl.innerHTML = (r.items || []).map(t => `<tr>
      <td><code>${escapeHtml(t.TX_ID)}</code></td>
      <td>${escapeHtml(t.Day_Time)}</td>
      <td>${escapeHtml(kind==='IN'?t.Type_IN:t.Type_OUT)}</td>
      <td>${escapeHtml(t.Custumer)}</td>
      <td>${escapeHtml(t.Part_No)}</td>
      <td class="text-end">${escapeHtml(t.Qty)}</td>
      <td><code>${escapeHtml(t.LABAL_KEY||'')}</code></td>
      <td>${escapeHtml(t.Location)}</td>
      <td>${escapeHtml(t.By)}</td>
    </tr>`).join('');
  }

  async function loadOpenLabels(month) {
    const r = await call('list_open_labels_boi', { month });
    state.openLabels = r.items || [];
    const sel = document.getElementById('outLabelKey');
    sel.innerHTML = '<option value="">(ไม่ระบุ)</option>' + state.openLabels.map(l => `<option value="${escapeHtml(l.LABAL_KEY)}">${escapeHtml(l.LABAL_KEY)} • ${escapeHtml(l.Part_No)} • ${escapeHtml(l.Qty)}</option>`).join('');
  }

  async function submitTx(e, kind) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const obj = Object.fromEntries(fd.entries());
    if (obj.Day_Time) obj.Day_Time = obj.Day_Time.replace('T', ' ') + ':00';
    obj.kind = kind;
    const r = await call('add_transaction', { transaction: obj, actor: state.user.username });
    if (!r.ok) { toast(r.message || 'บันทึกไม่สำเร็จ', 'danger'); return; }
    toast('บันทึก ' + kind + ' สำเร็จ', 'success');
    e.target.reset();
    await refreshAll();
  }

  // ---- Products search ----
  async function searchProducts() {
    const q = document.getElementById('prodSearch').value.trim();
    const r = await call('list_products', { q, fuzzy: q ? '1' : '0', limit: 200 });
    const tbody = document.querySelector('#tblProducts tbody');
    tbody.innerHTML = (r.items || []).map(p => `<tr>
      <td><code>${escapeHtml(p.KEY)}</code></td>
      <td>${escapeHtml(p.Custumer)}</td>
      <td>${escapeHtml(p['BD/BZ/CP'])}</td>
      <td>${escapeHtml(p['SAP No'])}</td>
      <td>${escapeHtml(p['Part No'])}</td>
      <td>${escapeHtml(p['Part Name'])}</td>
      <td class="text-end">${escapeHtml(p['Old Stock'])}</td>
      <td class="text-end">${escapeHtml(p.IN)}</td>
      <td class="text-end">${escapeHtml(p.OUT)}</td>
      <td class="text-end">${escapeHtml(p.UP_DATE)}</td>
      <td class="text-end fw-bold">${escapeHtml(p.Balance)}</td>
    </tr>`).join('');
  }

  // ---- Employees ----
  async function loadEmployees() {
    const r = await call('list_employees');
    const tbody = document.querySelector('#tblEmp tbody');
    tbody.innerHTML = (r.items || []).map(e => `<tr>
      <td><code>${escapeHtml(e['Employee ID'])}</code></td>
      <td>${escapeHtml(e['Full Name'])}</td>
      <td>${escapeHtml(e.Department)}</td>
      <td>${escapeHtml(e.Role)}</td>
      <td>${escapeHtml(e.Shift_work)}</td>
      <td>${escapeHtml(e['Shift_DAY&Nigth'])}</td>
      <td>${escapeHtml(e.Status)}</td>
      <td class="text-end">${state.isAdmin ? `<button class="btn btn-sm btn-outline-secondary" onclick="alert('TODO: edit employee')"><i class="bi bi-pencil"></i></button>` : ''}</td>
    </tr>`).join('');
  }

  // ---- Admin tab ----
  async function loadAdminLists() {
    const cl = document.getElementById('customerList');
    cl.innerHTML = state.customers.map(c => `<div class="list-group-item d-flex justify-content-between"><span>${escapeHtml(c.Name)}</span><span class="id">${escapeHtml(c.Type||'')}</span></div>`).join('');
    const ll = document.getElementById('locationList');
    ll.innerHTML = state.locations.map(l => `<div class="list-group-item d-flex justify-content-between"><span>${escapeHtml(l.LOCATION_ID)}</span><span class="id">${escapeHtml(l.LOCATION_NAME||'')}</span></div>`).join('');
  }

  async function addCustomer(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const r = await call('ensure_customer', { name: fd.get('name') });
    if (!r.ok) return toast(r.message || 'เพิ่มไม่สำเร็จ', 'danger');
    toast(r.existed ? 'มีลูกค้านี้อยู่แล้ว' : 'เพิ่มลูกค้าแล้ว', 'success');
    e.target.reset();
    await refreshAll();
  }

  async function addLocation(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const r = await call('upsert_location_id', { location: Object.fromEntries(fd.entries()) });
    if (!r.ok) return toast(r.message || 'เพิ่มไม่สำเร็จ', 'danger');
    toast('เพิ่ม Location แล้ว', 'success');
    e.target.reset();
    await refreshAll();
  }

  async function monthlyClose() {
    const month = document.getElementById('closeMonth').value.trim();
    if (!/^\d{4}-\d{2}$/.test(month)) return toast('ระบุเดือน YYYY-MM', 'danger');
    if (!confirm('ยืนยันปิดบิลเดือน ' + month + ' ?')) return;
    const r = await call('monthly_close', { month, actor: state.user.username });
    if (!r.ok) return toast(r.message || 'ปิดบิลไม่สำเร็จ', 'danger');
    toast('ปิดบิล ' + month + ' แล้ว อัปเดต ' + r.updated + ' รายการ', 'success');
    await refreshAll();
  }

  // ---- Bootstrap ----
  async function refreshAll() {
    const p = await call('ping');
    if (p && p.version) document.getElementById('navVersion').textContent = 'v' + p.version;
    await loadDashboard();
    fillDatalists();
    fillMonthSelect('inMonth', 'in');
    fillMonthSelect('outMonth', 'out');
    await loadTransactions('IN');
    await loadTransactions('OUT');
    if (state.months.in_months && state.months.in_months.length) {
      await loadOpenLabels(state.months.in_months[state.months.in_months.length - 1]);
    }
    if (state.isAdmin) {
      await loadEmployees();
      await loadAdminLists();
    }
  }

  function fillMonthSelect(id, kind) {
    const sel = document.getElementById(id);
    const list = kind === 'in' ? state.months.in_months : state.months.out_months;
    const current = sel.value;
    sel.innerHTML = (list && list.length ? list : [new Date().toISOString().slice(0, 7)]).map(m => `<option ${m === current ? 'selected' : ''}>${m}</option>`).join('');
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('btnLogin').addEventListener('click', doLogin);
    document.getElementById('loginPass').addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); });
    document.getElementById('btnLogout').addEventListener('click', logout);
    document.getElementById('btnReload').addEventListener('click', refreshAll);
    document.getElementById('formIn').addEventListener('submit', e => submitTx(e, 'IN'));
    document.getElementById('formOut').addEventListener('submit', e => submitTx(e, 'OUT'));
    document.getElementById('prodSearch').addEventListener('input', debounce(searchProducts, 350));
    document.getElementById('btnProdSearch').addEventListener('click', searchProducts);
    document.getElementById('formAddCustomer').addEventListener('submit', addCustomer);
    document.getElementById('formAddLocation').addEventListener('submit', addLocation);
    document.getElementById('btnCloseMonth').addEventListener('click', monthlyClose);
    document.getElementById('inMonth').addEventListener('change', () => loadTransactions('IN'));
    document.getElementById('outMonth').addEventListener('change', () => loadTransactions('OUT'));

    const cached = sessionStorage.getItem('wms_user');
    if (cached) {
      try {
        state.user = JSON.parse(cached);
        state.isAdmin = state.user.role === 'admin';
        enterApp();
        return;
      } catch (_) {}
    }
    call('ping').then(p => { if (p && p.version) document.getElementById('navVersion').textContent = 'v' + p.version; }).catch(() => {});
  });

  function debounce(fn, ms) {
    let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  }
})();
