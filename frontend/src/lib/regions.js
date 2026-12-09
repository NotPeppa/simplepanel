export const AWS_REGION_LABELS = {
  'us-east-1': '弗吉尼亚北部',
  'us-east-2': '俄亥俄',
  'us-west-1': '加州北部',
  'us-west-2': '俄勒冈',
  'ca-central-1': '加拿大中部',
  'sa-east-1': '圣保罗',
  'eu-west-1': '爱尔兰',
  'eu-west-2': '伦敦',
  'eu-west-3': '巴黎',
  'eu-north-1': '斯德哥尔摩',
  'eu-central-1': '法兰克福',
  'eu-central-2': '苏黎世',
  'eu-south-1': '米兰',
  'eu-south-2': '西班牙',
  'me-south-1': '巴林',
  'me-central-1': '阿联酋',
  'af-south-1': '开普敦',
  'il-central-1': '特拉维夫',
  'ap-south-1': '孟买',
  'ap-south-2': '海得拉巴',
  'ap-southeast-1': '新加坡',
  'ap-southeast-2': '悉尼',
  'ap-southeast-3': '雅加达',
  'ap-southeast-4': '墨尔本',
  'ap-southeast-5': '马来西亚',
  'ap-southeast-6': '新西兰',
  'ap-southeast-7': '泰国',
  'ap-northeast-1': '东京',
  'ap-northeast-2': '首尔',
  'ap-northeast-3': '大阪',
  'ap-east-1': '香港',
  'ap-east-2': '台北',
  'ca-west-1': '卡尔加里',
  'mx-central-1': '墨西哥',
}

export const DO_REGION_LABELS = {
  nyc1: '纽约',
  nyc3: '纽约',
  sfo2: '旧金山',
  sfo3: '旧金山',
  ams3: '阿姆斯特丹',
  sgp1: '新加坡',
  lon1: '伦敦',
  fra1: '法兰克福',
  tor1: '多伦多',
  blr1: '班加罗尔',
}

export const LIGHTSAIL_SUPPORTED_REGIONS = [
  'us-east-1',
  'us-east-2',
  'us-west-2',
  'ap-east-1',
  'ap-south-1',
  'ap-southeast-1',
  'ap-southeast-2',
  'ap-southeast-3',
  'ap-southeast-5',
  'ap-northeast-1',
  'ap-northeast-2',
  'ca-central-1',
  'eu-central-1',
  'eu-north-1',
  'eu-west-1',
  'eu-west-2',
  'eu-west-3',
  'eu-south-2',
  'sa-east-1',
]

export function formatRegionLabel(region, provider = 'aws', multiline = false) {
  if (!region) return '-'
  let label = ''
  if (provider === 'aws') label = AWS_REGION_LABELS[region] || ''
  if (provider === 'do') label = DO_REGION_LABELS[region] || ''
  if (!label) return region
  return multiline ? `${label}\n${region}` : `${label} · ${region}`
}

export function parseApiTimestamp(value) {
  if (!value) return NaN
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'number') return value
  const str = String(value).trim()
  if (!str) return NaN
  // 兼容后端历史无时区后缀的 UTC ISO 字符串（如 "2026-12-09T08:53:00.123456"）
  const hasTz = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(str)
  const normalized = hasTz ? str : `${str.replace(' ', 'T')}Z`
  return new Date(normalized).getTime()
}

export function formatLocalDateTime(value) {
  const ts = parseApiTimestamp(value)
  if (Number.isNaN(ts)) return '-'
  const d = new Date(ts)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export function formatRelativeTime(value, nowMs = Date.now()) {
  const ts = parseApiTimestamp(value)
  if (Number.isNaN(ts)) return '-'
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000))
  if (diffSec < 10) return '刚刚'
  if (diffSec < 60) return `${diffSec} 秒前`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin} 分钟前`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return `${diffHour} 小时前`
  return `${Math.floor(diffHour / 24)} 天前`
}
