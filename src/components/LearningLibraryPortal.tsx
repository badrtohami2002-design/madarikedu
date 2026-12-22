import React, { useMemo, useRef, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp } from 'firebase/firestore';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FileUp,
  Link2,
  Play,
  Plus,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { OperationType, clampText, db, handleFirestoreError } from '../lib/firebase';
import {
  MAX_PDF_SIZE_BYTES,
  formatFileSize,
  getPdfDownloadUrl,
  getPdfEmbedUrl,
  getVideoEmbedUrl,
  isPdfLikeUrl,
  isStorageSetupError,
  uploadDocumentToStorage,
} from '../lib/pdfHelpers';
import { PLATFORM_IMAGES } from '../lib/seedCurriculum';
import { matchesStudentGrade } from '../lib/studentAuth';
import {
  ACADEMIC_YEARS,
  AcademicStage,
  Course,
  Lecture,
  LibraryItem,
  STAGE_GRADES,
  StageFilter,
  VALIDATION_LIMITS,
} from '../types/platform';

interface LearningLibraryPortalProps {
  lectures: Lecture[];
  libraryItems: LibraryItem[];
  courses?: Course[];
  stageFilter: StageFilter;
  setStageFilter: (stage: StageFilter) => void;
  gradeFilter?: string;
  setGradeFilter?: (grade: string) => void;
  onRefresh?: () => Promise<void>;
  onOpenLogin?: () => void;
}

const STAGE_KEYS: StageFilter[] = ['all', 'primary', 'middle', 'high', 'university'];

const STORAGE_RULES_SNIPPET = `rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /library/{allPaths=**} {
      allow read: if true;
      allow write: if request.auth != null
        && request.auth.token.email_verified == true
        && request.resource.size < 26 * 1024 * 1024
        && (request.resource.contentType == 'application/pdf'
            || request.resource.contentType == 'application/epub+zip');
    }
  }
}`;

