import type { ShareCardAspect, ShareCardPayload, ShareCardTheme } from '../types/messaging';

export const SHARE_CARD_DIMENSIONS: Record<ShareCardAspect, { width: number; height: number; label: string }> = {
  square: { width: 1080, height: 1080, label: 'Square 1:1' },
  story: { width: 1080, height: 1920, label: 'Story 9:16' },
  portrait: { width: 1080, height: 1350, label: 'Portrait 4:5' },
  landscape: { width: 1200, height: 630, label: 'Landscape' },
};

export interface ShareThemePalette {
  id: ShareCardTheme;
  label: string;
  bgStart: string;
  bgEnd: string;
  accent: string;
  accentText: string;
  text: string;
  subtext: string;
  curveStroke: string;
}

export const SHARE_CARD_THEMES: Record<ShareCardTheme, ShareThemePalette> = {
  midnight_sage: {
    id: 'midnight_sage',
    label: 'Midnight Sage',
    bgStart: '#0E1C20',
    bgEnd: '#193730',
    accent: '#65D6B0',
    accentText: '#09241D',
    text: '#F2F7F5',
    subtext: '#A5BCB6',
    curveStroke: '#65D6B0',
  },
  deep_lavender: {
    id: 'deep_lavender',
    label: 'Deep Lavender',
    bgStart: '#181826',
    bgEnd: '#252140',
    accent: '#A98BFF',
    accentText: '#140F29',
    text: '#F5F3FF',
    subtext: '#B5AED1',
    curveStroke: '#A98BFF',
  },
  warm_amber: {
    id: 'warm_amber',
    label: 'Warm Amber',
    bgStart: '#231D15',
    bgEnd: '#352A1B',
    accent: '#D6AC68',
    accentText: '#1E160B',
    text: '#F9F5EE',
    subtext: '#C6B79E',
    curveStroke: '#D6AC68',
  },
  ocean_blue: {
    id: 'ocean_blue',
    label: 'Ocean Blue',
    bgStart: '#0D2134',
    bgEnd: '#153452',
    accent: '#59A6F5',
    accentText: '#071726',
    text: '#EFF6FF',
    subtext: '#9AB8D6',
    curveStroke: '#59A6F5',
  },
  light_sage: {
    id: 'light_sage',
    label: 'Light Sage',
    bgStart: '#EFF5F2',
    bgEnd: '#DFECE6',
    accent: '#176B58',
    accentText: '#FFFFFF',
    text: '#13262F',
    subtext: '#4B635E',
    curveStroke: '#176B58',
  },
};

