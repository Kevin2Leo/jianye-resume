import React, { useState, useRef, useLayoutEffect } from 'react';
import { Minus, Plus, Scan } from 'lucide-react';
import { IconButton } from './IconButton.jsx';
import { Paper } from './Paper.jsx';
import { PAGE_WIDTH } from './pagination.js';

/** @import { Resume, SelectSection } from './types' */

/**
 * 根据容器宽度计算预览比例。手动缩放仅影响显示，保持 A4 测量尺寸不变。
 * @param {{doc: Resume, preview: boolean, onEdit: SelectSection}} props 简历和编辑定位回调。
 */
export function ResumeCanvas({ doc, preview, onEdit }) {
  const [count, setCount] = useState(1);
  const [manual, setManual] = useState(null);
  const [fit, setFit] = useState(90);
  const canvas = useRef(null);
  const zoom = manual ?? fit;
  useLayoutEffect(() => {
    const observer = new ResizeObserver(
      ([
        {
          contentRect: { width },
        },
      ]) => {
        if (width <= 0) {
          return;
        }
        const padding = width < 600 ? 28 : 76;
        const percent = Math.floor(((width - padding) * 100) / PAGE_WIDTH);
        setFit(Math.max(1, Math.min(preview ? 105 : 95, percent)));
      },
    );
    observer.observe(canvas.current);
    return () => observer.disconnect();
  }, [preview]);

  return (
    <div className="canvas" ref={canvas}>
      <div className="tools" style={{ maxWidth: (PAGE_WIDTH * fit) / 100 }}>
        <span className="live">
          <i />
          实时预览
        </span>
        <span className="page-count">A4 · 共 {count} 页</span>
        <div className="zoom">
          <IconButton
            label="缩小"
            icon={Minus}
            disabled={zoom <= 25}
            onClick={() => setManual(Math.max(25, zoom - 5))}
          />
          <button type="button" onClick={() => setManual(null)} title="恢复默认缩放">
            {zoom}%
          </button>
          <IconButton
            label="放大"
            icon={Plus}
            disabled={zoom >= 160}
            onClick={() => setManual(Math.min(160, zoom + 5))}
          />
          <span className="divider" />
          <IconButton label="适应宽度" icon={Scan} onClick={() => setManual(null)} />
        </div>
      </div>
      <div className="scroll">
        <Paper doc={doc} onCount={setCount} zoom={zoom / 100} onEdit={preview ? null : onEdit} />
      </div>
    </div>
  );
}
