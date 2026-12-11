import { Type, AlignLeft, Clock, GraduationCap, FileText } from 'lucide-react';
import { formatMinutes, formatNumber } from '../../services/textStats.js';

/** Row of stat pills: characters, words, reading time, study time (+ pages). */
export default function SourceStats({ stats, pages, compact = false }) {
  if (!stats) return null;
  const items = [
    { icon: Type, label: 'characters', value: formatNumber(stats.characters) },
    { icon: AlignLeft, label: 'words', value: formatNumber(stats.words) },
    ...(pages ? [{ icon: FileText, label: pages === 1 ? 'page' : 'pages', value: pages }] : []),
    { icon: Clock, label: 'read', value: formatMinutes(stats.readingMinutes) },
    { icon: GraduationCap, label: 'study', value: `~${formatMinutes(stats.studyMinutes)}` },
  ];
  return (
    <div className={`flex flex-wrap gap-2 ${compact ? '' : 'mt-1'}`}>
      {items.map(({ icon: Icon, label, value }) => (
        <span key={label} className="pill">
          <Icon className="h-3.5 w-3.5 text-stone-400" />
          <span className="tabular-nums text-stone-800">{value}</span>
          <span className="text-stone-500">{label}</span>
        </span>
      ))}
    </div>
  );
}
