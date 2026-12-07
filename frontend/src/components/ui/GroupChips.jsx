import React from 'react';
import { useTranslation } from 'react-i18next';
import { cn, isPS5 } from '../../utils/helpers';
import { OTHER_GROUP, groupName } from '../../utils/packages';

/** "All" plus one chip per group ({ group, count }); value '' means all. */
const GroupChips = ({ groups, value, onChange, allLabel, allCount, className }) => {
  const { t } = useTranslation();
  const chip = (key, label, count, active, other) => (
    <button
      key={key}
      type="button"
      onClick={() => onChange(key)}
      aria-pressed={active}
      className={cn(
        'px-3 py-1.5 rounded-full font-bold transition-colors border',
        isPS5 ? 'text-sm' : 'text-xs',
        active
          ? 'bg-ps-blue/20 text-ps-blue border-ps-blue/50'
          : cn('bg-white/5 border-white/10 hover:text-white hover:bg-white/10', other ? 'text-zinc-500' : 'text-zinc-300')
      )}
    >
      {label}
      <span className={cn('ml-1.5 font-semibold', active ? 'text-ps-blue/80' : 'text-zinc-500')}>{count}</span>
    </button>
  );
  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      {chip('', allLabel, allCount, value === '')}
      {groups.map(({ group, count }) => chip(group, groupName(t, group), count, value === group, group === OTHER_GROUP))}
    </div>
  );
};

export default GroupChips;
