import React, { useMemo, useState } from 'react';
import { BookOpen, Clock, FileText, Play, Search } from 'lucide-react';
import { PLATFORM_IMAGES } from '../lib/seedCurriculum';
import { matchesStudentGrade } from '../lib/studentAuth';
import {
  AcademicStage,
  Lecture,
  LibraryItem,
  STAGE_GRADES,
  STAGE_LABELS,
  StageFilter,
} from '../types/platform';

interface LearningLibraryPortalProps {
  lectures: Lecture[];
  libraryItems: LibraryItem[];
  stageFilter: StageFilter;
  setStageFilter: (stage: StageFilter) => void;
  gradeFilter?: string;
  setGradeFilter?: (grade: string) => void;
}

const FORMAT_LABELS: Record<LibraryItem['format'], string> = {
  pdf: 'كتاب PDF',
  epub: 'كتاب تفاعلي EPUB',
  notes: 'ملخص ومذكرات',
  interactive: 'دليل تجارب تفاعلي',
};

export function LearningLibraryPortal({
  lectures,
  libraryItems,
  stageFilter,
  setStageFilter,
  gradeFilter = 'all',
  setGradeFilter,
}: LearningLibraryPortalProps) {
  const [subTab, setSubTab] = useState<'lectures' | 'library'>('lectures');
  const [queryText, setQueryText] = useState('');
  const [selectedLecture, setSelectedLecture] = useState<Lecture | null>(null);
  const [selectedBook, setSelectedBook] = useState<LibraryItem | null>(null);

  const filteredLectures = useMemo(() => {
    return lectures.filter((l) => {
      const stageMatch = stageFilter === 'all' || l.stage === stageFilter;
      const gradeMatch = matchesStudentGrade(l.gradeLevel, gradeFilter);
      const textMatch =
        !queryText.trim() ||
        l.title.includes(queryText.trim()) ||
        l.subject.includes(queryText.trim()) ||
        l.teacherName.includes(queryText.trim());
      return stageMatch && gradeMatch && textMatch;
    });
  }, [lectures, stageFilter, gradeFilter, queryText]);

  const filteredBooks = useMemo(() => {
    return libraryItems.filter((b) => {
      const stageMatch = stageFilter === 'all' || b.stage === stageFilter;
      const textMatch =
        !queryText.trim() ||
        b.title.includes(queryText.trim()) ||
        b.author.includes(queryText.trim()) ||
        b.category.includes(queryText.trim());
      return stageMatch && textMatch;
    });
  }, [libraryItems, stageFilter, queryText]);

  return (
    <div className="space-y-8">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setSubTab('lectures')}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'lectures'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            المحاضرات والدروس ({filteredLectures.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('library')}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'library'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            المكتبة الإلكترونية ({filteredBooks.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="ابحث بالعنوان أو المادة أو المؤلف..."
              className="w-full pr-9 pl-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600"
            />
          </div>
          <select
            value={stageFilter}
            onChange={(e) => {
              setStageFilter(e.target.value as StageFilter);
              if (setGradeFilter) setGradeFilter('all');
            }}
            aria-label="تصفية حسب المرحلة الدراسية"
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-sky-600"
          >
            {(Object.keys(STAGE_LABELS) as StageFilter[]).map((key) => (
              <option key={key} value={key}>
                {STAGE_LABELS[key]}
              </option>
            ))}
          </select>
          {setGradeFilter && stageFilter !== 'all' && (
            <select
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value)}
              aria-label="تصفية حسب الصف الدراسي"
              className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-sky-600"
            >
              <option value="all">كل صفوف المرحلة</option>
              {STAGE_GRADES[stageFilter as AcademicStage].map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {subTab === 'lectures' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Active Lecture Viewer */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="aspect-video bg-slate-100 relative overflow-hidden">
              <img
                src={PLATFORM_IMAGES.scienceLecture}
                alt="قاعة المحاضرات العلمية"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-900/20 to-transparent flex items-end p-5">
                <div className="text-white space-y-1">
                  <p className="text-xs text-slate-200">
                    {(selectedLecture || filteredLectures[0])
                      ? `${STAGE_LABELS[(selectedLecture || filteredLectures[0]).stage]} · ${(selectedLecture || filteredLectures[0]).subject}`
                      : 'القاعة الرقمية'}
                  </p>
                  <h3 className="text-lg font-bold font-display">
                    {(selectedLecture || filteredLectures[0])?.title || 'اختر محاضرة للمعاينة'}
                  </h3>
                </div>
              </div>
            </div>

            {(selectedLecture || filteredLectures[0]) && (
              <div className="p-6 space-y-4">
                {(() => {
                  const activeLec = selectedLecture || filteredLectures[0];
                  return (
                    <>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>المحاضر: {activeLec.teacherName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-nums">{activeLec.durationMinutes} دقيقة</span>
                        {activeLec.attachmentName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>مرفق: {activeLec.attachmentName}</span>
                          </>
                        )}
                      </div>
                      <p className="text-sm text-slate-700 leading-relaxed">
                        {activeLec.description}
                      </p>
                      {activeLec.videoUrl ? (
                        <a
                          href={activeLec.videoUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors"
                        >
                          <Play className="w-4 h-4" />
                          فتح رابط المحاضرة المرئية
                        </a>
                      ) : (
                        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 flex items-center gap-2">
                          <FileText className="w-4 h-4 text-sky-700 shrink-0" />
                          <span>
                            ملف الدرس التفاعلي والمذكرة جاهزان للمطالعة ضمن هذا المساق الدراسي.
                          </span>
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            )}
          </div>

          {/* Lectures Grid */}
          <div className="lg:col-span-7 space-y-4">
            {filteredLectures.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
                <p className="text-base font-semibold text-slate-800">
                  لا توجد محاضرات مطابقة لخيارات التصفية
                </p>
                <p className="text-sm text-slate-500">
                  جرب تغيير المرحلة الدراسية أو مسح نص البحث، أو أضف محاضرات جديدة من ورشة المعلم.
                </p>
              </div>
            ) : (
              filteredLectures.map((lecture) => {
                const isSelected = (selectedLecture || filteredLectures[0])?.id === lecture.id;
                return (
                  <button
                    key={lecture.id}
                    type="button"
                    onClick={() => setSelectedLecture(lecture)}
                    className={`w-full text-right rounded-xl p-5 border transition-colors ${
                      isSelected
                        ? 'bg-sky-50/60 border-sky-600'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 mb-2">
                      <span>
                        {STAGE_LABELS[lecture.stage]}
                        {lecture.gradeLevel ? ` · ${lecture.gradeLevel}` : ''} · {lecture.subject}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono-nums">
                        <Clock className="w-3.5 h-3.5" />
                        {lecture.durationMinutes} د
                      </span>
                    </div>
                    <h4 className="text-base font-bold text-slate-900 font-display">
                      {lecture.title}
                    </h4>
                    <p className="text-sm text-slate-600 mt-1.5 line-clamp-2">
                      {lecture.description}
                    </p>
                    <p className="text-xs text-slate-500 mt-3">المعلم: {lecture.teacherName}</p>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="aspect-[4/3] overflow-hidden bg-slate-100">
              <img
                src={PLATFORM_IMAGES.libraryArchive}
                alt="المكتبة الإلكترونية وقاعة المطالعة"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-6 space-y-3">
              <h3 className="text-lg font-bold text-slate-900 font-display">
                {selectedBook ? selectedBook.title : 'قاعة المطالعة الرقمية'}
              </h3>
              {selectedBook ? (
                <>
                  <p className="text-xs text-slate-500">
                    {selectedBook.author} · {STAGE_LABELS[selectedBook.stage]} ·{' '}
                    <span className="font-mono-nums">{selectedBook.pages} صفحة</span>
                  </p>
                  <p className="text-sm text-slate-700 leading-relaxed">{selectedBook.summary}</p>
                  {selectedBook.resourceUrl ? (
                    <a
                      href={selectedBook.resourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors"
                    >
                      <BookOpen className="w-4 h-4" />
                      فتح المرجع الرقمي
                    </a>
                  ) : (
                    <p className="text-xs text-emerald-700 font-medium">
                      متاح للمطالعة المباشرة لطلبة {STAGE_LABELS[selectedBook.stage]}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-sm text-slate-600 leading-relaxed">
                  اختر أي كتاب أو مرجع من القائمة لعرض ملخصه وبيانات الفهرسة والفتح المباشر.
                </p>
              )}
            </div>
          </div>

          <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredBooks.length === 0 ? (
              <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-10 text-center">
                <p className="text-base font-semibold text-slate-800">
                  لا توجد مراجع مطابقة للبحث الحالي
                </p>
              </div>
            ) : (
              filteredBooks.map((book) => {
                const isSelected = selectedBook?.id === book.id;
                return (
                  <button
                    key={book.id}
                    type="button"
                    onClick={() => setSelectedBook(book)}
                    className={`text-right rounded-xl p-5 border transition-colors flex flex-col justify-between ${
                      isSelected
                        ? 'bg-sky-50/60 border-sky-600'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <p className="text-xs text-slate-500">
                        {STAGE_LABELS[book.stage]} · {book.category} · {FORMAT_LABELS[book.format]}
                      </p>
                      <h4 className="text-base font-bold text-slate-900 mt-1.5 font-display">
                        {book.title}
                      </h4>
                      <p className="text-sm text-slate-600 mt-2 line-clamp-3">{book.summary}</p>
                    </div>
                    <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                      <span>{book.author}</span>
                      <span className="font-mono-nums">{book.pages} صفحة</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
