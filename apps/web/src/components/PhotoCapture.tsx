import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, DEMO_COMPANY_ID } from '../api/client';
import { captureApi } from '../api/capture';
import { useSession } from '../api/auth';
import type { CaptureConfirmResult } from '../api/types';
import { IconAlert, IconCamera, IconCheck } from './icons';

const inputCls =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30';

/** Photo draft being edited — same parser fields, coordinates cleared when
 *  address changes (map search restores). */
interface EditableDraft {
  id: number;
  name: string;
  address: string;
  lat: number | null;
  lon: number | null;
}

/**
 * Batch photo capture (heart of driver mode — store also uses it in
 * "Add by photo" on orders page): photographs order slip → OCR + parser in
 * API → EDITABLE drafts (name, address, coordinate) → one click creates
 * orders and builds the driver's own route.
 */
export function PhotoCapture() {
  const queryClient = useQueryClient();
  const { user, company } = useSession();
  const companyId = company?.id ?? DEMO_COMPANY_ID;

  const [drafts, setDrafts] = useState<EditableDraft[]>([]);
  const [ocrText, setOcrText] = useState<string | null>(null);
  const [searchingId, setSearchingId] = useState<number | null>(null);
  const [searchError, setSearchError] = useState<{ id: number; message: string } | null>(null);

  const ocrStatus = useQuery({
    queryKey: ['capture', 'status'],
    queryFn: captureApi.capture.status,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const ocrDisabled = ocrStatus.data?.ocr === false;

  const photo = useMutation({
    mutationFn: (imageBase64: string) => captureApi.capture.photo(imageBase64),
    onSuccess: (res) => {
      setOcrText(res.ocrText);
      setDrafts(
        res.drafts.map((r, i) => ({
          id: i,
          name: r.name ?? '',
          address: r.address,
          lat: r.lat,
          lon: r.lon,
        })),
      );
      setSearchError(null);
    },
  });

  const confirm = useMutation({
    mutationFn: async (): Promise<CaptureConfirmResult> => {
      // account's own courier (idempotent — creates on 1st use): who the batch
      // route is planned for
      const courier = await captureApi.selfCourier(user?.name ?? 'Driver');
      return captureApi.capture.confirm({
        companyId,
        drafts: drafts.map((r) => ({
          name: r.name.trim() === '' ? undefined : r.name.trim(),
          address: r.address.trim(),
          lat: r.lat ?? undefined,
          lon: r.lon ?? undefined,
        })),
        plan: true,
        courierId: courier.id,
      });
    },
    onSuccess: () => {
      // orders became route; own courier may have just been created
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      void queryClient.invalidateQueries({ queryKey: ['routes'] });
      void queryClient.invalidateQueries({ queryKey: ['couriers'] });
      setDrafts([]); // became orders — green banner summarizes result
      setOcrText(null);
    },
  });

  const validDrafts = drafts.filter(
    (r) => r.address.trim() !== '' && r.lat != null && r.lon != null,
  );

  function onSelectPhoto(file: File | undefined) {
    if (!file) return;
    confirm.reset(); // new photo: previous result banner goes away
    setDrafts([]);
    setOcrText(null);
    setSearchError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      // API expects pure base64 — without `data:image/...;base64,` prefix
      photo.mutate(dataUrl.slice(dataUrl.indexOf(',') + 1));
    };
    reader.readAsDataURL(file);
  }

  /** Edits address: previous coordinate no longer valid — only returns with map
   *  search (reuses same proxy as order autocomplete). */
  function editAddress(id: number, address: string) {
    setDrafts((current) =>
      current.map((r) => (r.id === id ? { ...r, address, lat: null, lon: null } : r)),
    );
  }

  async function searchOnMap(id: number) {
    const r = drafts.find((x) => x.id === id);
    if (!r || r.address.trim().length < 3) return;
    setSearchingId(id);
    setSearchError(null);
    try {
      const results = await api.geocoding.search(r.address.trim());
      if (results.length === 0) {
        setSearchError({
          id,
          message: "We couldn't find this address on the map — check street and number.",
        });
      } else {
        const best = results[0];
        setDrafts((current) =>
          current.map((x) =>
            x.id === id ? { ...x, lat: best.lat, lon: best.lon } : x,
          ),
        );
      }
    } catch {
      setSearchError({ id, message: 'Search failed — check connection and try again.' });
    } finally {
      setSearchingId(null);
    }
  }

  const createdCount = confirm.data?.createdOrders.length ?? 0;
  const route = confirm.data?.route;

  return (
    <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="mb-4 flex items-center gap-2.5">
        <span className="rounded-lg bg-teal-50 p-1.5 text-teal-700">
          <IconCamera className="h-4 w-4" />
        </span>
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Capture by photo</h2>
          <p className="text-xs text-slate-500">
            Photograph the order slip or marketplace list — we read it and build drafts.
          </p>
        </div>
      </div>

      {ocrDisabled && (
        <p className="mb-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-inset ring-amber-500/30">
          <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
          OCR not configured on server — photo capture is disabled.
        </p>
      )}

      <label
        className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
          ocrDisabled
            ? 'pointer-events-none border-slate-200 bg-slate-50 opacity-60'
            : photo.isPending
              ? 'border-teal-300 bg-teal-50/50'
              : 'border-slate-300 bg-slate-50 hover:border-teal-400 hover:bg-teal-50/50'
        }`}
      >
        {/* capture="environment": on mobile opens rear camera directly */}
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          disabled={ocrDisabled}
          onChange={(e) => {
            onSelectPhoto(e.target.files?.[0]);
            e.target.value = ''; // same photo again → onChange fires anyway
          }}
        />
        {photo.isPending ? (
          <span className="animate-pulse text-sm font-medium text-teal-700">reading photo...</span>
        ) : (
          <>
            <IconCamera className="h-8 w-8 text-teal-600" />
            <span className="text-sm font-semibold text-slate-800">Photograph delivery list</span>
            <span className="text-xs text-slate-500">
              On mobile the camera opens directly — then you check the addresses.
            </span>
          </>
        )}
      </label>

      {photo.isError && (
        <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-inset ring-rose-500/30">
          {photo.error instanceof Error ? photo.error.message : 'Could not read photo.'}
        </p>
      )}

      {confirm.data && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800 ring-1 ring-inset ring-emerald-500/30">
          <span className="flex items-center gap-2">
            <IconCheck className="h-4 w-4 shrink-0" />
            <span>
              <strong className="font-semibold">
                {createdCount} order{createdCount === 1 ? '' : 's'}
              </strong>
              {route ? ` · ${route.durationMin} min route ready` : ' created'}
              {confirm.data.ignored > 0 &&
                ` · ${confirm.data.ignored} without coordinate were left out`}
            </span>
          </span>
          {route && (
            <Link
              to="/routes"
              className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
            >
              view route
            </Link>
          )}
        </div>
      )}

      {drafts.length > 0 && (
        <div className="mt-4 space-y-3">
          <p className="text-sm font-medium text-slate-700">
            {drafts.length} deliver{drafts.length === 1 ? 'y' : 'ies'} in photo — check before creating:
          </p>
          <ul className="space-y-3">
            {drafts.map((r) => (
              <li key={r.id} className="space-y-2 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
                <input
                  value={r.name}
                  onChange={(e) =>
                    setDrafts((current) =>
                      current.map((x) => (x.id === r.id ? { ...x, name: e.target.value } : x)),
                    )
                  }
                  placeholder="Recipient name"
                  className={inputCls}
                />
                <div className="flex gap-2">
                  <input
                    value={r.address}
                    onChange={(e) => editAddress(r.id, e.target.value)}
                    placeholder="Street, number, neighborhood"
                    className={inputCls}
                  />
                  <button
                    type="button"
                    onClick={() => void searchOnMap(r.id)}
                    disabled={searchingId === r.id || r.address.trim().length < 3}
                    className="shrink-0 rounded-lg bg-white px-3 text-xs font-semibold text-teal-700 ring-1 ring-slate-300 transition-colors hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {searchingId === r.id ? 'searching...' : 'search on map'}
                  </button>
                </div>
                {r.lat != null && r.lon != null ? (
                  <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700">
                    📍 {r.lat.toFixed(4)}, {r.lon.toFixed(4)}
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-500/30">
                    without coordinate — edit address
                  </span>
                )}
                {searchError?.id === r.id && (
                  <p className="text-xs text-rose-600">{searchError.message}</p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {ocrText != null && drafts.length === 0 && !confirm.data && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-inset ring-amber-500/30">
          We read the photo, but found no deliveries in it — try a closer and sharper photo.
        </p>
      )}

      {ocrText != null && (
        <details className="mt-3 text-xs text-slate-500">
          <summary className="cursor-pointer select-none hover:text-slate-700">view read text</summary>
          <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-slate-600 ring-1 ring-slate-200">
            {ocrText === '' ? '(photo had no text)' : ocrText}
          </pre>
        </details>
      )}

      {drafts.length > 0 && (
        <div className="mt-4 space-y-1.5">
          <button
            type="button"
            onClick={() => confirm.mutate()}
            disabled={validDrafts.length === 0 || confirm.isPending}
            className="w-full rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {confirm.isPending ? 'Creating orders...' : 'Create orders and build route'}
          </button>
          {drafts.length > validDrafts.length && (
            <p className="text-xs text-slate-400">
              {drafts.length - validDrafts.length} without coordinate{' '}
              {drafts.length - validDrafts.length === 1 ? 'is' : 'are'} left out of the route.
            </p>
          )}
        </div>
      )}

      {confirm.isError && (
        <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-inset ring-rose-500/30">
          {confirm.error instanceof Error
            ? confirm.error.message
            : 'Could not create orders.'}
        </p>
      )}
    </div>
  );
}
