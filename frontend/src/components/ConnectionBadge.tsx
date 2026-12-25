import { Wifi, WifiOff, MonitorSmartphone, Loader2 } from "lucide-react";
import type { ConnectionStatus, GameMode } from "../types/game";

interface ConnectionBadgeProps {
  mode: GameMode;
  status: ConnectionStatus;
  roomCode?: string | null;
}

export function ConnectionBadge({ mode, status, roomCode }: ConnectionBadgeProps) {
  if (mode === "local") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C4CAD4] bg-[#ECEFF4] px-2.5 py-1 text-xs font-medium text-[#5F5C56]">
        <MonitorSmartphone className="h-3.5 w-3.5 text-[#0F766E]" />
        Local Mode
      </span>
    );
  }

  const labelMap: Record<ConnectionStatus, string> = {
    idle: "Offline",
    connecting: "Connecting…",
    connected: roomCode ? `Live · ${roomCode}` : "Connected",
    reconnecting: "Reconnecting…",
    disconnected: "Disconnected",
  };

  const styleMap: Record<ConnectionStatus, string> = {
    idle: "border-[#C4CAD4] bg-[#ECEFF4] text-[#8E8A82]",
    connecting: "border-amber-200 bg-amber-50 text-amber-800",
    connected: "border-emerald-200 bg-emerald-50 text-emerald-800",
    reconnecting: "border-amber-200 bg-amber-50 text-amber-800",
    disconnected: "border-rose-200 bg-rose-50 text-rose-700",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-medium ${styleMap[status]}`}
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
