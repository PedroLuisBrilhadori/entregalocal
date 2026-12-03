import { useState } from 'react';
import { useDefinirModo, useModoPlano } from '../hooks/useModo';
import type { ModoEmpresa } from '../api/types';

/** Local marker: this account has already answered "how do you use entregalocal?".
 *  Per browser — response sends mode to server, localStorage only avoids
 *  re-asking on every visit during free trial. */
const KEY_MODO_ESCOLHIDO = 'el_modo_escolhido';

/**
 * The single onboarding question (product decision): store × driver.
 * Appears as a discrete banner at top of dashboard while account is on trial
 * plan and this browser hasn't answered yet. Does not block screen — answering
 * changes mode on server and layout follows.
 */
export function EscolhaModo() {
  const { data } = useModoPlano();
  const definirModo = useDefinirModo();
  const [respondido, setRespondido] = useState(() =>
    Boolean(localStorage.getItem(KEY_MODO_ESCOLHIDO)),
  );

  if (respondido || data?.planoTipo !== 'teste') return null;

  function escolher(modo: ModoEmpresa) {
    localStorage.setItem(KEY_MODO_ESCOLHIDO, '1');
    setRespondido(true); // disappears immediately — no blocking, no waiting
    definirModo.mutate(modo, {
      // failed (API offline)? Response not saved: asks again.
      onError: () => {
        localStorage.removeItem(KEY_MODO_ESCOLHIDO);
        setRespondido(false);
      },
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-xl bg-white px-4 py-3 shadow-sm ring-1 ring-teal-200">
      <p className="text-sm font-medium text-slate-800">How do you use entregalocal?</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => escolher('loja')}
          className="rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-300 transition-colors hover:bg-teal-50 hover:text-teal-800 hover:ring-teal-400"
        >
          Store — I have delivery riders
        </button>
        <button
          type="button"
          onClick={() => escolher('motorista')}
          className="rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-300 transition-colors hover:bg-teal-50 hover:text-teal-800 hover:ring-teal-400"
        >
          Driver — I deliver for marketplaces
        </button>
      </div>
    </div>
  );
}
