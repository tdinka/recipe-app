// Sends the one-time sign-in code by email, through Resend (https://resend.com).
// Needs RESEND_API_KEY on Railway. EMAIL_FROM is optional.
const FROM = process.env.EMAIL_FROM || "Recipe Box <signin@tsegadinka.com>";

export async function sendLoginCodeEmail(email: string, code: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    if (process.env.NODE_ENV !== "production") {
      // On a development machine with no email set up, show the code in the terminal instead.
      console.log(`[dev] Sign-in code for ${email}: ${code}`);
      return true;
    }
    console.error("RESEND_API_KEY is not set, so sign-in codes can't be emailed.");
    return false;
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: FROM,
        to: [email],
        subject: `${code} is your Recipe Box sign-in code`,
        text: `Your Recipe Box sign-in code is ${code}\n\nIt works for 10 minutes. If you didn't ask for it, you can ignore this email.`,
        html: `<p>Your Recipe Box sign-in code is</p><p style="font-size:28px;font-weight:bold;letter-spacing:4px">${code}</p><p>It works for 10 minutes. If you didn't ask for it, you can ignore this email.</p>`,
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      console.error("Sign-in email failed", res.status, await res.text().catch(() => ""));
      return false;
    }
    return true;
  } catch (err) {
    console.error("Sign-in email failed", err);
    return false;
  }
}
