import { Box, Stack, Typography, useTheme } from "@mui/material";
import { ChartFrame, formatX, smoothPath } from "./chartFrame";

const pointValue = (point) => {
  const raw = point?.y;
  if (raw === null || raw === undefined || raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
};

const contiguousSegments = (xy) => {
  const segments = [];
  let current = [];
  xy.forEach((point) => {
    if (point) {
      current.push(point);
    } else if (current.length > 0) {
      segments.push(current);
      current = [];
    }
  });
  if (current.length > 0) segments.push(current);
  return segments;
};

/**
 * Trend line chart with the same look as the reporting dashboard's
 * "Attendance Trend" and "No. of running Cells Trend" graphs.
 *
 * Missing values are rendered as gaps, not as zero, so periods with no data
 * are not mistaken for periods with zero attendance/cells.
 *
 * @param {{series: Array<{key?: string, label?: string, color?: string, points: Array<{x: string|number, y: number}>}>, height?: number}} props
 */
export default function TrendChart({ series = [], height = 260 }) {
  const theme = useTheme();
  const palette = [theme.palette.primary.main, theme.palette.success.main, theme.palette.warning.main, theme.palette.info.main];

  const activeSeries = series.filter((item) => (item?.points?.length ?? 0) > 0);
  const labels = [...new Set(activeSeries.flatMap((item) => item.points.map((point) => point.x ?? "—")))];

  if (activeSeries.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ py: 4, textAlign: "center" }}>
        No data for this period.
      </Typography>
    );
  }

  return (
    <Box>
      {activeSeries.length > 1 && (
        <Stack direction="row" spacing={2} flexWrap="wrap" sx={{ mb: 1 }}>
          {activeSeries.map((item, index) => (
            <Stack key={item.key || item.label || index} direction="row" spacing={0.75} alignItems="center">
              <Box
                sx={{
                  width: 10,
                  height: 10,
                  borderRadius: "50%",
                  backgroundColor: item.color || palette[index % palette.length],
                }}
              />
              <Typography variant="caption" color="text.secondary">
                {item.label || item.key}
              </Typography>
            </Stack>
          ))}
        </Stack>
      )}
      <ChartFrame
        points={activeSeries.flatMap((item) =>
          item.points.filter((point) => pointValue(point) !== null),
        )}
        height={height}
        render={({ pad, innerW, y, height: chartHeight, muted }) => {
          const step = labels.length > 1 ? innerW / (labels.length - 1) : 0;
          const maxLabels = Math.max(2, Math.floor(innerW / 56));
          const labelEvery = Math.ceil(labels.length / maxLabels);
          return (
            <>
              {activeSeries.map((item, seriesIndex) => {
                const color = item.color || palette[seriesIndex % palette.length];
                const pointByLabel = new Map(
                  item.points.map((point) => [point.x ?? "—", point]),
                );
                const xy = labels.map((label, index) => {
                  const value = pointValue(pointByLabel.get(label));
                  if (value === null) return null;
                  return [
                    pad.left + (labels.length > 1 ? index * step : innerW / 2),
                    y(value),
                  ];
                });
                const segments = contiguousSegments(xy);

                return (
                  <g key={item.key || item.label || seriesIndex}>
                    {segments.map((segment, segmentIndex) => (
                      <path
                        key={`${item.key || item.label}-segment-${segmentIndex}`}
                        d={smoothPath(segment)}
                        fill="none"
                        stroke={color}
                        strokeWidth="2.5"
                      />
                    ))}
                    {xy.map((position, index) => {
                      if (!position) return null;
                      const [cx, cy] = position;
                      const value = pointValue(pointByLabel.get(labels[index]));
                      return (
                        <g key={`${item.key || item.label}-${labels[index]}-${index}`}>
                          <circle cx={cx} cy={cy} r="4" fill={color}>
                            <title>{`${item.label || ""} ${labels[index]}: ${value.toLocaleString()}`}</title>
                          </circle>
                          {index % labelEvery === 0 && (
                            <text
                              x={cx}
                              y={chartHeight - 8}
                              fontSize="11"
                              fill={muted}
                              textAnchor={index === 0 ? "start" : index === xy.length - 1 ? "end" : "middle"}
                            >
                              {formatX(labels[index])}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </g>
                );
              })}
            </>
          );
        }}
      />
    </Box>
  );
}
