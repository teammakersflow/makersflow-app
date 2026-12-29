import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet, View, ViewStyle, Dimensions } from "react-native";
import { useColors } from "@/hooks/useColors";

const SCREEN_WIDTH = Dimensions.get('window').width;
const CARD_WIDTH = (SCREEN_WIDTH - 48) / 2;

interface SkeletonProps {
  width?: number | string;
  height?: number;
  borderRadius?: number;
  style?: ViewStyle;
}

/**
 * One grey block that gently pulses while content loads.
 * Redesign: uses the `cloud` colour so it follows light and dark mode.
 */
export function Skeleton({ width = "100%", height = 16, borderRadius = 8, style }: SkeletonProps) {
  const colors = useColors();
  const opacity = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 800, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.5, duration: 800, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, []);

  return (
    <Animated.View
      style={[
        { width: width as any, height, borderRadius, backgroundColor: colors.cloud, opacity },
        style,
      ]}
    />
  );
}

/** Outlined card frame, matching the sticker cards while they load (no shadow). */
function SkeletonCard({ width, style, children }: { width: number | string; style?: ViewStyle; children: React.ReactNode }) {
  const colors = useColors();
  return (
    <View
      style={[
        styles.card,
        { width: width as any, borderColor: colors.line, backgroundColor: colors.card },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function CourseCardSkeleton({ width = CARD_WIDTH, style }: { width?: number | string; style?: ViewStyle }) {
  return (
    <SkeletonCard width={width} style={style}>
      <Skeleton height={110} borderRadius={0} />
      <View style={styles.content}>
        <Skeleton width={70} height={14} />
        <Skeleton height={14} />
        <Skeleton width="70%" height={14} />
        <Skeleton width={80} height={12} />
      </View>
    </SkeletonCard>
  );
}

export function ProductCardSkeleton({ width = CARD_WIDTH, style }: { width?: number | string; style?: ViewStyle }) {
  return (
    <SkeletonCard width={width} style={style}>
      <Skeleton height={140} borderRadius={0} />
      <View style={styles.content}>
        <Skeleton width="80%" height={14} />
        <Skeleton width={60} height={12} />
      </View>
    </SkeletonCard>
  );
}

export function CertificateSkeleton() {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 12, gap: 12 }}>
      <Skeleton width={40} height={40} borderRadius={20} />
      <View style={{ flex: 1, gap: 6 }}>
        <Skeleton width="80%" height={16} />
        <Skeleton width="40%" height={12} />
      </View>
      <Skeleton width={60} height={28} borderRadius={14} />
    </View>
  );
}

export function WishlistSkeleton() {
  return (
    <View style={{ flexDirection: "row", gap: 12, paddingVertical: 4 }}>
      <ProductCardSkeleton width={140} />
      <ProductCardSkeleton width={140} />
    </View>
  );
}

export function BadgeSkeleton() {
  const colors = useColors();
  return (
    <View
      style={{
        width: "47%",
        alignItems: "center",
        backgroundColor: colors.card,
        borderRadius: 20,
        padding: 16,
        borderWidth: 2,
        borderColor: colors.line,
        gap: 8,
      }}
    >
      <Skeleton width={64} height={64} borderRadius={32} />
      <Skeleton width="70%" height={16} />
      <Skeleton width="90%" height={12} style={{ marginTop: 4 }} />
      <Skeleton width="50%" height={12} />
    </View>
  );
}

export function AchievementsSkeleton() {
  const colors = useColors();
  return (
    <View style={{ flex: 1, padding: 20, gap: 24, backgroundColor: colors.background }}>
      {/* Hero Header Stats Skeleton */}
      <Skeleton width="100%" height={140} borderRadius={20} />

      {/* Title */}
      <Skeleton width={100} height={22} style={{ marginTop: 8 }} />

      {/* Grid of Badges Skeletons */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 12 }}>
        <BadgeSkeleton />
        <BadgeSkeleton />
        <BadgeSkeleton />
        <BadgeSkeleton />
      </View>
    </View>
  );
}

export function HomeSkeleton() {
  const colors = useColors();
  return (
    <View style={{ flex: 1, padding: 20, paddingTop: 60, gap: 24, backgroundColor: colors.background }}>
      {/* Header */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ gap: 8 }}>
          <Skeleton width={120} height={14} />
          <Skeleton width={180} height={24} />
        </View>
        <Skeleton width={48} height={48} borderRadius={24} />
      </View>

      {/* Banner */}
      <Skeleton width="100%" height={120} borderRadius={20} />

      {/* Horizontal List 1 */}
      <View style={{ gap: 12 }}>
        <Skeleton width={150} height={20} />
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <CourseCardSkeleton />
          <CourseCardSkeleton />
        </View>
      </View>
    </View>
  );
}

export function ListSkeleton() {
  const colors = useColors();
  return (
    <View style={{ flex: 1, padding: 20, gap: 16, backgroundColor: colors.background }}>
      <Skeleton width="100%" height={100} borderRadius={20} />
      <Skeleton width="100%" height={100} borderRadius={20} />
      <Skeleton width="100%" height={100} borderRadius={20} />
      <Skeleton width="100%" height={100} borderRadius={20} />
    </View>
  );
}

export function DetailSkeleton() {
  const colors = useColors();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Skeleton width="100%" height={250} borderRadius={0} />
      <View style={{ padding: 20, gap: 16 }}>
        <Skeleton width="80%" height={28} />
        <Skeleton width={100} height={20} />
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
          <Skeleton width={80} height={32} borderRadius={16} />
          <Skeleton width={80} height={32} borderRadius={16} />
        </View>
        <Skeleton width="100%" height={80} borderRadius={20} style={{ marginTop: 24 }} />
        <Skeleton width="100%" height={60} borderRadius={20} />
        <Skeleton width="100%" height={60} borderRadius={20} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 2,
    overflow: "hidden",
    marginRight: 12,
    gap: 8,
  },
  content: {
    padding: 12,
    gap: 8,
  },
});