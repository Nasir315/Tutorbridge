import { hashDeviceKey, readingTooSoon, validateReading } from '../_shared/domain/sensors.ts'
import { serviceClient } from '../_shared/auth.ts'
import { json, preflight } from '../_shared/http.ts'

Deno.serve(async (req) => {
  const early = preflight(req)
  if (early) return early
  const deviceKey = req.headers.get('x-device-key') ?? ''
  if (!deviceKey) return json({ error: 'unknown device' }, 401)
  const hash = await hashDeviceKey(deviceKey)
  const db = serviceClient()
  const { data: device } = await db.from('sensor_devices').select('id, active').eq('key_hash', hash).eq('active', true).maybeSingle()
  if (!device) return json({ error: 'unknown device' }, 401)
  const body = await req.json().catch(() => null) as {
    temperature_c?: number
    humidity_pct?: number
    soil_pct?: number
    light_pct?: number
  } | null
  if (!body) return json({ error: 'missing body' }, 400)
  const problem = validateReading({
    temperature_c: Number(body.temperature_c),
    humidity_pct: Number(body.humidity_pct),
    soil_pct: Number(body.soil_pct),
    light_pct: Number(body.light_pct),
  })
  if (problem) return json({ error: problem }, 400)
  const { data: last } = await db.from('sensor_readings').select('taken_at').eq('device_id', device.id).order('taken_at', { ascending: false }).limit(1).maybeSingle()
  if (readingTooSoon(last?.taken_at ? String(last.taken_at) : null, new Date())) return json({ error: 'too fast' }, 429)
  const { error } = await db.from('sensor_readings').insert({
    device_id: device.id,
    temperature_c: body.temperature_c,
    humidity_pct: body.humidity_pct,
    soil_pct: body.soil_pct,
    light_pct: body.light_pct,
  })
  if (error) return json({ error: 'not saved' }, 500)
  return json({ ok: true })
})
