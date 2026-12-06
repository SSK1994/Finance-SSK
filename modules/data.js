export async function fetchViaRoutes(setName, routes, url, looksValid) {
  try {
    const resp = await fetch(url, { cache: 'no-store' });
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    const text = await resp.text();
    if (!looksValid(text)) throw new Error('ответ не похож на данные');
    return text;
  } catch (e) {
    throw new Error(`Ошибка сети: ${e.message}`);
  }
}

export function resetRouteCache() {}
