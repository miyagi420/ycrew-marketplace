import { RoleGate } from '@/components/role-gate';

// Outside the (crew) group so that all bottom tabs are sibling screens and the
// bar can swap one for another (see BottomNav).
export default function ApplicationsLayout() {
  return <RoleGate area="crew" />;
}
