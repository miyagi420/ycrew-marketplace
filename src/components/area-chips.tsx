/**
 * Country filter for the maps: "All areas", then each country with how many
 * places are in it, most common first.
 */
import { useTranslation } from 'react-i18next';
import { ScrollView } from 'react-native';

import { Chip } from '@/components/cert-picker';
import { areaCounts } from '@/lib/areas';

export function AreaChips({
  items,
  value,
  onChange,
}: {
  items: { area?: string | null }[];
  value: string | null;
  onChange: (area: string | null) => void;
}) {
  const { t } = useTranslation();
  const areas = areaCounts(items);
  if (areas.length < 2 && !value) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      className="mb-3"
      contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
      <Chip testID="area-all" label={t('areas.all')} selected={!value} onPress={() => onChange(null)} />
      {areas.map((a) => (
        <Chip
          key={a.area}
          testID={`area-${a.area}`}
          label={`${a.area} · ${a.count}`}
          selected={value === a.area}
          onPress={() => onChange(value === a.area ? null : a.area)}
        />
      ))}
    </ScrollView>
  );
}
