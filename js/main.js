document.addEventListener('DOMContentLoaded', () => {
  const toggle = document.querySelector('.nav-toggle');
  const links = document.querySelector('.nav-links');
  toggle?.addEventListener('click', () => {
    const open = links?.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(open));
  });
  const year = document.querySelector('#year');
  if (year) year.textContent = new Date().getFullYear();
  if (!window.bentigSupabaseConfigured) {
    document.querySelectorAll('#configNotice').forEach(el => {
      el.innerHTML = '<div class="notice notice-error"><strong>Setup required:</strong> Configure your Supabase project URL and public anon key in <code>js/supabase.js</code>.</div>';
    });
  }
});
