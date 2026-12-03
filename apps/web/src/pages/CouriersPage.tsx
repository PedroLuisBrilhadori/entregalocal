import { useState, type FormEvent } from 'react';
import { useCouriers, useCreateCourier } from '../hooks/queries';
import { initials } from '../lib/format';
import type { CourierVehicle } from '../api/types';
import { Modal } from '../components/Modal';
import { OfflineNotice } from '../components/OfflineNotice';
import { CourierStatusBadge, VehicleBadge } from '../components/StatusBadge';
import { IconCheck, IconPhone, IconPlus } from '../components/icons';

const inputCls =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30';

const VEHICLES: Array<{ value: CourierVehicle; label: string }> = [
  { value: 'motorcycle', label: 'Motorcycle' },
  { value: 'bicycle', label: 'Bicycle' },
  { value: 'car', label: 'Car' },
];

function NewCourierModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [vehicle, setVehicle] = useState<CourierVehicle>('motorcycle');
  const mutation = useCreateCourier();

  const valid = name.trim() !== '' && phone.trim() !== '';

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!valid || mutation.isPending) return;
    mutation.mutate(
      { name: name.trim(), phone: phone.trim(), vehicle },
      {
        onSuccess: () => {
          setName('');
          setPhone('');
          setVehicle('motorcycle');
          onClose();
        },
      },
    );
  }

  return (
    <Modal open={open} title="New courier" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="nc-name" className="mb-1 block text-sm font-medium text-slate-700">
            Name <span className="text-rose-500">*</span>
          </label>
          <input
            id="nc-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Courier name"
            className={inputCls}
            required
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="nc-phone" className="mb-1 block text-sm font-medium text-slate-700">
              Phone <span className="text-rose-500">*</span>
            </label>
            <input
              id="nc-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="(16) 99999-0000"
              className={inputCls}
              required
            />
          </div>
          <div>
            <label htmlFor="nc-vehicle" className="mb-1 block text-sm font-medium text-slate-700">
              Vehicle
            </label>
            <select
              id="nc-vehicle"
              value={vehicle}
              onChange={(e) => setVehicle(e.target.value as CourierVehicle)}
              className={inputCls}
            >
              {VEHICLES.map((v) => (
                <option key={v.value} value={v.value}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {mutation.isError && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-inset ring-rose-500/30">
            {mutation.error instanceof Error
              ? mutation.error.message
              : 'Could not create courier.'}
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
            {mutation.isPending ? 'Saving…' : 'Create courier'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function CouriersPage() {
  const { couriers, offline } = useCouriers();
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Couriers</h1>
          <p className="text-sm text-slate-500">{couriers.length} registered in the company</p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700"
        >
          <IconPlus className="h-4 w-4" />
          New courier
        </button>
      </div>

      <OfflineNotice show={offline} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {couriers.map((c) => (
          <div key={c.id} className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-teal-50 text-sm font-bold text-teal-700">
                  {initials(c.name)}
                </span>
                <div>
                  <p className="font-semibold text-slate-900">{c.name}</p>
                  <div className="mt-1">
                    <VehicleBadge vehicle={c.vehicle} />
                  </div>
                </div>
              </div>
              <CourierStatusBadge status={c.status} />
            </div>

            <a
              href={`tel:${c.phone.replace(/\D/g, '')}`}
              className="mt-4 inline-flex items-center gap-2 text-sm text-slate-600 hover:text-teal-700"
            >
              <IconPhone className="h-4 w-4" />
              {c.phone}
            </a>

            <div className="mt-4 border-t border-slate-100 pt-3">
              {c.locationConsent ? (
                <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                  <IconCheck className="h-3.5 w-3.5" />
                  Consented to share location
                </p>
              ) : (
                <p className="text-xs font-medium text-slate-400">
                  No location consent
                </p>
              )}
            </div>
          </div>
        ))}
      </div>

      <p className="text-xs text-slate-400">
        Location is sensitive data (LGPD): real-time sharing requires explicit courier
        consent and raw route retention is short.
      </p>

      <NewCourierModal open={modalOpen} onClose={() => setModalOpen(false)} />
    </div>
  );
}
