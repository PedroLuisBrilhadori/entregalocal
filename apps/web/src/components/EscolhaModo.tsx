import { useState } from 'react';
import { useDefinirModo, useModoPlano } from '../hooks/useModo';
import type { ModoEmpresa } from '../api/types';

/** Marcador local: esta conta já respondeu "como você usa o entregalocal?".
 *  Por navegador — a resposta manda o modo pro servidor, o localStorage só
 *  evita re-perguntar a cada visita durante o teste grátis. */
const KEY_MODO_ESCOLHIDO = 'el_modo_escolhido';

/**
 * A única pergunta de onboarding (decisão de produto): loja × motorista.
 * Aparece como banner discreto no topo do dashboard enquanto a conta está
 * no plano de teste e este navegador ainda não respondeu. Não bloqueia a
 * tela — responder troca o modo no servidor e o layout acompanha.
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
    setRespondido(true); // some na hora — sem bloqueio, sem espera
    definirModo.mutate(modo, {
      // falhou (API offline)? A resposta não foi salva: volta a perguntar.
      onError: () => {
        localStorage.removeItem(KEY_MODO_ESCOLHIDO);
        setRespondido(false);
      },
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-xl bg-white px-4 py-3 shadow-sm ring-1 ring-teal-200">
      <p className="text-sm font-medium text-slate-800">Como você usa o entregalocal?</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => escolher('loja')}
          className="rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-300 transition-colors hover:bg-teal-50 hover:text-teal-800 hover:ring-teal-400"
        >
          Loja — tenho motoboys
        </button>
        <button
          type="button"
          onClick={() => escolher('motorista')}
          className="rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-300 transition-colors hover:bg-teal-50 hover:text-teal-800 hover:ring-teal-400"
        >
          Motorista — entrego para marketplaces
        </button>
      </div>
    </div>
  );
}
