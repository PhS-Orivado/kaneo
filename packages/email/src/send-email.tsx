import type { ReactElement } from "react";
import { render as renderEmail } from "react-email";
import { config } from "dotenv-mono";
import * as nodemailer from "nodemailer";
import { type EmailSubject, loadBrandName } from "./brand";
import { BrandNameContext } from "./components/brand-name-context";
import { instanceHost } from "./components/instance-host";
import { getSmtpTransportOptions, isSmtpConfigured } from "./smtp-config";
import { loadSavedSmtpDelivery, loadSmtpDelivery } from "./smtp-delivery";
import { getSmtpErrorDetails } from "./smtp-error-details";
import AccountPasswordEmail, {
  type AccountPasswordEmailProps,
} from "./templates/account-password";
import EmailVerificationEmail, {
  type EmailVerificationEmailProps,
} from "./templates/email-verification";
import MagicLinkEmail, {
  type MagicLinkEmailProps,
} from "./templates/magic-link";
import NotificationEmail, {
  type NotificationEmailProps,
} from "./templates/notification";
import OtpEmail, { type OtpEmailProps } from "./templates/otp";
import TestEmail, { type TestEmailProps } from "./templates/test-email";
import PasswordResetEmail, {
  type PasswordResetEmailProps,
} from "./templates/password-reset";
import TrialReminderEmail, {
  type TrialReminderEmailProps,
} from "./templates/trial-reminder";
import WorkspaceInvitationEmail, {
  type WorkspaceInvitationEmailProps,
} from "./templates/workspace-invitation";

config();

// Built once, so a password file is only needed at startup.
const environmentTransport = nodemailer.createTransport(
  getSmtpTransportOptions(),
);

type Sender = { from: string; transport: nodemailer.Transporter };

async function loadSender(): Promise<Sender | null> {
  if (isSmtpConfigured()) {
    return {
      from: process.env.SMTP_FROM ?? "",
      transport: environmentTransport,
    };
  }
  const saved = await loadSavedSmtpDelivery();
  return (
    saved && {
      from: saved.from,
      transport: nodemailer.createTransport(saved.transport),
    }
  );
}

export type EmailResult = {
  success: boolean;
  reason?: "SMTP_NOT_CONFIGURED";
};

/**
 * What the SMTP server reported about an administrator's test email.
 * `response` is the server's final acceptance line (for example
 * `250 2.0.0 Ok: queued as 4C1A2B`), bounded to a single line, and
 * `messageId` is the ID Kaneo generated so the message can be traced in the
 * relay's logs. Acceptance is not final delivery.
 */
export type TestEmailResult =
  | {
      success: true;
      messageId: string;
      response: string;
      acceptedRecipients: number;
      rejectedRecipients: number;
      elapsedMs: number;
    }
  | {
      success: false;
      reason: "SMTP_NOT_CONFIGURED";
    };

async function message(
  from: string,
  to: string,
  subject: EmailSubject,
  template: ReactElement,
) {
  const instanceName = await loadBrandName();
  const html = await renderEmail(
    <BrandNameContext.Provider value={instanceName}>
      {template}
    </BrandNameContext.Provider>,
  );
  return {
    from,
    to,
    html,
    subject: typeof subject === "function" ? subject(instanceName) : subject,
  };
}

async function deliver(
  sender: Sender,
  to: string,
  subject: EmailSubject,
  template: ReactElement,
) {
  await sender.transport.sendMail(
    await message(sender.from, to, subject, template),
  );
}

// Background sign-in requests must give the same response regardless of delivery.
async function sendSignInEmail(
  kind: string,
  to: string,
  subject: EmailSubject,
  template: ReactElement,
) {
  try {
    const sender = await loadSender();
    if (!sender) return;
    await deliver(sender, to, subject, template);
  } catch (error) {
    console.error(`Error sending ${kind} email`, getSmtpErrorDetails(error));
  }
}

async function sendEmail(
  kind: string,
  to: string,
  subject: EmailSubject,
  template: ReactElement,
): Promise<EmailResult> {
  try {
    const sender = await loadSender();
    if (!sender) return { success: false, reason: "SMTP_NOT_CONFIGURED" };
    await deliver(sender, to, subject, template);
    return { success: true };
  } catch (error) {
    console.error(`Error sending ${kind} email`, getSmtpErrorDetails(error));
    throw new Error(`The ${kind} email could not be sent`);
  }
}

