import type { CommerceApi } from './types';

type LinkStatus = { connected: false } | { connected: true; sellerId: string };
export interface MarketplaceApi {
  status(org: string): Promise<LinkStatus>;
  start(org: string): Promise<{ authorizationUrl: string }>;
  complete(org: string, receipt: string): Promise<{ connected: true; sellerId: string }>;
}
const channel = (org: string) => organizations + '/' + org + '/channels/mercadolivre/';

type Tokens = { accessToken: string; refreshToken: string };
const auth = '/identity/auth/';
const organizations = '/commerce/organizations';
const products = (org: string) => organizations + '/' + org + '/products';
const stock = (org: string, variant: string) => organizations + '/' + org + '/inventory/' + variant;

function message(status: number, detail: string) {
  if (detail === 'Channel unavailable') return 'Mercado Livre indisponível neste ambiente.';
  if (detail === 'Channel already connected') return 'Empresa ou vendedor já vinculado. Consulte o vínculo novamente.';
  if (detail === 'Invalid or expired authorization') return 'Comprovante inválido ou expirado. Reinicie a autorização.';
  if (detail === 'Authorization failed. Restart connection.') return 'Falha na autorização. Reinicie a conexão.';
  if (status === 401) return 'Sessão inválida ou expirada. Entre novamente.';
  if (status === 403) return 'Sem permissão para esta ação.';
  if (status === 404) return 'Registro indisponível nesta empresa.';
  if (status === 429) return 'Muitas tentativas. Aguarde um minuto.';
  if (status === 400) return 'Confira os campos informados.';
  if (status === 409) {
    if (detail === 'Insufficient stock') return 'Estoque insuficiente.';
    if (detail === 'Stock capacity exceeded') return 'Capacidade de estoque excedida.';
    if (detail.startsWith('SKU already')) return 'SKU já cadastrado nesta empresa.';
    return 'Conflito com os dados existentes. Confira o histórico.';
  }
  return 'Não foi possível confirmar a operação. Confira os dados antes de repetir.';
}

async function send(path: string, method: string, body?: unknown, token?: string) {
  try {
    return await fetch('/api' + path, {
      method, cache: 'no-store', credentials: 'omit', redirect: 'error',
      signal: AbortSignal.timeout(20000),
      headers: {
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('API indisponível. Confira o histórico antes de repetir uma operação.');
  }
}

async function read<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(message(response.status, String(data?.message ?? '')));
  }
  return response.json();
}

export async function challenge(): Promise<string> {
  const data = await read<{ nonce: string }>(await send(auth + 'challenge', 'POST'));
  if (!data.nonce) throw new Error('Desafio de login inválido.');
  return data.nonce;
}

export async function login(idToken: string, expired: () => void) {
  let tokens: Tokens | null = await read<Tokens>(await send(auth + 'google', 'POST', { idToken }));
  if (!tokens?.accessToken || !tokens.refreshToken) throw new Error('Resposta de login inválida.');
  let pending: Promise<void> | undefined;

  function invalidate() {
    if (tokens) { tokens = null; expired(); }
  }

  async function renew(previous: Tokens) {
    try {
      const next = await read<Tokens>(await send(auth + 'refresh', 'POST', { refreshToken: previous.refreshToken }));
      if (!next.accessToken || !next.refreshToken) throw new Error('Resposta inválida.');
      if (tokens === previous) tokens = next;
    } catch (error) {
      invalidate();
      throw error;
    }
  }

  async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
    if (!tokens) throw new Error('Sessão encerrada.');
    const previous = tokens;
    let response = await send(path, method, body, previous.accessToken);
    if (response.status === 401) {
      if (tokens === previous) {
        pending ??= renew(previous).finally(() => { pending = undefined; });
        await pending;
      }
      if (!tokens) throw new Error('Sessão encerrada.');
      response = await send(path, method, body, tokens.accessToken);
      if (response.status === 401) invalidate();
    }
    return read<T>(response);
  }

  const api: CommerceApi = {
    organizations: () => request(organizations),
    createOrganization: name => request(organizations, 'POST', { name }),
    products: org => request(products(org)),
    product: (org, id) => request(products(org) + '/' + id),
    createProduct: (org, name, variant) => request(products(org), 'POST', { name, variant }),
    addVariant: (org, id, variant) => request(products(org) + '/' + id + '/variants', 'POST', variant),
    updatePrice: (org, id, variant, priceCents) =>
      request(products(org) + '/' + id + '/variants/' + variant + '/price', 'PATCH', { priceCents }),
    balance: (org, variant) => request(stock(org, variant)),
    movements: (org, variant) => request(stock(org, variant) + '/movements'),
    move: (org, variant, input) => request(stock(org, variant) + '/movements', 'POST', input),
  };
  const marketplace: MarketplaceApi = {
    status: org => request(channel(org) + 'status'),
    start: org => request(channel(org) + 'authorize', 'POST'),
    complete: (org, receipt) => request(channel(org) + 'complete', 'POST', { receipt }),
  };
  return {
    api, marketplace,
    async logout() {
      try {
        await pending;
        if (!tokens) return;
        let result = await send(auth + 'logout', 'POST', undefined, tokens.accessToken);
        if (result.status === 401 && tokens) {
          await renew(tokens);
          if (tokens) result = await send(auth + 'logout', 'POST', undefined, tokens.accessToken);
        }
        if (!result.ok) throw new Error('Falha ao revogar a sessão.');
      } finally { tokens = null; }
    },
  };
}
