const form = document.getElementById('loginForm');
const notice = document.getElementById('loginNotice');
document.getElementById('togglePassword').addEventListener('click', event => {
  const input = document.getElementById('password');
  input.type = input.type === 'password' ? 'text' : 'password';
  event?.preventDefault();
});
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!window.bentigSupabase) { notice.innerHTML = '<div class="notice notice-error">Supabase is not configured.</div>'; return; }
  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;
  const { data, error } = await window.bentigSupabase.auth.signInWithPassword({ email, password });
  if (error) { notice.innerHTML = `<div class="notice notice-error">${error.message}</div>`; return; }
  const userId = data.user?.id;
  if (!userId) { notice.innerHTML = '<div class="notice notice-error">Login succeeded, but no authenticated user session was returned.</div>'; return; }
  const { data: profile, error: profileError } = await window.bentigSupabase
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .maybeSingle();
  if (profileError) {
    await window.bentigSupabase.auth.signOut();
    notice.innerHTML = `<div class="notice notice-error">Could not verify administrator access: ${profileError.message}</div>`;
    return;
  }
  if (!profile) {
    await window.bentigSupabase.auth.signOut();
    notice.innerHTML = '<div class="notice notice-error">Administrator profile not found. Add this user to the profiles table in Supabase.</div>';
    return;
  }
  if (profile.role !== 'admin') {
    await window.bentigSupabase.auth.signOut();
    notice.innerHTML = '<div class="notice notice-error">This account exists, but it does not have the administrator role.</div>';
    return;
  }
  window.location.href = 'dashboard.html';
});
document.getElementById('forgotPassword').addEventListener('click', async () => {
  if (!window.bentigSupabase) return;
  const email = document.getElementById('email').value.trim();
  if (!email) { notice.innerHTML = '<div class="notice notice-error">Enter your email first.</div>'; return; }
  const { error } = await window.bentigSupabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}${location.pathname.replace('login.html','reset.html')}` });
  notice.innerHTML = error ? `<div class="notice notice-error">${error.message}</div>` : '<div class="notice notice-success">Password reset instructions have been requested.</div>';
});
