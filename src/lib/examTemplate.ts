import {
  ACADEMIC_YEARS,
  AcademicStage,
  ExamQuestion,
  OnlineExam,
  STAGE_GRADES,
  VALIDATION_LIMITS,
} from '../types/platform';

export interface ParsedExamTemplate {
  title: string;
  subject: string;
  stage: AcademicStage;
  gradeLevel: string;
  academicYear: string;
  durationMinutes: number;
  totalPoints: number;
  questions: ExamQuestion[];
  warnings: string[];
}

export const CSV_TEMPLATE_HEADERS = [
  'exam_title',
  'subject',
  'stage',
  'grade_level',
  'academic_year',
  'duration_minutes',
  'question_type',
  'prompt',
  'points',
  'option_1',
  'option_2',
  'option_3',
  'option_4',
  'correct_option_number',
  'keywords',
  'model_answer',
] as const;

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * RFC 4180 CSV parser that supports quoted fields, escaped quotes, newlines in quotes, and UTF-8 BOM.
 */
function parseCsvRows(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim().length > 0));
}

function normalizeStage(raw?: string): AcademicStage {
  const val = (raw || '').trim().toLowerCase();
  if (val === 'primary' || val.includes('ابتدائ')) return 'primary';
  if (val === 'middle' || val.includes('متوسط') || val.includes('إعداد') || val.includes('اعداد')) {
    return 'middle';
  }
  if (val === 'university' || val.includes('جامع') || val.includes('univ') || val.includes('college')) {
    return 'university';
  }
  return 'high';
}

function normalizeQuestionType(raw?: string): 'mcq' | 'text' {
  const val = (raw || '').trim().toLowerCase();
  if (
    val === 'text' ||
    val === 'essay' ||
    val === 'short' ||
    val.includes('نص') ||
    val.includes('مقال')
  ) {
    return 'text';
  }
  return 'mcq';
}

