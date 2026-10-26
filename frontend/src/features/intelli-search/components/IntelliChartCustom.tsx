import React from "react";
import { Treemap, ResponsiveContainer, Sankey, Tooltip, Rectangle } from "recharts";
import { GraphData, GraphDataItem, GraphHierarchyNode } from "../services/intelliSearchApi";

const PALETTE = ["#11c1ca", "#10b981", "#fa8c16", "#ff4d4f", "#8b5cf6", "#f59e0b", "#3b82f6", "#ec4899"];

// Every chart_type this file renders — IntelliAlertGraph checks membership
// here to decide whether to delegate instead of using its own recharts switch.
export const CUSTOM_CHART_TYPES = new Set([
  "heatmap", "matrix_chart", "one_dimensional_heatmap", "waffle_chart",
  "icon_array", "pictogram", "icon_chart", "small_multiples", "table_chart",
  "word_cloud", "hexagonal_binning", "contour_plot", "gantt_chart",
  "candlestick_chart", "ohlc_chart", "barcode_chart",
  "treemap", "circular_treemap", "convex_treemap", "dendrogram", "marimekko_chart",
  "sankey", "chord_diagram", "arc_diagram", "network_diagram", "flowchart",
  "venn_diagram", "euler_diagram",
  "parallel_coordinates",
  "dot_plot", "dumbbell_chart", "lollipop_chart", "range_chart",
  "bullet_chart", "box_chart", "violin_plot",
  "slope_chart", "ridgeline_plot", "horizon_chart",
]);

interface Props {
  graphData: GraphData;
  chartType: string;
  isDark: boolean;
}

const labelColor = (isDark: boolean) => (isDark ? "#cbd5e1" : "#334155");
const mutedColor = (isDark: boolean) => (isDark ? "#64748b" : "#94a3b8");
const cellBg = (isDark: boolean) => (isDark ? "rgba(6, 12, 24, 0.7)" : "#f1f5f9");
const cellBorder = (isDark: boolean) => (isDark ? "rgba(17, 193, 202, 0.2)" : "rgba(17, 193, 202, 0.25)");

export const IntelliChartCustom: React.FC<Props> = ({ graphData, chartType, isDark }) => {
  const data = graphData.data || [];

  switch (chartType) {
    case "heatmap":
    case "matrix_chart":
    case "one_dimensional_heatmap":
      return <MatrixGrid data={data} isDark={isDark} oneDimensional={chartType === "one_dimensional_heatmap"} />;
    case "waffle_chart":
      return <WaffleGrid data={data} isDark={isDark} />;
    case "icon_array":
    case "pictogram":
    case "icon_chart":
      return <IconArray data={data} isDark={isDark} />;
    case "small_multiples":
      return <SmallMultiples series={graphData.series || []} isDark={isDark} />;
    case "table_chart":
      return <DataTable data={data} isDark={isDark} />;
    case "word_cloud":
      return <WordCloud data={data} isDark={isDark} />;
    case "hexagonal_binning":
    case "contour_plot":
      return <DensityGrid points={graphData.points || []} isDark={isDark} hex={chartType === "hexagonal_binning"} xLabel={graphData.x_label} yLabel={graphData.y_label} />;
    case "gantt_chart":
      return <GanttChart data={data} isDark={isDark} />;
    case "candlestick_chart":
    case "ohlc_chart":
      return <CandlestickChart data={data} isDark={isDark} ohlc={chartType === "ohlc_chart"} />;
    case "barcode_chart":
      return <BarcodeChart data={data} isDark={isDark} />;
    case "treemap":
    case "circular_treemap":
    case "convex_treemap":
      return <TreemapChart hierarchy={graphData.hierarchy} isDark={isDark} circular={chartType !== "treemap"} />;
    case "dendrogram":
      return <Dendrogram hierarchy={graphData.hierarchy} isDark={isDark} />;
    case "marimekko_chart":
      return <Marimekko hierarchy={graphData.hierarchy} isDark={isDark} />;
    case "sankey":
      return <SankeyChart nodes={graphData.nodes || []} links={graphData.links || []} isDark={isDark} />;
    case "chord_diagram":
      return <ChordDiagram nodes={graphData.nodes || []} links={graphData.links || []} isDark={isDark} />;
    case "arc_diagram":
      return <ArcDiagram nodes={graphData.nodes || []} links={graphData.links || []} isDark={isDark} />;
    case "network_diagram":
      return <NetworkDiagram nodes={graphData.nodes || []} links={graphData.links || []} isDark={isDark} />;
    case "flowchart":
      return <FlowchartView nodes={graphData.nodes || []} links={graphData.links || []} isDark={isDark} />;
    case "venn_diagram":
    case "euler_diagram":
      return <VennDiagram nodes={graphData.nodes || []} links={graphData.links || []} isDark={isDark} />;
    case "parallel_coordinates":
      return <ParallelCoordinates points={graphData.points || []} isDark={isDark} />;
    case "dot_plot":
    case "lollipop_chart":
      return <DotLollipop data={data} isDark={isDark} lollipop={chartType === "lollipop_chart"} />;
    case "dumbbell_chart":
    case "range_chart":
      return <RangeDumbbell data={data} isDark={isDark} />;
    case "bullet_chart":
      return <BulletChart data={data} isDark={isDark} />;
    case "box_chart":
    case "violin_plot":
      return <BoxViolin data={data} isDark={isDark} violin={chartType === "violin_plot"} />;
    case "slope_chart":
      return <SlopeChart data={data} isDark={isDark} />;
    case "ridgeline_plot":
      return <RidgelinePlot series={graphData.series || []} isDark={isDark} />;
    case "horizon_chart":
      return <HorizonChart data={data} isDark={isDark} />;
    default:
      return (
        <div style={{ fontSize: 12, color: mutedColor(isDark), textAlign: "center", padding: 20 }}>
          No renderer available for "{chartType}" yet.
        </div>
      );
  }
};

