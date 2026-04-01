/**
 * Checkr sandbox integration service.
 * All HTTP calls use the native fetch API (Node 18+).
 */

const CHECKR_BASE_URL = 'https://api.checkr.com/v1';

const isDev =
  !process.env.CHECKR_API_KEY || process.env.NODE_ENV === 'test';

interface CheckrCandidate {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
}

interface CheckrInvitation {
  id: string;
  status: string;
  report_id: string | null;
}

interface CheckrReport {
  id: string;
  status: string; // 'pending' | 'clear' | 'consider' | 'suspended'
  result: string | null;
}

function authHeader(): string {
  const token = Buffer.from(`${process.env.CHECKR_API_KEY}:`).toString('base64');
  return `Basic ${token}`;
}

/**
 * Create a Checkr candidate.
 */
export async function createCandidate(data: {
  first_name: string;
  last_name: string;
  email: string;
  dob?: string;
  ssn?: string;
}): Promise<CheckrCandidate> {
  if (isDev) {
    return {
      id: `mock_candidate_${Date.now()}`,
      first_name: data.first_name,
      last_name: data.last_name,
      email: data.email,
    };
  }

  const response = await fetch(`${CHECKR_BASE_URL}/candidates`, {
    method: 'POST',
    headers: {
      Authorization: authHeader(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Checkr createCandidate failed (${response.status}): ${body}`);
  }

  return response.json() as Promise<CheckrCandidate>;
}

/**
 * Create a background check invitation for a candidate.
 * Uses the 'tasker_standard' package (Checkr sandbox default).
 */
export async function createBackgroundCheck(candidateId: string): Promise<CheckrInvitation> {
  if (isDev) {
    return {
      id: `mock_invitation_${Date.now()}`,
      status: 'pending',
      report_id: `mock_report_${Date.now()}`,
    };
  }

  const response = await fetch(`${CHECKR_BASE_URL}/invitations`, {
    method: 'POST',
    headers: {
      Authorization: authHeader(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      candidate_id: candidateId,
      package: 'tasker_standard',
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Checkr createBackgroundCheck failed (${response.status}): ${body}`);
  }

  return response.json() as Promise<CheckrInvitation>;
}

/**
 * Fetch report status from Checkr.
 */
export async function getReport(reportId: string): Promise<CheckrReport> {
  if (isDev) {
    return {
      id: reportId,
      status: 'clear',
      result: 'clear',
    };
  }

  const response = await fetch(`${CHECKR_BASE_URL}/reports/${reportId}`, {
    headers: {
      Authorization: authHeader(),
    },
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Checkr getReport failed (${response.status}): ${body}`);
  }

  return response.json() as Promise<CheckrReport>;
}
