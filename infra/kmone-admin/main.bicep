// Dedicated admin app. The Identity API and the database stay unchanged.
@allowed(['dev','prod'])
param stage string
param digest string
param apiName string = 'ca-trevvos-api-br-${stage}'
var name = 'ca-trevvos-admin-br-${stage}'
resource api 'Microsoft.App/containerApps@2024-03-01' existing = {
  name: apiName
}
var registry = first(filter(api.properties.configuration.registries, reg => reg.server == 'ghcr.io'))
var endpoint = api.properties.configuration.ingress.fqdn
var bffRef = 'kmone-admin-${stage}-bff'
var domain = stage == 'dev' ? replace(endpoint, '${apiName}.', '${name}.') : 'admin.trevvos.com.br'
var googleClientId = stage == 'dev' ? '81956529801-plcm08725q6gol65nql4rplnispjmnat.apps.googleusercontent.com' : '81956529801-28vppokp5nao9ib0336di4o4q1rtsc7p.apps.googleusercontent.com'
resource panel 'Microsoft.App/containerApps@2024-03-01' = {
  name: name
  location: 'brazilsouth'
  tags: {
    workload: 'kmone-admin'
    stage: stage
  }
  properties: {
    environmentId: api.properties.environmentId ?? api.properties.managedEnvironmentId
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: {
        external: true
        targetPort: 3000
        allowInsecure: false
        transport: 'auto'
        traffic: [
          {
            latestRevision: true
            weight: 100
          }
        ]
      }
      // Resolve values within Azure. Do not pass credentials to GitHub or the build.
      secrets: [
        {
          name: 'admin-bff'
          value: first(filter(api.listSecrets().value, item => item.name == bffRef)).value
        }
        {
          name: 'registry-pull'
          value: first(filter(api.listSecrets().value, item => item.name == registry.passwordSecretRef)).value
        }
      ]
      registries: [
        {
          server: 'ghcr.io'
          username: registry.username
          passwordSecretRef: 'registry-pull'
        }
      ]
    }
    template: {
      containers: [
        {
          name: 'admin'
          image: 'ghcr.io/lucastrevvos/trevvos-admin@${digest}'
          env: [
            { name: 'ADMIN_CLOUD', value: '1' }
            { name: 'ADMIN_ORIGIN', value: 'https://${domain}' }
            { name: 'TREVVOS_API_ORIGIN', value: 'https://${endpoint}' }
            { name: 'ADMIN_GOOGLE_CLIENT_ID', value: googleClientId }
            { name: 'KMONE_ADMIN_BFF_SECRET', secretRef: 'admin-bff' }
          ]
          resources: {
            cpu: json('0.25')
            memory: '0.5Gi'
          }
          probes: [
            {
              type: 'Readiness'
              httpGet: {
                path: '/health'
                port: 3000
              }
              periodSeconds: 5
              timeoutSeconds: 3
              failureThreshold: 6
            }
          ]
        }
      ]
      scale: {
        minReplicas: 0
        maxReplicas: 1
      }
    }
  }
}
