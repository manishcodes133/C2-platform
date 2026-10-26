"""Resolves a free-text chart request ("donut graph", "sankey diagram", ...)
to one of ~77 canonical chart types and builds a GraphData payload for it
from real, already-aggregated alert data (severity/status breakdowns, the
severity x status matrix, occurrence-count spread, time buckets, and the
representative alert samples) — never fabricated placeholder numbers.

Every canonical chart_type maps to a RENDER FAMILY on the frontend
(IntelliAlertGraph dispatches on chart_type -> family). Which GraphData
fields get populated depends on the family, not the individual chart_type:
cartesian/radial families use `data` (+`series` for grouped/stacked), the
scatter family uses `points`, the grid family reuses `data` with the
low/high/value2/target/group extras, the hierarchy family uses `hierarchy`,
and the relational family uses `nodes`/`links`.
"""

import re
from typing import Any, Dict, List, Optional, Tuple

from app.features.intelli_search.schemas import GraphData, GraphDataItem

# Ordered MOST-specific phrase first, so e.g. "grouped bar chart" resolves
# before the generic "bar chart" entry would otherwise swallow it, and
# "geographic heatmap" resolves before the bare "heatmap" entry.
CHART_ALIASES: List[Tuple[str, List[str]]] = [
    ("hexagonal_binning", ["hexagonal binning", "hexbin", "hex bin"]),
    ("contour_plot", ["contour plot", "contour chart"]),
    ("connected_scatter_plot", ["connected scatter"]),
    ("categorical_scatter_plot", ["categorical scatter"]),
    ("bubble_chart", ["bubble chart", "bubble plot"]),
    ("quadrant_chart", ["quadrant chart", "quadrant plot"]),
    ("scatter_plot", ["scatter plot", "scatter chart", "scattergram", "scatter graph"]),
    ("grouped_bar_chart", ["grouped bar", "grouped column"]),
    ("stacked_bar_chart", ["stacked bar", "stacked column"]),
    ("diverging_bar_chart", ["diverging bar"]),
    ("lollipop_chart", ["lollipop"]),
    ("bullet_chart", ["bullet chart", "bullet graph"]),
    ("dumbbell_chart", ["dumbbell"]),
    ("dot_plot", ["dot plot"]),
    ("range_chart", ["range chart"]),
    ("population_pyramid", ["population pyramid"]),
    ("pictogram", ["pictogram"]),
    ("icon_array", ["icon array"]),
    ("icon_chart", ["icon chart"]),
    ("radial_bar_chart", ["radial bar"]),
    ("radial_histogram", ["radial histogram"]),
    ("parallel_coordinates", ["parallel coordinates", "parallel coordinate"]),
    ("nightingale_chart", ["nightingale", "rose chart", "polar area"]),
    ("sunburst_chart", ["sunburst"]),
    ("waterfall_chart", ["waterfall"]),
    ("matrix_chart", ["matrix chart"]),
    ("small_multiples", ["small multiples", "small multiple"]),
    ("word_cloud", ["word cloud", "wordcloud", "tag cloud"]),
    ("slope_chart", ["slope chart", "slope graph"]),
    ("table_chart", ["table chart", "as a table", "in a table", "show table", "table view"]),
    ("semi_circle_donut_chart", ["semi-circle donut", "semi circle donut", "half donut", "half-donut"]),
    ("donut_chart", ["donut", "doughnut"]),
    ("waffle_chart", ["waffle"]),
    ("marimekko_chart", ["marimekko"]),
    ("circular_treemap", ["circular treemap"]),
    ("convex_treemap", ["convex treemap"]),
    ("treemap", ["treemap", "tree map"]),
    ("dendrogram", ["dendrogram"]),
    ("venn_diagram", ["venn diagram", "venn chart"]),
    ("euler_diagram", ["euler diagram"]),
    ("circular_gauge", ["circular gauge", "gauge chart", "speedometer"]),
    ("pyramid_chart", ["pyramid chart", "pyramid graph"]),
    ("funnel_chart", ["funnel chart", "funnel & pyramid", "funnel and pyramid", "funnel graph", "funnel"]),
    ("stream_graph", ["stream graph", "streamgraph"]),
    ("bump_area_chart", ["bump area"]),
    ("bump_chart", ["bump chart"]),
    ("stacked_area_chart", ["stacked area"]),
    ("area_chart", ["area chart", "area graph"]),
    ("spline_chart", ["spline"]),
    ("step_line_chart", ["step line", "step chart"]),
    ("candlestick_chart", ["candlestick"]),
    ("ohlc_chart", ["ohlc"]),
    ("gantt_chart", ["gantt"]),
    ("barcode_chart", ["barcode"]),
    ("ridgeline_plot", ["ridgeline"]),
    ("horizon_chart", ["horizon chart"]),
    ("density_plot", ["density plot"]),
    ("one_dimensional_heatmap", ["one-dimensional heatmap", "one dimensional heatmap", "1d heatmap"]),
    ("geographic_heatmap", ["geographic heatmap", "geo heatmap"]),
    ("heatmap", ["heatmap", "heat map"]),
    ("histogram", ["histogram"]),
    ("strip_plot", ["strip plot"]),
    ("jitter_plot", ["jitter"]),
    ("beeswarm_chart", ["beeswarm"]),
    ("box_chart", ["box chart", "box plot", "boxplot"]),
    ("violin_plot", ["violin"]),
    ("choropleth_map", ["choropleth"]),
    ("tile_map", ["tile map", "tilemap"]),
    ("chord_diagram", ["chord diagram"]),
    ("arc_diagram", ["arc diagram"]),
    ("sankey", ["sankey"]),
    ("network_diagram", ["network diagram", "network graph"]),
    ("flowchart", ["flowchart", "flow chart"]),
    ("line_chart", ["line chart", "line graph"]),
    ("column_chart", ["column chart"]),
    ("bar_chart", ["horizontal bar", "bar chart"]),
    ("radar_chart", ["radar chart", "spider chart", "spider graph"]),
    ("pie_chart", ["pie chart", "pie graph"]),
]

