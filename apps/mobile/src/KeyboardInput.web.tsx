import { TextInput } from 'react-native';

export default TextInput;
export const hasFocusedInput = () => !!TextInput.State.currentlyFocusedField();