function escapeXml( raw: string ): string {
  return raw
    .replace( /&/g, '&amp;' )
    .replace( /</g, '&lt;' )
    .replace( />/g, '&gt;' )
    .replace( /"/g, '&quot;' )
    .replace( /'/g, '\u2019' );
}

function wrapLines( text: string, maxChars: number, maxLines: number ): string[] {
  const words = text.trim().split( /\s+/ ).filter( Boolean );
  const lines: string[] = [];
  let current = '';
  for ( const w of words ) {
    const next = current ? `${ current } ${ w }` : w;
    if ( next.length <= maxChars ) {
      current = next;
    } else {
      if ( current ) lines.push( current );
      current = w;
      if ( lines.length >= maxLines ) break;
    }
  }
  if ( current && lines.length < maxLines ) lines.push( current );
  return lines.slice( 0, maxLines );
}

export interface BuildShareSvgOptions {
  payload: ShareCardPayload;
  aspect: ShareCardAspect;
  theme: ShareCardTheme;
  includeUsername: boolean;
  includeStats: boolean;
  includeExcerpt: boolean;
}

export function buildShareCardSvg( options: BuildShareSvgOptions ): {
  svg: string;
  width: number;
  height: number;
} {
  const { width, height } = SHARE_CARD_DIMENSIONS[ options.aspect ];
  const palette = SHARE_CARD_THEMES[ options.theme ];
  const { payload } = options;

  const isLandscape = options.aspect === 'landscape';
  const cx = width / 2;
  const cy = height / 2;
  const padX = isLandscape ? 84 : 88;
  const padY = isLandscape ? 72 : 96;

  const eyebrow = escapeXml(
    (
      payload.eyebrow ||
      ( payload.template === 'room_invitation'
        ? "YOU'RE INVITED"
        : payload.template === 'study_plan'
          ? 'MY STUDY PLAN'
          : payload.template === 'study_streak'
            ? 'STUDY STREAK'
            : payload.template === 'weekly_report'
              ? 'WEEKLY REPORT'
              : payload.template === 'leaderboard'
                ? 'LEADERBOARD RANK'
                : payload.template === 'public_journal'
                  ? 'STUDY JOURNAL'
                  : 'PERSONAL BEST' )
    ).toUpperCase()
  );

  const titleLines = wrapLines( payload.title || 'Focused on 7ask', isLandscape ? 26 : 18, 2 );
  const safeUsername =
    options.includeUsername && payload.username
      ? escapeXml( payload.username.startsWith( '@' ) ? payload.username : `@${ payload.username }` )
      : '';

  const showMetric = options.includeStats && Boolean( payload.metricValue );
  const metricText = escapeXml( payload.metricValue || '' );
  const metricSub = escapeXml( payload.metricLabel || payload.subtitle || '' );
  const excerptLines =
    options.includeExcerpt && payload.excerpt
      ? wrapLines( payload.excerpt, isLandscape ? 52 : 34, 3 )
      : [];

  // Decorative Sage Flow curves
  const decorSvg =
    payload.template === 'study_streak'
      ? `<path d="M ${ cx } ${ cy - 350 } C ${ cx + 70 } ${ cy - 250 }, ${ cx + 110 } ${ cy - 150 }, ${ cx + 20 } ${ cy - 70 } C ${ cx - 75 } ${ cy - 75 }, ${ cx - 95 } ${ cy - 175 }, ${ cx - 35 } ${ cy - 255 } C ${ cx - 10 } ${ cy - 225 }, ${ cx - 20 } ${ cy - 190 }, ${ cx + 5 } ${ cy - 195 } C ${ cx + 25 } ${ cy - 230 }, ${ cx + 10 } ${ cy - 305 }, ${ cx } ${ cy - 350 } Z" fill="${ palette.accent }" fill-opacity="0.9"/>`
      : `<g fill="none" stroke="${ palette.curveStroke }" stroke-opacity="0.16" stroke-width="2.5">
          <circle cx="${ width * 0.88 }" cy="${ height * 0.16 }" r="160" />
          <circle cx="${ width * 0.88 }" cy="${ height * 0.16 }" r="260" />
          <circle cx="${ width * 0.88 }" cy="${ height * 0.16 }" r="360" />
          <circle cx="${ width * 0.88 }" cy="${ height * 0.16 }" r="460" />
          <circle cx="${ width * 0.88 }" cy="${ height * 0.16 }" r="560" />
         </g>`;

  // Weekly report bar chart SVG if bars provided
  const bars = options.includeStats && payload.chartBars?.length ? payload.chartBars.slice( 0, 7 ) : [];
  const maxBar = Math.max( 1, ...bars );
  const barsSvg =
    bars.length > 0
      ? `<g transform="translate(${ cx - ( bars.length * 46 ) / 2 }, ${ cy + 70 })">
          ${ bars
            .map( ( val, idx ) => {
              const barH = Math.max( 14, Math.round( ( val / maxBar ) * 110 ) );
              return `<rect x="${ idx * 46 }" y="${ 110 - barH }" width="28" height="${ barH }" rx="8" fill="${ palette.accent }" fill-opacity="${ val > 0 ? 0.9 : 0.25 }"/>`;
            } )
            .join( '' ) }
         </g>`
      : '';

  const centerVisual = showMetric
    ? payload.template === 'study_streak'
      ? `<text x="${ cx }" y="${ cy + 65 }" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="136" font-weight="700" fill="${ palette.text }">${ metricText }</text>
         <text x="${ cx }" y="${ cy + 130 }" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="34" font-weight="600" letter-spacing="8" fill="${ palette.accent }">${ metricSub.toUpperCase() }</text>`
      : `<circle cx="${ cx }" cy="${ cy - 30 }" r="${ isLandscape ? 92 : 128 }" fill="none" stroke="${ palette.accent }" stroke-opacity="0.6" stroke-width="4" />
         <text x="${ cx }" y="${ cy - 8 }" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="${ isLandscape ? 64 : 84 }" font-weight="700" fill="${ palette.text }">${ metricText }</text>`
    : '';

  const ctaSvg = payload.ctaLabel
    ? `<rect x="${ padX }" y="${ height - padY - 104 }" width="${ width - padX * 2 }" height="96" rx="26" fill="${ palette.accent }" />
       <text x="${ cx }" y="${ height - padY - 44 }" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="34" font-weight="700" fill="${ palette.accentText }">${ escapeXml( payload.ctaLabel ) }</text>`
    : '';

  const headlineYStart =
    payload.template === 'study_streak'
      ? cy + 225
      : showMetric
        ? cy + ( isLandscape ? 120 : 185 )
        : cy - 80;
  const headlineSvg = titleLines
    .map(
      ( line, i ) =>
        `<text x="${ payload.template === 'study_plan' || payload.template === 'room_invitation' ? padX : cx }" y="${ headlineYStart + i * 74 }" text-anchor="${ payload.template === 'study_plan' || payload.template === 'room_invitation' ? 'start' : 'middle' }" font-family="system-ui, -apple-system, sans-serif" font-size="60" font-weight="700" fill="${ palette.text }">${ escapeXml( line ) }</text>`
    )
    .join( '' );

  const subtextY = headlineYStart + titleLines.length * 74 + 16;
  const subtextAlign = payload.template === 'study_plan' || payload.template === 'room_invitation' ? 'start' : 'middle';
  const subtextX = subtextAlign === 'start' ? padX : cx;
  const subLine = escapeXml( payload.subtitle || payload.metaLine || 'Discipline over distraction.' );

  const excerptSvg = excerptLines
    .map(
      ( line, i ) =>
        `<text x="${ subtextX }" y="${ subtextY + 62 + i * 44 }" text-anchor="${ subtextAlign }" font-family="system-ui, -apple-system, sans-serif" font-size="30" fill="${ palette.subtext }">${ escapeXml( line ) }</text>`
    )
    .join( '' );

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${ width }" height="${ height }" viewBox="0 0 ${ width } ${ height }">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${ palette.bgStart }" />
      <stop offset="100%" stop-color="${ palette.bgEnd }" />
    </linearGradient>
  </defs>
  <rect width="${ width }" height="${ height }" rx="48" fill="url(#bgGrad)" />
  ${ decorSvg }
  <text x="${ padX }" y="${ padY + 40 }" font-family="system-ui, -apple-system, sans-serif" font-size="54" font-weight="800" letter-spacing="-1" fill="${ palette.accent }">7ask.</text>
  <text x="${ subtextAlign === 'start' ? padX : cx }" y="${ showMetric && payload.template !== 'study_streak' ? cy - 210 : padY + 135 }" text-anchor="${ subtextAlign }" font-family="system-ui, -apple-system, sans-serif" font-size="28" font-weight="700" letter-spacing="5" fill="${ palette.subtext }">${ eyebrow }</text>
  ${ centerVisual }
  ${ barsSvg }
  ${ headlineSvg }
  <text x="${ subtextX }" y="${ subtextY }" text-anchor="${ subtextAlign }" font-family="system-ui, -apple-system, sans-serif" font-size="34" font-weight="500" fill="${ palette.subtext }">${ subLine }</text>
  ${ excerptSvg }
  ${ safeUsername ? `<text x="${ cx }" y="${ height - padY - ( payload.ctaLabel ? 136 : 16 ) }" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="32" font-weight="600" fill="${ palette.accent }">${ safeUsername }</text>` : '' }
  ${ ctaSvg }
</svg>`;

  return { svg, width, height };
}
