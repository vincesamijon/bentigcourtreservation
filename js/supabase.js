// Replace these values only with your own Supabase project public credentials.
// Do not add the Supabase service-role key or Resend key here.
window.BENTIG_CONFIG = {
  supabaseUrl: 'https://vfakmwflgbyeephnikaw.supabase.co',
  supabaseAnonKey: 'sb_publishable_iftiKypy1PiqtZOYt7P4jQ_SKlOAePQ'
};

window.bentigSupabaseConfigured =
  window.BENTIG_CONFIG.supabaseUrl.startsWith('https://') &&
  window.BENTIG_CONFIG.supabaseAnonKey !== 'YOUR_SUPABASE_ANON_KEY';

window.bentigSupabase = window.bentigSupabaseConfigured
  ? window.supabase.createClient(window.BENTIG_CONFIG.supabaseUrl, window.BENTIG_CONFIG.supabaseAnonKey)
  : null;
