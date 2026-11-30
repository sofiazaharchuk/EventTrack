/** Листи через Resend (безкоштовно до 3000 на місяць). Без RESEND_API_KEY нічого не робить.
 *  Увага: поки домен не підтверджено в Resend, лист можна надіслати лише на пошту власника акаунта Resend. */
export const emailEnabled = () => !!process.env.RESEND_API_KEY;

export async function sendEmail(to: string, subject: string, html: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key || !to) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ from: process.env.EMAIL_FROM || "EventLog <onboarding@resend.dev>", to: [to], subject, html }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) console.error("[email] resend", res.status, (await res.text()).slice(0, 160));
    return res.ok;
  } catch (e: any) {
    console.error("[email]", String(e?.message ?? e));
    return false;
  }
}
