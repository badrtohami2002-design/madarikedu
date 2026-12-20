import { ExamAnswerRecord, ExamQuestion, OnlineExam } from '../types/platform';

export function normalizeArabicText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // Remove Arabic diacritics
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface StudentDraftAnswer {
  selectedIndex: number | null;
  textAnswer: string;
}

export function gradeExamSubmission(
  exam: OnlineExam,
  drafts: Record<string, StudentDraftAnswer>,
): {
  answers: ExamAnswerRecord[];
  autoScore: number;
  totalPoints: number;
} {
  let autoScore = 0;
  let totalPoints = 0;

  const answers: ExamAnswerRecord[] = exam.questions.map((q: ExamQuestion) => {
    totalPoints += q.points;
    const draft = drafts[q.id] || { selectedIndex: null, textAnswer: '' };

    if (q.type === 'mcq') {
      const isCorrect =
        draft.selectedIndex !== null &&
        q.correctIndex !== undefined &&
        draft.selectedIndex === q.correctIndex;
      const earned = isCorrect ? q.points : 0;
      autoScore += earned;
      return {
        questionId: q.id,
        questionType: 'mcq',
        prompt: q.prompt,
        selectedIndex: draft.selectedIndex,
        textAnswer: '',
        autoPoints: earned,
        manualPoints: earned,
        maxPoints: q.points,
        matchedKeywords: [],
      };
    }

    // Text question automated keyword-rubric matching
    const normalizedResponse = normalizeArabicText(draft.textAnswer || '');
    const keywords = (q.keywords || []).filter((k) => k.trim().length > 0);
    const matchedKeywords = keywords.filter((kw) =>
      normalizedResponse.includes(normalizeArabicText(kw)),
    );

    let earned = 0;
    if (normalizedResponse.length >= 6) {
      if (keywords.length > 0) {
        const ratio = matchedKeywords.length / keywords.length;
        earned = Math.round(q.points * ratio * 2) / 2;
      } else {
        // Fallback length-based preliminary credit when no rubric keywords specified
        earned = normalizedResponse.length >= 25 ? Math.round(q.points * 0.7 * 2) / 2 : 0;
      }
    }

    autoScore += earned;

    return {
      questionId: q.id,
      questionType: 'text',
      prompt: q.prompt,
      selectedIndex: null,
      textAnswer: draft.textAnswer.trim().slice(0, 1500),
      autoPoints: earned,
      manualPoints: earned,
      maxPoints: q.points,
      matchedKeywords,
    };
  });

  return {
    answers,
    autoScore: Math.round(autoScore * 10) / 10,
    totalPoints,
  };
}
