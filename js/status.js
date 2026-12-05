const statusForm = document.getElementById('statusLookupForm');
const referenceInput = document.getElementById('referenceNumber');
const statusNotice = document.getElementById('statusNotice');
const statusResult = document.getElementById('statusResult');

const referenceFromUrl = new URLSearchParams(window.location.search).get('ref');
if (referenceFromUrl) referenceInput.value = referenceFromUrl;

statusForm.addEventListener('submit', async event => {
  event.preventDefault();
  statusResult.hidden = true;
  statusNotice.innerHTML = '';
  if (!window.bentigSupabase) {
    statusNotice.innerHTML = '<div class="notice notice-error">Status lookup is not configured yet.</div>';
    return;
  }

  const button = document.getElementById('checkStatusButton');
  button.disabled = true;
  button.textContent = 'Checking...';
  try {
    const { data, error } = await window.bentigSupabase.rpc('lookup_reservation_status', {
      p_reference_number: referenceInput.value.trim()
    });
    if (error) throw error;
    const result = Array.isArray(data) ? data[0] : data;
    if (!result) {
      statusNotice.innerHTML = '<div class="notice notice-error">No request matched that reference. Check it and try again.</div>';
      return;
    }

    document.getElementById('statusTitle').textContent = `Reservation ${result.reservation_status}`;
    document.getElementById('resultReference').textContent = result.reservation_reference;
    document.getElementById('resultRequester').textContent = result.requester_name || 'Not shown for older reference IDs';
    document.getElementById('resultStatus').innerHTML = `<span class="status-badge status-${escapeHtml(result.reservation_status)}">${escapeHtml(result.reservation_status)}</span>`;
    document.getElementById('resultActivity').textContent = result.activity_type;
    document.getElementById('resultDate').textContent = new Date(`${result.reservation_date}T00:00:00`).toLocaleDateString('en-PH',{weekday:'long',month:'long',day:'numeric',year:'numeric'});
    document.getElementById('resultTime').textContent = `${formatTime(result.start_time)} – ${formatTime(result.end_time)}`;
    document.getElementById('statusExplanation').textContent = {
      Pending: 'Your request has been received and is waiting for administrator review.',
      Approved: 'Your reservation is approved for the schedule shown above.',
      Rejected: 'Your request was not approved. Contact the barangay if you need more information.',
      Cancelled: 'This reservation has been cancelled and is no longer active.'
    }[result.reservation_status] || `Current status: ${result.reservation_status}.`;
    statusResult.hidden = false;
  } catch (error) {
    statusNotice.innerHTML = `<div class="notice notice-error">Unable to check status: ${escapeHtml(error.message || 'Please try again later.')}</div>`;
  } finally {
    button.disabled = false;
    button.textContent = 'Check Status';
  }
});

function formatTime(value) {
  const [hours, minutes] = value.slice(0,5).split(':').map(Number);
  return new Intl.DateTimeFormat('en-PH',{hour:'numeric',minute:'2-digit'}).format(new Date(2000,0,1,hours,minutes));
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'})[char] || char);
}
