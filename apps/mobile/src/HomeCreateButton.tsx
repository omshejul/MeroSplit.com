import React from 'react';
import { Button } from './ui';

export default function HomeCreateButton({ direct, disabled, onPress }: { direct: boolean; disabled: boolean; onPress: () => void }) {
  return <Button title={direct ? 'Add person' : 'New group'} icon="add" kind="tonal" disabled={disabled} onPress={onPress} />;
}
