import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "./index.js";

describe("Server Core Routes", () => {
  it("GET /health returns 200 { ok: true }", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it("POST /internal/cron/daily-report rejects without secret", async () => {
    const res = await request(app).post("/internal/cron/daily-report");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("POST /internal/cron/daily-report accepts valid secret", async () => {
    const res = await request(app)
      .post("/internal/cron/daily-report")
      .set("x-cron-secret", process.env.CRON_SECRET || "test-cron-secret");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
  });

  it("GET /api/policies requires auth token", async () => {
    const res = await request(app).get("/api/policies");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });
});
