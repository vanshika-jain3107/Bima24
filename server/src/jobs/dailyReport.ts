import { supabaseAdmin } from "../services/supabase.js";
import { generateRenewalsExcel } from "../services/excel.js";
import { whatsappService } from "../services/whatsapp.js";
import { getTomorrowIST } from "../utils/dates.js";
import { logger } from "../utils/logger.js";
import { Policy } from "../schemas/policy.js";

export interface DailyReportSummary {
  targetDate: string;
  totalAgents: number;
  processed: number;
  sent: number;
  skipped: number;
  failed: number;
}

export interface ProfileRecord {
  agent_id: string;
  display_name: string;
  whatsapp_number: string | null;
  language: string;
  alert_time: string;
}

/**
 * Idempotent daily report runner.
 * Generates and delivers the 9:00 AM WhatsApp .xlsx renewal report for tomorrow's due policies.
 * Uses report_log table for strict idempotency (checks sent/skipped_empty before dispatch).
 */
export async function runDailyReport(targetDate?: string): Promise<DailyReportSummary> {
  const dateToRun = targetDate || getTomorrowIST();
  logger.info({ targetDate: dateToRun }, "Starting daily renewal report job");

  const summary: DailyReportSummary = {
    targetDate: dateToRun,
    totalAgents: 0,
    processed: 0,
    sent: 0,
    skipped: 0,
    failed: 0,
  };

  try {
    // 1. Fetch all agent profiles
    const { data: profiles, error: profileErr } = await supabaseAdmin
      .from("profiles")
      .select("agent_id, display_name, whatsapp_number, language, alert_time");

    if (profileErr) {
      logger.error({ err: profileErr }, "Failed to fetch agent profiles for daily report");
      throw new Error(`Failed to fetch agent profiles: ${profileErr.message}`);
    }

    if (!profiles || profiles.length === 0) {
      logger.info("No agent profiles found to process");
      return summary;
    }

    summary.totalAgents = profiles.length;

    // 2. Process each agent
    for (const profile of profiles as ProfileRecord[]) {
      summary.processed++;
      const agentId = profile.agent_id;
      const agentName = profile.display_name || "Agent";

      // Skip agents without WhatsApp number configured
      if (!profile.whatsapp_number) {
        logger.info({ agentId }, "Skipping agent: no WhatsApp number configured");
        summary.skipped++;
        continue;
      }

      // 3. Idempotency check: has this report already been sent or skipped for today?
      const { data: existingLog, error: logFetchErr } = await supabaseAdmin
        .from("report_log")
        .select("id, status, error_code")
        .eq("agent_id", agentId)
        .eq("report_date", dateToRun)
        .maybeSingle();

      if (logFetchErr) {
        logger.warn({ agentId, err: logFetchErr }, "Error checking report_log; continuing");
      }

      if (existingLog && (existingLog.status === "sent" || existingLog.status === "skipped_empty")) {
        logger.info(
          { agentId, targetDate: dateToRun, status: existingLog.status },
          "Report already processed for agent; skipping (idempotent guard)"
        );
        summary.skipped++;
        continue;
      }

      // 4. Query active policies due tomorrow
      const { data: rawPolicies, error: policiesErr } = await supabaseAdmin
        .from("policies")
        .select("*")
        .eq("agent_id", agentId)
        .eq("status", "active")
        .eq("renewal_date", dateToRun);

      if (policiesErr) {
        logger.error({ agentId, err: policiesErr }, "Error querying policies for agent report");
        summary.failed++;
        continue;
      }

      const policies = (rawPolicies || []).map((p: Record<string, unknown>) => ({
        id: String(p.id),
        agentId: String(p.agent_id),
        clientId: String(p.client_id),
        vehicleNumber: p.vehicle_number ? String(p.vehicle_number) : null,
        insurerName: String(p.insurer_name),
        policyType: String(p.policy_type),
        startDate: String(p.start_date),
        renewalDate: String(p.renewal_date),
        clientName: String(p.client_name),
        clientPhone: p.client_phone ? String(p.client_phone) : null,
        referenceName: p.reference_name ? String(p.reference_name) : null,
        status: p.status as Policy["status"],
        source: (p.source || "manual") as Policy["source"],
        auditFlags: (p.audit_flags || []) as Policy["auditFlags"],
        notes: p.notes ? String(p.notes) : null,
        createdAt: String(p.created_at),
        updatedAt: String(p.updated_at),
      })) as Policy[];

      // 5. If no policies due, log skipped_empty
      if (policies.length === 0) {
        logger.info({ agentId, targetDate: dateToRun }, "No active policies due for agent; marking skipped_empty");
        await supabaseAdmin.from("report_log").upsert(
          {
            agent_id: agentId,
            report_date: dateToRun,
            policy_count: 0,
            status: "skipped_empty",
            error_code: null,
          },
          { onConflict: "agent_id,report_date" }
        );
        summary.skipped++;
        continue;
      }

      // 6. Generate Excel & Dispatch via WhatsApp
      try {
        logger.info(
          { agentId, policyCount: policies.length, targetDate: dateToRun },
          "Generating Excel and dispatching WhatsApp report"
        );

        const excelBuffer = await generateRenewalsExcel(policies, dateToRun, agentName);
        const fileName = `Renewals_${dateToRun}.xlsx`;

        const waResult = await whatsappService.sendDailyReportWithExcel({
          recipientPhone: profile.whatsapp_number,
          agentName,
          policyCount: policies.length,
          targetDate: dateToRun,
          excelBuffer,
          fileName,
        });

        // 7. Update report_log with success
        await supabaseAdmin.from("report_log").upsert(
          {
            agent_id: agentId,
            report_date: dateToRun,
            policy_count: policies.length,
            status: "sent",
            wa_message_id: waResult.messageId,
            error_code: null,
          },
          { onConflict: "agent_id,report_date" }
        );

        logger.info(
          { agentId, targetDate: dateToRun, messageId: waResult.messageId },
          "Daily WhatsApp report sent successfully"
        );
        summary.sent++;
      } catch (sendErr: unknown) {
        const errorMsg = sendErr instanceof Error ? sendErr.message : "Unknown WhatsApp error";
        logger.error({ agentId, targetDate: dateToRun, errorMsg }, "Failed to send WhatsApp report");

        await supabaseAdmin.from("report_log").upsert(
          {
            agent_id: agentId,
            report_date: dateToRun,
            policy_count: policies.length,
            status: "failed",
            error_code: errorMsg.substring(0, 200),
          },
          { onConflict: "agent_id,report_date" }
        );

        summary.failed++;
      }
    }

    logger.info(summary, "Daily report run completed");
    return summary;
  } catch (err) {
    logger.error({ err }, "Fatal error executing daily report job");
    throw err;
  }
}
