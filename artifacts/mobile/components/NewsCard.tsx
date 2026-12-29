import { router } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { NewsItem } from "@/data/mockData";
import { useColors } from "@/hooks/useColors";
import { getOptimizedImageUrl } from "@/lib/thumbnailUtils";
import { Chip } from "@/components/mf";

interface NewsCardProps {
  item: NewsItem;
  featured?: boolean;
}

// Redesign: website card style (outlined, offset-free), category chip,
// theme colours. Opening an article is unchanged.
export const NewsCard = React.memo(function NewsCard({ item, featured = false }: NewsCardProps) {
  const colors = useColors();

  const imageSource = typeof item.thumbnail === "string" ? { uri: item.thumbnail } : item.thumbnail;
  const open = () => router.push({ pathname: "/news/[id]", params: { id: item.id } });
  const a11y = `${item.title}. ${item.category}. ${item.date}, ${item.readTime}`;

  if (featured) {
    return (
      <Pressable
        style={({ pressed }) => [
          styles.featuredCard,
          { borderColor: colors.outline, backgroundColor: colors.navy, opacity: pressed ? 0.92 : 1 },
        ]}
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={a11y}
      >
        <Image source={imageSource} style={styles.featuredImage} contentFit="cover" />
        <View style={styles.featuredOverlay}>
          <View style={[styles.categoryPill, { backgroundColor: colors.turquoise }]}>
            <Text style={[styles.categoryPillText, { color: colors.navy }]}>{item.category}</Text>
          </View>
          <Text style={styles.featuredTitle} numberOfLines={2}>
            {item.title}
          </Text>
          <View style={styles.metaRow}>
            <Text style={styles.featuredMeta}>
              {item.author} · {item.date}
            </Text>
            <View style={styles.timeRow}>
              <Ionicons name="time-outline" size={12} color="rgba(255,255,255,0.9)" style={{ marginRight: 3 }} />
              <Text style={styles.featuredMeta}>{item.readTime}</Text>
            </View>
          </View>
        </View>
      </Pressable>
    );
  }

  return (
    <Pressable
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: pressed ? colors.cloud : colors.card, borderColor: colors.outline },
      ]}
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={a11y}
    >
      <View style={[styles.thumbWrap, { backgroundColor: colors.cloud, borderBottomColor: colors.outline }]}>
        <Image
          source={getOptimizedImageUrl(imageSource, { width: 500, height: 300 })}
          cachePolicy="memory-disk"
          contentFit="cover"
          transition={200}
          style={styles.thumbnail}
        />
      </View>
      <View style={styles.content}>
        <Chip label={item.category} tint="mint" style={{ alignSelf: "flex-start" }} />
        <Text style={[styles.title, { color: colors.foreground }]} numberOfLines={2}>
          {item.title}
        </Text>
        {!!item.summary && (
          <Text style={[styles.summary, { color: colors.bodySlate }]} numberOfLines={2}>
            {item.summary}
          </Text>
        )}
        <View style={styles.metaRow}>
          <Text style={[styles.meta, { color: colors.slate }]} numberOfLines={1}>
            {item.author} · {item.date}
          </Text>
          <View style={styles.timeRow}>
            <Ionicons name="time-outline" size={12} color={colors.slate} style={{ marginRight: 3 }} />
            <Text style={[styles.meta, { color: colors.slate }]}>{item.readTime}</Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    borderWidth: 2,
    overflow: "hidden",
    marginBottom: 16,
  },
  thumbWrap: {
    borderBottomWidth: 2,
  },
  thumbnail: {
    width: "100%",
    height: 160,
  },
  content: {
    padding: 16,
    gap: 8,
  },
  title: {
    fontSize: 17,
    lineHeight: 22,
    fontFamily: "Fredoka_600SemiBold",
    flexShrink: 1,
  },
  summary: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: "Inter_400Regular",
    flexShrink: 1,
  },
  metaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    marginTop: 2,
  },
  timeRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  meta: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    flexShrink: 1,
  },
  // Featured
  featuredCard: {
    borderRadius: 18,
    borderWidth: 2,
    overflow: "hidden",
    height: 220,
    marginBottom: 16,
  },
  featuredImage: {
    width: "100%",
    height: "100%",
    position: "absolute",
  },
  featuredOverlay: {
    flex: 1,
    padding: 16,
    justifyContent: "flex-end",
    backgroundColor: "rgba(15,23,42,0.55)",
  },
  categoryPill: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 8,
  },
  categoryPillText: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
  },
  featuredTitle: {
    fontSize: 19,
    lineHeight: 24,
    fontFamily: "Fredoka_700Bold",
    color: "#FFFFFF",
    flexShrink: 1,
  },
  featuredMeta: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    color: "rgba(255,255,255,0.9)",
    marginTop: 4,
  },
});