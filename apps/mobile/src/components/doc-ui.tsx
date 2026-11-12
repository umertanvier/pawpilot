import {
  DOCUMENT_STATUS_LABEL,
  DOCUMENT_TYPE_LABEL,
  formatDateUS,
  type DocumentListItemDto,
  type DocumentStatus,
} from '@pawpilot/shared';
import { Image } from 'expo-image';
import { ChevronLeft, ChevronRight, FileText } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useAuthedImage } from '@/lib/pets';
import { radius, useColors } from '@/theme';
import { Text } from './ui/text';

export function StatusChip({ status }: { status: DocumentStatus }) {
  const c = useColors();
  const [bg, fg] =
    status === 'confirmed'
      ? [c.successBg, c.success]
      : status === 'review_required'
        ? [c.warningBg, c.warning]
        : status === 'failed'
          ? [c.dangerBg, c.danger]
          : status === 'queued' || status === 'processing'
            ? [c.infoBg, c.info]
            : [c.surfaceMuted, c.text];
  return (
    <View
      style={{
        backgroundColor: bg,
        borderRadius: radius.pill,
        paddingHorizontal: 10,
        paddingVertical: 4,
        alignSelf: 'flex-start',
        flexDirection: 'row',
        gap: 6,
        alignItems: 'center',
      }}
    >
      {status === 'processing' ? <ActivityIndicator size="small" color={fg} /> : null}
      <Text variant="caption" weight="semibold" style={{ color: fg }}>
        {DOCUMENT_STATUS_LABEL[status]}
      </Text>
    </View>
  );
}

export function DocRow({ doc, onPress }: { doc: DocumentListItemDto; onPress: () => void }) {
  const c = useColors();
  const thumb = useAuthedImage(doc.hasThumbnail ? `/api/v1/documents/${doc.id}/thumbnail` : null);
  const meta = [
    doc.petName,
    doc.documentType ? DOCUMENT_TYPE_LABEL[doc.documentType] : null,
    formatDateUS(doc.documentDate ?? doc.createdAt.slice(0, 10)),
  ].filter(Boolean);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${doc.title}, ${meta.join(', ')}, ${DOCUMENT_STATUS_LABEL[doc.status]}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: 12,
        alignItems: 'center',
        backgroundColor: c.surface,
        borderRadius: radius.xl,
        padding: 12,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      {thumb ? (
        <Image
          source={thumb}
          style={{
            width: 48,
            height: 64,
            borderRadius: radius.sm,
            borderWidth: 1,
            borderColor: c.border,
          }}
          contentFit="cover"
        />
      ) : (
        <View
          style={{
            width: 48,
            height: 64,
            borderRadius: radius.sm,
            backgroundColor: c.surfaceMuted,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <FileText size={22} color={c.textMuted} />
        </View>
      )}
      <View style={{ flex: 1, gap: 4 }}>
        <Text weight="bold" numberOfLines={1}>
          {doc.title}
        </Text>
        <Text variant="bodySm" tone="muted" numberOfLines={1}>
          {meta.join(' · ')}
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <StatusChip status={doc.status} />
          {doc.openDuplicates > 0 ? (
            <Text variant="caption" weight="semibold" style={{ color: c.warning }}>
              Possible duplicate
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

/** One page at a time, drawn on the server (works for PDFs and photos alike). */
export function PageViewer({
  docId,
  title,
  pageCount,
  page: controlled,
  onPageChange,
}: {
  docId: string;
  title: string;
  pageCount: number;
  page?: number;
  onPageChange?: (p: number) => void;
}) {
  const c = useColors();
  const [own, setOwn] = useState(1);
  const page = controlled ?? own;
  const set = (p: number) => {
    const n = Math.min(Math.max(1, p), pageCount);
    if (onPageChange) onPageChange(n);
    else setOwn(n);
  };
  const src = useAuthedImage(`/api/v1/documents/${docId}/pages/${page}`);
  return (
    <View style={{ gap: 8 }}>
      <View
        style={{
          backgroundColor: '#fff',
          borderRadius: radius.lg,
          borderWidth: 1,
          borderColor: c.border,
          overflow: 'hidden',
          aspectRatio: 8.5 / 11,
        }}
      >
        {src ? (
          <Image
            source={src}
            style={{ flex: 1 }}
            contentFit="contain"
            accessibilityLabel={`${title}, page ${page} of ${pageCount}`}
            transition={150}
          />
        ) : (
          <ActivityIndicator style={{ flex: 1 }} color={c.primary} />
        )}
      </View>
      <View
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous page"
          disabled={page <= 1}
          onPress={() => set(page - 1)}
          hitSlop={10}
          style={{ opacity: page <= 1 ? 0.3 : 1, padding: 8 }}
        >
          <ChevronLeft size={24} color={c.text} />
        </Pressable>
        <Text variant="bodySm">
          Page {page} of {pageCount}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next page"
          disabled={page >= pageCount}
          onPress={() => set(page + 1)}
          hitSlop={10}
          style={{ opacity: page >= pageCount ? 0.3 : 1, padding: 8 }}
        >
          <ChevronRight size={24} color={c.text} />
        </Pressable>
      </View>
    </View>
  );
}
