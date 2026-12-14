import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { LEGAL_OPERATOR, LEGAL_REVIEWED } from '../src/lib/constants.ts';

type Section = { id: string; title: string; body?: string[]; list?: string[]; after?: string };
type Doc = { intro: string; sections: Section[] };

const LOCALES = ['en', 'es', 'fr', 'it'] as const;
const load = (l: string) =>
  JSON.parse(readFileSync(new URL(`../src/i18n/locales/${l}.json`, import.meta.url), 'utf8')).legal as {
    privacyDoc: Doc;
    termsDoc: Doc;
    draftNotice: string;
    updated: string;
  };
const shape = (d: Doc) =>
  d.sections.map((s) => [s.id, s.body?.length ?? 0, s.list?.length ?? 0, !!s.after] as const);
const vars = (d: unknown) => (JSON.stringify(d).match(/\{\{\w+\}\}/g) ?? []).sort();

test('legal: every language has the same sections, points and contact details', () => {
  const en = load('en');
  for (const l of LOCALES) {
    const x = load(l);
    for (const doc of ['privacyDoc', 'termsDoc'] as const) {
      assert.deepEqual(shape(x[doc]), shape(en[doc]), `${l} ${doc}`);
      assert.deepEqual(vars(x[doc]), vars(en[doc]), `${l} ${doc} variables`);
      for (const s of x[doc].sections) {
        const texts = [s.title, ...(s.body ?? []), ...(s.list ?? []), s.after ?? 'x'];
        assert.ok(texts.every((v) => v.trim().length > 0), `${l} ${doc} ${s.id}`);
      }
    }
    assert.ok(x.draftNotice && x.updated.includes('{{date}}'), l);
  }
});

test('legal: the privacy policy covers what the app stores, and the terms say it is not an agency', () => {
  const { privacyDoc, termsDoc } = load('en');
  const privacy = JSON.stringify(privacyDoc);
  for (const topic of ['CV', 'ID document', 'Location', 'ENG1', 'messages', 'Supabase', 'Vercel', 'Resend', 'Expo', 'OpenFreeMap']) {
    assert.ok(privacy.includes(topic), topic);
  }
  assert.match(JSON.stringify(termsDoc), /not a recruitment or placement agency/);
  assert.match(JSON.stringify(termsDoc), /Crew never pay Yachtly/);
});

test('legal: the draft notice can only be removed once the legal operator is named', () => {
  assert.ok(!LEGAL_REVIEWED || LEGAL_OPERATOR.trim().length > 0);
});
