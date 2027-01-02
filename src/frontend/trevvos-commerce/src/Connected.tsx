import { useEffect, useRef, useState } from 'react';
import { App } from './App';
import { challenge, login } from './http';

type Google = { accounts: { id: {
  initialize(options: { client_id: string; nonce: string; callback: (value: { credential: string }) => void }): void;
  renderButton(container: HTMLElement, options: { theme: string; size: string }): void;
} } };
declare global { interface Window { google?: Google } }

let library: Promise<void> | undefined;
function loadGoogle() {
  return library ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Falha ao carregar o login Google.'));
    document.head.append(script);
  });
}

export function Connected() {
  const [session, setSession] = useState<Awaited<ReturnType<typeof login>>>();
  const [error, setError] = useState('');
  const [leaving, setLeaving] = useState(false);
  const button = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (session || error || leaving) return;
    let active = true;
    let busy = false;
    function fail(reason: unknown) {
      if (active) setError(reason instanceof Error ? reason.message : 'Falha no login.');
    }
    async function start() {
      const client = import.meta.env.VITE_GOOGLE_CLIENT_ID;
      if (!client) throw new Error('Configure VITE_GOOGLE_CLIENT_ID no ambiente local.');
      await loadGoogle();
      if (!active) return;
      const nonce = await challenge();
      if (!active || !button.current) return;
      const google = window.google!.accounts.id;
      google.initialize({ client_id: client, nonce, callback: async ({ credential }) => {
        if (!active || busy) return;
        busy = true;
        try {
          const result = await login(credential, () => {
            setSession(undefined);
            setError('Sessão expirada. Entre novamente.');
          });
          if (active) setSession(result);
        } catch (reason) { fail(reason); }
      } });
      google.renderButton(button.current, { theme: 'outline', size: 'large' });
    }
    start().catch(fail);
    return () => { active = false; };
  }, [session, error, leaving]);

  async function logout() {
    setLeaving(true);
    try { await session?.logout(); }
    catch { setError('Sessão local encerrada. Não foi possível confirmar a revogação no servidor.'); }
    finally { setSession(undefined); setLeaving(false); }
  }
  if (session && !leaving) return <App marketplace={session.marketplace} remote={session.api} logout={logout}/>;
  return <main className="panel" style={{ maxWidth: 460, margin: '12vh auto', padding: 32 }}>
    <h1>Trevvos Commerce</h1>
    <p>{leaving ? 'Encerrando sessão…' : 'API local · Entre com sua conta de teste.'}</p>
    {error ? <><p role="alert">{error}</p><button className="primary" onClick={() => location.reload()}>Tentar novamente</button></> : <div ref={button}/>}
  </main>;
}
