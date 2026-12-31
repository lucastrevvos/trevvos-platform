'use client';
import { Environment } from './environment';
import { useEffect, useState } from 'react';
import { request, message } from './http';
type Driver = {
  id: string;
  name: string | null;
  email: string | null;
  sharing: boolean;
  city: string | null;
  created_at: string;
};
type Stats = {
  sync: {
    enabled: number;
    paused: number;
    participants: number;
    records: number;
    last_synced: string | null;
  };
  offers: { platform: string; total: number; last_received: string }[];
};
type ResponseData = Stats & {
  totals?: { drivers: number; new_drivers: number; sharing: number };
  profile?: Driver;
  support?: boolean;
  list?: Driver[];
  more?: boolean;
};
type Summary = {
  kind: string;
  entries: number;
  priced: number;
  cents: string | null;
}[];
const kinds: Record<string, string> = {
  RIDE: 'Corridas',
  PRIVATE_RIDE: 'Particulares',
  EXPENSE: 'Despesas',
  FUEL: 'Abastecimentos',
};
const date = (s: string | null) =>
  s
    ? new Date(s).toLocaleString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        dateStyle: 'short',
        timeStyle: 'short',
      })
    : 'Sem registro';
const money = (c: string | null) =>
  c === null
    ? 'Sem valor'
    : (Number(c) / 100).toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      });