// ═══════════════════════════════════════════════════════════════════════
// GRID FAMILY
// ═══════════════════════════════════════════════════════════════════════

const MatrixGrid: React.FC<{ data: GraphDataItem[]; isDark: boolean; oneDimensional: boolean }> = ({ data, isDark, oneDimensional }) => {
  const rows: string[] = Array.from(new Set(data.map((d) => d.label)));
  const cols: string[] = Array.from(new Set(data.map((d) => d.group || "count")));
  const max = Math.max(1, ...data.map((d) => d.count));
  const get = (row: string, col: string) => data.find((d) => d.label === row && (d.group || "count") === col)?.count ?? 0;

  if (oneDimensional) {
    return (
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        {data.map((d, i) => (
          <div key={i} title={`${d.label}: ${d.count}`} style={{ flex: "1 1 40px", height: 40, borderRadius: 4, background: d.color || PALETTE[i % PALETTE.length], opacity: 0.35 + 0.65 * (d.count / max), display: "flex", alignItems: "center", justifyContent: "center", fontSize: 9, color: "#fff", fontWeight: 700 }}>
            {d.count}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ borderCollapse: "collapse", fontSize: 10, color: labelColor(isDark), width: "100%" }}>
        <thead>
          <tr>
            <th style={{ padding: 4 }} />
            {cols.map((c) => <th key={c} style={{ padding: 4, fontWeight: 600 }}>{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r}>
              <td style={{ padding: 4, fontWeight: 600 }}>{r}</td>
              {cols.map((c) => {
                const v = get(r, c);
                const intensity = 0.15 + 0.75 * (v / max);
                return (
                  <td key={c} title={`${r} / ${c}: ${v}`} style={{ padding: 4, textAlign: "center" }}>
                    <div style={{ background: `rgba(17,193,202,${intensity})`, borderRadius: 4, padding: "6px 4px", color: intensity > 0.5 ? "#fff" : labelColor(isDark), fontWeight: 700 }}>{v}</div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const WaffleGrid: React.FC<{ data: GraphDataItem[]; isDark: boolean }> = ({ data, isDark }) => {
  const total = data.reduce((s, d) => s + d.count, 0) || 1;
  const units = 100;
  const cells: string[] = [];
  data.forEach((d, i) => {
    const n = Math.round((d.count / total) * units);
    for (let k = 0; k < n; k++) cells.push(d.color || PALETTE[i % PALETTE.length]);
  });
  while (cells.length < units) cells.push(isDark ? "#1e293b" : "#e2e8f0");
  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(10, 1fr)", gap: 3, maxWidth: 220, margin: "0 auto" }}>
        {cells.slice(0, 100).map((c, i) => <div key={i} style={{ width: "100%", paddingBottom: "100%", background: c, borderRadius: 2 }} />)}
      </div>
      <Legend data={data} isDark={isDark} />
    </div>
  );
};

const IconArray: React.FC<{ data: GraphDataItem[]; isDark: boolean }> = ({ data, isDark }) => (
  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
    {data.map((d, i) => {
      const n = Math.min(30, Math.max(1, Math.round(d.count / Math.max(1, Math.max(...data.map((x) => x.count)) / 20))));
      return (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 10, width: 80, color: labelColor(isDark), fontWeight: 600 }}>{d.label}</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 2, flex: 1 }}>
            {Array.from({ length: n }).map((_, k) => (
              <span key={k} style={{ width: 10, height: 10, borderRadius: "50%", background: d.color || PALETTE[i % PALETTE.length] }} />
            ))}
          </div>
          <span style={{ fontSize: 10, color: mutedColor(isDark) }}>{d.count}</span>
        </div>
      );
    })}
  </div>
);

const SmallMultiples: React.FC<{ series: { name: string; data: { label: string; count: number }[] }[]; isDark: boolean }> = ({ series, isDark }) => (
  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 10 }}>
    {series.map((s, si) => {
      const max = Math.max(1, ...s.data.map((d) => d.count));
      return (
        <div key={s.name} style={{ background: cellBg(isDark), border: `1px solid ${cellBorder(isDark)}`, borderRadius: 8, padding: 8 }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: PALETTE[si % PALETTE.length], marginBottom: 6 }}>{s.name}</div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 50 }}>
            {s.data.map((d, i) => (
              <div key={i} title={`${d.label}: ${d.count}`} style={{ flex: 1, height: `${Math.max(4, (d.count / max) * 50)}px`, background: PALETTE[si % PALETTE.length], borderRadius: 2 }} />
            ))}
          </div>
        </div>
      );
    })}
  </div>
);

