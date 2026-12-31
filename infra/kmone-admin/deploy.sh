#!/usr/bin/env bash
set -euo pipefail
stage=${1:?dev or prod}
digest=${2:?image digest}
[[ $stage == dev || $stage == prod ]] && [[ $digest =~ ^sha256:[a-f0-9]{64}$ ]] || exit 2
group=rg-trevvos-$stage
api=ca-trevvos-api-br-$stage
app=ca-trevvos-admin-br-$stage
image=ghcr.io/lucastrevvos/trevvos-admin@$digest
suffix=victorioussky-f1793df2.brazilsouth.azurecontainerapps.io
if [[ $stage == prod ]]; then suffix=bravesea-b2324f07.brazilsouth.azurecontainerapps.io; fi
cd "$(dirname "$0")"
export AZURE_CORE_ONLY_SHOW_ERRORS=true
readfield(){ az containerapp show -g "$group" -n "$1" --query "$2" -o tsv | tr -d '\r'; }
[[ $(readfield "$api" properties.configuration.ingress.fqdn) == "$api.$suffix" ]] || { echo 'Unexpected Azure environment'; exit 1; }
[[ $(readfield "$api" "properties.template.containers[0].env[?name=='KMONE_ADMIN_BFF_SECRET'].secretRef | [0]") == kmone-admin-$stage-bff ]] || { echo 'Check the admin secret reference'; exit 1; }
[[ $(readfield "$api" "properties.template.containers[0].env[?name=='KMONE_ADMIN_ENABLED'].value | [0]") == true ]] || exit 1
[[ $(readfield "$api" "properties.template.containers[0].env[?name=='KMONE_ADMIN_SUPPORT_ENABLED'].value | [0]") == false ]] || exit 1
[[ $(readfield "$api" "properties.template.containers[0].env[?name=='KMONE_ADMIN_ENROLL'].value | [0]") == false ]] || exit 1
existing=$(az containerapp list -g "$group" --query "[?name=='$app'].name | [0]" -o tsv | tr -d '\r')
if [[ $existing == "$app" ]]; then
  [[ $(readfield "$app" tags.workload) == kmone-admin ]] || exit 1
  previous=$(readfield "$app" 'properties.template.containers[0].image')
  echo "Previous image: $previous"
  # Image-only updates preserve the existing certificate and custom domain.
  az containerapp update -g "$group" -n "$app" --image "$image" -o none
elif [[ -z "$existing" || "$existing" == None ]]; then
  az deployment group create -g "$group" --name "admin-$stage-${digest:7:12}" --template-file main.bicep --parameters stage="$stage" digest="$digest" --only-show-errors -o none
else
  exit 1
fi
base=https://$app.$suffix
for attempt in {1..30}; do
  live=$(az containerapp revision list -g "$group" -n "$app" --query '[?properties.active && properties.trafficWeight==`100`].properties.template.containers[0].image' -o tsv | tr -d '\r')
  if [[ $live == "$image" ]] && curl --max-time 25 -fsS "$base/health" | grep -q '"status":"ok"'; then
    [[ $(curl --max-time 20 -sS -o /dev/null -w '%{http_code}' -H 'Origin: https://example.invalid' -H 'Content-Type: application/json' -d '{"action":"drivers"}' "$base/api/admin") == 403 ]] || exit 1
    if [[ $stage == dev ]]; then
      [[ $(curl --max-time 20 -sS -o /dev/null -w '%{http_code}' -H "Origin: $base" -H 'Content-Type: application/json' -d '{"action":"drivers"}' "$base/api/admin") == 401 ]] || exit 1
    fi
    echo "$base $image ready"
    exit 0
  fi
  sleep 6
done
echo 'New image not confirmed. Inspect the revision before continuing.'
exit 1
