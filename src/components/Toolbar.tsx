import React, { useState } from 'react';
import {
  Circle,
  Contrast,
  Eraser,
  Minus,
  Move,
  PaintBucket,
  Pencil,
  Pipette,
  Square,
  SquareDashed,
  Wand2,
} from 'lucide-react';
import type { ToolId } from '../types/pixel';
import { TOOL_LIST } from '../utils/constants';

interface ToolbarProps {
  activeTool: ToolId;
  onSelectTool: (tool: ToolId) => void;
  primaryColor?: string;
  secondaryColor?: string;
  onSwapColors?: () => void;
}

export const TOOL_ICONS: Record<ToolId, React.ReactNode> = {
  pencil: <Pencil className="w-[15px] h-[15px]" />,
  eraser: <Eraser className="w-[15px] h-[15px]" />,
  bucket: <PaintBucket className="w-[15px] h-[15px]" />,
  eyedropper: <Pipette className="w-[15px] h-[15px]" />,
  line: <Minus className="w-[15px] h-[15px] -rotate-45" />,
  rect: <Square className="w-[15px] h-[15px]" />,
  ellipse: <Circle className="w-[15px] h-[15px]" />,
  shade: <Contrast className="w-[15px] h-[15px]" />,
  marquee: <SquareDashed className="w-[15px] h-[15px]" />,
  wand: <Wand2 className="w-[15px] h-[15px]" />,
  move: <Move className="w-[15px] h-[15px]" />,
};

export const Toolbar: React.FC<ToolbarProps> = ({
  activeTool,
  onSelectTool,
  primaryColor,
  secondaryColor,
  onSwapColors,
}) => {
  const [hovered, setHovered] = useState<{ label: string; shortcut: string; y: number } | null>(null);

  return (
    <aside
      aria-label="Drawing Tools"
      className="hidden md:flex w-11 shrink-0 bg-[#171a22] border-r border-[#262d3b] py-2 flex-col items-center justify-between select-none"
    >
      <div className="flex flex-col items-center gap-0.5 overflow-y-auto studio-scroll w-full px-1">
        {TOOL_LIST.map((tool, index) => {
          const isActive = activeTool === tool.id;
          return (
            <React.Fragment key={tool.id}>
              {(index === 4 || index === 8) && (
                <div className="w-5 h-px bg-[#262d3b] my-1.5" />
              )}
              <button
                type="button"
                onClick={() => {
                  setHovered(null);
                  onSelectTool(tool.id);
                }}
                onBlur={() => setHovered(null)}
                onMouseEnter={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setHovered({
                    label: tool.label,
                    shortcut: tool.shortcut,
                    y: rect.top + rect.height / 2,
                  });
                }}
                onMouseLeave={() => setHovered(null)}
                aria-label={`${tool.label} (${tool.shortcut})`}
                aria-pressed={isActive}
                className={`relative w-8 h-8 rounded-md flex items-center justify-center transition-colors ${
                  isActive
                    ? 'bg-[#f59e0b]/18 text-[#fbbf24] ring-1 ring-inset ring-[#f59e0b]/55'
                    : 'text-[#8a94a8] hover:bg-[#232938] hover:text-[#e6eaf2]'
                }`}
              >
                {TOOL_ICONS[tool.id]}
              </button>
            </React.Fragment>
          );
        })}
      </div>

      {/* Classic Primary / Secondary Color Indicator (click to swap) */}
      {primaryColor && secondaryColor && onSwapColors && (
        <button
          type="button"
          onClick={onSwapColors}
          title="Swap Primary & Secondary colors (X)"
          aria-label="Swap primary and secondary colors"
          className="relative w-8 h-8 mt-2 shrink-0 rounded-md hover:bg-[#232938] transition-colors flex items-center justify-center"
        >
          <span
            className={`absolute bottom-1 right-1 w-4 h-4 rounded-[3px] border border-[#101218] shadow-sm ${
              secondaryColor === 'transparent' ? 'checker-bg-sm' : ''
            }`}
            style={secondaryColor === 'transparent' ? undefined : { backgroundColor: secondaryColor }}
          />
          <span
            className={`absolute top-1 left-1 w-4 h-4 rounded-[3px] border border-[#e6eaf2]/80 shadow-sm ${
              primaryColor === 'transparent' ? 'checker-bg-sm' : ''
            }`}
            style={primaryColor === 'transparent' ? undefined : { backgroundColor: primaryColor }}
          />
        </button>
      )}

      {/* Instant floating tooltip (desktop hover, never clipped by scroll container) */}
      {hovered && (
        <div
          className="hidden md:flex fixed left-12 z-50 -translate-y-1/2 pointer-events-none items-center gap-2 px-2 py-1 rounded-md bg-[#1e232f] border border-[#323b4f] shadow-lg shadow-black/50 text-[11.5px] text-[#e6eaf2] whitespace-nowrap"
          style={{ top: hovered.y }}
        >
          <span>{hovered.label}</span>
          <span className="font-mono text-[10px] text-[#fbbf24] bg-[#12151d] px-1 py-0.5 rounded">
            {hovered.shortcut}
          </span>
        </div>
      )}
    </aside>
  );
};
