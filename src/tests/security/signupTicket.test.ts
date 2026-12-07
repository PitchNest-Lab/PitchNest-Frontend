import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetSignupTicket, getSignupTicket, rememberSignupTicket } from "../../lib/authStorage";

// The ticket signup returns lets verification keep the password typed in this
// browser. It must survive a new tab (localStorage), expire with the emailed
// code, and never store anything that is not a ticket.
const TICKET = "a".repeat(64);

afterEach(() => {
  forgetSignupTicket();
  vi.useRealTimers();
});

describe("signup ticket storage", () => {
  it("keeps a well-formed ticket until it is used", () => {
    rememberSignupTicket(TICKET);
    expect(getSignupTicket()).toBe(TICKET);
    forgetSignupTicket();
    expect(getSignupTicket()).toBeNull();
  });

  it("ignores anything that is not a 64-character hex ticket", () => {
    rememberSignupTicket("not-a-ticket");
    rememberSignupTicket(undefined);
    expect(getSignupTicket()).toBeNull();
  });

  it("expires after 24 hours, like the emailed code and link", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T10:00:00Z"));
    rememberSignupTicket(TICKET);
    vi.setSystemTime(new Date("2026-12-08T10:00:01Z"));
    expect(getSignupTicket()).toBeNull();
  });
});
