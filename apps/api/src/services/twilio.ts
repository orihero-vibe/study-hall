import twilio from 'twilio';

const isDev = !process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN || !process.env.TWILIO_VERIFY_SERVICE_SID;

let client: ReturnType<typeof twilio> | null = null;

function getClient(): ReturnType<typeof twilio> {
  if (!client) {
    if (isDev) {
      throw new Error('Twilio not configured');
    }
    client = twilio(process.env.TWILIO_ACCOUNT_SID!, process.env.TWILIO_AUTH_TOKEN!);
  }
  return client;
}

/**
 * Send OTP to a phone number via Twilio Verify.
 * In dev mode (no Twilio credentials), logs the OTP action instead.
 */
export async function sendOtp(phone: string): Promise<void> {
  if (isDev) {
    console.log(`[twilio:dev] OTP requested for phone: ${phone}. Use code "123456" to verify.`);
    return;
  }

  const verifyServiceSid = process.env.TWILIO_VERIFY_SERVICE_SID!;
  await getClient().verify.v2
    .services(verifyServiceSid)
    .verifications.create({ to: phone, channel: 'sms' });
}

/**
 * Verify OTP code for a phone number via Twilio Verify.
 * In dev mode, accepts any "123456" as valid.
 * Returns true if the code is valid and approved.
 */
export async function verifyOtp(phone: string, code: string): Promise<boolean> {
  if (isDev) {
    console.log(`[twilio:dev] Verifying OTP for phone: ${phone}, code: ${code}`);
    return code === '123456';
  }

  const verifyServiceSid = process.env.TWILIO_VERIFY_SERVICE_SID!;
  const check = await getClient().verify.v2
    .services(verifyServiceSid)
    .verificationChecks.create({ to: phone, code });

  return check.status === 'approved';
}
