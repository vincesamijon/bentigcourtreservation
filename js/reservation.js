const form = document.getElementById('reservationForm');
const dateInput = document.getElementById('reservationDate');
const summaryActivity = document.getElementById('summaryActivity');
const summaryDate = document.getElementById('summaryDate');
const summaryTime = document.getElementById('summaryTime');
const dateAvailability = document.getElementById('dateAvailability');
let selectedDateAvailability = null;
let loadingAvailabilityFor = null;

const today = new Date();
const todayValue = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
dateInput.min = todayValue;

function refreshSummary() {
  summaryActivity.textContent = document.getElementById('activityType').value || '—';
  summaryDate.textContent = dateInput.value ? new Date(`${dateInput.value}T00:00:00`).toLocaleDateString('en-PH', { month:'long', day:'numeric', year:'numeric' }) : '—';
  const start = document.getElementById('startTime').value;
  const end = document.getElementById('endTime').value;
  summaryTime.textContent = start && end ? `${start} – ${end}` : '—';
}
form.addEventListener('input', refreshSummary);
form.addEventListener('change', refreshSummary);
dateInput.addEventListener('change', loadDateAvailability);
document.getElementById('startTime').addEventListener('change', refreshSelectedTimeConflict);
document.getElementById('endTime').addEventListener('change', refreshSelectedTimeConflict);

function timeToMinutes(value) {
  const [hours, minutes] = value.slice(0, 5).split(':').map(Number);
  return hours * 60 + minutes;
}

function formatTime(value) {
  const minutes = timeToMinutes(value);
  return new Intl.DateTimeFormat('en-PH', { hour:'numeric', minute:'2-digit' })
    .format(new Date(2000, 0, 1, Math.floor(minutes / 60), minutes % 60));
}

function rangesOverlap(startA, endA, startB, endB) {
  return startA < endB && endA > startB;
}

async function loadDateAvailability() {
  const date = dateInput.value;
  selectedDateAvailability = null;
  if (!date) {
    dateAvailability.textContent = 'Choose a reservation date to see available and reserved times.';
    return;
  }
  if (!window.bentigSupabase) {
    dateAvailability.innerHTML = '<div class="notice notice-error">Schedule availability cannot load until Supabase is configured.</div>';
    return;
  }

  loadingAvailabilityFor = date;
  dateAvailability.innerHTML = '<p>Loading this date’s schedule…</p>';
  try {
    const [scheduleResult, settingsResult] = await Promise.all([
      window.bentigSupabase.rpc('get_public_availability', { p_start_date:date, p_end_date:date }),
      window.bentigSupabase.from('facility_settings').select('opening_time,closing_time').eq('id',1).maybeSingle()
    ]);
    if (scheduleResult.error) throw scheduleResult.error;
    if (settingsResult.error) throw settingsResult.error;
    if (!settingsResult.data) throw new Error('Facility operating hours are not configured.');
    if (date !== dateInput.value) return;

    const opening = settingsResult.data.opening_time.slice(0,5);
    const closing = settingsResult.data.closing_time.slice(0,5);
    const blocked = (scheduleResult.data || [])
      .map(item => ({ ...item, start:timeToMinutes(item.start_time), end:timeToMinutes(item.end_time) }))
      .sort((a,b) => a.start-b.start);
    const available = [];
    let cursor = timeToMinutes(opening);
    const closingMinutes = timeToMinutes(closing);
    blocked.forEach(item => {
      const start = Math.max(item.start, cursor);
      if (start > cursor) available.push({ start:cursor, end:start });
      cursor = Math.max(cursor, item.end);
    });
    if (cursor < closingMinutes) available.push({ start:cursor, end:closingMinutes });
    selectedDateAvailability = { date, blocked, opening, closing, available };
    renderDateAvailability(selectedDateAvailability);
    refreshSelectedTimeConflict();
  } catch (error) {
    if (date === dateInput.value) {
      dateAvailability.innerHTML = `<div class="notice notice-error">Could not load availability: ${escapeHtml(error.message || 'Please try again.')}</div>`;
    }
  } finally {
    if (loadingAvailabilityFor === date) loadingAvailabilityFor = null;
  }
}

