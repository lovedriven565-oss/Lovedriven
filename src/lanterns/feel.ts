// Invitations and team practice must use the same rules as the Worker.
export function raceMode(query: URLSearchParams, multiplayer: boolean) {
  const requested = query.get('feel');
  const classic = !multiplayer && (requested === 'classic' || (requested === null && query.has('beat')));
  const experiment = !multiplayer && requested === '5' && query.get('run') === 'bridge';
  const slalom = multiplayer || (!classic && requested !== '2');
  const links = slalom && !experiment && (multiplayer || requested !== '3');
  const feel = experiment ? '5' : classic ? 'classic' : links ? '4.1' : slalom ? '3' : '2';
  const prefix = classic ? '' : 'v' + feel.replace('.', '') + '-';
  const recordKey = (sprint: boolean) => 'lanterns-' + prefix + 'best-' + (sprint ? 'bridge' : 'full');
  return { classic, experiment, slalom, links, feel, recordKey };
}