# Low-priority bare-word fallback, only tried when nothing in CHART_ALIASES
# matched. Word-boundary only, so "occupied" never triggers "pie" and
# "barcode" never triggers "bar". Only reached from an already-graph-intent
# query (is_graph_only gates entry), so ambiguity here is low-stakes.
_BARE_WORD_FALLBACK: List[Tuple[str, List[str]]] = [
    ("donut_chart", ["donut", "doughnut"]),
    ("pie_chart", ["pie"]),
    ("treemap", ["treemap"]),
    ("sankey", ["sankey"]),
    ("radar_chart", ["radar"]),
    ("funnel_chart", ["funnel"]),
    ("histogram", ["histogram"]),
    ("line_chart", ["line"]),
    ("bar_chart", ["bar"]),
    ("column_chart", ["column"]),
]

# Which frontend render family each canonical chart_type belongs to. The
# frontend dispatches purely on this, not on chart_type strings directly.
CHART_FAMILY: Dict[str, str] = {}
for _key in [
    "bar_chart", "column_chart", "grouped_bar_chart", "stacked_bar_chart",
    "diverging_bar_chart", "population_pyramid", "histogram", "radial_histogram",
    "line_chart", "spline_chart", "step_line_chart", "area_chart",
    "stacked_area_chart", "stream_graph", "bump_chart", "bump_area_chart",
    "slope_chart", "waterfall_chart", "density_plot", "ridgeline_plot",
    "horizon_chart",
]:
    CHART_FAMILY[_key] = "cartesian"
for _key in [
    "pie_chart", "donut_chart", "semi_circle_donut_chart", "nightingale_chart",
    "circular_gauge", "radial_bar_chart", "funnel_chart", "pyramid_chart",
    "radar_chart",
]:
    CHART_FAMILY[_key] = "radial"
for _key in [
    "scatter_plot", "bubble_chart", "connected_scatter_plot",
    "categorical_scatter_plot", "quadrant_chart", "strip_plot", "jitter_plot",
    "beeswarm_chart",
]:
    CHART_FAMILY[_key] = "scatter"
for _key in [
    "dot_plot", "dumbbell_chart", "lollipop_chart", "range_chart",
    "bullet_chart", "box_chart", "violin_plot",
]:
    CHART_FAMILY[_key] = "range"
for _key in [
    "heatmap", "matrix_chart", "one_dimensional_heatmap", "waffle_chart",
    "icon_array", "pictogram", "icon_chart", "small_multiples", "table_chart",
    "word_cloud", "hexagonal_binning", "contour_plot", "gantt_chart",
    "candlestick_chart", "ohlc_chart", "barcode_chart",
]:
    CHART_FAMILY[_key] = "grid"
