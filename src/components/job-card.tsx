import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ServiceIcon } from '@/components/service-icon';
import { Card } from '@/components/ui/card';
import { OfferStatusPill, Pill, RequestStatusPill } from '@/components/ui/status-pill';
import { AppText } from '@/components/ui/text';
import { serviceLabel } from '@/constants/services';
import { Spacing } from '@/constants/theme';
import { formatPrice, formatRelative } from '@/lib/format';
import { formatDistance } from '@/lib/geo';
import type { JobPreview } from '@/lib/types';

export function JobCard({ job }: { job: JobPreview }) {
  const router = useRouter();
  const label = serviceLabel(job.category, job.subtype);
  const facts = [
    job.distanceKm !== null ? `a ${formatDistance(job.distanceKm)}` : null,
    formatRelative(job.createdAt),
    job.status === 'open' ? `${job.offersCount} ${job.offersCount === 1 ? 'oferta' : 'ofertas'}` : null,
  ].filter(Boolean);

  return (
    <Card
      accent={job.status === 'open' && !job.myOffer}
      onPress={() => router.push(`/job/${job.id}`)}
      accessibilityLabel={`${label}. ${job.description}`}>
      <View style={styles.row}>
        <ServiceIcon category={job.category} subtype={job.subtype} size={40} />
        <View style={styles.flex}>
          <AppText variant="heading">{label}</AppText>
          <AppText variant="caption">{facts.join(', ')}</AppText>
        </View>
      </View>
      <AppText numberOfLines={2}>{job.description}</AppText>
      <View style={styles.meta}>
        {job.assignedToMe ? (
          <RequestStatusPill status={job.status} />
        ) : job.myOffer ? (
          <>
            <OfferStatusPill status={job.myOffer.status} />
            <AppText variant="label">Tu oferta: {formatPrice(job.myOffer.price)}</AppText>
          </>
        ) : (
          <Pill label="Nuevo" tone="live" />
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' },
});
