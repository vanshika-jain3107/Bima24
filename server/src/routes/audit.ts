import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { supabaseAdmin } from "../services/supabase.js";
import { auditRecord, ActiveVehicleRecord } from "../auditor/audit.js";

export const auditRouter = Router();

const auditRequestSchema = z.object({
  records: z.array(z.record(z.unknown())).min(1).max(50),
});

auditRouter.post("/", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const agentId = req.agentId!;
    const body = auditRequestSchema.parse(req.body);

    // Fetch existing active vehicles for duplicate detection
    const { data: activeRows } = await supabaseAdmin
      .from("policies")
      .select("vehicle_number, client_name, client_id, id")
      .eq("agent_id", agentId)
      .eq("status", "active")
      .not("vehicle_number", "is", null);

    const activeVehicles: ActiveVehicleRecord[] = (activeRows || []).map((row) => ({
      vehicleNumber: String(row.vehicle_number),
      clientName: String(row.client_name),
      clientId: row.client_id ? String(row.client_id) : undefined,
      policyId: String(row.id),
    }));

    const results = body.records.map((rec) => {
      const issues = auditRecord(rec, { activeVehicles });
      return { issues };
    });

    return res.json({ results });
  } catch (err) {
    next(err);
    return;
  }
});
