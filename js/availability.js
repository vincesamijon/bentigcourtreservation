const calendarGrid = document.getElementById('calendarGrid');
const calendarTitle = document.getElementById('calendarTitle');
const scheduleList = document.getElementById('scheduleList');
let viewDate = new Date();
let availability = [];

function localDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

async function loadAvailability() {
  if (!window.bentigSupabase) return;
  const start = `${viewDate.getFullYear()}-${String(viewDate.getMonth() + 1).padStart(2,'0')}-01`;
  const endDate = new Date(viewDate.getFullYear(), viewDate.getMonth() + 2, 0);
  const end = localDate(endDate);
  const { data, error } = await window.bentigSupabase.rpc('get_public_availability', { p_start_date:start, p_end_date:end });
  if (error) {
    scheduleList.innerHTML = '<p class="notice notice-error">Unable to load the schedule.</p>';
    return;
  }
  availability = data || [];
  renderCalendar();
}

function statusForDate(date) {
  const rows = availability.filter(row => row.reservation_date === date);
  if (!rows.length) return 'available';
  if (rows.some(row => row.status === 'Reserved')) return 'reserved';
  if (rows.some(row => row.status === 'Pending')) return 'pending';
  if (rows.some(row => row.status === 'Unavailable')) return 'unavailable';
  return 'available';
}

function renderCalendar() {
  calendarGrid.innerHTML = '';
  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  calendarTitle.textContent = viewDate.toLocaleDateString('en-PH', { month:'long', year:'numeric' });
  const firstDay = new Date(year, month, 1).getDay();
  const totalDays = new Date(year, month + 1, 0).getDate();
  for (let i = 0; i < firstDay; i++) {
    const empty = document.createElement('div');
    empty.className = 'calendar-day empty';
    calendarGrid.appendChild(empty);
  }
  for (let day = 1; day <= totalDays; day++) {
    const date = localDate(new Date(year, month, day));
    const status = statusForDate(date);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `calendar-day ${status}`;
    button.innerHTML = `<strong>${day}</strong>`;
    button.addEventListener('click', () => selectDate(date, button));
    calendarGrid.appendChild(button);
  }
}

function selectDate(date, button) {
  document.querySelectorAll('.calendar-day.selected').forEach(el => el.classList.remove('selected'));
  button.classList.add('selected');
  const rows = availability.filter(row => row.reservation_date === date);
  if (!rows.length) {
    scheduleList.innerHTML = `<strong>${formatDate(date)}</strong><div class="schedule-item"><strong>Available</strong><span>No active schedule for this date.</span></div>`;
    return;
  }
  scheduleList.innerHTML = `<strong>${formatDate(date)}</strong>` + rows.map(row =>
    `<div class="schedule-item"><strong>${row.status}</strong><span>${formatTime(row.start_time)} – ${formatTime(row.end_time)}</span></div>`
  ).join('');
}

function formatDate(date) { return new Date(`${date}T00:00:00`).toLocaleDateString('en-PH', { weekday:'short', month:'long', day:'numeric', year:'numeric' }); }
function formatTime(time) { if (!time) return ''; const [h,m] = time.slice(0,5).split(':').map(Number); return new Intl.DateTimeFormat('en-PH',{hour:'numeric',minute:'2-digit'}).format(new Date(2000,0,1,h,m)); }

document.getElementById('prevMonth')?.addEventListener('click', () => { viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth()-1, 1); loadAvailability(); });
document.getElementById('nextMonth')?.addEventListener('click', () => { viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth()+1, 1); loadAvailability(); });
loadAvailability();
