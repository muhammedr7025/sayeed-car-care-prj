import { describe, it, expect } from "vitest";
import { PrismaClient, prisma } from "./index";

describe("@sayyed/db", () => {
  it("exports a PrismaClient constructor", () => {
    expect(typeof PrismaClient).toBe("function");
  });

  it("exports a singleton client exposing the Prisma API (no connection opened yet)", () => {
    expect(prisma).toBeDefined();
    expect(typeof prisma.$connect).toBe("function");
    expect(typeof prisma.$disconnect).toBe("function");
    expect(typeof prisma.$transaction).toBe("function");
  });
});
