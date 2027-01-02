import { createHash, randomBytes } from "node:crypto";

export function hashVerificationToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export function generateVerificationToken(): {
  rawToken: string;
  tokenHash: string;
} {
  const rawToken = randomBytes(32).toString("base64url");
  return {
    rawToken,
    tokenHash: hashVerificationToken(rawToken),
  };
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildVerificationEmailContent(params: {
  fullName: string;
  verifyUrl: string;
  expiresInHours: number;
}): { subject: string; html: string; text: string } {
  const safeName = escapeHtml(params.fullName.trim() || "there");
  const safeUrl = escapeHtml(params.verifyUrl);
  const hours = params.expiresInHours;
  const subject = "Verify your StockPulse email address";

  const text = [
    `Hi ${params.fullName.trim() || "there"},`,
    "",
    "Welcome to StockPulse! Please verify your email address by opening the link below:",
    "",
    params.verifyUrl,
    "",
    `This single-use link expires in ${hours} hour${hours === 1 ? "" : "s"}.`,
    "",
    "If you did not create a StockPulse account, you can safely ignore this email.",
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#f7f5f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2421;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e6e1d6;border-radius:12px;padding:32px;">
            <tr>
              <td>
                <div style="font-size:20px;font-weight:700;color:#1f2421;margin-bottom:20px;">
                  StockPulse
                </div>
                <h1 style="font-size:22px;margin:0 0 12px;color:#1f2421;">
                  Verify your email address
                </h1>
                <p style="font-size:15px;line-height:1.6;margin:0 0 24px;color:#4a514d;">
                  Hi ${safeName}, thanks for signing up for StockPulse. Confirm that this email address belongs to you by clicking the button below:
                </p>
                <p style="margin:0 0 24px;">
                  <a href="${safeUrl}" style="display:inline-block;background:#1f2421;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:12px 24px;border-radius:8px;">
                    Verify Email Address
                  </a>
                </p>
                <p style="font-size:13px;line-height:1.5;color:#6b726e;margin:0 0 12px;">
                  Or copy and paste this link into your browser:<br />
                  <a href="${safeUrl}" style="color:#1f2421;word-break:break-all;">${safeUrl}</a>
                </p>
                <p style="font-size:13px;line-height:1.5;color:#6b726e;margin:0;">
                  This single-use link expires in ${hours} hour${hours === 1 ? "" : "s"}. If you didn&rsquo;t create this account, you can safely ignore this email.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html, text };
}