const DataTable: React.FC<{ data: GraphDataItem[]; isDark: boolean }> = ({ data, isDark }) => {
  const hasGroup = data.some((d) => d.group);
  return (
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, color: labelColor(isDark) }}>
      <thead>
        <tr style={{ borderBottom: `1px solid ${cellBorder(isDark)}` }}>
          <th style={{ textAlign: "left", padding: "4px 8px" }}>Label</th>
          {hasGroup && <th style={{ textAlign: "left", padding: "4px 8px" }}>Group</th>}
          <th style={{ textAlign: "right", padding: "4px 8px" }}>Count</th>
        </tr>
      </thead>
      <tbody>
        {data.map((d, i) => (
          <tr key={i} style={{ borderBottom: `1px solid ${cellBorder(isDark)}` }}>
            <td style={{ padding: "4px 8px", fontWeight: 600 }}>{d.label}</td>
            {hasGroup && <td style={{ padding: "4px 8px" }}>{d.group}</td>}
            <td style={{ padding: "4px 8px", textAlign: "right" }}>{d.count}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};

const WordCloud: React.FC<{ data: GraphDataItem[]; isDark: boolean }> = ({ data }) => {
  const max = Math.max(1, ...data.map((d) => d.count));
  const min = Math.min(...data.map((d) => d.count), max);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", justifyContent: "center", padding: 16 }}>
      {data.map((d, i) => {
        const size = 12 + ((d.count - min) / Math.max(1, max - min)) * 24;
        return (
          <span key={i} style={{ fontSize: size, fontWeight: 700, color: d.color || PALETTE[i % PALETTE.length] }}>
            {d.label}
          </span>
        );
      })}
    </div>
  );
};

const DensityGrid: React.FC<{ points: { x: number; y: number; label?: string }[]; isDark: boolean; hex: boolean; xLabel?: string | null; yLabel?: string | null }> = ({ points, isDark, hex, xLabel, yLabel }) => {
  const W = 320, H = 200, cols = 12, rows = 8;
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const xMin = Math.min(0, ...xs), xMax = Math.max(1, ...xs);
  const yMin = Math.min(0, ...ys), yMax = Math.max(1, ...ys);
  const grid: number[][] = Array.from({ length: rows }, () => Array(cols).fill(0));
  points.forEach((p) => {
    const cx = Math.min(cols - 1, Math.floor(((p.x - xMin) / Math.max(1, xMax - xMin)) * cols));
    const cy = Math.min(rows - 1, Math.floor(((p.y - yMin) / Math.max(1, yMax - yMin)) * rows));
    grid[cy][cx] += 1;
  });
  const max = Math.max(1, ...grid.flat());
  const cellW = W / cols, cellH = H / rows;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: 200 }}>
        {grid.map((row, ry) =>
          row.map((v, rx) => {
            const opacity = v === 0 ? 0.04 : 0.15 + 0.75 * (v / max);
            const x = rx * cellW, y = H - (ry + 1) * cellH;
            if (hex) {
              const hexPoints = [[0, cellH / 2], [cellW / 4, 0], [(cellW * 3) / 4, 0], [cellW, cellH / 2], [(cellW * 3) / 4, cellH], [cellW / 4, cellH]]
                .map(([dx, dy]) => `${x + dx},${y + dy}`).join(" ");
              return <polygon key={`${rx}-${ry}`} points={hexPoints} fill="#11c1ca" opacity={opacity} />;
            }
            return <rect key={`${rx}-${ry}`} x={x} y={y} width={cellW} height={cellH} fill="#11c1ca" opacity={opacity} rx={hex ? 0 : 2} />;
          }),
        )}
      </svg>
      <div style={{ fontSize: 9, color: mutedColor(isDark), textAlign: "center" }}>{xLabel || "X"} vs {yLabel || "Y"} — density of {points.length} sampled alerts</div>
    </div>
  );
};

const GanttChart: React.FC<{ data: GraphDataItem[]; isDark: boolean }> = ({ data, isDark }) => {
  const max = Math.max(1, ...data.map((d) => (d.start || 0) + (d.duration || 1)));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {data.map((d, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 10, width: 100, color: labelColor(isDark), overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.label}</span>
          <div style={{ flex: 1, height: 14, background: cellBg(isDark), borderRadius: 3, position: "relative" }}>
            <div style={{ position: "absolute", left: `${((d.start || 0) / max) * 100}%`, width: `${Math.max(2, ((d.duration || 1) / max) * 100)}%`, height: "100%", background: d.color || PALETTE[i % PALETTE.length], borderRadius: 3 }} />
          </div>
        </div>
      ))}
      <div style={{ fontSize: 9, color: mutedColor(isDark) }}>Hour-of-day span per sampled alert</div>
    </div>
  );
};

const CandlestickChart: React.FC<{ data: GraphDataItem[]; isDark: boolean; ohlc: boolean }> = ({ data, ohlc }) => {
  const W = 320, H = 180;
  const max = Math.max(1, ...data.map((d) => d.high ?? d.count));
  const bw = W / Math.max(1, data.length);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: 200 }}>
      {data.map((d, i) => {
        const x = i * bw + bw / 2;
        const up = (d.close ?? d.count) >= (d.open ?? 0);
        const color = up ? "#10b981" : "#ff4d4f";
        const yHigh = H - ((d.high ?? d.count) / max) * H;
        const yLow = H - ((d.low ?? 0) / max) * H;
        const yOpen = H - ((d.open ?? 0) / max) * H;
        const yClose = H - ((d.close ?? d.count) / max) * H;
        return (
          <g key={i}>
            <line x1={x} y1={yHigh} x2={x} y2={yLow} stroke={color} strokeWidth={1} />
            {ohlc ? (
              <>
                <line x1={x - bw * 0.25} y1={yOpen} x2={x} y2={yOpen} stroke={color} strokeWidth={2} />
                <line x1={x} y1={yClose} x2={x + bw * 0.25} y2={yClose} stroke={color} strokeWidth={2} />
              </>
            ) : (
              <rect x={x - bw * 0.3} y={Math.min(yOpen, yClose)} width={bw * 0.6} height={Math.max(1, Math.abs(yClose - yOpen))} fill={color} />
            )}
          </g>
        );
      })}
    </svg>
  );
};

