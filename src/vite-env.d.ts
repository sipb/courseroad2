/// <reference types="vite/client" />

interface ViteTypeOptions {
  // disallows unknown keys
  strictImportMetaEnv: unknown;
}

interface ImportMetaEnv {
  readonly VITE_URL: string;
  readonly VITE_FIREROAD_URL: string;
  /** Where the old CourseRoad lives; unset hides the link to it. */
  readonly VITE_LEGACY_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

// vite-imagetools inline query type declaration
declare module "*&inline" {
  const src: string;
  export default src;
}

/** Built from src/design/departmentPalette.ts; see vite.config.ts. */
declare module "virtual:department-colors.css";
