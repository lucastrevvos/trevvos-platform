#!/usr/bin/env bash
# Git Bash. Run from the repository root using the same ref for the script and the panel.
set +x
set -euo pipefail
umask 077
die(){ printf '%s\n' "$*" >&2; exit 1; }
app=ca-trevvos-api-br-dev
group=rg-trevvos-dev
api=https://ca-trevvos-api-br-dev.victorioussky-f1793df2.brazilsouth.azurecontainerapps.io
client=81956529801-plcm08725q6gol65nql4rplnispjmnat.apps.googleusercontent.com
origin=http://127.0.0.1:3001
mode=${1:-start}
ref=${ADMIN_REF:-FETCH_HEAD}
for dep in git az node npm tar curl; do command -v "$dep" >/dev/null || die "Falta instalar $dep"; done
node -e 'process.exit(+ (Number(process.versions.node.split(".")[0])<22))' || die 'Use Node 24.'
case "$mode" in
  enroll) [[ "${2:-}" =~ ^[a-z0-9.]+@gmail\.com$ ]] || die 'Informe o Gmail do operador.' ;;
  activate) [[ "${2:-}" =~ ^[a-f0-9]{8}-([a-f0-9]{4}-){3}[a-f0-9]{12}$ ]] || die 'Informe o UUID confirmado no Neon DEV.' ;;
  start) ;;
  *) die 'Modos disponíveis: enroll, activate, start.' ;;
esac
rev=$(git rev-parse --verify "$ref^{commit}") || die 'Atualize a referência da main.'
git cat-file -e "$rev:src/backend/src/admin/admin.module.ts"
git show "$rev:src/backend/src/admin/admin.module.ts" | grep -F "@Post('login')" >/dev/null || die 'Revisão anterior ao login isolado.'
aca(){ az containerapp "$@" -g "$group" -n "$app" --only-show-errors; }
read_dev(){ aca show --query "$1" -o tsv | tr -d '\r'; }
env_dev(){ read_dev "properties.template.containers[0].env[?name=='$1'].value | [0]"; }
[[ "$(read_dev properties.configuration.ingress.fqdn)" == "${api#https://}" ]] || die 'Confira az login e a assinatura de DEV.'
[[ "$(read_dev 'length(properties.template.containers)')" == 1 ]] || die 'Topologia inesperada.'
status=$(curl -sS --max-time 60 --retry 2 -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -d '{}' "$api/admin/kmone/login")
[[ "$status" == 403 ]] || die "Login DEV indisponível (HTTP $status)."
uid_dev=$(env_dev KMONE_ADMIN_USER_ID)
mail=$(env_dev KMONE_ADMIN_GOOGLE_EMAIL)
if [[ $mode == enroll ]]; then
  [[ -z "$uid_dev" || "$uid_dev" == None ]] || die 'Operador já vinculado. Use start.'
  [[ -z "$mail" || "$mail" == None || "$mail" == "$2" ]] || die 'Outro operador em cadastramento.'
  [[ "$(env_dev KMONE_ADMIN_ENABLED)" != true ]] || die 'Painel já habilitado.'
elif [[ $mode == activate ]]; then
  [[ "$(env_dev KMONE_ADMIN_ENROLL)" == true && "$(env_dev KMONE_ADMIN_ENABLED)" == false && "$mail" == *@gmail.com ]] || die 'Cadastramento pendente não encontrado.'
  [[ -z "$uid_dev" || "$uid_dev" == None ]] || die 'Operador já vinculado.'
fi
if [[ $mode != enroll ]]; then
  [[ "$(env_dev KMONE_ADMIN_GOOGLE_CLIENT_ID)" == "$client" ]] || die 'Cliente de DEV divergente.'
fi
# Build before retrieving the server credential. Never include local .env files.
temp=$(mktemp -d)
trap 'unset KMONE_ADMIN_BFF_SECRET key; rm -rf -- "$temp"' EXIT
git archive "$rev:src/frontend/trevvos-admin" | tar -x -C "$temp"
cd "$temp"
export NEXT_TELEMETRY_DISABLED=1
npm ci --no-fund --no-audit
npm run build
npm test
node -e 'const s=require("net").createServer();s.on("error",()=>process.exit(1));s.listen(3001,"127.0.0.1",()=>s.close())' || die 'Porta 3001 ocupada. Feche a instância anterior.'
secret=kmone-admin-dev-bff
exists=$(aca secret list --query "[?name=='$secret'].name | [0]" -o tsv | tr -d '\r')
if [[ "$exists" == "$secret" ]]; then
  key=$(aca secret show --secret-name "$secret" --query value -o tsv | tr -d '\r')
else
  [[ "$mode" == enroll && ( -z "$exists" || "$exists" == None ) ]] || die 'Credencial de DEV indisponível.'
  key=$(node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("hex"))')
  aca secret set --secrets "$secret=$key" -o none
fi
[[ "$key" =~ ^[0-9a-f]{64}$ ]] || die 'Credencial de serviço inválida.'
if [[ "$mode" != start ]]; then
  vars=("KMONE_ADMIN_BFF_SECRET=secretref:$secret" "KMONE_ADMIN_GOOGLE_CLIENT_ID=$client" KMONE_ADMIN_SUPPORT_ENABLED=false)
  if [[ $mode == enroll ]]; then
    vars+=("KMONE_ADMIN_GOOGLE_EMAIL=$2" KMONE_ADMIN_ENROLL=true KMONE_ADMIN_ENABLED=false)
  else
    vars+=("KMONE_ADMIN_USER_ID=$2" KMONE_ADMIN_ENROLL=false KMONE_ADMIN_ENABLED=true)
  fi
  echo 'Aplicando apenas a configuração do painel em rg-trevvos-dev.'
  aca update --set-env-vars "${vars[@]}" -o none
  ready=false
  for ((i=0;i<30;i++)); do
    current=$(read_dev properties.latestRevisionName)
    if [[ -n "$current" && "$current" != None && "$current" == "$(read_dev properties.latestReadyRevisionName)" ]]; then ready=true; break; fi
    sleep 4
  done
  [[ $ready == true ]] || die 'Revisão DEV ainda não confirmada.'
fi
echo "Abra $origin/login . Use Ctrl+C para encerrar."
KMONE_ADMIN_BFF_SECRET="$key" ADMIN_ORIGIN="$origin" TREVVOS_API_ORIGIN="$api" ADMIN_GOOGLE_CLIENT_ID="$client" node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3001
