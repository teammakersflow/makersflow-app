import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/lib/auth/apiClient';
import { ScreenHeader } from '@/components/ScreenHeader';
import { EmptyState } from '@/components/EmptyState';
import { LoadErrorNotice } from '@/components/LoadErrorNotice';

export default function SecurityLogScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [events, setEvents] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  // A failed load must not look like "No login events yet".
  const [loadError, setLoadError] = useState(false);

  const loadLogs = async () => {
    if (!user?.id) { setIsLoading(false); return; }

    try {
      const res = await apiRequest<any>('/users/me/security-logs', { method: 'GET' });
      const raw = res?.data !== undefined ? res.data : res;
      if (Array.isArray(raw)) {
        setEvents(raw);
      } else {
        setEvents([]);
      }
      setLoadError(false);
    } catch (err: any) {
      console.error('[LoginActivity] NestJS API error:', err);
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
  }, [user?.id]);

  const handleDeleteEvent = (eventId: string | number) => {
    Alert.alert(
      "Delete Activity Log",
      "Are you sure you want to delete this login event log?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await apiRequest(`/users/me/security-logs/${eventId}`, {
                method: 'DELETE',
              });
              setEvents((prev) => prev.filter((ev) => String(ev.id) !== String(eventId)));
            } catch (err: any) {
              console.error('[LoginActivity] Delete error:', err);
              Alert.alert("Error", err?.message || "Failed to delete login event log.");
            }
          }
        }
      ]
    );
  };

  const handleClearAll = () => {
    if (!user?.id) return;
    Alert.alert(
      "Clear All Logs",
      "Are you sure you want to clear all login activity logs?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear All",
          style: "destructive",
          onPress: async () => {
            try {
              if (events.length > 0) {
                await Promise.all(
                  events.map((ev) =>
                    apiRequest(`/users/me/security-logs/${ev.id}`, { method: 'DELETE' })
                  )
                );
              }
              setEvents([]);
            } catch (err: any) {
              console.error('[LoginActivity] Clear all error:', err);
              Alert.alert("Error", err?.message || "Failed to clear login logs.");
              // Some may have been deleted before the error: reload the real list.
              loadLogs();
            }
          }
        }
      ]
    );
  };

  const removeColor = colors.isDark ? colors.orange : colors.destructive;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title="Login Activity"
        right={
          events.length > 0 ? (
            <Pressable
              onPress={handleClearAll}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Clear all login activity"
              style={({ pressed }) => [styles.clearAllBtn, { borderColor: colors.line, backgroundColor: pressed ? colors.cloud : colors.card }]}
            >
              <Text style={{ color: removeColor, fontSize: 13, fontFamily: "Inter_600SemiBold" }}>Clear all</Text>
            </Pressable>
          ) : undefined
        }
      />

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.teal} />
          <Text style={{ marginTop: 12, fontSize: 14, color: colors.slate, fontFamily: "Inter_500Medium" }}>Loading login activity…</Text>
        </View>
      ) : events.length === 0 ? (
        loadError ? (
          <View style={{ padding: 16 }}>
            <LoadErrorNotice
              variant="card"
              message="We couldn't load your login activity. Please try again."
              onRetry={() => {
                setIsLoading(true);
                loadLogs();
              }}
            />
          </View>
        ) : (
          <EmptyState
            icon="shield-checkmark-outline"
            title="No login events yet"
            message="Sign-ins to your account will be listed here."
            style={styles.center}
          />
        )
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 32 }} showsVerticalScrollIndicator={false}>
          <Text style={[styles.hint, { color: colors.slate }]}>
            Don't recognise a sign-in? Change your password in Settings → Security.
          </Text>
          {events.map((e) => {
            const date = new Date(e.created_at).toLocaleString('en-IN', {
              day: 'numeric', month: 'short', year: 'numeric',
              hour: '2-digit', minute: '2-digit',
            });
            return (
              <View
                key={e.id}
                style={[
                  styles.card,
                  {
                    backgroundColor: e.is_flagged ? colors.peach : colors.card,
                    borderColor: e.is_flagged ? colors.outline : colors.line,
                  },
                ]}
              >
                <View style={styles.cardRow}>
                  <View style={[styles.iconBox, { backgroundColor: e.is_flagged ? colors.card : colors.sprout }]}>
                    <Ionicons
                      name={e.is_flagged ? 'alert-circle-outline' : 'checkmark-circle-outline'}
                      size={18}
                      color={e.is_flagged ? colors.peachInk : colors.sproutInk}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.deviceText, { color: colors.foreground }]}>
                      {e.device_info || 'Unknown device'}
                    </Text>
                    <Text style={[styles.dateText, { color: colors.slate }]}>{date}</Text>
                    {e.is_flagged && (
                      <View style={[styles.flagBadge, { backgroundColor: colors.card, borderColor: colors.peachInk }]}>
                        <Text style={[styles.flagText, { color: colors.peachInk }]}>Suspicious</Text>
                      </View>
                    )}
                  </View>
                  <Pressable
                    onPress={() => handleDeleteEvent(e.id)}
                    hitSlop={8}
                    style={({ pressed }) => [styles.deleteBtn, { borderColor: colors.line, backgroundColor: pressed ? colors.cloud : 'transparent' }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Delete login event from ${e.device_info || 'unknown device'}, ${date}`}
                  >
                    <Ionicons name="trash-outline" size={17} color={removeColor} />
                  </Pressable>
                </View>
              </View>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  clearAllBtn: { height: 40, paddingHorizontal: 14, borderRadius: 999, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  hint: { fontSize: 12, fontFamily: 'Inter_500Medium', marginBottom: 12, lineHeight: 17 },
  card: { borderRadius: 18, borderWidth: 2, padding: 14, marginBottom: 10 },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBox: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  deviceText: { fontSize: 15, fontFamily: 'Fredoka_600SemiBold' },
  dateText: { fontSize: 12, fontFamily: 'Inter_400Regular', marginTop: 2 },
  flagBadge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, borderWidth: 1, marginTop: 6 },
  flagText: { fontSize: 11, fontFamily: 'Inter_600SemiBold' },
  deleteBtn: { width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
