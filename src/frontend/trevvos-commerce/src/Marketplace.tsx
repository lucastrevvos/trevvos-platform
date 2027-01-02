import { useEffect, useState } from 'react';
import type { MarketplaceApi } from './http';

export function Marketplace({ org, api }: { org: string; api: MarketplaceApi }) {
  const [seller, setSeller] = useState('');
  const [url, setUrl] = useState('');
  const [receipt, setReceipt] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [revision, setRevision] = useState(0);

  function fail(reason: unknown) {
    setError(reason instanceof Error ? reason.message : 'Falha ao consultar o canal.');
    setUrl('');
    setReceipt('');
  }

  useEffect(() => {
    let active = true;
    api.status(org).then(result => {
      if (active) setSeller(result.connected ? result.sellerId : '');
    }).catch(reason => { if (active) fail(reason); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [api, org, revision]);

  async function start() {
    setBusy(true);
    try {
      const result = await api.start(org);
      const target = new URL(result.authorizationUrl);
      if (target.origin !== 'https://auth.mercadolivre.com.br' || target.pathname !== '/authorization'
        || target.username || target.password) throw new Error('Endereço de autorização inválido.');
      setUrl(target.href);
    } catch (reason) { fail(reason); }
    finally { setBusy(false); }
  }

  async function complete() {
    setBusy(true);
    setReceipt('');
    try {
      const result = await api.complete(org, receipt.trim());
      setSeller(result.sellerId);
      setUrl('');
    } catch (reason) { fail(reason); }
    finally { setBusy(false); }
  }

  return <section className="panel" aria-label="Mercado Livre">
    <div className="panel-heading">
      <div><h2>Mercado Livre</h2>
        <p aria-live="polite">{busy ? 'Aguarde…' : seller ? 'Vendedor vinculado · ' + seller :
          error || 'Conecte uma conta de teste para validar o vínculo.'}</p>
      </div>
      {!seller && !url && (error ?
        <button className="secondary" disabled={busy} onClick={() => {
          setBusy(true); setError(''); setRevision(n => n + 1);
        }}>Consultar novamente</button> :
        <button className="primary" disabled={busy} onClick={start}>Conectar Mercado Livre</button>)}
    </div>
    {url && <div style={{ display: 'grid', gap: 12, padding: 20 }}>
      <a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
        Autorizar no Mercado Livre ↗
      </a>
      <p>Mantenha esta aba aberta. Na outra aba, copie apenas o valor de receipt, sem aspas.
        Volte e confirme em até 90 segundos, dentro dos 5 minutos da autorização.</p>
      <label>Comprovante de autorização
        <input type="password" autoComplete="off" value={receipt} disabled={busy}
          onChange={event => setReceipt(event.target.value)}/>
      </label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button className="primary" disabled={busy || !/^[\w-]{43}$/.test(receipt.trim())}
          onClick={complete}>Confirmar vínculo</button>
        <button className="secondary" disabled={busy} onClick={() => {
          setReceipt(''); setUrl('');
        }}>Voltar</button>
      </div>
    </div>}
  </section>;
}
