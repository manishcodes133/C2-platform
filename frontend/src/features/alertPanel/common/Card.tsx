export default function Card({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        background: "rgba(15, 23, 42, 0.55)", // glass
        backdropFilter: "blur(14px)",
        WebkitBackdropFilter: "blur(14px)",

        borderRadius: 16,
        padding: 16,

        border: "1px solid rgba(255,255,255,0.08)",

        boxShadow: `
          inset 0 0 0.5px rgba(255,255,255,0.1),
          0 10px 30px rgba(0,0,0,0.6)
        `,

        transition: "all 0.3s ease",
        height: "100%",
      }}
    >
      {children}
    </div>
  );
}