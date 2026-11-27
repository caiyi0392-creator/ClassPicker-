import { useCallback, useEffect, useMemo, useState } from 'react';
import { Maximize2, Minimize2, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { AutoGroupingStage } from './components/AutoGroupingStage';
import { RandomPickerStage } from './components/RandomPickerStage';
import { RosterPanel } from './components/RosterPanel';
import { SAMPLE_STUDENT_NAMES } from './data/sampleRoster';
import type {
  DrawMode,
  DrawRecord,
  SoundProfile,
  Student,
  StudentGroup,
  WorkspaceView,
} from './types';

const STORAGE_KEY = 'classroom_picker_grouper_v1';

function buildStudentsFromNames(names: string[], startSeat = 1): Student[] {
  return names.map((name, idx) => ({
    id: `stu-${Date.now()}-${startSeat + idx}-${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim(),
    seatNumber: startSeat + idx,
  }));
}

interface PersistedState {
  students: Student[];
  drawMode: DrawMode;
  soundProfile: SoundProfile;
  drawHistory: DrawRecord[];
  groups: StudentGroup[];
}

function loadInitialState(): PersistedState {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedState>;
        if (Array.isArray(parsed.students)) {
          return {
            students: parsed.students,
            drawMode: parsed.drawMode === 'allow-repeat' ? 'allow-repeat' : 'no-repeat',
            soundProfile:
              parsed.soundProfile === 'arcade' || parsed.soundProfile === 'muted'
                ? parsed.soundProfile
                : 'marimba',
            drawHistory: Array.isArray(parsed.drawHistory) ? parsed.drawHistory : [],
            groups: Array.isArray(parsed.groups) ? parsed.groups : [],
          };
        }
      }
    } catch {
      // Ignore corrupted local storage
    }
  }

  return {
    students: buildStudentsFromNames(SAMPLE_STUDENT_NAMES),
    drawMode: 'no-repeat',
    soundProfile: 'marimba',
    drawHistory: [],
    groups: [],
  };
}

export default function App() {
  const initial = useMemo(() => loadInitialState(), []);

  const [students, setStudents] = useState<Student[]>(initial.students);
  const [drawMode, setDrawMode] = useState<DrawMode>(initial.drawMode);
  const [soundProfile, setSoundProfile] = useState<SoundProfile>(initial.soundProfile);
  const [drawHistory, setDrawHistory] = useState<DrawRecord[]>(initial.drawHistory);
  const [groups, setGroups] = useState<StudentGroup[]>(initial.groups);

  const [activeView, setActiveView] = useState<WorkspaceView>('picker');
  const [showRosterMobile, setShowRosterMobile] = useState(false);
  const [showRosterDesktop, setShowRosterDesktop] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Persist workspace state locally
  useEffect(() => {
    try {
      const payload: PersistedState = {
        students,
        drawMode,
        soundProfile,
        drawHistory,
        groups,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [students, drawMode, soundProfile, drawHistory, groups]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be restricted inside sandboxed iframes; fall back to hiding sidebar for projector focus
      setShowRosterDesktop((prev) => !prev);
    }
  };

  const drawnStudentIds = useMemo(
    () => new Set(drawHistory.map((r) => r.studentId)),
    [drawHistory]
  );

  const handleReplaceRoster = useCallback((names: string[]) => {
    const nextStudents = buildStudentsFromNames(names, 1);
    setStudents(nextStudents);
    setDrawHistory([]);
    setGroups([]);
  }, []);

  const handleAppendRoster = useCallback((names: string[]) => {
    setStudents((prev) => {
      const maxSeat = prev.reduce((max, s) => Math.max(max, s.seatNumber), 0);
      const added = buildStudentsFromNames(names, maxSeat + 1);
      return [...prev, ...added];
    });
  }, []);

  const handleRemoveStudent = useCallback((id: string) => {
    setStudents((prev) => prev.filter((s) => s.id !== id));
    setDrawHistory((prev) => prev.filter((r) => r.studentId !== id));
    setGroups((prev) =>
      prev.map((g) => ({
        ...g,
        members: g.members.filter((m) => m.id !== id),
      }))
    );
  }, []);

  const handleLoadSample = useCallback(() => {
    setStudents(buildStudentsFromNames(SAMPLE_STUDENT_NAMES, 1));
    setDrawHistory([]);
    setGroups([]);
  }, []);

  const handleClearRoster = useCallback(() => {
    setStudents([]);
    setDrawHistory([]);
    setGroups([]);
  }, []);

  const handleRecordDraw = useCallback((student: Student) => {
    const now = new Date();
    const timeStr = now.toLocaleTimeString('zh-TW', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    setDrawHistory((prev) => {
      const nextOrder = prev.length > 0 ? prev[0].order + 1 : 1;
      const newRecord: DrawRecord = {
        id: `draw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        studentId: student.id,
        studentName: student.name,
        seatNumber: student.seatNumber,
        drawnAt: timeStr,
        order: nextOrder,
      };
      return [newRecord, ...prev];
    });
  }, []);

  const handleUndoRecord = useCallback((recordId: string) => {
    setDrawHistory((prev) => prev.filter((r) => r.id !== recordId));
  }, []);

  const handleResetDraws = useCallback(() => {
    setDrawHistory([]);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Three-Zone Top Bar Contract */}
      <header className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Title */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveView('picker');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            課堂點名與分組台
          </a>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="主要功能"
            className="flex items-center gap-6 text-sm font-medium"
          >
            <button
              type="button"
              onClick={() => setActiveView('picker')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                activeView === 'picker'
                  ? 'text-sky-700 border-sky-600 font-semibold'
                  : 'text-slate-600 border-transparent hover:text-slate-900'
              }`}
            >
              隨機抽籤
            </button>
            <button
              type="button"
              onClick={() => setActiveView('grouping')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                activeView === 'grouping'
                  ? 'text-sky-700 border-sky-600 font-semibold'
                  : 'text-slate-600 border-transparent hover:text-slate-900'
              }`}
            >
              自動分組
            </button>
            <button
              type="button"
              onClick={() => setShowRosterMobile((v) => !v)}
              className="lg:hidden py-1 text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showRosterMobile ? '收起名單' : '管理名單'}
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleFullscreen}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">退出投影</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">投影模式</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Two-Zone Classroom Workspace */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
        {/* Mobile collapsible Roster Drawer */}
        {showRosterMobile && (
          <div className="lg:hidden mb-6">
            <RosterPanel
              students={students}
              drawnStudentIds={drawnStudentIds}
              drawMode={drawMode}
              activeView={activeView}
              onReplaceRoster={handleReplaceRoster}
              onAppendRoster={handleAppendRoster}
              onRemoveStudent={handleRemoveStudent}
              onLoadSample={handleLoadSample}
              onClearRoster={handleClearRoster}
            />
          </div>
        )}

        <div className="flex items-start gap-6">
          {/* Left Zone: Persistent Roster Sidebar (Desktop) */}
          {showRosterDesktop && (
            <div className="no-print hidden lg:block w-[340px] shrink-0 sticky top-22">
              <RosterPanel
                students={students}
                drawnStudentIds={drawnStudentIds}
                drawMode={drawMode}
                activeView={activeView}
                onReplaceRoster={handleReplaceRoster}
                onAppendRoster={handleAppendRoster}
                onRemoveStudent={handleRemoveStudent}
                onLoadSample={handleLoadSample}
                onClearRoster={handleClearRoster}
              />
            </div>
          )}

          {/* Right Zone: Main Interactive Stage */}
          <div className="flex-1 min-w-0 space-y-4">
            {/* Desktop Sidebar Collapse Toggle (Subtle workspace bar) */}
            <div className="no-print hidden lg:flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowRosterDesktop((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors cursor-pointer"
              >
                {showRosterDesktop ? (
                  <>
                    <PanelLeftClose className="w-4 h-4" />
                    <span>隱藏左側名單以放大舞台</span>
                  </>
                ) : (
                  <>
                    <PanelLeftOpen className="w-4 h-4" />
                    <span>顯示左側名單（{students.length} 位）</span>
                  </>
                )}
              </button>

              <span className="text-xs text-slate-400 tabular-nums">
                {activeView === 'picker'
                  ? '功能 1 · 隨機抽籤模式'
                  : '功能 2 · 視覺化自動分組模式'}
              </span>
            </div>

            {activeView === 'picker' ? (
              <RandomPickerStage
                students={students}
                drawMode={drawMode}
                onChangeDrawMode={setDrawMode}
                soundProfile={soundProfile}
                onChangeSoundProfile={setSoundProfile}
                drawHistory={drawHistory}
                drawnStudentIds={drawnStudentIds}
                onRecordDraw={handleRecordDraw}
                onUndoRecord={handleUndoRecord}
                onResetDraws={handleResetDraws}
                onLoadSample={handleLoadSample}
              />
            ) : (
              <AutoGroupingStage
                students={students}
                soundProfile={soundProfile}
                groups={groups}
                onChangeGroups={setGroups}
                onLoadSample={handleLoadSample}
              />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
