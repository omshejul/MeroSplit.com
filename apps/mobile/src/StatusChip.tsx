import React from 'react';
import { Chip } from './Chip';

type Props = Pick<React.ComponentProps<typeof Chip>, 'label' | 'style' | 'tone'>;

export function StatusChip(props: Props) {
  return <Chip singleLine {...props} />;
}
