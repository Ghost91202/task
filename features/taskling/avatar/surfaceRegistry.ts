/**
 * Screen Surface Registry for the Global Living Avatar.
 * Tracks safe walkable surfaces (ledges, nav bar edge, header, climbable screen edges)
 * and forbidden zones (inputs, keyboard, timer buttons, modals, sensitive screens).
 */

export interface ScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SafeSurface {
  id: string;
  screen: string;
  x: number;
  y: number; // Y coordinate of the surface top edge where feet rest
  width: number;
  kind: 'nav_bar' | 'ledge' | 'header' | 'climb_edge' | 'desk';
}

export interface ForbiddenZone extends ScreenRect {
  id: string;
  reason: 'keyboard' | 'input' | 'button' | 'modal' | 'sensitive';
}

class ScreenSurfaceRegistry {
  private surfaces = new Map<string, SafeSurface>();
  private forbidden = new Map<string, ForbiddenZone>();

  registerSurface(surface: SafeSurface): void {
    this.surfaces.set(surface.id, surface);
  }

  unregisterSurface(id: string): void {
    this.surfaces.delete(id);
  }

  registerForbidden(zone: ForbiddenZone): void {
    this.forbidden.set(zone.id, zone);
  }

  unregisterForbidden(id: string): void {
    this.forbidden.delete(id);
  }

  getSurfacesForScreen(
    screen: string,
    viewportWidth: number,
    viewportHeight: number,
    safeTop: number,
    safeBottom: number,
    keyboardHeight = 0
  ): SafeSurface[] {
    const custom = Array.from(this.surfaces.values()).filter(
      (s) => s.screen === '*' || s.screen === screen
    );

    const usableBottom = Math.max(
      safeTop + 140,
      viewportHeight - (keyboardHeight > 0 ? keyboardHeight + 16 : safeBottom + 78)
    );

    const defaults: SafeSurface[] = [
      {
        id: 'default_nav_edge',
        screen: '*',
        x: 20,
        y: usableBottom,
        width: Math.max(120, viewportWidth - 40),
        kind: 'nav_bar',
      },
      {
        id: 'default_header_ledge',
        screen: '*',
        x: 24,
        y: safeTop + 62,
        width: Math.max(100, viewportWidth - 150),
        kind: 'header',
      },
      {
        id: 'default_right_climb',
        screen: '*',
        x: viewportWidth - 46,
        y: Math.max(safeTop + 120, usableBottom - 160),
        width: 34,
        kind: 'climb_edge',
      },
    ];

    return [...custom, ...defaults];
  }

  getForbiddenZones(
    viewportWidth: number,
    viewportHeight: number,
    keyboardHeight = 0
  ): ForbiddenZone[] {
    const list = Array.from(this.forbidden.values());
    if (keyboardHeight > 0) {
      list.push({
        id: 'system_keyboard',
        x: 0,
        y: Math.max(0, viewportHeight - keyboardHeight),
        width: viewportWidth,
        height: keyboardHeight,
        reason: 'keyboard',
      });
    }
    return list;
  }
}

export const surfaceRegistry = new ScreenSurfaceRegistry();

export function isPointInForbiddenZone(
  x: number,
  y: number,
  avatarSize: number,
  zones: ForbiddenZone[]
): boolean {
  const cx = x + avatarSize / 2;
  const cy = y + avatarSize / 2;
  return zones.some(
    (z) => cx >= z.x && cx <= z.x + z.width && cy >= z.y && cy <= z.y + z.height
  );
}

export function clampSafePosition(
  x: number,
  y: number,
  avatarSize: number,
  viewportWidth: number,
  viewportHeight: number,
  surfaces: SafeSurface[],
  zones: ForbiddenZone[]
): { x: number; y: number; surface: SafeSurface } {
  const clampedX = Math.max(8, Math.min(Math.max(8, viewportWidth - avatarSize - 8), x));
  const clampedY = Math.max(48, Math.min(Math.max(48, viewportHeight - avatarSize - 24), y));

  // Snap feet to nearest valid surface below or close by
  const feetY = clampedY + avatarSize;
  let best = surfaces[0] ?? {
    id: 'fallback',
    screen: '*',
    x: 16,
    y: viewportHeight - 84,
    width: viewportWidth - 32,
    kind: 'nav_bar',
  };
  let bestDist = Infinity;

  for (const s of surfaces) {
    const inX = clampedX + avatarSize * 0.5 >= s.x && clampedX + avatarSize * 0.5 <= s.x + s.width;
    const dist = Math.abs(s.y - feetY) + (inX ? 0 : 120);
    if (dist < bestDist) {
      bestDist = dist;
      best = s;
    }
  }

  let outX = Math.max(best.x, Math.min(best.x + best.width - avatarSize, clampedX));
  let outY = best.y - avatarSize;

  if (isPointInForbiddenZone(outX, outY, avatarSize, zones)) {
    const safeSurface =
      surfaces.find(
        (s) => !isPointInForbiddenZone(s.x, s.y - avatarSize, avatarSize, zones)
      ) ?? best;
    outX = Math.max(safeSurface.x, Math.min(safeSurface.x + safeSurface.width - avatarSize, clampedX));
    outY = safeSurface.y - avatarSize;
    if (isPointInForbiddenZone(outX, outY, avatarSize, zones)) {
      outX = Math.max(8, viewportWidth - avatarSize - 16);
      outY = 64;
    }
  }

  return { x: outX, y: outY, surface: best };
}
