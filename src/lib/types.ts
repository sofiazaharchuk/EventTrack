export type Role = "owner" | "editor" | "viewer";

export const EVENT_TYPES: Record<string, string> = {
  conference: "Конференція",
  course: "Курс",
  webinar: "Вебінар",
  hackathon: "Хакатон",
  olympiad: "Олімпіада",
  workshop: "Воркшоп",
  meetup: "Мітап",
  competition: "Конкурс",
  other: "Інше",
};

export const STATUSES: Record<string, string> = {
  idea: "Цікаво",
  registered: "Зареєстровано",
  attended: "Відвідано",
  completed: "Завершено",
  cancelled: "Скасовано",
  missed: "Пропущено",
};

export const MY_ROLES: Record<string, string> = {
  participant: "Учасник",
  listener: "Слухач",
  speaker: "Спікер",
  organizer: "Організатор",
  winner: "Переможець / призер",
  volunteer: "Волонтер",
};

export const FILE_KINDS: Record<string, string> = {
  certificate: "Сертифікат",
  presentation: "Презентація",
  material: "Матеріали",
  photo: "Фото",
  other: "Інше",
};

export const LINK_KINDS: Record<string, string> = {
  drive: "Диск",
  published: "Де опубліковано",
  photos: "Фото",
  materials: "Матеріали",
  registration: "Реєстрація",
  other: "Інше",
};

export type TopicLite = { id: string; name: string; color: string };

export type EventRow = {
  id: string;
  workspace_id: string;
  title: string;
  description: string | null;
  type: string;
  status: string;
  my_role: string;
  starts_at: string | null;
  ends_at: string | null;
  registration_deadline: string | null;
  is_online: boolean;
  location: string | null;
  url: string | null;
  registration_url: string | null;
  published_url: string | null;
  drive_url: string | null;
  hours: number | null;
  result: string | null;
  notes: string | null;
  source: string;
  created_at: string;
  updated_at: string;
  event_topics?: { topics: TopicLite | null }[];
  event_files?: { id: string; kind: string }[];
};

/** Дозволяє лише http(s) — захист від javascript: та інших схем. */
export function safeUrl(v?: string | null): string | null {
  if (!v) return null;
  const s = v.trim();
  return /^https?:\/\/\S+$/i.test(s) ? s : null;
}
