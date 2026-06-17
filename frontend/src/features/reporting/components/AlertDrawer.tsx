interface Props {
  open: boolean;
  selectedDate: string;
  alertDetails: any;
  onClose: () => void;
}

export default function AlertDrawer({
  open,
  selectedDate,
  alertDetails,
  onClose,
}: Props) {
  if (!open || !alertDetails) {
    return null;
  }

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        right: 0,
        width: 420,
        height: "100vh",
        background: "#111827",
        padding: 24,
        color: "#fff",
        zIndex: 9999,
        overflowY: "auto",
        borderLeft:
          "1px solid rgba(255,255,255,.08)",
      }}
    >
      <button onClick={onClose}>
        Close
      </button>

      <h2>{selectedDate}</h2>

      <div
        style={{
          display: "grid",
          gap: 10,
        }}
      >
        <DrawerRow
          label="Total"
          value={alertDetails.total}
        />

        <DrawerRow
          label="Critical"
          value={alertDetails.critical}
        />

        <DrawerRow
          label="Warning"
          value={alertDetails.warning}
        />

        <DrawerRow
          label="Info"
          value={alertDetails.info}
        />
      </div>
    </div>
  );
}

function DrawerRow({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        padding: 12,
        borderRadius: 8,
        background:
          "rgba(255,255,255,.05)",
      }}
    >
      <span>{label}</span>

      <strong>{value}</strong>
    </div>
  );
}