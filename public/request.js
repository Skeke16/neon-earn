// A lost response does not tell us whether a write committed. Never replay it.
async function earnviloRequest(path, options = {}) {
  const read = (options.method || 'GET').toUpperCase() === 'GET';
  const unavailable = read
    ? 'Не удалось получить данные. Проверь подключение и попробуй ещё раз.'
    : 'Сервер не подтвердил результат. Проверь статус операции перед повторной отправкой.';
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), read ? 20000 : 45000);
    let response, data;
    try {
      response = await fetch(path, { ...options, signal: controller.signal });
      data = await response.json();
    } catch {
      // Interrupted connection, timeout, or an HTML loading page from the host.
    } finally {
      clearTimeout(timeout);
    }
    const valid = data !== null && typeof data === 'object';
    if (response?.ok && valid) return data;
    const transient = !response || (response.ok && !valid) ||
      [408, 500, 502, 503, 504].includes(response.status);
    if (!read || attempt || !transient) {
      if (typeof data?.error === 'string') throw new Error(data.error);
      if (response && !transient) throw new Error('Ошибка запроса (' + response.status + ')');
      throw new Error(unavailable);
    }
    await new Promise(resolve => setTimeout(resolve, 500 + Math.random() * 500));
  }
}
