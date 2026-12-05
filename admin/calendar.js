let viewDate = new Date();
let schedule = [];
async function initAdminCalendar() {
  if (!await requireAdmin()) return;
  await loadAdminCalendar();
}
async function loadAdminCalendar() {
  const start = `${viewDate.getFullYear()}-${String(viewDate.getMonth()+1).padStart(2,'0')}-01`;
  const end = `${viewDate.getFullYear()}-${String(viewDate.getMonth()+1).padStart(2,'0')}-${new Date(viewDate.getFullYear(),viewDate.getMonth()+1,0).getDate()}`;
  const { data } = await window.bentigSupabase.rpc('get_public_availability',{p_start_date:start,p_end_date:end});
  schedule = data || [];
  render();
}
function render() {
  const grid = document.getElementById('calendarGrid');
  grid.innerHTML='';
  document.getElementById('calendarTitle').textContent = viewDate.toLocaleDateString('en-PH',{month:'long',year:'numeric'});
  const year=viewDate.getFullYear(),month=viewDate.getMonth(),first=new Date(year,month,1).getDay(),days=new Date(year,month+1,0).getDate();
  for(let i=0;i<first;i++){const e=document.createElement('div');e.className='calendar-day empty';grid.appendChild(e);}
  for(let day=1;day<=days;day++){
    const date=`${year}-${String(month+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
    const rows=schedule.filter(r=>r.reservation_date===date);
    const status=rows.some(r=>r.status==='Reserved')?'reserved':rows.some(r=>r.status==='Pending')?'pending':rows.some(r=>r.status==='Unavailable')?'unavailable':'available';
    const button=document.createElement('button');button.type='button';button.className=`calendar-day ${status}`;button.innerHTML=`<strong>${day}</strong>`;button.onclick=()=>show(date);grid.appendChild(button);
  }
}
function show(date){
  const rows=schedule.filter(r=>r.reservation_date===date);
  document.getElementById('adminSchedule').innerHTML=rows.length ? `<strong>${formatDate(date)}</strong>`+rows.map(r=>`<div class="schedule-item"><strong>${r.status}</strong><span>${r.start_time.slice(0,5)}–${r.end_time.slice(0,5)}</span></div>`).join('') : `<strong>${formatDate(date)}</strong><p class="muted">No active schedule.</p>`;
}
document.getElementById('prevMonth').onclick=()=>{viewDate=new Date(viewDate.getFullYear(),viewDate.getMonth()-1,1);loadAdminCalendar();}
document.getElementById('nextMonth').onclick=()=>{viewDate=new Date(viewDate.getFullYear(),viewDate.getMonth()+1,1);loadAdminCalendar();}
initAdminCalendar();
