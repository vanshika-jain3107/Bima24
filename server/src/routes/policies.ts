import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { supabaseAdmin } from "../services/supabase.js";
import { policyInputSchema, Policy } from "../schemas/policy.js";
import { normalizePlate, normalizePhone, normalizeName } from "../utils/normalize.js";
import { getTodayIST, getTomorrowIST } from "../utils/dates.js";
import { addDays, format } from "date-fns";
import { toZonedTime } from "date-fns-tz";
import { IST_TIMEZONE } from "../utils/dates.js";
import { AppError } from "../middleware/errors.js";
import { generateRenewalsExcel } from "../services/excel.js";

export const policiesRouter = Router();

export function mapPolicyRow(row: Record<string, unknown>): Policy {
  return {
    id: String(row.id),
    agentId: String(row.agent_id),
    clientId: String(row.client_id),
    vehicleNumber: row.vehicle_number ? String(row.vehicle_number) : null,
    insurerName: String(row.insurer_name),
    policyType: String(row.policy_type),
    startDate: String(row.start_date),
    renewalDate: String(row.renewal_date),
    clientName: String(row.client_name),
    clientPhone: row.client_phone ? String(row.client_phone) : null,
    referenceName: row.reference_name ? String(row.reference_name) : null,
    status: row.status as Policy["status"],
    source: row.source as Policy["source"],
    auditFlags: (row.audit_flags as Policy["auditFlags"]) || [],
    notes: row.notes ? String(row.notes) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

// GET /api/policies/due — Due Tomorrow or This Week
policiesRouter.get("/due", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const agentId = req.agentId!;
    const range = req.query.range === "week" ? "week" : "tomorrow";

    let fromDate: string;
    let toDate: string;

    if (range === "tomorrow") {
      fromDate = getTomorrowIST();
      toDate = fromDate;
    } else {
      fromDate = getTodayIST();
      const zonedNow = toZonedTime(new Date(), IST_TIMEZONE);
      toDate = format(addDays(zonedNow, 7), "yyyy-MM-dd");
    }

    const { data, error } = await supabaseAdmin
      .from("policies")
      .select("*")
      .eq("agent_id", agentId)
      .eq("status", "active")
      .gte("renewal_date", fromDate)
      .lte("renewal_date", toDate)
      .order("renewal_date", { ascending: true })
      .order("client_name", { ascending: true });

    if (error) {
      return next(error);
    }

    const items = (data || []).map(mapPolicyRow);
    return res.json({
      items,
      date: fromDate,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/policies — Search & Filter List
policiesRouter.get("/", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const agentId = req.agentId!;
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const status = typeof req.query.status === "string" ? req.query.status : "";
    const from = typeof req.query.from === "string" ? req.query.from : "";
    const to = typeof req.query.to === "string" ? req.query.to : "";
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);

    let query = supabaseAdmin
      .from("policies")
      .select("*")
      .eq("agent_id", agentId)
      .order("renewal_date", { ascending: true })
      .limit(limit);

    if (status && ["active", "renewed", "lapsed", "cancelled"].includes(status)) {
      query = query.eq("status", status);
    }

    if (from) {
      query = query.gte("renewal_date", from);
    }
    if (to) {
      query = query.lte("renewal_date", to);
    }

    if (q) {
      const normalizedQ = q.toUpperCase().replace(/\s+/g, "");
      // Search across vehicle_number, client_name, client_phone
      query = query.or(
        `vehicle_number.ilike.%${normalizedQ}%,client_name.ilike.%${q}%,client_phone.ilike.%${q}%`
      );
    }

    const { data, error } = await query;
    if (error) {
      return next(error);
    }

    const items = (data || []).map(mapPolicyRow);
    return res.json({ items });
  } catch (err) {
    next(err);
  }
});

// GET /api/policies/export.xlsx — Export Filtered Policies to .xlsx
policiesRouter.get("/export.xlsx", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const agentId = req.agentId!;
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const status = typeof req.query.status === "string" ? req.query.status : "";
    const from = typeof req.query.from === "string" ? req.query.from : "";
    const to = typeof req.query.to === "string" ? req.query.to : "";
    const limit = Math.min(Math.max(Number(req.query.limit) || 200, 1), 500);

    let query = supabaseAdmin
      .from("policies")
      .select("*")
      .eq("agent_id", agentId)
      .order("renewal_date", { ascending: true })
      .limit(limit);

    if (status && ["active", "renewed", "lapsed", "cancelled"].includes(status)) {
      query = query.eq("status", status);
    }
    if (from) {
      query = query.gte("renewal_date", from);
    }
    if (to) {
      query = query.lte("renewal_date", to);
    }
    if (q) {
      const normalizedQ = q.toUpperCase().replace(/\s+/g, "");
      query = query.or(
        `vehicle_number.ilike.%${normalizedQ}%,client_name.ilike.%${q}%,client_phone.ilike.%${q}%`
      );
    }

    const { data, error } = await query;
    if (error) {
      return next(error);
    }

    const items = (data || []).map(mapPolicyRow);
    const dateStr = getTodayIST();
    const buffer = await generateRenewalsExcel(items, dateStr);

    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="Bima24_Policies_${dateStr}.xlsx"`);
    return res.send(buffer);
  } catch (err) {
    next(err);
  }
});

// POST /api/policies/batch — Batch Add Policies (idempotent via client_id)
const batchSchema = z.object({
  records: z.array(policyInputSchema).min(1).max(50),
  acceptedWarnings: z.array(z.array(z.string())).optional(),
});

policiesRouter.post("/batch", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const agentId = req.agentId!;
    const body = batchSchema.parse(req.body);

    const rowsToUpsert = body.records.map((rec, index) => {
      const accepted = (body.acceptedWarnings && body.acceptedWarnings[index]) || [];
      return {
        agent_id: agentId,
        client_id: rec.clientId,
        vehicle_number: normalizePlate(rec.vehicleNumber),
        insurer_name: rec.insurerName.trim(),
        policy_type: rec.policyType.trim(),
        start_date: rec.startDate,
        renewal_date: rec.renewalDate,
        client_name: normalizeName(rec.clientName),
        client_phone: normalizePhone(rec.clientPhone),
        reference_name: rec.referenceName ? rec.referenceName.trim() : null,
        status: "active",
        source: rec.source,
        audit_flags: accepted,
        notes: rec.notes ? rec.notes.trim() : null,
      };
    });

    // Check for duplicate active vehicles for this agent
    for (const row of rowsToUpsert) {
      if (row.vehicle_number) {
        const { data: existing } = await supabaseAdmin
          .from("policies")
          .select("id, client_id, client_name")
          .eq("agent_id", agentId)
          .eq("vehicle_number", row.vehicle_number)
          .eq("status", "active")
          .neq("client_id", row.client_id)
          .limit(1);

        if (existing && existing.length > 0) {
          throw new AppError({
            code: "DUPLICATE_ACTIVE_VEHICLE",
            statusCode: 409,
            message: `Active policy already exists for vehicle ${row.vehicle_number} (${existing[0].client_name})`,
            details: {
              existingId: existing[0].id,
              existingClient: existing[0].client_name,
              vehicleNumber: row.vehicle_number,
            },
          });
        }
      }
    }

    const { data, error } = await supabaseAdmin
      .from("policies")
      .upsert(rowsToUpsert, { onConflict: "agent_id,client_id" })
      .select("*");

    if (error) {
      return next(error);
    }

    const created = (data || []).map(mapPolicyRow);
    return res.status(201).json({ created });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/policies/:id — Update Policy
const updatePolicySchema = policyInputSchema.partial();

policiesRouter.patch("/:id", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const agentId = req.agentId!;
    const id = req.params.id;
    const body = updatePolicySchema.parse(req.body);

    const updatePayload: Record<string, unknown> = {};
    if (body.vehicleNumber !== undefined) updatePayload.vehicle_number = normalizePlate(body.vehicleNumber);
    if (body.insurerName !== undefined) updatePayload.insurer_name = body.insurerName.trim();
    if (body.policyType !== undefined) updatePayload.policy_type = body.policyType.trim();
    if (body.startDate !== undefined) updatePayload.start_date = body.startDate;
    if (body.renewalDate !== undefined) updatePayload.renewal_date = body.renewalDate;
    if (body.clientName !== undefined) updatePayload.client_name = normalizeName(body.clientName);
    if (body.clientPhone !== undefined) updatePayload.client_phone = normalizePhone(body.clientPhone);
    if (body.referenceName !== undefined) updatePayload.reference_name = body.referenceName ? body.referenceName.trim() : null;
    if (body.notes !== undefined) updatePayload.notes = body.notes ? body.notes.trim() : null;

    const { data, error } = await supabaseAdmin
      .from("policies")
      .update(updatePayload)
      .eq("id", id)
      .eq("agent_id", agentId)
      .select("*")
      .single();

    if (error) {
      return next(error);
    }

    return res.json(mapPolicyRow(data));
  } catch (err) {
    next(err);
  }
});

// POST /api/policies/:id/renew — Mark old renewed, create new active policy
const renewSchema = z.object({
  newStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  newRenewalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  newClientId: z.string().uuid(),
});

policiesRouter.post("/:id/renew", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const agentId = req.agentId!;
    const id = req.params.id;
    const body = renewSchema.parse(req.body);

    // Fetch old policy
    const { data: oldRow, error: fetchErr } = await supabaseAdmin
      .from("policies")
      .select("*")
      .eq("id", id)
      .eq("agent_id", agentId)
      .single();

    if (fetchErr || !oldRow) {
      throw new AppError({
        code: "NOT_FOUND",
        statusCode: 404,
        message: "Policy not found",
      });
    }

    // Mark old as renewed
    const { data: updatedOld, error: updateErr } = await supabaseAdmin
      .from("policies")
      .update({ status: "renewed" })
      .eq("id", id)
      .eq("agent_id", agentId)
      .select("*")
      .single();

    if (updateErr) {
      return next(updateErr);
    }

    // Create new active policy
    const newPolicyData = {
      agent_id: agentId,
      client_id: body.newClientId,
      vehicle_number: oldRow.vehicle_number,
      insurer_name: oldRow.insurer_name,
      policy_type: oldRow.policy_type,
      start_date: body.newStartDate,
      renewal_date: body.newRenewalDate,
      client_name: oldRow.client_name,
      client_phone: oldRow.client_phone,
      reference_name: oldRow.reference_name,
      status: "active",
      source: "manual",
      notes: oldRow.notes,
    };

    const { data: createdNew, error: insertErr } = await supabaseAdmin
      .from("policies")
      .insert(newPolicyData)
      .select("*")
      .single();

    if (insertErr) {
      return next(insertErr);
    }

    return res.json({
      old: mapPolicyRow(updatedOld),
      new: mapPolicyRow(createdNew),
    });
  } catch (err) {
    next(err);
  }
});
