import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function escapeHtml(value: string) {
  const entities: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#039;",
  };
  return value.replace(/[&<>"']/g, (char) => entities[char] ?? char);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const resendKey = Deno.env.get("RESEND_API_KEY")!;
    const fromEmail = Deno.env.get("RESEND_FROM_EMAIL")!;
    if (!resendKey || !fromEmail) {
      return new Response(JSON.stringify({ error:"Email service is not configured" }), { status:500, headers:{...corsHeaders,"Content-Type":"application/json"} });
    }
    const supabase = createClient(supabaseUrl, serviceRoleKey);
    const body = await req.json();
    const action = body.action as string;
    if (!["submitted","approved","rejected","cancelled","schedule_changed"].includes(action)) {
      return new Response(JSON.stringify({ error:"Invalid notification action" }), { status:400, headers:corsHeaders });
    }

    let reservation;
    if (action === "submitted") {
      const { data } = await supabase.from("reservations").select("*").eq("reference_number", body.referenceNumber).maybeSingle();
      reservation = data;
    } else {
      const authHeader = req.headers.get("Authorization");
      if (!authHeader) return new Response(JSON.stringify({ error:"Unauthorized" }), { status:401, headers:corsHeaders });
      const token = authHeader.replace("Bearer ","");
      const { data: userData, error: userError } = await supabase.auth.getUser(token);
      if (userError || !userData.user) return new Response(JSON.stringify({ error:"Unauthorized" }), { status:401, headers:corsHeaders });
      const { data: profile } = await supabase.from("profiles").select("role").eq("id",userData.user.id).maybeSingle();
      if (!profile || profile.role !== "admin") return new Response(JSON.stringify({ error:"Administrator access required" }), { status:403, headers:corsHeaders });
      const { data } = await supabase.from("reservations").select("*").eq("id",body.reservationId).maybeSingle();
      reservation = data;
    }
    if (!reservation) return new Response(JSON.stringify({ error:"Reservation not found" }), { status:404, headers:corsHeaders });

    const subjectByAction: Record<string,string> = {
      submitted:"Barangay Bentig - Reservation Request Received",
      approved:"Barangay Bentig - Reservation Approved",
      rejected:"Barangay Bentig - Reservation Request Rejected",
      cancelled:"Barangay Bentig - Reservation Cancelled",
      schedule_changed:"Barangay Bentig - Reservation Schedule Changed"
    };
    const date = new Date(`${reservation.reservation_date}T00:00:00`).toLocaleDateString("en-PH",{month:"long",day:"numeric",year:"numeric"});
    const reason = reservation.rejection_reason || reservation.admin_remarks || "No reason was provided.";
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#183129">
        <div style="background:#123d2b;color:white;padding:24px;border-bottom:4px solid #d4af37">
          <h1 style="margin:0;font-size:20px">Barangay Bentig</h1><p style="margin:6px 0 0">Covered Court Reservation</p>
        </div>
        <div style="padding:24px;border:1px solid #dde5df;border-top:0">
          <p>Hello ${escapeHtml(reservation.full_name)},</p>
          ${action==="submitted" ? `<p>Your reservation request has been successfully submitted and is pending administrator approval.</p>` :
            action==="approved" ? `<p>Your reservation request has been approved.</p>` :
            action==="rejected" ? `<p>Your reservation request has been rejected.</p><p><strong>Reason:</strong> ${escapeHtml(reason)}</p>` :
            action==="cancelled" ? `<p>Your approved reservation has been cancelled.</p><p><strong>Reason:</strong> ${escapeHtml(reason)}</p>` :
            `<p>The schedule for your approved reservation has changed. Please review the updated details.</p>`}
          <table style="width:100%;border-collapse:collapse;margin:20px 0">
            <tr><td style="padding:8px;border-bottom:1px solid #eee">Reference</td><td style="padding:8px;border-bottom:1px solid #eee"><strong>${escapeHtml(reservation.reference_number)}</strong></td></tr>
            <tr><td style="padding:8px;border-bottom:1px solid #eee">Activity</td><td style="padding:8px;border-bottom:1px solid #eee">${escapeHtml(reservation.activity_type)}</td></tr>
            <tr><td style="padding:8px;border-bottom:1px solid #eee">Date</td><td style="padding:8px;border-bottom:1px solid #eee">${date}</td></tr>
            <tr><td style="padding:8px;border-bottom:1px solid #eee">Time</td><td style="padding:8px;border-bottom:1px solid #eee">${reservation.start_time.slice(0,5)}–${reservation.end_time.slice(0,5)}</td></tr>
            <tr><td style="padding:8px">Status</td><td style="padding:8px"><strong>${reservation.status}</strong></td></tr>
          </table>
          <p style="color:#66766f;font-size:13px">Barangay Bentig, Calape, Bohol</p>
        </div>
      </div>`;

    const resendResponse = await fetch("https://api.resend.com/emails",{
      method:"POST",
      headers:{Authorization:`Bearer ${resendKey}`,"Content-Type":"application/json"},
      body:JSON.stringify({from:fromEmail,to:[reservation.email],subject:subjectByAction[action],html})
    });
    const resendText = await resendResponse.text();
    if (!resendResponse.ok) return new Response(JSON.stringify({ error:"Email provider rejected the request", details:resendText }),{status:502,headers:{...corsHeaders,"Content-Type":"application/json"}});
    return new Response(JSON.stringify({ success:true }),{headers:{...corsHeaders,"Content-Type":"application/json"}});
  } catch (error) {
    return new Response(JSON.stringify({ error:String(error) }),{status:500,headers:{...corsHeaders,"Content-Type":"application/json"}});
  }
});
