import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// ── Vendor chunk groups ──────────────────────────────────────────────────────
// Keeping heavy libraries in separate chunks ensures they're only downloaded
// when the module that uses them is first visited, and cached independently.

const reactPackages = ["/react/", "/react-dom/", "/react-router-dom/", "/scheduler/"];
const mapPackages = ["/leaflet/", "/react-leaflet/", "/leaflet-draw/", "/leaflet-ellipse/", "/leaflet.heat/"];
const rechartsPackages = ["/recharts/"];
const chartCorePackages = ["/victory-vendor/", "/d3-", "/internmap/"];
const pdfPackages = ["/jspdf/", "/jspdf-autotable/"];
const canvasExportPackages = ["/html2canvas/"];
const echartsPackages = ["/echarts/", "/echarts-for-react/", "/zrender/"];
const plotlyPackages = ["/plotly.js/", "/react-plotly.js/"];
const threePackages = ["/three/"];
const videoPackages = ["/mpegts.js/"];

function matchesAnyPackage(id: string, packages: string[]) {
  return packages.some((packageName) => id.includes(packageName));
}

export default defineConfig({
  plugins: [react(), {
    name: "csp-safe-global-object",
    // Legacy dependency fallbacks dynamically evaluate a constant just to find
    // the global object. Our ES2020 browser target provides globalThis directly.
    enforce: "pre",
    transform(code, id) {
      if (!id.replace(/\\/g, "/").includes("/node_modules/")) return null;
      const updated = code.replace(/\bFunction\(\s*(['"`])return this;?\1\s*\)\(\)/g, "globalThis");
      return updated === code ? null : { code: updated, map: null };
    },
  }],
  build: {
    // Target modern browsers for smaller output
    target: "es2020",
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) {
            return undefined;
          }
          if (matchesAnyPackage(id, reactPackages)) {
            return "react-vendor";
          }
          if (matchesAnyPackage(id, mapPackages)) {
            return "map-vendor";
          }
          if (matchesAnyPackage(id, rechartsPackages)) {
            return "recharts-vendor";
          }
          if (matchesAnyPackage(id, chartCorePackages)) {
            return "chart-core-vendor";
          }
          if (matchesAnyPackage(id, pdfPackages)) {
            return "pdf-vendor";
          }
          if (matchesAnyPackage(id, canvasExportPackages)) {
            return "canvas-export-vendor";
          }
          if (matchesAnyPackage(id, echartsPackages)) {
            return "echarts-vendor";
          }
          if (matchesAnyPackage(id, plotlyPackages)) {
            return "plotly-vendor";
          }
          if (matchesAnyPackage(id, threePackages)) {
            return "three-vendor";
          }
          if (matchesAnyPackage(id, videoPackages)) {
            return "video-vendor";
          }
          // Catch remaining large node_modules in a shared vendor chunk
          // to avoid duplicating them across route chunks
          return "vendor";
        },
      },
    },
  },
  server: {
    host: "0.0.0.0",
    port: 3000,
    watch: {
      usePolling: true   // 🔥 IMPORTANT for Docker
    },
    proxy: {
      // Proxy API requests to FastAPI backend
      '/api': {
        // target: 'http://localhost:8000',
        target: "http://host.docker.internal:8000",
        changeOrigin: true,
        // WebSocket support
        ws: true,
      },
    },
  },
});
