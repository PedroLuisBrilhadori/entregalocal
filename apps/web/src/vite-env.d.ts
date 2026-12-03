/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** API base URL (apps/api). Default: http://localhost:3000 */
  readonly VITE_API_URL?: string;
  /** OSRM base URL (route tracing on the map). Default: http://localhost:5001 */
  readonly VITE_OSRM_URL?: string;
}
