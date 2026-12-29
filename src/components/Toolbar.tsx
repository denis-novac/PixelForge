import React from 'react';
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
}

const TOOL_ICONS: Record<ToolId, React.ReactNode> = {
  pencil: <Pencil className="w-4 h-4" />,
  eraser: <Eraser className="w-4 h-4" />,
  bucket: <PaintBucket className="w-4 h-4" />,
  eyedropper: <Pipette className="w-4 h-4" />,
  line: <Minus className="w-4 h-4 -rotate-45" />,
  rect: <Square className="w-4 h-4" />,
  ellipse: <Circle className="w-4 h-4" />,
  shade: <Contrast className="w-4 h-4" />,
  marquee: <SquareDashed className="w-4 h-4" />,
  wand: <Wand2 className="w-4 h-4" />,
  move: <Move className="w-4 h-4" />,
};

export const Toolbar: React.FC<ToolbarProps> = ({ activeTool, onSelectTool }) => {
  return (
    <aside
      aria-label="Drawing Tools"
      className="w-11 shrink-0 bg-[#191c24] border-r border-[#2d3444] py-2 flex flex-col items-center gap-1 overflow-y-auto studio-scroll select-none"
    >
      {TOOL_LIST.map((tool, index) => {
        const isActive = activeTool === tool.id;
        return (
          <React.Fragment key={tool.id}>
            {(index === 4 || index === 8) && <div className="w-6 h-px bg-[#2d3444] my-1" />}
            <button
              type="button"
              onClick={() => onSelectTool(tool.id)}
              title={`${tool.label} (${tool.shortcut}) — ${tool.description}`}
              aria-label={`${tool.label} (${tool.shortcut})`}
              aria-pressed={isActive}
              className={`relative w-8 h-8 rounded flex items-center justify-center transition-colors ${
                isActive
                  ? 'bg-[#f59e0b]/20 text-[#fbbf24] ring-1 ring-inset ring-[#f59e0b]/70'
                  : 'text-[#8c96a8] hover:bg-[#29303e] hover:text-[#e5e9f0]'
              }`}
            >
              {TOOL_ICONS[tool.id]}
            </button>
          </React.Fragment>
        );
      })}
    </aside>
  );
};
