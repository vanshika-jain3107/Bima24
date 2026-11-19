import { describe, it, expect, vi } from "vitest";
import request from "supertest";
import { app } from "./index.js";
import { supabaseAdmin } from "./services/supabase.js";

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
    vi.spyOn(supabaseAdmin, "from").mockReturnValue({
      select: vi.fn().mockResolvedValue({ data: [], error: null }),
    } as any);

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

  describe("POST /api/extract validation & security", () => {
    it("rejects unauthenticated requests with 401", async () => {
      const res = await request(app).post("/api/extract");
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHORIZED");
    });

    it("rejects unsupported MIME types with 415", async () => {
      vi.spyOn(supabaseAdmin.auth, "getUser").mockResolvedValueOnce({
        data: { user: { id: "test-agent-id" } as any },
        error: null,
      });

      const res = await request(app)
        .post("/api/extract")
        .set("Authorization", "Bearer valid-mock-token")
        .attach("file", Buffer.from("hello world text file"), {
          filename: "test.txt",
          contentType: "text/plain",
        });

      expect(res.status).toBe(415);
      expect(res.body.error.code).toBe("UNSUPPORTED_TYPE");
    });

    it("rejects when no file is uploaded with 400", async () => {
      vi.spyOn(supabaseAdmin.auth, "getUser").mockResolvedValueOnce({
        data: { user: { id: "test-agent-id" } as any },
        error: null,
      });

      const res = await request(app)
        .post("/api/extract")
        .set("Authorization", "Bearer valid-mock-token");

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
    });
  });
});
