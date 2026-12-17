import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  Pressable,
  StyleSheet,
  ScrollView,
  Image,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useColors } from '@/hooks/useColors';
import { MFButton } from '@/components/mf';
import { PRESET_AVATARS, PresetAvatar } from '@/constants/avatars';

interface AvatarPickerModalProps {
  visible: boolean;
  selectedAvatarId: string | null;
  onSelectAvatar: (avatarId: string) => void;
  onClose: () => void;
}

export function AvatarPickerModal({
  visible,
  selectedAvatarId,
  onSelectAvatar,
  onClose,
}: AvatarPickerModalProps) {
  const colors = useColors();
  const [tempSelectedId, setTempSelectedId] = useState<string | null>(selectedAvatarId);

  useEffect(() => {
    setTempSelectedId(selectedAvatarId);
  }, [selectedAvatarId, visible]);

  const handleSelect = async (avatar: PresetAvatar) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setTempSelectedId(avatar.id);
  };

  const handleSave = async () => {
    if (tempSelectedId) {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      onSelectAvatar(tempSelectedId);
    }
    onClose();
  };

  // Redesign: bottom sheet in the website style (outlined, theme colours,
  // turquoise selection ring). Selection and save behaviour are unchanged.
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close avatar picker" />
        <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.outline }]}>
          <View style={[styles.grabber, { backgroundColor: colors.line }]} />
          {/* Header */}
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.foreground }]} accessibilityRole="header">
                Choose avatar
              </Text>
              <Text style={[styles.subtitle, { color: colors.slate }]}>
                Pick a picture for your profile
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [styles.closeBtn, { borderColor: colors.outline, backgroundColor: pressed ? colors.cloud : colors.card }]}
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={6}
            >
              <Ionicons name="close" size={20} color={colors.foreground} />
            </Pressable>
          </View>

          {/* Grid of avatars */}
          <ScrollView
            contentContainerStyle={styles.gridContainer}
            showsVerticalScrollIndicator={false}
            accessibilityRole="radiogroup"
          >
            {PRESET_AVATARS.map((avatar) => {
              const isSelected = tempSelectedId === avatar.id;
              return (
                <Pressable
                  key={avatar.id}
                  style={({ pressed }) => [
                    styles.avatarWrapper,
                    { opacity: pressed ? 0.8 : 1 },
                  ]}
                  onPress={() => handleSelect(avatar)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected, checked: isSelected }}
                  accessibilityLabel={avatar.name}
                >
                  <View
                    style={[
                      styles.avatarBorder,
                      {
                        borderColor: isSelected ? colors.outline : colors.line,
                        borderWidth: isSelected ? 3 : 2,
                        backgroundColor: isSelected ? colors.turquoise : colors.cloud,
                      },
                    ]}
                  >
                    <Image source={avatar.source} style={styles.avatarImage} />
                    {isSelected && (
                      <View style={[styles.checkmarkBadge, { backgroundColor: colors.navy, borderColor: colors.card }]}>
                        <Ionicons name="checkmark" size={13} color="#FFFFFF" />
                      </View>
                    )}
                  </View>
                  <Text
                    style={[
                      styles.avatarName,
                      { color: isSelected ? colors.foreground : colors.slate, fontFamily: isSelected ? 'Inter_600SemiBold' : 'Inter_500Medium' },
                    ]}
                    numberOfLines={1}
                  >
                    {avatar.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Footer Action */}
          <View style={[styles.footer, { borderTopColor: colors.line }]}>
            <MFButton title="Use this avatar" variant="primary" fullWidth onPress={handleSave} disabled={!tempSelectedId} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.55)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 2,
    borderBottomWidth: 0,
    maxHeight: '80%',
    paddingBottom: Platform.OS === 'ios' ? 34 : 20,
  },
  grabber: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, marginTop: 10 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
  },
  title: {
    fontSize: 20,
    fontFamily: 'Fredoka_700Bold',
  },
  subtitle: {
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    marginTop: 2,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: 16,
    gap: 16,
    justifyContent: 'space-around',
  },
  avatarWrapper: {
    alignItems: 'center',
    width: 76,
  },
  avatarBorder: {
    width: 72,
    height: 72,
    borderRadius: 36,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: 62,
    height: 62,
    borderRadius: 31,
  },
  checkmarkBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  avatarName: {
    marginTop: 6,
    textAlign: 'center',
    fontSize: 12,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 14,
    borderTopWidth: 1.5,
  },
});