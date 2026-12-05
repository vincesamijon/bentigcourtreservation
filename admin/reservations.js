let allReservations = [];
let selectedAction = null;
const rows = document.getElementById('reservationRows');

async function notifyRequester(action, reservationId) {
  const { data, error } = await window.bentigSupabase.functions.invoke('send-reservation-email', {
    body: { action, reservationId }
  });
  if (error) throw error;
  if (!data?.success) throw new Error('The email service did not confirm acceptance.');
}

async function initReservations() {
  const context = await requireAdmin();
  if (!context) return;
  await loadReservations();
  ['searchInput','statusFilter','dateFilter'].forEach(id => document.getElementById(id).addEventListener('input', renderReservations));
}

async function loadReservations() {
  const { data, error } = await window.bentigSupabase.from('reservations').select('*').order('created_at', { ascending:false });
  if (error) { document.getElementById('adminNotice').innerHTML = `<div class="notice notice-error">${escapeHtml(error.message)}</div>`; return; }
  allReservations = data || [];
  renderReservations();
}

function renderReservations() {
  const search = document.getElementById('searchInput').value.toLowerCase();
  const status = document.getElementById('statusFilter').value;
  const date = document.getElementById('dateFilter').value;
  const filtered = allReservations.filter(row =>
    (!search || row.full_name.toLowerCase().includes(search) || row.reference_number.toLowerCase().includes(search)) &&
    (!status || row.status === status) && (!date || row.reservation_date === date)
  );
  rows.innerHTML = filtered.map(row => {
    let actions = `<button data-action="details" data-id="${row.id}">View Details</button>`;
    if (row.status === 'Pending') actions += `<button class="action-approve" data-action="approve" data-id="${row.id}">Approve</button><button class="action-reject" data-action="reject" data-id="${row.id}">Reject</button>`;
    if (row.status === 'Approved') actions += `<button class="action-approve" data-action="reschedule" data-id="${row.id}">Reschedule</button><button class="action-reject" data-action="cancel" data-id="${row.id}">Cancel</button>`;
    return `<tr><td><strong>${escapeHtml(row.reference_number)}</strong></td><td><strong>${escapeHtml(row.full_name)}</strong><br><small>${escapeHtml(row.email)}</small></td><td>${escapeHtml(row.contact_number)}<br><small>${escapeHtml(row.address)}</small></td><td>${formatDate(row.reservation_date)}<br><small>${row.start_time.slice(0,5)}–${row.end_time.slice(0,5)}</small></td><td><span class="status-badge status-${row.status}">${row.status}</span></td><td><div class="action-row">${actions || '—'}</div></td></tr>`;
  }).join('') || '<tr><td colspan="6">No reservations match the filters.</td></tr>';
}

rows.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  const id = button.dataset.id;
  if (action === 'details') {
    const reservation = allReservations.find(item => item.id === id);
    if (!reservation) return;
    showReservationDetails(reservation);
    return;
  }
  if (action === 'reschedule') {
    const row = allReservations.find(item => item.id === id);
    if (!row) return;
    const date = window.prompt('New reservation date (YYYY-MM-DD)', row.reservation_date);
    if (!date) return;
    const start = window.prompt('New start time (HH:MM)', row.start_time.slice(0,5));
    if (!start) return;
    const end = window.prompt('New end time (HH:MM)', row.end_time.slice(0,5));
    if (!end) return;
    (async () => {
      const { error } = await window.bentigSupabase.rpc('update_approved_schedule',{p_reservation_id:id,p_reservation_date:date,p_start_time:start,p_end_time:end});
      if (error) document.getElementById('adminNotice').innerHTML=`<div class="notice notice-error">${escapeHtml(error.message)}</div>`;
      else {
        try {
          await notifyRequester('schedule_changed',id);
        } catch (emailError) {
          console.warn('Schedule changed, but the requester email notification failed:', emailError);
        }
        document.getElementById('adminNotice').innerHTML='<div class="notice notice-success">Reservation schedule changed.</div>';
        await loadReservations();
      }
    })();
    return;
  }
  selectedAction = { action, id };
  const modal = document.getElementById('reasonModal');
  document.getElementById('reasonText').value = '';
  document.getElementById('modalTitle').textContent = action === 'approve' ? 'Approve Reservation' : action === 'reject' ? 'Reject Reservation' : 'Cancel Reservation';
  document.getElementById('modalDescription').textContent = action === 'approve' ? 'Confirm that this schedule is available.' : 'Provide a clear reason for the requester.';
  document.getElementById('reasonText').required = action !== 'approve';
  modal.classList.add('open');
});

