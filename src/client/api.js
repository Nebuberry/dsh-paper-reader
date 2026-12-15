/** Same-origin calls to the paper-reader Host routes. */

/**
 * @param {'status'|'layout'|'analyze-page'|'translate'} name
 * @param {Record<string, unknown>} body
 * @returns {Promise<{ok: true, value: any} | {ok: false, error: {code: string, message: string, details?: object}}>}
 */
export async function postJson(name, body) {
  let response
  try {
    response = await fetch(`api/paper-reader/${name}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'NETWORK',
        message: `无法连接 DSH Host：${error instanceof Error ? error.message : String(error)}`,
      },
    }
  }

  let payload = null
  try {
    payload = await response.json()
  } catch {
    return {
      ok: false,
      error: { code: 'BAD_RESPONSE', message: `DSH Host 返回了 HTTP ${response.status}，但不是有效 JSON。` },
    }
  }
  if (response.ok !== true || payload === null || payload.ok !== true) {
    const error = payload !== null && typeof payload === 'object' && payload.error !== null
      && typeof payload.error === 'object'
      ? payload.error
      : { code: `HTTP_${response.status}`, message: `DSH Host 返回 HTTP ${response.status}。` }
    return { ok: false, error }
  }
  return { ok: true, value: payload.value }
}
