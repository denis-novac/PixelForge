import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

/**
 * Subtle studio badge rendered only while offline. Zero clutter during normal online sessions.
 */
export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed bottom-8 left-3 z-40 flex items-center gap-1.5 rounded border border-[#f59e0b]/40 bg-[#191c24]/95 px-2.5 py-1 text-[11px] font-medium text-[#fbbf24] shadow-lg"
    >
      <WifiOff className="h-3 w-3" />
      <span>Offline mode — local auto-save active</span>
    </div>
  );
}
