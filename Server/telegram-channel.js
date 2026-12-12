// Use the same URL rules when publishing a subscription task and when checking it.
export const channelLinkError = 'Для автопроверки укажи публичную ссылку канала вида https://t.me/channel_name.';

export function channelUsernameFromUrl(value) {
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || !['t.me', 'www.t.me'].includes(url.hostname)) return '';
    const username = url.pathname.split('/').filter(Boolean)[0] || '';
    if (!/^[A-Za-z0-9_]{5,}$/.test(username) || ['joinchat', 'share', 'addstickers'].includes(username.toLowerCase())) return '';
    return username;
  } catch {
    return '';
  }
}
