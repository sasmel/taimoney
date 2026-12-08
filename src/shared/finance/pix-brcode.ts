/**
 * Gerador oficial de Pix Copia e Cola (BR Code / padrão EMV QRCPS-MPM do Banco Central).
 * Permite embutir chave Pix, titular, cidade e valor exato sem precisar de API bancária.
 */

export interface PixBrCodeInput {
  pixKey: string;
  receiverName: string;
  amountCents?: number | null;
  city?: string;
  txid?: string;
}

function stripAccentsAndClean(input: string, maxLen: number): string {
  const cleaned = input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
  return cleaned.slice(0, maxLen);
}

export function isValidCpf(digits: string): boolean {
  if (!/^\d{11}$/.test(digits)) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(digits[i]) * (10 - i);
  }
  let check1 = (sum * 10) % 11;
  if (check1 === 10) check1 = 0;
  if (check1 !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(digits[i]) * (11 - i);
  }
  let check2 = (sum * 10) % 11;
  if (check2 === 10) check2 = 0;
  return check2 === Number(digits[10]);
}

/**
 * Normaliza a chave Pix para o formato exigido pelo padrão BR Code do Banco Central:
 * - E-mail: minúsculo
 * - Chave aleatória (UUID): preservada
 * - Telefone: formato internacional E.164 (+55DDDNÚMERO)
 * - CPF/CNPJ: somente dígitos
 */
export function normalizePixKeyForBrCode(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (!trimmed) return "";

  // E-mail
  if (trimmed.includes("@")) {
    return trimmed.toLowerCase();
  }

  // Chave aleatória (UUID)
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)) {
    return trimmed.toLowerCase();
  }

  // Telefone já com +
  if (trimmed.startsWith("+")) {
    const digits = trimmed.replace(/\D/g, "");
    return digits ? `+${digits}` : trimmed;
  }

  // Verifica se contém apenas dígitos e pontuação típica de CPF/CNPJ/telefone
  if (/^[\d.\-/()\s]+$/.test(trimmed)) {
    const digits = trimmed.replace(/\D/g, "");
    const hasPhonePunctuation = /[()]/.test(trimmed);
    const hasCpfPunctuation = /\./.test(trimmed);

    // CNPJ (14 dígitos)
    if (digits.length === 14) {
      return digits;
    }

    // Telefone com código do país 55 sem '+' (12 ou 13 dígitos)
    if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) {
      return `+${digits}`;
    }

    // 11 dígitos: pode ser CPF ou celular com DDD
    if (digits.length === 11) {
      if (hasPhonePunctuation) {
        return `+55${digits}`;
      }
      if (hasCpfPunctuation || isValidCpf(digits)) {
        return digits;
      }
      // 11 dígitos que não são CPF válido (ex: 71986693979) -> celular BR
      return `+55${digits}`;
    }

    // 10 dígitos -> telefone fixo/celular antigo BR
    if (digits.length === 10) {
      return `+55${digits}`;
    }
  }

  return trimmed;
}

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, "0");
  return `${id}${len}${value}`;
}

export function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function buildPixBrCode(input: PixBrCodeInput): string {
  const key = normalizePixKeyForBrCode(input.pixKey);
  if (!key) return "";

  const merchantName = stripAccentsAndClean(input.receiverName || "TAIMONEY", 25) || "TAIMONEY";
  const merchantCity = stripAccentsAndClean(input.city || "BRASIL", 15) || "BRASIL";
  const rawTxid = (input.txid || "TAIMONEY").replace(/[^a-zA-Z0-9]/g, "").slice(0, 25);
  const txid = rawTxid || "***";

  const merchantAccountInfo = tlv("00", "br.gov.bcb.pix") + tlv("01", key);

  let payload = "";
  payload += tlv("00", "01"); // Payload Format Indicator
  payload += tlv("26", merchantAccountInfo); // Merchant Account Information (Pix)
  payload += tlv("52", "0000"); // Merchant Category Code
  payload += tlv("53", "986"); // Currency (BRL)

  if (typeof input.amountCents === "number" && input.amountCents > 0) {
    payload += tlv("54", (input.amountCents / 100).toFixed(2));
  }

  payload += tlv("58", "BR"); // Country Code
  payload += tlv("59", merchantName); // Merchant Name
  payload += tlv("60", merchantCity); // Merchant City
  payload += tlv("62", tlv("05", txid)); // Additional Data Field (Reference Label / txid)

  const payloadWithCrcTag = `${payload}6304`;
  return `${payloadWithCrcTag}${crc16Ccitt(payloadWithCrcTag)}`;
}
