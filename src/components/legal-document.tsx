import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/friendly';
import {
  LEGAL_OPERATOR,
  LEGAL_REGISTRATION,
  LEGAL_REVIEWED,
  LEGAL_TAX_ID,
  LEGAL_UPDATED,
  SUPPORT_EMAIL,
} from '@/lib/constants';

type LegalSection = { id: string; title: string; body?: string[]; list?: string[]; after?: string };
type LegalDoc = { intro: string; sections: LegalSection[] };

const Paragraph = ({ children }: { children: string }) => (
  <Text className="mb-3 text-base leading-relaxed text-[#3F4F5B]">{children}</Text>
);

/**
 * Privacy Policy / Terms page. The text lives in the locale files
 * (`legal.privacyDoc`, `legal.termsDoc`) so all four languages stay in step.
 */
export function LegalDocument({ doc }: { doc: 'privacy' | 'terms' }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const content = t(`legal.${doc}Doc`, {
    returnObjects: true,
    operator: LEGAL_OPERATOR || t('legal.operatorPending'),
    email: SUPPORT_EMAIL,
  }) as unknown as LegalDoc;
  const date = new Date(`${LEGAL_UPDATED}T12:00:00Z`).toLocaleDateString(i18n.language, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <View className="flex-1 bg-[#F7F4ED]">
      <BackHeader
        // Opened from a direct link (e.g. the Play Store listing) there is nothing to go back to.
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        title={t(`legal.${doc}Title`)}
      />
      <ScrollView
        // Lets keyboard users focus the page and scroll it with the arrow keys.
        focusable
        accessibilityLabel={t(`legal.${doc}Title`)}
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40, width: '100%', maxWidth: 720, alignSelf: 'center' }}>
        <Text className="mb-4 text-sm text-[#5C6E7A]">{t('legal.updated', { date })}</Text>
        {LEGAL_REVIEWED ? null : (
          <View testID="legal-draft" className="mb-5 rounded-2xl border border-[#E3C98A] bg-[#FBF3DF] px-4 py-3">
            <Text className="text-sm text-[#6B4E12]">{t('legal.draftNotice')}</Text>
          </View>
        )}
        <Paragraph>{content.intro}</Paragraph>
        {content.sections.map((s) => (
          <View key={s.id} testID={`legal-${s.id}`}>
            <Text accessibilityRole="header" aria-level={2} className="mb-2 mt-5 text-xl font-semibold text-[#162B3A]">
              {s.title}
            </Text>
            {s.body?.map((p) => <Paragraph key={p}>{p}</Paragraph>)}
            {s.list?.map((item) => (
              <View key={item} className="mb-2 flex-row">
                <Text className="w-5 text-base leading-relaxed text-[#3F4F5B]">•</Text>
                <Text className="flex-1 text-base leading-relaxed text-[#3F4F5B]">{item}</Text>
              </View>
            ))}
            {s.after ? (
              <View className="mt-1">
                <Paragraph>{s.after}</Paragraph>
              </View>
            ) : null}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

/** Legal Notice: who runs Yachtly. Empty details show as "to be added". */
export function LegalNotice() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const rows: [string, string][] = [
    [t('legal.noticeOperator'), LEGAL_OPERATOR],
    [t('legal.noticeRegistration'), LEGAL_REGISTRATION],
    [t('legal.noticeTaxId'), LEGAL_TAX_ID],
    [t('legal.noticeEmail'), SUPPORT_EMAIL],
  ];

  return (
    <View className="flex-1 bg-[#F7F4ED]">
      <BackHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        title={t('legal.noticeTitle')}
      />
      <ScrollView
        focusable
        accessibilityLabel={t('legal.noticeTitle')}
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40, width: '100%', maxWidth: 720, alignSelf: 'center' }}>
        <Paragraph>{t('legal.noticeIntro')}</Paragraph>
        {rows.map(([label, value]) => (
          <View key={label} className="mb-4">
            <Text className="mb-1 text-sm uppercase text-[#5C6E7A]">{label}</Text>
            <Text testID={value ? undefined : 'legal-notice-missing'} className="text-base text-[#162B3A]">
              {value || t('legal.noticeMissing')}
            </Text>
          </View>
        ))}
        <Paragraph>{t('legal.noticeService')}</Paragraph>
        <Paragraph>{t('legal.noticeDisputes', { email: SUPPORT_EMAIL })}</Paragraph>
      </ScrollView>
    </View>
  );
}