function renderDateAvailability(schedule) {
  const formatMinutes = minutes => formatTime(`${String(Math.floor(minutes / 60)).padStart(2,'0')}:${String(minutes % 60).padStart(2,'0')}`);
  const windows = schedule.available.length
    ? schedule.available.map(range => `<li class="time-available"><span>Available</span><strong>${formatMinutes(range.start)} – ${formatMinutes(range.end)}</strong></li>`).join('')
    : '<li class="time-none">No available times during operating hours.</li>';
  const occupied = schedule.blocked.length
    ? schedule.blocked.map(range => `<li class="time-blocked"><span class="status-badge ${range.status === 'Reserved' ? 'status-Approved' : range.status === 'Pending' ? 'status-Pending' : 'status-Cancelled'}">${escapeHtml(range.status)}</span><strong>${formatTime(range.start_time)} – ${formatTime(range.end_time)}</strong></li>`).join('')
    : '<li class="time-none">No active reservations or unavailable periods.</li>';
  dateAvailability.innerHTML = `
    <h3>Availability for ${new Date(`${schedule.date}T00:00:00`).toLocaleDateString('en-PH',{weekday:'long',month:'long',day:'numeric',year:'numeric'})}</h3>
    <p class="availability-hours">Operating hours: ${schedule.opening} – ${schedule.closing}</p>
    <div class="availability-columns">
      <div><h4>Available times</h4><ul>${windows}</ul></div>
      <div><h4>Reserved / blocked times</h4><ul>${occupied}</ul></div>
    </div>
    <small>Pending requests temporarily hold their time. Availability may change before your request is submitted.</small>`;
}

function refreshSelectedTimeConflict() {
  const schedule = selectedDateAvailability;
  const start = document.getElementById('startTime').value;
  const end = document.getElementById('endTime').value;
  const conflict = schedule && schedule.date === dateInput.value && start && end && end > start &&
    schedule.blocked.some(range => rangesOverlap(timeToMinutes(start),timeToMinutes(end),range.start,range.end));
  if (conflict) setError('endTime','This time overlaps an active reservation or unavailable period.');
  else if (document.getElementById('endTime').getAttribute('aria-invalid') === 'true') setError('endTime','');
}

window.addEventListener('focus', () => {
  if (dateInput.value && loadingAvailabilityFor !== dateInput.value) loadDateAvailability();
});
window.setInterval(() => {
  if (dateInput.value && document.visibilityState === 'visible' && !loadingAvailabilityFor) {
    loadDateAvailability();
  }
}, 30000);

function setError(name, message) {
  const field = form.elements[name];
  if (!field) return;
  const error = field.closest('.field')?.querySelector('.field-error');
  if (error) error.textContent = message;
  field.setAttribute('aria-invalid', message ? 'true' : 'false');
}

function validate() {
  let valid = true;
  const values = Object.fromEntries(new FormData(form).entries());
  ['fullName','email','contactNumber','address','activityType','reservationDate','participants','startTime','endTime','purpose'].forEach(name => setError(name, ''));
  if (!values.fullName?.trim()) { setError('fullName','Enter the requester name.'); valid=false; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email || '')) { setError('email','Enter a valid email address.'); valid=false; }
  if (!/^(\+63|0)9\d{9}$/.test((values.contactNumber || '').replace(/[\s-]/g,''))) { setError('contactNumber','Use a valid Philippine mobile number.'); valid=false; }
  if (!values.address?.trim()) { setError('address','Enter a Purok or complete address.'); valid=false; }
  if (!values.activityType) { setError('activityType','Select an activity.'); valid=false; }
  if (!values.reservationDate || values.reservationDate < todayValue) { setError('reservationDate','Choose today or a future date.'); valid=false; }
  if (!values.participants || Number(values.participants) < 1) { setError('participants','Enter at least 1 participant.'); valid=false; }
  if (!values.startTime) { setError('startTime','Select a start time.'); valid=false; }
  if (!values.endTime) { setError('endTime','Select an end time.'); valid=false; }
  if (values.startTime && values.endTime && values.endTime <= values.startTime) { setError('endTime','End time must be later than start time.'); valid=false; }
  if (!values.purpose?.trim()) { setError('purpose','Describe the purpose of the reservation.'); valid=false; }
  if (values.reservationDate && loadingAvailabilityFor === values.reservationDate) {
    setError('reservationDate','Wait for the selected date’s schedule to finish loading.');
    valid=false;
  }
  if (selectedDateAvailability?.date === values.reservationDate && values.startTime && values.endTime &&
      values.endTime > values.startTime &&
      selectedDateAvailability.blocked.some(range => rangesOverlap(
        timeToMinutes(values.startTime),timeToMinutes(values.endTime),range.start,range.end
      ))) {
    setError('endTime','This time overlaps an active reservation or unavailable period.');
    valid=false;
  }
  if (!valid) {
    document.getElementById('formNotice').innerHTML = '<div class="notice notice-error">Please correct the highlighted fields before submitting.</div>';
  } else {
    document.getElementById('formNotice').innerHTML = '';
  }
  return valid;
}

