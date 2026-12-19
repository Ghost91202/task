/**
 * Deterministic lightweight 2D screen-mate physics and character-specific motion mapper.
 * Zero continuous React state updates: designed to drive Reanimated shared values cleanly.
 */

import type {
  AvatarFamily,
  AvatarPresenceMode,
  AvatarVariant,
  TasklingAnimationState,
} from '../../../types/taskling';
import type { SafeSurface } from './surfaceRegistry';

export interface PhysicsBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 'left' | 'right';
  onGround: boolean;
  surfaceId: string;
}

export function selectFamilyMovement(
  family: AvatarFamily,
  variant: AvatarVariant,
  action: 'move' | 'climb' | 'jump' | 'idle' | 'play'
): TasklingAnimationState {
  if (action === 'idle') return 'breathing';
  if (action === 'climb') {
    if (family === 'robot') return 'hovering';
    if (family === 'fantasy' && variant === 'hero') return 'swinging';
    return 'climbing';
  }
  if (action === 'jump') {
    if (family === 'animal' && variant === 'cat') return 'pouncing';
    if (family === 'fantasy') return 'parkour';
    if (family === 'robot') return 'hovering';
    return 'jumping';
  }
  if (action === 'play') {
    if (family === 'fantasy' && variant === 'hero') return 'swinging';
    if (family === 'animal' && variant === 'monkey') return 'hanging';
    if (family === 'animal' && variant === 'cat') return 'pouncing';
    return 'dancing';
  }
  // 'move'
  if (family === 'robot') return 'walking';
  if (family === 'fantasy' && variant === 'ninja') return 'running';
  return 'walking';
}

export function stepPhysicsBody(
  body: PhysicsBody,
  target: { x: number; y: number },
  surfaces: SafeSurface[],
  avatarSize: number,
  dtSec: number
): PhysicsBody {
  const dt = Math.min(0.05, Math.max(0.008, dtSec));
  const gravity = 980;
  let { x, y, vx, vy, facing, onGround, surfaceId } = body;

  const dx = target.x - x;
  const dy = target.y - y;

  if (Math.abs(dx) > 4) {
    const speed = 135;
    vx = dx > 0 ? speed : -speed;
    facing = dx > 0 ? 'right' : 'left';
  } else {
    vx *= 0.72;
    if (Math.abs(vx) < 4) vx = 0;
  }

  // Jump impulse when target surface is significantly higher
  if (onGround && dy < -32) {
    vy = -440;
    onGround = false;
  }

  if (!onGround) {
    vy += gravity * dt;
  }

  x += vx * dt;
  const nextY = y + vy * dt;

  // Landing collision detection against surface top edges
  let landed = false;
  if (vy >= 0) {
    const prevFeet = y + avatarSize;
    const nextFeet = nextY + avatarSize;
    const centerX = x + avatarSize * 0.5;
    for (const s of surfaces) {
      if (centerX >= s.x - 10 && centerX <= s.x + s.width + 10) {
        if (prevFeet <= s.y + 8 && nextFeet >= s.y) {
          y = s.y - avatarSize;
          vy = 0;
          onGround = true;
          surfaceId = s.id;
          landed = true;
          break;
        }
      }
    }
  }

  if (!landed) {
    y = nextY;
    // Check if walked off edge
    const currentSurf = surfaces.find((s) => s.id === surfaceId);
    if (
      onGround &&
      currentSurf &&
      (x + avatarSize * 0.5 < currentSurf.x - 10 || x + avatarSize * 0.5 > currentSurf.x + currentSurf.width + 10)
    ) {
      onGround = false;
    }
  }

  return { x, y, vx, vy, facing, onGround, surfaceId };
}

export function pickNextRoamWaypoint(
  surfaces: SafeSurface[],
  avatarSize: number,
  mode: AvatarPresenceMode,
  seed = Math.random()
): { x: number; y: number; surface: SafeSurface; action: 'move' | 'climb' | 'jump' | 'idle' | 'play' } | null {
  if (surfaces.length === 0) return null;
  if (mode === 'rest' || mode === 'hidden' || mode === 'study_together') return null;

  const eligible =
    mode === 'calm'
      ? surfaces.filter((s) => s.kind === 'nav_bar')
      : surfaces;
  const pool = eligible.length > 0 ? eligible : surfaces;
  const idx = Math.floor(Math.abs(seed) * pool.length) % pool.length;
  const surface = pool[idx];
  const span = Math.max(0, surface.width - avatarSize);
  const x = surface.x + span * ((Math.abs(seed * 7.31)) % 1);
  const y = surface.y - avatarSize;

  const action =
    surface.kind === 'climb_edge'
      ? 'climb'
      : mode === 'playful' && seed > 0.65
      ? 'play'
      : mode === 'calm'
      ? 'idle'
      : 'move';

  return { x, y, surface, action };
}
