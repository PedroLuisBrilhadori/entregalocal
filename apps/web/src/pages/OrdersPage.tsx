import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useCreateOrder, useOrders } from '../hooks/queries';
import { api } from '../api/client';
import type { GeocodingResult, Order, OrderStatus } from '../api/types';
import { formatBRL, formatDateTime } from '../lib/format';
import { PhotoCapture } from '../components/PhotoCapture';
import { Modal } from '../components/Modal';
import { OfflineNotice } from '../components/OfflineNotice';
import { OrderStatusBadge } from '../components/StatusBadge';
import { IconCamera, IconCheck, IconLink, IconPlus } from '../components/icons';

const inputCls =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30';

/** Copies the public tracking link — this is how the store sends the
 *  link to the customer (WhatsApp). navigator.clipboard with silent fallback
 *  (execCommand) for contexts without the API; failure never alerts anything. */
function copyTrackingLink(orderId: string): Promise<boolean> {
  const url = `${window.location.origin}/track/${orderId}`;
  const fallback = (): boolean => {
    try {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  };
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard
      .writeText(url)
      .then(() => true)
      .catch(() => fallback());
  }
  return Promise.resolve(fallback());
}

/**
 * Address autocomplete: types → debounce 400ms → GET /geocoding/search
 * (Nominatim proxy with 30d cache in API). When selecting a suggestion,
 * the order is born with lat/lon — requirement to enter routing.
 */
