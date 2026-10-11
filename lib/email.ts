import "server-only";

/** Sends emails through Resend (Vercel Marketplace: lit-folio-email). Without an API key it only logs,
 *  so local development and unconfigured environments never fail because of email. */
export type Email = { to: string; subject: string; html: string; text: string };

const FROM = () => `Lit Folio <${process.env.EMAIL_FROM || "onboarding@resend.dev"}>`;

/** Returns null when everything was accepted by Resend, otherwise a short reason. */
export async function sendEmails(emails: Email[]): Promise<string | null> {
  if (!emails.length) return null;
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.info(`email: RESEND_API_KEY not set — skipped ${emails.length} email(s): ${emails.map((e) => e.subject).join(" | ")}`);
    return "Email isn’t set up on this site yet (RESEND_API_KEY missing)";
  }
  let problem: string | null = null;
  // Resend's batch endpoint takes up to 100 emails per call.
  for (let i = 0; i < emails.length; i += 100) {
    const batch = emails.slice(i, i + 100).map((e) => ({ from: FROM(), to: [e.to], subject: e.subject, html: e.html, text: e.text }));
    try {
      const res = await fetch("https://api.resend.com/emails/batch", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify(batch),
      });
      if (!res.ok) {
        const body = (await res.text()).slice(0, 300);
        console.warn(`email: Resend ${res.status}: ${body}`);
        problem = `Resend said ${res.status}: ${body}`;
      }
    } catch (err) {
      console.warn("email: send failed", err);
      problem = "Couldn’t reach Resend";
    }
  }
  return problem;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** A plain, readable email: heading, optional lines (quoted text), one button, footer with settings link. */
export function layout({ heading, lines, button, origin }: { heading: string; lines: string[]; button: { label: string; href: string }; origin: string }) {
  const html = `<!doctype html><html><body style="margin:0;background:#f5f5f4;font-family:-apple-system,Segoe UI,Inter,Arial,sans-serif;color:#1c1917">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border:1px solid #e7e5e4;border-radius:12px">
<tr><td style="padding:24px 28px 8px;font-weight:600;font-size:14px"><span style="display:inline-block;background:#1c1917;color:#fff;border-radius:6px;padding:3px 6px;font-size:11px;margin-right:6px">LF</span>Lit Folio</td></tr>
<tr><td style="padding:8px 28px 4px;font-size:18px;font-weight:600;line-height:1.35">${esc(heading)}</td></tr>
${lines.map((l) => `<tr><td style="padding:6px 28px;font-size:14px;line-height:1.5;color:#44403c">${esc(l)}</td></tr>`).join("")}
<tr><td style="padding:18px 28px 26px"><a href="${esc(button.href)}" style="display:inline-block;background:#1c1917;color:#fff;text-decoration:none;font-size:14px;font-weight:500;padding:10px 18px;border-radius:8px">${esc(button.label)}</a></td></tr>
</table>
<p style="font-size:12px;color:#a8a29e;margin:16px 0 0">You get these emails because you have access to pages on Lit Folio. <a href="${esc(origin)}/dashboard/settings" style="color:#78716c">Change notification settings</a></p>
</td></tr></table></body></html>`;
  const text = `${heading}\n\n${lines.join("\n")}\n\n${button.label}: ${button.href}\n\nChange notification settings: ${origin}/dashboard/settings`;
  return { html, text };
}