form.addEventListener('submit', event => {
  event.preventDefault();
  if (!validate()) return;
  if (!window.bentigSupabase) {
    document.getElementById('formNotice').innerHTML = '<div class="notice notice-error">Supabase setup is required before requests can be submitted.</div>';
    return;
  }
  const values = Object.fromEntries(new FormData(form).entries());
  document.getElementById('reservationConfirmText').textContent =
    `Submit ${values.activityType} for ${values.reservationDate} from ${values.startTime} to ${values.endTime}?`;
  document.getElementById('reservationConfirmModal').classList.add('open');
});

document.getElementById('cancelReservationConfirm').addEventListener('click', () => {
  document.getElementById('reservationConfirmModal').classList.remove('open');
});

document.getElementById('confirmReservationSubmit').addEventListener('click', async () => {
  document.getElementById('reservationConfirmModal').classList.remove('open');
  const values = Object.fromEntries(new FormData(form).entries());
  const button = document.getElementById('submitReservation');
  button.disabled = true;
  button.textContent = 'Submitting...';
  try {
    const { data, error } = await window.bentigSupabase.rpc('submit_public_reservation', {
      p_full_name: values.fullName.trim(),
      p_email: values.email.trim(),
      p_contact_number: values.contactNumber.trim(),
      p_address: values.address.trim(),
      p_activity_type: values.activityType,
      p_reservation_date: values.reservationDate,
      p_start_time: values.startTime,
      p_end_time: values.endTime,
      p_participants: Number(values.participants),
      p_purpose: values.purpose.trim(),
      p_additional_notes: values.additionalNotes?.trim() || null
    });
    if (error) throw error;
    const result = Array.isArray(data) ? data[0] : data;
    if (!result?.reservation_reference) throw new Error('Supabase did not return a reservation reference number.');

    let emailSent = false;
    let emailError = '';
    try {
      const { data: emailResult, error: notificationError } = await window.bentigSupabase.functions.invoke('send-reservation-email', {
        body: { action:'submitted', referenceNumber:result.reservation_reference }
      });
      if (notificationError) throw notificationError;
      if (!emailResult?.success) throw new Error('The email service did not confirm acceptance.');
      emailSent = true;
    } catch (notificationError) {
      emailError = notificationError.message || 'Email notification could not be sent.';
    }

    sessionStorage.setItem('bentigReservationConfirmation', JSON.stringify({
      referenceNumber: result.reservation_reference,
      fullName: values.fullName,
      activityType: values.activityType,
      reservationDate: values.reservationDate,
      timeRange: `${values.startTime} – ${values.endTime}`,
      emailSent,
      emailError
    }));
    window.location.href = 'confirmation.html';
  } catch (error) {
    document.getElementById('formNotice').innerHTML =
      `<div class="notice notice-error">${escapeHtml(error.message || 'The reservation could not be submitted.')}</div>`;
  } finally {
    button.disabled = false;
    button.textContent = 'Submit Request';
  }
});

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'})[char] || char);
}
