import React, { useEffect, useRef, useState } from 'react';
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
  Headphones,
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
import { OperationType, clampText, db, handleFirestoreError } from '../lib/firebase';
import { PLATFORM_IMAGES } from '../lib/seedCurriculum';
import {
  BroadcastChannel,
  ChannelSettings,
  STAGE_LABELS,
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

const TYPE_LABELS: Record<BroadcastChannel['channelType'], string> = {
  tv: 'محاضرة / قناة مرئية',
  radio: 'إذاعة مدرسية',
  podcast: 'بودكاست تعليمي',
};

export function BroadcastPortal({
  broadcasts,
  channelSettings,
  usersList,
  stageFilter,
  onRefresh,
}: BroadcastPortalProps) {
  const { user, profile, isAdmin, signInWithGoogle } = useAuth();
  const isChannelManager = isAdmin || profile?.role === 'channel_manager';
  const canBroadcast = isChannelManager || profile?.role === 'teacher';

  const [channelFilter, setChannelFilter] = useState<'all' | 'tv' | 'radio' | 'podcast'>('all');
  const [activeBroadcast, setActiveBroadcast] = useState<BroadcastChannel | null>(null);
  const [isPlayingRadio, setIsPlayingRadio] = useState(false);
  const [bars, setBars] = useState<number[]>([25, 55, 40, 70, 35, 65, 45, 50]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const oscRef = useRef<OscillatorNode | null>(null);

  // Studio upload & management UI states
  const [studioPanel, setStudioPanel] = useState<'none' | 'upload' | 'manager'>('none');
  const [title, setTitle] = useState('');
  const [channelType, setChannelType] = useState<BroadcastChannel['channelType']>('tv');
  const [stage, setStage] = useState<StageFilter>('high');
  const [subject, setSubject] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [scheduleTime, setScheduleTime] = useState('متاح للمشاهدة والاستماع');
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
    channelSettings?.managerTitle || 'مشرف البث والإذاعة المدرسية',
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
      setNotice('تم نشر المحاضرة / البودكاست في القناة والإذاعة بنجاح.');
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

      setNotice(`تم تعيين ${resolvedName} موظفاً مسؤولاً عن إدارة القناة والإذاعة.`);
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

  return (
    <div className="space-y-8">
      {/* Studio Action Bar & Assigned Channel Manager Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Shield className="w-5 h-5 text-sky-700 shrink-0" />
          <div className="text-sm">
            <span className="text-slate-500">موظف إدارة القناة والإذاعة: </span>
            <span className="font-bold text-slate-900">
              {channelSettings?.managerName || 'لم يُعيّن بعد (تُدار عبر الإدارة)'}
            </span>
            {channelSettings?.managerTitle && (
              <span className="text-xs text-slate-500 mr-2">
                · {channelSettings.managerTitle}
              </span>
            )}
            {channelSettings?.shiftNote && (
              <span className="text-xs text-slate-500 mr-2">· {channelSettings.shiftNote}</span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!user ? (
            <button
              type="button"
              onClick={signInWithGoogle}
              className="px-4 py-2 text-xs font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 whitespace-nowrap shrink-0"
            >
              دخول المحاضر / مشرف القناة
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
                  رفع محاضرة أو بودكاست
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
                  تعيين موظف لإدارة القناة
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-sm text-emerald-900">
          {notice}
        </div>
      )}

      {/* Lecturer Upload Lecture / Podcast Form */}
      {studioPanel === 'upload' && canBroadcast && (
        <form
          onSubmit={handlePublishBroadcast}
          className="bg-white border border-sky-600 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-lg font-bold text-slate-900 font-display">
                رفع محاضرة مرئية أو بودكاست إلى القناة والإذاعة
              </h3>
              <p className="text-xs text-slate-500">
                متاح للمحاضرين وموظف إدارة القناة للنشر الفوري للطلبة.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStudioPanel('none')}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              إغلاق
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <select
              value={channelType}
              onChange={(e) => setChannelType(e.target.value as BroadcastChannel['channelType'])}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="tv">محاضرة مرئية على القناة</option>
              <option value="podcast">بودكاست تعليمي (صوتي)</option>
              <option value="radio">برنامج إذاعة مدرسية</option>
            </select>
            <input
              type="text"
              required
              minLength={3}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="عنوان المحاضرة أو حلقة البودكاست"
              className="md:col-span-2 p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="المادة / التخصص"
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <select
              value={stage}
              onChange={(e) => setStage(e.target.value as StageFilter)}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              {(Object.keys(STAGE_LABELS) as StageFilter[]).map((k) => (
                <option key={k} value={k}>
                  {STAGE_LABELS[k]}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              max={600}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              placeholder="المدة (بالدقائق)"
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
            />
            <input
              type="text"
              required
              value={scheduleTime}
              onChange={(e) => setScheduleTime(e.target.value)}
              placeholder="موعد البث أو التوفر"
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
            <label className="flex items-center gap-2 p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
              <input
                type="checkbox"
                checked={isLive}
                onChange={(e) => setIsLive(e.target.checked)}
                className="accent-sky-700"
              />
              <span>تفعيل كبث مباشر الآن</span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <input
              type="url"
              value={streamUrl}
              onChange={(e) => setStreamUrl(e.target.value)}
              placeholder="رابط ملف الصوت / الفيديو أو رابط البث (MP3 / MP4 / URL)"
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
            <div className="flex items-center gap-3 p-2 bg-slate-50 border border-slate-200 rounded-lg">
              <input
                type="file"
                accept="audio/*,video/*"
                onChange={handleLocalFilePicked}
                className="text-xs text-slate-600 file:ml-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:bg-slate-200 file:text-slate-800 file:font-medium"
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
            placeholder="ملخص المحاضرة أو محاور حلقة البودكاست..."
            className="w-full p-3 text-sm bg-slate-50 border border-slate-200 rounded-lg"
          />

          <button
            type="submit"
            disabled={busy}
            className="px-6 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors disabled:opacity-60"
          >
            {busy ? 'جاري النشر...' : 'نشر في القناة والإذاعة'}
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
                تعيين موظف لإدارة القناة والإذاعة
              </h3>
              <p className="text-xs text-slate-500">
                يُمنح الموظف المعين صلاحية كاملة لإدارة جدول البث وتفعيل البث المباشر ونشر أو حذف الحلقات.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStudioPanel('none')}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              إغلاق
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
              <option value="">اختر حساب موظف مسجل</option>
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
              placeholder="اسم الموظف المسؤول"
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              required
              minLength={2}
              value={managerTitle}
              onChange={(e) => setManagerTitle(e.target.value)}
              placeholder="المسمى الوظيفي (مثال: مدير البث والإذاعة)"
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={shiftNote}
              onChange={(e) => setShiftNote(e.target.value)}
              placeholder="ساعات الإشراف / ملاحظة (اختياري)"
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-60"
          >
            اعتماد تعيين موظف القناة
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Main Studio Player */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="aspect-video relative bg-slate-900 overflow-hidden">
            {playableMediaUrl && currentItem?.channelType === 'tv' ? (
              <video
                src={playableMediaUrl}
                controls
                className="w-full h-full object-cover"
              />
            ) : (
              <>
                <img
                  src={PLATFORM_IMAGES.broadcastStudio}
                  alt="استوديو القناة والإذاعة التعليمية"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/35 to-transparent flex flex-col justify-between p-6">
                  <div className="flex items-center justify-between text-xs text-slate-200">
                    <span>
                      {currentItem ? TYPE_LABELS[currentItem.channelType] : 'القناة والإذاعة'}
                      {currentItem?.subject ? ` · ${currentItem.subject}` : ''}
                    </span>
                    <span className="font-semibold text-emerald-300">
                      {currentItem?.isLive ? 'بث مباشر الآن' : 'محاضرة / حلقة مسجلة'}
                    </span>
                  </div>

                  <div className="space-y-2">
                    <h2 className="text-2xl font-bold text-white font-display">
                      {currentItem?.title || 'استوديو القناة والإذاعة المدرسية'}
                    </h2>
                    <p className="text-sm text-slate-200 max-w-xl">
                      {currentItem?.summary ||
                        'تابع المحاضرات المرئية وبرامج الإذاعة المدرسية وحلقات البودكاست.'}
                    </p>
                    {currentItem?.mediaFileName && (
                      <p className="text-xs text-sky-200">
                        الملف المرفق: {currentItem.mediaFileName}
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
                      إيقاف البث الصوتي
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4" />
                      تشغيل البث المباشر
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
                  المحاضر / المقدم: {currentItem?.hostName || 'فريق الإذاعة'} ·{' '}
                  {currentItem?.scheduleTime || 'بث يومي'}
                  {currentItem?.durationMinutes ? ` · ${currentItem.durationMinutes} د` : ''}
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
                البث والمحاضرات والبودكاست
              </h3>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    ['all', 'الكل'],
                    ['tv', 'القناة'],
                    ['podcast', 'بودكاست'],
                    ['radio', 'الإذاعة'],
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
                      className="w-full text-right flex items-start gap-3"
                    >
                      {renderTypeIcon(item.channelType)}
                      <div className="space-y-1 flex-1">
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                          <span>
                            {TYPE_LABELS[item.channelType]} · {STAGE_LABELS[item.stage]}
                          </span>
                          <span className={item.isLive ? 'text-emerald-700 font-semibold' : ''}>
                            {item.isLive ? 'مباشر' : item.scheduleTime}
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
                          {item.isLive ? 'إيقاف البث المباشر' : 'تشغيل كبث مباشر'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBroadcast(item)}
                          className="p-1 text-red-600 hover:text-red-800"
                          aria-label="حذف البث"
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
              يرفع المحاضرون محاضراتهم وحلقات البودكاست مباشرة تحت إشراف موظف إدارة القناة.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
