import { newSetupId, type Setup } from "../setups";
import type { Venue, VenueSetup } from "./types";
import { GUEST_OWNER } from "./types";

/**
 * The old one-record Setup becomes one venue holding one setup, every field kept. The venue keeps
 * the old id so services already filed under `setupId` still find their way; the setup gets the
 * same id for the same reason. Nothing is dropped.
 */
export function splitSetup(old: Setup, ownerId = GUEST_OWNER): { venue: Venue; setup: VenueSetup } {
  return {
    venue: { id: old.id, ownerId, name: old.name, kind: old.venue, mainWord: old.mainWord, room: old.room, calibration: old.calibration, createdAt: old.createdAt, updatedAt: old.updatedAt },
    setup: { id: old.id, venueId: old.id, name: old.name, configured: old.configured, inputs: old.inputs, mixer: old.mixer, balance: old.balance, createdAt: old.createdAt, updatedAt: old.updatedAt },
  };
}

/** The shape every existing screen still reads: venue and setup put back together. */
export function composeSetup(venue: Venue, setup: VenueSetup): Setup {
  return {
    id: setup.id,
    name: setup.name,
    venue: venue.kind,
    mainWord: venue.mainWord,
    createdAt: setup.createdAt,
    updatedAt: Math.max(setup.updatedAt, venue.updatedAt),
    configured: setup.configured,
    inputs: setup.inputs,
    mixer: setup.mixer,
    room: venue.room,
    calibration: venue.calibration,
    balance: setup.balance,
  };
}

/** Writes a screen's edited Setup back into its venue and setup halves. */
export function applyComposed(venue: Venue, setup: VenueSetup, edited: Setup, now = Date.now()): { venue: Venue; setup: VenueSetup } {
  return {
    venue: { ...venue, kind: edited.venue, mainWord: edited.mainWord, room: edited.room, calibration: edited.calibration, updatedAt: now },
    setup: { ...setup, name: edited.name, configured: edited.configured, inputs: edited.inputs, mixer: edited.mixer, balance: edited.balance, updatedAt: now },
  };
}

export function newSetupIdFor(now = Date.now()): string {
  return newSetupId(now);
}
