import React, { useRef, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import type { EditorStore } from '../../store/useEditorStore';
import type { LegalTab } from '../../types/pixel';

interface LegalModalProps {
  store: EditorStore;
}

// Note: The Terms & Conditions copy below is an informational open-source template.
// Maintainers should review and adapt it to fit their jurisdiction before production release.

export const LegalModal: React.FC<LegalModalProps> = ({ store }) => {
  const [confirmClear, setConfirmClear] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, true);

  const tabs: Array<{ id: LegalTab; label: string }> = [
    { id: 'terms', label: 'Terms & Conditions' },
    { id: 'privacy', label: 'Privacy Policy' },
    { id: 'opensource', label: 'Open Source & AI Disclosure' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) store.setActiveModal(null);
      }}
    >
      <div
        ref={dialogRef}
        className="w-full max-w-xl bg-[#191c24] border border-[#2d3444] rounded-lg shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        <div className="px-4 py-3 bg-[#212631] border-b border-[#2d3444] flex items-center justify-between">
          <h2 id="legal-modal-title" className="font-semibold text-[#e5e9f0] text-[14px]">
            About, Privacy &amp; Legal
          </h2>
          <button
            type="button"
            aria-label="Close legal modal"
            onClick={() => store.setActiveModal(null)}
            className="p-1 rounded text-[#8c96a8] hover:bg-[#29303e] hover:text-[#e5e9f0]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 pt-2 border-b border-[#2d3444] flex items-center gap-1 overflow-x-auto bg-[#161922]">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                store.setLegalTab(t.id);
                setConfirmClear(false);
              }}
              className={`px-3 py-2 text-[12px] font-medium border-b-2 transition-colors whitespace-nowrap ${
                store.legalTab === t.id
                  ? 'border-[#f59e0b] text-[#fbbf24]'
                  : 'border-transparent text-[#8c96a8] hover:text-[#e5e9f0]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-5 overflow-y-auto studio-scroll text-[12.5px] leading-relaxed text-[#c3cad6] space-y-3">
          {store.legalTab === 'terms' && (
            <>
              <h3 className="text-[14px] font-semibold text-[#e5e9f0]">MIT License &amp; Terms of Use</h3>
              <p>
                PixelForge is free, open-source software distributed under the MIT License and provided
                &ldquo;as is,&rdquo; without warranty of any kind, express or implied, including merchantability,
                fitness for a particular purpose, and non-infringement.
              </p>
              <p>
                <strong className="text-[#e5e9f0]">Your Artwork Belongs to You:</strong> You retain full ownership
                and all intellectual property rights over every sprite, palette, animation, and exported asset you
                create with PixelForge. No restrictions or royalties apply to personal or commercial use.
              </p>
              <p>
                <strong className="text-[#e5e9f0]">Local Backups &amp; Liability:</strong> Because PixelForge runs
                entirely inside your browser without cloud servers, clearing browser storage or disk issues can
                remove unsaved projects. The maintainer is not liable for any data loss. Please export regular
                <span className="font-mono text-[#e5e9f0]"> .pxproj.json</span> backups for important work.
              </p>
            </>
          )}

          {store.legalTab === 'privacy' && (
            <>
              <h3 className="text-[14px] font-semibold text-[#e5e9f0]">Zero-Data Privacy Policy</h3>
              <p>
                PixelForge is architected to respect your privacy completely:
              </p>
              <ul className="list-disc pl-5 space-y-1">
                <li>Zero analytics, telemetry, tracking scripts, or advertising.</li>
                <li>Zero cookies, accounts, sign-ins, or user profiling.</li>
                <li>Zero backend servers, cloud uploads, or external API calls.</li>
              </ul>
              <p>
                All projects and recent file thumbnails stay strictly on your own computer inside your
                browser&rsquo;s <span className="font-mono text-[#e5e9f0]">IndexedDB</span> storage or inside files
                you explicitly save to disk.
              </p>

              <div className="pt-3 mt-2 border-t border-[#2d3444]">
                {!confirmClear ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#ef4444]/50 bg-[#ef4444]/10 text-[#f87171] hover:bg-[#ef4444]/20 text-[12px] font-medium transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear All Local Data
                  </button>
                ) : (
                  <div className="p-3 rounded border border-[#ef4444]/50 bg-[#ef4444]/10 flex flex-col gap-2">
                    <p className="text-[12px] text-[#fecaca]">
                      This will permanently remove all auto-saved projects and recent files from this browser&rsquo;s IndexedDB. Export backups first if needed.
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await store.wipeAllLocalData();
                          setConfirmClear(false);
                        }}
                        className="px-3 py-1 rounded bg-[#ef4444] text-white font-semibold text-[11px]"
                      >
                        Yes, Clear Everything
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="px-3 py-1 rounded border border-[#2d3444] text-[#e5e9f0] text-[11px]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {store.legalTab === 'opensource' && (
            <>
              <h3 className="text-[14px] font-semibold text-[#e5e9f0]">Open Source &amp; AI Transparency</h3>
              <p>
                PixelForge is open-source software licensed under the <strong className="text-[#e5e9f0]">MIT License</strong>.
                You are free to use, study, modify, and redistribute it in accordance with the license terms bundled in
                the project&rsquo;s <span className="font-mono text-[#e5e9f0]">LICENSE</span> file.
              </p>
              <p>
                <strong className="text-[#e5e9f0]">AI-Assisted Development Note:</strong> This project was built
                with human direction, architectural oversight, manual review, and AI-assisted code generation.
              </p>
              <div className="pt-2 border-t border-[#2d3444]">
                <h4 className="text-[12px] font-semibold text-[#e5e9f0] mb-1.5">Core Open-Source Libraries</h4>
                <ul className="space-y-1 text-[12px] text-[#8c96a8]">
                  <li>React &amp; React DOM — MIT License</li>
                  <li>TypeScript — Apache-2.0 License</li>
                  <li>Vite — MIT License</li>
                  <li>Tailwind CSS — MIT License</li>
                  <li>Lucide Icons — ISC License</li>
                  <li>Vitest (testing) — MIT License</li>
                </ul>
              </div>
            </>
          )}
        </div>

        <div className="px-4 py-2.5 bg-[#212631] border-t border-[#2d3444] flex justify-end">
          <button
            type="button"
            onClick={() => store.setActiveModal(null)}
            className="px-4 py-1.5 rounded bg-[#29303e] hover:bg-[#353e50] text-[#e5e9f0] text-[12px] font-medium"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
