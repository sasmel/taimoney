export async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback abaixo
  }
  const previousActive =
    typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.readOnly = true;
    textarea.setAttribute("aria-hidden", "true");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    textarea.style.fontSize = "16px";
    document.body.appendChild(textarea);
    textarea.focus({ preventScroll: true });
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    previousActive?.focus?.({ preventScroll: true });
    return ok;
  } catch {
    previousActive?.focus?.({ preventScroll: true });
    return false;
  }
}
