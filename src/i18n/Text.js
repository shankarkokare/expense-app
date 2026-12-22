// Drop-in Text / TextInput that show Marathi when the user picked it
import React from 'react';
import { Text as RNText, TextInput as RNTextInput } from 'react-native';
import { getLang, t } from './index';

function tr(c) {
  if (typeof c === 'string') return t(c);
  if (typeof c === 'number') return t(String(c));
  if (Array.isArray(c)) return c.map(tr);
  return c;
}
export const Text = React.forwardRef(function Text({ children, ...props }, ref) {
  return (
    <RNText ref={ref} {...props}>
      {getLang() === 'en' ? children : tr(children)}
    </RNText>
  );
});
export const TextInput = React.forwardRef(function TextInput({ placeholder, ...props }, ref) {
  return <RNTextInput ref={ref} placeholder={placeholder && getLang() !== 'en' ? t(placeholder) : placeholder} {...props} />;
});