const BarcodeChart: React.FC<{ data: GraphDataItem[]; isDark: boolean }> = ({ data }) => {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height: 80 }}>
      {data.map((d, i) => (
        <div key={i} title={`${d.label}: ${d.count}`} style={{ flex: 1, height: "100%", display: "flex", alignItems: "flex-end" }}>
          <div style={{ width: "100%", height: `${Math.max(6, (d.count / max) * 100)}%`, background: "#11c1ca", opacity: 0.4 + 0.6 * (d.count / max) }} />
        </div>
      ))}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════
// HIERARCHY FAMILY
// ═══════════════════════════════════════════════════════════════════════

const flattenHierarchy = (node?: GraphHierarchyNode | null): { name: string; size: number; fill: string }[] => {
  if (!node || !node.children) return [];
  const out: { name: string; size: number; fill: string }[] = [];
  node.children.forEach((child, i) => {
    if (child.children && child.children.length > 0) {
      child.children.forEach((grand) => {
        out.push({ name: `${child.name} / ${grand.name}`, size: grand.value || 0, fill: child.color || PALETTE[i % PALETTE.length] });
      });
    } else {
      out.push({ name: child.name, size: child.value || 0, fill: child.color || PALETTE[i % PALETTE.length] });
    }
  });
  return out;
};

const TreemapChart: React.FC<{ hierarchy?: GraphHierarchyNode | null; isDark: boolean; circular: boolean }> = ({ hierarchy, isDark, circular }) => {
  const flat = flattenHierarchy(hierarchy);
  if (circular) {
    // Circle-packing approximation: one circle per leaf, area proportional to value.
    const total = flat.reduce((s, d) => s + d.size, 0) || 1;
    let angle = 0;
    const R = 90;
    return (
      <svg viewBox="0 0 220 200" style={{ width: "100%", height: 200 }}>
        <circle cx={110} cy={100} r={R} fill="none" stroke={cellBorder(isDark)} />
        {flat.map((d, i) => {
          const frac = d.size / total;
          const r = Math.max(8, Math.sqrt(frac) * R * 0.9);
          const a = angle + frac * Math.PI;
          angle += frac * 2 * Math.PI;
          const cx = 110 + Math.cos(a) * (R - r) * 0.6;
          const cy = 100 + Math.sin(a) * (R - r) * 0.6;
          return (
            <g key={i}>
              <circle cx={cx} cy={cy} r={r} fill={d.fill} opacity={0.8} />
              <text x={cx} y={cy} textAnchor="middle" fontSize={9} fill="#fff" fontWeight={700}>{d.size}</text>
            </g>
          );
        })}
      </svg>
    );
  }
  const treeData = flat.map((d) => ({ name: d.name, size: d.size, fill: d.fill }));
  return (
    <ResponsiveContainer width="100%" height={220}>
      <Treemap data={treeData} dataKey="size" nameKey="name" stroke={isDark ? "#060c18" : "#fff"} content={<TreemapCell />} />
    </ResponsiveContainer>
  );
};

const TreemapCell: React.FC<any> = (props) => {
  const { x, y, width, height, name, fill, size } = props;
  if (width < 2 || height < 2) return null;
  return (
    <g>
      <Rectangle x={x} y={y} width={width} height={height} fill={fill} stroke="#fff" strokeOpacity={0.3} />
      {width > 40 && height > 20 && (
        <text x={x + 6} y={y + 16} fontSize={10} fill="#fff" fontWeight={700}>{name}: {size}</text>
      )}
    </g>
  );
};