function Support({ id }: { id: string }) {
  const [summary, set] = useState<{ rows: Summary; until: number } | null>(
      null,
    ),
    [err, error] = useState(''),
    [busy, wait] = useState(false);
  useEffect(() => {
    if (!summary) return;
    const hide = () => set(null);
    const t = setTimeout(hide, Math.max(0, summary.until - Date.now()));
    document.addEventListener('visibilitychange', hide);
    return () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [summary]);
  return (
    <article>
      <h2>Suporte financeiro</h2>
      <p>
        Totais por categoria dos últimos 30 dias. A consulta exige um chamado
        autorizado para esta conta e fica registrada em auditoria.
      </p>
      {summary ? (
        <>
          <button onClick={() => set(null)}>Ocultar valores</button>
          {!summary.rows.length && (
            <p>Nenhum registro financeiro no período.</p>
          )}
          {summary.rows.map((x) => (
            <div key={x.kind} className="line">
              <span>
                {kinds[x.kind]} · {x.priced} de {x.entries} com valor
              </span>
              <strong>{money(x.cents)}</strong>
            </div>
          ))}
        </>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const ticket = new FormData(e.currentTarget).get('ticket');
            wait(true);
            error('');
            try {
              const start = Date.now();
              const r = await request<{
                summary: Summary;
                remainingMs: number;
              }>({ action: 'finance', id, ticket });
              const until = start + r.remainingMs;
              if (until <= Date.now()) throw new Error('403');
              if (!document.hidden) set({ rows: r.summary, until });
            } catch (e) {
              error(message(e));
            } finally {
              wait(false);
            }
          }}
        >
          <input
            name="ticket"
            aria-label="Chamado"
            required
            pattern="KM-[0-9]{1,12}"
            placeholder="KM-123"
          />
          <button disabled={busy}>Consultar chamado</button>
        </form>
      )}
      {err && <p role="alert">{err}</p>}
    </article>
  );
}
export default function Panel({ cities }: { cities: Record<string, string> }) {
  const [tab, go] = useState<'overview' | 'drivers' | 'profile'>('overview'),
    [id, choose] = useState(''),
    [page, paginate] = useState(1);
  const [filters, filter] = useState({ search: '', city: '' }),
    [data, set] = useState<ResponseData | null>(null),
    [err, error] = useState(''),
    [at, stamp] = useState(''),
    [tick, reload] = useState(0);
  const showCity = (code: string | null) =>
    code ? cities[code] || code : 'Não informado';
  function navigate(t: typeof tab) {
    set(null);
    error('');
    go(t);
    reload((n) => n + 1);
  }
  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    const body =
      tab === 'overview'
        ? { action: tab }
        : tab === 'drivers'
          ? { action: tab, ...filters, page }
          : { action: tab, id };
    async function load() {
      if (document.hidden) return;
      try {
        const r = await request<ResponseData>(body, controller.signal);
        if (live && !document.hidden) {
          set(r);
          stamp(date(new Date().toISOString()));
          error('');
        }
      } catch (e) {
        if (!live) return;
        set(null);
        if (e instanceof Error && e.message === '401') {
          location.replace('/login');
          return;
        }
        error(message(e));
      }
    }
    const visibility = () => {
      if (document.hidden) {
        set(null);
      } else void load();
    };
    void load();
    const timer = setInterval(load, 60000);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      live = false;
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [tab, id, filters, page, tick]);
  const driver = data?.profile,
    totals = data?.totals,
    sync = data?.sync,
    offers = data?.offers || [],
    count = offers.reduce((a, b) => a + b.total, 0);
  return (
    <>
      <header>
        <nav>
          <strong>
            <i>K</i> KM One <Environment />
          </strong>
          <button
            aria-current={tab === 'overview'}
            onClick={() => navigate('overview')}
          >
            Visão geral
          </button>
          <button
            aria-current={tab !== 'overview'}
            onClick={() => navigate('drivers')}
          >
            Motoristas
          </button>
          <button
            onClick={async () => {
              set(null);
              try {
                await request({ action: 'logout' });
                location.replace('/login');
              } catch {
                error('Saída não confirmada. Tente novamente.');
              }
            }}
          >
            Sair
          </button>
        </nav>
      </header>
      <main>
        <div className="line">
          <div>
            <small>TREVVOS / OPERAÇÕES</small>
            <h1>
              {tab === 'overview'
                ? 'Visão geral'
                : tab === 'drivers'
                  ? 'Motoristas'
                  : 'Perfil do motorista'}
            </h1>
          </div>
          <div>
            <small>
              {data ? 'Atualizado em ' + at : 'Horário de Brasília'}
            </small>
            <button className="light" onClick={() => navigate(tab)}>
              Atualizar
            </button>
          </div>
        </div>
        {tab === 'profile' && (
          <button className="light" onClick={() => navigate('drivers')}>
            Voltar à lista
          </button>
        )}
        {tab === 'drivers' && (
          <form
            key={filters.search + '|' + filters.city}
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const city = String(f.get('city') || '');
              const code = Object.keys(cities).find((k) => cities[k] === city);
              if (city && !code) {
                error('Selecione uma cidade da lista.');
                return;
              }
              filter({
                search: String(f.get('search') || '').trim(),
                city: code || '',
              });
              paginate(1);
              navigate('drivers');
            }}
          >
            <input
              aria-label="Nome ou e-mail"
              name="search"
              maxLength={100}
              defaultValue={filters.search}
              placeholder="Nome ou e-mail"
            />
            <input
              aria-label="Município"
              name="city"
              list="cities"
              defaultValue={cities[filters.city] || ''}
              placeholder="Município e UF"
            />
            <datalist id="cities">
              {Object.keys(cities).map((c) => (
                <option key={c} value={cities[c]} />
              ))}
            </datalist>
            <button>Pesquisar</button>
            <button
              type="button"
              className="light"
              onClick={(e) => {
                e.currentTarget.form?.reset();
                filter({ city: '', search: '' });
                paginate(1);
                navigate('drivers');
              }}
            >
              Limpar
            </button>
          </form>
        )}
        {err ? (
          <p role="alert">{err}</p>
        ) : !data ? (
          <p role="status">Consultando a API…</p>
        ) : null}
        {data?.list && (
          <article>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Motorista</th>
                    <th>Município</th>
                    <th>Cadastro</th>
                    <th>Envio de ofertas</th>
                  </tr>
                </thead>
                <tbody>
                  {data.list.map((d) => (
                    <tr key={d.id}>
                      <td>
                        <button
                          className="name"
                          onClick={() => {
                            choose(d.id);
                            navigate('profile');
                          }}
                        >
                          {d.name || 'Abrir perfil'}
                        </button>
                        <small>{d.email}</small>
                      </td>
                      <td>{showCity(d.city)}</td>
                      <td>{date(d.created_at)}</td>
                      <td>{d.sharing ? 'Autorizado' : 'Desativado'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!data.list.length && <p>Nenhum motorista nesta página.</p>}
            <div className="line">
              <button
                disabled={page === 1}
                onClick={() => {
                  paginate(page - 1);
                  navigate('drivers');
                }}
              >
                Anterior
              </button>
              Página {page}
              <button
                disabled={!data.more}
                onClick={() => {
                  paginate(page + 1);
                  navigate('drivers');
                }}
              >
                Próxima
              </button>
            </div>
          </article>
        )}
        {driver && (
          <article>
            <h2>{driver.name || 'Motorista'}</h2>
            <p>
              {driver.email} · {showCity(driver.city)} · Cadastro em{' '}
              {date(driver.created_at)}
            </p>
            <b>
              Envio de ofertas {driver.sharing ? 'autorizado' : 'desativado'}
            </b>
          </article>
        )}
        {sync && (
          <>
            <section>
              {(totals
                ? [
                    ['Motoristas', totals.drivers],
                    ['Novos em 7 dias', totals.new_drivers],
                    ['Autorizam ofertas', totals.sharing],
                    ['Sincronização ativa', sync.enabled],
                  ]
                : [
                    ['Envio habilitado', sync.enabled ? 'Sim' : 'Não'],
                    ['Instalações em pausa', sync.paused],
                    ['Registros na conta', sync.records],
                    ['Ofertas em 7 dias', count],
                  ]
              ).map(([k, v]) => (
                <article key={k}>
                  <small>{k}</small>
                  <strong>{v}</strong>
                </article>
              ))}
            </section>
            <div className="pair">
              <article>
                <h2>Ofertas nos últimos 7 dias</h2>
                <p>{count} recebidas no servidor</p>
                {offers.map((x) => (
                  <div className="bars" key={x.platform}>
                    <div className="line">
                      <b>{x.platform}</b>
                      {x.total}
                    </div>
                    <progress value={x.total} max={count} />
                    <small>Última em {date(x.last_received)}</small>
                  </div>
                ))}
              </article>
              <article>
                <h2>Sincronização</h2>
                <p>Posição atual das cópias privadas</p>
                <div className="line">
                  Registros armazenados<b>{sync.records}</b>
                </div>
                <div className="line">
                  Instalações em pausa<b>{sync.paused}</b>
                </div>
                <div className="line">
                  Instalações com estatísticas autorizadas
                  <b>{sync.participants}</b>
                </div>
                <div className="line">
                  Última gravação<b>{date(sync.last_synced)}</b>
                </div>
              </article>
            </div>
          </>
        )}
        {driver && data?.support && <Support key={driver.id} id={driver.id} />}
        <footer>
          Atualização a cada minuto com a aba aberta · Horário de Brasília
        </footer>
      </main>
    </>
  );
}
