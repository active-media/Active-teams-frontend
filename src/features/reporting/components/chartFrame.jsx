import { useLayoutEffect, useRef, useState } from "react";
import { Box, useTheme } from "@mui/material";
import { alpha } from "@mui/material/styles";

export function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!ref.current) return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

export function niceMax(value) {
  if (!value || value <= 0) return 4;
  const pow = 10 ** Math.floor(Math.log10(value));
  const n = value / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 4 ? 4 : n <= 5 ? 5 : 10;
  return step * pow;
}

export function formatX(x) {
  if (typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x)) {
    const d = new Date(`${x}T00:00:00`);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }
  return String(x ?? "");
}

export function smoothPath(pts) {
  if (pts.length < 2) return pts.length ? `M${pts[0][0]},${pts[0][1]}` : "";
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const cx = (x0 + x1) / 2;
    d += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`;
  }
  return d;
}

export function ChartFrame({ points, height = 260, render }) {
  const theme = useTheme();
  const [ref, width] = useWidth();
  const pad = { top: 12, right: 16, bottom: 28, left: 44 };
  const maxY = niceMax(Math.max(0, ...points.map((p) => Number(p.y) || 0)));
  const ticks = Array.from({ length: 5 }, (_, i) => (maxY / 4) * i);
  const innerW = Math.max(0, width - pad.left - pad.right);
  const innerH = height - pad.top - pad.bottom;
  const y = (v) => pad.top + innerH - (v / maxY) * innerH;
  const muted = theme.palette.text.secondary;
  const grid = alpha(theme.palette.text.primary, 0.08);

  return (
    <Box ref={ref} sx={{ width: "100%" }}>
      {width > 0 && (
        <svg width={width} height={height} role="img">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke={grid} />
              <text x={pad.left - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill={muted}>
                {Math.round(t).toLocaleString()}
              </text>
            </g>
          ))}
          {render({ pad, innerW, innerH, y, width, height, muted, grid })}
        </svg>
      )}
    </Box>
  );
}
