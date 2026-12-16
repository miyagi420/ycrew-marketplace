// Centralized so it's a one-line change before launch.
export const SUPPORT_EMAIL = 'hello@yachtly.app';

/**
 * Who legally runs Yachtly, shown in the Privacy Policy and Terms. GDPR Art. 13
 * requires the real name and address here before launch, e.g.
 * 'Example SL, Calle Example 1, 07001 Palma, Spain'. While empty, the pages say
 * that the name is still to be added.
 */
export const LEGAL_OPERATOR: string = '';
/**
 * Shown in the Legal Notice (EU e-Commerce Directive Art. 5; in Spain, LSSI
 * Art. 10). Fill in before launch, e.g. 'Registro Mercantil de Baleares,
 * tomo 1234, folio 56, hoja PM-78901' and 'ESB12345678'. Leave empty only if
 * the operator has none (e.g. a sole trader without a register entry).
 */
export const LEGAL_REGISTRATION: string = '';
export const LEGAL_TAX_ID: string = '';
/** Date of the last change to the Privacy Policy or Terms (YYYY-MM-DD). */
export const LEGAL_UPDATED = '2026-12-16';
/** Set to true only once a lawyer has approved both texts; hides the draft notice. */
export const LEGAL_REVIEWED: boolean = false;
