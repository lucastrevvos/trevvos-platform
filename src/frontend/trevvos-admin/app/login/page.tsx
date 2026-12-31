'use client';
import { Environment } from '../environment';
import { useEffect, useRef, useState } from 'react';
import { request, message } from '../http';
export default function Login() {
  const el = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    const script = document.createElement('script');
    const fail = (e: unknown) => {
      if (live) setError(message(e));
    };
    request<{ nonce: string; clientId: string }>({ action: 'challenge' })
      .then(({ nonce, clientId }) => {
        if (!live) return;
        script.src = 'https://accounts.google.com/gsi/client';
        script.onerror = fail;
        script.onload = () => {
          if (!el.current || !live) return;
          const gis = (
            window as unknown as {
              google: {
                accounts: {
                  id: {
                    initialize: (v: object) => void;
                    renderButton: (e: HTMLElement, v: object) => void;
                  };
                };
              };
            }
          ).google.accounts.id;
          gis.initialize({
            client_id: clientId,
            nonce,
            auto_select: false,
            callback: async ({ credential }: { credential: string }) => {
              try {
                const response = await request<{ pending?: boolean }>({
                  action: 'login',
                  idToken: credential,
                });
                if (response.pending) {
                  setError(
                    'Identidade verificada. Acesso pendente de ativação pelo administrador.',
                  );
                  return;
                }
                location.replace('/');
              } catch (e) {
                fail(e);
              }
            },
          });
          gis.renderButton(el.current, {
            theme: 'outline',
            size: 'large',
            text: 'signin_with',
            locale: 'pt_BR',
          });
        };
        document.head.appendChild(script);
      })
      .catch(fail);
    return () => {
      live = false;
      script.remove();
    };
  }, []);
  return (
    <main className="login">
      <article>
        <b>KM One · Trevvos</b> <Environment />
        <h1>Área administrativa</h1>
        <p>Use a conta Google autorizada para acessar a operação.</p>
        <div ref={el} />
        {error && (
          <>
            <p role="alert">{error}</p>
            <button onClick={() => location.reload()}>Tentar novamente</button>
          </>
        )}
      </article>
    </main>
  );
}
