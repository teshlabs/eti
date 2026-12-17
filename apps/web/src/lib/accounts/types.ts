import type { BalanceTemplates } from "@eti/engine";
import type { CalibrationRecord } from "../calibration";
import type { MixerRecord } from "../mixer-setup";
import type { RoomRecord } from "../room-store";
import type { InputsRecord } from "../setup";
import type { MainWord, VenueType } from "../venue";

/**
 * Account, Venue, Setup. Room and calibration describe the physical place, so they belong to the
 * venue; inputs, mixer and the balance taught in line check describe a way of using it, so they
 * belong to the setup. Every screen goes through the interfaces in ./store.ts, so choosing a real
 * database later means writing one new implementation of each and changing no screen.
 */

/** The owner of everything made without an account. */
export const GUEST_OWNER = "guest";

export type SignInMethod = "email" | "google";

export interface Account {
  id: string;
  name: string;
  /** Lower case, trimmed. Unique per device. */
  email: string;
  method: SignInMethod;
  /** Only for email accounts. Never the password itself. */
  password: PasswordHash | null;
  createdAt: number;
}

export interface PasswordHash {
  algorithm: "PBKDF2-SHA256";
  iterations: number;
  /** Base64. */
  salt: string;
  /** Base64. */
  hash: string;
}

export interface Venue {
  id: string;
  /** An account id, or GUEST_OWNER. */
  ownerId: string;
  name: string;
  kind: VenueType;
  mainWord: MainWord;
  room: RoomRecord | null;
  calibration: CalibrationRecord | null;
  createdAt: number;
  updatedAt: number;
}

export interface VenueSetup {
  id: string;
  venueId: string;
  name: string;
  configured: boolean;
  inputs: InputsRecord;
  mixer: MixerRecord;
  balance: BalanceTemplates | null;
  createdAt: number;
  updatedAt: number;
}

/** What was open last, so a returning volunteer lands on Home for it with nothing in between. */
export interface Pointer {
  venueId: string;
  setupId: string;
}

export type AuthErrorCode = "email-taken" | "bad-email" | "weak-password" | "bad-name" | "wrong-credentials" | "no-account" | "google-unavailable" | "google-rejected" | "storage" | "offline" | "too-many" | "reset-expired" | "no-server";

export class AuthError extends Error {
  constructor(
    readonly code: AuthErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AuthError";
  }
}