function showReservationDetails(reservation) {
  const display = value => escapeHtml(value || 'Not provided');
  document.getElementById('detailsTitle').textContent = `Request ${reservation.reference_number}`;
  document.getElementById('detailsContent').innerHTML = `
    <div class="detail-block detail-reason">
      <span>Purpose / Reason for Reservation</span>
      <p>${display(reservation.purpose)}</p>
    </div>
    <div class="reservation-detail-grid">
      <div><span>Requester</span><strong>${display(reservation.full_name)}</strong></div>
      <div><span>Email</span><strong>${display(reservation.email)}</strong></div>
      <div><span>Contact Number</span><strong>${display(reservation.contact_number)}</strong></div>
      <div><span>Purok / Address</span><strong>${display(reservation.address)}</strong></div>
      <div><span>Activity</span><strong>${display(reservation.activity_type)}</strong></div>
      <div><span>Participants</span><strong>${display(reservation.participants)}</strong></div>
      <div><span>Date</span><strong>${formatDate(reservation.reservation_date)}</strong></div>
      <div><span>Time</span><strong>${reservation.start_time.slice(0,5)} – ${reservation.end_time.slice(0,5)}</strong></div>
      <div><span>Status</span><strong><span class="status-badge status-${escapeHtml(reservation.status)}">${escapeHtml(reservation.status)}</span></strong></div>
      <div><span>Submitted</span><strong>${reservation.created_at ? escapeHtml(new Date(reservation.created_at).toLocaleString('en-PH')) : 'Not available'}</strong></div>
    </div>
    <div class="detail-block">
      <span>Additional Notes</span>
      <p>${display(reservation.additional_notes)}</p>
    </div>
    <div class="detail-block">
      <span>Administrator Remarks / Decision Reason</span>
      <p>${display(reservation.admin_remarks || reservation.rejection_reason)}</p>
    </div>`;
  const { subject, body } = createReservationEmailDraft(reservation);
  document.getElementById('detailsContent').innerHTML += `
    <div class="detail-block email-draft">
      <span>Email requester</span>
      <p class="email-draft-help">Review or edit the message, then open it in Gmail and press Send.</p>
      <label for="draftRecipient">To</label>
      <input id="draftRecipient" type="email" value="${escapeHtml(reservation.email)}">
      <label for="draftSubject">Subject</label>
      <input id="draftSubject" value="${escapeHtml(subject)}">
      <label for="draftMessage">Message</label>
      <textarea id="draftMessage">${escapeHtml(body)}</textarea>
      <button class="btn btn-primary" id="openEmailDraft" type="button">Open Gmail Draft</button>
    </div>`;
  document.getElementById('detailsModal').classList.add('open');
  document.getElementById('closeDetails').focus();
  document.getElementById('openEmailDraft').addEventListener('click', () => {
    const recipient = document.getElementById('draftRecipient').value.trim();
    if (!recipient || !document.getElementById('draftRecipient').checkValidity()) {
      document.getElementById('draftRecipient').focus();
      return;
    }
    const draft = new URLSearchParams({
      view: 'cm',
      fs: '1',
      to: recipient,
      su: document.getElementById('draftSubject').value,
      body: document.getElementById('draftMessage').value
    });
    window.open(`https://mail.google.com/mail/?${draft.toString()}`, '_blank');
  });
}

function createReservationEmailDraft(reservation) {
  const statusText = {
    Pending: 'Your request is pending administrator approval.',
    Approved: 'Your reservation has been approved.',
    Rejected: 'Your reservation request has been rejected.',
    Cancelled: 'Your reservation has been cancelled.'
  }[reservation.status] || `Current status: ${reservation.status}.`;
  const remarks = reservation.admin_remarks || reservation.rejection_reason;
  const lines = [
    `Hello ${reservation.full_name},`,
    '',
    statusText,
    '',
    `Reference: ${reservation.reference_number}`,
    `Activity: ${reservation.activity_type}`,
    `Date: ${formatDate(reservation.reservation_date)}`,
    `Time: ${reservation.start_time.slice(0,5)} – ${reservation.end_time.slice(0,5)}`,
    `Participants: ${reservation.participants}`,
    `Purpose: ${reservation.purpose}`,
    reservation.additional_notes ? `Additional notes: ${reservation.additional_notes}` : '',
    remarks ? `Administrator remarks: ${remarks}` : '',
    '',
    'Barangay Bentig Covered Court Reservation'
  ].filter(Boolean);
  return {
    subject: `Barangay Bentig - Reservation ${reservation.status}`,
    body: lines.join('\n')
  };
}

document.getElementById('closeDetails').addEventListener('click', () => {
  document.getElementById('detailsModal').classList.remove('open');
});
document.getElementById('detailsModal').addEventListener('click', event => {
  if (event.target.id === 'detailsModal') event.currentTarget.classList.remove('open');
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') document.getElementById('detailsModal').classList.remove('open');
});

document.getElementById('cancelModal').addEventListener('click', () => document.getElementById('reasonModal').classList.remove('open'));
document.getElementById('confirmAction').addEventListener('click', async () => {
  if (!selectedAction) return;
  const reason = document.getElementById('reasonText').value.trim();
  if (selectedAction.action !== 'approve' && !reason) { document.getElementById('reasonText').focus(); return; }
  const rpcName = { approve:'approve_reservation', reject:'reject_reservation', cancel:'cancel_reservation' }[selectedAction.action];
  const params = selectedAction.action === 'approve'
    ? { p_reservation_id:selectedAction.id }
    : { p_reservation_id:selectedAction.id, p_reason:reason };
  const { error } = await window.bentigSupabase.rpc(rpcName, params);
  if (error) { document.getElementById('adminNotice').innerHTML = `<div class="notice notice-error">${escapeHtml(error.message)}</div>`; }
  else {
    const statusName = { approve:'approved', reject:'rejected', cancel:'cancelled' }[selectedAction.action];
    try {
      await notifyRequester(statusName,selectedAction.id);
    } catch (emailError) {
      console.warn(`Reservation ${statusName}, but the requester email notification failed:`, emailError);
    }
    document.getElementById('adminNotice').innerHTML = `<div class="notice notice-success">Reservation ${statusName}.</div>`;
  }
  document.getElementById('reasonModal').classList.remove('open');
  await loadReservations();
});
initReservations();
