import { IconAlert } from './icons';

/** Offline API notice — displayed data comes from demo mock. */
export function OfflineNotice({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <div className="mb-4 flex items-start gap-2.5 rounded-lg bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800 ring-1 ring-inset ring-amber-500/30">
      <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
      <span>
        <strong className="font-semibold">Offline API</strong> — displaying demo data
        (Cravinhos mock). Start the API in <code className="rounded bg-amber-100 px-1">apps/api</code> for
        real data.
      </span>
    </div>
  );
}
