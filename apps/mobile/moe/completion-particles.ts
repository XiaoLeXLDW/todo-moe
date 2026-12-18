import { colorContrast, mixColor } from './themes';

export type CompletionParticleVariant = 'task' | 'list' | 'checklist';
export type CompletionParticleProfile = 'lively' | 'maximal';
export type BurstUniforms = { operationId: number; values: number[] };
type BurstRequest = {
  x: number; y: number; durationMs: number; variant: CompletionParticleVariant;
  profile: CompletionParticleProfile; color: string; secondaryColor: string; operationId: number; owner?: string;
};

function palette(color: string, secondaryColor: string) {
  const bright = colorContrast(color, '#000000') > 7;
  return [mixColor(color, '#32EF92', bright ? .34 : .67), mixColor(secondaryColor, '#AA91FF', bright ? .30 : .55)];
}

/** List coordinates are fractions of the canvas, local coordinates are dp. Keep STRIDE
 * and BurstKind in ParticleBurst.kt in sync. One writer per window. */
export function createBurstRegistry(publish: (requests: BurstUniforms[]) => void) {
  let token = 0;
  let epoch = 0;
  // The window owns flights, not the row or badge that launched them. Keep
  // timers and owner IDs on JS only, outside the shareable paint uniforms.
  type Flight = { request: BurstUniforms; expiry: ReturnType<typeof setTimeout>; owner?: string };
  let active: Flight[] = [];
  const send = () => publish(active.map(flight => flight.request));
  function remove(match: (flight: Flight) => boolean) {
    const next = active.filter(flight => {
      if (!match(flight)) return true;
      clearTimeout(flight.expiry);
      return false;
    });
    if (next.length === active.length) return;
    active = next;
    send();
  }
  return {
    get epoch() { return epoch; },
    launch({ x, y, durationMs, variant, profile, color, secondaryColor, operationId, owner }: BurstRequest) {
      const [primary, accent] = palette(color, secondaryColor);
      const request = { operationId, values: [
        ++token, x, y, durationMs, variant === 'task' ? 0 : variant === 'list' ? 1 : 2,
        profile === 'maximal' ? 1 : 0, parseInt(primary.slice(1), 16), parseInt(accent.slice(1), 16),
      ] };
      const cancel = () => remove(flight => flight.request === request);
      if (active.length === 6) clearTimeout(active.shift()!.expiry);
      // Android ends the flight on its own vsync clock. Allow for the initial
      // Fabric commit before retiring its command from the JS snapshot.
      active.push({ request, owner, expiry: setTimeout(cancel, durationMs + 100) });
      send();
      return cancel;
    },
    cancelOperation: (id: number) => remove(flight => flight.request.operationId === id),
    cancelOwner: (owner: string) => remove(flight => flight.owner === owner),
    clear() {
      epoch++;
      remove(() => true);
    },
  };
}

export function visibleBursts(requests: BurstUniforms[], canceled: readonly number[]) {
  'worklet';
  const values: number[] = [];
  for (let i = 0; i < requests.length; i++) {
    const request = requests[i];
    if (request.operationId && canceled.includes(request.operationId)) continue;
    for (let j = 0; j < request.values.length; j++) values.push(request.values[j]);
  }
  return values;
}

/** Small, continuous fallback for Expo Go and non-Android renderers. */
export function createCompletionParticles(
  variant: CompletionParticleVariant = 'task',
  seed = 1,
  profile: CompletionParticleProfile = 'lively',
) {
  const list = variant === 'list';
  const small = variant === 'checklist';
  const maximal = profile === 'maximal';
  const count = small ? 3 : list ? (maximal ? 16 : 10) : (maximal ? 10 : 6);
  const distance = small ? 26 : list ? (maximal ? 190 : 125) : (maximal ? 128 : 72);
  return Array.from({ length: count }, (_, id) => {
    const angle = id * 2.399963 + (Number.isFinite(seed) ? seed % 31 : 0) * .31;
    const reach = distance * (.55 + (id % 4) * .15);
    return { id, dx: Math.cos(angle) * reach, dy: (Math.sin(angle) - .38) * reach,
      drop: distance * (list ? 1.6 : .75), angle, size: small ? 3 : list ? 9 : 6 };
  });
}

export function particlePose(fragment: ReturnType<typeof createCompletionParticles>[number], t: number) {
  'worklet';
  const flight = 1 - Math.exp(-4 * t);
  return {
    x: fragment.dx * flight, y: fragment.dy * flight + fragment.drop * t * t,
    opacity: Math.min(1, t * 20, (1 - t) * 2),
    rotate: fragment.angle + 8 * t, squash: .16 + .84 * Math.abs(Math.cos(fragment.angle + 9 * t)),
  };
}
