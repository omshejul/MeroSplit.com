import React, { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from 'react-native-paper';
import PrivateMediaImage from './PrivateMediaImage';
import type { MediaMetadata } from './media';
import type { Session } from './types';
import { Button, Icon, radii, useUI } from './ui';

const thumbnailSize = 72;
const mediaInset = radii.surface - radii.badge;
const openIconInset = radii.surface - radii.checkbox;

export default function AttachmentGallery({ session, items, selectedId, disabled, options, onSelect, onOpen, onAdd }: {
  session: Session; items: MediaMetadata[]; selectedId: string | null; disabled: boolean; options?: React.ReactNode;
  onSelect: (id: string) => void; onOpen: (item: MediaMetadata) => void; onAdd?: () => void;
}) {
  const { palette, ui, motion } = useUI(), { width = 390, height = 844, fontScale = 1 } = useWindowDimensions();
  const strip = useRef<React.ComponentRef<typeof ScrollView>>(null), selected = items.find(item => item.id === selectedId) ?? items[0];
  const index = selected ? items.indexOf(selected) : 0;
  const size = Math.max(120, Math.min(260, width - 64, height * 0.26 / Math.max(1, fontScale)));
  const label = selected ? `${selected.content_type === 'application/pdf' ? 'PDF' : 'Photo'} ${index + 1} of ${items.length}` : '';
  const reveal = () => strip.current?.scrollTo({ x: Math.max(0, index * 80 - 8), animated: !!motion?.enabled });
  useEffect(reveal, [selected?.id]);
  return <View style={{ gap: 12 }}>
    {selected && <>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 36 }}>
        <Text style={ui.caption}>{label}</Text>{options}
      </View>
      <Button layout="bare" accessibilityLabel={`Open ${label}`} disabled={disabled} onPress={() => onOpen(selected)}
        style={[styles.preview, { borderColor: palette.line, backgroundColor: palette.background }]}>
        <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
          <PrivateMediaImage key={selected.id} session={session} media={selected} size={size} resizeMode="contain" label={label} interactive={false} />
        </View>
        <View pointerEvents="none" accessible={false} aria-hidden style={[styles.openIcon, { backgroundColor: palette.surface }]}>
          <Icon name="external" size={18} color={palette.text} />
        </View>
      </Button>
    </>}
    <ScrollView ref={strip} horizontal onContentSizeChange={reveal} showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.strip}>
      {items.map((item, at) => {
        const title = `${item.content_type === 'application/pdf' ? 'PDF' : 'Photo'} ${at + 1} of ${items.length}`;
        return <Button
          key={item.id}
          layout="bare"
          accessibilityLabel={`Select ${title}`}
          accessibilityState={{ selected: item.id === selected?.id }}
          disabled={disabled}
          onPress={() => onSelect(item.id)}
          style={[styles.thumbnail, {
            borderColor: item.id === selected?.id ? palette.accent : 'transparent', backgroundColor: palette.soft,
          }]}>
          <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
            <PrivateMediaImage session={session} media={item} size={thumbnailSize - 2 * mediaInset} label={title} interactive={false} />
          </View>
        </Button>;
      })}
      {onAdd && <Button layout="bare" accessibilityLabel="Add attachment" disabled={disabled} onPress={onAdd}
        style={[styles.add, { borderColor: palette.outline }]}>
        <Icon name="add" size={24} color={palette.accent} /><Text style={[ui.caption, { color: palette.accent }]}>Add</Text>
      </Button>}
    </ScrollView>
    {selected && <Text style={[ui.caption, { textAlign: 'center' }]}>Tap the preview to open full size</Text>}
  </View>;
}

const styles = StyleSheet.create({
  preview: {
    width: '100%', alignItems: 'center', justifyContent: 'center',
    padding: mediaInset - 1, borderWidth: 1, borderRadius: radii.surface,
  },
  openIcon: { position: 'absolute', bottom: openIconInset, right: openIconInset, padding: 6, borderRadius: radii.checkbox },
  strip: { gap: 8, paddingVertical: 4 },
  thumbnail: {
    width: thumbnailSize, height: thumbnailSize, alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderRadius: radii.surface,
  },
  add: {
    width: thumbnailSize, minHeight: thumbnailSize, gap: 4, padding: 5, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderStyle: 'dashed', borderRadius: radii.surface,
  },
});