const Dendrogram: React.FC<{ hierarchy?: GraphHierarchyNode | null; isDark: boolean }> = ({ hierarchy, isDark }) => {
  const children = hierarchy?.children || [];
  const W = 320, H = 200;
  const rootX = 20, rootY = H / 2;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: 200 }}>
      <circle cx={rootX} cy={rootY} r={4} fill="#11c1ca" />
      <text x={rootX + 8} y={rootY - 6} fontSize={9} fill={labelColor(isDark)}>{hierarchy?.name}</text>
      {children.map((child, i) => {
        const midX = 120;
        const y1 = (H / (children.length + 1)) * (i + 1);
        const leaves = child.children || [];
        return (
          <g key={i}>
            <line x1={rootX} y1={rootY} x2={midX} y2={y1} stroke={cellBorder(isDark)} />
            <circle cx={midX} cy={y1} r={4} fill={child.color || PALETTE[i % PALETTE.length]} />
            <text x={midX + 8} y={y1 - 6} fontSize={9} fill={labelColor(isDark)}>{child.name} ({child.value})</text>
            {leaves.map((leaf, j) => {
              const y2 = y1 + (j - (leaves.length - 1) / 2) * 16;
              const leafX = 260;
              return (
                <g key={j}>
                  <line x1={midX} y1={y1} x2={leafX} y2={y2} stroke={cellBorder(isDark)} />
                  <circle cx={leafX} cy={y2} r={3} fill={mutedColor(isDark)} />
                  <text x={leafX + 6} y={y2 + 3} fontSize={8} fill={mutedColor(isDark)}>{leaf.name}: {leaf.value}</text>
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
};

const Marimekko: React.FC<{ hierarchy?: GraphHierarchyNode | null; isDark: boolean }> = ({ hierarchy, isDark }) => {
  const children = hierarchy?.children || [];
  const total = children.reduce((s, c) => s + (c.value || 0), 0) || 1;
  return (
    <div style={{ display: "flex", height: 180, gap: 2 }}>
      {children.map((c, i) => {
        const widthPct = ((c.value || 0) / total) * 100;
        const subs = c.children || [];
        const subTotal = subs.reduce((s, x) => s + (x.value || 0), 0) || 1;
        return (
          <div key={i} style={{ width: `${widthPct}%`, display: "flex", flexDirection: "column", gap: 1 }} title={`${c.name}: ${c.value}`}>
            {subs.map((s, j) => (
              <div key={j} style={{ height: `${((s.value || 0) / subTotal) * 100}%`, background: c.color || PALETTE[i % PALETTE.length], opacity: 0.5 + 0.5 * (j / Math.max(1, subs.length)), display: "flex", alignItems: "center", justifyContent: "center" }}>
                {widthPct > 8 && <span style={{ fontSize: 8, color: "#fff", fontWeight: 700 }}>{s.value}</span>}
              </div>
            ))}
            <div style={{ fontSize: 9, color: labelColor(isDark), textAlign: "center", marginTop: 2 }}>{c.name}</div>
          </div>
        );
      })}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════
// RELATIONAL FAMILY
// ═══════════════════════════════════════════════════════════════════════

const SankeyChart: React.FC<{ nodes: { id: string; label: string; value: number; color?: string }[]; links: { source: string; target: string; value: number }[]; isDark: boolean }> = ({ nodes, links, isDark }) => {
  if (nodes.length === 0 || links.length === 0) return <EmptyState isDark={isDark} />;
  const idxOf = new Map<string, number>(nodes.map((n, i) => [n.id, i]));
  const sankeyData = {
    nodes: nodes.map((n) => ({ name: n.label })),
    links: links.map((l) => ({ source: idxOf.get(l.source) ?? 0, target: idxOf.get(l.target) ?? 0, value: Math.max(1, l.value) })),
  };
  return (
    <ResponsiveContainer width="100%" height={220}>
      <Sankey data={sankeyData} nodePadding={20} margin={{ top: 10, right: 60, bottom: 10, left: 10 }} link={{ stroke: "#11c1ca", strokeOpacity: 0.3 }} node={{ fill: "#11c1ca" }}>
        <Tooltip />
      </Sankey>
    </ResponsiveContainer>
  );
};

const polarPos = (cx: number, cy: number, r: number, angle: number) => [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];

const ChordDiagram: React.FC<{ nodes: { id: string; label: string; value: number; color?: string }[]; links: { source: string; target: string; value: number }[]; isDark: boolean }> = ({ nodes, links, isDark }) => {
  if (nodes.length === 0) return <EmptyState isDark={isDark} />;
  const cx = 110, cy = 100, r = 80;
  const total = 2 * Math.PI;
  const step = total / nodes.length;
  const pos = new Map<string, number>(nodes.map((n, i) => [n.id, i * step - Math.PI / 2]));
  return (
    <svg viewBox="0 0 220 200" style={{ width: "100%", height: 200 }}>
      {links.map((l, i) => {
        const a1 = pos.get(l.source) ?? 0, a2 = pos.get(l.target) ?? 0;
        const [x1, y1] = polarPos(cx, cy, r * 0.85, a1);
        const [x2, y2] = polarPos(cx, cy, r * 0.85, a2);
        return <path key={i} d={`M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`} stroke="#11c1ca" strokeOpacity={0.25 + 0.5 * Math.min(1, l.value / 100)} fill="none" strokeWidth={Math.max(1, Math.min(6, l.value / 200))} />;
      })}
      {nodes.map((n, i) => {
        const a = i * step - Math.PI / 2;
        const [x, y] = polarPos(cx, cy, r, a);
        const [lx, ly] = polarPos(cx, cy, r + 14, a);
        return (
          <g key={n.id}>
            <circle cx={x} cy={y} r={6} fill={n.color || PALETTE[i % PALETTE.length]} />
            <text x={lx} y={ly} fontSize={8} textAnchor="middle" fill={labelColor(isDark)}>{n.label}</text>
          </g>
        );
      })}
    </svg>
  );
};

const ArcDiagram: React.FC<{ nodes: { id: string; label: string; value: number; color?: string }[]; links: { source: string; target: string; value: number }[]; isDark: boolean }> = ({ nodes, links, isDark }) => {
  if (nodes.length === 0) return <EmptyState isDark={isDark} />;
  const W = 320, baseline = 150;
  const gap = W / Math.max(1, nodes.length + 1);
  const xOf = new Map<string, number>(nodes.map((n, i) => [n.id, gap * (i + 1)]));
  return (
    <svg viewBox={`0 0 ${W} 180`} style={{ width: "100%", height: 200 }}>
      <line x1={0} y1={baseline} x2={W} y2={baseline} stroke={cellBorder(isDark)} />
      {links.map((l, i) => {
        const x1 = xOf.get(l.source) ?? 0, x2 = xOf.get(l.target) ?? 0;
        const h = Math.min(100, 30 + l.value / 30);
        return <path key={i} d={`M ${x1} ${baseline} Q ${(x1 + x2) / 2} ${baseline - h} ${x2} ${baseline}`} stroke="#11c1ca" strokeOpacity={0.5} fill="none" strokeWidth={Math.max(1, Math.min(5, l.value / 200))} />;
      })}
      {nodes.map((n, i) => {
        const x = xOf.get(n.id) ?? 0;
        return (
          <g key={n.id}>
            <circle cx={x} cy={baseline} r={5} fill={n.color || PALETTE[i % PALETTE.length]} />
            <text x={x} y={baseline + 16} fontSize={8} textAnchor="middle" fill={labelColor(isDark)}>{n.label}</text>
          </g>
        );
      })}
    </svg>
  );
};

const NetworkDiagram: React.FC<{ nodes: { id: string; label: string; value: number; color?: string }[]; links: { source: string; target: string; value: number }[]; isDark: boolean }> = ({ nodes, links, isDark }) => {
  if (nodes.length === 0) return <EmptyState isDark={isDark} />;
  const cx = 110, cy = 100;
  const sevNodes = nodes.filter((n) => n.id.startsWith("s:") || !n.id.includes(":"));
  const otherNodes = nodes.filter((n) => !sevNodes.includes(n));
  const rInner = 35, rOuter = 85;
  const posOf = new Map<string, [number, number]>();
  sevNodes.forEach((n, i) => posOf.set(n.id, polarPos(cx, cy, rInner, (i / Math.max(1, sevNodes.length)) * 2 * Math.PI) as [number, number]));
  otherNodes.forEach((n, i) => posOf.set(n.id, polarPos(cx, cy, rOuter, (i / Math.max(1, otherNodes.length)) * 2 * Math.PI) as [number, number]));
  return (
    <svg viewBox="0 0 220 200" style={{ width: "100%", height: 200 }}>
      {links.map((l, i) => {
        const p1 = posOf.get(l.source), p2 = posOf.get(l.target);
        if (!p1 || !p2) return null;
        return <line key={i} x1={p1[0]} y1={p1[1]} x2={p2[0]} y2={p2[1]} stroke="#11c1ca" strokeOpacity={0.3} strokeWidth={Math.max(1, Math.min(4, l.value / 300))} />;
      })}
      {nodes.map((n, i) => {
        const p = posOf.get(n.id) || [cx, cy];
        const r = Math.max(5, Math.min(16, 5 + Math.sqrt(n.value) / 4));
        return (
          <g key={n.id}>
            <circle cx={p[0]} cy={p[1]} r={r} fill={n.color || PALETTE[i % PALETTE.length]} opacity={0.85} />
            <text x={p[0]} y={p[1] - r - 3} fontSize={8} textAnchor="middle" fill={labelColor(isDark)}>{n.label}</text>
          </g>
        );
      })}
    </svg>
  );
};

const FlowchartView: React.FC<{ nodes: { id: string; label: string; value: number; color?: string }[]; links: { source: string; target: string; value: number }[]; isDark: boolean }> = ({ nodes, isDark }) => {
  if (nodes.length === 0) return <EmptyState isDark={isDark} />;
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4, flexWrap: "wrap" }}>
      {nodes.map((n, i) => (
        <React.Fragment key={n.id}>
          <div style={{ padding: "10px 14px", borderRadius: 8, background: n.color || PALETTE[i % PALETTE.length], color: "#fff", fontSize: 11, fontWeight: 700, textAlign: "center", minWidth: 70 }}>
            {n.label}<div style={{ fontSize: 14, marginTop: 2 }}>{n.value}</div>
          </div>
          {i < nodes.length - 1 && <span style={{ color: mutedColor(isDark), fontSize: 16 }}>→</span>}
        </React.Fragment>
      ))}
    </div>
  );
};

const VennDiagram: React.FC<{ nodes: { id: string; label: string; value: number; color?: string }[]; links: { source: string; target: string; value: number }[]; isDark: boolean }> = ({ nodes, links, isDark }) => {
  if (nodes.length < 2) return <EmptyState isDark={isDark} />;
  const [a, b] = nodes;
  const overlap = links[0]?.value || 0;
  const maxV = Math.max(a.value, b.value, 1);
  const rA = 45 + (a.value / maxV) * 20, rB = 45 + (b.value / maxV) * 20;
  const overlapFrac = overlap / Math.max(1, Math.min(a.value, b.value));
  const dist = (rA + rB) * (1 - overlapFrac * 0.7);
  const cx = 110, cy = 100;
  return (
    <svg viewBox="0 0 220 200" style={{ width: "100%", height: 200 }}>
      <circle cx={cx - dist / 2} cy={cy} r={rA} fill="#ff4d4f" opacity={0.45} />
      <circle cx={cx + dist / 2} cy={cy} r={rB} fill="#11c1ca" opacity={0.45} />
      <text x={cx - dist / 2 - 10} y={cy - rA - 8} fontSize={10} fill={labelColor(isDark)} textAnchor="middle">{a.label}: {a.value}</text>
      <text x={cx + dist / 2 + 10} y={cy - rB - 8} fontSize={10} fill={labelColor(isDark)} textAnchor="middle">{b.label}: {b.value}</text>
      <text x={cx} y={cy + 5} fontSize={11} fontWeight={700} fill="#fff" textAnchor="middle">{overlap}</text>
    </svg>
  );
};

// ═══════════════════════════════════════════════════════════════════════
// PARALLEL COORDINATES
// ═══════════════════════════════════════════════════════════════════════

const ParallelCoordinates: React.FC<{ points: { x: number; y: number; z?: number; label?: string; color?: string }[]; isDark: boolean }> = ({ points, isDark }) => {
  if (points.length === 0) return <EmptyState isDark={isDark} />;
  const W = 320, H = 180;
  const axes: ("x" | "y" | "z")[] = ["x", "y", "z"];
  const axisLabels = ["Severity", "Occurrences", "Hour"];
  const ranges = axes.map((a) => {
    const vals = points.map((p) => p[a] ?? 0);
    return [Math.min(...vals), Math.max(...vals, Math.min(...vals) + 1)];
  });
  const xPos = (i: number) => (W / (axes.length - 1)) * i;
  const yPos = (val: number, axisIdx: number) => {
    const [mn, mx] = ranges[axisIdx];
    return H - ((val - mn) / Math.max(1, mx - mn)) * H;
  };
  return (
    <svg viewBox={`0 0 ${W} ${H + 20}`} style={{ width: "100%", height: 220 }}>
      {axes.map((_, i) => (
        <g key={i}>
          <line x1={xPos(i)} y1={0} x2={xPos(i)} y2={H} stroke={cellBorder(isDark)} />
          <text x={xPos(i)} y={H + 14} fontSize={9} textAnchor="middle" fill={labelColor(isDark)}>{axisLabels[i]}</text>
        </g>
      ))}
      {points.map((p, i) => {
        const path = axes.map((a, ai) => `${xPos(ai)},${yPos(p[a] ?? 0, ai)}`).join(" ");
        return <polyline key={i} points={path} fill="none" stroke={p.color || "#11c1ca"} strokeOpacity={0.5} strokeWidth={1.5} />;
      })}
    </svg>
  );
};

// ═══════════════════════════════════════════════════════════════════════
// RANGE FAMILY — dot/lollipop/dumbbell/range/bullet/box/violin
// ═══════════════════════════════════════════════════════════════════════

const DotLollipop: React.FC<{ data: GraphDataItem[]; isDark: boolean; lollipop: boolean }> = ({ data, isDark, lollipop }) => {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {data.map((d, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 10, width: 80, color: labelColor(isDark) }}>{d.label}</span>
          <div style={{ flex: 1, position: "relative", height: 4, background: cellBg(isDark), borderRadius: 2 }}>
            {lollipop && <div style={{ position: "absolute", left: 0, width: `${(d.count / max) * 100}%`, height: "100%", background: d.color || PALETTE[i % PALETTE.length], borderRadius: 2 }} />}
            <div style={{ position: "absolute", left: `calc(${(d.count / max) * 100}% - 5px)`, top: -3, width: 10, height: 10, borderRadius: "50%", background: d.color || PALETTE[i % PALETTE.length] }} />
          </div>
          <span style={{ fontSize: 10, color: mutedColor(isDark) }}>{d.count}</span>
        </div>
      ))}
    </div>
  );
};

const RangeDumbbell: React.FC<{ data: GraphDataItem[]; isDark: boolean }> = ({ data, isDark }) => {
  const max = Math.max(1, ...data.map((d) => d.high ?? d.value2 ?? d.count));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {data.map((d, i) => {
        const lo = d.low ?? 0, hi = d.high ?? d.value2 ?? d.count;
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 10, width: 80, color: labelColor(isDark) }}>{d.label}</span>
            <div style={{ flex: 1, position: "relative", height: 4, background: cellBg(isDark), borderRadius: 2 }}>
              <div style={{ position: "absolute", left: `${(lo / max) * 100}%`, width: `${Math.max(0, ((hi - lo) / max) * 100)}%`, height: "100%", background: cellBorder(isDark) }} />
              <div style={{ position: "absolute", left: `calc(${(lo / max) * 100}% - 5px)`, top: -3, width: 10, height: 10, borderRadius: "50%", background: "#fa8c16" }} />
              <div style={{ position: "absolute", left: `calc(${(hi / max) * 100}% - 5px)`, top: -3, width: 10, height: 10, borderRadius: "50%", background: d.color || "#11c1ca" }} />
            </div>
            <span style={{ fontSize: 9, color: mutedColor(isDark) }}>{lo.toFixed(0)}–{hi.toFixed(0)}</span>
          </div>
        );
      })}
    </div>
  );
};

