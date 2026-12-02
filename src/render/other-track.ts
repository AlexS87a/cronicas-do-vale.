export const TRACK = {
  batchMs: 200,
  restartAfter: 1.5,
  leadMs: 400,
  leadGrowMs: 250,
  longestLeadMs: 1500,
  leadDecayMs: 60_000,
  leadSmoothMs: 800,
  steerMs: 2000,
  catchUp: 0.1,
  easeMs: 60,
  settleMs: 1,
  resyncBehindMs: 6000,
  speedSmoothMs: 120,
  restingSpeed: 0.01,
  fastest: 12,
  walkFrom: 0.2,
  stillBelow: 0.1,
  millisecondsPerSecond: 1000,
  fadeRate: 4.5,
  settledWithin: 0.004,
} as const;

export interface TrackSample {
  readonly at: number;
  readonly x: number;
  readonly z: number;
  readonly facing: number;
}

export interface Track {
  samples: TrackSample[];
  head: number;
  lead: number;
  lag: number;
  speed: number;
  moving: boolean;
  wait: number;
  idle: number;
  offset: number | null;
}

export interface TrackPose {
  readonly x: number;
  readonly z: number;
  readonly facing: number;
  readonly speed: number;
  readonly moving: boolean;
}

interface Place {
  readonly x: number;
  readonly z: number;
  readonly facing: number;
  readonly speed: number;
}

export function createTrack(start: TrackSample): Track {
  return { samples: [start], head: start.at, lead: TRACK.leadMs, lag: 0, speed: 0, moving: false, wait: 0, idle: 0, offset: null };
}

export function placeTrack(track: Track, sample: TrackSample): void {
  track.samples = [sample];
  track.head = sample.at;
  track.lead = TRACK.leadMs;
  track.lag = 0;
  track.speed = 0;
  track.moving = false;
  track.wait = 0;
  track.idle = 0;
  track.offset = null;
}

export function trackTime(track: Track, arrival: number, placedAt: number | undefined): number {
  if (placedAt === undefined) return arrival;
  const offset: number = track.offset ?? arrival - placedAt;
  track.offset = offset;
  return placedAt + offset;
}

function lastPace(samples: readonly TrackSample[]): number {
  const from: TrackSample | undefined = samples[samples.length - 2];
  const to: TrackSample | undefined = samples[samples.length - 1];
  if (from === undefined || to === undefined || to.at <= from.at) return TRACK.fastest;
  const pace: number = (Math.hypot(to.x - from.x, to.z - from.z) / (to.at - from.at)) * TRACK.millisecondsPerSecond;
  return pace >= TRACK.walkFrom ? Math.min(pace, TRACK.fastest) : TRACK.fastest;
}

function standUntil(samples: readonly TrackSample[], last: TrackSample, sample: TrackSample): number {
  if (sample.at - last.at <= TRACK.batchMs * TRACK.restartAfter) return last.at;
  const walkedMs: number = (Math.hypot(sample.x - last.x, sample.z - last.z) / lastPace(samples)) * TRACK.millisecondsPerSecond;
  return Math.max(last.at, sample.at - Math.max(TRACK.batchMs, walkedMs));
}

export function pushSample(track: Track, sample: TrackSample): void {
  const last: TrackSample | undefined = track.samples[track.samples.length - 1];
  if (last !== undefined && sample.at <= last.at) return;
  const idle: boolean = last === undefined || track.head >= last.at;
  const from: number = last === undefined ? sample.at : standUntil(track.samples, last, sample);
  if (last !== undefined && from > last.at) {
    if (idle) track.head = from;
    track.samples.push({ ...last, at: from });
  } else if (idle && track.samples.length > 1) track.lead = Math.min(TRACK.longestLeadMs, track.lead + Math.max(TRACK.leadGrowMs, track.idle));
  track.samples.push(sample);
  if (idle) {
    track.wait = Math.max(0, track.lead - (sample.at - track.head));
    track.lag = track.lead;
  }
  while (track.samples.length > 2 && (track.samples[1]?.at ?? Number.POSITIVE_INFINITY) <= track.head) track.samples.shift();
}