export const sendMagicLinkEmail = (
  to: string,
  subject: EmailSubject,
  data: MagicLinkEmailProps,
) =>
  sendSignInEmail(
    "magic link",
    to,
    subject,
    <MagicLinkEmail email={to} instance={instanceHost()} {...data} />,
  );

export const sendOtpEmail = (
  to: string,
  subject: EmailSubject,
  data: OtpEmailProps,
) =>
  sendSignInEmail(
    "OTP",
    to,
    subject,
    <OtpEmail email={to} instance={instanceHost()} {...data} />,
  );

export const sendPasswordResetEmail = (
  to: string,
  subject: EmailSubject,
  data: PasswordResetEmailProps,
) =>
  sendSignInEmail(
    "password reset",
    to,
    subject,
    <PasswordResetEmail email={to} instance={instanceHost()} {...data} />,
  );

export const sendWorkspaceInvitationEmail = (
  to: string,
  subject: EmailSubject,
  data: WorkspaceInvitationEmailProps,
) =>
  sendEmail(
    "workspace invitation",
    to,
    subject,
    <WorkspaceInvitationEmail instance={instanceHost()} {...data} to={to} />,
  );

export const sendNotificationEmail = (
  to: string,
  subject: EmailSubject,
  data: NotificationEmailProps,
) => sendEmail("notification", to, subject, <NotificationEmail {...data} />);

export const sendTrialReminderEmail = (
  to: string,
  subject: EmailSubject,
  data: TrialReminderEmailProps,
) =>
  sendEmail(
    "trial reminder",
    to,
    subject,
    <TrialReminderEmail email={to} {...data} />,
  );

export const sendAccountPasswordEmail = (
  to: string,
  subject: EmailSubject,
  data: AccountPasswordEmailProps,
) =>
  sendEmail(
    "account password",
    to,
    subject,
    <AccountPasswordEmail email={to} instance={instanceHost()} {...data} />,
  );

export const sendEmailVerificationEmail = (
  to: string,
  subject: EmailSubject,
  data: EmailVerificationEmailProps,
) =>
  sendEmail(
    "email verification",
    to,
    subject,
    <EmailVerificationEmail email={to} instance={instanceHost()} {...data} />,
  );

// SMTP dialogue lines can be long and occasionally contain stray control
// characters or echoed envelope data. Keep only a bounded, single-line excerpt
// so logs and API responses stay readable and never carry a full transcript.
function smtpExcerpt(value: unknown, maxLength = 300): string {
  const text =
    typeof value === "string" || typeof value === "number"
      ? String(value)
      : "";
  return text.replace(/\s+/gu, " ").trim().slice(0, maxLength);
}

function recipientCount(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

/**
 * Send the administrator's SMTP test. It throws the SMTP error itself so the
 * caller can tell the administrator what went wrong, and reports what the
 * mail server actually said: the acceptance line, the generated message ID,
 * the recipient verdicts, and how long the transaction took. Acceptance by
 * the relay still does not prove final delivery; the message ID lets an
 * administrator trace the message in the relay's own logs.
 */
export const sendTestEmail = async (
  to: string,
  subject: EmailSubject,
  data: Omit<TestEmailProps, "email" | "instance">,
): Promise<TestEmailResult> => {
  const delivery = await loadSmtpDelivery();
  if (!delivery) return { success: false, reason: "SMTP_NOT_CONFIGURED" };

  const email = await message(
    delivery.from,
    to,
    subject,
    <TestEmail email={to} instance={instanceHost()} {...data} />,
  );
  const testTransport = nodemailer.createTransport({
    ...delivery.transport,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 10_000,
  });
  const startedAt = Date.now();
  try {
    const info = await testTransport.sendMail(email);
    const accepted = recipientCount(info?.accepted);
    const rejected = recipientCount(info?.rejected);
    if (accepted === 0 || rejected > 0) {
      // A relay that refuses the only recipient has not delivered anything,
      // even when nodemailer resolves instead of throwing.
      throw Object.assign(
        new Error("The SMTP server rejected the test email recipient"),
        { code: "EENVELOPE" },
      );
    }
    return {
      success: true,
      messageId: smtpExcerpt(info?.messageId, 255),
      response: smtpExcerpt(info?.response),
      acceptedRecipients: accepted,
      rejectedRecipients: rejected,
      elapsedMs: Date.now() - startedAt,
    };
  } finally {
    testTransport.close();
  }
};
