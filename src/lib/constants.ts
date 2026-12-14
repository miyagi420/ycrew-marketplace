// Centralized so it's a one-line change before launch.
export const SUPPORT_EMAIL = 'hello@yachtly.app';

/**
 * Who legally runs Yachtly, shown in the Privacy Policy and Terms. GDPR Art. 13
 * requires the real name and address here before launch, e.g.
 * 'Example SL, Calle Example 1, 07001 Palma, Spain'. While empty, the pages say
 * that the name is still to be added.
 */
export const LEGAL_OPERATOR: string = '';
/** Date of the last change to the Privacy Policy or Terms (YYYY-MM-DD). */
export const LEGAL_UPDATED = '2026-12-14';
/** Set to true only once a lawyer has approved both texts; hides the draft notice. */
export const LEGAL_REVIEWED: boolean = false;
