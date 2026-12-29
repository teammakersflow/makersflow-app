import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { MFButton } from '@/components/mf';
import { useColors } from '@/hooks/useColors';

interface OfflineScreenProps {
  onRetry: () => void;
  isChecking?: boolean;
}

/** Full screen shown at start-up when there is no internet. Redesign: website style. */
export function OfflineScreen({ onRetry, isChecking = false }: OfflineScreenProps) {
  const c = useColors();

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <View style={[styles.iconWrapper, { backgroundColor: c.ice, borderColor: c.outline }]}>
        <Feather name="wifi-off" size={40} color={c.iceInk} />
      </View>
      <Text style={[styles.title, { color: c.foreground }]} accessibilityRole="header">
        You're offline
      </Text>
      <Text style={[styles.subtitle, { color: c.slate }]}>
        MakersFlow needs the internet to load your courses and kits. Check your Wi-Fi or mobile
        data, then try again.
      </Text>
      <MFButton title="Try again" onPress={onRetry} loading={isChecking} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  iconWrapper: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  title: {
    fontSize: 26,
    lineHeight: 32,
    fontFamily: 'Fredoka_700Bold',
    marginBottom: 10,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
    fontFamily: 'Inter_400Regular',
    marginBottom: 28,
    maxWidth: 320,
  },
});