const BulletChart: React.FC<{ data: GraphDataItem[]; isDark: boolean }> = ({ data, isDark }) => {
  const max = Math.max(1, ...data.map((d) => d.high ?? d.count));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {data.map((d, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 10, width: 80, color: labelColor(isDark) }}>{d.label}</span>
          <div style={{ flex: 1, position: "relative", height: 14, background: cellBg(isDark), borderRadius: 3 }}>
            <div style={{ position: "absolute", left: 0, width: `${((d.high ?? d.count) / max) * 100}%`, height: "100%", background: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)", borderRadius: 3 }} />
            <div style={{ position: "absolute", left: 0, top: 3, width: `${(d.count / max) * 100}%`, height: 8, background: d.color || "#11c1ca", borderRadius: 2 }} />
            {d.target != null && <div style={{ position: "absolute", left: `${(d.target / max) * 100}%`, top: 0, width: 2, height: "100%", background: "#ff4d4f" }} />}
          </div>
        </div>
      ))}
    </div>
  );
};

const BoxViolin: React.FC<{ data: GraphDataItem[]; isDark: boolean; violin: boolean }> = ({ data, isDark, violin }) => {
  const max = Math.max(1, ...data.map((d) => d.high ?? d.count));
  const bw = 320 / Math.max(1, data.length);
  return (
    <svg viewBox="0 0 320 180" style={{ width: "100%", height: 200 }}>
      {data.map((d, i) => {
        const x = i * bw + bw / 2;
        const lo = 180 - ((d.low ?? 0) / max) * 160;
        const hi = 180 - ((d.high ?? d.count) / max) * 160;
        const mid = 180 - (d.count / max) * 160;
        const color = d.color || PALETTE[i % PALETTE.length];
        if (violin) {
          const w = bw * 0.35;
          return (
            <g key={i}>
              <path d={`M ${x} ${lo} C ${x - w} ${lo} ${x - w} ${mid} ${x} ${mid} C ${x + w} ${mid} ${x + w} ${lo} ${x} ${lo} Z`} fill={color} opacity={0.35} />
              <path d={`M ${x} ${mid} C ${x - w} ${mid} ${x - w} ${hi} ${x} ${hi} C ${x + w} ${hi} ${x + w} ${mid} ${x} ${mid} Z`} fill={color} opacity={0.35} />
              <line x1={x} y1={lo} x2={x} y2={hi} stroke={color} strokeWidth={1.5} />
            </g>
          );
        }
        return (
          <g key={i}>
            <line x1={x} y1={lo} x2={x} y2={hi} stroke={color} strokeWidth={1.5} />
            <rect x={x - bw * 0.25} y={Math.min(lo, mid)} width={bw * 0.5} height={Math.max(2, Math.abs(mid - lo))} fill={color} opacity={0.5} />
            <line x1={x - bw * 0.25} y1={mid} x2={x + bw * 0.25} y2={mid} stroke={color} strokeWidth={2} />
          </g>
        );
      })}
      {data.map((d, i) => <text key={`l-${i}`} x={i * bw + bw / 2} y={175} fontSize={8} textAnchor="middle" fill={labelColor(isDark)}>{d.label}</text>)}
    </svg>
  );
};

