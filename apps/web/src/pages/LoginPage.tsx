import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { IconLogo } from '../components/icons';

/** Stub de login — autenticação entra na fase 2 do roadmap. */
export function LoginPage() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); // botão desabilitado; stub não envia nada
  }

  const inputCls =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30';

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3">
          <IconLogo className="h-11 w-11" />
          <div className="text-center">
            <h1 className="text-xl font-semibold tracking-tight text-white">
              entrega<span className="text-teal-400">local</span>
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Plataforma de entregas locais · piloto Cravinhos/SP
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-white p-6 shadow-xl">
          <form onSubmit={onSubmit} className="space-y-4">
            <div>
              <label htmlFor="email" className="mb-1 block text-sm font-medium text-slate-700">
                E-mail
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="voce@comercio.com.br"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="senha" className="mb-1 block text-sm font-medium text-slate-700">
                Senha
              </label>
              <input
                id="senha"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                className={inputCls}
              />
            </div>

            <button
              type="submit"
              disabled
              className="w-full cursor-not-allowed rounded-lg bg-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-500"
            >
              Entrar
            </button>

            <p className="rounded-md bg-slate-50 px-3 py-2 text-center text-xs text-slate-500">
              Autenticação entra na <strong className="font-semibold">fase 2</strong> — ainda não
              disponível no piloto.
            </p>
          </form>

          <div className="my-4 flex items-center gap-3 text-xs text-slate-400">
            <span className="h-px flex-1 bg-slate-200" />
            ou
            <span className="h-px flex-1 bg-slate-200" />
          </div>

          <Link
            to="/"
            className="block w-full rounded-lg bg-teal-600 px-4 py-2.5 text-center text-sm font-semibold text-white transition-colors hover:bg-teal-700"
          >
            Entrar como demonstração
          </Link>
        </div>
      </div>
    </div>
  );
}
