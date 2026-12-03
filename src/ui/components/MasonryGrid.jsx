import { useEffect, useRef, useState } from "react";

function MasonryCell({ children, measured }) {
  const contentRef = useRef(null);
  const [rowSpan, setRowSpan] = useState(1);

  useEffect(() => {
    if (!measured || !contentRef.current) return undefined;
    const content = contentRef.current;
    const grid = content.parentElement?.parentElement;
    if (!grid) return undefined;

    function updateRowSpan() {
      const style = globalThis.getComputedStyle(grid);
      const rowHeight = Number.parseFloat(style.getPropertyValue("--masonry-row-height")) || 8;
      const rowGap = Number.parseFloat(style.rowGap) || 0;
      const contentHeight = content.getBoundingClientRect().height;
      const nextSpan = Math.max(1, Math.ceil((contentHeight + rowGap) / (rowHeight + rowGap)));
      setRowSpan((current) => current === nextSpan ? current : nextSpan);
    }

    const observer = new globalThis.ResizeObserver(updateRowSpan);
    observer.observe(content);
    updateRowSpan();
    return () => observer.disconnect();
  }, [measured]);

  return (
    <div className="masonry-cell" style={measured ? { gridRowEnd: `span ${rowSpan}` } : undefined}>
      <div className="masonry-cell-content" ref={contentRef}>{children}</div>
    </div>
  );
}

export function MasonryGrid({ items, getKey, renderItem, className = "" }) {
  const measured = typeof globalThis.ResizeObserver === "function";
  return (
    <div className={`mosaic-grid masonry-grid ${measured ? "masonry-grid-measured" : ""} ${className}`.trim()}>
      {items.map((item, index) => (
        <MasonryCell key={getKey(item, index)} measured={measured}>
          {renderItem(item, index)}
        </MasonryCell>
      ))}
    </div>
  );
}
