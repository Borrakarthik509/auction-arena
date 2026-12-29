import { Loader2, MonitorSmartphone, Wifi, WifiOff } from "lucide-react";
import type { ConnectionStatus, GameMode } from "../types/game";

interface ConnectionBadgeProps {
  mode: GameMode;
  status: ConnectionStatus;
  roomCode?: string | null;
}

export function ConnectionBadge({ mode, status, roomCode }: ConnectionBadgeProps) {
  if (mode === "local") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2C2C36] bg-[#17171D] px-2.5 py-1 font-mono text-[10px] font-medium text-[#B4B2AC] sm:text-[11px]">
        <MonitorSmartphone className="h-3 w-3 text-[#C9A24B]" />
        <span>Local</span>
      </span>
    );
  }

  const labelMap: Record<ConnectionStatus, string> = {
    idle: "Offline",
    connecting: "Connecting…",
    connected: roomCode ? roomCode : "Live",
    reconnecting: "Reconnecting…",
    disconnected: "Offline",
  };

  const styleMap: Record<ConnectionStatus, string> = {
    idle: "border-[#2C2C36] bg-[#17171D] text-[#7F7E79]",
    connecting: "border-[#C9A24B]/35 bg-[#C9A24B]/10 text-[#DFC072]",
    connected: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
    reconnecting: "border-[#C9A24B]/35 bg-[#C9A24B]/10 text-[#DFC072]",
    disconnected: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-medium sm:text-[11px] ${styleMap[status]}`}
    >
      {status === "connecting" || status === "reconnecting" ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : status === "connected" ? (
        <Wifi className="h-3 w-3" />
      ) : (
        <WifiOff className="h-3 w-3" />
      )}
      <span>{labelMap[status]}</span>
    </span>
  );
}
