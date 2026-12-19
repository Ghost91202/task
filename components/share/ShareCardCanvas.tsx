import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { parse, SvgXml } from 'react-native-svg';
import {
  buildShareCardSvg,
  SHARE_CARD_DIMENSIONS,
  type BuildShareSvgOptions,
} from '../../utils/shareCardSvg';

interface ShareCardCanvasProps extends BuildShareSvgOptions {
  maxWidth: number;
  svgRef?: React.RefObject<unknown>;
}

export function ShareCardCanvas({
  payload,
  aspect,
  theme,
  includeUsername,
  includeStats,
  includeExcerpt,
  maxWidth,
  svgRef,
}: ShareCardCanvasProps) {
  const { svg } = buildShareCardSvg({
    payload,
    aspect,
    theme,
    includeUsername,
    includeStats,
    includeExcerpt,
  });
  const dims = SHARE_CARD_DIMENSIONS[aspect];
  const previewW = Math.min(maxWidth, 340);
  const previewH = Math.round((previewW * dims.height) / dims.width);

  const ast = useMemo(() => {
    try {
      return parse(svg);
    } catch {
      return null;
    }
  }, [svg]);

  return (
    <View style={[styles.frame, { width: previewW, height: previewH }]}>
      {ast ? (
        <Svg
          ref={svgRef as React.RefObject<Svg | null> | undefined}
          {...(ast.props as object)}
          width={previewW}
          height={previewH}
        >
          {ast.children as React.ReactNode}
        </Svg>
      ) : (
        <SvgXml xml={svg} width={previewW} height={previewH} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderRadius: 20,
    overflow: 'hidden',
    alignSelf: 'center',
  },
});
