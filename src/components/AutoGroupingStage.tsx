import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Copy,
  Download,
  Edit3,
  LayoutGrid,
  Minus,
  Plus,
  Printer,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  GroupColorKey,
  RemainderStrategy,
  SoundProfile,
  Student,
  StudentGroup,
} from '../types';
import { downloadGroupsCsv } from '../utils/csvParser';
import { soundEngine } from '../utils/soundEngine';

interface AutoGroupingStageProps {
  students: Student[];
  soundProfile: SoundProfile;
  groups: StudentGroup[];
  onChangeGroups: (groups: StudentGroup[]) => void;
  onLoadSample: () => void;
}

const GROUP_COLOR_PALETTE: Record<
  GroupColorKey,
  {
    headerBg: string;
    headerBorder: string;
    badgeBg: string;
    badgeText: string;
    barBg: string;
    nodeHover: string;
  }
> = {
  sky: {
    headerBg: 'bg-sky-50/80',
    headerBorder: 'border-sky-100',
    badgeBg: 'bg-sky-600',
    badgeText: 'text-white',
    barBg: 'bg-sky-500',
    nodeHover: 'hover:border-sky-300 hover:bg-sky-50/40',
  },
  emerald: {
    headerBg: 'bg-emerald-50/80',
    headerBorder: 'border-emerald-100',
    badgeBg: 'bg-emerald-600',
    badgeText: 'text-white',
    barBg: 'bg-emerald-500',
    nodeHover: 'hover:border-emerald-300 hover:bg-emerald-50/40',
  },
  amber: {
    headerBg: 'bg-amber-50/80',
    headerBorder: 'border-amber-100',
    badgeBg: 'bg-amber-600',
    badgeText: 'text-white',
    barBg: 'bg-amber-500',
    nodeHover: 'hover:border-amber-300 hover:bg-amber-50/40',
  },
  rose: {
    headerBg: 'bg-rose-50/80',
    headerBorder: 'border-rose-100',
    badgeBg: 'bg-rose-600',
    badgeText: 'text-white',
    barBg: 'bg-rose-500',
    nodeHover: 'hover:border-rose-300 hover:bg-rose-50/40',
  },
  indigo: {
    headerBg: 'bg-indigo-50/80',
    headerBorder: 'border-indigo-100',
    badgeBg: 'bg-indigo-600',
    badgeText: 'text-white',
    barBg: 'bg-indigo-500',
    nodeHover: 'hover:border-indigo-300 hover:bg-indigo-50/40',
  },
  teal: {
    headerBg: 'bg-teal-50/80',
    headerBorder: 'border-teal-100',
    badgeBg: 'bg-teal-600',
    badgeText: 'text-white',
    barBg: 'bg-teal-500',
    nodeHover: 'hover:border-teal-300 hover:bg-teal-50/40',
  },
  orange: {
    headerBg: 'bg-orange-50/80',
    headerBorder: 'border-orange-100',
    badgeBg: 'bg-orange-600',
    badgeText: 'text-white',
    barBg: 'bg-orange-500',
    nodeHover: 'hover:border-orange-300 hover:bg-orange-50/40',
  },
  cyan: {
    headerBg: 'bg-cyan-50/80',
    headerBorder: 'border-cyan-100',
    badgeBg: 'bg-cyan-600',
    badgeText: 'text-white',
    barBg: 'bg-cyan-500',
    nodeHover: 'hover:border-cyan-300 hover:bg-cyan-50/40',
  },
};

