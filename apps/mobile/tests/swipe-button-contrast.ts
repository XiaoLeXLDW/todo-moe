import { StyleSheet, Text } from 'react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import { expect } from 'vitest';
import { colorContrast } from '@/moe/themes';

export function expectSwipeButtonContrast(button: ReactTestInstance, iconHost: string, expectedForeground?: string) {
  const background = StyleSheet.flatten(button.props.style).backgroundColor;
  const label = StyleSheet.flatten(button.findByType(Text).props.style).color;
  const icon = button.findByType(iconHost as never).props.color;
  if (expectedForeground) {
    expect.soft(label).toBe(expectedForeground);
    expect.soft(icon).toBe(expectedForeground);
  }
  expect.soft(colorContrast(label, background)).toBeGreaterThanOrEqual(4.5);
  expect.soft(colorContrast(icon, background)).toBeGreaterThanOrEqual(4.5);
}
