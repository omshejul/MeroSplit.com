import React, { useRef } from 'react';
import { TextInput } from 'react-native';
import { useDialogInput } from './KeyboardDialog';

export default function KeyboardInput({ ref, autoFocus, ...props }: React.ComponentPropsWithRef<typeof TextInput>) {
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const focusOnMount = useDialogInput(input, props.editable, autoFocus);
  React.useImperativeHandle(ref, () => input.current!, []);
  return <TextInput {...props} ref={input} autoFocus={focusOnMount} />;
}
