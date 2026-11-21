import { IconAlert } from './icons';

/** Aviso de API offline — os dados exibidos vêm do mock de demonstração. */
export function OfflineNotice({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <div className="mb-4 flex items-start gap-2.5 rounded-lg bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800 ring-1 ring-inset ring-amber-500/30">
      <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
      <span>
        <strong className="font-semibold">API offline</strong> — exibindo dados de demonstração
        (mock de Cravinhos). Suba a API em <code className="rounded bg-amber-100 px-1">apps/api</code> para
        dados reais.
      </span>
    </div>
  );
}
