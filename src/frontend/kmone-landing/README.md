# KM One Landing

Landing page pública do KM One, produto da Trevvos voltado a motoristas de aplicativo.

O KM One reúne ferramentas para analisar ofertas, registrar corridas e deslocamentos, acompanhar resultados, abastecimentos, metas e outras informações da rotina de quem vive de dirigir.

## Acesso e privacidade

Gratuito no Android, sem cartão ou assinatura. A partir da 1.0.18, exige login Google e seleção de estado e município de trabalho. O histórico local fica vinculado à primeira conta. A contribuição de novas ofertas é opcional, independente do login e das estatísticas de uso.

A seção /privacidade/#excluir-conta atende também quem desinstalou o app. Na 1.0.20 há atalhos no login e em Privacidade.

## Página

O simulador local calcula o valor bruto por km usando a distância até o embarque mais a viagem. Os valores são exemplos e ficam no navegador. A página apresenta Radar, Vistas, Registros, corridas particulares, deslocamentos, voz, alertas, custos e metas.

## Stack da landing

- React 19;
- TypeScript;
- Vite;
- Tailwind CSS;
- React Router;
- Lucide React.

## Deploy

A landing é publicada pelo GitHub Actions em **Azure Static Web Apps**.

Workflow:

`.github/workflows/azure-static-web-apps-delightful-hill-04248b510.yml`

Diretório da aplicação:

`src/frontend/kmone-landing`

Domínio público:

`https://kmone.trevvos.com.br`

Política de Privacidade pública:

`https://kmone.trevvos.com.br/privacidade/`

A política é servida como HTML estático em `public/privacidade/index.html`, sem depender de JavaScript
ou de modal. O rodapé da landing aponta diretamente para essa página.
Ao alterar a política, atualize a data no HTML e no `public/sitemap.xml`.

Alterações nesse diretório disparam o workflow de deploy da landing quando chegam ao branch `main`.

## Organização no ecossistema Trevvos

- `trevvos-platform`: monorepo principal, incluindo esta landing e o portal público da Trevvos;
- `motor-kmone`: aplicativo Android do KM One, mantido separadamente;
- `Trevvos.Api`: backend central em evolução dentro do monorepo.

## Contato

Trevvos: contato@trevvos.com.br