const COLOR_KEYS: GroupColorKey[] = [
  'sky',
  'emerald',
  'amber',
  'rose',
  'indigo',
  'teal',
  'orange',
  'cyan',
];

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function calculateGroupSizes(
  total: number,
  targetSize: number,
  strategy: RemainderStrategy
): number[] {
  if (total <= 0) return [];
  const safeSize = Math.max(1, Math.min(targetSize, total));
  const fullGroups = Math.floor(total / safeSize);
  const remainder = total % safeSize;

  if (remainder === 0) {
    return Array.from({ length: fullGroups }, () => safeSize);
  }

  if (strategy === 'last-smaller') {
    const sizes = Array.from({ length: fullGroups }, () => safeSize);
    sizes.push(remainder);
    return sizes;
  }

  // Distribute evenly across groups: keep group count close to ceil(total / safeSize)
  const groupCount = Math.max(1, Math.round(total / safeSize));
  const base = Math.floor(total / groupCount);
  const extra = total % groupCount;
  return Array.from({ length: groupCount }, (_, i) => (i < extra ? base + 1 : base));
}

export const AutoGroupingStage: React.FC<AutoGroupingStageProps> = ({
  students,
  soundProfile,
  groups,
  onChangeGroups,
  onLoadSample,
}) => {
  const [groupSize, setGroupSize] = useState<number>(4);
  const [remainderStrategy, setRemainderStrategy] =
    useState<RemainderStrategy>('last-smaller');
  const [generationTick, setGenerationTick] = useState(0);
  const [copied, setCopied] = useState(false);

  // Interactive swap & rename states
  const [swapSource, setSwapSource] = useState<{
    groupId: string;
    studentId: string;
    studentName: string;
  } | null>(null);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [draggedStudent, setDraggedStudent] = useState<{
    groupId: string;
    studentId: string;
  } | null>(null);

  const clampedGroupSize = Math.max(2, Math.min(groupSize, Math.max(2, students.length)));

  const plannedSizes = useMemo(
    () => calculateGroupSizes(students.length, clampedGroupSize, remainderStrategy),
    [students.length, clampedGroupSize, remainderStrategy]
  );

  const planSummaryText = useMemo(() => {
    if (students.length === 0) return '請先匯入學生名單';
    const countsMap = new Map<number, number>();
    plannedSizes.forEach((sz) => {
      countsMap.set(sz, (countsMap.get(sz) ?? 0) + 1);
    });
    const parts = Array.from(countsMap.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([size, count]) => `${count} 組 ${size} 人`);
    return `共 ${students.length} 人 → 預計分為 ${plannedSizes.length} 組（${parts.join('、')}）`;
  }, [students.length, plannedSizes]);

  const handleGenerateGroups = () => {
    if (students.length === 0) return;
    soundEngine.unlock();
    soundEngine.playGroupDeal(soundProfile);

    const shuffled = shuffleArray(students);
    const sizes = calculateGroupSizes(
      shuffled.length,
      clampedGroupSize,
      remainderStrategy
    );

    const nextGroups: StudentGroup[] = [];
    let cursor = 0;
    sizes.forEach((size, idx) => {
      const members = shuffled.slice(cursor, cursor + size);
      cursor += size;
      nextGroups.push({
        id: `group-${Date.now()}-${idx + 1}`,
        index: idx + 1,
        title: `第 ${idx + 1} 組`,
        colorKey: COLOR_KEYS[idx % COLOR_KEYS.length],
        members,
      });
    });

    setSwapSource(null);
    setEditingGroupId(null);
    setGenerationTick((t) => t + 1);
    onChangeGroups(nextGroups);
  };

  const swapStudentsBetweenGroups = (
    sourceGroupId: string,
    sourceStudentId: string,
    targetGroupId: string,
    targetStudentId: string
  ) => {
    if (sourceStudentId === targetStudentId) return;

    let sourceStudent: Student | undefined;
    let targetStudent: Student | undefined;

    for (const g of groups) {
      if (g.id === sourceGroupId) {
        sourceStudent = g.members.find((m) => m.id === sourceStudentId);
      }
      if (g.id === targetGroupId) {
        targetStudent = g.members.find((m) => m.id === targetStudentId);
      }
    }

    if (!sourceStudent || !targetStudent) return;

    const updated = groups.map((g) => {
      if (g.id === sourceGroupId && g.id === targetGroupId) {
        return {
          ...g,
          members: g.members.map((m) => {
            if (m.id === sourceStudentId) return targetStudent!;
            if (m.id === targetStudentId) return sourceStudent!;
            return m;
          }),
        };
      }
      if (g.id === sourceGroupId) {
        return {
          ...g,
          members: g.members.map((m) =>
            m.id === sourceStudentId ? targetStudent! : m
          ),
        };
      }
      if (g.id === targetGroupId) {
        return {
          ...g,
          members: g.members.map((m) =>
            m.id === targetStudentId ? sourceStudent! : m
          ),
        };
      }
      return g;
    });

    onChangeGroups(updated);
    soundEngine.playSwap(soundProfile);
  };

  const handleStudentClick = (groupId: string, student: Student) => {
    if (!swapSource) {
      setSwapSource({
        groupId,
        studentId: student.id,
        studentName: student.name,
      });
      return;
    }

    if (swapSource.studentId === student.id) {
      setSwapSource(null);
      return;
    }

    swapStudentsBetweenGroups(
      swapSource.groupId,
      swapSource.studentId,
      groupId,
      student.id
    );
    setSwapSource(null);
  };

  const handleDropOnGroup = (targetGroupId: string) => {
    if (!draggedStudent || draggedStudent.groupId === targetGroupId) {
      setDraggedStudent(null);
      return;
    }

    let movingStudent: Student | undefined;
    const withoutSource = groups.map((g) => {
      if (g.id === draggedStudent.groupId) {
        movingStudent = g.members.find((m) => m.id === draggedStudent.studentId);
        return {
          ...g,
          members: g.members.filter((m) => m.id !== draggedStudent.studentId),
        };
      }
      return g;
    });

    if (!movingStudent) {
      setDraggedStudent(null);
      return;
    }

    const updated = withoutSource.map((g) => {
      if (g.id === targetGroupId) {
        return {
          ...g,
          members: [...g.members, movingStudent!],
        };
      }
      return g;
    });

    onChangeGroups(updated);
    setDraggedStudent(null);
    soundEngine.playSwap(soundProfile);
  };

  const handleSaveGroupTitle = (groupId: string) => {
    const trimmed = editingTitle.trim();
    if (trimmed) {
      onChangeGroups(
        groups.map((g) => (g.id === groupId ? { ...g, title: trimmed } : g))
      );
    }
    setEditingGroupId(null);
  };

  const handleCopyText = async () => {
    if (groups.length === 0) return;
    const text = groups
      .map(
        (g) =>
          `【${g.title}】（${g.members.length}人）：` +
          g.members.map((m) => m.name).join('、')
      )
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback ignored
    }
  };

  const totalGroupedStudents = useMemo(
    () => groups.reduce((acc, g) => acc + g.members.length, 0),
    [groups]
  );

  return (
    <div className="space-y-5">
      {/* Control Strip */}
      <div className="no-print bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-5">
            {/* Group Size Stepper + Presets */}
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-medium text-slate-600 whitespace-nowrap">
                每組人數
              </span>
              <div className="inline-flex items-center border border-slate-200 rounded-lg bg-slate-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setGroupSize((s) => Math.max(2, s - 1))}
                  disabled={clampedGroupSize <= 2}
                  className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-md disabled:opacity-40 transition-colors cursor-pointer"
                  aria-label="減少每組人數"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono-tabular text-sm font-semibold text-slate-900 px-3 min-w-[3rem] text-center">
                  {clampedGroupSize} 人
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setGroupSize((s) =>
                      Math.min(Math.max(2, students.length), s + 1)
                    )
                  }
                  disabled={clampedGroupSize >= Math.max(2, students.length)}
                  className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-md disabled:opacity-40 transition-colors cursor-pointer"
                  aria-label="增加每組人數"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Quick size buttons */}
              <div className="hidden sm:inline-flex items-center gap-1">
                {[2, 3, 4, 5, 6].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={students.length > 0 && preset > students.length}
                    onClick={() => setGroupSize(preset)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors tabular-nums cursor-pointer disabled:opacity-40 ${
                      clampedGroupSize === preset
                        ? 'bg-sky-50 text-sky-700 border border-sky-200'
                        : 'text-slate-600 hover:bg-slate-100 border border-transparent'
                    }`}
                  >
                    {preset}人
                  </button>
                ))}
              </div>
            </div>

            {/* Remainder Strategy */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-600 whitespace-nowrap">
                餘數分配
              </span>
              <div className="inline-flex p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setRemainderStrategy('last-smaller')}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    remainderStrategy === 'last-smaller'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  最後一組較少
                </button>
                <button
                  type="button"
                  onClick={() => setRemainderStrategy('distribute-evenly')}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    remainderStrategy === 'distribute-evenly'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  平均分配各組
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={students.length === 0}
            onClick={handleGenerateGroups}
            className="px-5 py-2.5 bg-sky-600 hover:bg-sky-700 active:scale-[0.98] text-white text-sm font-semibold rounded-xl shadow-xs transition-all disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Shuffle className="w-4 h-4" />
            <span>{groups.length > 0 ? '重新洗牌分組' : '開始自動分組'}</span>
          </button>
        </div>

        {/* Live Group Breakdown Preview */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
          <span>{planSummaryText}</span>
          {groups.length > 0 && (
            <span className="text-slate-500">
              提示：點擊兩位學生可互換組別，或拖曳學生卡片至其他組別
            </span>
          )}
        </div>
      </div>

      {/* Swap Banner when 1 student is selected */}
      {swapSource && (
        <div className="no-print px-4 py-2.5 bg-sky-50 border border-sky-200 rounded-xl flex items-center justify-between gap-3 text-sm text-sky-900">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4 text-sky-600 shrink-0" />
            <span>
              已選取 <strong className="font-semibold">{swapSource.studentName}</strong>，請點擊另一位學生進行座位互換
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSwapSource(null)}
            className="text-xs font-medium text-sky-700 hover:underline whitespace-nowrap cursor-pointer"
          >
            取消選取
          </button>
        </div>
      )}

      {/* Visualized Group Board */}
      {groups.length === 0 ? (
        <section className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-3">
            <LayoutGrid className="w-6 h-6 text-slate-500" />
          </div>
          <h3 className="text-lg font-semibold text-slate-900">準備進行視覺化分組</h3>
          <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
            設定上方「每組人數」與「餘數分配」方式後，點擊「開始自動分組」，系統將隨機打散名單並以座位分組圖板呈現結果。
          </p>
          {students.length > 0 ? (
            <button
              type="button"
              onClick={handleGenerateGroups}
              className="mt-5 px-6 py-2.5 bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 cursor-pointer"
            >
              <Shuffle className="w-4 h-4" />
              <span>立即產生 {plannedSizes.length} 組分組結果</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onLoadSample}
              className="mt-5 px-6 py-2.5 bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>載入模擬名單（24人）</span>
            </button>
          )}
        </section>
      ) : (
        <div className="space-y-5">
          {/* Proportional Visual Distribution Bar & Export Actions */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm">
                <h3 className="font-semibold text-slate-900">分組人數分布視覺圖</h3>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="text-slate-500 tabular-nums">
                  {groups.length} 組 · 共 {totalGroupedStudents} 位學生
                </span>
              </div>

              <div className="no-print flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyText}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span className="text-emerald-700">已複製文字</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>複製分組文字</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => downloadGroupsCsv(groups)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>下載 CSV 檔案</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>列印</span>
                </button>
              </div>
            </div>

            {/* Proportional Bar Visualization */}
            <div className="space-y-2">
              <div className="flex h-3.5 w-full rounded-full overflow-hidden bg-slate-100 gap-0.5">
                {groups.map((group) => {
                  const palette = GROUP_COLOR_PALETTE[group.colorKey];
                  const pct =
                    totalGroupedStudents > 0
                      ? (group.members.length / totalGroupedStudents) * 100
                      : 0;
                  return (
                    <div
                      key={group.id}
                      style={{ width: `${pct}%` }}
                      className={`${palette.barBg} transition-all duration-300`}
                      title={`${group.title}：${group.members.length} 人`}
                    />
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
                {groups.map((group) => {
                  const palette = GROUP_COLOR_PALETTE[group.colorKey];
                  return (
                    <span key={group.id} className="inline-flex items-center gap-1.5">
                      <span
                        className={`w-2.5 h-2.5 rounded-xs ${palette.barBg} shrink-0`}
                      />
                      <span className="font-medium text-slate-700">{group.title}</span>
                      <span className="text-slate-400">{group.members.length}人</span>
                    </span>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Visual Group Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            <AnimatePresence mode="popLayout">
              {groups.map((group, gIdx) => {
                const palette = GROUP_COLOR_PALETTE[group.colorKey];
                const isEditing = editingGroupId === group.id;

                return (
                  <motion.div
                    key={`${group.id}-${generationTick}`}
                    layout
                    initial={{ opacity: 0, y: 12, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{
                      duration: 0.25,
                      delay: Math.min(gIdx * 0.04, 0.3),
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleDropOnGroup(group.id)}
                    className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col"
                  >
                    {/* Group Table Header */}
                    <div
                      className={`px-4 py-3 border-b ${palette.headerBg} ${palette.headerBorder} flex items-center justify-between gap-2`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-full ${palette.badgeBg} ${palette.badgeText} font-mono-tabular text-xs font-bold flex items-center justify-center shrink-0`}
                        >
                          {group.index}
                        </span>

                        {isEditing ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              handleSaveGroupTitle(group.id);
                            }}
                            className="flex items-center gap-1"
                          >
                            <input
                              type="text"
                              autoFocus
                              value={editingTitle}
                              onChange={(e) => setEditingTitle(e.target.value)}
                              onBlur={() => handleSaveGroupTitle(group.id)}
                              className="px-2 py-0.5 text-sm font-semibold bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-sky-500/30 w-32"
                            />
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingGroupId(group.id);
                              setEditingTitle(group.title);
                            }}
                            className="group/title flex items-center gap-1.5 text-sm font-semibold text-slate-900 truncate cursor-pointer text-left"
                            title="點擊自訂組別名稱"
                          >
                            <span className="truncate">{group.title}</span>
                            <Edit3 className="w-3 h-3 text-slate-400 opacity-0 group-hover/title:opacity-100 transition-opacity shrink-0 no-print" />
                          </button>
                        )}
                      </div>

                      <span className="font-mono-tabular text-xs font-medium text-slate-600 shrink-0">
                        {group.members.length} 人
                      </span>
                    </div>

                    {/* Visual Seat Nodes inside Group */}
                    <div className="p-3.5 grid grid-cols-1 gap-2 flex-1">
                      {group.members.length === 0 ? (
                        <div className="py-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                          拖曳學生至此組
                        </div>
                      ) : (
                        group.members.map((member, mIdx) => {
                          const isSwapSelected = swapSource?.studentId === member.id;
                          return (
                            <button
                              key={member.id}
                              type="button"
                              draggable
                              onDragStart={() =>
                                setDraggedStudent({
                                  groupId: group.id,
                                  studentId: member.id,
                                })
                              }
                              onDragEnd={() => setDraggedStudent(null)}
                              onClick={() => handleStudentClick(group.id, member)}
                              className={`w-full px-3 py-2.5 rounded-xl border text-left transition-all flex items-center justify-between gap-2.5 cursor-pointer ${
                                isSwapSelected
                                  ? 'border-sky-500 bg-sky-50 ring-2 ring-sky-500/20'
                                  : `border-slate-200 bg-white ${palette.nodeHover}`
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 font-semibold text-xs flex items-center justify-center shrink-0">
                                  {member.name.slice(0, 1)}
                                </span>
                                <span className="text-sm font-medium text-slate-900 truncate">
                                  {member.name}
                                </span>
                              </div>
                              <span className="font-mono-tabular text-xs text-slate-400 shrink-0">
                                {String(member.seatNumber).padStart(2, '0')}號 · #{mIdx + 1}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        </div>
      )}
    </div>
  );
};
