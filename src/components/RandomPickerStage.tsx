import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Play,
  RotateCcw,
  Shuffle,
  Sparkles,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  AnimationSpeed,
  DrawMode,
  DrawRecord,
  SoundProfile,
  Student,
} from '../types';
import { soundEngine } from '../utils/soundEngine';

interface RandomPickerStageProps {
  students: Student[];
  drawMode: DrawMode;
  onChangeDrawMode: (mode: DrawMode) => void;
  soundProfile: SoundProfile;
  onChangeSoundProfile: (profile: SoundProfile) => void;
  drawHistory: DrawRecord[];
  drawnStudentIds: Set<string>;
  onRecordDraw: (student: Student) => void;
  onUndoRecord: (recordId: string) => void;
  onResetDraws: () => void;
  onLoadSample: () => void;
}

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  vr: number;
  alpha: number;
}

export const RandomPickerStage: React.FC<RandomPickerStageProps> = ({
  students,
  drawMode,
  onChangeDrawMode,
  soundProfile,
  onChangeSoundProfile,
  drawHistory,
  drawnStudentIds,
  onRecordDraw,
  onUndoRecord,
  onResetDraws,
  onLoadSample,
}) => {
  const [speed, setSpeed] = useState<AnimationSpeed>('normal');
  const [isRolling, setIsRolling] = useState(false);
  const [highlightedStudent, setHighlightedStudent] = useState<Student | null>(null);
  const [winner, setWinner] = useState<Student | null>(null);
  const [revealKey, setRevealKey] = useState(0);

  const timeoutsRef = useRef<number[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const confettiRafRef = useRef<number | null>(null);

  const eligibleStudents = useMemo(() => {
    if (drawMode === 'allow-repeat') return students;
    return students.filter((s) => !drawnStudentIds.has(s.id));
  }, [students, drawMode, drawnStudentIds]);

  const clearScheduledRoll = useCallback(() => {
    timeoutsRef.current.forEach((id) => window.clearTimeout(id));
    timeoutsRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearScheduledRoll();
      if (confettiRafRef.current) {
        cancelAnimationFrame(confettiRafRef.current);
      }
    };
  }, [clearScheduledRoll]);

  // Clear stale winner if roster changes completely
  useEffect(() => {
    if (winner && !students.some((s) => s.id === winner.id)) {
      setWinner(null);
      setHighlightedStudent(null);
    }
  }, [students, winner]);

  const fireConfetti = useCallback(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const colors = ['#0284C7', '#059669', '#D97706', '#E11D48', '#4F46E5'];
    const particles: ConfettiParticle[] = Array.from({ length: 48 }, () => {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.4;
      const velocity = 4 + Math.random() * 6.5;
      return {
        x: rect.width / 2 + (Math.random() - 0.5) * 80,
        y: rect.height * 0.52,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity - 1.5,
        size: 5 + Math.random() * 5,
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.25,
        alpha: 1,
      };
    });

    if (confettiRafRef.current) {
      cancelAnimationFrame(confettiRafRef.current);
    }

    const animate = () => {
      ctx.clearRect(0, 0, rect.width, rect.height);
      let alive = false;

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.22; // gravity
        p.vx *= 0.985;
        p.rotation += p.vr;
        p.alpha -= 0.014;

        if (p.alpha > 0.02 && p.y < rect.height + 20) {
          alive = true;
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.alpha);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
          ctx.restore();
        }
      }

      if (alive) {
        confettiRafRef.current = requestAnimationFrame(animate);
      } else {
        ctx.clearRect(0, 0, rect.width, rect.height);
      }
    };

    confettiRafRef.current = requestAnimationFrame(animate);
  }, []);

  const handleStartDraw = useCallback(() => {
    if (isRolling || eligibleStudents.length === 0) return;

    soundEngine.unlock();
    clearScheduledRoll();

    // Pick final winner immediately with crypto-quality or Math.random uniformity
    const winnerIndex = Math.floor(Math.random() * eligibleStudents.length);
    const chosenWinner = eligibleStudents[winnerIndex];

    // If only 1 student left, reveal quickly with fanfare
    if (eligibleStudents.length === 1) {
      setIsRolling(true);
      setWinner(null);
      setHighlightedStudent(chosenWinner);
      soundEngine.playTick(soundProfile, 0.8);
      const tid = window.setTimeout(() => {
        setIsRolling(false);
        setWinner(chosenWinner);
        setRevealKey((k) => k + 1);
        onRecordDraw(chosenWinner);
        soundEngine.playCelebrate(soundProfile);
        fireConfetti();
      }, 420);
      timeoutsRef.current.push(tid);
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      setHighlightedStudent(chosenWinner);
      setWinner(chosenWinner);
      setRevealKey((k) => k + 1);
      onRecordDraw(chosenWinner);
      soundEngine.playCelebrate(soundProfile);
      return;
    }

    setIsRolling(true);
    setWinner(null);

    const totalSteps = speed === 'fast' ? 14 : 24;
    const baseDelay = speed === 'fast' ? 35 : 42;
    const maxExtraDelay = speed === 'fast' ? 170 : 280;

    // Pre-build a sequence of distinct adjacent students ending on chosenWinner
    const sequence: Student[] = [];
    let prevId = highlightedStudent?.id ?? '';
    for (let i = 0; i < totalSteps - 1; i++) {
      const pool = eligibleStudents.filter((s) => s.id !== prevId);
      const next = pool[Math.floor(Math.random() * pool.length)] || eligibleStudents[0];
      sequence.push(next);
      prevId = next.id;
    }
    sequence.push(chosenWinner);

    let elapsed = 0;
    sequence.forEach((candidate, stepIdx) => {
      const progress = stepIdx / (totalSteps - 1);
      // Quartic ease-out delay curve for suspenseful deceleration
      const stepDelay = Math.round(baseDelay + Math.pow(progress, 3) * maxExtraDelay);
      elapsed += stepDelay;

      const tid = window.setTimeout(() => {
        setHighlightedStudent(candidate);
        const isLast = stepIdx === totalSteps - 1;
        if (!isLast) {
          soundEngine.playTick(soundProfile, progress);
        } else {
          setIsRolling(false);
          setWinner(chosenWinner);
          setRevealKey((k) => k + 1);
          onRecordDraw(chosenWinner);
          soundEngine.playCelebrate(soundProfile);
          fireConfetti();
        }
      }, elapsed);

      timeoutsRef.current.push(tid);
    });
  }, [
    isRolling,
    eligibleStudents,
    clearScheduledRoll,
    soundProfile,
    speed,
    highlightedStudent,
    onRecordDraw,
    fireConfetti,
  ]);

  // Spacebar shortcut to draw when not typing in an input/textarea
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isInput) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleStartDraw();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleStartDraw]);

  const activeDisplayStudent = winner ?? highlightedStudent;

  return (
    <div className="space-y-5">
      {/* Control Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          {/* Draw Mode Segmented Control */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
              抽取規則
            </span>
            <div className="inline-flex p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                disabled={isRolling}
                onClick={() => onChangeDrawMode('no-repeat')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed ${
                  drawMode === 'no-repeat'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                不可重複抽取
              </button>
              <button
                type="button"
                disabled={isRolling}
                onClick={() => onChangeDrawMode('allow-repeat')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed ${
                  drawMode === 'allow-repeat'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                可重複抽取
              </button>
            </div>
          </div>

          {/* Animation Speed */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
              動畫節奏
            </span>
            <div className="inline-flex p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                disabled={isRolling}
                onClick={() => setSpeed('normal')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  speed === 'normal'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                標準
              </button>
              <button
                type="button"
                disabled={isRolling}
                onClick={() => setSpeed('fast')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  speed === 'fast'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                快速
              </button>
            </div>
          </div>

          {/* Sound Profile */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-500 whitespace-nowrap flex items-center gap-1">
              {soundProfile === 'muted' ? (
                <VolumeX className="w-3.5 h-3.5 text-slate-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-sky-600" />
              )}
              <span>音效</span>
            </span>
            <div className="inline-flex p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  onChangeSoundProfile('marimba');
                  soundEngine.unlock();
                  soundEngine.playTick('marimba', 0.6);
                }}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  soundProfile === 'marimba'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                清脆木琴
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeSoundProfile('arcade');
                  soundEngine.unlock();
                  soundEngine.playTick('arcade', 0.6);
                }}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  soundProfile === 'arcade'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                活潑輪盤
              </button>
              <button
                type="button"
                onClick={() => onChangeSoundProfile('muted')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  soundProfile === 'muted'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                靜音
              </button>
            </div>
          </div>
        </div>

        {/* Reset Draws */}
        <button
          type="button"
          disabled={isRolling || drawHistory.length === 0}
          onClick={() => {
            setWinner(null);
            setHighlightedStudent(null);
            onResetDraws();
          }}
          className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>重置抽籤紀錄</span>
        </button>
      </div>

      {/* Main Spotlight Stage */}
      <section className="relative bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 overflow-hidden">
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none z-10"
        />

        {/* Stage Top Metadata */}
        <div className="relative z-20 flex flex-wrap items-center justify-between gap-3 pb-6 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600 tabular-nums">
            <span className="font-semibold text-slate-900">隨機點名抽籤</span>
            <span aria-hidden="true">·</span>
            <span>
              {drawMode === 'no-repeat'
                ? `可抽取 ${eligibleStudents.length} / ${students.length} 位`
                : `共 ${students.length} 位候選（可重複）`}
            </span>
          </div>
          <span className="text-xs text-slate-400 hidden sm:inline">
            快捷鍵：按空白鍵（Space）即可抽籤
          </span>
        </div>

        {/* Center Animated Slot Display */}
        <div className="relative z-20 py-10 sm:py-14 flex flex-col items-center justify-center text-center min-h-[260px]">
          {students.length === 0 ? (
            <div className="max-w-md space-y-4">
              <div className="space-y-2">
                <p className="text-lg font-semibold text-slate-800">尚未載入學生名單</p>
                <p className="text-sm text-slate-500 leading-relaxed">
                  請從左側「學生名單來源」貼上學生姓名或上傳 CSV 檔案，也可以先載入模擬名單體驗操作流程。
                </p>
              </div>
              <button
                type="button"
                onClick={onLoadSample}
                className="px-5 py-2.5 bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>載入模擬名單（24人）</span>
              </button>
            </div>
          ) : eligibleStudents.length === 0 && !isRolling ? (
            <div className="max-w-md space-y-4">
              <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6 text-emerald-600" />
              </div>
              <div>
                <h3 className="text-xl font-bold text-slate-900">本輪名單已全部抽完</h3>
                <p className="mt-1 text-sm text-slate-500">
                  所有 {students.length} 位學生皆已完成抽取，您可以重置名單開始下一輪，或切換為「可重複抽取」。
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setWinner(null);
                  setHighlightedStudent(null);
                  onResetDraws();
                }}
                className="px-5 py-2.5 bg-sky-600 text-white text-sm font-semibold rounded-xl hover:bg-sky-700 transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>重置所有學生為未抽取</span>
              </button>
            </div>
          ) : (
            <>
              {/* State caption */}
              <div className="mb-3 h-6 flex items-center justify-center">
                {isRolling ? (
                  <span className="text-sm font-medium text-sky-700">
                    正在隨機抽選中…
                  </span>
                ) : winner ? (
                  <span className="text-sm font-semibold text-emerald-700 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>恭喜抽中！</span>
                  </span>
                ) : (
                  <span className="text-sm text-slate-500">
                    準備就緒，點擊下方按鈕抽出一位學生
                  </span>
                )}
              </div>

              {/* Giant Projector-Ready Name Slot */}
              <div
                className={`relative w-full max-w-xl h-36 sm:h-44 rounded-2xl border flex flex-col items-center justify-center px-6 transition-colors duration-200 ${
                  winner
                    ? 'bg-sky-50/60 border-sky-300'
                    : isRolling
                    ? 'bg-slate-50 border-sky-200'
                    : 'bg-slate-50/70 border-slate-200'
                }`}
              >
                <AnimatePresence mode="popLayout" initial={false}>
                  {activeDisplayStudent ? (
                    <motion.div
                      key={
                        winner
                          ? `winner-${winner.id}-${revealKey}`
                          : `roll-${activeDisplayStudent.id}-${highlightedStudent?.seatNumber}`
                      }
                      initial={
                        winner
                          ? { opacity: 0, scale: 0.86, y: 12 }
                          : { opacity: 0.45, y: 14 }
                      }
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, y: -14 }}
                      transition={
                        winner
                          ? { type: 'spring', stiffness: 360, damping: 22 }
                          : { duration: 0.08 }
                      }
                      className="flex flex-col items-center"
                    >
                      <span className="font-mono-tabular text-sm font-medium text-slate-500 mb-1">
                        {String(activeDisplayStudent.seatNumber).padStart(2, '0')} 號
                      </span>
                      <span
                        className={`font-bold tracking-tight text-slate-900 select-all ${
                          activeDisplayStudent.name.length > 6
                            ? 'text-3xl sm:text-5xl'
                            : 'text-4xl sm:text-6xl'
                        }`}
                      >
                        {activeDisplayStudent.name}
                      </span>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="idle"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="text-slate-400 text-2xl sm:text-3xl font-semibold tracking-wide"
                    >
                      ？ ？ ？
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Primary CTA Button */}
              <div className="mt-8 flex items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={isRolling || eligibleStudents.length === 0}
                  onClick={handleStartDraw}
                  className="px-8 py-3.5 bg-sky-600 hover:bg-sky-700 active:scale-[0.98] text-white text-base font-semibold rounded-xl shadow-xs transition-all disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2.5 cursor-pointer"
                >
                  {isRolling ? (
                    <>
                      <Shuffle className="w-5 h-5 animate-spin" />
                      <span>抽取中…</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-5 h-5 fill-current" />
                      <span>{winner ? '再抽下一位' : '開始隨機抽籤'}</span>
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>

        {/* Live Candidate Pool Spotlight Grid */}
        {students.length > 0 && (
          <div className="relative z-20 pt-6 border-t border-slate-100">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-slate-500">
                全班候選名單即時預覽
              </span>
              <span className="text-xs text-slate-400 tabular-nums">
                {drawMode === 'no-repeat'
                  ? `未抽 ${eligibleStudents.length} · 已抽 ${students.length - eligibleStudents.length}`
                  : `全班 ${students.length} 位皆可抽`}
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
              {students.map((student) => {
                const isDrawn =
                  drawMode === 'no-repeat' && drawnStudentIds.has(student.id);
                const isActive = highlightedStudent?.id === student.id;
                const isWinnerTile = winner?.id === student.id && !isRolling;

                return (
                  <div
                    key={student.id}
                    className={`px-2.5 py-2 rounded-lg border text-center transition-all duration-100 select-none ${
                      isWinnerTile
                        ? 'bg-sky-600 border-sky-600 text-white font-semibold scale-[1.03] shadow-xs'
                        : isActive && isRolling
                        ? 'bg-sky-100 border-sky-400 text-sky-950 font-semibold scale-[1.03]'
                        : isDrawn
                        ? 'bg-slate-50 border-slate-100 text-slate-400 line-through'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    <div className="text-xs truncate">{student.name}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Draw History Section */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-2 text-sm">
            <h3 className="font-semibold text-slate-900">抽籤順序紀錄</h3>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="text-slate-500 tabular-nums">共 {drawHistory.length} 筆</span>
          </div>
          {drawHistory.length > 0 && (
            <span className="text-xs text-slate-400">
              可點擊「放回名單」單獨取消該筆紀錄
            </span>
          )}
        </div>

        {drawHistory.length === 0 ? (
          <p className="text-sm text-slate-400 py-4 text-center">
            尚未有抽籤紀錄，抽出學生後將顯示於此處。
          </p>
        ) : (
          <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
            {drawHistory.map((record) => (
              <div
                key={record.id}
                className="py-2.5 px-2 flex items-center justify-between gap-3 hover:bg-slate-50 rounded-lg transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono-tabular text-xs font-semibold text-sky-700 w-7 shrink-0">
                    #{record.order}
                  </span>
                  <span className="font-mono-tabular text-xs text-slate-400 w-8 shrink-0">
                    {String(record.seatNumber).padStart(2, '0')}號
                  </span>
                  <span className="text-sm font-medium text-slate-900 truncate">
                    {record.studentName}
                  </span>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <span className="font-mono-tabular text-xs text-slate-400">
                    {record.drawnAt}
                  </span>
                  <button
                    type="button"
                    disabled={isRolling}
                    onClick={() => onUndoRecord(record.id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 disabled:opacity-40 cursor-pointer"
                    title="將此學生放回未抽名單"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    <span>放回名單</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
