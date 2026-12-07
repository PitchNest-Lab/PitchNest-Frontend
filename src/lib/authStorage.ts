const TOKEN_KEY = "token";
const USER_KEY = "user";

function storageAvailable(storage: Storage): boolean {
  try {
    const key = "__pn_storage_check__";
    storage.setItem(key, key);
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function getAuthToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getStoredUser(): string | null {
  try {
    return sessionStorage.getItem(USER_KEY) || localStorage.getItem(USER_KEY);
  } catch {
    return null;
  }
}

/**
 * Keep ordinary sessions inside this browser tab. Only an explicit
 * "Keep me logged in" choice persists credentials after the browser closes.
 */
export function storeAuthSession(user: unknown, token: string, persistent = false): void {
  const target = persistent ? localStorage : sessionStorage;
  if (!storageAvailable(target)) throw new Error("Browser storage is unavailable");
  clearAuthSession();
  target.setItem(USER_KEY, JSON.stringify(user));
  target.setItem(TOKEN_KEY, token);
}

export function updateStoredToken(token: string): void {
  try {
    const target = localStorage.getItem(TOKEN_KEY) ? localStorage : sessionStorage;
    target.setItem(TOKEN_KEY, token);
  } catch {
    // The in-memory context retains the refreshed token for this page.
  }
}

export function updateStoredUser(user: unknown): void {
  try {
    const target = localStorage.getItem(TOKEN_KEY) ? localStorage : sessionStorage;
    target.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    // The in-memory context remains authoritative for this page.
  }
}

// The ticket signup returns to this browser. Verification sends it back so the
// password typed at signup is kept; without it the server asks the founder to
// set a password after verifying. Kept in localStorage because the emailed link
// usually opens in a new tab. Codes and links last 24 hours, so does this.
const SIGNUP_TICKET_KEY = "pn_signup_ticket";
const SIGNUP_TICKET_TTL_MS = 24 * 60 * 60 * 1000;

export function rememberSignupTicket(ticket: unknown): void {
  if (typeof ticket !== "string" || !/^[a-f0-9]{64}$/i.test(ticket)) return;
  try {
    localStorage.setItem(SIGNUP_TICKET_KEY, JSON.stringify({ ticket, at: Date.now() }));
  } catch {
    // Without storage the founder verifies and then sets a password by email.
  }
}

export function getSignupTicket(): string | null {
  try {
    const saved = JSON.parse(localStorage.getItem(SIGNUP_TICKET_KEY) || "null");
    if (!saved || typeof saved.ticket !== "string" || Date.now() - Number(saved.at) > SIGNUP_TICKET_TTL_MS) return null;
    return saved.ticket;
  } catch {
    return null;
  }
}

export function forgetSignupTicket(): void {
  try {
    localStorage.removeItem(SIGNUP_TICKET_KEY);
  } catch {}
}

export function clearAuthSession(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {}
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
  } catch {}
}
