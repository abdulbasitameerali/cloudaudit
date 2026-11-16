import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { emailEnabled, isProductionDeploy } from "./env";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * Sends an email through Resend's REST API when RESEND_API_KEY is set.
 * Without it (local dev / tests) the message is logged, and also appended as one JSON line to
 * EMAIL_DEV_OUTBOX if set, so automated tests can read the links.
 * In production without Resend ("simple mode") nothing is sent and nothing is logged: the message
 * holds a single-use token that must never reach the logs.
 */
export async function sendEmail(msg: EmailMessage): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    if (!emailEnabled()) {
      console.warn(`[email] not sent ("${msg.subject}"): RESEND_API_KEY is not set`);
      return;
    }
    console.info(`[email:dev] to=${msg.to} subject="${msg.subject}"\n${msg.text}`);
    const outbox = process.env.EMAIL_DEV_OUTBOX;
    if (outbox) {
      await mkdir(dirname(outbox), { recursive: true });
      await appendFile(outbox, JSON.stringify({ ...msg, at: new Date().toISOString() }) + "\n");
    }
    return;
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [msg.to], subject: msg.subject, text: msg.text, html: msg.html }),
  });
  if (!res.ok) throw new Error(`Email provider returned ${res.status}`);
}

/**
 * Base URL for links in emails. Taken from APP_URL, never from the request's Host header,
 * so an attacker can't make reset links point at their own site.
 */
export function appUrl(): string {
  const url = process.env.APP_URL;
  if (url) return url.replace(/\/+$/, "");
  if (isProductionDeploy()) throw new Error("APP_URL is required in production");
  return "http://localhost:3000";
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(title: string, body: string, cta: { label: string; url: string }, footer: string): Pick<EmailMessage, "text" | "html"> {
  return {
    text: `${title}\n\n${body}\n\n${cta.label}: ${cta.url}\n\n${footer}`,
    html: `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto;padding:24px;color:#111">
<h2 style="margin:0 0 12px">${esc(title)}</h2><p>${esc(body)}</p>
<p><a href="${esc(cta.url)}" style="display:inline-block;background:#4f46e5;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">${esc(cta.label)}</a></p>
<p style="font-size:12px;color:#666">${esc(footer)}</p></div>`,
  };
}

export function verificationEmail(to: string, token: string): EmailMessage {
  const url = `${appUrl()}/verify-email?token=${encodeURIComponent(token)}`;
  return {
    to,
    subject: "Verify your CloudAudit email",
    ...layout("Confirm your email", "Click the button to verify your email address. You need a verified address to scan a live cloud account.",
      { label: "Verify email", url }, "This link expires in 24 hours. If you didn't create a CloudAudit account, ignore this email."),
  };
}

export function passwordResetEmail(to: string, token: string): EmailMessage {
  const url = `${appUrl()}/reset-password?token=${encodeURIComponent(token)}`;
  return {
    to,
    subject: "Reset your CloudAudit password",
    ...layout("Reset your password", "Someone asked to reset the password for this CloudAudit account. Resetting signs out every other device.",
      { label: "Choose a new password", url }, "This link expires in 1 hour and works once. If you didn't ask for this, ignore this email; your password is unchanged."),
  };
}
