window.adminContext = null;

document.getElementById('menuButton')?.addEventListener('click', () => document.getElementById('adminSidebar')?.classList.toggle('open'));
document.getElementById('logoutLink')?.addEventListener('click', async event => {
  event.preventDefault();
  if (!window.confirm('Are you sure you want to log out?')) return;
  const { error } = await window.bentigSupabase.auth.signOut();
  if (error) {
    const notice = document.getElementById('adminNotice');
    if (notice) notice.innerHTML = `<div class="notice notice-error">${escapeHtml(error.message)}</div>`;
    else window.alert(`Unable to log out: ${error.message}`);
    return;
  }
  window.location.href = '../index.html';
});

async function requireAdmin() {
  if (!window.bentigSupabase) {
    window.location.href = 'login.html';
    return null;
  }
  const { data: { session } } = await window.bentigSupabase.auth.getSession();
  if (!session) {
    window.location.href = 'login.html';
    return null;
  }
  const { data: profile, error } = await window.bentigSupabase
    .from('profiles')
    .select('id,full_name,email,role')
    .eq('id', session.user.id)
    .maybeSingle();
  if (error || !profile || profile.role !== 'admin') {
    await window.bentigSupabase.auth.signOut();
    window.location.href = 'login.html';
    return null;
  }
  window.adminContext = { session, profile };
  document.querySelectorAll('#adminName').forEach(el => { el.textContent = profile.full_name || profile.email; });
  return window.adminContext;
}

window.requireAdmin = requireAdmin;

async function loadDashboard() {
  const context = await requireAdmin();
  if (!context) return;
  const { data, error } = await window.bentigSupabase.rpc('get_admin_dashboard');
  if (error) return;
  const result = Array.isArray(data) ? data[0] : data;
  if (!result) return;
  document.querySelectorAll('.stat-card strong').forEach((el, index) => {
    el.textContent = [result.total_reservations, result.pending_requests, result.approved_reservations, result.upcoming_reservations][index] ?? 0;
  });
  const { data: recent } = await window.bentigSupabase
    .from('reservations')
    .select('reference_number,full_name,activity_type,reservation_date,status')
    .order('created_at', { ascending:false })
    .limit(8);
  document.getElementById('recentRows').innerHTML = (recent || []).map(row =>
    `<tr><td><strong>${escapeHtml(row.reference_number)}</strong></td><td>${escapeHtml(row.full_name)}</td><td>${escapeHtml(row.activity_type)}</td><td>${formatDate(row.reservation_date)}</td><td><span class="status-badge status-${row.status}">${row.status}</span></td></tr>`
  ).join('') || '<tr><td colspan="5">No reservations yet.</td></tr>';
}

function formatDate(date) { return new Date(`${date}T00:00:00`).toLocaleDateString('en-PH', { month:'short', day:'numeric', year:'numeric' }); }
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'})[char] || char); }
window.escapeHtml = escapeHtml;
window.formatDate = formatDate;

if (document.querySelector('#statsGrid')) loadDashboard();
