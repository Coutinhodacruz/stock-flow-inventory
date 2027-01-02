import { Injectable, Logger } from "@nestjs/common";
import { buildVerificationEmailContent } from "./email-verification.util.js";

export interface DevCapturedEmail {
  to: string;
  subject: string;
  verifyUrl: string;
  rawToken: string;
  sentAt: Date;
}

export interface SendVerificationEmailResult {
  sent: boolean;
  provider: "resend" | "dev-log";
  messageId: string | null;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly devOutbox = new Map<string, DevCapturedEmail>();

  getLastDevEmail(email: string): DevCapturedEmail | undefined {
    if (process.env.NODE_ENV === "production") {
      return undefined;
    }
    return this.devOutbox.get(email.trim().toLowerCase());
  }

  async sendVerificationEmail(params: {
    to: string;
    fullName: string;
    rawToken: string;
    expiresInHours?: number;
  }): Promise<SendVerificationEmailResult> {
    const expiresInHours = params.expiresInHours ?? 24;
    const frontendUrl = (
      process.env.FRONTEND_URL?.trim() || "http://localhost:3000"
    ).replace(/\/+$/, "");
    const verifyUrl = `${frontendUrl}/verify-email?token=${encodeURIComponent(params.rawToken)}`;

    const { subject, html, text } = buildVerificationEmailContent({
      fullName: params.fullName,
      verifyUrl,
      expiresInHours,
    });

    const apiKey = process.env.RESEND_API_KEY?.trim();
    const from =
      process.env.EMAIL_FROM?.trim() || "StockPulse <onboarding@resend.dev>";
    const disableExternal = process.env.EMAIL_DISABLE_EXTERNAL_SEND === "true";

    if (apiKey && !disableExternal) {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [params.to],
          subject,
          html,
          text,
        }),
      });

      if (!response.ok) {
        const errorBody = await response.text().catch(() => "");
        throw new Error(
          `Resend API error (${response.status}): ${errorBody || response.statusText}`,
        );
      }

      const data = (await response.json().catch(() => ({}))) as {
        id?: string;
      };
      return {
        sent: true,
        provider: "resend",
        messageId: data.id ?? null,
      };
    }

    // Local development & CI fallback: capture token in-memory (non-production only)
    if (process.env.NODE_ENV !== "production") {
      this.devOutbox.set(params.to.trim().toLowerCase(), {
        to: params.to,
        subject,
        verifyUrl,
        rawToken: params.rawToken,
        sentAt: new Date(),
      });
    }

    if (process.env.NODE_ENV !== "test" && !disableExternal) {
      this.logger.log(
        `[DEV EMAIL] RESEND_API_KEY not set — verification link for ${params.to}: ${verifyUrl}`,
      );
    }

    return {
      sent: true,
      provider: "dev-log",
      messageId: null,
    };
  }
}