// ═══════════════════════════════════════════════════════════════════════
// CARTESIAN CUSTOM — slope / ridgeline / horizon
// ═══════════════════════════════════════════════════════════════════════

const SlopeChart: React.FC<{ data: GraphDataItem[]; isDark: boolean }> = ({ data, isDark }) => {
  const max = Math.max(1, ...data.map((d) => Math.max(d.count, d.value2 ?? 0)));
  const H = 160, leftX = 60, rightX = 260;
  return (
    <svg viewBox="0 0 320 190" style={{ width: "100%", height: 200 }}>
      <text x={leftX} y={14} fontSize={9} fill={mutedColor(isDark)} textAnchor="middle">Min</text>
      <text x={rightX} y={14} fontSize={9} fill={mutedColor(isDark)} textAnchor="middle">Max</text>
      {data.map((d, i) => {
        const y1 = H - (d.count / max) * H + 20;
        const y2 = H - ((d.value2 ?? d.count) / max) * H + 20;
        const color = d.color || PALETTE[i % PALETTE.length];
        return (
          <g key={i}>
            <line x1={leftX} y1={y1} x2={rightX} y2={y2} stroke={color} strokeWidth={2} />
            <circle cx={leftX} cy={y1} r={4} fill={color} />
            <circle cx={rightX} cy={y2} r={4} fill={color} />
            <text x={leftX - 6} y={y1 + 3} fontSize={9} textAnchor="end" fill={labelColor(isDark)}>{d.label}</text>
          </g>
        );
      })}
    </svg>
  );
};