for _key in ["treemap", "circular_treemap", "convex_treemap", "sunburst_chart", "dendrogram", "marimekko_chart"]:
    CHART_FAMILY[_key] = "hierarchy"
for _key in ["sankey", "chord_diagram", "arc_diagram", "network_diagram", "flowchart", "venn_diagram", "euler_diagram"]:
    CHART_FAMILY[_key] = "relational"
CHART_FAMILY["parallel_coordinates"] = "parallel"
for _key in ["geographic_heatmap", "choropleth_map", "tile_map"]:
    CHART_FAMILY[_key] = "geo"

SEVERITY_COLOR = {
    "CRITICAL": "#ff4d4f",
    "HIGH": "#fa8c16",
    "MEDIUM": "#11c1ca",
    "LOW": "#10b981",
}
_SEVERITY_RANK = {"CRITICAL": 4, "HIGH": 3, "MEDIUM": 2, "LOW": 1}


def resolve_chart_type_strict(q_lower: str) -> Optional[str]:
    """Matches only the distinctive CHART_ALIASES phrases (no bare-word
    fallback) — safe to use for detecting graph INTENT itself, since none of
    these phrases plausibly appear in an unrelated alert/asset query."""
    for canonical, phrases in CHART_ALIASES:
        for phrase in phrases:
            if phrase in q_lower:
                return canonical
    return None


def resolve_chart_type(q_lower: str) -> Optional[str]:
    """Full resolution including the bare-word fallback. Only call this once
    graph intent is already established some other way (e.g. the query also
    contains "graph"/"chart"/"plot"), since bare words like "bar" or "line"
    are too ambiguous to use as an intent signal on their own."""
    strict = resolve_chart_type_strict(q_lower)
    if strict:
        return strict
    for canonical, words in _BARE_WORD_FALLBACK:
        for w in words:
            if re.search(rf"\b{re.escape(w)}\b", q_lower):
                return canonical
    return None


def _severity_items(severity_breakdown: Dict[str, int]) -> List[GraphDataItem]:
    return [
        GraphDataItem(label=k, count=v, color=SEVERITY_COLOR.get(k.upper(), "#11c1ca"))
        for k, v in severity_breakdown.items()
    ]


def _hour_of_day(created_at: str) -> float:
    # "YYYY-MM-DD HH:MM:SS UTC" -> hour as float
    try:
        return float(created_at[11:13])
    except (ValueError, IndexError):
        return 0.0


