import { env } from "../config/env.js";
import { logger } from "../utils/logger.js";
import { formatDisplayDate } from "../utils/dates.js";

export interface SendReportParams {
  recipientPhone: string;
  agentName: string;
  policyCount: number;
  targetDate: string;
  excelBuffer: Buffer;
  fileName?: string;
}

export interface WhatsAppSendResult {
  messageId: string;
  mediaId: string;
  simulated?: boolean;
}

export function formatIndianPhoneNumber(phone: string): string {
  const digitsOnly = phone.replace(/\D/g, "");
  if (digitsOnly.length === 10) {
    return `91${digitsOnly}`;
  }
  if (digitsOnly.length === 12 && digitsOnly.startsWith("91")) {
    return digitsOnly;
  }
  return digitsOnly;
}

export class WhatsAppService {
  private readonly apiUrl = "https://graph.facebook.com/v21.0";

  /**
   * Upload an Excel document buffer to WhatsApp Cloud API Media endpoint.
   * Returns media ID.
   */
  async uploadMedia(buffer: Buffer, fileName: string): Promise<string> {
    if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID) {
      logger.info({ fileName, size: buffer.length }, "Simulating WhatsApp media upload (credentials not configured)");
      return `mock_media_${Date.now()}`;
    }

    const formData = new FormData();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    formData.append("file", blob, fileName);
    formData.append("messaging_product", "whatsapp");
    formData.append("type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

    const endpoint = `${this.apiUrl}/${env.WHATSAPP_PHONE_NUMBER_ID}/media`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
      },
      body: formData,
    });

    if (!res.ok) {
      const errText = await res.text();
      logger.error({ status: res.status, errText }, "WhatsApp media upload failed");
      throw new Error(`WhatsApp media upload failed: ${res.status} ${errText}`);
    }

    const data = (await res.json()) as { id: string };
    return data.id;
  }

  /**
   * Send pre-approved template message with document header containing the .xlsx report.
   * Required by Meta Cloud API for business-initiated notifications outside 24h window.
   */
  async sendReportTemplate(
    recipientPhone: string,
    mediaId: string,
    fileName: string,
    agentName: string,
    policyCount: number,
    targetDate: string
  ): Promise<WhatsAppSendResult> {
    const formattedTo = formatIndianPhoneNumber(recipientPhone);

    if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID) {
      const mockId = `wamid.mock_${Date.now()}`;
      logger.info(
        { recipient: formattedTo, policyCount, targetDate },
        "Simulating WhatsApp template message delivery (credentials not configured)"
      );
      return { messageId: mockId, mediaId, simulated: true };
    }

    const displayDate = formatDisplayDate(targetDate);
    const payload = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: formattedTo,
      type: "template",
      template: {
        name: env.WHATSAPP_TEMPLATE_NAME,
        language: {
          code: env.WHATSAPP_TEMPLATE_LANG,
        },
        components: [
          {
            type: "header",
            parameters: [
              {
                type: "document",
                document: {
                  id: mediaId,
                  filename: fileName,
                },
              },
            ],
          },
          {
            type: "body",
            parameters: [
              { type: "text", text: agentName || "Agent" },
              { type: "text", text: String(policyCount) },
              { type: "text", text: displayDate },
            ],
          },
        ],
      },
    };

    const endpoint = `${this.apiUrl}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errText = await res.text();
      logger.error({ status: res.status, errText }, "WhatsApp template message failed");
      throw new Error(`WhatsApp send message failed: ${res.status} ${errText}`);
    }

    const data = (await res.json()) as { messages?: Array<{ id: string }> };
    const messageId = data.messages?.[0]?.id || `wamid_${Date.now()}`;
    return { messageId, mediaId };
  }

  /**
   * Helper that uploads media and dispatches template in one call.
   */
  async sendDailyReportWithExcel(params: SendReportParams): Promise<WhatsAppSendResult> {
    const fileName = params.fileName || `Renewals_${params.targetDate}.xlsx`;
    const mediaId = await this.uploadMedia(params.excelBuffer, fileName);
    return this.sendReportTemplate(
      params.recipientPhone,
      mediaId,
      fileName,
      params.agentName,
      params.policyCount,
      params.targetDate
    );
  }
}

export const whatsappService = new WhatsAppService();
