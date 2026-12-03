import type { Env } from "../auth";

export interface EmailSendResult {
  sent: boolean;
  deliveryMode: "resend" | "manual_link";
  error?: string;
}

export async function sendEmailIfConfigured(
  env: Env,
  params: { to: string; subject: string; html: string },
): Promise<EmailSendResult> {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    return {
      sent: false,
      deliveryMode: "manual_link",
    };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: params.to,
        subject: params.subject,
        html: params.html,
      }),
    });

    if (!res.ok) {
      return {
        sent: false,
        deliveryMode: "manual_link",
        error: `Falha ao enviar e-mail (${res.status})`,
      };
    }

    return {
      sent: true,
      deliveryMode: "resend",
    };
  } catch {
    return {
      sent: false,
      deliveryMode: "manual_link",
      error: "Erro de rede ao tentar enviar e-mail.",
    };
  }
}