def build_graph_data(
    chart_type: Optional[str],
    q_lower: str,
    alerts_summary: Dict[str, Any],
    raw_alert_samples: List[Dict[str, Any]],
    total_alerts: int,
) -> GraphData:
    severity_breakdown: Dict[str, int] = alerts_summary.get("severity_breakdown", {})
    status_breakdown: Dict[str, int] = alerts_summary.get("status_breakdown", {})
    top_cameras_list = alerts_summary.get("top_cameras_by_alerts", [])
    time_series_buckets = alerts_summary.get("time_series_buckets", [])
    occurrence_stats: Dict[str, Dict[str, float]] = alerts_summary.get("occurrence_stats_by_severity", {})
    matrix_rows: List[Dict[str, Any]] = alerts_summary.get("severity_status_matrix", [])
    most_frequent_types = alerts_summary.get("most_frequent_alert_types", [])

    chart_type = chart_type or "column_chart"
    family = CHART_FAMILY.get(chart_type, "cartesian")

    # ── Which DATA DIMENSION to plot (severity/status/camera/time) is
    # independent of chart_type, same as before chart-shape support existed.
    if "status" in q_lower:
        dimension = "status"
    elif any(w in q_lower for w in ["camera", "cameras", "intersection", "intersections", "source"]) and top_cameras_list:
        dimension = "camera"
    elif "time" in q_lower or "trend" in q_lower or "hour" in q_lower:
        dimension = "time"
    elif "severity" in q_lower:
        dimension = "severity"
    else:
        # Families that are inherently categorical (pie/donut/radial/grid/etc.)
        # default to severity; the cartesian family keeps its old default of
        # time, since that's what "show alerts graph" has always meant.
        dimension = "time" if family == "cartesian" and chart_type in (
            "line_chart", "spline_chart", "step_line_chart", "area_chart",
            "stacked_area_chart", "density_plot", "horizon_chart",
        ) else "severity"

    title_map = {
        "severity": "Alerts by Severity", "status": "Alerts by Status",
        "camera": "Alerts by Camera / Source", "time": "Alerts Over Time",
    }
    title = title_map[dimension]

    graph = GraphData(graph_type=dimension, chart_type=chart_type, title=title, total=total_alerts, data=[])

    # ═══════════════════════════════════════════════════════════════════
    # CARTESIAN family — bar/column/line/area and their variants
    # ═══════════════════════════════════════════════════════════════════
    if family == "cartesian":
        if chart_type in ("grouped_bar_chart", "stacked_bar_chart", "population_pyramid"):
            statuses = sorted({r["status"] for r in matrix_rows})
            series = []
            for st in statuses:
                series.append({
                    "name": st,
                    "data": [
                        {"label": sev, "count": next((r["count"] for r in matrix_rows if r["severity"] == sev and r["status"] == st), 0)}
                        for sev in severity_breakdown.keys()
                    ],
                })
            graph.series = series
            graph.data = _severity_items(severity_breakdown)
            graph.title = f"Alerts by Severity x Status ({'Pyramid' if chart_type == 'population_pyramid' else 'Grouped' if chart_type == 'grouped_bar_chart' else 'Stacked'})"
        elif chart_type == "diverging_bar_chart":
            resolved_like = {"RESOLVED", "ACKNOWLEDGED", "ACK"}
            items = []
            for sev in severity_breakdown.keys():
                resolved_cnt = sum(r["count"] for r in matrix_rows if r["severity"] == sev and r["status"] in resolved_like)
                unresolved_cnt = sum(r["count"] for r in matrix_rows if r["severity"] == sev and r["status"] not in resolved_like)
                items.append(GraphDataItem(label=sev, count=resolved_cnt, value2=-unresolved_cnt, color=SEVERITY_COLOR.get(sev, "#11c1ca")))
            graph.data = items
            graph.title = "Resolved (+) vs Unresolved (-) by Severity"
        elif chart_type in ("slope_chart",):
            graph.data = [
                GraphDataItem(label=sev, count=st.get("min", 0), value2=st.get("max", 0))
                for sev, st in occurrence_stats.items()
            ]
            graph.title = "Occurrence Count: Min -> Max by Severity"
        elif chart_type == "waterfall_chart":
            graph.data = _severity_items(severity_breakdown)
        elif dimension == "time":
            graph.data = [GraphDataItem(label=b["label"], count=b["count"]) for b in time_series_buckets] or [GraphDataItem(label="N/A", count=0)]
            if chart_type in ("stacked_area_chart", "stream_graph", "bump_chart", "bump_area_chart", "ridgeline_plot"):
                # No severity-over-time aggregate exists yet, so these use the
                # severity x status matrix as their series breakdown instead —
                # still real data, just a categorical breakdown rather than a
                # true time series.
                statuses = sorted({r["status"] for r in matrix_rows})
                graph.series = [
                    {"name": st, "data": [{"label": sev, "count": next((r["count"] for r in matrix_rows if r["severity"] == sev and r["status"] == st), 0)} for sev in severity_breakdown.keys()]}
                    for st in statuses
                ]
        elif dimension == "camera":
            graph.data = [GraphDataItem(label=c["camera_name"], count=c["alert_count"]) for c in top_cameras_list]
        elif dimension == "status":
            graph.data = [GraphDataItem(label=k, count=v) for k, v in status_breakdown.items()]
        else:
            graph.data = _severity_items(severity_breakdown)

    # ═══════════════════════════════════════════════════════════════════
    # RADIAL family — pie/donut/radar/funnel/gauge and variants
    # ═══════════════════════════════════════════════════════════════════
    elif family == "radial":
        if chart_type == "circular_gauge":
            crit = severity_breakdown.get("CRITICAL", 0)
            graph.data = [
                GraphDataItem(label="CRITICAL", count=crit, color="#ff4d4f"),
                GraphDataItem(label="Other", count=max(total_alerts - crit, 0), color="#1e293b"),
            ]
            graph.title = "Critical Share of Total Alerts"
        elif chart_type == "sunburst_chart":
            graph.data = _severity_items(severity_breakdown)
            graph.hierarchy = _build_hierarchy(matrix_rows, severity_breakdown, total_alerts)
        elif chart_type == "radar_chart":
            statuses = sorted({r["status"] for r in matrix_rows})
            graph.series = [
                {"name": st, "data": [{"label": sev, "count": next((r["count"] for r in matrix_rows if r["severity"] == sev and r["status"] == st), 0)} for sev in severity_breakdown.keys()]}
                for st in statuses
            ]
            graph.data = _severity_items(severity_breakdown)
        elif dimension == "status":
            graph.data = [GraphDataItem(label=k, count=v) for k, v in status_breakdown.items()]
        elif dimension == "camera":
            graph.data = [GraphDataItem(label=c["camera_name"], count=c["alert_count"]) for c in top_cameras_list]
        else:
            graph.data = _severity_items(severity_breakdown)

    # ═══════════════════════════════════════════════════════════════════
    # SCATTER family — per-alert points: x=hour-of-day, y=occurrence_count
    # ═══════════════════════════════════════════════════════════════════
    elif family == "scatter":
        points = []
        for a in raw_alert_samples:
            sev = (a.get("severity") or "MEDIUM").upper()
            points.append({
                "x": _hour_of_day(a.get("created_at", "")),
                "y": a.get("occurrence_count", 1),
                "z": a.get("occurrence_count", 1),
                "label": a.get("alert_type") or a.get("alert_name") or "Alert",
                "color": SEVERITY_COLOR.get(sev, "#11c1ca"),
                "group": sev,
            })
        graph.points = points
        graph.x_label = "Hour of Day"
        graph.y_label = "Occurrence Count"
        graph.title = f"Alerts — {chart_type.replace('_', ' ').title()}"
        graph.data = _severity_items(severity_breakdown)

    # ═══════════════════════════════════════════════════════════════════
    # RANGE family — min/avg/max occurrence_count per severity
    # ═══════════════════════════════════════════════════════════════════
    elif family == "range":
        items = []
        for sev, st in occurrence_stats.items():
            items.append(GraphDataItem(
                label=sev, count=st.get("avg", 0), low=st.get("min", 0), high=st.get("max", 0),
                value2=st.get("max", 0), target=st.get("avg", 0),
                color=SEVERITY_COLOR.get(sev, "#11c1ca"),
            ))
        graph.data = items
        graph.title = "Occurrence Count Range by Severity"

    # ═══════════════════════════════════════════════════════════════════
    # GRID family — heatmap/matrix/waffle/icon/table/word-cloud/gantt/ohlc
    # ═══════════════════════════════════════════════════════════════════
    elif family == "grid":
        if chart_type in ("heatmap", "matrix_chart", "one_dimensional_heatmap"):
            graph.data = [
                GraphDataItem(label=r["severity"], group=r["status"], count=r["count"], color=SEVERITY_COLOR.get(r["severity"], "#11c1ca"))
                for r in matrix_rows
            ]
        elif chart_type == "word_cloud":
            graph.data = [GraphDataItem(label=t["type"], count=t["count"]) for t in most_frequent_types]
        elif chart_type == "small_multiples":
            statuses = sorted({r["status"] for r in matrix_rows})
            graph.series = [
                {"name": sev, "data": [{"label": st, "count": next((r["count"] for r in matrix_rows if r["severity"] == sev and r["status"] == st), 0)} for st in statuses]}
                for sev in severity_breakdown.keys()
            ]
            graph.data = _severity_items(severity_breakdown)
        elif chart_type == "table_chart":
            graph.data = [
                GraphDataItem(label=r["severity"], group=r["status"], count=r["count"])
                for r in matrix_rows
            ] or _severity_items(severity_breakdown)
        elif chart_type in ("hexagonal_binning", "contour_plot"):
            points = [
                {"x": _hour_of_day(a.get("created_at", "")), "y": a.get("occurrence_count", 1), "label": a.get("alert_type", "Alert")}
                for a in raw_alert_samples
            ]
            graph.points = points
            graph.x_label = "Hour of Day"
            graph.y_label = "Occurrence Count"
            graph.data = _severity_items(severity_breakdown)
        elif chart_type == "gantt_chart":
            items = []
            for a in raw_alert_samples[:15]:
                items.append(GraphDataItem(
                    label=a.get("alert_type") or "Alert", count=1,
                    start=_hour_of_day(a.get("created_at", "")), duration=1,
                    color=SEVERITY_COLOR.get((a.get("severity") or "MEDIUM").upper(), "#11c1ca"),
                ))
            graph.data = items
        elif chart_type in ("candlestick_chart", "ohlc_chart"):
            items = []
            running = 0.0
            for b in time_series_buckets:
                o = running
                c = b["count"]
                items.append(GraphDataItem(label=b["label"], count=c, open=o, close=c, low=min(o, c), high=max(o, c) + 1))
                running = c
            graph.data = items or [GraphDataItem(label="N/A", count=0, open=0, close=0, low=0, high=0)]
        elif chart_type == "barcode_chart":
            graph.data = [GraphDataItem(label=b["label"], count=b["count"]) for b in time_series_buckets]
        else:
            # waffle/icon_array/pictogram/icon_chart
            graph.data = _severity_items(severity_breakdown)

    # ═══════════════════════════════════════════════════════════════════
    # HIERARCHY family — treemap/sunburst/dendrogram/marimekko
    # ═══════════════════════════════════════════════════════════════════
    elif family == "hierarchy":
        graph.hierarchy = _build_hierarchy(matrix_rows, severity_breakdown, total_alerts)
        graph.data = _severity_items(severity_breakdown)

    # ═══════════════════════════════════════════════════════════════════
    # RELATIONAL family — sankey/chord/arc/network/flowchart/venn/euler
    # ═══════════════════════════════════════════════════════════════════
    elif family == "relational":
        if chart_type in ("venn_diagram", "euler_diagram"):
            crit = severity_breakdown.get("CRITICAL", 0)
            unresolved = sum(v for k, v in status_breakdown.items() if k in ("NEW", "ACTIVE"))
            both = sum(r["count"] for r in matrix_rows if r["severity"] == "CRITICAL" and r["status"] in ("NEW", "ACTIVE"))
            graph.nodes = [
                {"id": "A", "label": "CRITICAL", "value": crit},
                {"id": "B", "label": "UNRESOLVED", "value": unresolved},
            ]
            graph.links = [{"source": "A", "target": "B", "value": both}]
            graph.title = "Critical vs Unresolved Alert Overlap"
        else:
            sev_nodes = [{"id": f"s:{sev}", "label": sev, "value": cnt, "color": SEVERITY_COLOR.get(sev, "#11c1ca")} for sev, cnt in severity_breakdown.items()]
            stat_nodes = [{"id": f"t:{st}", "label": st, "value": cnt} for st, cnt in status_breakdown.items()]
            graph.nodes = sev_nodes + stat_nodes
            graph.links = [
                {"source": f"s:{r['severity']}", "target": f"t:{r['status']}", "value": r["count"]}
                for r in matrix_rows
            ]
            graph.title = "Severity -> Status Flow"
        graph.data = _severity_items(severity_breakdown)

    # ═══════════════════════════════════════════════════════════════════
    # PARALLEL COORDINATES — severity rank / occurrence_count / hour
    # ═══════════════════════════════════════════════════════════════════
    elif family == "parallel":
        points = []
        for a in raw_alert_samples:
            sev = (a.get("severity") or "MEDIUM").upper()
            points.append({
                "x": _SEVERITY_RANK.get(sev, 2),
                "y": a.get("occurrence_count", 1),
                "z": _hour_of_day(a.get("created_at", "")),
                "label": a.get("alert_type") or "Alert",
                "color": SEVERITY_COLOR.get(sev, "#11c1ca"),
            })
        graph.points = points
        graph.x_label = "Severity Rank"
        graph.y_label = "Occurrence Count"

    # ═══════════════════════════════════════════════════════════════════
    # GEO family — handled by the caller via alert lat/lon + Leaflet, but
    # still populate a sensible data fallback in case chart rendering falls
    # back to a generic chart for any reason.
    # ═══════════════════════════════════════════════════════════════════
    elif family == "geo":
        graph.data = _severity_items(severity_breakdown)

    if not graph.data and not graph.series and not graph.points and not graph.nodes and not graph.hierarchy:
        graph.data = [GraphDataItem(label="No data", count=0)]

    return graph


def _build_hierarchy(matrix_rows: List[Dict[str, Any]], severity_breakdown: Dict[str, int], total: int) -> Dict[str, Any]:
    children = []
    for sev, cnt in severity_breakdown.items():
        sub = [
            {"name": r["status"], "value": r["count"]}
            for r in matrix_rows if r["severity"] == sev
        ]
        children.append({"name": sev, "value": cnt, "color": SEVERITY_COLOR.get(sev, "#11c1ca"), "children": sub})
    return {"name": "Alerts", "value": total, "children": children}
