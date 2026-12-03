import { useEffect, useState } from "react";
import { RefreshCw, WifiOff } from "lucide-react";
import { useRegisterSW } from "virtual:pwa-register/react";
import { Button } from "./ui/Button";

export function PWAUpdatePrompt() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW() {
      // SW registrado
    },
  });

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  return (
    <>
      {!isOnline && (
        <div className="no-print flex items-center justify-center gap-2 border-b border-[var(--color-warning)]/30 bg-[var(--color-warning-soft)] px-3 py-1.5 text-xs font-bold text-[var(--color-warning)]">
          <WifiOff className="h-3.5 w-3.5" />
          <span>Sem conexão com a internet. Operações financeiras exigem conexão ativa.</span>
        </div>
      )}
      {needRefresh && (
        <div className="no-print fixed right-4 bottom-20 left-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-3xl border border-[var(--color-primary)]/40 bg-[var(--color-surface)] p-3.5 shadow-lg md:bottom-4">
          <div className="flex items-center gap-2.5">
            <RefreshCw className="h-4 w-4 text-[var(--color-primary)]" />
            <span className="text-xs font-bold text-[var(--color-text)]">
              Nova versão do Taimoney disponível!
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => setNeedRefresh(false)}>
              Depois
            </Button>
            <Button size="sm" onClick={() => updateServiceWorker(true)}>
              Atualizar
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