function turnBetween(from: number, to: number, share: number): number {
  let delta: number = (to - from) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return from + delta * share;
}

function still(sample: TrackSample): Place {
  return { x: sample.x, z: sample.z, facing: sample.facing, speed: 0 };
}

export function placeAt(track: Track, at: number): Place | null {
  const samples: readonly TrackSample[] = track.samples;
  const first: TrackSample | undefined = samples[0];
  if (first === undefined) return null;
  if (at <= first.at) return still(first);
  for (let index: number = 1; index < samples.length; index += 1) {
    const from: TrackSample | undefined = samples[index - 1];
    const to: TrackSample | undefined = samples[index];
    if (from === undefined || to === undefined || at > to.at) continue;
    const span: number = to.at - from.at;
    const share: number = span <= 0 ? 1 : (at - from.at) / span;
    const dx: number = to.x - from.x;
    const dz: number = to.z - from.z;
    const speed: number = span <= 0 ? 0 : (Math.hypot(dx, dz) / span) * TRACK.millisecondsPerSecond;
    const facing: number = speed >= TRACK.walkFrom ? Math.atan2(dx, dz) : turnBetween(from.facing, to.facing, share);
    return { x: from.x + dx * share, z: from.z + dz * share, facing, speed };
  }
  const last: TrackSample | undefined = samples[samples.length - 1];
  return last === undefined ? null : still(last);
}

function eased(dtMs: number, smoothMs: number): number {
  return 1 - Math.exp(-dtMs / smoothMs);
}

function headStep(track: Track, lag: number, dtMs: number, held: boolean): number {
  if (held) return 0;
  if (track.wait > 0) {
    track.wait = Math.max(0, track.wait - dtMs);
    return 0;
  }
  if (lag <= TRACK.settleMs) return lag;
  const steer: number = Math.max(-TRACK.catchUp, Math.min(TRACK.catchUp, (track.lag - track.lead) / TRACK.steerMs));
  return Math.min(dtMs * (1 + steer), lag * eased(dtMs, TRACK.easeMs));
}

export function stepTrack(track: Track, dt: number, held: boolean): TrackPose | null {
  const last: TrackSample | undefined = track.samples[track.samples.length - 1];
  if (last === undefined) return null;
  if (last.at - track.head > TRACK.resyncBehindMs) placeTrack(track, last);
  const before: Place | null = placeAt(track, track.head);
  const dtMs: number = Math.max(0, dt) * TRACK.millisecondsPerSecond;
  const lag: number = Math.max(0, last.at - track.head);
  track.lag += (lag - track.lag) * eased(dtMs, TRACK.leadSmoothMs);
  track.lead += (TRACK.leadMs - track.lead) * eased(dtMs, TRACK.leadDecayMs);
  track.head = Math.min(last.at, track.head + headStep(track, lag, dtMs, held));
  track.idle = track.head >= last.at ? track.idle + dtMs : 0;
  const place: Place | null = placeAt(track, track.head);
  if (place === null || before === null) return null;
  if (dtMs > 0) {
    const drawn: number = Math.hypot(place.x - before.x, place.z - before.z) / dt;
    track.speed += (drawn - track.speed) * eased(dtMs, TRACK.speedSmoothMs);
    if (drawn === 0 && track.speed < TRACK.restingSpeed) track.speed = 0;
  }
  track.moving = track.moving ? track.speed >= TRACK.stillBelow : track.speed >= TRACK.walkFrom;
  return { x: place.x, z: place.z, facing: place.facing, speed: track.speed, moving: track.moving };
}

export function fadeToward(value: number, target: number, dt: number): number {
  const next: number = value + (target - value) * (1 - Math.exp(-TRACK.fadeRate * Math.max(0, dt)));
  return Math.abs(target - next) < TRACK.settledWithin ? target : next;
}
