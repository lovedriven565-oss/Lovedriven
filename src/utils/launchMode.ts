// Resolve the home screen after Telegram has supplied its start parameter.
// Invitations and explicit game links always take precedence over the home.
export function launchMode(
  query: URLSearchParams, hash: string, startParam = '', beaconHome = true,
): 'delivery' | 'adventure' | 'journey' | 'trail' | 'classic' {
  const invite = /^#(duel|coop)=/.test(hash);
  const trail = query.get('track') === 'lanterns';
  const explicit = query.get('order') === 'beacon';
  if (invite || (trail && (query.has('practice') || query.has('beat')))) return 'trail';
  if (explicit && (trail || !query.has('track'))) {
    const mode=query.get('mode');
    return mode==='journey' || mode==='adventure' ? mode : 'delivery';
  }
  if (trail) return 'trail';
  if (query.has('track') || query.has('mode') || query.has('room') ||
      query.has('challenge') || query.has('cid') || query.has('ref')) return 'classic';
  const start = startParam || query.get('tgWebAppStartParam') ||
    query.get('startapp') || new URLSearchParams(hash.slice(1)).get('tgWebAppStartParam');
  if (start) return start === 'beacon' ? 'delivery' : 'classic';
  if (query.has('feel') || query.has('practice') || query.has('beat')) return 'trail';
  return beaconHome ? 'delivery' : 'classic';
}
