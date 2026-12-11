import { useEffect, useState } from 'react';
import { Star, GitFork, CircleDot, Clock, Scale, Archive } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { fetchRepoStats } from '../../utils/releaseNotes';
import { createRequestScope } from '../../utils/requestScope';
import { formatLocal } from '../../utils/syncTime';

export default function RepoStats({ repoUrl }) {
  const { t, i18n } = useTranslation();
  const [stats, setStats] = useState(null);

  useEffect(() => {
    const scope = createRequestScope();
    fetchRepoStats(repoUrl, { signal: scope.signal })
      .then(result => { if (!scope.aborted) setStats(result); })
      .catch(() => {}); // Offline or rate limited: the view simply has no stats.
    return () => scope.abort();
  }, [repoUrl]);

  if (!stats) return null;
  const item = (Icon, text, title) => (
    <span className="inline-flex items-center gap-1.5 shrink-0" title={title}>
      <Icon className="w-4 h-4 text-zinc-500 shrink-0" />
      <span>{text}</span>
    </span>
  );
  const pushed = stats.pushedAt ? new Date(stats.pushedAt) : null;
  return (
    <div className="flex flex-wrap items-center gap-y-2 gap-x-4 text-xs sm:text-sm text-zinc-400">
      {item(Star, stats.stars.toLocaleString(i18n.resolvedLanguage), t('payload_detail.stars', 'Stars'))}
      {item(GitFork, stats.forks.toLocaleString(i18n.resolvedLanguage), t('payload_detail.forks', 'Forks'))}
      {item(CircleDot, stats.issues.toLocaleString(i18n.resolvedLanguage), t('payload_detail.open_issues', 'Open issues'))}
      {pushed && !isNaN(pushed) && item(Clock,
        t('payload_detail.last_commit', 'Last commit {{date}}', { date: formatLocal(pushed.getTime(), i18n.resolvedLanguage, { year: 'numeric', month: '2-digit', day: '2-digit' }) }))}
      {stats.license && item(Scale, stats.license, t('payload_detail.license', 'License'))}
      {stats.archived && item(Archive, t('payload_detail.archived', 'Archived'))}
    </div>
  );
}
