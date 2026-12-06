import { apiClient } from './client';
import { ensurePlanningReady } from './warmup';

/**
 * Gate for every authenticated Planning request.
 *
 * Planning validates each JWT by calling Core (`auth-status`, 3s timeout) and
 * answers 401 when Core does not reply in time. The app treats a 401 as an
 * expired session (clears the token and logs out), so a request sent while Core
 * or Planning is still waking up on Render would log the user out. Requests
 * therefore run only after both services are known to be reachable; otherwise
 * nothing is sent and a `PlanningUnavailableError` is thrown instead (no HTTP
 * status, so the session is left untouched).
 */

export const PLANNING_UNAVAILABLE_MESSAGE =
  'Máy chủ lộ trình đang khởi động hoặc chưa phản hồi. Vui lòng thử lại sau ít phút.';

export class PlanningUnavailableError extends Error {
  readonly code = 'PLANNING_UNAVAILABLE';

  constructor() {
    super(PLANNING_UNAVAILABLE_MESSAGE);
    this.name = 'PlanningUnavailableError';
  }
}

export function isPlanningUnavailableError(error: unknown): error is PlanningUnavailableError {
  return error instanceof PlanningUnavailableError;
}

/** Runs `request` only when Core and Planning are both reachable; never sends it otherwise. */
export async function withPlanningReady<T>(
  request: () => Promise<T>,
  options: { force?: boolean } = {},
): Promise<T> {
  const ready = await ensurePlanningReady(options);
  if (!ready) {
    throw new PlanningUnavailableError();
  }
  return request();
}

/** GET /itineraries/:id behind the readiness gate. */
export function fetchItineraryDetail<T = any>(
  id: string,
  options: { force?: boolean } = {},
): Promise<T> {
  return withPlanningReady(() => apiClient.get(`/itineraries/${id}`) as Promise<T>, options);
}
