import { useState } from 'react';
import { Download, PlusSquare, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

/**
 * Studio-themed PWA install button (hidden when already installed).
 * Shows an iOS Safari "Add to Home Screen" guide modal when native prompt is unavailable.
 */
export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  const handleClick = (): void => {
    if (isInstallable) {
      void promptInstall();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Install PixelForge for offline desktop or mobile use"
        className={`flex items-center gap-1.5 rounded border border-[#2d3444] bg-[#212631] text-[#e5e9f0] transition-colors hover:border-[#f59e0b]/60 hover:bg-[#2a3140] hover:text-[#fbbf24] ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1 text-[11.5px] font-medium'
        }`}
      >
        <Download className="h-3.5 w-3.5 text-[#f59e0b]" />
        <span>{compact ? 'Install' : 'Install App'}</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-lg border border-[#2d3444] bg-[#191c24] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 id="ios-install-title" className="text-sm font-semibold text-[#e5e9f0]">
                Install PixelForge
              </h3>
              <button
                type="button"
                aria-label="Close install instructions"
                onClick={() => setShowIOSGuide(false)}
                className="rounded p-1 text-[#8c96a8] hover:bg-[#212631] hover:text-[#e5e9f0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-3 text-xs leading-relaxed text-[#b4bccb]">
              Add PixelForge to your Home Screen for full-screen offline pixel art editing:
            </p>
            <ol className="space-y-2.5 text-xs text-[#d6dce6]">
              <li className="flex items-center gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#212631] font-mono text-[10px] text-[#f59e0b]">
                  1
                </span>
                <span className="flex items-center gap-1">
                  Tap the <Share className="inline h-3.5 w-3.5 text-[#f59e0b]" /> <strong>Share</strong> button in Safari.
                </span>
              </li>
              <li className="flex items-center gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#212631] font-mono text-[10px] text-[#f59e0b]">
                  2
                </span>
                <span className="flex items-center gap-1">
                  Choose <PlusSquare className="inline h-3.5 w-3.5 text-[#f59e0b]" /> <strong>Add to Home Screen</strong>.
                </span>
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 w-full rounded bg-[#f59e0b] py-1.5 text-xs font-semibold text-[#111318] transition-colors hover:bg-[#fbbf24]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
