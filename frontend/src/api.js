import axios from 'axios'

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE || (import.meta.env.DEV ? 'http://localhost:8000' : '')

export const API_DISPLAY_ENDPOINT =
  API_BASE_URL || (typeof window !== 'undefined' ? `${window.location.origin} (同源)` : '同源 API')

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
})

const instanceOptionsCache = new Map()

function clearInstanceOptionsCache(accountId, resourceType, region) {
  for (const key of instanceOptionsCache.keys()) {
    const scope = JSON.parse(key)
    if (scope.account_id !== Number(accountId)) continue
    if (resourceType && scope.resource_type !== resourceType) continue
    if (region && scope.region !== region) continue
    instanceOptionsCache.delete(key)
  }
}

api.interceptors.request.use((config) => {
  config.headers['x-api-key'] = localStorage.getItem('sp_api_key') || ''
  return config
})

// Key 失效时自动退回登录门（登录页验证中的请求除外）
api.interceptors.response.use(undefined, (error) => {
  if (error?.response?.status === 403 && !window.__SP_AUTH_VERIFYING) {
    localStorage.removeItem('sp_api_key')
    window.location.reload()
  }
  return Promise.reject(error)
})

export async function getAccounts() {
  const { data } = await api.get('/api/v1/accounts')
  return data.data || []
}

export function getInstanceOptions(params, { refresh = false } = {}) {
  const scope = {
    account_id: Number(params.account_id),
    provider: params.provider || '',
    resource_type: params.resource_type || '',
    region: params.region || '',
    regions_only: Boolean(params.regions_only),
  }
  const key = JSON.stringify(scope)
  if (refresh) clearInstanceOptionsCache(scope.account_id, scope.resource_type)
  else if (instanceOptionsCache.has(key)) return Promise.resolve(instanceOptionsCache.get(key))
  const request = api.get('/api/v1/metadata/instance-options', {
    params: { ...params, refresh },
    timeout: 90000,
  }).then(({ data }) => {
    const result = data.data || {}
    if (instanceOptionsCache.get(key) === request) instanceOptionsCache.set(key, result)
    return result
  }).catch((error) => {
    if (instanceOptionsCache.get(key) === request) instanceOptionsCache.delete(key)
    throw error
  })
  instanceOptionsCache.set(key, request)
  return request
}

export async function createAwsKeyPair(payload) {
  const { data } = await api.post('/api/v1/keypairs/aws', payload)
  clearInstanceOptionsCache(payload.account_id, payload.resource_type, payload.region)
  return data.data
}

export async function importAwsKeyPair(payload) {
  const { data } = await api.post('/api/v1/keypairs/aws/import', payload)
  clearInstanceOptionsCache(payload.account_id, payload.resource_type, payload.region)
  return data.data
}

export async function createAccount(payload) {
  const { data } = await api.post('/api/v1/accounts', payload)
  return data
}

export async function deleteAccount(accountId) {
  const { data } = await api.delete(`/api/v1/accounts/${accountId}`)
  clearInstanceOptionsCache(accountId)
  return data
}

export async function getInstances(paramsOrProvider = '') {
  const params = typeof paramsOrProvider === 'string'
    ? { provider: paramsOrProvider || undefined }
    : (paramsOrProvider || {})
  const { data } = await api.get('/api/v1/instances', { params })
  return data.data || []
}

export async function listAwsEc2Brief(params) {
  const { data } = await api.get('/api/v1/instances/aws/ec2/brief', { params })
  return data.data || []
}

export async function listAwsLightsailBrief(params) {
  const { data } = await api.get('/api/v1/instances/aws/lightsail/brief', { params })
  return data.data || []
}

export async function getSecurityGroup(params) {
  const { data } = await api.get('/api/v1/instances/aws/security-group', { params })
  return data.data || {}
}

export async function getLightsailFirewall(params) {
  const { data } = await api.get('/api/v1/instances/aws/lightsail/firewall', { params })
  return data.data || {}
}

export async function addLightsailRule(payload) {
  const { data } = await api.post('/api/v1/instances/aws/lightsail/firewall/rule/add', payload)
  return data
}

export async function removeLightsailRule(payload) {
  const { data } = await api.post('/api/v1/instances/aws/lightsail/firewall/rule/remove', payload)
  return data
}

export async function syncInstances(accountId, resourceType = 'all', regions = []) {
  const payload = accountId ? { account_id: accountId, resource_type: resourceType } : {}
  if (accountId && Array.isArray(regions) && regions.length > 0) {
    payload.regions = regions
  }
  const { data } = await api.post('/api/v1/instances/sync', payload)
  return data.data
}

export async function getJob(jobId) {
  const { data } = await api.get(`/api/v1/jobs/${jobId}`)
  return data.data
}

export async function createInstance(payload) {
  const { data } = await api.post('/api/v1/instances/create', payload)
  return data
}

export async function actionInstance(payload) {
  const { data } = await api.post('/api/v1/instances/action', payload)
  return data
}

export async function removeInstanceRecord(instanceId) {
  const { data } = await api.delete(`/api/v1/instances/${instanceId}`)
  return data
}

export async function refreshInstance(instanceId) {
  const { data } = await api.post(`/api/v1/instances/${instanceId}/refresh`)
  return data.data
}

export async function addSgRule(payload) {
  const { data } = await api.post('/api/v1/instances/aws/security-group/rule/add', payload)
  return data
}

export async function removeSgRule(payload) {
  const { data } = await api.post('/api/v1/instances/aws/security-group/rule/remove', payload)
  return data
}

export async function getJobs() {
  const { data } = await api.get('/api/v1/jobs')
  return data.data || []
}

export async function getAudits() {
  const { data } = await api.get('/api/v1/jobs/audits')
  return data.data || []
}
