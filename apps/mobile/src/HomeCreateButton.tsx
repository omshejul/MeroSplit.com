import React from 'react';
import { Button } from './ui';

export default function HomeCreateButton({ direct, disabled, onPress, style,
}: { direct: boolean; disabled: boolean; onPress: () => void; style?: React.ComponentProps<typeof Button>['style'] }) {
  return <Button title={direct ? 'Add person' : 'New group'} icon="add" kind="tonal" disabled={disabled} style={style} onPress={onPress} />;
}
