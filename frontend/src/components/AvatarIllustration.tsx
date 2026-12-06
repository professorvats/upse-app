import { Avatar } from '@avatune/react';
import theme from '@avatune/kyute-theme/react';

export default function AvatarIllustration({ seed, size }: { seed: string; size: number }) {
  return <Avatar seed={seed} size={size} theme={theme} />;
}
