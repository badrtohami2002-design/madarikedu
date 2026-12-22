import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  Headphones,
  Info,
  Mic,
  Pause,
  Play,
  Radio,
  Shield,
  Trash2,
  Tv,
  Upload,
  UserCog,
  Volume2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { OperationType, clampText, db, handleFirestoreError } from '../lib/firebase';
import { PLATFORM_IMAGES } from '../lib/seedCurriculum';
import {
  BroadcastChannel,
  ChannelSettings,
  StageFilter,
  UserProfile,
  VALIDATION_LIMITS,
} from '../types/platform';

interface BroadcastPortalProps {
  broadcasts: BroadcastChannel[];
  channelSettings: ChannelSettings | null;
  usersList: UserProfile[];
  stageFilter: StageFilter;
  onRefresh: () => Promise<void>;
}

function getEmbedVideoUrl(url: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  // YouTube watch / short / embed links
  const ytMatch = trimmed.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/,
  );
  if (ytMatch) {
    return `https://www.youtube.com/embed/${ytMatch[1]}`;
  }
  // Vimeo links
  const vimeoMatch = trimmed.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeoMatch) {
    return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
  }
  return null;
}

export function BroadcastPortal({
  broadcasts,
  channelSettings,
  usersList,
  stageFilter,
  onRefresh,
}: BroadcastPortalProps) {
  const { user, profile, isAdmin, signInWithGoogle } = useAuth();
  const { isEn, tr, stageLabel } = useLanguage();
  const isChannelManager = isAdmin || profile?.role === 'channel_manager';
  const canBroadcast = isChannelManager || profile?.role === 'teacher';

  const typeLabels: Record<BroadcastChannel['channelType'], string> = {
    tv: tr('محاضرة / قناة مرئية', 'Video Lecture / Channel'),
    radio: tr('إذاعة مدرسية', 'School Radio'),
    podcast: tr('بودكاست تعليمي', 'Educational Podcast'),
  };

  const [channelFilter, setChannelFilter] = useState<'all' | 'tv' | 'radio' | 'podcast'>('all');
  const [activeBroadcast, setActiveBroadcast] = useState<BroadcastChannel | null>(null);
  const [isPlayingRadio, setIsPlayingRadio] = useState(false);
  const [bars, setBars] = useState<number[]>([25, 55, 40, 70, 35, 65, 45, 50]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const oscRef = useRef<OscillatorNode | null>(null);

  // Studio upload, guide & management UI states
  const [studioPanel, setStudioPanel] = useState<'none' | 'upload' | 'manager' | 'guide'>('guide');
  const [guideTab, setGuideTab] = useState<'podcast' | 'tv' | 'radio'>('podcast');
  const [title, setTitle] = useState('');
  const [channelType, setChannelType] = useState<BroadcastChannel['channelType']>('tv');
  const [stage, setStage] = useState<StageFilter>('high');
  const [subject, setSubject] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [scheduleTime, setScheduleTime] = useState(
    tr('متاح للمشاهدة والاستماع', 'Available on demand'),
  );
  const [streamUrl, setStreamUrl] = useState('');
  const [mediaFileName, setMediaFileName] = useState('');
  const [localMediaPreviewUrl, setLocalMediaPreviewUrl] = useState<Record<string, string>>({});
  const [pendingLocalObjectUrl, setPendingLocalObjectUrl] = useState('');
  const [summary, setSummary] = useState('');
  const [isLive, setIsLive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Assign channel manager states
  const [selectedManagerUid, setSelectedManagerUid] = useState(
    channelSettings?.managerUid || '',
  );
  const [managerName, setManagerName] = useState(channelSettings?.managerName || '');
  const [managerTitle, setManagerTitle] = useState(
    channelSettings?.managerTitle || tr('مشرف البث والإذاعة المدرسية', 'Channel & Radio Supervisor'),
  );
  const [shiftNote, setShiftNote] = useState(channelSettings?.shiftNote || '');

  const visibleBroadcasts = broadcasts.filter((b) => {
    const typeOk = channelFilter === 'all' || b.channelType === channelFilter;
    const stageOk = stageFilter === 'all' || b.stage === 'all' || b.stage === stageFilter;
    return typeOk && stageOk;
  });

  const currentItem = activeBroadcast || visibleBroadcasts[0] || broadcasts[0] || null;
  const activeSessionPreviewUrl = currentItem ? localMediaPreviewUrl[currentItem.id] : '';
  const playableMediaUrl = activeSessionPreviewUrl || currentItem?.streamUrl || '';
  const embedVideoUrl = useMemo(
    () => (currentItem?.channelType === 'tv' && !activeSessionPreviewUrl ? getEmbedVideoUrl(playableMediaUrl) : null),
    [currentItem?.channelType, activeSessionPreviewUrl, playableMediaUrl],
  );

  useEffect(() => {
    if (!isPlayingRadio) return;
    const interval = setInterval(() => {
      setBars((prev) => prev.map(() => Math.floor(18 + Math.random() * 76)));
    }, 220);
    return () => clearInterval(interval);
  }, [isPlayingRadio]);

  useEffect(() => {
    return () => {
      if (oscRef.current) {
        try {
          oscRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const openUploadForType = (targetType: BroadcastChannel['channelType']) => {
    setChannelType(targetType);
    setGuideTab(targetType);
    if (targetType === 'radio') {
      setIsLive(true);
      setScheduleTime(tr('بث مباشر الآن / صباحياً 07:30', 'Live now / Daily 07:30 AM'));
    } else if (targetType === 'podcast') {
      setIsLive(false);
      setScheduleTime(tr('حلقة صوتية متاحة عند الطلب', 'On-demand audio episode'));
    } else {
      setIsLive(false);
      setScheduleTime(tr('محاضرة متاحة للمشاهدة', 'Available to watch'));
    }
    if (!user) {
      signInWithGoogle();
      return;
    }
    setStudioPanel('upload');
  };

  const toggleRadioAudio = () => {
    if (isPlayingRadio) {
      if (oscRef.current) {
        try {
          oscRef.current.stop();
        } catch {
          // ignore
        }
        oscRef.current = null;
      }
      setIsPlayingRadio(false);
      return;
    }

    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new Ctx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume();
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      gain.gain.setValueAtTime(0.018, ctx.currentTime);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      oscRef.current = osc;
      setIsPlayingRadio(true);
    } catch {
      setIsPlayingRadio(true);
    }
  };

  const handleLocalFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMediaFileName(file.name.slice(0, 140));
    const objUrl = URL.createObjectURL(file);
    setPendingLocalObjectUrl(objUrl);
  };

  const handlePublishBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile) {
      await signInWithGoogle();
      return;
    }
    if (!canBroadcast) return;

    setBusy(true);
    setNotice(null);
    try {
      const ref = await addDoc(collection(db, 'broadcasts'), {
        title: clampText(title, VALIDATION_LIMITS.TITLE_MAX),
        channelType,
        stage,
        ...(subject.trim() ? { subject: clampText(subject, VALIDATION_LIMITS.NAME_MAX) } : {}),
        hostName: clampText(profile.displayName, VALIDATION_LIMITS.NAME_MAX),
        scheduleTime: clampText(scheduleTime, 80),
        durationMinutes: Math.max(1, Math.min(600, Number(durationMinutes) || 30)),
        summary: clampText(summary, 800),
        ...(streamUrl.trim() ? { streamUrl: clampText(streamUrl, VALIDATION_LIMITS.URL_MAX) } : {}),
        ...(mediaFileName.trim() ? { mediaFileName: clampText(mediaFileName, 140) } : {}),
        isLive,
        isPublished: true,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });

      if (pendingLocalObjectUrl) {
        setLocalMediaPreviewUrl((prev) => ({ ...prev, [ref.id]: pendingLocalObjectUrl }));
        setPendingLocalObjectUrl('');
      }

      setTitle('');
      setSubject('');
      setStreamUrl('');
      setMediaFileName('');
      setSummary('');
      setIsLive(false);
      setNotice(
        tr(
          'تم نشر المحتوى في القناة والإذاعة بنجاح.',
          'Published successfully to the Channel & Radio.',
        ),
      );
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'broadcasts');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleLive = async (item: BroadcastChannel) => {
    if (!isChannelManager && item.createdBy !== user?.uid) return;
    try {
      await updateDoc(doc(db, 'broadcasts', item.id), {
        isLive: !item.isLive,
      });
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `broadcasts/${item.id}`);
    }
  };

  const handleDeleteBroadcast = async (item: BroadcastChannel) => {
    if (!isChannelManager && item.createdBy !== user?.uid) return;
    try {
      await deleteDoc(doc(db, 'broadcasts', item.id));
      if (activeBroadcast?.id === item.id) setActiveBroadcast(null);
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `broadcasts/${item.id}`);
    }
  };

  const handleAssignChannelManager = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    const chosen = usersList.find((u) => u.uid === selectedManagerUid);
    const resolvedName = managerName.trim() || chosen?.displayName || '';
    if (resolvedName.length < 2) return;

    setBusy(true);
    setNotice(null);
    try {
      if (chosen && chosen.role !== 'admin') {
        await updateDoc(doc(db, 'users', chosen.uid), {
          role: 'channel_manager',
          updatedAt: serverTimestamp(),
        });
      }

      await setDoc(doc(db, 'channel_settings', 'main'), {
        ...(selectedManagerUid ? { managerUid: selectedManagerUid } : {}),
        managerName: clampText(resolvedName, VALIDATION_LIMITS.NAME_MAX),
        managerTitle: clampText(managerTitle, VALIDATION_LIMITS.NAME_MAX),
        ...(shiftNote.trim() ? { shiftNote: clampText(shiftNote, 300) } : {}),
        isActive: true,
        assignedBy: user.uid,
        updatedAt: serverTimestamp(),
      });

      setNotice(
        tr(
          `تم تعيين ${resolvedName} موظفاً مسؤولاً عن إدارة القناة والإذاعة.`,
          `${resolvedName} has been assigned as the Channel & Radio Manager.`,
        ),
      );
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'channel_settings/main');
    } finally {
      setBusy(false);
    }
  };

  const renderTypeIcon = (type: BroadcastChannel['channelType']) => {
    if (type === 'tv') return <Tv className="w-4 h-4 text-sky-700 mt-1 shrink-0" />;
    if (type === 'podcast') return <Headphones className="w-4 h-4 text-emerald-700 mt-1 shrink-0" />;
    return <Mic className="w-4 h-4 text-amber-700 mt-1 shrink-0" />;
  };

  const guideContent: Record<
    'podcast' | 'tv' | 'radio',
    {
      title: string;
      subtitle: string;
      formats: string;
      buttonLabel: string;
      steps: { title: string; detail: string }[];
      tip: string;
    }
  > = {
    podcast: {
      title: tr('كيف أرفع بودكاست تعليمي؟', 'How to Upload an Educational Podcast'),
      subtitle: tr(
        'مناسب للحلقات الصوتية، مراجعات الامتحانات، والمناقشات التربوية المسجلة.',
        'Ideal for audio lessons, exam reviews, and recorded educational discussions.',
      ),
      formats: tr('الصيغ المدعومة: MP3 / M4A / WAV أو رابط صوت مباشر', 'Supported: MP3 / M4A / WAV or direct audio URL'),
      buttonLabel: tr('ابدأ رفع بودكاست الآن', 'Start Uploading a Podcast'),
      steps: [
        {
          title: tr('1. تجهيز الحلقة الصوتية', '1. Prepare the Audio Episode'),
          detail: tr(
            'سجّل الحلقة بهاتفك أو برنامج Audacity بصيغة MP3 أو M4A واضبط الصوت ليكون واضحاً ومختصراً (5 إلى 45 دقيقة).',
            'Record using your phone or Audacity in MP3/M4A format with clear audio (recommended 5–45 minutes).',
          ),
        },
        {
          title: tr('2. رفع الملف للحصول على رابط دائم', '2. Host the Audio for a Permanent Link'),
          detail: tr(
            'ارفع ملف MP3 إلى Archive.org أو استضافتك (cPanel) أو رابط سحابي مباشر، وانسخ الرابط الذي يبدأ بـ https:// حتى يسمعه جميع الطلاب من أي جهاز.',
            'Upload the MP3 to Archive.org, your cPanel hosting, or direct cloud storage and copy the https:// direct link so all students can listen across devices.',
          ),
        },
        {
          title: tr('3. فتح نموذج الرفع واختيار "بودكاست تعليمي"', '3. Open Upload Form & Select "Podcast"'),
          detail: tr(
            'أدخل عنوان الحلقة والمادة والمرحلة الدراسية والمدة، والصق الرابط في خانة رابط الصوت (أو اختر ملفاً من جهازك للمعاينة الفورية).',
            'Enter episode title, subject, academic stage, and duration. Paste the audio URL (or select a local file for instant studio preview).',
          ),
        },
        {
          title: tr('4. النشر والاستماع داخل المنصة', '4. Publish & Listen In-App'),
          detail: tr(
            'اضغط "نشر في القناة والإذاعة" لتظهر الحلقة فوراً ضمن قائمة البودكاست مع مشغّل صوتي مدمج للطلبة.',
            'Click Publish to list the episode immediately under Podcasts with an embedded audio player for students.',
          ),
        },
      ],
      tip: tr(
        'ملاحظة: اختيار ملف صوت من جهازك يتيح لك تجربته فوراً أثناء الجلسة، أما إدخال رابط مباشر (https://...) فيضمن استمرار تشغيله لجميع الطلاب دائماً.',
        'Tip: Picking a local file previews it immediately in your current session; pasting a direct https:// URL makes it playable permanently for all students.',
      ),
    },
    tv: {
      title: tr('كيف أرفع محاضرة مرئية على القناة؟', 'How to Upload a Video Lecture'),
      subtitle: tr(
        'يدعم روابط YouTube (العامة أو غير المدرجة) وVimeo وملفات الفيديو MP4 المباشرة.',
        'Supports YouTube (public or unlisted), Vimeo, and direct MP4 video links.',
      ),
      formats: tr('الصيغ المدعومة: رابط YouTube / Vimeo أو MP4 مباشر', 'Supported: YouTube / Vimeo URL or direct MP4'),
      buttonLabel: tr('ابدأ رفع محاضرة مرئية', 'Start Uploading a Lecture'),
      steps: [
        {
          title: tr('1. تسجيل المحاضرة وتصويرها', '1. Record the Lecture'),
          detail: tr(
            'صوّر الدرس أفقياً (16:9) بصيغة MP4 بجودة 720p أو 1080p مع صوت واضح وإضاءة مناسبة للشرح أو السبورة.',
            'Record in landscape (16:9) MP4 at 720p/1080p with clear audio and good lighting for slides or whiteboard.',
          ),
        },
        {
          title: tr('2. رفع الفيديو على YouTube أو استضافتك', '2. Upload to YouTube, Vimeo, or Cloud Host'),
          detail: tr(
            'الخيار الأسرع والمجاني هو رفع الفيديو على قناة YouTube الخاصة بالمؤسسة (Unlisted / غير مدرج لحصره بالطلاب)، ثم نسخ رابط الفيديو.',
            'The fastest free option is uploading to your institution’s YouTube channel (set to Unlisted to keep it private to students) and copying the link.',
          ),
        },
        {
          title: tr('3. اختيار "محاضرة مرئية على القناة"', '3. Select "Video Lecture / Channel"'),
          detail: tr(
            'أدخل عنوان الدرس والمادة والمرحلة والمدة وملخصاً قصيراً لمحاور المحاضرة، ثم الصق رابط YouTube أو Vimeo أو MP4.',
            'Fill in lesson title, subject, stage, duration, and summary, then paste the YouTube, Vimeo, or MP4 link.',
          ),
        },
        {
          title: tr('4. التشغيل التلقائي داخل مشغّل القناة', '4. Automatic Playback in the Channel Player'),
          detail: tr(
            'بمجرد النشر سيُعرَض الفيديو مباشرة داخل مشغّل القناة التعليمية دون أن يحتاج الطالب لمغادرة المنصة.',
            'Once published, the video embeds directly inside the channel player so students watch without leaving the platform.',
          ),
        },
      ],
      tip: tr(
        'نصيحة: اجعل فيديو YouTube بحالة "غير مدرج (Unlisted)" وليس "خاص (Private)" حتى يتمكن كل الطلاب داخل المنصة من تشغيله بسلاسة.',
        'Tip: Set YouTube visibility to Unlisted (not Private) so students can play the lecture seamlessly inside the platform.',
      ),
    },
    radio: {
      title: tr('كيف أرفع أو أشغّل بثاً إذاعياً؟', 'How to Upload or Run a Radio Broadcast'),
      subtitle: tr(
        'طريقتان مرنتان: بث إذاعي مباشر (Live Stream) أو جدولة برنامج إذاعي مسجل (MP3).',
        'Two flexible modes: Live Radio Stream URL or a scheduled recorded program (MP3).',
      ),
      formats: tr('الصيغ المدعومة: رابط بث حي Icecast / AzuraCast / MP3 أو حلقة مسجلة', 'Supported: Icecast / AzuraCast / MP3 stream or recorded audio'),
      buttonLabel: tr('ابدأ رفع بث إذاعي', 'Start a Radio Broadcast'),
      steps: [
        {
          title: tr('1. للبث الإذاعي المباشر (Live Audio Stream)', '1. For Live Radio Streaming'),
          detail: tr(
            'استخدم خدمة بث صوتي مثل AzuraCast أو Icecast أو Radio.co أو Shoutcast للحصول على رابط بث حي بصيغة https://... ثم ضعه في خانة رابط البث.',
            'Use a streaming service like AzuraCast, Icecast, Shoutcast, or Radio.co to get an https:// live audio URL and paste it in the stream URL box.',
          ),
        },
        {
          title: tr('2. أو للبرنامج الإذاعي المسجل (الطابور الصباحي)', '2. Or for Recorded Morning Radio Programs'),
          detail: tr(
            'سجّل فقرات الإذاعة (القرآن، الكلمة الصباحية، أخبار التفوق) في ملف MP3 واحد، ارفعه برابط مباشر، واكتب موعد البث مثل "يومياً 07:30 صباحاً".',
            'Combine morning segments into one MP3 file, host it with a direct URL, and set the schedule time (e.g., "Daily 07:30 AM").',
          ),
        },
        {
          title: tr('3. تفعيل حالة "مباشر الآن"', '3. Toggle "Go Live Now"'),
          detail: tr(
            'في نموذج الرفع اختر "برنامج إذاعة مدرسية" وفعّل خيار "تفعيل كبث مباشر الآن"، ويمكن لموظف إدارة القناة إيقاف أو تشغيل البث المباشر في أي وقت بزر واحد من القائمة.',
            'Choose "School Radio" and check "Go Live Now". The assigned Channel Manager can toggle live status on or off anytime with one click from the schedule list.',
          ),
        },
        {
          title: tr('4. تعيين موظف لإدارة الإذاعة والقناة', '4. Assign a Dedicated Channel Manager'),
          detail: tr(
            'من زر "تعيين موظف لإدارة القناة" أعلى الصفحة، يحدد مدير النظام موظفاً مسؤولاً لإدارة الجداول وتشغيل البث ومراجعة الحلقات.',
            'Using the "Assign Channel Manager" button above, the System Admin designates a staff member to manage schedules, live toggles, and episode reviews.',
          ),
        },
      ],
      tip: tr(
        'مهم: لكي يُسمع البث المباشر داخل الموقع بأمان (HTTPS)، استخدم دائماً رابط بث يبدأ بـ https:// وليس http://.',
        'Important: Always use an https:// stream URL (not http://) so browsers allow live playback on your secure domain.',
      ),
    },
  };

  const activeGuide = guideContent[guideTab];

  const streamUrlPlaceholder =
    channelType === 'tv'
      ? tr(
          'رابط YouTube أو Vimeo أو MP4 مباشر (https://...)',
          'YouTube, Vimeo, or direct MP4 URL (https://...)',
        )
      : channelType === 'radio'
        ? tr(
            'رابط بث إذاعي مباشر (Icecast / MP3 / https://...)',
            'Live radio stream or MP3 URL (Icecast / https://...)',
          )
        : tr(
            'رابط ملف البودكاست الصوتي (MP3 / M4A / https://...)',
            'Direct podcast audio URL (MP3 / M4A / https://...)',
          );

  const DirArrow = isEn ? ArrowRight : ArrowLeft;

  return (
    <div className="space-y-8">
      {/* Studio Action Bar & Assigned Channel Manager Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Shield className="w-5 h-5 text-sky-700 shrink-0" />
          <div className="text-sm">
            <span className="text-slate-500">
              {tr('موظف إدارة القناة والإذاعة: ', 'Channel & Radio Manager: ')}
            </span>
            <span className="font-bold text-slate-900">
              {channelSettings?.managerName ||
                tr('لم يُعيّن بعد (تُدار عبر الإدارة)', 'Not assigned yet (managed by Admin)')}
            </span>
            {channelSettings?.managerTitle && (
              <span className={`text-xs text-slate-500 ${isEn ? 'ml-2' : 'mr-2'}`}>
                · {channelSettings.managerTitle}
              </span>
            )}
            {channelSettings?.shiftNote && (
              <span className={`text-xs text-slate-500 ${isEn ? 'ml-2' : 'mr-2'}`}>
                · {channelSettings.shiftNote}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setStudioPanel((prev) => (prev === 'guide' ? 'none' : 'guide'))}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              studioPanel === 'guide'
                ? 'bg-sky-50 text-sky-900 border-sky-300'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <BookOpenCheck className="w-3.5 h-3.5" />
            {tr('كيف أرفع بودكاست / محاضرة / بث إذاعي؟', 'How to Upload Guide')}
          </button>

          {!user ? (
            <button
              type="button"
              onClick={signInWithGoogle}
              className="px-4 py-2 text-xs font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 whitespace-nowrap shrink-0"
            >
              {tr('دخول المحاضر / مشرف القناة', 'Lecturer / Manager Sign In')}
            </button>
          ) : (
            <>
              {canBroadcast && (
                <button
                  type="button"
                  onClick={() =>
                    setStudioPanel((prev) => (prev === 'upload' ? 'none' : 'upload'))
                  }
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    studioPanel === 'upload'
                      ? 'bg-slate-900 text-white'
                      : 'bg-sky-700 text-white hover:bg-sky-800'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  {tr('رفع محاضرة أو بودكاست أو بث', 'Upload Lecture / Podcast / Radio')}
                </button>
              )}
              {isAdmin && (
                <button
                  type="button"
                  onClick={() =>
                    setStudioPanel((prev) => (prev === 'manager' ? 'none' : 'manager'))
                  }
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    studioPanel === 'manager'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <UserCog className="w-3.5 h-3.5" />
                  {tr('تعيين موظف لإدارة القناة', 'Assign Channel Manager')}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Interactive How-To Upload Guide for Podcast, Lecture & Radio Broadcast */}
      {studioPanel === 'guide' && (
        <section className="bg-white border border-sky-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-slate-900 font-display">
                {tr(
                  'دليل رفع البودكاست والمحاضرات المرئية والبث الإذاعي',
                  'Guide: Uploading Podcasts, Video Lectures & Radio Broadcasts',
                )}
              </h3>
              <p className="text-xs text-slate-600">
                {tr(
                  'خطوات عملية بسيطة للمحاضرين وموظف إدارة القناة لرفع ونشر المحتوى الصوتي والمرئي للطلبة.',
                  'Clear step-by-step instructions for lecturers and channel managers to publish audio, video, and live radio content.',
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStudioPanel('none')}
              className="text-xs text-slate-500 hover:text-slate-900 shrink-0"
            >
              {tr('إخفاء الدليل', 'Hide Guide')}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            {(
              [
                ['podcast', tr('بودكاست تعليمي', 'Podcast'), Headphones],
                ['tv', tr('محاضرة مرئية', 'Video Lecture'), Tv],
                ['radio', tr('بث إذاعي', 'Radio Broadcast'), Mic],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setGuideTab(id)}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  guideTab === id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 text-sky-700" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h4 className="text-base font-bold text-slate-900 font-display">
                  {activeGuide.title}
                </h4>
                <p className="text-xs text-slate-600 mt-0.5">{activeGuide.subtitle}</p>
              </div>
              <span className="text-xs font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-lg px-3 py-1.5 whitespace-nowrap shrink-0">
                {activeGuide.formats}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {activeGuide.steps.map((step, idx) => (
                <div
                  key={idx}
                  className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5"
                >
                  <p className="text-sm font-bold text-slate-900 font-display">{step.title}</p>
                  <p className="text-xs text-slate-600 leading-relaxed">{step.detail}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
              <div className="flex items-start gap-2 text-xs text-slate-600 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5 flex-1">
                <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>{activeGuide.tip}</span>
              </div>

              <button
                type="button"
                onClick={() => openUploadForType(guideTab)}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-4 h-4" />
                <span>{activeGuide.buttonLabel}</span>
                <DirArrow className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Lecturer Upload Lecture / Podcast / Radio Form */}
      {studioPanel === 'upload' && canBroadcast && (
        <form
          onSubmit={handlePublishBroadcast}
          className="bg-white border border-sky-600 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-lg font-bold text-slate-900 font-display">
                {tr(
                  'رفع محاضرة مرئية أو بودكاست أو بث إذاعي',
                  'Upload Video Lecture, Podcast, or Radio Broadcast',
                )}
              </h3>
              <p className="text-xs text-slate-500">
                {tr(
                  'متاح للمحاضرين وموظف إدارة القناة للنشر الفوري للطلبة.',
                  'Available to lecturers and the assigned Channel Manager for immediate publishing.',
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStudioPanel('none')}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              {tr('إغلاق', 'Close')}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <select
              value={channelType}
              onChange={(e) => setChannelType(e.target.value as BroadcastChannel['channelType'])}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="tv">{tr('محاضرة مرئية على القناة', 'Video Lecture (Channel)')}</option>
              <option value="podcast">{tr('بودكاست تعليمي (صوتي)', 'Educational Podcast (Audio)')}</option>
              <option value="radio">{tr('برنامج / بث إذاعة مدرسية', 'School Radio Broadcast')}</option>
            </select>
            <input
              type="text"
              required
              minLength={3}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                channelType === 'radio'
                  ? tr('عنوان برنامج الإذاعة أو البث المباشر', 'Radio show or live broadcast title')
                  : channelType === 'podcast'
                    ? tr('عنوان حلقة البودكاست', 'Podcast episode title')
                    : tr('عنوان المحاضرة المرئية', 'Video lecture title')
              }
              className="md:col-span-2 p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={tr('المادة / التخصص', 'Subject / Department')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <select
              value={stage}
              onChange={(e) => setStage(e.target.value as StageFilter)}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              {(['all', 'primary', 'middle', 'high', 'university'] as StageFilter[]).map((k) => (
                <option key={k} value={k}>
                  {stageLabel(k)}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              max={600}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              placeholder={tr('المدة (بالدقائق)', 'Duration (minutes)')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
            />
            <input
              type="text"
              required
              value={scheduleTime}
              onChange={(e) => setScheduleTime(e.target.value)}
              placeholder={tr('موعد البث أو التوفر', 'Broadcast schedule or availability')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
            <label className="flex items-center gap-2 p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
              <input
                type="checkbox"
                checked={isLive}
                onChange={(e) => setIsLive(e.target.checked)}
                className="accent-sky-700"
              />
              <span>{tr('تفعيل كبث مباشر الآن', 'Go live now')}</span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <input
              type="url"
              value={streamUrl}
              onChange={(e) => setStreamUrl(e.target.value)}
              placeholder={streamUrlPlaceholder}
              dir="ltr"
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
            <div className="flex items-center gap-3 p-2 bg-slate-50 border border-slate-200 rounded-lg">
              <input
                type="file"
                accept="audio/*,video/*"
                onChange={handleLocalFilePicked}
                className={`text-xs text-slate-600 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:bg-slate-200 file:text-slate-800 file:font-medium ${
                  isEn ? 'file:mr-3' : 'file:ml-3'
                }`}
              />
              {mediaFileName && (
                <span className="text-xs text-emerald-700 truncate">{mediaFileName}</span>
              )}
            </div>
          </div>

          <textarea
            rows={3}
            required
            minLength={5}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder={tr(
              'ملخص المحاضرة أو محاور حلقة البودكاست أو فقرات الإذاعة...',
              'Summary of the lecture, podcast topics, or radio segments...',
            )}
            className="w-full p-3 text-sm bg-slate-50 border border-slate-200 rounded-lg"
          />

          <button
            type="submit"
            disabled={busy}
            className="px-6 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors disabled:opacity-60"
          >
            {busy
              ? tr('جاري النشر...', 'Publishing...')
              : tr('نشر في القناة والإذاعة', 'Publish to Channel & Radio')}
          </button>
        </form>
      )}

      {/* Admin: Assign Channel Manager Staff Panel */}
      {studioPanel === 'manager' && isAdmin && (
        <form
          onSubmit={handleAssignChannelManager}
          className="bg-white border border-slate-900 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold text-slate-900 font-display">
                {tr('تعيين موظف لإدارة القناة والإذاعة', 'Assign Channel & Radio Manager')}
              </h3>
              <p className="text-xs text-slate-500">
                {tr(
                  'يُمنح الموظف المعين صلاحية كاملة لإدارة جدول البث وتفعيل البث المباشر ونشر أو حذف الحلقات.',
                  'The assigned staff member gets full access to manage schedules, live broadcasts, and publishing.',
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStudioPanel('none')}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              {tr('إغلاق', 'Close')}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <select
              value={selectedManagerUid}
              onChange={(e) => {
                const chosen = usersList.find((u) => u.uid === e.target.value);
                setSelectedManagerUid(e.target.value);
                if (chosen) setManagerName(chosen.displayName);
              }}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="">{tr('اختر حساب موظف مسجل', 'Select registered staff account')}</option>
              {usersList.map((u) => (
                <option key={u.uid} value={u.uid}>
                  {u.displayName} ({u.studentCode})
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              minLength={2}
              value={managerName}
              onChange={(e) => setManagerName(e.target.value)}
              placeholder={tr('اسم الموظف المسؤول', 'Manager full name')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              required
              minLength={2}
              value={managerTitle}
              onChange={(e) => setManagerTitle(e.target.value)}
              placeholder={tr('المسمى الوظيفي (مثال: مدير البث والإذاعة)', 'Job title (e.g., Broadcast Manager)')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={shiftNote}
              onChange={(e) => setShiftNote(e.target.value)}
              placeholder={tr('ساعات الإشراف / ملاحظة (اختياري)', 'Shift hours / note (optional)')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-60"
          >
            {tr('اعتماد تعيين موظف القناة', 'Confirm Channel Manager Assignment')}
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Main Studio Player */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="aspect-video relative bg-slate-900 overflow-hidden">
            {embedVideoUrl ? (
              <iframe
                src={embedVideoUrl}
                title={currentItem?.title || tr('محاضرة مرئية', 'Video lecture')}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="w-full h-full border-0"
              />
            ) : playableMediaUrl && currentItem?.channelType === 'tv' ? (
              <video src={playableMediaUrl} controls className="w-full h-full object-cover" />
            ) : (
              <>
                <img
                  src={PLATFORM_IMAGES.broadcastStudio}
                  alt={tr('استوديو القناة والإذاعة التعليمية', 'Educational Channel & Radio Studio')}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/35 to-transparent flex flex-col justify-between p-6">
                  <div className="flex items-center justify-between text-xs text-slate-200">
                    <span>
                      {currentItem
                        ? typeLabels[currentItem.channelType]
                        : tr('القناة والإذاعة', 'Channel & Radio')}
                      {currentItem?.subject ? ` · ${currentItem.subject}` : ''}
                    </span>
                    <span className="font-semibold text-emerald-300">
                      {currentItem?.isLive
                        ? tr('بث مباشر الآن', 'Live Now')
                        : tr('محاضرة / حلقة مسجلة', 'Recorded Episode')}
                    </span>
                  </div>

                  <div className="space-y-2">
                    <h2 className="text-2xl font-bold text-white font-display">
                      {currentItem?.title ||
                        tr('استوديو القناة والإذاعة المدرسية', 'Channel & School Radio Studio')}
                    </h2>
                    <p className="text-sm text-slate-200 max-w-xl">
                      {currentItem?.summary ||
                        tr(
                          'تابع المحاضرات المرئية وبرامج الإذاعة المدرسية وحلقات البودكاست.',
                          'Follow video lectures, school radio programs, and educational podcasts.',
                        )}
                    </p>
                    {currentItem?.mediaFileName && (
                      <p className="text-xs text-sky-200">
                        {tr('الملف المرفق: ', 'Attached file: ')}
                        {currentItem.mediaFileName}
                      </p>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Interactive Broadcast Control Bar */}
          <div className="p-6 space-y-4 bg-white">
            {playableMediaUrl && currentItem?.channelType !== 'tv' && (
              <audio src={playableMediaUrl} controls className="w-full" />
            )}

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={toggleRadioAudio}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors whitespace-nowrap shrink-0"
                >
                  {isPlayingRadio ? (
                    <>
                      <Pause className="w-4 h-4" />
                      {tr('إيقاف البث الصوتي', 'Stop Audio Stream')}
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4" />
                      {tr('تشغيل البث المباشر', 'Play Live Stream')}
                    </>
                  )}
                </button>

                <div className="flex items-end gap-1 h-7" aria-hidden="true">
                  {bars.map((height, idx) => (
                    <div
                      key={idx}
                      className={`w-1.5 rounded-sm transition-all duration-150 ${
                        isPlayingRadio ? 'bg-sky-600' : 'bg-slate-200'
                      }`}
                      style={{ height: `${isPlayingRadio ? height : 20}%` }}
                    />
                  ))}
                </div>
              </div>

              <div className="text-xs text-slate-600 flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-slate-500" />
                <span>
                  {tr('المحاضر / المقدم: ', 'Host: ')}
                  {currentItem?.hostName || tr('فريق الإذاعة', 'Radio Team')} ·{' '}
                  {currentItem?.scheduleTime || tr('بث يومي', 'Daily broadcast')}
                  {currentItem?.durationMinutes
                    ? ` · ${currentItem.durationMinutes} ${tr('د', 'min')}`
                    : ''}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Channel, Radio & Podcast Schedule List */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-slate-900 font-display">
                {tr('البث والمحاضرات والبودكاست', 'Broadcasts, Lectures & Podcasts')}
              </h3>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    ['all', tr('الكل', 'All')],
                    ['tv', tr('القناة', 'Video')],
                    ['podcast', tr('بودكاست', 'Podcast')],
                    ['radio', tr('الإذاعة', 'Radio')],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setChannelFilter(id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      channelFilter === id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
              {visibleBroadcasts.map((item) => {
                const selected = currentItem?.id === item.id;
                const canManageItem = isChannelManager || item.createdBy === user?.uid;
                return (
                  <div
                    key={item.id}
                    className={`py-3.5 px-3 rounded-lg transition-colors space-y-2 ${
                      selected ? 'bg-sky-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveBroadcast(item)}
                      className={`w-full flex items-start gap-3 ${isEn ? 'text-left' : 'text-right'}`}
                    >
                      {renderTypeIcon(item.channelType)}
                      <div className="space-y-1 flex-1">
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                          <span>
                            {typeLabels[item.channelType]} · {stageLabel(item.stage)}
                          </span>
                          <span className={item.isLive ? 'text-emerald-700 font-semibold' : ''}>
                            {item.isLive ? tr('مباشر', 'Live') : item.scheduleTime}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-slate-900 font-display">
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-600">
                          {item.hostName}
                          {item.subject ? ` · ${item.subject}` : ''}
                        </p>
                      </div>
                    </button>

                    {canManageItem && !item.id.startsWith('seed_') && (
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleToggleLive(item)}
                          className="px-2.5 py-1 text-xs bg-slate-100 text-slate-700 rounded hover:bg-slate-200"
                        >
                          {item.isLive
                            ? tr('إيقاف البث المباشر', 'Stop Live')
                            : tr('تشغيل كبث مباشر', 'Go Live')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBroadcast(item)}
                          className="p-1 text-red-600 hover:text-red-800"
                          aria-label={tr('حذف البث', 'Delete broadcast')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-500">
            <Radio className="w-4 h-4 text-sky-700 shrink-0" />
            <span>
              {tr(
                'يرفع المحاضرون محاضراتهم وحلقات البودكاست والبث الإذاعي مباشرة تحت إشراف موظف إدارة القناة.',
                'Lecturers upload lectures, podcasts, and radio broadcasts under the supervision of the Channel Manager.',
              )}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