export function LearningLibraryPortal({
  lectures,
  libraryItems,
  courses = [],
  stageFilter,
  setStageFilter,
  gradeFilter = 'all',
  setGradeFilter,
  onRefresh,
  onOpenLogin,
}: LearningLibraryPortalProps) {
  const { user, profile, isAdmin, signInWithGoogle } = useAuth();
  const { isEn, tr, stageLabel, gradeLabel } = useLanguage();
  const canManage = Boolean(user && profile && (isAdmin || profile.role === 'teacher'));

  const [subTab, setSubTab] = useState<'lectures' | 'library'>('library');
  const [queryText, setQueryText] = useState('');
  const [selectedLecture, setSelectedLecture] = useState<Lecture | null>(null);
  const [selectedBook, setSelectedBook] = useState<LibraryItem | null>(null);
  const [showBookPreview, setShowBookPreview] = useState(true);
  const [showLecturePreview, setShowLecturePreview] = useState(true);

  // Upload studio state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadMode, setUploadMode] = useState<'book' | 'lesson'>('book');
  const [sourceMode, setSourceMode] = useState<'file' | 'link'>('file');
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [storageHelpVisible, setStorageHelpVisible] = useState(false);
  const [copiedRules, setCopiedRules] = useState(false);

  // Delete confirmation state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Book / Notes PDF form
  const [bookFormat, setBookFormat] = useState<LibraryItem['format']>('pdf');
  const [bookStage, setBookStage] = useState<AcademicStage>('high');
  const [bookTitle, setBookTitle] = useState('');
  const [bookAuthor, setBookAuthor] = useState('');
  const [bookCategory, setBookCategory] = useState('');
  const [bookPages, setBookPages] = useState(40);
  const [bookSummary, setBookSummary] = useState('');
  const [bookUrl, setBookUrl] = useState('');
  const [bookFile, setBookFile] = useState<File | null>(null);
  const bookFileInputRef = useRef<HTMLInputElement>(null);

  // Lesson / Lecture form
  const [lecStage, setLecStage] = useState<AcademicStage>('high');
  const [lecGrade, setLecGrade] = useState<string>(STAGE_GRADES.high[2]);
  const [lecYear, setLecYear] = useState<string>(ACADEMIC_YEARS[0]);
  const [lecCourseId, setLecCourseId] = useState('');
  const [lecTitle, setLecTitle] = useState('');
  const [lecSubject, setLecSubject] = useState('');
  const [lecDuration, setLecDuration] = useState(40);
  const [lecSummary, setLecSummary] = useState('');
  const [lecUrl, setLecUrl] = useState('');
  const [lecAttachmentName, setLecAttachmentName] = useState('');
  const [lecFile, setLecFile] = useState<File | null>(null);
  const lecFileInputRef = useRef<HTMLInputElement>(null);

  const formatLabel = (fmt: LibraryItem['format']) => {
    switch (fmt) {
      case 'pdf':
        return tr('كتاب PDF', 'PDF Book');
      case 'epub':
        return tr('كتاب تفاعلي EPUB', 'Interactive EPUB');
      case 'notes':
        return tr('ملخص ومذكرات', 'Notes & Summaries');
      case 'interactive':
        return tr('دليل تجارب تفاعلي', 'Interactive Lab Guide');
    }
  };

  const filteredLectures = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return lectures.filter((l) => {
      const stageMatch = stageFilter === 'all' || l.stage === stageFilter;
      const gradeMatch = matchesStudentGrade(l.gradeLevel, gradeFilter);
      const textMatch =
        !q ||
        l.title.toLowerCase().includes(q) ||
        l.subject.toLowerCase().includes(q) ||
        l.teacherName.toLowerCase().includes(q);
      return stageMatch && gradeMatch && textMatch;
    });
  }, [lectures, stageFilter, gradeFilter, queryText]);

  const filteredBooks = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return libraryItems.filter((b) => {
      const stageMatch = stageFilter === 'all' || b.stage === stageFilter;
      const textMatch =
        !q ||
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q);
      return stageMatch && textMatch;
    });
  }, [libraryItems, stageFilter, queryText]);

  const activeLecture = selectedLecture && filteredLectures.some((l) => l.id === selectedLecture.id)
    ? selectedLecture
    : filteredLectures[0] || null;
  const activeBook = selectedBook && filteredBooks.some((b) => b.id === selectedBook.id)
    ? selectedBook
    : filteredBooks[0] || null;

  const openUploadPanel = (mode: 'book' | 'lesson') => {
    setUploadMode(mode);
    setSourceMode('file');
    setErrorMsg(null);
    setStatusMsg(null);
    setStorageHelpVisible(false);
    setUploadOpen(true);
  };

  const validateSelectedFile = (file: File | null, allowEpub: boolean): File | null => {
    if (!file) return null;
    const lower = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
    const isEpub = allowEpub && (file.type === 'application/epub+zip' || lower.endsWith('.epub'));
    if (!isPdf && !isEpub) {
      setErrorMsg(
        allowEpub
          ? tr(
              'يرجى اختيار ملف بصيغة PDF أو EPUB فقط.',
              'Please choose a PDF or EPUB file only.',
            )
          : tr('يرجى اختيار ملف درس بصيغة PDF فقط.', 'Please choose a PDF file only.'),
      );
      return null;
    }
    if (file.size > MAX_PDF_SIZE_BYTES) {
      setErrorMsg(
        tr(
          'حجم الملف أكبر من الحد المسموح (25 ميجابايت). يرجى ضغط الملف أو استخدام رابط Google Drive.',
          'File exceeds the 25 MB limit. Compress the file or use a Google Drive link instead.',
        ),
      );
      return null;
    }
    setErrorMsg(null);
    return file;
  };

  const handleBookFilePick = (file: File | null) => {
    const valid = validateSelectedFile(file, true);
    if (!valid) return;
    setBookFile(valid);
    if (valid.name.toLowerCase().endsWith('.epub')) {
      setBookFormat('epub');
    } else if (bookFormat === 'epub') {
      setBookFormat('pdf');
    }
    if (!bookTitle.trim()) {
      setBookTitle(valid.name.replace(/\.(pdf|epub)$/i, '').replace(/[_-]+/g, ' ').slice(0, 120));
    }
  };

  const handleLectureFilePick = (file: File | null) => {
    const valid = validateSelectedFile(file, false);
    if (!valid) return;
    setLecFile(valid);
    setLecAttachmentName(valid.name.slice(0, 120));
    if (!lecTitle.trim()) {
      setLecTitle(valid.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').slice(0, 120));
    }
  };

  const handleUploadError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === 'INVALID_TYPE') {
      setErrorMsg(
        tr('صيغة الملف غير مدعومة. استخدم PDF أو EPUB.', 'Unsupported file format. Use PDF or EPUB.'),
      );
    } else if (msg === 'FILE_TOO_LARGE') {
      setErrorMsg(
        tr(
          'حجم الملف يتجاوز 25 ميجابايت. استخدم رابط Google Drive للملفات الكبيرة.',
          'File exceeds 25 MB. Use a Google Drive link for larger files.',
        ),
      );
    } else if (isStorageSetupError(err)) {
      setStorageHelpVisible(true);
      setErrorMsg(
        tr(
          'تعذر رفع الملف مباشرة لأن قواعد Firebase Storage غير مفعّلة بعد على المشروع. يمكنك نسخ القواعد أدناه وتفعيلها في Firebase Console، أو التبديل فوراً إلى خيار «رابط خارجي (Google Drive / PDF مباشر)».',
          'Direct file upload could not complete because Firebase Storage rules are not enabled yet on this project. You can enable them in Firebase Console using the snippet below, or switch immediately to the "External Link" option.',
        ),
      );
    } else {
      setErrorMsg(
        tr(`حدث خطأ أثناء الحفظ: ${msg}`, `An error occurred while saving: ${msg}`),
      );
    }
  };

  const handlePublishBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile || !canManage) return;

    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setStorageHelpVisible(false);
    setUploadProgress(null);

    try {
      let finalUrl = bookUrl.trim();
      if (sourceMode === 'file') {
        if (!bookFile) {
          setErrorMsg(
            tr(
              'اختر ملف PDF أو EPUB من جهازك أولاً، أو بدّل إلى خيار الرابط الخارجي.',
              'Select a PDF or EPUB file from your device first, or switch to the External Link option.',
            ),
          );
          setBusy(false);
          return;
        }
        const folder = bookFormat === 'notes' ? 'notes' : 'books';
        const uploaded = await uploadDocumentToStorage(bookFile, folder, setUploadProgress);
        finalUrl = uploaded.url;
      } else if (finalUrl && !/^https?:\/\//i.test(finalUrl)) {
        setErrorMsg(
          tr(
            'يرجى إدخال رابط يبدأ بـ https:// أو http://',
            'Please enter a valid URL starting with https:// or http://',
          ),
        );
        setBusy(false);
        return;
      }

      if (finalUrl.length > VALIDATION_LIMITS.URL_MAX) {
        setErrorMsg(
          tr(
            'الرابط طويل جداً (الحد الأقصى 400 حرف). استخدم رابطاً مختصراً أو رابط Google Drive القياسي.',
            'The URL is too long (max 400 characters). Please use a shorter link or standard Google Drive URL.',
          ),
        );
        setBusy(false);
        return;
      }

      await addDoc(collection(db, 'library_items'), {
        title: clampText(bookTitle, VALIDATION_LIMITS.TITLE_MAX),
        author: clampText(bookAuthor || profile.displayName, 100),
        category: clampText(bookCategory || tr('مناهج عامة', 'General Curriculum'), 60),
        stage: bookStage,
        format: bookFormat,
        pages: Math.min(5000, Math.max(1, Number(bookPages) || 1)),
        summary: clampText(bookSummary, 1000),
        ...(finalUrl ? { resourceUrl: clampText(finalUrl, VALIDATION_LIMITS.URL_MAX) } : {}),
        uploadedBy: user.uid,
        isPublished: true,
        createdAt: serverTimestamp(),
      });

      setBookTitle('');
      setBookAuthor('');
      setBookCategory('');
      setBookPages(40);
      setBookSummary('');
      setBookUrl('');
      setBookFile(null);
      if (bookFileInputRef.current) bookFileInputRef.current.value = '';
      setUploadProgress(null);
      setSubTab('library');
      setShowBookPreview(true);
      setStatusMsg(
        tr(
          'تم رفع ونشر الكتاب / المذكرة في المكتبة الإلكترونية بنجاح.',
          'Book / notes published to the Digital Library successfully.',
        ),
      );
      if (onRefresh) await onRefresh();
    } catch (err) {
      handleUploadError(err);
    } finally {
      setBusy(false);
    }
  };

  const handlePublishLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile || !canManage) return;

    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setStorageHelpVisible(false);
    setUploadProgress(null);

    const chosenCourse = courses.find((c) => c.id === lecCourseId);

    try {
      let finalUrl = lecUrl.trim();
      let finalAttachmentName = lecAttachmentName.trim();

      if (sourceMode === 'file') {
        if (!lecFile) {
          setErrorMsg(
            tr(
              'اختر ملف الدرس بصيغة PDF من جهازك أولاً، أو بدّل إلى خيار الرابط الخارجي.',
              'Select a lesson PDF from your device first, or switch to the External Link option.',
            ),
          );
          setBusy(false);
          return;
        }
        const uploaded = await uploadDocumentToStorage(lecFile, 'lessons', setUploadProgress);
        finalUrl = uploaded.url;
        if (!finalAttachmentName) finalAttachmentName = uploaded.fileName;
      } else if (finalUrl && !/^https?:\/\//i.test(finalUrl)) {
        setErrorMsg(
          tr(
            'يرجى إدخال رابط يبدأ بـ https:// أو http://',
            'Please enter a valid URL starting with https:// or http://',
          ),
        );
        setBusy(false);
        return;
      }

      if (finalUrl.length > VALIDATION_LIMITS.URL_MAX) {
        setErrorMsg(
          tr(
            'الرابط طويل جداً (الحد الأقصى 400 حرف). استخدم رابطاً مختصراً أو رابط Google Drive القياسي.',
            'The URL is too long (max 400 characters). Please use a shorter link or standard Google Drive URL.',
          ),
        );
        setBusy(false);
        return;
      }

      await addDoc(collection(db, 'lectures'), {
        title: clampText(lecTitle, VALIDATION_LIMITS.TITLE_MAX),
        subject: clampText(lecSubject || chosenCourse?.title || '', VALIDATION_LIMITS.NAME_MAX),
        ...(chosenCourse
          ? {
              courseId: chosenCourse.id,
              courseTitle: clampText(chosenCourse.title, VALIDATION_LIMITS.TITLE_MAX),
            }
          : {}),
        stage: lecStage,
        gradeLevel: clampText(lecGrade, 60),
        academicYear: clampText(lecYear, 32),
        description: clampText(lecSummary, VALIDATION_LIMITS.DESC_MAX),
        teacherId: user.uid,
        teacherName: clampText(profile.displayName, VALIDATION_LIMITS.NAME_MAX),
        ...(finalUrl ? { videoUrl: clampText(finalUrl, VALIDATION_LIMITS.URL_MAX) } : {}),
        ...(finalAttachmentName ? { attachmentName: clampText(finalAttachmentName, 120) } : {}),
        durationMinutes: Math.min(600, Math.max(1, Number(lecDuration) || 30)),
        isPublished: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setLecTitle('');
      setLecSubject('');
      setLecCourseId('');
      setLecDuration(40);
      setLecSummary('');
      setLecUrl('');
      setLecAttachmentName('');
      setLecFile(null);
      if (lecFileInputRef.current) lecFileInputRef.current.value = '';
      setUploadProgress(null);
      setSubTab('lectures');
      setShowLecturePreview(true);
      setStatusMsg(
        tr(
          'تم رفع ونشر الدرس / المحاضرة بنجاح وأصبح متاحاً للطلاب.',
          'Lesson / lecture published successfully and is now available to students.',
        ),
      );
      if (onRefresh) await onRefresh();
    } catch (err) {
      handleUploadError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteBook = async (book: LibraryItem) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await deleteDoc(doc(db, 'library_items', book.id));
      setConfirmDeleteId(null);
      if (selectedBook?.id === book.id) setSelectedBook(null);
      setStatusMsg(tr('تم حذف المرجع من المكتبة بنجاح.', 'Resource deleted from library.'));
      if (onRefresh) await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `library_items/${book.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteLecture = async (lecture: Lecture) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await deleteDoc(doc(db, 'lectures', lecture.id));
      setConfirmDeleteId(null);
      if (selectedLecture?.id === lecture.id) setSelectedLecture(null);
      setStatusMsg(tr('تم حذف الدرس / المحاضرة بنجاح.', 'Lesson / lecture deleted.'));
      if (onRefresh) await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `lectures/${lecture.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleCopyRules = async () => {
    try {
      await navigator.clipboard.writeText(STORAGE_RULES_SNIPPET);
      setCopiedRules(true);
      window.setTimeout(() => setCopiedRules(false), 2000);
    } catch {
      setCopiedRules(false);
    }
  };

  const activeBookEmbedUrl = activeBook?.resourceUrl ? getPdfEmbedUrl(activeBook.resourceUrl) : null;
  const activeBookDownloadUrl = activeBook?.resourceUrl
    ? getPdfDownloadUrl(activeBook.resourceUrl)
    : null;
  const activeBookIsPdf = activeBook
    ? isPdfLikeUrl(activeBook.resourceUrl, activeBook.format === 'pdf' ? 'book.pdf' : undefined) ||
      (activeBook.format === 'pdf' && Boolean(activeBook.resourceUrl)) ||
      (activeBook.format === 'notes' && Boolean(activeBook.resourceUrl))
    : false;

  const activeLectureVideoEmbed = activeLecture?.videoUrl
    ? getVideoEmbedUrl(activeLecture.videoUrl)
    : null;
  const activeLectureIsPdf = activeLecture
    ? !activeLectureVideoEmbed &&
      isPdfLikeUrl(activeLecture.videoUrl, activeLecture.attachmentName)
    : false;
  const activeLecturePdfEmbed =
    activeLectureIsPdf && activeLecture?.videoUrl ? getPdfEmbedUrl(activeLecture.videoUrl) : null;
  const activeLectureDownloadUrl = activeLecture?.videoUrl
    ? getPdfDownloadUrl(activeLecture.videoUrl)
    : null;

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
              <button
                type="button"
                onClick={() => setSubTab('library')}
                className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  subTab === 'library'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tr('المكتبة الإلكترونية', 'Digital Library')} ({filteredBooks.length})
              </button>
              <button
                type="button"
                onClick={() => setSubTab('lectures')}
                className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  subTab === 'lectures'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tr('المحاضرات والدروس', 'Lectures & Lessons')} ({filteredLectures.length})
              </button>
            </div>

            {canManage ? (
              <button
                type="button"
                onClick={() => {
                  if (uploadOpen) {
                    setUploadOpen(false);
                  } else {
                    openUploadPanel(subTab === 'library' ? 'book' : 'lesson');
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors whitespace-nowrap shrink-0"
              >
                {uploadOpen ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                {uploadOpen
                  ? tr('إغلاق نموذج الرفع', 'Close Upload Form')
                  : tr('رفع كتاب / مذكرة PDF أو درس', 'Upload PDF Book, Notes, or Lesson')}
              </button>
            ) : !user ? (
              <button
                type="button"
                onClick={() => (onOpenLogin ? onOpenLogin() : signInWithGoogle())}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 transition-colors whitespace-nowrap shrink-0"
              >
                <UploadCloud className="w-4 h-4" />
                {tr('دخول الإدارة/المعلم لرفع PDF', 'Admin/Teacher Login to Upload PDF')}
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 sm:w-64">
              <Search
                className={`w-4 h-4 text-slate-400 absolute ${isEn ? 'left-3' : 'right-3'} top-1/2 -translate-y-1/2 pointer-events-none`}
              />
              <input
                type="text"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder={tr(
                  'ابحث بالعنوان أو المادة أو المؤلف...',
                  'Search by title, subject, or author...',
                )}
                className={`w-full ${isEn ? 'pl-9 pr-3' : 'pr-9 pl-3'} py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600`}
              />
            </div>
            <select
              value={stageFilter}
              onChange={(e) => {
                setStageFilter(e.target.value as StageFilter);
                if (setGradeFilter) setGradeFilter('all');
              }}
              aria-label={tr('تصفية حسب المرحلة الدراسية', 'Filter by academic stage')}
              className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-sky-600"
            >
              {STAGE_KEYS.map((key) => (
                <option key={key} value={key}>
                  {stageLabel(key)}
                </option>
              ))}
            </select>
            {setGradeFilter && stageFilter !== 'all' && (
              <select
                value={gradeFilter}
                onChange={(e) => setGradeFilter(e.target.value)}
                aria-label={tr('تصفية حسب الصف الدراسي', 'Filter by grade level')}
                className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-sky-600"
              >
                <option value="all">{tr('كل صفوف المرحلة', 'All grades in stage')}</option>
                {STAGE_GRADES[stageFilter as AcademicStage].map((g) => (
                  <option key={g} value={g}>
                    {gradeLabel(g)}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      </div>

      {/* Feedback messages */}
      {statusMsg && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-sm text-emerald-900 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
            <span>{statusMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="text-emerald-700 hover:text-emerald-900"
            aria-label={tr('إغلاق التنبيه', 'Dismiss notice')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-950 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-amber-700 hover:text-amber-950"
              aria-label={tr('إغلاق الخطأ', 'Dismiss error')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {storageHelpVisible && (
            <div className="bg-white border border-amber-200 rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-900">
                  {tr(
                    'خيار سريع: بدّل لرفع رابط Google Drive أو فعّل قواعد Firebase Storage:',
                    'Quick option: switch to Google Drive link or enable Firebase Storage rules:',
                  )}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSourceMode('link');
                      setStorageHelpVisible(false);
                      setErrorMsg(null);
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-sky-700 rounded-md hover:bg-sky-800"
                  >
                    {tr('التبديل للرابط الخارجي الآن', 'Switch to External Link')}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyRules}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedRules ? tr('تم النسخ!', 'Copied!') : tr('نسخ القواعد', 'Copy Rules')}
                  </button>
                </div>
              </div>
              <pre
                dir="ltr"
                className="text-[11px] leading-relaxed bg-slate-900 text-slate-100 rounded-lg p-3 overflow-x-auto"
              >
                {STORAGE_RULES_SNIPPET}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Upload Studio Panel */}
      {canManage && uploadOpen && (
        <div className="bg-white border border-sky-200 rounded-xl p-6 space-y-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-lg font-bold text-slate-900 font-display">
                {tr(
                  'استوديو رفع الكتب والمذكرات والدروس (PDF)',
                  'PDF Books, Notes & Lessons Upload Studio',
                )}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                {tr(
                  'ارفع ملف PDF مباشرة من جهازك (حتى 25 ميجابايت) أو ألصق رابط Google Drive / رابط PDF مباشر للمعاينة الفورية داخل المنصة.',
                  'Upload a PDF directly from your device (up to 25 MB) or paste a Google Drive / direct PDF link for instant in-app viewing.',
                )}
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setUploadMode('book');
                  setErrorMsg(null);
                  setStorageHelpVisible(false);
                }}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  uploadMode === 'book'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tr('كتاب / مذكرة PDF', 'PDF Book / Notes')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setUploadMode('lesson');
                  setErrorMsg(null);
                  setStorageHelpVisible(false);
                }}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  uploadMode === 'lesson'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tr('درس / محاضرة', 'Lesson / Lecture')}
              </button>
            </div>
          </div>

          {/* Source Method Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-600">
              {tr('طريقة إرفاق الملف:', 'Attachment method:')}
            </span>
            <button
              type="button"
              onClick={() => {
                setSourceMode('file');
                setErrorMsg(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                sourceMode === 'file'
                  ? 'bg-sky-50 text-sky-800 border-sky-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
              }`}
            >
              <FileUp className="w-3.5 h-3.5" />
              {tr('رفع ملف من الجهاز (PDF)', 'Upload File (PDF)')}
            </button>
            <button
              type="button"
              onClick={() => {
                setSourceMode('link');
                setErrorMsg(null);
                setStorageHelpVisible(false);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                sourceMode === 'link'
                  ? 'bg-sky-50 text-sky-800 border-sky-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              {tr('رابط خارجي (Drive / PDF / YouTube)', 'External Link (Drive / PDF / YouTube)')}
            </button>
          </div>

          {uploadMode === 'book' ? (
            <form onSubmit={handlePublishBook} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <select
                  value={bookFormat}
                  onChange={(e) => setBookFormat(e.target.value as LibraryItem['format'])}
                  aria-label={tr('نوع المرجع', 'Resource type')}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="pdf">{tr('كتاب PDF', 'PDF Book')}</option>
                  <option value="notes">{tr('ملخص ومذكرات PDF', 'Notes & Summaries (PDF)')}</option>
                  <option value="epub">{tr('كتاب تفاعلي EPUB', 'Interactive EPUB')}</option>
                  <option value="interactive">
                    {tr('دليل تجارب تفاعلي', 'Interactive Lab Guide')}
                  </option>
                </select>

                <select
                  value={bookStage}
                  onChange={(e) => setBookStage(e.target.value as AcademicStage)}
                  aria-label={tr('المرحلة الدراسية', 'Academic stage')}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="primary">{stageLabel('primary')}</option>
                  <option value="middle">{stageLabel('middle')}</option>
                  <option value="high">{stageLabel('high')}</option>
                  <option value="university">{stageLabel('university')}</option>
                </select>

                <input
                  type="number"
                  min={1}
                  max={5000}
                  value={bookPages}
                  onChange={(e) => setBookPages(Number(e.target.value))}
                  placeholder={tr('عدد الصفحات', 'Page count')}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={VALIDATION_LIMITS.TITLE_MAX}
                  value={bookTitle}
                  onChange={(e) => setBookTitle(e.target.value)}
                  placeholder={tr('عنوان الكتاب أو المذكرة *', 'Book or notes title *')}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={bookAuthor}
                  onChange={(e) => setBookAuthor(e.target.value)}
                  placeholder={tr('المؤلف أو المعلم *', 'Author or teacher *')}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={bookCategory}
                  onChange={(e) => setBookCategory(e.target.value)}
                  placeholder={tr('التصنيف / المادة (مثال: الفيزياء) *', 'Category / subject *')}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>

              {sourceMode === 'file' ? (
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const dropped = e.dataTransfer.files?.[0] || null;
                    handleBookFilePick(dropped);
                  }}
                  className="border-2 border-dashed border-sky-200 bg-sky-50/40 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3">
                    <FileText className="w-6 h-6 text-sky-700 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-slate-900">
                        {bookFile
                          ? `${bookFile.name} (${formatFileSize(bookFile.size)})`
                          : tr(
                              'اسحب ملف PDF أو EPUB هنا أو اضغط لاختياره من جهازك',
                              'Drag a PDF or EPUB file here or click to browse',
                            )}
                      </p>
                      <p className="text-xs text-slate-500">
                        {tr(
                          'الصيغ المقبولة: PDF, EPUB · الحد الأقصى 25 ميجابايت',
                          'Accepted formats: PDF, EPUB · Max size 25 MB',
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      ref={bookFileInputRef}
                      type="file"
                      accept="application/pdf,.pdf,application/epub+zip,.epub"
                      className="hidden"
                      onChange={(e) => handleBookFilePick(e.target.files?.[0] || null)}
                    />
                    <button
                      type="button"
                      onClick={() => bookFileInputRef.current?.click()}
                      className="px-4 py-2 text-xs font-semibold text-sky-800 bg-white border border-sky-300 rounded-lg hover:bg-sky-50"
                    >
                      {bookFile
                        ? tr('تغيير الملف', 'Change File')
                        : tr('اختيار ملف', 'Choose File')}
                    </button>
                    {bookFile && (
                      <button
                        type="button"
                        onClick={() => {
                          setBookFile(null);
                          if (bookFileInputRef.current) bookFileInputRef.current.value = '';
                        }}
                        className="p-2 text-slate-500 hover:text-red-700"
                        aria-label={tr('إزالة الملف', 'Remove file')}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <input
                    type="url"
                    dir="ltr"
                    value={bookUrl}
                    onChange={(e) => setBookUrl(e.target.value)}
                    placeholder="https://drive.google.com/file/d/.../view  or  https://.../book.pdf"
                    className={`w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg ${isEn ? 'text-left' : 'text-right'}`}
                  />
                  <p className="text-xs text-slate-500">
                    {tr(
                      'عند استخدام Google Drive، اجعل المشاركة «أي شخص لديه الرابط» وسيتحول تلقائياً لقارئ PDF مدمج داخل المنصة.',
                      'When using Google Drive, set sharing to "Anyone with the link" and it will automatically embed in the built-in PDF reader.',
                    )}
                  </p>
                </div>
              )}

              <textarea
                rows={3}
                required
                minLength={5}
                maxLength={1000}
                value={bookSummary}
                onChange={(e) => setBookSummary(e.target.value)}
                placeholder={tr(
                  'ملخص محتوى الكتاب أو المذكرة والفصول الرئيسية *',
                  'Brief summary of the book or notes and key chapters *',
                )}
                className="w-full p-3 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />

              {uploadProgress !== null && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-medium text-sky-800">
                    <span>{tr('جاري رفع الملف...', 'Uploading file...')}</span>
                    <span className="font-mono-nums">{uploadProgress}%</span>
                  </div>
                  <progress
                    value={uploadProgress}
                    max={100}
                    className="w-full h-2 rounded-full overflow-hidden accent-sky-700"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors disabled:opacity-60"
                >
                  <UploadCloud className="w-4 h-4" />
                  {busy
                    ? tr('جاري الرفع والنشر...', 'Uploading & Publishing...')
                    : tr('نشر في المكتبة الإلكترونية', 'Publish to Digital Library')}
                </button>
                <button
                  type="button"
                  onClick={() => setUploadOpen(false)}
                  className="px-4 py-2.5 text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  {tr('إلغاء', 'Cancel')}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handlePublishLesson} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <select
                  value={lecStage}
                  onChange={(e) => {
                    const nextStage = e.target.value as AcademicStage;
                    setLecStage(nextStage);
                    setLecGrade(STAGE_GRADES[nextStage][0]);
                    setLecCourseId('');
                  }}
                  aria-label={tr('المرحلة الدراسية للدرس', 'Lesson stage')}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="primary">{stageLabel('primary')}</option>
                  <option value="middle">{stageLabel('middle')}</option>
                  <option value="high">{stageLabel('high')}</option>
                  <option value="university">{stageLabel('university')}</option>
                </select>

                <select
                  value={lecGrade}
                  onChange={(e) => {
                    setLecGrade(e.target.value);
                    setLecCourseId('');
                  }}
                  aria-label={tr('الصف الدراسي للدرس', 'Lesson grade')}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="كل الصفوف">{tr('كل صفوف المرحلة', 'All grades in stage')}</option>
                  {STAGE_GRADES[lecStage].map((g) => (
                    <option key={g} value={g}>
                      {gradeLabel(g)}
                    </option>
                  ))}
                </select>

                <select
                  value={lecYear}
                  onChange={(e) => setLecYear(e.target.value)}
                  aria-label={tr('العام الدراسي', 'Academic year')}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                >
                  {ACADEMIC_YEARS.map((y) => (
                    <option key={y} value={y}>
                      {tr('العام الدراسي', 'Academic Year')} {y}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={VALIDATION_LIMITS.TITLE_MAX}
                  value={lecTitle}
                  onChange={(e) => setLecTitle(e.target.value)}
                  placeholder={tr('عنوان الدرس أو المحاضرة *', 'Lesson or lecture title *')}
                  className="md:col-span-2 p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={VALIDATION_LIMITS.NAME_MAX}
                  value={lecSubject}
                  onChange={(e) => setLecSubject(e.target.value)}
                  placeholder={tr('المادة الدراسية *', 'Subject *')}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
                <input
                  type="number"
                  min={1}
                  max={600}
                  value={lecDuration}
                  onChange={(e) => setLecDuration(Number(e.target.value))}
                  placeholder={tr('المدة (دقيقة)', 'Duration (min)')}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                />
              </div>

              {courses.length > 0 && (
                <select
                  value={lecCourseId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setLecCourseId(nextId);
                    const found = courses.find((c) => c.id === nextId);
                    if (found && !lecSubject.trim()) setLecSubject(found.title);
                  }}
                  aria-label={tr('ربط الدرس بمقرر', 'Link lesson to course')}
                  className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="">
                    {tr('ربط بمقرر دراسي (اختياري)', 'Link to a course (optional)')}
                  </option>
                  {courses
                    .filter(
                      (c) =>
                        c.isActive &&
                        c.stage === lecStage &&
                        (lecGrade === 'كل الصفوف' || c.gradeLevel === lecGrade),
                    )
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title} ({c.code}) — {c.teacherName}
                      </option>
                    ))}
                </select>
              )}

              {sourceMode === 'file' ? (
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const dropped = e.dataTransfer.files?.[0] || null;
                    handleLectureFilePick(dropped);
                  }}
                  className="border-2 border-dashed border-sky-200 bg-sky-50/40 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3">
                    <FileText className="w-6 h-6 text-sky-700 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-slate-900">
                        {lecFile
                          ? `${lecFile.name} (${formatFileSize(lecFile.size)})`
                          : tr(
                              'اسحب ملف الدرس PDF هنا أو اضغط لاختياره من جهازك',
                              'Drag a lesson PDF here or click to browse',
                            )}
                      </p>
                      <p className="text-xs text-slate-500">
                        {tr(
                          'يُعرض ملف الدرس PDF مباشرة للطلاب داخل قاعة المحاضرات مع زر التحميل.',
                          'The lesson PDF displays directly inside the lecture hall with a download button.',
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      ref={lecFileInputRef}
                      type="file"
                      accept="application/pdf,.pdf"
                      className="hidden"
                      onChange={(e) => handleLectureFilePick(e.target.files?.[0] || null)}
                    />
                    <button
                      type="button"
                      onClick={() => lecFileInputRef.current?.click()}
                      className="px-4 py-2 text-xs font-semibold text-sky-800 bg-white border border-sky-300 rounded-lg hover:bg-sky-50"
                    >
                      {lecFile
                        ? tr('تغيير الملف', 'Change File')
                        : tr('اختيار PDF', 'Choose PDF')}
                    </button>
                    {lecFile && (
                      <button
                        type="button"
                        onClick={() => {
                          setLecFile(null);
                          if (lecFileInputRef.current) lecFileInputRef.current.value = '';
                        }}
                        className="p-2 text-slate-500 hover:text-red-700"
                        aria-label={tr('إزالة الملف', 'Remove file')}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <input
                    type="url"
                    dir="ltr"
                    value={lecUrl}
                    onChange={(e) => setLecUrl(e.target.value)}
                    placeholder="https://drive.google.com/...  or  https://youtu.be/..."
                    className={`md:col-span-2 p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg ${isEn ? 'text-left' : 'text-right'}`}
                  />
                  <input
                    type="text"
                    maxLength={120}
                    value={lecAttachmentName}
                    onChange={(e) => setLecAttachmentName(e.target.value)}
                    placeholder={tr(
                      'اسم المذكرة (مثال: الدرس_1.pdf)',
                      'Attachment label (e.g. lesson_1.pdf)',
                    )}
                    className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
              )}

              <textarea
                rows={3}
                required
                minLength={5}
                maxLength={VALIDATION_LIMITS.DESC_MAX}
                value={lecSummary}
                onChange={(e) => setLecSummary(e.target.value)}
                placeholder={tr(
                  'ملخص الدرس وأهداف التعلم للطلاب *',
                  'Lesson summary and learning objectives *',
                )}
                className="w-full p-3 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />

              {uploadProgress !== null && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-medium text-sky-800">
                    <span>{tr('جاري رفع الدرس...', 'Uploading lesson...')}</span>
                    <span className="font-mono-nums">{uploadProgress}%</span>
                  </div>
                  <progress
                    value={uploadProgress}
                    max={100}
                    className="w-full h-2 rounded-full overflow-hidden accent-sky-700"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors disabled:opacity-60"
                >
                  <UploadCloud className="w-4 h-4" />
                  {busy
                    ? tr('جاري الرفع والنشر...', 'Uploading & Publishing...')
                    : tr('نشر الدرس / المحاضرة', 'Publish Lesson / Lecture')}
                </button>
                <button
                  type="button"
                  onClick={() => setUploadOpen(false)}
                  className="px-4 py-2.5 text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  {tr('إلغاء', 'Cancel')}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Main Content */}
      {subTab === 'lectures' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Active Lecture Viewer */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {activeLecture && activeLectureVideoEmbed ? (
              <div className="aspect-video bg-slate-950">
                <iframe
                  src={activeLectureVideoEmbed}
                  title={activeLecture.title}
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            ) : activeLecture && activeLecturePdfEmbed && showLecturePreview ? (
              <div className="h-[460px] bg-slate-100 border-b border-slate-200">
                <iframe
                  src={activeLecturePdfEmbed}
                  title={activeLecture.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full border-0"
                />
              </div>
            ) : (
              <div className="aspect-video bg-slate-100 relative overflow-hidden">
                <img
                  src={PLATFORM_IMAGES.scienceLecture}
                  alt={tr('قاعة المحاضرات العلمية', 'Science Lecture Hall')}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-900/20 to-transparent flex items-end p-5">
                  <div className="text-white space-y-1">
                    <p className="text-xs text-slate-200">
                      {activeLecture
                        ? `${stageLabel(activeLecture.stage)} · ${activeLecture.subject}`
                        : tr('القاعة الرقمية', 'Digital Lecture Hall')}
                    </p>
                    <h3 className="text-lg font-bold font-display">
                      {activeLecture?.title ||
                        tr('اختر محاضرة للمعاينة', 'Select a lecture to preview')}
                    </h3>
                  </div>
                </div>
              </div>
            )}

            {activeLecture && (
              <div className="p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="text-lg font-bold text-slate-900 font-display">
                      {activeLecture.title}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>
                        {tr('المحاضر:', 'Lecturer:')} {activeLecture.teacherName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-nums">
                        {activeLecture.durationMinutes} {tr('دقيقة', 'min')}
                      </span>
                      {activeLecture.attachmentName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {tr('مرفق:', 'Attachment:')} {activeLecture.attachmentName}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {canManage &&
                    !activeLecture.id.startsWith('seed_') &&
                    (isAdmin || activeLecture.teacherId === user?.uid) && (
                      <div className="shrink-0">
                        {confirmDeleteId === activeLecture.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteLecture(activeLecture)}
                              className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 rounded hover:bg-red-700"
                            >
                              {tr('تأكيد الحذف', 'Confirm')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1 text-xs text-slate-600 bg-slate-100 rounded hover:bg-slate-200"
                            >
                              {tr('إلغاء', 'Cancel')}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(activeLecture.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {tr('حذف', 'Delete')}
                          </button>
                        )}
                      </div>
                    )}
                </div>

                <p className="text-sm text-slate-700 leading-relaxed">{activeLecture.description}</p>

                {activeLecture.videoUrl ? (
                  <div className="flex flex-wrap items-center gap-2.5">
                    {activeLecturePdfEmbed && (
                      <button
                        type="button"
                        onClick={() => setShowLecturePreview((v) => !v)}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors"
                      >
                        <Eye className="w-4 h-4" />
                        {showLecturePreview
                          ? tr('إخفاء معاينة PDF', 'Hide PDF Preview')
                          : tr('معاينة PDF داخل المنصة', 'Preview PDF Inline')}
                      </button>
                    )}
                    <a
                      href={activeLecture.videoUrl}
                      target="_blank"
                      rel="noreferrer"
                      className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors ${
                        activeLecturePdfEmbed
                          ? 'text-slate-800 bg-slate-100 hover:bg-slate-200'
                          : 'text-white bg-sky-700 hover:bg-sky-800'
                      }`}
                    >
                      {activeLecturePdfEmbed ? (
                        <ExternalLink className="w-4 h-4" />
                      ) : (
                        <Play className="w-4 h-4" />
                      )}
                      {activeLecturePdfEmbed
                        ? tr('فتح في نافذة جديدة', 'Open in New Tab')
                        : tr('فتح رابط المحاضرة', 'Open Lecture Link')}
                    </a>
                    {activeLectureDownloadUrl && activeLecturePdfEmbed && (
                      <a
                        href={activeLectureDownloadUrl}
                        target="_blank"
                        rel="noreferrer"
                        download={activeLecture.attachmentName || undefined}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 transition-colors"
                      >
                        <Download className="w-4 h-4" />
                        {tr('تحميل PDF', 'Download PDF')}
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-sky-700 shrink-0" />
                    <span>
                      {tr(
                        'ملف الدرس التفاعلي والمذكرة جاهزان للمطالعة ضمن هذا المساق الدراسي.',
                        'Interactive lesson notes and handout are ready to review within this course.',
                      )}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Lectures Grid */}
          <div className="lg:col-span-6 space-y-4">
            {filteredLectures.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
                <p className="text-base font-semibold text-slate-800">
                  {tr(
                    'لا توجد محاضرات مطابقة لخيارات التصفية',
                    'No lectures match the current filters',
                  )}
                </p>
                <p className="text-sm text-slate-500">
                  {tr(
                    'جرب تغيير المرحلة الدراسية أو مسح نص البحث، أو ارفع درساً جديداً بالأعلى.',
                    'Try changing the stage filter or clearing your search, or upload a new lesson above.',
                  )}
                </p>
              </div>
            ) : (
              filteredLectures.map((lecture) => {
                const isSelected = activeLecture?.id === lecture.id;
                const hasPdf = isPdfLikeUrl(lecture.videoUrl, lecture.attachmentName);
                const hasVideo = Boolean(getVideoEmbedUrl(lecture.videoUrl));
                return (
                  <button
                    key={lecture.id}
                    type="button"
                    onClick={() => {
                      setSelectedLecture(lecture);
                      setConfirmDeleteId(null);
                      setShowLecturePreview(true);
                    }}
                    className={`w-full ${isEn ? 'text-left' : 'text-right'} rounded-xl p-5 border transition-colors ${
                      isSelected
                        ? 'bg-sky-50/60 border-sky-600'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 mb-2">
                      <span>
                        {stageLabel(lecture.stage)}
                        {lecture.gradeLevel ? ` · ${gradeLabel(lecture.gradeLevel)}` : ''} ·{' '}
                        {lecture.subject}
                      </span>
                      <span className="inline-flex items-center gap-2 font-mono-nums">
                        {hasPdf && (
                          <span className="text-red-700 font-semibold">PDF</span>
                        )}
                        {hasVideo && (
                          <span className="text-sky-700 font-semibold">
                            {tr('فيديو', 'Video')}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          {lecture.durationMinutes} {tr('د', 'm')}
                        </span>
                      </span>
                    </div>
                    <h4 className="text-base font-bold text-slate-900 font-display">
                      {lecture.title}
                    </h4>
                    <p className="text-sm text-slate-600 mt-1.5 line-clamp-2">
                      {lecture.description}
                    </p>
                    <p className="text-xs text-slate-500 mt-3">
                      {tr('المعلم:', 'Teacher:')} {lecture.teacherName}
                      {lecture.attachmentName ? ` · ${lecture.attachmentName}` : ''}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Digital Library Reader Pane */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {activeBook && activeBookEmbedUrl && activeBookIsPdf && showBookPreview ? (
              <div className="h-[460px] bg-slate-100 border-b border-slate-200">
                <iframe
                  src={activeBookEmbedUrl}
                  title={activeBook.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full border-0"
                />
              </div>
            ) : (
              <div className="aspect-[4/3] overflow-hidden bg-slate-100">
                <img
                  src={PLATFORM_IMAGES.libraryArchive}
                  alt={tr('المكتبة الإلكترونية وقاعة المطالعة', 'Digital Library Reading Room')}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <div className="p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-lg font-bold text-slate-900 font-display">
                    {activeBook
                      ? activeBook.title
                      : tr('قاعة المطالعة الرقمية', 'Digital Reading Room')}
                  </h3>
                  {activeBook && (
                    <p className="text-xs text-slate-500">
                      {activeBook.author} · {stageLabel(activeBook.stage)} ·{' '}
                      {formatLabel(activeBook.format)} ·{' '}
                      <span className="font-mono-nums">
                        {activeBook.pages} {tr('صفحة', 'pages')}
                      </span>
                    </p>
                  )}
                </div>

                {activeBook &&
                  canManage &&
                  !activeBook.id.startsWith('seed_') &&
                  (isAdmin || activeBook.uploadedBy === user?.uid) && (
                    <div className="shrink-0">
                      {confirmDeleteId === activeBook.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDeleteBook(activeBook)}
                            className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 rounded hover:bg-red-700"
                          >
                            {tr('تأكيد الحذف', 'Confirm')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1 text-xs text-slate-600 bg-slate-100 rounded hover:bg-slate-200"
                          >
                            {tr('إلغاء', 'Cancel')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(activeBook.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {tr('حذف', 'Delete')}
                        </button>
                      )}
                    </div>
                  )}
              </div>

              {activeBook ? (
                <>
                  <p className="text-sm text-slate-700 leading-relaxed">{activeBook.summary}</p>
                  {activeBook.resourceUrl ? (
                    <div className="flex flex-wrap items-center gap-2.5">
                      {activeBookEmbedUrl && activeBookIsPdf && (
                        <button
                          type="button"
                          onClick={() => setShowBookPreview((v) => !v)}
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors"
                        >
                          <Eye className="w-4 h-4" />
                          {showBookPreview
                            ? tr('إخفاء المعاينة', 'Hide Preview')
                            : tr('قراءة PDF داخل المنصة', 'Read PDF Inline')}
                        </button>
                      )}
                      <a
                        href={activeBook.resourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors ${
                          activeBookEmbedUrl && activeBookIsPdf
                            ? 'text-slate-800 bg-slate-100 hover:bg-slate-200'
                            : 'text-white bg-sky-700 hover:bg-sky-800'
                        }`}
                      >
                        <BookOpen className="w-4 h-4" />
                        {tr('فتح المرجع', 'Open Resource')}
                      </a>
                      {activeBookDownloadUrl && (
                        <a
                          href={activeBookDownloadUrl}
                          target="_blank"
                          rel="noreferrer"
                          download
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 transition-colors"
                        >
                          <Download className="w-4 h-4" />
                          {tr('تحميل', 'Download')}
                        </a>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-emerald-700 font-medium">
                      {tr(
                        `متاح للمطالعة المباشرة لطلبة ${stageLabel(activeBook.stage)}`,
                        `Available for direct reading for ${stageLabel(activeBook.stage)} students`,
                      )}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-sm text-slate-600 leading-relaxed">
                  {tr(
                    'اختر أي كتاب أو مرجع من القائمة لعرض ملخصه وبيانات الفهرسة والفتح المباشر.',
                    'Select any book or reference from the list to view its summary, cataloging info, and direct access.',
                  )}
                </p>
              )}
            </div>
          </div>

          {/* Library Catalog Grid */}
          <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredBooks.length === 0 ? (
              <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-10 text-center">
                <p className="text-base font-semibold text-slate-800">
                  {tr(
                    'لا توجد مراجع مطابقة للبحث الحالي',
                    'No references match the current search',
                  )}
                </p>
              </div>
            ) : (
              filteredBooks.map((book) => {
                const isSelected = activeBook?.id === book.id;
                const hasFile = Boolean(book.resourceUrl);
                return (
                  <button
                    key={book.id}
                    type="button"
                    onClick={() => {
                      setSelectedBook(book);
                      setConfirmDeleteId(null);
                      setShowBookPreview(true);
                    }}
                    className={`${isEn ? 'text-left' : 'text-right'} rounded-xl p-5 border transition-colors flex flex-col justify-between ${
                      isSelected
                        ? 'bg-sky-50/60 border-sky-600'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                        <span>
                          {stageLabel(book.stage)} · {book.category}
                        </span>
                        <span
                          className={`font-semibold ${
                            book.format === 'pdf'
                              ? 'text-red-700'
                              : book.format === 'notes'
                                ? 'text-sky-700'
                                : 'text-slate-600'
                          }`}
                        >
                          {formatLabel(book.format)}
                        </span>
                      </div>
                      <h4 className="text-base font-bold text-slate-900 mt-1.5 font-display">
                        {book.title}
                      </h4>
                      <p className="text-sm text-slate-600 mt-2 line-clamp-3">{book.summary}</p>
                    </div>
                    <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                      <span className="truncate">{book.author}</span>
                      <span className="inline-flex items-center gap-2 font-mono-nums shrink-0">
                        {hasFile && (
                          <span className="text-emerald-700 font-semibold">
                            {tr('ملف متاح', 'File ready')}
                          </span>
                        )}
                        <span>
                          {book.pages} {tr('صفحة', 'pages')}
                        </span>
                      </span>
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
