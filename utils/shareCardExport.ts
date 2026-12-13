import { Platform, Share } from 'react-native';
import { saveGalleryShareImage, writeTempShareImage } from '../modules/digital-wellbeing';

export async function exportSvgCardToFile( params: {
  svgString: string;
  width: number;
  height: number;
  format: 'png' | 'jpeg';
  fileName: string;
  mode: 'share' | 'save';
  nativeBase64Png?: string | null;
} ): Promise<{ ok: boolean; message: string }> {
  const { svgString, width, height, format, fileName, mode, nativeBase64Png } = params;
  const ext = format === 'jpeg' ? 'jpg' : 'png';
  const mimeType = format === 'jpeg' ? 'image/jpeg' : 'image/png';

  if ( Platform.OS === 'web' && typeof document !== 'undefined' ) {
    const svgBlob = new Blob( [ svgString ], { type: 'image/svg+xml;charset=utf-8' } );
    const svgUrl = URL.createObjectURL( svgBlob );
    try {
      const img = new window.Image();
      img.width = width;
      img.height = height;
      await new Promise<void>( ( resolve, reject ) => {
        img.onload = () => resolve();
        img.onerror = () => reject( new Error( 'Could not render card preview' ) );
        img.src = svgUrl;
      } );

      const canvas = document.createElement( 'canvas' );
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext( '2d' );
      if ( !ctx ) throw new Error( 'Canvas rendering unavailable' );
      ctx.drawImage( img, 0, 0, width, height );

      const blob = await new Promise<Blob | null>( ( resolve ) =>
        canvas.toBlob( ( b ) => resolve( b ), mimeType, 0.94 )
      );
      if ( !blob ) throw new Error( 'Could not encode image' );

      if ( mode === 'share' && typeof navigator !== 'undefined' && navigator.share && navigator.canShare ) {
        const file = new File( [ blob ], `${ fileName }.${ ext }`, { type: mimeType } );
        if ( navigator.canShare( { files: [ file ] } ) ) {
          await navigator.share( { files: [ file ], title: '7ask Share Card' } );
          return { ok: true, message: 'Share sheet opened.' };
        }
      }

      const outUrl = URL.createObjectURL( blob );
      const a = document.createElement( 'a' );
      a.href = outUrl;
      a.download = `${ fileName }.${ ext }`;
      document.body.appendChild( a );
      a.click();
      document.body.removeChild( a );
      setTimeout( () => URL.revokeObjectURL( outUrl ), 1000 );
      return { ok: true, message: `Saved ${ fileName }.${ ext }` };
    } finally {
      URL.revokeObjectURL( svgUrl );
    }
  }

  // Native Android / iOS export
  if ( nativeBase64Png ) {
    if ( mode === 'save' ) {
      const savedUri = await saveGalleryShareImage( nativeBase64Png, fileName, format );
      if ( savedUri ) {
        return { ok: true, message: `Saved to Pictures/7ask (${ ext.toUpperCase() })` };
      }
    }
    const tempUri = await writeTempShareImage( nativeBase64Png, fileName, format );
    if ( tempUri ) {
      const Sharing = await import( 'expo-sharing' );
      if ( await Sharing.isAvailableAsync() ) {
        await Sharing.shareAsync( tempUri, {
          mimeType,
          dialogTitle: 'Share 7ask card',
        } );
        return { ok: true, message: 'Image card ready to share.' };
      }
      await Share.share( { title: '7ask Share Card', url: tempUri, message: '7ask Share Card' } );
      return { ok: true, message: 'Image card ready to share.' };
    }
  }

  // Fallback: print/share HTML wrapper if bitmap bridge unavailable
  const Print = await import( 'expo-print' );
  const Sharing = await import( 'expo-sharing' );
  const { uri } = await Print.printToFileAsync( {
    html: `<!DOCTYPE html><html><body style="margin:0;background:#0E181E;display:flex;justify-content:center;align-items:center;">${ svgString }</body></html>`,
  } );
  if ( await Sharing.isAvailableAsync() ) {
    await Sharing.shareAsync( uri, { dialogTitle: 'Share 7ask card' } );
  }
  return { ok: true, message: 'Card exported for sharing.' };
}
