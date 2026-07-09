import { Badge } from '@/components/ui/badge';
import { getAppEnv } from '@/lib/env';

/**
 * Shows the current deployment tier (test / staging / development) so it's
 * obvious which environment you're looking at. Renders nothing in production.
 */
export function EnvBadge() {
  const env = getAppEnv();
  if (env === 'production') return null;

  return (
    <Badge variant="outline" className="uppercase tracking-wide">
      {env}
    </Badge>
  );
}
