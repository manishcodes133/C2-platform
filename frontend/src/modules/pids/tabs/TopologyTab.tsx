/**
 * Topology tab — Network Manager → zones → devices tree.
 */

import { useEffect, useState } from "react";
import { RefreshCw, ChevronDown, ChevronRight } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import { pidsTopology } from "../api";
import type { PIDSTopologyNode } from "../api";
import Panel from "../components/Panel";
import StatusPill from "../components/StatusPill";

interface Props {
  onOpenDevice: (deviceId: string) => void;
}

export default function TopologyTab({ onOpenDevice }: Props) {
  const { theme } = useTheme();
  const [tree, setTree] = useState<PIDSTopologyNode | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await pidsTopology();
      setTree(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const t = window.setInterval(load, 20000);
    return () => window.clearInterval(t);
  }, []);

  return (
    <Panel
      title="Network Topology"
      action={
        <button onClick={load} style={btn(theme)}>
          <RefreshCw size={12} /> Refresh
        </button>
      }
    >
      {loading && !tree && (
        <div style={{ opacity: 0.6, fontSize: 12 }}>Loading …</div>
      )}
      {tree && (
        <TopologyNodeView node={tree} depth={0} onDeviceClick={onOpenDevice} />
      )}
    </Panel>
  );
}

function TopologyNodeView({
  node,
  depth,
  onDeviceClick,
}: {
  node: PIDSTopologyNode;
  depth: number;
  onDeviceClick: (id: string) => void;
}) {
  const { theme } = useTheme();
  const [open, setOpen] = useState(depth < 2);
  const hasChildren = node.children.length > 0;
  const isDevice = node.kind === "device";
  const deviceId = isDevice ? node.id.replace(/^device:/, "") : null;

  return (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "6px 6px",
          borderRadius: 4,
          cursor: hasChildren || isDevice ? "pointer" : "default",
        }}
        onClick={() => {
          if (isDevice && deviceId) {
            onDeviceClick(deviceId);
          } else if (hasChildren) {
            setOpen((v) => !v);
          }
        }}
      >
        <div style={{ paddingLeft: depth * 14 }} />
        {hasChildren ? (
          open ? <ChevronDown size={14} /> : <ChevronRight size={14} />
        ) : (
          <div style={{ width: 14 }} />
        )}
        <div
          style={{
            fontSize: 10,
            letterSpacing: 1,
            color: theme.colors.textSecondary ?? "#8fa0b8",
            textTransform: "uppercase",
            width: 96,
          }}
        >
          {node.kind.replace("_", " ")}
        </div>
        <div style={{ fontWeight: 500, flex: 1 }}>{node.label}</div>
        <StatusPill status={node.status} />
      </div>
      {hasChildren && open && (
        <div>
          {node.children.map((child) => (
            <TopologyNodeView
              key={child.id}
              node={child}
              depth={depth + 1}
              onDeviceClick={onDeviceClick}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function btn(theme: any): React.CSSProperties {
  return {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "6px 12px",
    fontSize: 11,
    letterSpacing: 0.5,
    background: theme.colors.surface,
    border: `1px solid ${theme.colors.border}`,
    borderRadius: 6,
    color: "inherit",
    cursor: "pointer",
  };
}
