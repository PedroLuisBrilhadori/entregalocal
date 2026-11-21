/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL base da API (apps/api). Default: http://localhost:3000 */
  readonly VITE_API_URL?: string;
  /** URL base do OSRM (traçado das rotas no mapa). Default: http://localhost:5001 */
  readonly VITE_OSRM_URL?: string;
}
