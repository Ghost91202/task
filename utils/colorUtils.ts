function parseHex( hex: string ): [ number, number, number ] | null {
  const cleaned = hex.replace( '#', '' ).trim();
  if ( cleaned.length !== 6 ) return null;
  const r = parseInt( cleaned.slice( 0, 2 ), 16 );
  const g = parseInt( cleaned.slice( 2, 4 ), 16 );
  const b = parseInt( cleaned.slice( 4, 6 ), 16 );
  if ( [ r, g, b ].some( Number.isNaN ) ) return null;
  return [ r, g, b ];
}

export function hexToRgba( hex: string, alpha: number ): string {
  const rgb = parseHex( hex );
  if ( !rgb ) return `rgba(23, 107, 88, ${ alpha })`;
  return `rgba(${ rgb[ 0 ] }, ${ rgb[ 1 ] }, ${ rgb[ 2 ] }, ${ alpha })`;
}

export function lightenColor( hex: string, amount: number = 0.2 ): string {
  const rgb = parseHex( hex );
  if ( !rgb ) return hex;
  const [ r, g, b ] = rgb;
  const newR = Math.min( 255, Math.floor( r + ( 255 - r ) * amount ) );
  const newG = Math.min( 255, Math.floor( g + ( 255 - g ) * amount ) );
  const newB = Math.min( 255, Math.floor( b + ( 255 - b ) * amount ) );
  return `#${ newR.toString( 16 ).padStart( 2, '0' ) }${ newG.toString( 16 ).padStart( 2, '0' ) }${ newB.toString( 16 ).padStart( 2, '0' ) }`;
}

export function darkenColor( hex: string, amount: number = 0.25 ): string {
  const rgb = parseHex( hex );
  if ( !rgb ) return hex;
  const [ r, g, b ] = rgb;
  const newR = Math.max( 0, Math.floor( r * ( 1 - amount ) ) );
  const newG = Math.max( 0, Math.floor( g * ( 1 - amount ) ) );
  const newB = Math.max( 0, Math.floor( b * ( 1 - amount ) ) );
  return `#${ newR.toString( 16 ).padStart( 2, '0' ) }${ newG.toString( 16 ).padStart( 2, '0' ) }${ newB.toString( 16 ).padStart( 2, '0' ) }`;
}

export function getRelativeLuminance( hex: string ): number {
  const rgb = parseHex( hex );
  if ( !rgb ) return 0;
  const [ rs, gs, bs ] = rgb.map( ( c ) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow( ( s + 0.055 ) / 1.055, 2.4 );
  } );
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

export function getContrastRatio( fgHex: string, bgHex: string ): number {
  const l1 = getRelativeLuminance( fgHex );
  const l2 = getRelativeLuminance( bgHex );
  const lighter = Math.max( l1, l2 );
  const darker = Math.min( l1, l2 );
  return ( lighter + 0.05 ) / ( darker + 0.05 );
}

/**
 * Returns WCAG-accessible foreground color ('#FFFFFF' or '#0E1916') for a given background hex.
 */
export function getContrastTextColor( bgHex: string ): string {
  const whiteContrast = getContrastRatio( '#FFFFFF', bgHex );
  const darkContrast = getContrastRatio( '#0E1916', bgHex );
  return whiteContrast >= darkContrast ? '#FFFFFF' : '#0E1916';
}

export function getSubjectBgColor( color: string, isDark: boolean ): string {
  return hexToRgba( color, isDark ? 0.16 : 0.12 );
}
