/**
 * Commercial validation and retry policy (owner policy, 2026-12-05): the
 * transient classifier that decides whether a reconciliation earns its single
 * automatic retry.
 */
import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import {
  MAX_RECONCILIATION_ATTEMPTS,
  TRANSIENT_RECONCILIATION_ERROR_CODES,
  isTransientCommunicationFailure,
} from "../src/server/marketplace/commercial-policy-reconciliation-service";
import { CommercialPolicyPersistenceFailureError } from "../src/server/marketplace/commercial-policy-errors";
import { ListingPersistenceFailureError } from "../src/server/marketplace/listing-errors";

const known = (code: string, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError("x", { code, clientVersion: Prisma.prismaVersion.client, ...(meta ? { meta } : {}) });

describe("reconciliation retry policy", () => {
  it("allows the first attempt and exactly one retry, only for communication failures", () => {
    expect(MAX_RECONCILIATION_ATTEMPTS).toBe(2);
    expect([...TRANSIENT_RECONCILIATION_ERROR_CODES].sort()).toEqual(["LISTING_EVALUATION_FAILED", "SWEEP_FAILED"]);
  });

  it("classifies lost, timed-out and conflicting database exchanges as transient, also when wrapped", () => {
    for (const code of ["P1001", "P1002", "P1008", "P1017", "P2024", "P2028", "P2034"]) {
      expect(isTransientCommunicationFailure(known(code))).toBe(true);
    }
    expect(isTransientCommunicationFailure(known("P2010", { code: "1213" }))).toBe(true);
    expect(isTransientCommunicationFailure(known("P2010", { code: "1205" }))).toBe(true);
    expect(isTransientCommunicationFailure(new Prisma.PrismaClientInitializationError("down", Prisma.prismaVersion.client))).toBe(true);
    expect(isTransientCommunicationFailure(new ListingPersistenceFailureError("stage", known("P1017")))).toBe(true);
    expect(isTransientCommunicationFailure(new CommercialPolicyPersistenceFailureError("stage", known("P2034")))).toBe(true);
  });

  it("never retries schema, constraint, business-rule or unclassified failures", () => {
    for (const error of [
      known("P2022"),
      known("P2002"),
      known("P2010", { code: "3819" }),
      new Prisma.PrismaClientUnknownRequestError("?", { clientVersion: Prisma.prismaVersion.client }),
      new ListingPersistenceFailureError("stage", known("P2003")),
      new TypeError("unexpected"),
      new Error("connection reset"),
      "string",
      null,
    ]) {
      expect(isTransientCommunicationFailure(error)).toBe(false);
    }
  });
});