function AddressAutocomplete({
  value,
  onChange,
  onCoords,
  coords,
}: {
  value: string;
  onChange: (v: string) => void;
  onCoords: (c: GeocodingResult | null) => void;
  coords: GeocodingResult | null;
}) {
  const [focused, setFocused] = useState(false);
  const { data, isFetching } = useQuery({
    queryKey: ['geocoding', value],
    queryFn: () => api.geocoding.search(value),
    enabled: focused && value.trim().length >= 3,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const suggestions = focused && !coords ? (data ?? []) : [];

  return (
    <div className="relative">
      <input
        id="np-address"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          onCoords(null); // text changed: previous coordinate no longer valid
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        placeholder="Street, number, neighborhood (e.g., Rua Tiradentes, 100)"
        className={inputCls}
        required
      />
      {coords && (
        <span className="absolute right-3 top-2.5 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700">
          📍 {coords.lat.toFixed(4)}, {coords.lon.toFixed(4)}
        </span>
      )}
      {isFetching && (
        <span className="absolute right-3 top-2.5 text-xs text-slate-400">searching…</span>
      )}
      {suggestions.length > 0 && (
        <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-lg bg-white py-1 shadow-lg ring-1 ring-slate-200">
          {suggestions.map((s) => (
            <li key={`${s.lat}-${s.lon}-${s.label}`}>
              <button
                type="button"
                className="block w-full px-3 py-2 text-left text-sm text-slate-700 hover:bg-teal-50"
                onMouseDown={(e) => {
                  e.preventDefault(); // do not lose focus before selecting
                  onChange(s.label);
                  onCoords(s);
                }}
              >
                {s.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function NewOrderModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [addressText, setAddressText] = useState('');
  const [coords, setCoords] = useState<GeocodingResult | null>(null);
  const [amountToCollect, setAmountToCollect] = useState('');
  const [notes, setNotes] = useState('');
  const mutation = useCreateOrder();

  const valid =
    customerName.trim() !== '' && customerPhone.trim() !== '' && addressText.trim() !== '';

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!valid || mutation.isPending) return;
    mutation.mutate(
      {
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        addressText: addressText.trim(),
        lat: coords?.lat,
        lon: coords?.lon,
        amountToCollect: amountToCollect.trim() === '' ? undefined : Number(amountToCollect),
        notes: notes.trim() === '' ? undefined : notes.trim(),
      },
      {
        onSuccess: () => {
          setCustomerName('');
          setCustomerPhone('');
          setAddressText('');
          setCoords(null);
          setAmountToCollect('');
          setNotes('');
          onClose();
        },
      },
    );
  }

  return (
    <Modal open={open} title="New order" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="np-name" className="mb-1 block text-sm font-medium text-slate-700">
            Customer <span className="text-rose-500">*</span>
          </label>
          <input
            id="np-name"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="Name of recipient"
            className={inputCls}
            required
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="np-phone" className="mb-1 block text-sm font-medium text-slate-700">
              Phone <span className="text-rose-500">*</span>
            </label>
            <input
              id="np-phone"
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="(16) 99999-0000"
              className={inputCls}
              required
            />
          </div>
          <div>
            <label htmlFor="np-amount" className="mb-1 block text-sm font-medium text-slate-700">
              Amount to collect
            </label>
            <input
              id="np-amount"
              type="number"
              min={0}
              step="0.01"
              value={amountToCollect}
              onChange={(e) => setAmountToCollect(e.target.value)}
              placeholder="0.00"
              className={inputCls}
            />
          </div>
        </div>

        <div>
          <label htmlFor="np-address" className="mb-1 block text-sm font-medium text-slate-700">
            Address <span className="text-rose-500">*</span>{' '}
            <span className="font-normal text-slate-400">
              (select a suggestion so the order starts on the map)
            </span>
          </label>
          <AddressAutocomplete
            value={addressText}
            onChange={setAddressText}
            onCoords={setCoords}
            coords={coords}
          />
        </div>

        <div>
          <label htmlFor="np-notes" className="mb-1 block text-sm font-medium text-slate-700">
            Notes
          </label>
          <textarea
            id="np-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="E.g.: change for R$ 50, back gate..."
            rows={2}
            className={`${inputCls} resize-none`}
          />
        </div>

        {mutation.isError && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-inset ring-rose-500/30">
            {mutation.error instanceof Error
              ? mutation.error.message
              : 'Could not create order.'}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!valid || mutation.isPending}
            className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {mutation.isPending ? 'Saving…' : 'Create order'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

const STATUS_FILTER: Array<{ value: OrderStatus | 'all'; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'created', label: 'Created' },
  { value: 'assigned', label: 'Assigned' },
  { value: 'picked_up', label: 'Picked up' },
  { value: 'in_transit', label: 'In transit' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'failed', label: 'Failed' },
];

export function OrdersPage() {
  const { orders, offline } = useOrders();
  const [modalOpen, setModalOpen] = useState(false);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<OrderStatus | 'all'>('all');

  const count = (s: OrderStatus | 'all') =>
    s === 'all' ? orders.length : orders.filter((p) => p.status === s).length;
  const visibleOrders = filter === 'all' ? orders : orders.filter((p) => p.status === filter);

  function onCopyLink(order: Order) {
    void copyTrackingLink(order.id).then((ok) => {
      if (!ok) return; // silent failure — no alert
      setCopiedId(order.id);
      setTimeout(
        () => setCopiedId((current) => (current === order.id ? null : current)),
        2000,
      );
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Orders</h1>
          <p className="text-sm text-slate-500">{orders.length} registered orders</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setPhotoModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-teal-700 shadow-sm ring-1 ring-slate-200 transition-colors hover:bg-teal-50"
          >
            <IconCamera className="h-4 w-4" />
            Add by photo
          </button>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700"
          >
            <IconPlus className="h-4 w-4" />
            New order
          </button>
        </div>
      </div>

      <OfflineNotice show={offline} />

      <div className="flex flex-wrap gap-2">
        {STATUS_FILTER.map((f) => {
          const n = count(f.value);
          const active = filter === f.value;
          return (
            <button
              key={f.value}
              type="button"
              onClick={() => setFilter(f.value)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              {f.label}
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                  active ? 'bg-white/20' : 'bg-slate-100 text-slate-500'
                }`}
              >
                {n}
              </span>
            </button>
          );
        })}
      </div>

      <div className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Address</th>
                <th className="px-4 py-3">Amount to collect</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3">Tracking</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleOrders.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-medium text-slate-800">
                    {p.customerName}
                    {p.notes && (
                      <span className="block max-w-56 truncate text-xs font-normal text-slate-400" title={p.notes}>
                        {p.notes}
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-600">{p.customerPhone}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {p.addressText}
                    {p.lat != null && p.lon != null && (
                      <span
                        className="ml-1.5 inline-flex items-center rounded bg-emerald-50 px-1 py-0.5 align-middle text-[10px] font-semibold text-emerald-700"
                        title="Georeferenced address — eligible for routing"
                      >
                        📍 on map
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-800">
                    {formatBRL(p.amountToCollect)}
                  </td>
                  <td className="px-4 py-3">
                    <OrderStatusBadge status={p.status} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                    {formatDateTime(p.createdAt)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <button
                      type="button"
                      onClick={() => onCopyLink(p)}
                      title={`Copy tracking link for ${p.customerName} (send to customer via WhatsApp)`}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-teal-50 hover:text-teal-700"
                    >
                      {copiedId === p.id ? (
                        <>
                          <IconCheck className="h-3.5 w-3.5 text-emerald-600" />
                          copied!
                        </>
                      ) : (
                        <>
                          <IconLink className="h-3.5 w-3.5" />
                          copy link
                        </>
                      )}
                    </button>
                  </td>
                </tr>
              ))}
              {visibleOrders.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    {orders.length === 0
                      ? 'No orders registered yet.'
                      : 'No orders with this filter.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <NewOrderModal open={modalOpen} onClose={() => setModalOpen(false)} />

      {/* Same PhotoCapture as driver — store also prefers photographing the
          ticket over entering orders one by one. */}
      <Modal
        open={photoModalOpen}
        title="Add orders by photo"
        onClose={() => setPhotoModalOpen(false)}
      >
        <PhotoCapture />
      </Modal>
    </div>
  );
}
