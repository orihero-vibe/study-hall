/**
 * Stripe service — wraps Stripe SDK calls used across the API.
 *
 * Payment flow (business rules):
 *  - PaymentIntent MUST be created with capture_method: 'manual'
 *  - Capture triggered ONLY by QR check-out or 2hr auto-complete
 *  - Platform fee = 15% of tutor rate, added on top, paid by parent
 *  - Tutor payout = 100% of tutor rate (never deducted)
 *  - Location payout = 5% of platform fee (only if revenue_share_type = 'split')
 */

import Stripe from 'stripe';

const stripeSecretKey = process.env.STRIPE_SECRET_KEY;

if (!stripeSecretKey) {
  console.warn('[stripe] STRIPE_SECRET_KEY not set — Stripe calls will fail at runtime');
}

// Initialise once. Use a placeholder key in development/test environments so
// the Stripe SDK can be imported without throwing — actual calls will fail at
// runtime with a 401 from Stripe (expected behaviour when no key is configured).
const stripe = new Stripe(stripeSecretKey ?? 'sk_test_placeholder_for_init_only', {
  apiVersion: '2026-03-25.dahlia',
});

export default stripe;

// ---------------------------------------------------------------------------
// PaymentIntent helpers
// ---------------------------------------------------------------------------

export interface CreatePaymentIntentParams {
  amountCents: number;
  platformFeeCents: number;
  tutorStripeAccountId: string;
  sessionId: string;
  tutorId: string;
  parentId: string;
  customerId?: string;
  paymentMethodId?: string;
}

/**
 * Create a PaymentIntent with capture_method: 'manual'.
 * NEVER change capture_method — payment MUST be authorised only at booking time.
 */
export async function createPaymentIntent(
  params: CreatePaymentIntentParams,
): Promise<Stripe.PaymentIntent> {
  return stripe.paymentIntents.create({
    amount: params.amountCents,
    currency: 'usd',
    capture_method: 'manual',
    application_fee_amount: params.platformFeeCents,
    transfer_data: { destination: params.tutorStripeAccountId },
    ...(params.customerId ? { customer: params.customerId } : {}),
    ...(params.paymentMethodId ? { payment_method: params.paymentMethodId } : {}),
    metadata: {
      session_id: params.sessionId,
      tutor_id: params.tutorId,
      parent_id: params.parentId,
    },
  });
}

/**
 * Capture an authorised PaymentIntent.
 * Call ONLY from QR check-out handler or 2hr auto-complete job.
 */
export async function capturePaymentIntent(
  stripePaymentIntentId: string,
): Promise<Stripe.PaymentIntent> {
  return stripe.paymentIntents.capture(stripePaymentIntentId);
}

/**
 * Cancel (release) a PaymentIntent authorisation.
 * Used for full refunds — parent >24hr cancellation, tutor cancellation, system auto-cancel.
 */
export async function cancelPaymentIntent(
  stripePaymentIntentId: string,
): Promise<Stripe.PaymentIntent> {
  return stripe.paymentIntents.cancel(stripePaymentIntentId);
}

/**
 * Retrieve a PaymentIntent by its Stripe ID.
 */
export async function retrievePaymentIntent(
  stripePaymentIntentId: string,
): Promise<Stripe.PaymentIntent> {
  return stripe.paymentIntents.retrieve(stripePaymentIntentId);
}

// ---------------------------------------------------------------------------
// Transfer helpers (payouts to tutors and locations)
// ---------------------------------------------------------------------------

export interface CreateTransferParams {
  amountCents: number;
  destinationAccountId: string;
  transferGroup: string;
  description?: string;
  metadata?: Record<string, string>;
}

/**
 * Create a Stripe transfer to a Connect account.
 *
 * Used for:
 *  - Weekly tutor payouts (100% of tutor_rate_cents for unpaid completed sessions)
 *  - Monthly location payouts (5% of platform_fee_cents for split revenue locations)
 */
export async function createTransfer(params: CreateTransferParams): Promise<Stripe.Transfer> {
  return stripe.transfers.create({
    amount: params.amountCents,
    currency: 'usd',
    destination: params.destinationAccountId,
    transfer_group: params.transferGroup,
    ...(params.description ? { description: params.description } : {}),
    ...(params.metadata ? { metadata: params.metadata } : {}),
  });
}

// ---------------------------------------------------------------------------
// Stripe Connect onboarding
// ---------------------------------------------------------------------------

export interface CreateConnectAccountParams {
  email: string;
  type?: Stripe.AccountCreateParams.Type;
}

/**
 * Create a Stripe Express Connect account for a tutor or location.
 */
export async function createConnectAccount(
  params: CreateConnectAccountParams,
): Promise<Stripe.Account> {
  return stripe.accounts.create({
    type: params.type ?? 'express',
    email: params.email,
    capabilities: {
      transfers: { requested: true },
    },
  });
}

/**
 * Generate an account onboarding link for a Connect account.
 */
export async function createAccountLink(
  accountId: string,
  refreshUrl: string,
  returnUrl: string,
): Promise<Stripe.AccountLink> {
  return stripe.accountLinks.create({
    account: accountId,
    refresh_url: refreshUrl,
    return_url: returnUrl,
    type: 'account_onboarding',
  });
}

/**
 * Retrieve a Connect account's current status.
 */
export async function retrieveConnectAccount(accountId: string): Promise<Stripe.Account> {
  return stripe.accounts.retrieve(accountId);
}

// ---------------------------------------------------------------------------
// Refunds
// ---------------------------------------------------------------------------

export interface CreateRefundParams {
  stripePaymentIntentId: string;
  amountCents?: number; // omit for full refund
  reason?: Stripe.RefundCreateParams.Reason;
}

/**
 * Issue a refund against an already-captured PaymentIntent.
 * For uncaptured intents, use cancelPaymentIntent() instead (release auth).
 */
export async function createRefund(params: CreateRefundParams): Promise<Stripe.Refund> {
  return stripe.refunds.create({
    payment_intent: params.stripePaymentIntentId,
    ...(params.amountCents !== undefined ? { amount: params.amountCents } : {}),
    ...(params.reason ? { reason: params.reason } : {}),
  });
}

// ---------------------------------------------------------------------------
// Webhook signature verification
// ---------------------------------------------------------------------------

/**
 * Construct and verify a Stripe webhook event from raw request body.
 * Throws if the signature is invalid.
 */
export function constructWebhookEvent(
  rawBody: Buffer,
  signature: string,
  secret: string,
): Stripe.Event {
  return stripe.webhooks.constructEvent(rawBody, signature, secret);
}
