import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { supabaseAdmin } from "../services/supabase.js";
import { policyInputSchema, Policy } from "../schemas/policy.js";
import { normalizePlate, normalizePhone, normalizeName } from "../utils/normalize.js";
import { getTodayIST, getTomorrowIST } from "../utils/dates.js";
import { addDays, addMonths, format, subDays, addYears } from "date-fns";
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

type DueRange = "tomorrow" | "week" | "10days" | "15days" | "1month" | "2months" | "3months";

const DUE_RANGE_END_DATE: Record<Exclude<DueRange, "tomorrow">, (now: Date) => Date> = {
  week: (now) => addDays(now, 7),
  "10days": (now) => addDays(now, 10),
  "15days": (now) => addDays(now, 15),
  "1month": (now) => addMonths(now, 1),
  "2months": (now) => addMonths(now, 2),
  "3months": (now) => addMonths(now, 3),
};

// GET /api/policies/due — Due Tomorrow (24h) or Selected Upcoming Range
policiesRouter.get("/due", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const agentId = req.agentId!;
    const rawRange = typeof req.query.range === "string" ? req.query.range : "tomorrow";
    const range: DueRange =
      rawRange in DUE_RANGE_END_DATE ? (rawRange as DueRange) : "tomorrow";

    const fromDate = getTodayIST();
    let toDate: string;

    if (range === "tomorrow") {
      toDate = getTomorrowIST();
    } else {
      const zonedNow = toZonedTime(new Date(), IST_TIMEZONE);
      toDate = format(DUE_RANGE_END_DATE[range](zonedNow), "yyyy-MM-dd");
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

      let startDate = rec.startDate;
      let renewalDate = rec.renewalDate;

      // Ensure renewal_date > start_date strictly holds for PostgreSQL constraint
      if (startDate && renewalDate) {
        if (renewalDate <= startDate) {
          const dtRenewal = new Date(renewalDate);
          if (!isNaN(dtRenewal.getTime())) {
            // Standard Indian motor/general policy: start date is 1 year prior + 1 day
            const dtStart = subDays(addYears(dtRenewal, -1), -1);
            startDate = format(dtStart, "yyyy-MM-dd");
          } else {
            const dtStart = new Date();
            startDate = format(dtStart, "yyyy-MM-dd");
            renewalDate = format(addDays(addYears(dtStart, 1), -1), "yyyy-MM-dd");
          }
        }
      } else {
        const dtStart = new Date();
        startDate = format(dtStart, "yyyy-MM-dd");
        renewalDate = format(addDays(addYears(dtStart, 1), -1), "yyyy-MM-dd");
      }

      // Sanitize phone to ensure strict match with ^[6-9][0-9]{9}$ constraint
      let cleanPhone = normalizePhone(rec.clientPhone);
      if (cleanPhone && !/^[6-9][0-9]{9}$/.test(cleanPhone)) {
        cleanPhone = null;
      }

      return {
        agent_id: agentId,
        client_id: rec.clientId,
        vehicle_number: normalizePlate(rec.vehicleNumber),
        insurer_name: (rec.insurerName || "General Insurance").trim(),
        policy_type: (rec.policyType || "Comprehensive").trim(),
        start_date: startDate,
        renewal_date: renewalDate,
        client_name: normalizeName(rec.clientName) || "Valued Client",
        client_phone: cleanPhone,
        reference_name: rec.referenceName ? rec.referenceName.trim() : null,
        status: "active",
        source: rec.source || "manual",
        audit_flags: accepted,
        notes: rec.notes ? rec.notes.trim() : null,
      };
    });

    // Deduplicate within the batch: if multiple records share the same vehicle_number,
    // only the latest record is marked active; earlier records are marked renewed to avoid unique constraint failure
    const seenPlates = new Set<string>();
    for (let i = rowsToUpsert.length - 1; i >= 0; i--) {
      const plate = rowsToUpsert[i].vehicle_number;
      if (plate) {
        if (seenPlates.has(plate)) {
          rowsToUpsert[i].status = "renewed";
        } else {
          seenPlates.add(plate);
        }
      }
    }

    // Check for duplicate active vehicles for this agent in DB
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
          // If vehicle already has an active policy for this agent, mark the previous policy
          // as 'renewed' so the new one can be saved as active without index conflict
          await supabaseAdmin
            .from("policies")
            .update({ status: "renewed" })
            .eq("id", existing[0].id);
        }
      }
    }

    const { data, error } = await supabaseAdmin
      .from("policies")
      .upsert(rowsToUpsert, { onConflict: "agent_id,client_id" })
      .select("*");

    if (error) {
      throw new AppError({
        code: "DATABASE_ERROR",
        statusCode: 400,
        message: error.message || "Failed to save policies",
        details: error.details || error.hint || error,
      });
    }

    const created = (data || []).map(mapPolicyRow);
    res.status(201).json({ created });
    return;
  } catch (err) {
    next(err);
    return;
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
