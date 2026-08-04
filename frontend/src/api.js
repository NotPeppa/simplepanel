import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE || 'http://localhost:8000',
  timeout: 20000,
})

api.interceptors.request.use((config) => {
  config.headers['x-api-key'] = localStorage.getItem('sp_api_key') || 'change-me'
  return config
})

export async function getAccounts() {
  const { data } = await api.get('/api/v1/accounts')
  return data.data || []
}

export async function getInstanceOptions(params) {
  const { data } = await api.get('/api/v1/metadata/instance-options', { params })
  return data.data || {}
}

export async function createAwsKeyPair(payload) {
  const { data } = await api.post('/api/v1/keypairs/aws', payload)
  return data.data
}

export async function createAccount(payload) {
  const { data } = await api.post('/api/v1/accounts', payload)
  return data
}

export async function deleteAccount(accountId) {
  const { data } = await api.delete(`/api/v1/accounts/${accountId}`)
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

export async function syncInstances(accountId) {
  const payload = accountId ? { account_id: accountId } : {}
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