function triggerFileDownload(content: string, fileName: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Generates sample rows in Arabic or English for the ready-to-use exam template.
 */
function buildSampleTemplateData(isEn: boolean) {
  if (isEn) {
    return {
      title: 'Sample Midterm Exam — Physics',
      subject: 'Physics',
      stage: 'high' as AcademicStage,
      gradeLevel: STAGE_GRADES.high[2],
      academicYear: ACADEMIC_YEARS[0],
      durationMinutes: 45,
      questions: [
        {
          id: 'q_1',
          type: 'mcq' as const,
          prompt: 'Which law describes the relationship between voltage, current, and resistance?',
          points: 5,
          options: ["Ohm's Law", "Newton's Second Law", "Snell's Law", "Boyle's Law"],
          correctIndex: 0,
        },
        {
          id: 'q_2',
          type: 'mcq' as const,
          prompt: 'What is the SI unit of electric current?',
          points: 5,
          options: ['Volt', 'Ampere', 'Ohm', 'Watt'],
          correctIndex: 1,
        },
        {
          id: 'q_3',
          type: 'text' as const,
          prompt: 'Briefly explain total internal reflection and mention one practical application.',
          points: 10,
          keywords: ['critical angle', 'optical fiber', 'denser medium'],
          modelAnswer:
            'Total internal reflection happens when light moves from a denser medium to a less dense medium at an angle larger than the critical angle, used in optical fibers.',
        },
        {
          id: 'q_4',
          type: 'text' as const,
          prompt: 'Define electric resistance and state the factor that increases it in a metallic wire.',
          points: 10,
          keywords: ['opposition', 'length', 'temperature'],
          modelAnswer:
            'Resistance is the opposition to current flow in a conductor; increasing wire length or temperature increases resistance.',
        },
      ],
    };
  }

  return {
    title: 'نموذج امتحان تجريبي — الفيزياء',
    subject: 'الفيزياء',
    stage: 'high' as AcademicStage,
    gradeLevel: STAGE_GRADES.high[2],
    academicYear: ACADEMIC_YEARS[0],
    durationMinutes: 45,
    questions: [
      {
        id: 'q_1',
        type: 'mcq' as const,
        prompt: 'أي من القوانين التالية يربط بين فرق الجهد وشدة التيار والمقاومة الكهربائية؟',
        points: 5,
        options: ['قانون أوم', 'قانون نيوتن الثاني', 'قانون سنيل', 'قانون بويل'],
        correctIndex: 0,
      },
      {
        id: 'q_2',
        type: 'mcq' as const,
        prompt: 'ما هي وحدة قياس شدة التيار الكهربائي في النظام الدولي للوحدات؟',
        points: 5,
        options: ['الفولت', 'الأمبير', 'الأوم', 'الواط'],
        correctIndex: 1,
      },
      {
        id: 'q_3',
        type: 'text' as const,
        prompt: 'اشرح بإيجاز ظاهرة الانعكاس الكلي الداخلي واذكر تطبيقاً عملياً واحداً لها.',
        points: 10,
        keywords: ['الزاوية الحرجة', 'الألياف البصرية', 'وسط أكبر كثافة'],
        modelAnswer:
          'يحدث الانعكاس الكلي الداخلي عند انتقال الضوء من وسط أكبر كثافة ضوئية إلى أقل كثافة بزاوية سقوط أكبر من الزاوية الحرجة، ويُستخدم في الألياف البصرية.',
      },
      {
        id: 'q_4',
        type: 'text' as const,
        prompt: 'عرّف المقاومة الكهربائية واذكر عاملاً يؤدي إلى زيادتها في سلك معدني.',
        points: 10,
        keywords: ['ممانعة', 'طول السلك', 'درجة الحرارة'],
        modelAnswer:
          'المقاومة الكهربائية هي ممانعة الموصل لمرور التيار الكهربائي، وتزداد بزيادة طول السلك أو ارتفاع درجة حرارته.',
      },
    ],
  };
}

function examToCsvString(data: {
  title: string;
  subject: string;
  stage: AcademicStage;
  gradeLevel?: string;
  academicYear?: string;
  durationMinutes: number;
  questions: ExamQuestion[];
}): string {
  const lines: string[] = [CSV_TEMPLATE_HEADERS.join(',')];

  data.questions.forEach((q, idx) => {
    const isFirst = idx === 0;
    const opts = q.type === 'mcq' ? q.options || [] : [];
    const correctNum =
      q.type === 'mcq' ? Math.min(4, Math.max(1, (q.correctIndex ?? 0) + 1)) : '';
    const keywords = q.type === 'text' ? (q.keywords || []).join(' | ') : '';
    const modelAnswer = q.type === 'text' ? q.modelAnswer || '' : '';

    const cells = [
      isFirst ? data.title : '',
      isFirst ? data.subject : '',
      isFirst ? data.stage : '',
      isFirst ? data.gradeLevel || STAGE_GRADES[data.stage][0] : '',
      isFirst ? data.academicYear || ACADEMIC_YEARS[0] : '',
      isFirst ? data.durationMinutes : '',
      q.type,
      q.prompt,
      q.points,
      opts[0] || '',
      opts[1] || '',
      opts[2] || '',
      opts[3] || '',
      correctNum,
      keywords,
      modelAnswer,
    ];

    lines.push(cells.map(escapeCsvCell).join(','));
  });

  // Prepend UTF-8 BOM so Microsoft Excel renders Arabic cleanly without encoding issues.
  return `\uFEFF${lines.join('\r\n')}`;
}

export function downloadExamCsvTemplate(isEn: boolean): void {
  const sample = buildSampleTemplateData(isEn);
  const csv = examToCsvString(sample);
  triggerFileDownload(
    csv,
    isEn ? 'madarik_exam_template_en.csv' : 'madarik_exam_template_ar.csv',
    'text/csv;charset=utf-8;',
  );
}

export function downloadExamJsonTemplate(isEn: boolean): void {
  const sample = buildSampleTemplateData(isEn);
  const json = JSON.stringify(sample, null, 2);
  triggerFileDownload(
    json,
    isEn ? 'madarik_exam_template_en.json' : 'madarik_exam_template_ar.json',
    'application/json;charset=utf-8;',
  );
}

export function exportExamToCsv(exam: OnlineExam): void {
  const csv = examToCsvString({
    title: exam.title,
    subject: exam.subject,
    stage: exam.stage,
    gradeLevel: exam.gradeLevel,
    academicYear: exam.academicYear,
    durationMinutes: exam.durationMinutes,
    questions: exam.questions,
  });
  const slug = exam.subject.replace(/[^\w\u0600-\u06FF-]+/g, '_').slice(0, 28) || 'exam';
  triggerFileDownload(csv, `madarik_${slug}.csv`, 'text/csv;charset=utf-8;');
}

function buildParsedQuestions(
  rawList: Record<string, unknown>[],
  warnings: string[],
  isEn: boolean,
): ExamQuestion[] {
  const questions: ExamQuestion[] = [];

  for (let i = 0; i < rawList.length; i++) {
    if (questions.length >= 30) {
      warnings.push(
        isEn
          ? 'Only the first 30 questions were imported (platform limit).'
          : 'تم استيراد أول 30 سؤالاً فقط (الحد الأقصى للامتحان).',
      );
      break;
    }

    const row = rawList[i];
    const prompt = String(row.prompt ?? '').trim();
    if (prompt.length < 3) {
      warnings.push(
        isEn
          ? `Row ${i + 1} skipped: question prompt is empty or too short.`
          : `تم تخطي السطر ${i + 1}: نص السؤال فارغ أو قصير جداً.`,
      );
      continue;
    }

    const type = normalizeQuestionType(String(row.question_type ?? row.type ?? 'mcq'));
    const rawPoints = Number(row.points);
    const points = Number.isFinite(rawPoints) && rawPoints >= 1 ? Math.min(100, Math.round(rawPoints)) : 5;
    const id = `q_${Date.now()}_${questions.length + 1}`;

    if (type === 'mcq') {
      const optionsArr = Array.isArray(row.options)
        ? row.options.map((o) => String(o ?? '').trim()).filter(Boolean)
        : [row.option_1, row.option_2, row.option_3, row.option_4]
            .map((o) => String(o ?? '').trim())
            .filter(Boolean);

      if (optionsArr.length < 2) {
        warnings.push(
          isEn
            ? `Row ${i + 1} skipped: MCQ question needs at least 2 options.`
            : `تم تخطي السطر ${i + 1}: سؤال الاختيار من متعدد يحتاج خيارين على الأقل.`,
        );
        continue;
      }

      const finalOptions = optionsArr.slice(0, 4);
      let correctIndex = 0;
      if (typeof row.correctIndex === 'number' && Number.isFinite(row.correctIndex)) {
        correctIndex = Math.min(finalOptions.length - 1, Math.max(0, Math.floor(row.correctIndex)));
      } else {
        const rawCorrect = Number(row.correct_option_number ?? 1);
        if (Number.isFinite(rawCorrect) && rawCorrect >= 1) {
          correctIndex = Math.min(finalOptions.length - 1, Math.max(0, Math.floor(rawCorrect) - 1));
        }
      }

      questions.push({
        id,
        type: 'mcq',
        prompt: prompt.slice(0, 500),
        points,
        options: finalOptions,
        correctIndex,
      });
    } else {
      const rawKeywords = row.keywords;
      const keywords = Array.isArray(rawKeywords)
        ? rawKeywords.map((k) => String(k ?? '').trim()).filter(Boolean)
        : String(rawKeywords ?? '')
            .split(/[|،,;]/)
            .map((k) => k.trim())
            .filter(Boolean);

      const modelAnswer = String(row.model_answer ?? row.modelAnswer ?? '').trim().slice(0, 500);

      questions.push({
        id,
        type: 'text',
        prompt: prompt.slice(0, 500),
        points,
        keywords: keywords.slice(0, 12),
        modelAnswer,
      });
    }
  }

  return questions;
}

/**
 * Parses an uploaded CSV or JSON exam template file into a validated ParsedExamTemplate.
 */
export function parseExamTemplateFile(
  fileName: string,
  text: string,
  isEn: boolean,
): ParsedExamTemplate {
  const warnings: string[] = [];
  const lowerName = fileName.toLowerCase();

  if (lowerName.endsWith('.json') || text.trim().startsWith('{') || text.trim().startsWith('[')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch {
      throw new Error(
        isEn ? 'Invalid JSON file format.' : 'ملف JSON غير صالح. تأكد من سلامة التنسيق.',
      );
    }

    const obj = Array.isArray(parsed)
      ? { questions: parsed }
      : (parsed as Record<string, unknown>);
    const rawQuestions = Array.isArray(obj.questions)
      ? (obj.questions as Record<string, unknown>[])
      : [];

    const questions = buildParsedQuestions(rawQuestions, warnings, isEn);
    if (questions.length === 0) {
      throw new Error(
        isEn
          ? 'No valid questions found in the uploaded JSON file.'
          : 'لم يتم العثور على أسئلة صالحة داخل ملف JSON.',
      );
    }

    const stage = normalizeStage(String(obj.stage ?? 'high'));
    const durationRaw = Number(obj.durationMinutes ?? obj.duration_minutes ?? 30);
    const durationMinutes =
      Number.isFinite(durationRaw) ? Math.min(300, Math.max(5, Math.round(durationRaw))) : 30;
    const totalPoints = Math.min(
      1000,
      Math.max(
        1,
        questions.reduce((acc, q) => acc + q.points, 0),
      ),
    );

    return {
      title: String(obj.title ?? obj.exam_title ?? '')
        .trim()
        .slice(0, VALIDATION_LIMITS.TITLE_MAX),
      subject: String(obj.subject ?? '')
        .trim()
        .slice(0, VALIDATION_LIMITS.NAME_MAX),
      stage,
      gradeLevel: String(obj.gradeLevel ?? obj.grade_level ?? STAGE_GRADES[stage][0])
        .trim()
        .slice(0, 60),
      academicYear: String(obj.academicYear ?? obj.academic_year ?? ACADEMIC_YEARS[0])
        .trim()
        .slice(0, 32),
      durationMinutes,
      totalPoints,
      questions,
      warnings,
    };
  }

  // CSV parsing
  const rows = parseCsvRows(text);
  if (rows.length < 2) {
    throw new Error(
      isEn
        ? 'The CSV file must contain a header row and at least one question row.'
        : 'يجب أن يحتوي ملف CSV على صف العناوين وصف سؤال واحد على الأقل.',
    );
  }

  const headers = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  const dataRows = rows.slice(1).map((cells) => {
    const record: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      record[h] = (cells[idx] ?? '').trim();
    });
    return record;
  });

  const first = dataRows[0] || {};
  const questions = buildParsedQuestions(dataRows, warnings, isEn);

  if (questions.length === 0) {
    throw new Error(
      isEn
        ? 'No valid questions found. Please make sure the "prompt" and "option_1/option_2" columns are filled.'
        : 'لم يتم العثور على أسئلة صالحة. تأكد من تعبئة عمود نص السؤال (prompt) والخيارات.',
    );
  }

  const stage = normalizeStage(String(first.stage ?? 'high'));
  const durationRaw = Number(first.duration_minutes ?? first.duration ?? 30);
  const durationMinutes =
    Number.isFinite(durationRaw) ? Math.min(300, Math.max(5, Math.round(durationRaw))) : 30;
  const totalPoints = Math.min(
    1000,
    Math.max(
      1,
      questions.reduce((acc, q) => acc + q.points, 0),
    ),
  );

  return {
    title: String(first.exam_title ?? first.title ?? '')
      .trim()
      .slice(0, VALIDATION_LIMITS.TITLE_MAX),
    subject: String(first.subject ?? '')
      .trim()
      .slice(0, VALIDATION_LIMITS.NAME_MAX),
    stage,
    gradeLevel: String(first.grade_level ?? first.grade ?? STAGE_GRADES[stage][0])
      .trim()
      .slice(0, 60),
    academicYear: String(first.academic_year ?? ACADEMIC_YEARS[0])
      .trim()
      .slice(0, 32),
    durationMinutes,
    totalPoints,
    questions,
    warnings,
  };
}
