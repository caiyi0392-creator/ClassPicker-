import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { SAMPLE_STUDENT_NAMES } from '../data/sampleRoster';
import type { DrawMode, Student } from '../types';
import {
  analyzeNameDuplicates,
  deduplicateNames,
  downloadSampleRosterCsv,
  extractNamesFromCsv,
  parseCsvFile,
  parsePastedNames,
  type ParsedCsvPreview,
} from '../utils/csvParser';

interface RosterPanelProps {
  students: Student[];
  drawnStudentIds: Set<string>;
  drawMode: DrawMode;
  activeView: 'picker' | 'grouping';
  onReplaceRoster: (names: string[]) => void;
  onAppendRoster: (names: string[]) => void;
  onRemoveStudent: (id: string) => void;
  onLoadSample: () => void;
  onClearRoster: () => void;
}

type RosterTab = 'list' | 'paste' | 'csv';

interface PreviewListWithDedupeProps {
  names: string[];
  onDeduplicate: () => void;
  dedupeMessage: string | null;
}

const PreviewListWithDedupe: React.FC<PreviewListWithDedupeProps> = ({
  names,
  onDeduplicate,
  dedupeMessage,
}) => {
  const analysis = useMemo(() => analyzeNameDuplicates(names), [names]);
  const hasDuplicates = analysis.extraDuplicateCount > 0;

  // Track seen occurrences during render to distinguish first occurrence vs redundant repeats
  const seenSoFar = new Set<string>();

  return (
    <div className="space-y-2">
      {/* Duplicate Warning + One-Click Remove Button */}
      {hasDuplicates && (
        <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl space-y-2">
          <div className="flex items-start gap-2 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              發現 <strong className="font-semibold tabular-nums">{analysis.extraDuplicateCount}</strong> 筆重複姓名（共{' '}
              <span className="tabular-nums">{analysis.duplicateNames.size}</span> 個名字重複），已在下方預覽名單標記。
            </div>
          </div>
          <button
            type="button"
            onClick={onDeduplicate}
            className="w-full py-1.5 px-3 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>一鍵移除重複姓名（保留首筆）</span>
          </button>
        </div>
      )}

      {dedupeMessage && !hasDuplicates && (
        <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>{dedupeMessage}</span>
        </div>
      )}

      {/* Scrollable Preview Roster List */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-3 py-2 border-b border-slate-200 bg-white flex items-center justify-between text-xs text-slate-600">
          <span className="font-medium text-slate-800">預覽名單</span>
          <span className="tabular-nums">
            共 {names.length} 筆
            {hasDuplicates && (
              <span className="text-amber-700 font-medium">
                {' '}· {analysis.extraDuplicateCount} 筆重複
              </span>
            )}
          </span>
        </div>

        <ul className="max-h-44 overflow-y-auto divide-y divide-slate-100 p-1.5 space-y-0.5">
          {names.map((name, idx) => {
            const trimmed = name.trim();
            const totalOccurrences = analysis.counts.get(trimmed) ?? 1;
            const isDuplicatedName = totalOccurrences > 1;
            const isSubsequentRepeat = isDuplicatedName && seenSoFar.has(trimmed);
            seenSoFar.add(trimmed);

            return (
              <li
                key={`${idx}-${trimmed}`}
                className={`px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs ${
                  isSubsequentRepeat
                    ? 'bg-amber-100/80 text-amber-950 font-medium'
                    : isDuplicatedName
                    ? 'bg-amber-50 text-amber-900'
                    : 'text-slate-700'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono-tabular text-[11px] text-slate-400 w-5 text-right shrink-0">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="truncate">{trimmed}</span>
                </div>

                {isDuplicatedName && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 shrink-0">
                    <AlertTriangle className="w-3 h-3 text-amber-600" />
                    <span>
                      {isSubsequentRepeat ? '重複項目' : `重複 ×${totalOccurrences}`}
                    </span>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};

export const RosterPanel: React.FC<RosterPanelProps> = ({
  students,
  drawnStudentIds,
  drawMode,
  activeView,
  onReplaceRoster,
  onAppendRoster,
  onRemoveStudent,
  onLoadSample,
  onClearRoster,
}) => {
  const [activeTab, setActiveTab] = useState<RosterTab>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [quickAddName, setQuickAddName] = useState('');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Paste state
  const [pasteText, setPasteText] = useState('');
  const [pasteDedupeMsg, setPasteDedupeMsg] = useState<string | null>(null);

  // CSV state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [csvPreview, setCsvPreview] = useState<ParsedCsvPreview | null>(null);
  const [selectedCsvCol, setSelectedCsvCol] = useState(0);
  const [csvHasHeader, setCsvHasHeader] = useState(true);
  const [csvDeduplicated, setCsvDeduplicated] = useState(false);
  const [csvDedupeMsg, setCsvDedupeMsg] = useState<string | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);

  const parsedPastePreview = useMemo(() => parsePastedNames(pasteText), [pasteText]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        String(s.seatNumber).includes(q)
    );
  }, [students, searchQuery]);

  const drawnCount = useMemo(() => {
    if (drawMode !== 'no-repeat') return 0;
    return students.filter((s) => drawnStudentIds.has(s.id)).length;
  }, [students, drawnStudentIds, drawMode]);

  const showTemporaryNotice = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  const handleLoadSimulationRoster = () => {
    onLoadSample();
    setActiveTab('list');
    showTemporaryNotice(`已載入 ${SAMPLE_STUDENT_NAMES.length} 位模擬名單，可直接體驗抽籤與分組`);
  };

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickAddName.trim();
    if (!cleaned) return;
    onAppendRoster([cleaned]);
    setQuickAddName('');
  };

  const handleDeduplicatePaste = () => {
    const analysis = analyzeNameDuplicates(parsedPastePreview);
    if (analysis.extraDuplicateCount === 0) return;
    const deduped = deduplicateNames(parsedPastePreview);
    setPasteText(deduped.join('\n'));
    setPasteDedupeMsg(`已移除 ${analysis.extraDuplicateCount} 筆重複姓名`);
    window.setTimeout(() => setPasteDedupeMsg(null), 3500);
  };

  const handleApplyPaste = (mode: 'replace' | 'append') => {
    if (parsedPastePreview.length === 0) return;
    if (mode === 'replace') {
      onReplaceRoster(parsedPastePreview);
      showTemporaryNotice(`已載入 ${parsedPastePreview.length} 位學生名單`);
    } else {
      onAppendRoster(parsedPastePreview);
      showTemporaryNotice(`已新增 ${parsedPastePreview.length} 位學生至名單`);
    }
    setPasteText('');
    setPasteDedupeMsg(null);
    setActiveTab('list');
  };

  const processCsvFile = async (file: File) => {
    setCsvError(null);
    setCsvDeduplicated(false);
    setCsvDedupeMsg(null);

    if (
      !file.name.toLowerCase().endsWith('.csv') &&
      !file.type.includes('csv') &&
      !file.type.includes('text')
    ) {
      setCsvError('請選擇 .csv 格式的檔案');
      return;
    }

    try {
      const preview = await parseCsvFile(file);
      if (preview.rows.length === 0) {
        setCsvError('這個 CSV 檔案沒有偵測到任何資料列');
        setCsvPreview(null);
        return;
      }
      setCsvPreview(preview);
      setSelectedCsvCol(preview.suggestedNameColumn);
      setCsvHasHeader(preview.hasHeader);
    } catch {
      setCsvError('無法讀取此檔案，請確認檔案為標準 CSV 格式');
      setCsvPreview(null);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processCsvFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processCsvFile(file);
    }
  };

  const rawCsvExtractedNames = useMemo(() => {
    if (!csvPreview) return [];
    return extractNamesFromCsv(csvPreview.rows, selectedCsvCol, csvHasHeader);
  }, [csvPreview, selectedCsvCol, csvHasHeader]);

  const csvExtractedNames = useMemo(() => {
    if (!csvDeduplicated) return rawCsvExtractedNames;
    return deduplicateNames(rawCsvExtractedNames);
  }, [rawCsvExtractedNames, csvDeduplicated]);

  const handleDeduplicateCsv = () => {
    const analysis = analyzeNameDuplicates(rawCsvExtractedNames);
    if (analysis.extraDuplicateCount === 0) return;
    setCsvDeduplicated(true);
    setCsvDedupeMsg(`已移除 ${analysis.extraDuplicateCount} 筆重複姓名`);
  };

  const handleConfirmCsv = (mode: 'replace' | 'append') => {
    if (csvExtractedNames.length === 0) return;
    if (mode === 'replace') {
      onReplaceRoster(csvExtractedNames);
      showTemporaryNotice(`已從 CSV 匯入 ${csvExtractedNames.length} 位學生`);
    } else {
      onAppendRoster(csvExtractedNames);
      showTemporaryNotice(`已從 CSV 追加 ${csvExtractedNames.length} 位學生`);
    }
    setCsvPreview(null);
    setCsvDeduplicated(false);
    setCsvDedupeMsg(null);
    setActiveTab('list');
  };

  return (
    <aside className="flex flex-col bg-white border border-slate-200 rounded-2xl overflow-hidden h-full">
      {/* Header summary */}
      <div className="px-5 pt-5 pb-4 border-b border-slate-100">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-sky-600 shrink-0" />
            <span>學生名單來源</span>
          </h2>
          <button
            type="button"
            onClick={handleLoadSimulationRoster}
            className="px-2.5 py-1 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 cursor-pointer"
            title="快速載入 24 位模擬學生名單以測試抽籤與分組"
          >
            <Sparkles className="w-3 h-3" />
            <span>模擬名單</span>
          </button>
        </div>

        {/* Unboxed tabular metadata */}
        <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-500 tabular-nums">
          <span>總計 {students.length} 位</span>
          {activeView === 'picker' && drawMode === 'no-repeat' && (
            <>
              <span aria-hidden="true">·</span>
              <span>已抽 {drawnCount} 位</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-700 font-medium">
                剩餘 {Math.max(0, students.length - drawnCount)} 位
              </span>
            </>
          )}
        </div>

        {/* Segmented Tab Switcher */}
        <div className="mt-4 grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('list')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'list'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            目前名單
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('paste')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap flex items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'paste'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
            <span>貼上名單</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('csv')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap flex items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'csv'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span>上傳 CSV</span>
          </button>
        </div>

        {statusNotice && (
          <div className="mt-3 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>{statusNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="text-emerald-700 hover:text-emerald-900 cursor-pointer shrink-0"
              aria-label="關閉提示"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Tab Content */}
      {activeTab === 'list' && (
        <div className="flex flex-col flex-1 min-h-0">
          {/* Quick add + Search */}
          <div className="p-4 space-y-2.5 border-b border-slate-100">
            <form onSubmit={handleQuickAdd} className="flex gap-2">
              <input
                type="text"
                value={quickAddName}
                onChange={(e) => setQuickAddName(e.target.value)}
                placeholder="輸入學生姓名快速新增…"
                className="flex-1 min-w-0 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 focus:bg-white transition-colors"
              />
              <button
                type="submit"
                disabled={!quickAddName.trim()}
                className="px-3 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>新增</span>
              </button>
            </form>

            {students.length > 0 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜尋姓名或座號…"
                  className="w-full pl-8 pr-8 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label="清除搜尋"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Student List */}
          <div className="flex-1 overflow-y-auto px-3 py-2 max-h-[420px] lg:max-h-[calc(100vh-340px)]">
            {students.length === 0 ? (
              <div className="py-10 px-4 text-center">
                <p className="text-sm font-medium text-slate-700">目前尚未建立學生名單</p>
                <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                  您可以貼上名單、上傳 CSV，或先使用「模擬名單」快速了解網頁操作方式。
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleLoadSimulationRoster}
                    className="px-3 py-1.5 text-xs font-semibold bg-sky-600 text-white rounded-lg hover:bg-sky-700 transition-colors inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>載入模擬名單（24人）</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('paste')}
                    className="px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
                  >
                    貼上學生名單
                  </button>
                </div>
              </div>
            ) : filteredStudents.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                找不到符合「{searchQuery}」的學生
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {filteredStudents.map((student) => {
                  const isDrawn =
                    activeView === 'picker' &&
                    drawMode === 'no-repeat' &&
                    drawnStudentIds.has(student.id);

                  return (
                    <li
                      key={student.id}
                      className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg transition-colors ${
                        isDrawn ? 'bg-slate-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono-tabular text-xs text-slate-400 w-6 text-right shrink-0">
                          {String(student.seatNumber).padStart(2, '0')}
                        </span>
                        <span
                          className={`text-sm truncate ${
                            isDrawn
                              ? 'text-slate-400 line-through'
                              : 'text-slate-800 font-medium'
                          }`}
                        >
                          {student.name}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isDrawn && (
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span>已抽</span>
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemoveStudent(student.id)}
                          className="p-1 text-slate-300 hover:text-rose-600 rounded transition-colors opacity-60 group-hover:opacity-100 focus:opacity-100 cursor-pointer"
                          title={`移除 ${student.name}`}
                          aria-label={`移除 ${student.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Roster Footer Action */}
          {students.length > 0 && (
            <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500">
                名單自動暫存於瀏覽器
              </span>
              <button
                type="button"
                onClick={onClearRoster}
                className="text-xs font-medium text-rose-600 hover:text-rose-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                清空全部
              </button>
            </div>
          )}
        </div>
      )}

      {activeTab === 'paste' && (
        <div className="p-4 flex flex-col flex-1 gap-3 overflow-y-auto max-h-[640px]">
          <div className="text-xs text-slate-600 leading-relaxed">
            請從 Excel、Google 試算表或記事本複製學生姓名並貼上。支援換行、逗號（, / 、）或分號分隔，會自動去除開頭座號。
          </div>
          <textarea
            value={pasteText}
            onChange={(e) => {
              setPasteText(e.target.value);
              setPasteDedupeMsg(null);
            }}
            rows={7}
            placeholder={'範例：\n陳宇軒\n林品妍\n張子豪\n黃思穎'}
            className="w-full min-h-[140px] p-3 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 focus:bg-white resize-y leading-relaxed"
          />

          <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
            <button
              type="button"
              onClick={() => {
                setPasteText(SAMPLE_STUDENT_NAMES.slice(0, 8).join('\n'));
                setPasteDedupeMsg(null);
              }}
              className="text-sky-700 hover:underline font-medium cursor-pointer"
            >
              填入模擬名單測試
            </button>
            {pasteText && (
              <button
                type="button"
                onClick={() => {
                  setPasteText('');
                  setPasteDedupeMsg(null);
                }}
                className="text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                清除輸入
              </button>
            )}
          </div>

          {/* Preview List with Duplicate Detection & One-Click Removal */}
          {parsedPastePreview.length > 0 && (
            <PreviewListWithDedupe
              names={parsedPastePreview}
              onDeduplicate={handleDeduplicatePaste}
              dedupeMessage={pasteDedupeMsg}
            />
          )}

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              disabled={parsedPastePreview.length === 0}
              onClick={() => handleApplyPaste('replace')}
              className="px-3 py-2.5 bg-sky-600 text-white text-xs font-semibold rounded-lg hover:bg-sky-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              取代目前名單
            </button>
            <button
              type="button"
              disabled={parsedPastePreview.length === 0}
              onClick={() => handleApplyPaste('append')}
              className="px-3 py-2.5 bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              追加至現有名單
            </button>
          </div>
        </div>
      )}

      {activeTab === 'csv' && (
        <div className="p-4 flex flex-col flex-1 gap-3 overflow-y-auto max-h-[640px]">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition-colors ${
              isDragging
                ? 'border-sky-500 bg-sky-50'
                : 'border-slate-200 bg-slate-50/70 hover:border-slate-300 hover:bg-slate-50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="hidden"
            />
            <FileSpreadsheet className="w-7 h-7 text-sky-600 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-800">點擊選擇或拖曳 CSV 檔案至此</p>
            <p className="mt-1 text-xs text-slate-500">
              自動支援 UTF-8 與 Excel Big5 中文編碼
            </p>
          </div>

          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => downloadSampleRosterCsv(SAMPLE_STUDENT_NAMES)}
              className="text-xs font-medium text-sky-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>下載模擬 CSV 範例檔</span>
            </button>
          </div>

          {csvError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700">
              {csvError}
            </div>
          )}

          {csvPreview && (
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span className="font-medium truncate max-w-[180px]" title={csvPreview.fileName}>
                  {csvPreview.fileName}
                </span>
                <span className="tabular-nums text-slate-500">
                  {csvPreview.encoding.toUpperCase()} · {csvPreview.rows.length} 列
                </span>
              </div>

              {/* Column picker when CSV has multiple columns */}
              {csvPreview.rows[0] && csvPreview.rows[0].length > 1 && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    選擇「學生姓名」所在欄位
                  </label>
                  <select
                    value={selectedCsvCol}
                    onChange={(e) => {
                      setSelectedCsvCol(Number(e.target.value));
                      setCsvDeduplicated(false);
                      setCsvDedupeMsg(null);
                    }}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                  >
                    {csvPreview.rows[0].map((headerCell, idx) => (
                      <option key={idx} value={idx}>
                        第 {idx + 1} 欄：{headerCell || '(空白標題)'}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={csvHasHeader}
                  onChange={(e) => {
                    setCsvHasHeader(e.target.checked);
                    setCsvDeduplicated(false);
                    setCsvDedupeMsg(null);
                  }}
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span>第一列為欄位標題（匯入時略過）</span>
              </label>

              {/* Preview List with Duplicate Detection & One-Click Removal */}
              {csvExtractedNames.length > 0 ? (
                <PreviewListWithDedupe
                  names={csvExtractedNames}
                  onDeduplicate={handleDeduplicateCsv}
                  dedupeMessage={csvDedupeMsg}
                />
              ) : (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500 text-center">
                  目前選擇的欄位沒有擷取到學生姓名，請嘗試切換其他欄位。
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={csvExtractedNames.length === 0}
                  onClick={() => handleConfirmCsv('replace')}
                  className="px-3 py-2.5 bg-sky-600 text-white text-xs font-semibold rounded-lg hover:bg-sky-700 disabled:opacity-40 cursor-pointer transition-colors"
                >
                  取代目前名單
                </button>
                <button
                  type="button"
                  disabled={csvExtractedNames.length === 0}
                  onClick={() => handleConfirmCsv('append')}
                  className="px-3 py-2.5 bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-200 disabled:opacity-40 cursor-pointer transition-colors"
                >
                  追加至名單
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setCsvPreview(null);
                  setCsvDeduplicated(false);
                  setCsvDedupeMsg(null);
                }}
                className="w-full py-1.5 text-xs text-slate-500 hover:text-slate-800 flex items-center justify-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>重新選擇檔案</span>
              </button>
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
