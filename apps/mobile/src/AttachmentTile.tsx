import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Text } from 'react-native-paper';
import { Button, Icon, useUI } from './ui';

export default function AttachmentTile({ thumbnail, count = 0, warning = false, loading = false, canAdd = false, compact = false, label, disabled, onPress, triggerRef }: {
  thumbnail?: React.ReactNode; count?: number; warning?: boolean; loading?: boolean; canAdd?: boolean; compact?: boolean;
  label: string; disabled: boolean; onPress: () => void; triggerRef?: React.Ref<React.ComponentRef<typeof View>>;
}) {
  const { palette } = useUI();
  const size = compact ? 44 : 80;
  return <View style={{ width: size, height: size, flexShrink: 0 }}>
    <Button kind="plain" ref={triggerRef} accessibilityLabel={label} accessibilityState={{ busy: loading }} disabled={disabled} onPress={onPress}
      style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, compact
        ? { borderRadius: size / 2, backgroundColor: palette.soft }
        : { borderRadius: 8, borderWidth: 1, borderColor: palette.outline, overflow: 'hidden' }]}>
      <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        {loading ? <ActivityIndicator color={palette.accent} /> : thumbnail ?? <Icon name="attachment" size={compact ? 22 : 28} />}
      </View>
      {!thumbnail && !loading && !(compact && warning) && canAdd && <View pointerEvents="none" accessible={false} aria-hidden
        style={[{ position: 'absolute', top: 9, right: 9, width: 18, height: 18, borderRadius: 9, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center' },
          compact && { top: 0, right: 0, width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: palette.soft }]}>
        <Icon name="add" size={compact ? 10 : 12} color={palette.background} />
      </View>}
    </Button>
    {!loading && (warning || count > 0) && <View pointerEvents="none" accessible={false} aria-hidden style={{ position: 'absolute', top: -5, right: -5, minWidth: 22, height: 22, paddingHorizontal: 4, borderRadius: 11, borderWidth: 2, borderColor: palette.background, backgroundColor: warning ? palette.warning : palette.text, alignItems: 'center', justifyContent: 'center' }}><Text maxFontSizeMultiplier={1.2} style={{ fontSize: 12, lineHeight: 16, fontWeight: '600', color: palette.background }}>{warning ? '!' : count}</Text></View>}
  </View>;
}
