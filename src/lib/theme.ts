/**
 * Per-role theming. Owners and crew get distinct palettes so the two sides of
 * the marketplace feel like different apps, beyond just the role flag.
 *
 *  - OWNER / AGENCY  → navy + gold (premium "charter command" feel)
 *  - CREW / default  → teal (fresh, the app's original look)
 *
 * NativeWind purges dynamic class names, so themed colors are applied via inline
 * `style` props using the hex values below — never interpolated into className.
 */
import { useAuth } from './auth';

export type RoleTheme = {
  key: 'owner' | 'crew';
  /** Active states: nav selection, tab underline, links, selected chips. */
  accent: string;
  /** Soft tint of the accent for selected backgrounds. */
  accentSoft: string;
  /** Primary button background. */
  primary: string;
  /** Text/!icon on top of `primary`. */
  onPrimary: string;
  /** Page header title color. */
  headerTitle: string;
  /** Inactive bottom-nav item color. */
  navInactive: string;
};

export const ownerTheme: RoleTheme = {
  key: 'owner',
  accent: '#C5A059', // gold
  accentSoft: '#F3E9CF',
  primary: '#122B49', // navy-700
  onPrimary: '#FFFFFF',
  headerTitle: '#0A1A2F', // navy
  navInactive: '#6B7C8C',
};

export const crewTheme: RoleTheme = {
  key: 'crew',
  accent: '#0F766E', // teal
  accentSoft: '#D6EAE7',
  primary: '#0F766E',
  onPrimary: '#FFFFFF',
  headerTitle: '#162B3A',
  navInactive: '#334B5C',
};

export function themeForRole(role: string | null | undefined): RoleTheme {
  return role === 'OWNER' || role === 'AGENCY' ? ownerTheme : crewTheme;
}

/** Resolve the active theme from the signed-in user's role. */
export function useRoleTheme(): RoleTheme {
  const { role } = useAuth();
  return themeForRole(role);
}
