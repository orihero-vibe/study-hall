import sgMail from '@sendgrid/mail';

const isDev = !process.env.SENDGRID_API_KEY;

if (!isDev) {
  sgMail.setApiKey(process.env.SENDGRID_API_KEY!);
}

const FROM_EMAIL = process.env.FROM_EMAIL ?? 'noreply@studyhall.app';
const APP_BASE_URL = process.env.APP_BASE_URL ?? 'http://localhost:3000';

/**
 * Send an approval notification email to a tutor.
 * In dev mode (no SendGrid API key), logs to console instead.
 */
export async function sendTutorApprovalEmail(email: string): Promise<void> {
  if (isDev) {
    console.log(`[sendgrid:dev] Tutor approval email for: ${email}`);
    return;
  }

  await sgMail.send({
    to: email,
    from: FROM_EMAIL,
    subject: 'Your StudyHall tutor application has been approved!',
    text: 'Congratulations! Your StudyHall tutor application has been approved. You can now appear in search results and accept bookings.',
    html: `
      <p>Congratulations!</p>
      <p>Your StudyHall tutor application has been approved. You can now appear in search results and accept bookings.</p>
    `,
  });
}

/**
 * Send a rejection notification email to a tutor with the provided reason.
 * In dev mode (no SendGrid API key), logs to console instead.
 */
export async function sendTutorRejectionEmail(email: string, reason: string): Promise<void> {
  if (isDev) {
    console.log(`[sendgrid:dev] Tutor rejection email for: ${email}`);
    console.log(`[sendgrid:dev] Reason: ${reason}`);
    return;
  }

  await sgMail.send({
    to: email,
    from: FROM_EMAIL,
    subject: 'Update on your StudyHall tutor application',
    text: `Your StudyHall tutor application was not approved. Reason: ${reason}`,
    html: `
      <p>Your StudyHall tutor application was not approved.</p>
      <p><strong>Reason:</strong> ${reason}</p>
    `,
  });
}

/**
 * Send a password reset email with a reset link.
 * In dev mode (no SendGrid API key), logs the link to console instead.
 */
export async function sendPasswordResetEmail(email: string, resetToken: string): Promise<void> {
  const resetLink = `${APP_BASE_URL}/auth/reset-password?token=${resetToken}`;

  if (isDev) {
    console.log(`[sendgrid:dev] Password reset email for: ${email}`);
    console.log(`[sendgrid:dev] Reset link: ${resetLink}`);
    return;
  }

  await sgMail.send({
    to: email,
    from: FROM_EMAIL,
    subject: 'Reset your StudyHall password',
    text: `You requested a password reset. Click the link below to reset your password:\n\n${resetLink}\n\nThis link expires in 1 hour.\n\nIf you did not request this, please ignore this email.`,
    html: `
      <p>You requested a password reset for your StudyHall account.</p>
      <p><a href="${resetLink}">Reset your password</a></p>
      <p>This link expires in 1 hour.</p>
      <p>If you did not request this, please ignore this email.</p>
    `,
  });
}
