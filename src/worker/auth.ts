import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createDb, schema } from "./db";
import { sendEmailIfConfigured } from "./services/email";

export interface Env {
  DB: D1Database;
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  TRUSTED_ORIGINS?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  ADMIN_EMAILS?: string;
  APP_NAME?: string;
  DEFAULT_TIMEZONE?: string;
}

// Registro em memória apenas para inspeção em dev/testes quando não há provedor de e-mail configurado
export const lastPasswordResetTokens = new Map<
  string,
  { url: string; token: string; createdAt: string }
>();

export function createAuth(
  env: Env,
  requestUrl?: string,
  options?: { allowInternalSignUp?: boolean },
) {
  const db = createDb(env.DB);
  const derivedOrigin = requestUrl ? new URL(requestUrl).origin : "http://localhost:5173";
  const baseURL = env.BETTER_AUTH_URL || derivedOrigin;
  const secret =
    env.BETTER_AUTH_SECRET ||
    "taimoney-dev-fallback-secret-change-in-production-32chars";

  const trustedOrigins = new Set<string>([
    baseURL,
    derivedOrigin,
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:8787",
    "http://localhost:8787",
  ]);

  if (env.TRUSTED_ORIGINS) {
    for (const origin of env.TRUSTED_ORIGINS.split(",")) {
      const trimmed = origin.trim();
      if (trimmed) trustedOrigins.add(trimmed);
    }
  }

  return betterAuth({
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema,
    }),
    secret,
    baseURL,
    trustedOrigins: Array.from(trustedOrigins),
    user: {
      additionalFields: {
        platformRole: {
          type: "string",
          required: false,
          defaultValue: "USER",
          input: false,
        },
        isDisabled: {
          type: "boolean",
          required: false,
          defaultValue: false,
          input: false,
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      disableSignUp: !options?.allowInternalSignUp,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      async sendResetPassword({ user, url, token }) {
        lastPasswordResetTokens.set(user.email.toLowerCase(), {
          url,
          token,
          createdAt: new Date().toISOString(),
        });

        await sendEmailIfConfigured(env, {
          to: user.email,
          subject: "Recuperação de senha — Taimoney",
          html: `<p>Olá, ${user.name}.</p><p>Recebemos uma solicitação para redefinir sua senha no Taimoney.</p><p><a href="${url}">Clique aqui para definir uma nova senha</a></p><p>Se você não solicitou, ignore este e-mail.</p>`,
        });
      },
    },
    advanced: {
      ipAddress: {
        ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for"],
      },
      useSecureCookies: baseURL.startsWith("https://"),
    },
  });
}
