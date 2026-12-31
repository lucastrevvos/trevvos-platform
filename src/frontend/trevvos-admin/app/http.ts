export async function request<T>(
  body: object,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch('/api/admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
    signal,
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}
export function message(e: unknown) {
  const code = e instanceof Error ? e.message : '';
  return code === '403'
    ? 'Acesso negado. Confira as permissões e a validade do chamado.'
    : code === '429'
      ? 'Limite de consultas atingido. Aguarde um minuto.'
      : code === '401'
        ? 'Sessão expirada. Entre novamente.'
        : 'Serviço indisponível. Confira a configuração e a conexão.';
}
