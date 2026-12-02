/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type PluginOption } from "vite";
import vue from "@vitejs/plugin-vue";
import VueRouter from "vue-router/vite";
import { imagetools } from "vite-imagetools";
import { departmentColorsCss } from "./src/design/departmentPalette.ts";

/**
 * Build-only CSP meta tag. The authoritative policy is the
 * Content-Security-Policy header in the deploy .htaccess files; this meta
 * tag is the fallback for hosts that strip headers. It is injected at
 * build time only; the dev server needs eval and websockets for HMR,
 * which the policy forbids. frame-ancestors and the non-CSP headers
 * cannot be expressed in a meta tag and live in .htaccess alone.
 */
const cspMeta = (mode: string): PluginOption => ({
  name: "csp-meta",
  apply: "build",
  transformIndexHtml() {
    const fireroad = loadEnv(mode, process.cwd()).VITE_FIREROAD_URL;
    const csp = [
      "default-src 'self'",
      "script-src 'self' https://analytics.mit.edu",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      `connect-src 'self' data: ${fireroad} https://analytics.mit.edu`,
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; ");
    return [
      {
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: csp },
        injectTo: "head-prepend",
      },
    ];
  },
});

/** Serves the department palette (src/design/departmentPalette.ts) as a
 *  stylesheet, so the CSS is built from source rather than committed. */
const DEPARTMENT_COLORS = "virtual:department-colors.css";
const departmentColors = (): PluginOption => ({
  name: "department-colors",
  resolveId: (id) => (id === DEPARTMENT_COLORS ? `\0${id}` : undefined),
  load: (id) =>
    id === `\0${DEPARTMENT_COLORS}` ? departmentColorsCss() : undefined,
});

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    port: 8080,
  },
  base: mode === "staging" ? "/dev/" : "/",
  plugins: [
    VueRouter({
      // Loaders in src/loaders/ are re-exported into any page that
      // imports them, so vue-router's route scanner picks them up as
      // that route's data loader without a page hand-writing the export.
      experimental: { autoExportsDataLoaders: "src/loaders/**/*" },
      dts: "src/route-map.d.ts",
      // Only read by the experimental resolver, which this app doesn't
      // use; set so vue-router stops warning that the default will flip.
      caseSensitive: false,
    }),
    vue(),
    cspMeta(mode),
    imagetools(),
    departmentColors(),
  ],
  test: {
    // Lib tests are pure TS and run in node; jsdom is opt-in, for the
    // store specs here and via a file pragma where a lib spec touches
    // the DOM.
    environment: "node",
    projects: [
      {
        extends: true,
        test: {
          include: ["tests/unit/stores/**"],
          name: "stores",
          environment: "jsdom",
        },
      },
    ],
    include: ["tests/unit/**/*.spec.ts"],
    coverage: {
      provider: "v8",
      include: ["src/lib/**", "src/stores/**"],
      // Floors sit five points under the 2026-10-26 baseline: a ratchet
      // against regression, not a target.
      thresholds: {
        statements: 72,
        branches: 65,
        functions: 72,
        lines: 72,
      },
    },
  },
}));
