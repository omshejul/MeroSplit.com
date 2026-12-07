import React from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import ProfilePhoto from './ProfilePhoto';
import type { Session } from './types';
import { SectionHeading, useUI } from './ui';

export default function AccountHeader({
  session,
  name,
  busy,
  onBusyChange,
  onPhotoChanged,
}: {
  session: Session;
  name: string;
  busy: boolean;
  onBusyChange: (value: boolean) => void;
  onPhotoChanged?: () => void | Promise<void>;
}) {
  const { ui } = useUI();
  return (
    <View style={{ paddingVertical: 8 }}>
      <ProfilePhoto compact session={session} busy={busy} onBusyChange={onBusyChange} onChanged={onPhotoChanged}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <SectionHeading spacing="none" numberOfLines={1}>{name}</SectionHeading>
          <Text style={ui.caption} numberOfLines={1}>
            {session.email}
          </Text>
        </View>
      </ProfilePhoto>
    </View>
  );
}
