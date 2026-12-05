let settingsToastTimeout;
const buttonResetTimers = new WeakMap();

function showButtonResult(button, message, defaultLabel, resetDelay) {
  button.disabled = false;
  button.textContent = message;
  const previousTimer = buttonResetTimers.get(button);
  if (previousTimer) window.clearTimeout(previousTimer);
  if (resetDelay) {
    const timer = window.setTimeout(() => {
      button.textContent = defaultLabel;
      buttonResetTimers.delete(button);
    }, resetDelay);
    buttonResetTimers.set(button, timer);
  }
}

function showSettingsToast(message, type) {
  const toast = document.getElementById('settingsToast');
  toast.textContent = message;
  toast.className = `settings-toast ${type}`;
  requestAnimationFrame(() => toast.classList.add('visible'));
  window.clearTimeout(settingsToastTimeout);
  settingsToastTimeout = window.setTimeout(() => {
    toast.classList.remove('visible');
  }, 4000);
}

async function initSettings(){
  if(!await requireAdmin()) return;
  const {data}=await window.bentigSupabase.from('facility_settings').select('*').limit(1).maybeSingle();
  if(data){
    document.getElementById('facilityName').value=data.facility_name||'';
    document.getElementById('openingTime').value=data.opening_time?.slice(0,5)||'';
    document.getElementById('closingTime').value=data.closing_time?.slice(0,5)||'';
    document.getElementById('durationLimit').value=data.reservation_duration_limit||1;
    document.getElementById('holdDuration').value=data.pending_hold_duration||24;
  }
  await loadUnavailablePeriods();
}

async function loadUnavailablePeriods() {
  const rows = document.getElementById('unavailableRows');
  const { data, error } = await window.bentigSupabase
    .from('unavailable_dates')
    .select('id,unavailable_date,start_time,end_time,reason')
    .order('unavailable_date')
    .order('start_time');
  if (error) {
    rows.innerHTML = '<tr><td colspan="4">Could not load unavailable periods.</td></tr>';
    showSettingsToast(error.message,'error');
    return;
  }
  rows.innerHTML = data.length ? data.map(period => `
    <tr>
      <td>${formatDate(period.unavailable_date)}</td>
      <td>${period.start_time.slice(0,5)}–${period.end_time.slice(0,5)}</td>
      <td>${escapeHtml(period.reason || 'No reason provided')}</td>
      <td><button class="action-reject" type="button" data-remove-unavailable="${period.id}">Remove</button></td>
    </tr>`).join('') : '<tr><td colspan="4">No unavailable periods are scheduled.</td></tr>';
}

document.getElementById('unavailableRows').addEventListener('click',async event=>{
  const button=event.target.closest('[data-remove-unavailable]');
  if(!button) return;
  if(!window.confirm('Remove this unavailable period? The court may become available for reservations during this time.')) return;
  button.disabled=true;
  try {
    const {error}=await window.bentigSupabase.rpc('delete_unavailable_period',{p_unavailable_id:button.dataset.removeUnavailable});
    if(error) throw error;
  } catch(error) {
    showSettingsToast(error.message || 'Unable to remove unavailable period.','error');
    button.disabled=false;
    return;
  }
  showSettingsToast('Unavailable period removed.','success');
  await loadUnavailablePeriods();
});
document.getElementById('settingsForm').addEventListener('submit',async event=>{
  event.preventDefault();
  const button=document.getElementById('saveSettingsButton');
  const open=document.getElementById('openingTime').value,close=document.getElementById('closingTime').value;
  if(close<=open){showSettingsToast('Closing time must be later than opening time.','error');return;}
  const payload={
    p_facility_name:document.getElementById('facilityName').value.trim(),
    p_opening_time:open,
    p_closing_time:close,
    p_reservation_duration_limit:Number(document.getElementById('durationLimit').value),
    p_pending_hold_duration:Number(document.getElementById('holdDuration').value)
  };
  button.disabled=true;
  button.textContent='Saving...';
  try {
    const {error}=await window.bentigSupabase.rpc('update_facility_settings',payload);
    if(error) throw error;
    showSettingsToast('Facility settings saved.','success');
    showButtonResult(button,'Saved ✓','Save Settings');
  } catch(error) {
    showSettingsToast(error.message || 'Unable to save facility settings.','error');
    showButtonResult(button,'Save Settings','Save Settings');
  }
});
document.getElementById('settingsForm').addEventListener('input',()=>{
  const button=document.getElementById('saveSettingsButton');
  if(button.textContent==='Saved ✓') button.textContent='Save Settings';
});
document.getElementById('unavailableForm').addEventListener('submit',async event=>{
  event.preventDefault();
  const form=event.currentTarget;
  const button=document.getElementById('addUnavailableButton');
  const date=document.getElementById('unavailableDate').value;
  const start=document.getElementById('unavailableStart').value;
  const end=document.getElementById('unavailableEnd').value;
  const reason=document.getElementById('unavailableReason').value;
  if(end<=start){showSettingsToast('Unavailable end time must be later than start time.','error');return;}
  button.disabled=true;
  button.textContent='Adding...';
  try {
    const {error}=await window.bentigSupabase.rpc('add_unavailable_period',{p_unavailable_date:date,p_start_time:start,p_end_time:end,p_reason:reason});
    if(error) throw error;
    form.reset();
    showSettingsToast('Unavailable period added.','success');
    showButtonResult(button,'Added ✓','Add Unavailable Period',1800);
  } catch(error) {
    showSettingsToast(error.message || 'Unable to add unavailable period.','error');
    showButtonResult(button,'Add Unavailable Period','Add Unavailable Period');
  }
});
initSettings();
