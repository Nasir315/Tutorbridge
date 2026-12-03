export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

export function preflight(req: Request): Response | null {
  return req.method === 'OPTIONS' ? new Response('ok', { headers: corsHeaders }) : null
}

/** Students have no real email. Their login is mapped to this internal address, never shown to anyone. */
export function studentEmail(username: string): string {
  return `${username}@students.tutorbridge.invalid`
}

export const USERNAME_RULE = /^[a-z][a-z0-9]{2,15}$/
export const PIN_RULE = /^[0-9]{6}$/