const RidgelinePlot: React.FC<{ series: { name: string; data: { label: string; count: number }[] }[]; isDark: boolean }> = ({ series, isDark }) => {
  if (series.length === 0) return <EmptyState isDark={isDark} />;
  const W = 320, bandH = 34;
  const max = Math.max(1, ...series.flatMap((s) => s.data.map((d) => d.count)));
  return (
    <svg viewBox={`0 0 ${W} ${bandH * series.length + 10}`} style={{ width: "100%", height: bandH * series.length + 20 }}>
      {series.map((s, si) => {
        const baseY = bandH * (si + 1);
        const pts = s.data.map((d, i) => {
          const x = (W / Math.max(1, s.data.length - 1)) * i;
          const y = baseY - (d.count / max) * bandH * 1.6;
          return `${x},${y}`;
        });
        const path = `M 0,${baseY} L ${pts.join(" L ")} L ${W},${baseY} Z`;
        return (
          <g key={s.name}>
            <path d={path} fill={PALETTE[si % PALETTE.length]} opacity={0.5} stroke={PALETTE[si % PALETTE.length]} strokeWidth={1} />
            <text x={4} y={baseY - 2} fontSize={8} fill={labelColor(isDark)}>{s.name}</text>
          </g>
        );
      })}
    </svg>
  );
};

const HorizonChart: React.FC<{ data: GraphDataItem[]; isDark: boolean }> = ({ data }) => {
  const max = Math.max(1, ...data.map((d) => d.count));
  const bands = 3;
  const bandStep = max / bands;
  const W = 320, H = 60;
  const bw = W / Math.max(1, data.length);
  const colors = ["#0f766e", "#11c1ca", "#67e8f9"];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: 80 }}>
      {data.map((d, i) => {
        const x = i * bw;
        let remaining = d.count;
        return Array.from({ length: bands }).map((_, b) => {
          const seg = Math.max(0, Math.min(bandStep, remaining));
          remaining -= seg;
          const h = (seg / bandStep) * H;
          return <rect key={b} x={x} y={H - h} width={Math.max(1, bw - 1)} height={h} fill={colors[b]} opacity={0.85} />;
        });
      })}
    </svg>
  );
};

// ═══════════════════════════════════════════════════════════════════════
// SHARED HELPERS
// ═══════════════════════════════════════════════════════════════════════

const Legend: React.FC<{ data: GraphDataItem[]; isDark: boolean }> = ({ data, isDark }) => (
  <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "center", marginTop: 10 }}>
    {data.map((d, i) => (
      <span key={i} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10, color: labelColor(isDark) }}>
        <span style={{ width: 8, height: 8, borderRadius: 2, background: d.color || PALETTE[i % PALETTE.length] }} />
        {d.label} ({d.count})
      </span>
    ))}
  </div>
);

const EmptyState: React.FC<{ isDark: boolean }> = ({ isDark }) => (
  <div style={{ fontSize: 11, color: mutedColor(isDark), textAlign: "center", padding: 20 }}>Not enough relational data to render this chart.</div>
);

