import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { supabaseAdmin } from "../services/supabase.js";
import { normalizePhone } from "../utils/normalize.js";

export const profileRouter = Router();

const updateProfileSchema = z
  .object({
    displayName: z.string().max(80).optional(),
    whatsappNumber: z.string().regex(/^[6-9][0-9]{9}$/).nullable().optional(),
    language: z.enum(["hi", "hinglish", "en"]).optional(),
    alertTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  })
  .strict();

profileRouter.get("/", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const agentId = req.agentId!;
    const { data, error } = await supabaseAdmin
      .from("profiles")
      .select("agent_id, display_name, whatsapp_number, language, alert_time, created_at")
      .eq("agent_id", agentId)
      .single();

    if (error && error.code === "PGRST116") {
      // Profile row might not exist yet if user was created before trigger
      const { data: newProfile, error: insertError } = await supabaseAdmin
        .from("profiles")
        .insert({ agent_id: agentId })
        .select()
        .single();

      if (insertError) {
        return next(insertError);
      }

      return res.json({
        agentId: newProfile.agent_id,
        displayName: newProfile.display_name,
        whatsappNumber: newProfile.whatsapp_number,
        language: newProfile.language,
        alertTime: newProfile.alert_time,
        createdAt: newProfile.created_at,
      });
    }

    if (error) {
      return next(error);
    }

    return res.json({
      agentId: data.agent_id,
      displayName: data.display_name,
      whatsappNumber: data.whatsapp_number,
      language: data.language,
      alertTime: data.alert_time,
      createdAt: data.created_at,
    });
  } catch (err) {
    next(err);
  }
});

profileRouter.patch("/", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const agentId = req.agentId!;
    const body = updateProfileSchema.parse(req.body);

    const updatePayload: Record<string, unknown> = {};
    if (body.displayName !== undefined) updatePayload.display_name = body.displayName.trim();
    if (body.whatsappNumber !== undefined) updatePayload.whatsapp_number = normalizePhone(body.whatsappNumber);
    if (body.language !== undefined) updatePayload.language = body.language;
    if (body.alertTime !== undefined) updatePayload.alert_time = body.alertTime;

    const { data, error } = await supabaseAdmin
      .from("profiles")
      .update(updatePayload)
      .eq("agent_id", agentId)
      .select("agent_id, display_name, whatsapp_number, language, alert_time, created_at")
      .single();

    if (error) {
      return next(error);
    }

    return res.json({
      agentId: data.agent_id,
      displayName: data.display_name,
      whatsappNumber: data.whatsapp_number,
      language: data.language,
      alertTime: data.alert_time,
      createdAt: data.created_at,
    });
  } catch (err) {
    next(err);
  }
});
