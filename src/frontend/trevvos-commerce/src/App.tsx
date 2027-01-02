import { Marketplace } from './Marketplace';
import type { MarketplaceApi } from './http';
import { useEffect, useState, useRef, type FormEvent } from 'react';
import { ArrowDownLeft, ArrowUpRight, Boxes, Building2, ChevronRight, CircleHelp, LayoutDashboard, Package, Plus, Search, Warehouse, X } from 'lucide-react';
import { createDemoApi } from './demo';
import { money, parsePrice } from './format';
import type { CommerceApi, Movement, Organization, Product, ProductDetail, Variant } from './types';

type Page = 'overview' | 'catalog' | 'inventory';
type Modal = 'organization' | 'product' | 'variant' | 'price' | 'movement' | null;
const navigation = [
  { id: 'overview' as const, name: 'Visão geral', icon: LayoutDashboard },
  { id: 'catalog' as const, name: 'Catálogo', icon: Package },
  { id: 'inventory' as const, name: 'Estoque', icon: Warehouse },
];

export function App({ remote, logout, marketplace }: { marketplace?: MarketplaceApi; remote?: CommerceApi; logout?: () => void }) {
  const [api] = useState(() => remote ?? createDemoApi());
  const movement = useRef({ key: '', eventId: '' });
  const [loadFailed, setLoadFailed] = useState(false);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [org, setOrg] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [details, setDetails] = useState<ProductDetail[]>([]);
  const [balances, setBalances] = useState<Record<string, number>>({});
  const [page, setPage] = useState<Page>('overview');
  const [productId, setProductId] = useState('');
  const [variantId, setVariantId] = useState('');
  const [history, setHistory] = useState<Movement[]>([]);
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState<Modal>(null);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const currentOrg = organizations.find((item) => item.id === org);
  const selectedProduct = details.find((item) => item.id === productId);
  const variants = details.flatMap((item) => item.variants.map((v) => ({ ...v, productName: item.name })));
  const selectedVariant = variants.find((item) => item.id === variantId);
  const totalStock = Object.values(balances).reduce((sum, value) => sum + value, 0);
  const canWrite = currentOrg?.role === 'owner' || currentOrg?.role === 'admin';

  useEffect(() => {
    let active = true;
    setLoading(true); setLoadFailed(false);
    setProducts([]); setDetails([]); setBalances({});
    (async () => {
      const available = await api.organizations();
      if (!active) return;
      setOrganizations(available);
      if (!available.some(item => item.id === org)) {
        if (available.length || org) changeOrg(available[0]?.id ?? '');
        return;
      }
      const result = await api.products(org);
      const next = await Promise.all(result.map((item) => api.product(org, item.id)));
      const stock = await Promise.all(next.flatMap((item) => item.variants.map((v) => api.balance(org, v.id))));
      if (active) {
        setProducts(result); setDetails(next);
        setBalances(Object.fromEntries(stock.map((item) => [item.variantId, item.quantity])));
      }
    })().catch((e) => { if (active) { setLoadFailed(true); setError(e instanceof Error ? e.message : 'Falha ao carregar.'); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [api, org, revision]);

  useEffect(() => {
    let active = true;
    setHistory([]);
    if (variantId) api.movements(org, variantId).then((items) => { if (active) setHistory(items); }).catch((e) => { if (active) setError(String(e)); });
    return () => { active = false; };
  }, [api, org, variantId, revision]);

  function changeOrg(id: string) { setLoading(true); setOrg(id); setProductId(''); setVariantId(''); setSearch(''); setError(''); setNotice(''); }
  function navigate(next: Page) { setPage(next); setSearch(''); setError(''); setNotice(''); }
  function open(next: Modal) { movement.current.key = ''; setError(''); setNotice(''); setModal(next); }
  function close() { if (!busy) { setModal(null); setError(''); } }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? '');
    try {
      if (modal === 'organization') {
        const item = await api.createOrganization(value('name'));
        changeOrg(item.id); setPage('overview');
      } else if (modal === 'product') {
        const item = await api.createProduct(org, value('name'), { sku: value('sku'), name: value('variant'), priceCents: parsePrice(value('price')) });
        setProductId(item.id); setVariantId(item.variants[0].id); setPage('catalog');
      } else if (modal === 'variant' && selectedProduct) {
        const item = await api.addVariant(org, selectedProduct.id, { sku: value('sku'), name: value('variant'), priceCents: parsePrice(value('price')) });
        setVariantId(item.id);
      } else if (modal === 'price' && selectedVariant) {
        await api.updatePrice(org, selectedVariant.productId, selectedVariant.id, parsePrice(value('price')));
      } else if (modal === 'movement' && selectedVariant) {
        const key = JSON.stringify([org, selectedVariant.id, value('direction'), value('quantity')]);
        if (movement.current.key !== key) movement.current = { key, eventId: crypto.randomUUID() };
        await api.move(org, selectedVariant.id, { eventId: movement.current.eventId, direction: value('direction') === 'out' ? 'out' : 'in', quantity: Number(value('quantity')) });
      } else throw new Error('Selecione um item.');
      setModal(null); setRevision((previous) => previous + 1); setNotice(remote ? 'Alteração registrada.' : 'Alteração registrada na demonstração.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível concluir.');
    } finally { setBusy(false); }
  }

  const filteredProducts = details.filter((item) => (item.name + ' ' + item.variants.map((v) => v.sku + ' ' + v.name).join(' ')).toLowerCase().includes(search.toLowerCase()));
  const filteredVariants = variants.filter((v) => (v.productName + ' ' + v.name + ' ' + v.sku).toLowerCase().includes(search.toLowerCase()));
  const pageTitle = navigation.find((item) => item.id === page)!.name;
  function selectVariant(v: Variant) { setProductId(v.productId); if (variantId !== v.id) setHistory([]); setVariantId(v.id); setPage('inventory'); setSearch(''); }
  function variantFields() {
    return <><label>SKU<input name="sku" placeholder="CAM-PT-M" maxLength={64} required /></label><label>Nome da variante<input name="variant" placeholder="Preta · M" maxLength={120} required /></label><label>Preço (R$)<input name="price" inputMode="decimal" placeholder="49,90" required /></label></>;
  }

  return <div className="shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-icon"><Boxes size={25} /></div><div><strong>Trevvos</strong><span>COMMERCE</span></div></div>
      <div className="workspace"><span>ESPAÇO DE TRABALHO</span><label className="sr-only" htmlFor="org">Empresa</label><select id="org" value={org} onChange={(event) => changeOrg(event.target.value)}>{organizations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><button className="workspace-add" onClick={() => open('organization')}><Plus size={15}/> Nova empresa</button></div>
      <div className="nav-label">OPERAÇÃO</div>
      <nav aria-label="Navegação principal">{navigation.map(({ id, name, icon: Icon }) => <button key={id} className={page === id ? 'nav active' : 'nav'} aria-current={page === id ? 'page' : undefined} onClick={() => navigate(id)}><Icon size={18}/>{name}<ChevronRight size={15}/></button>)}</nav>
      <div className="sidebar-footer"><CircleHelp size={18}/><div>{remote ? 'API local' : 'Ambiente de demonstração'}<small>{remote ? 'Dados persistentes' : 'Dados fictícios · uso local'}</small></div></div>
    </aside>
    <main>
      <header className="topbar"><div className="breadcrumb">Commerce <ChevronRight size={14}/> <strong>{pageTitle}</strong></div><div className="profile">{remote ? <button className="secondary" disabled={busy} onClick={logout}>Sair</button> : <><span className="demo-badge">DEMONSTRAÇÃO</span><span className="avatar" title="Usuário fictício">D</span></>}</div></header>
      <div className="content">
        <div className="banner"><span className="status-dot"/> {remote ? 'API local · Alterações salvas no banco. Ao recarregar, entre novamente.' : 'Dados simulados, sem conexão com o backend. As alterações são perdidas ao recarregar a página.'}</div>
        <div className="page-heading"><div><p className="eyebrow">{currentOrg?.name ?? 'EMPRESA'}</p><h1>{pageTitle}</h1><p>{page === 'overview' ? 'Acompanhe seu catálogo e controle as operações de estoque.' : page === 'catalog' ? 'Gerencie seus produtos, SKUs e preços.' : 'Acompanhe entradas, saídas e saldos de cada SKU.'}</p></div>{page !== 'inventory' && canWrite && <button className="primary" onClick={() => open('product')}><Plus size={17}/> Novo produto</button>}</div>
        {notice && <div className="notice" role="status">{notice}<button aria-label="Fechar aviso" onClick={() => setNotice('')}><X size={16}/></button></div>}
        {error && !modal && <div className="error" role="alert">{error}</div>}
        {loading ? <div className="panel empty">Carregando catálogo…</div> : loadFailed ?
          <button className="secondary" onClick={() => { setError(''); setRevision(r => r + 1); }}>Tentar novamente</button> :
          !currentOrg ? <section className="panel empty"><h2>Crie sua primeira empresa</h2><button className="primary" onClick={() => open('organization')}>Criar empresa</button></section> : <>
          {page === 'overview' && <>
            <div className="metrics">{[{ label: 'Produtos cadastrados', value: products.length, icon: Package }, { label: 'SKUs ativos', value: variants.length, icon: Boxes }, { label: 'Unidades em estoque', value: totalStock, icon: Warehouse }].map(({ label, value, icon: Icon }) => <div className="metric" key={label}><div><p>{label}</p><strong>{value}</strong></div><div className="metric-icon"><Icon size={22}/></div></div>)}</div>
            {marketplace && currentOrg.role === 'owner' && <Marketplace key={org} org={org} api={marketplace}/>}
            <section className="panel"><div className="panel-heading"><div><h2>Seu catálogo</h2><p>Produtos recentes da empresa selecionada.</p></div><button className="secondary" onClick={() => navigate('catalog')}>Ver catálogo <ChevronRight size={16}/></button></div>
              <div className="table-wrap"><table><thead><tr><th>Produto</th><th>Variantes</th><th>Preço inicial</th><th>Estoque</th></tr></thead><tbody>{details.slice(0, 5).map((item) => <tr key={item.id}><td><button className="text-link" onClick={() => { setProductId(item.id); navigate('catalog'); }}>{item.name}</button></td><td>{item.variants.length}</td><td>{item.variants.length ? money(Math.min(...item.variants.map((v) => v.priceCents))) : '—'}</td><td>{item.variants.reduce((sum, v) => sum + (balances[v.id] ?? 0), 0)} un.</td></tr>)}</tbody></table>{!details.length && <div className="empty">Nenhum produto cadastrado.</div>}</div>
            </section>
          </>}
          {page === 'catalog' && <div className="split">
            <section className="panel"><div className="panel-heading"><div><h2>Produtos</h2><p>{details.length} cadastrados</p></div></div><div className="search"><Search size={17}/><input aria-label="Buscar produtos" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome ou SKU"/></div>
              <div className="product-list">{filteredProducts.map((item) => <button className={productId === item.id ? 'product-row selected' : 'product-row'} key={item.id} onClick={() => { setProductId(item.id); setVariantId(''); }}><div className="item-icon"><Package size={20}/></div><div><strong>{item.name}</strong><small>{item.variants.length} variante(s)</small></div><ChevronRight size={17}/></button>)}{!filteredProducts.length && <div className="empty">Nenhum produto encontrado.</div>}</div>
            </section>
            <section className="panel">{selectedProduct ? <><div className="panel-heading"><div><h2>{selectedProduct.name}</h2><p>Variantes e preços</p></div>{canWrite && <button className="secondary" onClick={() => open('variant')}><Plus size={16}/> Variante</button>}</div><div className="table-wrap"><table><thead><tr><th>SKU / variante</th><th>Preço</th><th>Estoque</th><th>Ações</th></tr></thead><tbody>{selectedProduct.variants.map((v) => <tr key={v.id}><td><strong>{v.sku}</strong><small>{v.name}</small></td><td>{money(v.priceCents)}</td><td>{balances[v.id] ?? 0}</td><td><div className="actions">{canWrite && <button className="text-link" onClick={() => { setVariantId(v.id); open('price'); }}>Editar preço</button>}<button className="text-link" onClick={() => selectVariant(v)}>Estoque</button></div></td></tr>)}</tbody></table></div></> : <div className="empty large"><Package size={30}/><h2>Selecione um produto</h2><p>Consulte as variantes ou adicione novos SKUs.</p></div>}</section>
          </div>}
          {page === 'inventory' && <div className="split">
            <section className="panel"><div className="panel-heading"><div><h2>SKUs em estoque</h2><p>{variants.length} variantes</p></div></div><div className="search"><Search size={17}/><input aria-label="Buscar SKUs" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar SKU"/></div><div className="product-list">{filteredVariants.map((v) => <button key={v.id} className={variantId === v.id ? 'product-row selected' : 'product-row'} onClick={() => selectVariant(v)}><div className="item-icon"><Boxes size={20}/></div><div><strong>{v.sku}</strong><small>{v.productName} · {v.name}</small></div><span className="quantity">{balances[v.id] ?? 0}</span></button>)}{!filteredVariants.length && <div className="empty">Nenhum SKU encontrado.</div>}</div></section>
            <section className="panel">{selectedVariant ? <><div className="panel-heading"><div><h2>{selectedVariant.sku}</h2><p>{selectedVariant.productName} · {selectedVariant.name}</p></div>{canWrite && <button className="primary" onClick={() => open('movement')}><Plus size={16}/> Movimentar</button>}</div><div className="stock"><span>Saldo disponível</span><strong>{balances[variantId] ?? 0} <small>unidades</small></strong></div><div className="subheading">Histórico de movimentações</div><div className="table-wrap"><table><thead><tr><th>Movimento</th><th>Quantidade</th><th>Saldo</th><th>Data</th></tr></thead><tbody>{history.map((item) => <tr key={item.id}><td><span className={item.direction === 'in' ? 'movement-in' : 'movement-out'}>{item.direction === 'in' ? <ArrowDownLeft size={15}/> : <ArrowUpRight size={15}/>} {item.direction === 'in' ? 'Entrada' : 'Saída'}</span></td><td>{item.quantity}</td><td>{item.balanceAfter}</td><td>{new Date(item.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</td></tr>)}</tbody></table>{!history.length && <div className="empty">Nenhuma movimentação.</div>}</div></> : <div className="empty large"><Warehouse size={30}/><h2>Selecione um SKU</h2><p>Consulte o saldo e registre movimentações.</p></div>}</section>
          </div>}
        </>}
      </div>
    </main>
    {modal && <div className="overlay" onClick={close}><section className="dialog" role="dialog" aria-modal="true" aria-labelledby="modal-title" onClick={(e) => e.stopPropagation()}><div className="dialog-heading"><h2 id="modal-title">{{ organization: 'Nova empresa', product: 'Novo produto', variant: 'Nova variante', price: 'Editar preço', movement: 'Movimentar estoque' }[modal]}</h2><button aria-label="Fechar" onClick={close} disabled={busy}><X size={20}/></button></div><form onSubmit={submit}>
      {modal === 'organization' && <label>Nome da empresa<input name="name" maxLength={120} required autoFocus/></label>}
      {modal === 'product' && <><label>Nome do produto<input name="name" maxLength={160} required autoFocus/></label>{variantFields()}</>}
      {modal === 'variant' && variantFields()}
      {modal === 'price' && <label>Preço (R$)<input name="price" inputMode="decimal" defaultValue={selectedVariant ? (selectedVariant.priceCents / 100).toFixed(2).replace('.', ',') : ''} required autoFocus/></label>}
      {modal === 'movement' && <><label>Tipo<select name="direction"><option value="in">Entrada</option><option value="out">Saída</option></select></label><label>Quantidade<input name="quantity" type="number" min={1} max={2147483647} step={1} required autoFocus/></label></>}
      {error && <div className="error" role="alert">{error}</div>}
      <div className="dialog-actions"><button type="button" className="secondary" onClick={close} disabled={busy}>Cancelar</button><button className="primary" disabled={busy} type="submit">{busy ? 'Salvando…' : 'Salvar'}</button></div>
    </form></section></div>}
  </div>;
}
