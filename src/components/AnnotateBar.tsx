import { useEffect, useState } from 'react';
import { Highlighter, ImagePlus, MousePointer2, PenLine, Redo2, Trash2, Type, Undo2, X } from 'lucide-react';
import { Tool, ToolParam, type ToolMode, type ViewerApi, type ViewerState } from '../pdf/useViewer';

const HIGHLIGHTS = ['#FFFF98', '#53FFBC', '#80EBFF', '#FFCBE6', '#FF4F5F'];
const INKS = ['#E8335A', '#1F6FEB', '#16A34A', '#F59E0B', '#111111', '#FFFFFF'];

interface Props {
  api: ViewerApi;
  state: ViewerState;
  onClose(): void;
}

const TOOLS: [ToolMode, string, typeof Type][] = [
  [Tool.none, 'Select and move', MousePointer2],
  [Tool.highlight, 'Highlight text', Highlighter],
  [Tool.text, 'Add text', Type],
  [Tool.draw, 'Draw', PenLine],
  [Tool.image, 'Add an image', ImagePlus],
];

/**
 * Annotation tools. The editing itself is done by PDF.js's annotation editors,
 * which also write the annotations into the PDF when it is saved.
 */
export function AnnotateBar({ api, state, onClose }: Props) {
  const tool = state.tool;
  const [highlight, setHighlight] = useState(HIGHLIGHTS[0]);
  const [ink, setInk] = useState(INKS[0]);
  const [thickness, setThickness] = useState(3);
  const [textSize, setTextSize] = useState(14);

  // Start with the highlighter, the most common tool.
  useEffect(() => {
    api.setTool(Tool.highlight);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Apply the chosen colour and size whenever a tool becomes active.
  useEffect(() => {
    if (tool === Tool.highlight) api.setToolParam(ToolParam.highlightColor, highlight);
    if (tool === Tool.draw) {
      api.setToolParam(ToolParam.drawColor, ink);
      api.setToolParam(ToolParam.drawThickness, thickness);
    }
    if (tool === Tool.text) {
      api.setToolParam(ToolParam.textColor, ink);
      api.setToolParam(ToolParam.textSize, textSize);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool]);

  const pick = (mode: ToolMode) => {
    // Pressing the image button again adds another picture.
    if (mode === Tool.image && tool === Tool.image) return api.addImage();
    api.setTool(tool === mode && mode !== Tool.none ? Tool.none : mode);
  };

  const colors = tool === Tool.highlight ? HIGHLIGHTS : tool === Tool.text || tool === Tool.draw ? INKS : null;
  const color = tool === Tool.highlight ? highlight : ink;
  const setColor = (c: string) => {
    if (tool === Tool.highlight) {
      setHighlight(c);
      api.setToolParam(ToolParam.highlightColor, c);
    } else {
      setInk(c);
      api.setToolParam(tool === Tool.text ? ToolParam.textColor : ToolParam.drawColor, c);
    }
  };

  return (
    <div className="annotate-bar" role="toolbar" aria-label="Annotation tools">
      {TOOLS.map(([mode, label, Icon]) => (
        <button
          key={mode}
          className={`icon-btn ${tool === mode ? 'active' : ''}`}
          onClick={() => pick(mode)}
          aria-label={label}
          aria-pressed={tool === mode}
          data-tip={label}
        >
          <Icon size={18} />
        </button>
      ))}

      {colors && (
        <>
          <span className="sb-sep" />
          <div className="swatches" role="radiogroup" aria-label="Colour">
            {colors.map((c) => (
              <button
                key={c}
                role="radio"
                aria-checked={color === c}
                aria-label={`Colour ${c}`}
                className={`swatch ${color === c ? 'on' : ''}`}
                style={{ background: c }}
                onClick={() => setColor(c)}
              />
            ))}
          </div>
        </>
      )}
      {tool === Tool.draw && (
        <label className="slider" title="Line thickness">
          <input
            type="range"
            min={1}
            max={20}
            value={thickness}
            onChange={(e) => {
              setThickness(+e.target.value);
              api.setToolParam(ToolParam.drawThickness, +e.target.value);
            }}
            aria-label="Line thickness"
          />
        </label>
      )}
      {tool === Tool.text && (
        <label className="slider" title="Text size">
          <input
            type="range"
            min={8}
            max={48}
            value={textSize}
            onChange={(e) => {
              setTextSize(+e.target.value);
              api.setToolParam(ToolParam.textSize, +e.target.value);
            }}
            aria-label="Text size"
          />
        </label>
      )}

      <span className="sb-sep" />
      <button className="icon-btn" onClick={() => api.editAction('undo')} disabled={!state.canUndo} aria-label="Undo (Ctrl+Z)" data-tip="Undo">
        <Undo2 size={18} />
      </button>
      <button className="icon-btn" onClick={() => api.editAction('redo')} disabled={!state.canRedo} aria-label="Redo (Ctrl+Y)" data-tip="Redo">
        <Redo2 size={18} />
      </button>
      <button className="icon-btn" onClick={() => api.editAction('delete')} disabled={!state.hasSelection} aria-label="Delete selected" data-tip="Delete selected">
        <Trash2 size={18} />
      </button>
      <span className="sb-sep" />
      <button className="icon-btn sm" onClick={onClose} aria-label="Done annotating" data-tip="Done">
        <X size={16} />
      </button>
    </div>
  );
}
